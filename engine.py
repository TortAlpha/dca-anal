from __future__ import annotations

import math
from typing import Any

FEES = {
    "market": 0.00055,
    "limit": 0.0002,
}

FUNDING_SCENARIOS = {
    "current": 0.00001,
    "avg_bull": 0.0001,
    "extreme": 0.0003,
    "negative": -0.00005,
}

BTC_DAILY_VOLATILITY = 0.025

MARKET_DRIFT = {
    "bullish": 0.002,
    "sideways": 0.0,
    "bearish": -0.002,
}

ENTRY_SIZE_OPTIONS = [1, 2, 3, 4, 5, 8, 10, 20]
FREQUENCY_OPTIONS = [1, 2, 3, 5, 7, 10, 14]
HOLD_OPTIONS = [0, 3, 7, 14, 21, 30]
PNL_MOVES = [25, 20, 15, 10, 5, 0, -5, -10, -15, -20, -25, -30, -40, -50]


def _floor_int(value: float) -> int:
    return int(math.floor(value + 1e-9))


def calc_num_entries(budget: float, entry_size: float) -> int:
    return _floor_int(budget / entry_size)


def validate_inputs(
    *,
    budget: float,
    leverage: int,
    entry_size: float,
    frequency_days: int,
    hold_days: int,
) -> tuple[int, int]:
    errors: list[str] = []

    if budget < 10 or budget > 1000:
        errors.append("budget must be between 10 and 1000")
    if leverage < 1 or leverage > 10:
        errors.append("leverage must be between 1 and 10")
    if entry_size < 1:
        errors.append("entry_size must be at least 1")
    if entry_size > budget:
        errors.append("entry_size must be <= budget")
    if frequency_days < 1 or frequency_days > 14:
        errors.append("frequency_days must be between 1 and 14")
    if hold_days < 0 or hold_days > 90:
        errors.append("hold_days must be between 0 and 90")

    if errors:
        raise ValueError("; ".join(errors))

    num_entries = calc_num_entries(budget, entry_size)
    if num_entries < 2:
        errors.append("num_entries must be >= 2")
    if num_entries > 40:
        errors.append("num_entries must be <= 40")

    build_days = (num_entries - 1) * frequency_days
    if build_days > 120:
        errors.append("build_days must be <= 120")

    if errors:
        raise ValueError("; ".join(errors))

    return num_entries, build_days


def _funding_breakdown(
    *,
    direction: str,
    num_entries: int,
    build_days: int,
    frequency_days: int,
    hold_days: int,
    notional_per_entry: float,
    total_notional: float,
    funding_rate_8h: float,
) -> dict[str, float]:
    daily_funding_rate = funding_rate_8h * 3

    funding_total = 0.0
    for day in range(build_days + 1):
        entries_so_far = min(_floor_int(day / frequency_days) + 1, num_entries)
        current_notional = entries_so_far * notional_per_entry
        funding_total += current_notional * daily_funding_rate

    funding_total += hold_days * total_notional * daily_funding_rate

    funding_income = 0.0
    funding_cost = 0.0

    if direction == "short" and funding_total > 0:
        funding_income = funding_total
    elif direction == "short" and funding_total < 0:
        funding_cost = abs(funding_total)
    elif direction == "long" and funding_total > 0:
        funding_cost = funding_total
    else:
        funding_income = abs(funding_total)

    return {
        "daily_funding_rate": daily_funding_rate,
        "funding_total": funding_total,
        "funding_income": funding_income,
        "funding_cost": funding_cost,
    }


