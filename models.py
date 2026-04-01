from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field, model_validator


class Direction(str, Enum):
    long = "long"
    short = "short"


class OrderType(str, Enum):
    market = "market"
    limit = "limit"


class FundingScenario(str, Enum):
    current = "current"
    avg_bull = "avg_bull"
    extreme = "extreme"
    negative = "negative"


class MarketOutlook(str, Enum):
    bullish = "bullish"
    sideways = "sideways"
    bearish = "bearish"


class CalculateRequest(BaseModel):
    budget: float = Field(default=40, ge=10, le=1000)
    leverage: int = Field(default=2, ge=1, le=10)
    direction: Direction = Direction.long
    entry_size: float = Field(default=2, ge=1)
    frequency_days: int = Field(default=3, ge=1, le=14)
    hold_days: int = Field(default=7, ge=0, le=90)
    order_type: OrderType = OrderType.market
    funding_scenario: FundingScenario = FundingScenario.current
    market_outlook: MarketOutlook = MarketOutlook.sideways

    @model_validator(mode="after")
    def _validate_entry_size(self) -> "CalculateRequest":
        if self.entry_size > self.budget:
            raise ValueError("entry_size must be <= budget")
        return self


class OptimizeRequest(BaseModel):
    budget: float = Field(default=40, ge=10, le=1000)
    leverage: int = Field(default=2, ge=1, le=10)
    direction: Direction = Direction.long
    order_type: OrderType = OrderType.market
    funding_scenario: FundingScenario = FundingScenario.current
    market_outlook: MarketOutlook = MarketOutlook.sideways
    top_n: int = Field(default=15, ge=1, le=50)


class CompareRequest(BaseModel):
    budget: float = Field(default=40, ge=10, le=1000)
    leverage: int = Field(default=2, ge=1, le=10)
    order_type: OrderType = OrderType.market
    funding_scenario: FundingScenario = FundingScenario.current
    market_outlook: MarketOutlook = MarketOutlook.sideways
    top_n: int = Field(default=15, ge=1, le=50)
