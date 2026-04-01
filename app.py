from __future__ import annotations

from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from bybit_api import get_btc_funding_rate, get_btc_price
from engine import calculate_manual, compare_long_short, find_optimal
from models import CalculateRequest, CompareRequest, OptimizeRequest

BASE_DIR = Path(__file__).parent

app = FastAPI(title="DCA Trading Analytics")
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))


@app.get("/", response_class=HTMLResponse)
async def index(request: Request) -> HTMLResponse:
    return templates.TemplateResponse("index.html", {"request": request})


@app.post("/api/calculate")
async def api_calculate(payload: CalculateRequest) -> dict:
    try:
        return calculate_manual(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/optimize")
async def api_optimize(payload: OptimizeRequest) -> dict:
    try:
        return find_optimal(**payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/compare")
async def api_compare(payload: CompareRequest) -> dict:
    try:
        return compare_long_short(**payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/live/funding-rate")
async def api_live_funding_rate() -> dict:
    try:
        funding_rate = await get_btc_funding_rate()
        return {"ok": True, "funding_rate": funding_rate}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "funding_rate": None, "error": str(exc)}


@app.get("/api/live/price")
async def api_live_price() -> dict:
    try:
        price = await get_btc_price()
        return {"ok": True, "price": price}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "price": None, "error": str(exc)}


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=False)