def calculate_strategy(
    *,
    budget: float,
    leverage: int,
    direction: str,
    entry_size: float,
    frequency_days: int,
    hold_days: int,
    order_type: str,
    funding_scenario: str,
    market_outlook: str,
) -> dict[str, Any]:
    if direction not in {"long", "short"}:
        raise ValueError("direction must be long or short")
    if order_type not in FEES:
        raise ValueError(f"order_type must be one of {list(FEES)}")
    if funding_scenario not in FUNDING_SCENARIOS:
        raise ValueError(f"funding_scenario must be one of {list(FUNDING_SCENARIOS)}")
    if market_outlook not in MARKET_DRIFT:
        raise ValueError(f"market_outlook must be one of {list(MARKET_DRIFT)}")

    num_entries, build_days = validate_inputs(
        budget=budget,
        leverage=leverage,
        entry_size=entry_size,
        frequency_days=frequency_days,
        hold_days=hold_days,
    )

    notional_per_entry = entry_size * leverage
    total_notional = budget * leverage
    total_days = build_days + hold_days

    fee_rate = FEES[order_type]
    entry_fees = num_entries * notional_per_entry * fee_rate
    close_fee = total_notional * fee_rate
    total_trading_fees = entry_fees + close_fee

    funding_parts = _funding_breakdown(
        direction=direction,
        num_entries=num_entries,
        build_days=build_days,
        frequency_days=frequency_days,
        hold_days=hold_days,
        notional_per_entry=notional_per_entry,
        total_notional=total_notional,
        funding_rate_8h=FUNDING_SCENARIOS[funding_scenario],
    )

    funding_income = funding_parts["funding_income"]
    funding_cost = funding_parts["funding_cost"]
    net_cost = total_trading_fees + funding_cost - funding_income

    dca_spread = max(build_days, 1)
    dca_benefit = (
        BTC_DAILY_VOLATILITY
        * math.sqrt(dca_spread)
        * (1 - 1 / math.sqrt(num_entries))
        * total_notional
    )

    drift = MARKET_DRIFT[market_outlook]
    direction_mult = 1 if direction == "long" else -1
    expected_drift = drift * direction_mult * total_days * total_notional * 0.5

    liquidation_drop = 1.0 / leverage
    risk_multiplier = 1.8 if direction == "short" else 1.5
    max_expected_drawdown = BTC_DAILY_VOLATILITY * math.sqrt(max(total_days, 1)) * risk_multiplier

    if max_expected_drawdown > liquidation_drop:
        risk_penalty = (max_expected_drawdown - liquidation_drop) * total_notional * 0.5
    else:
        risk_penalty = 0.0

    score = dca_benefit + expected_drift - net_cost - risk_penalty

    liquidation_move_pct = -100.0 / leverage if direction == "long" else 100.0 / leverage

    warnings: list[str] = []
    if leverage >= 5:
        warnings.append("High liquidation risk at leverage >= 5x")

    return {
        "budget": budget,
        "leverage": leverage,
        "direction": direction,
        "entry_size": entry_size,
        "frequency_days": frequency_days,
        "hold_days": hold_days,
        "num_entries": num_entries,
        "build_days": build_days,
        "total_days": total_days,
        "order_type": order_type,
        "funding_scenario": funding_scenario,
        "market_outlook": market_outlook,
        "notional_per_entry": notional_per_entry,
        "total_notional": total_notional,
        "fee_rate": fee_rate,
        "entry_fees": entry_fees,
        "close_fee": close_fee,
        "total_trading_fees": total_trading_fees,
        "daily_funding_rate": funding_parts["daily_funding_rate"],
        "funding_total": funding_parts["funding_total"],
        "funding_income": funding_income,
        "funding_cost": funding_cost,
        "net_cost": net_cost,
        "net_cost_pct_of_margin": (net_cost / budget) * 100,
        "dca_benefit": dca_benefit,
        "expected_drift": expected_drift,
        "risk_penalty": risk_penalty,
        "max_expected_drawdown": max_expected_drawdown,
        "liquidation_move_pct": liquidation_move_pct,
        "score": score,
        "warnings": warnings,
    }


