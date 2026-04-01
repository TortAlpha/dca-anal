from __future__ import annotations

import httpx

BYBIT_TICKERS_URL = "https://api.bybit.com/v5/market/tickers"


async def _get_btc_ticker() -> dict:
    params = {"category": "linear", "symbol": "BTCUSDT"}
    timeout = httpx.Timeout(8.0)

    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get(BYBIT_TICKERS_URL, params=params)
        response.raise_for_status()
        payload = response.json()

    ticker_list = payload.get("result", {}).get("list", [])
    if not ticker_list:
        raise ValueError("Bybit response has no ticker data")

    return ticker_list[0]


async def get_btc_funding_rate() -> float:
    ticker = await _get_btc_ticker()
    return float(ticker["fundingRate"])


async def get_btc_price() -> float:
    ticker = await _get_btc_ticker()
    return float(ticker["lastPrice"])
