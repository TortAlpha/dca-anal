# DCA Trading Analytics

Web app for evaluating and optimizing DCA strategies on Bybit BTCUSDT perpetuals.

## Features

- Manual calculator (`/api/calculate`)
- Strategy optimizer (`/api/optimize`) with top strategies and heatmap
- Long vs Short best-strategy comparison (`/api/compare`)
- Optional live endpoints for Bybit public ticker data
- Single-page frontend with Chart.js visualizations

## Tech Stack

- Python 3.11+
- FastAPI + Jinja2
- Vanilla JS + Tailwind CDN + Chart.js CDN

## Local Run

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open `http://localhost:8000`.

## Docker Run

```bash
docker compose up --build
```

App is available at `http://localhost:8000`.

## Project Structure

```text
.
├── app.py
├── engine.py
├── models.py
├── bybit_api.py
├── static/
│   ├── app.js
│   └── style.css
├── templates/
│   └── index.html
├── plan.md
├── requirements.txt
├── Dockerfile
└── docker-compose.yml
```

## API Endpoints

- `GET /` - main SPA page
- `POST /api/calculate` - calculate metrics for a specific setup
- `POST /api/optimize` - return optimal strategies and heatmap
- `POST /api/compare` - compare best long vs short strategies
- `GET /api/live/funding-rate` - current funding rate from Bybit (optional)
- `GET /api/live/price` - current BTC price from Bybit (optional)

## Notes

- No database is used. Everything is computed in-memory on each request.
- Fees are always calculated from notional (margin x leverage).
- Funding is computed 3 times per day (8h intervals) with position growth during DCA build phase.