def calc_pnl_row(
    *,
    btc_move_pct: float,
    direction: str,
    total_notional: float,
    net_cost: float,
    budget: float,
    leverage: int,
) -> dict[str, Any]:
    move = btc_move_pct / 100.0
    if direction == "long":
        position_pnl = total_notional * move
        is_liquidated = btc_move_pct <= -(100.0 / leverage)
    else:
        position_pnl = total_notional * (-move)
        is_liquidated = btc_move_pct >= (100.0 / leverage)

    if is_liquidated:
        return {
            "btc_move_pct": btc_move_pct,
            "position_pnl": None,
            "costs": net_cost,
            "net_pnl": -budget,
            "roi_pct": -100.0,
            "status": "LIQUIDATION",
        }

    net_pnl = position_pnl - net_cost
    roi = (net_pnl / budget) * 100
    return {
        "btc_move_pct": btc_move_pct,
        "position_pnl": position_pnl,
        "costs": net_cost,
        "net_pnl": net_pnl,
        "roi_pct": roi,
        "status": "OK",
    }


def generate_pnl_scenarios(strategy: dict[str, Any], moves: list[int] | None = None) -> list[dict[str, Any]]:
    scenarios: list[dict[str, Any]] = []
    for btc_move in moves or PNL_MOVES:
        scenarios.append(
            calc_pnl_row(
                btc_move_pct=btc_move,
                direction=strategy["direction"],
                total_notional=float(strategy["total_notional"]),
                net_cost=float(strategy["net_cost"]),
                budget=float(strategy["budget"]),
                leverage=int(strategy["leverage"]),
            )
        )
    return scenarios


def calculate_manual(payload: dict[str, Any]) -> dict[str, Any]:
    strategy = calculate_strategy(**payload)
    scenarios = generate_pnl_scenarios(strategy)
    return {
        "strategy": strategy,
        "scenarios": scenarios,
    }


def _build_heatmap(results: list[dict[str, Any]], budget: float) -> dict[str, Any]:
    entry_sizes = [es for es in ENTRY_SIZE_OPTIONS if es <= budget]
    frequencies = FREQUENCY_OPTIONS

    best_by_pair: dict[tuple[float, int], dict[str, Any]] = {}
    for row in results:
        key = (float(row["entry_size"]), int(row["frequency_days"]))
        current = best_by_pair.get(key)
        if current is None or float(row["score"]) > float(current["score"]):
            best_by_pair[key] = row

    all_scores = [float(item["score"]) for item in best_by_pair.values()]
    min_score = min(all_scores) if all_scores else 0.0
    max_score = max(all_scores) if all_scores else 0.0

    rows: list[dict[str, Any]] = []
    for entry_size in entry_sizes:
        cells: list[dict[str, Any] | None] = []
        for frequency in frequencies:
            item = best_by_pair.get((float(entry_size), int(frequency)))
            if item is None:
                cells.append(None)
                continue

            score = float(item["score"])
            if math.isclose(max_score, min_score):
                normalized = 0.5
            else:
                normalized = (score - min_score) / (max_score - min_score)

            cells.append(
                {
                    "frequency_days": frequency,
                    "score": score,
                    "hold_days": int(item["hold_days"]),
                    "normalized": normalized,
                }
            )

        rows.append({"entry_size": entry_size, "cells": cells})

    return {
        "entry_sizes": entry_sizes,
        "frequencies": frequencies,
        "min_score": min_score,
        "max_score": max_score,
        "rows": rows,
    }


