# Indian Social Stock Trading Prototype

Full-stack prototype for Indian social paper trading.

## Stack
- Frontend: React + TypeScript + Vite
- Backend: Flask + SQLAlchemy + yfinance
- Database: SQLite by default (`backend/stonks.db`), PostgreSQL via `DATABASE_URL`

## Features
- NSE and BSE stock listing support
- Stock details with current price, market cap, volume, and daily change
- Real-time/near real-time charts with 1D, 1W, 1M, 1Y timeframes
- Stock search (ticker/company) with fast autocomplete
- Username-only profile loading/creation (no passwords)
- Paper trading: buy/sell simulated orders
- Portfolio holdings and transaction history
- Social user search with popup portfolio view
- Creator discovery leaderboard ranked by portfolio returns
- Prototype subscription flow for creator-follow model
- One-click copy-portfolio simulation with budget allocation

## Backend Setup
```bash
cd backend
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

Backend runs on `http://localhost:5000`.

## Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies `/api` to Flask.

## API Endpoints
### User
- `POST /api/create-user`
- `GET /api/user/<username>`
- `GET /api/search-user?q=...`

### Stocks
- `GET /api/stocks?exchange=NSE|BSE&limit=20`
- `GET /api/stock/<ticker>?exchange=NSE|BSE`
- `GET /api/search-stock?q=...`
- `GET /api/stock/<ticker>/chart?exchange=NSE|BSE&timeframe=1D|1W|1M|1Y`
- `GET /api/trending`

### Trading / Portfolio
- `POST /api/buy`
- `POST /api/sell`
- `GET /api/portfolio/<username>`
- `GET /api/transactions/<username>`
- `GET /api/social/<username>`
- `GET /api/creators?limit=20`
- `POST /api/subscribe`
- `GET /api/subscriptions/<username>`
- `POST /api/copy-portfolio`

## Notes
- This is paper trading only. No real order execution is performed.
- Market data comes from Yahoo Finance via `yfinance` and may be delayed.
- To use PostgreSQL, set `DATABASE_URL` in backend environment, for example:
  - `postgresql+psycopg2://user:password@localhost:5432/stonks`