def find_optimal(
    *,
    budget: float,
    leverage: int,
    direction: str,
    order_type: str,
    funding_scenario: str,
    market_outlook: str,
    top_n: int = 15,
) -> dict[str, Any]:
    results: list[dict[str, Any]] = []

    for entry_size in ENTRY_SIZE_OPTIONS:
        if entry_size > budget:
            continue

        num_entries = calc_num_entries(budget, entry_size)
        if num_entries < 2 or num_entries > 40:
            continue

        for frequency_days in FREQUENCY_OPTIONS:
            build_days = (num_entries - 1) * frequency_days
            if build_days > 120:
                continue

            for hold_days in HOLD_OPTIONS:
                try:
                    strategy = calculate_strategy(
                        budget=budget,
                        leverage=leverage,
                        direction=direction,
                        entry_size=float(entry_size),
                        frequency_days=int(frequency_days),
                        hold_days=int(hold_days),
                        order_type=order_type,
                        funding_scenario=funding_scenario,
                        market_outlook=market_outlook,
                    )
                except ValueError:
                    continue

                results.append(strategy)

    if not results:
        raise ValueError("No valid strategy combinations for current inputs")

    results.sort(key=lambda item: float(item["score"]), reverse=True)

    best = results[0]
    top_strategies = results[:top_n]
    heatmap_data = _build_heatmap(results, budget)
    scenarios = generate_pnl_scenarios(best)

    return {
        "top_strategies": top_strategies,
        "best": best,
        "heatmap_data": heatmap_data,
        "scenarios": scenarios,
    }


def compare_long_short(
    *,
    budget: float,
    leverage: int,
    order_type: str,
    funding_scenario: str,
    market_outlook: str,
    top_n: int = 15,
) -> dict[str, Any]:
    long_data = find_optimal(
        budget=budget,
        leverage=leverage,
        direction="long",
        order_type=order_type,
        funding_scenario=funding_scenario,
        market_outlook=market_outlook,
        top_n=top_n,
    )
    short_data = find_optimal(
        budget=budget,
        leverage=leverage,
        direction="short",
        order_type=order_type,
        funding_scenario=funding_scenario,
        market_outlook=market_outlook,
        top_n=top_n,
    )

    best_long = long_data["best"]
    best_short = short_data["best"]

    comparison_rows: list[dict[str, Any]] = []
    for move in PNL_MOVES:
        long_row = calc_pnl_row(
            btc_move_pct=move,
            direction="long",
            total_notional=float(best_long["total_notional"]),
            net_cost=float(best_long["net_cost"]),
            budget=budget,
            leverage=leverage,
        )
        short_row = calc_pnl_row(
            btc_move_pct=move,
            direction="short",
            total_notional=float(best_short["total_notional"]),
            net_cost=float(best_short["net_cost"]),
            budget=budget,
            leverage=leverage,
        )
        comparison_rows.append(
            {
                "btc_move_pct": move,
                "long_net_pnl": long_row["net_pnl"],
                "long_roi_pct": long_row["roi_pct"],
                "long_status": long_row["status"],
                "short_net_pnl": short_row["net_pnl"],
                "short_roi_pct": short_row["roi_pct"],
                "short_status": short_row["status"],
            }
        )

    funding_comparison: list[dict[str, Any]] = []
    for scenario_name, funding_rate in FUNDING_SCENARIOS.items():
        long_variant = calculate_strategy(
            budget=budget,
            leverage=leverage,
            direction="long",
            entry_size=float(best_long["entry_size"]),
            frequency_days=int(best_long["frequency_days"]),
            hold_days=int(best_long["hold_days"]),
            order_type=order_type,
            funding_scenario=scenario_name,
            market_outlook=market_outlook,
        )
        short_variant = calculate_strategy(
            budget=budget,
            leverage=leverage,
            direction="short",
            entry_size=float(best_short["entry_size"]),
            frequency_days=int(best_short["frequency_days"]),
            hold_days=int(best_short["hold_days"]),
            order_type=order_type,
            funding_scenario=scenario_name,
            market_outlook=market_outlook,
        )
        funding_comparison.append(
            {
                "scenario": scenario_name,
                "funding_rate_8h": funding_rate,
                "long_income": long_variant["funding_income"],
                "long_cost": long_variant["funding_cost"],
                "short_income": short_variant["funding_income"],
                "short_cost": short_variant["funding_cost"],
            }
        )

    return {
        "best_long": best_long,
        "best_short": best_short,
        "long_top_strategies": long_data["top_strategies"],
        "short_top_strategies": short_data["top_strategies"],
        "scenarios": comparison_rows,
        "funding_comparison": funding_comparison,
    }
