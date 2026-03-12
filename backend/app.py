from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from math import sin
from typing import Dict, List, Optional, Tuple

import yfinance as yf
from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy

from stock_data import STOCK_UNIVERSE, StockMeta, lookup_stock, search_stocks


app = Flask(__name__)
CORS(app)

app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("DATABASE_URL", "sqlite:///stonks.db")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(64), unique=True, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class Trade(db.Model):
    __tablename__ = "trades"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(64), db.ForeignKey("users.username"), nullable=False, index=True)
    stock_ticker = db.Column(db.String(64), nullable=False, index=True)
    exchange = db.Column(db.String(8), nullable=False, default="NSE")
    trade_type = db.Column(db.String(8), nullable=False)  # buy | sell
    quantity = db.Column(db.Integer, nullable=False)
    price = db.Column(db.Float, nullable=False)
    timestamp = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class CreatorSubscription(db.Model):
    __tablename__ = "creator_subscriptions"

    id = db.Column(db.Integer, primary_key=True)
    follower_username = db.Column(db.String(64), db.ForeignKey("users.username"), nullable=False, index=True)
    creator_username = db.Column(db.String(64), db.ForeignKey("users.username"), nullable=False, index=True)
    monthly_price = db.Column(db.Float, nullable=False, default=199.0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    __table_args__ = (
        db.UniqueConstraint("follower_username", "creator_username", name="uq_subscriber_pair"),
    )


with app.app_context():
    db.create_all()


def normalize_username(username: str) -> str:
    return username.strip().lower()


def parse_ticker_and_exchange(raw_ticker: str, exchange_hint: Optional[str]) -> Tuple[str, str]:
    token = raw_ticker.strip().upper()
    if ":" in token:
        ex, ticker = token.split(":", 1)
        return ticker, ex

    exchange = (exchange_hint or "NSE").strip().upper()
    return token, exchange


def serialize_stock_meta(stock: StockMeta) -> Dict:
    return {
        "ticker": stock.ticker,
        "company_name": stock.company_name,
        "exchange": stock.exchange,
        "symbol": f"{stock.exchange}:{stock.ticker}",
        "yahoo_symbol": stock.yahoo_symbol,
    }


_quote_cache: Dict[str, Dict] = {}
_chart_cache: Dict[str, Dict] = {}

QUOTE_TTL_SECONDS = 45
CHART_TTL_SECONDS = 120
YF_BACKOFF_SECONDS = 120
_yf_backoff_until = 0.0

FALLBACK_BASE_PRICES = {
    "RELIANCE": 2890.0,
    "TCS": 4025.0,
    "INFY": 1760.0,
    "HDFCBANK": 1645.0,
    "ICICIBANK": 1235.0,
    "SBIN": 768.0,
    "ITC": 438.0,
    "LT": 3568.0,
    "HINDUNILVR": 2510.0,
    "KOTAKBANK": 1788.0,
}


def _now_ts() -> float:
    return datetime.now(timezone.utc).timestamp()


def _safe_float(value) -> Optional[float]:
    if value is None:
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if parsed != parsed:  # NaN check
        return None
    return parsed


def _coalesce(*values) -> Optional[float]:
    for value in values:
        parsed = _safe_float(value)
        if parsed is not None:
            return parsed
    return None


def _is_rate_limited(exc: Exception) -> bool:
    name = exc.__class__.__name__
    msg = str(exc).lower()
    return "ratelimit" in name.lower() or "too many requests" in msg or "rate limit" in msg


def _provider_blocked() -> bool:
    return _now_ts() < _yf_backoff_until


def _activate_backoff() -> None:
    global _yf_backoff_until
    _yf_backoff_until = _now_ts() + YF_BACKOFF_SECONDS


def _build_quote_payload(
    stock: StockMeta,
    current: Optional[float],
    previous_close: Optional[float],
    market_cap: Optional[float],
    volume: Optional[float],
    source: str,
) -> Dict:
    change = None
    pct = None
    if current is not None and previous_close not in (None, 0):
        change = float(current - previous_close)
        pct = float((change / previous_close) * 100)

    return {
        **serialize_stock_meta(stock),
        "current_price": float(current) if current is not None else None,
        "previous_close": float(previous_close) if previous_close is not None else None,
        "market_cap": float(market_cap) if market_cap is not None else None,
        "volume": int(volume) if volume is not None else None,
        "daily_change_inr": change,
        "daily_change_pct": pct,
        "currency": "INR",
        "data_source": source,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def _fallback_quote(stock: StockMeta, cached: Optional[Dict]) -> Dict:
    if cached:
        stale = dict(cached)
        stale["data_source"] = "cache-stale"
        stale["updated_at"] = datetime.now(timezone.utc).isoformat()
        return stale

    base = FALLBACK_BASE_PRICES.get(stock.ticker, 1000.0)
    previous = round(base * 0.995, 2)
    market_cap = base * 1_000_000_000
    volume = 1_000_000
    return _build_quote_payload(stock, base, previous, market_cap, volume, "fallback")


def fetch_quote(stock: StockMeta) -> Dict:
    cache_key = f"{stock.exchange}:{stock.ticker}"
    now_ts = _now_ts()

    cached = _quote_cache.get(cache_key)
    if cached and now_ts - cached["ts"] <= QUOTE_TTL_SECONDS:
        return cached["data"]

    if _provider_blocked():
        return _fallback_quote(stock, cached["data"] if cached else None)

    try:
        ticker = yf.Ticker(stock.yahoo_symbol)
        fi = ticker.fast_info

        # yfinance has used both camelCase and snake_case across versions.
        current = _coalesce(fi.get("lastPrice"), fi.get("last_price"), fi.get("regularMarketPrice"))
        previous_close = _coalesce(
            fi.get("previousClose"),
            fi.get("previous_close"),
            fi.get("regularMarketPreviousClose"),
        )
        market_cap = _coalesce(fi.get("marketCap"), fi.get("market_cap"))
        volume = _coalesce(
            fi.get("lastVolume"),
            fi.get("last_volume"),
            fi.get("tenDayAverageVolume"),
            fi.get("ten_day_average_volume"),
        )

        if current is None or previous_close is None or volume is None:
            hist = ticker.history(period="5d", interval="1d", auto_adjust=False)
            if not hist.empty:
                closes = hist["Close"].dropna()
                vols = hist["Volume"].dropna()
                if current is None and len(closes) >= 1:
                    current = _safe_float(closes.iloc[-1])
                if previous_close is None:
                    if len(closes) >= 2:
                        previous_close = _safe_float(closes.iloc[-2])
                    elif len(closes) >= 1:
                        previous_close = _safe_float(closes.iloc[-1])
                if volume is None and len(vols) >= 1:
                    volume = _safe_float(vols.iloc[-1])

        payload = _build_quote_payload(stock, current, previous_close, market_cap, volume, "live")
    except Exception as exc:
        if _is_rate_limited(exc):
            _activate_backoff()
        return _fallback_quote(stock, cached["data"] if cached else None)

    if payload["current_price"] is None:
        return _fallback_quote(stock, cached["data"] if cached else None)

    _quote_cache[cache_key] = {"ts": now_ts, "data": payload}
    return payload


def _fallback_chart(stock: StockMeta, timeframe: str) -> List[Dict]:
    tf = timeframe.upper()
    points_count = {"1D": 78, "1W": 65, "1M": 80, "1Y": 120}.get(tf, 78)
    step_seconds = {"1D": 300, "1W": 1800, "1M": 14400, "1Y": 86400}.get(tf, 300)

    base = fetch_quote(stock).get("current_price") or FALLBACK_BASE_PRICES.get(stock.ticker, 1000.0)
    now = datetime.now(timezone.utc)
    points: List[Dict] = []
    for i in range(points_count):
        ts = now - timedelta(seconds=(points_count - i) * step_seconds)
        wave = sin(i / 6.0) * (base * 0.002)
        drift = ((i / max(points_count, 1)) - 0.5) * (base * 0.01)
        close = max(1.0, base + wave + drift)
        open_p = max(1.0, close - wave * 0.4)
        high = max(open_p, close) + abs(wave * 0.2)
        low = min(open_p, close) - abs(wave * 0.2)
        volume = 500_000 + (i * 2500)
        points.append(
            {
                "time": ts.isoformat(),
                "open": round(open_p, 2),
                "high": round(high, 2),
                "low": round(low, 2),
                "close": round(close, 2),
                "volume": float(volume),
            }
        )
    return points


def fetch_chart(stock: StockMeta, timeframe: str) -> List[Dict]:
    cache_key = f"{stock.exchange}:{stock.ticker}:{timeframe.upper()}"
    now_ts = _now_ts()
    cached = _chart_cache.get(cache_key)
    if cached and now_ts - cached["ts"] <= CHART_TTL_SECONDS:
        return cached["data"]

    if _provider_blocked():
        return cached["data"] if cached else _fallback_chart(stock, timeframe)

    tf = timeframe.upper()
    mapping = {
        "1D": ("1d", "5m"),
        "1W": ("5d", "30m"),
        "1M": ("1mo", "1h"),
        "1Y": ("1y", "1d"),
    }
    period, interval = mapping.get(tf, mapping["1D"])

    try:
        hist = yf.Ticker(stock.yahoo_symbol).history(period=period, interval=interval)
        points: List[Dict] = []
        if hist.empty:
            points = _fallback_chart(stock, timeframe)
        else:
            for ts, row in hist.iterrows():
                dt = ts.to_pydatetime() if hasattr(ts, "to_pydatetime") else ts
                points.append(
                    {
                        "time": dt.replace(tzinfo=timezone.utc).isoformat() if dt.tzinfo is None else dt.astimezone(timezone.utc).isoformat(),
                        "open": float(row.get("Open", 0.0)),
                        "high": float(row.get("High", 0.0)),
                        "low": float(row.get("Low", 0.0)),
                        "close": float(row.get("Close", 0.0)),
                        "volume": float(row.get("Volume", 0.0)),
                    }
                )
    except Exception as exc:
        if _is_rate_limited(exc):
            _activate_backoff()
        points = cached["data"] if cached else _fallback_chart(stock, timeframe)

    _chart_cache[cache_key] = {"ts": now_ts, "data": points}
    return points


def get_or_create_user(username: str) -> User:
    normalized = normalize_username(username)
    user = User.query.filter_by(username=normalized).first()
    if user:
        return user

    user = User(username=normalized)
    db.session.add(user)
    db.session.commit()
    return user


def trades_for_user(username: str) -> List[Trade]:
    normalized = normalize_username(username)
    return (
        Trade.query.filter_by(username=normalized)
        .order_by(Trade.timestamp.asc(), Trade.id.asc())
        .all()
    )


def compute_holdings(username: str) -> Dict[str, Dict]:
    holdings: Dict[str, Dict] = {}

    for trade in trades_for_user(username):
        key = f"{trade.exchange}:{trade.stock_ticker}"
        entry = holdings.setdefault(
            key,
            {
                "ticker": trade.stock_ticker,
                "exchange": trade.exchange,
                "quantity": 0,
                "total_cost": 0.0,
            },
        )

        if trade.trade_type == "buy":
            entry["quantity"] += trade.quantity
            entry["total_cost"] += trade.quantity * trade.price
        else:
            if entry["quantity"] <= 0:
                continue
            avg_cost = entry["total_cost"] / entry["quantity"]
            qty_to_reduce = min(entry["quantity"], trade.quantity)
            entry["quantity"] -= qty_to_reduce
            entry["total_cost"] -= avg_cost * qty_to_reduce

    for key in list(holdings.keys()):
        if holdings[key]["quantity"] <= 0:
            holdings.pop(key)

    return holdings


def build_portfolio_response(username: str) -> Dict:
    normalized = normalize_username(username)
    user = User.query.filter_by(username=normalized).first()
    if not user:
        return {"username": normalized, "holdings": [], "transactions": [], "summary": {"total_value": 0.0, "total_cost": 0.0, "unrealized_pnl": 0.0}}

    holdings_map = compute_holdings(normalized)
    holdings_payload = []
    total_value = 0.0
    total_cost = 0.0

    for key, item in holdings_map.items():
        stock = lookup_stock(item["ticker"], item["exchange"])
        quote = fetch_quote(stock) if stock else None

        quantity = item["quantity"]
        avg_price = item["total_cost"] / quantity if quantity else 0.0
        current_price = quote["current_price"] if quote and quote["current_price"] is not None else avg_price
        position_value = quantity * current_price
        pnl = position_value - item["total_cost"]

        total_value += position_value
        total_cost += item["total_cost"]

        holdings_payload.append(
            {
                "symbol": key,
                "ticker": item["ticker"],
                "exchange": item["exchange"],
                "quantity": quantity,
                "average_buy_price": round(avg_price, 2),
                "current_price": round(current_price, 2),
                "profit_loss": round(pnl, 2),
                "market_value": round(position_value, 2),
            }
        )

    transactions = [
        {
            "id": t.id,
            "username": t.username,
            "stock_ticker": t.stock_ticker,
            "exchange": t.exchange,
            "type": t.trade_type,
            "quantity": t.quantity,
            "price": t.price,
            "timestamp": t.timestamp.isoformat(),
        }
        for t in Trade.query.filter_by(username=normalized).order_by(Trade.timestamp.desc(), Trade.id.desc()).all()
    ]

    return {
        "username": normalized,
        "holdings": holdings_payload,
        "transactions": transactions,
        "summary": {
            "total_value": round(total_value, 2),
            "total_cost": round(total_cost, 2),
            "unrealized_pnl": round(total_value - total_cost, 2),
        },
    }


def creator_stats_for_user(username: str) -> Dict:
    portfolio = build_portfolio_response(username)
    total_value = portfolio["summary"]["total_value"]
    total_cost = portfolio["summary"]["total_cost"]
    pnl = portfolio["summary"]["unrealized_pnl"]
    trades_count = len(portfolio["transactions"])
    return_pct = 0.0 if total_cost <= 0 else (pnl / total_cost) * 100.0
    subscribers_count = CreatorSubscription.query.filter_by(creator_username=portfolio["username"]).count()

    # Heuristic for a prototype "verified" badge.
    verified = trades_count >= 5 and total_value >= 5000

    return {
        "username": portfolio["username"],
        "portfolio_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "unrealized_pnl": round(pnl, 2),
        "return_pct": round(return_pct, 2),
        "trades_count": trades_count,
        "holdings_count": len(portfolio["holdings"]),
        "subscribers_count": subscribers_count,
        "verified": verified,
    }


def creator_leaderboard(limit: int = 20) -> List[Dict]:
    users = User.query.order_by(User.username.asc()).all()
    stats: List[Dict] = []
    for user in users:
        creator = creator_stats_for_user(user.username)
        if creator["trades_count"] <= 0:
            continue
        stats.append(creator)

    stats.sort(key=lambda item: (item["return_pct"], item["portfolio_value"], item["subscribers_count"]), reverse=True)
    return stats[:limit]


@app.errorhandler(Exception)
def handle_error(exc):
    return jsonify({"error": str(exc)}), 500


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "ts": datetime.now(timezone.utc).isoformat()})


@app.post("/api/create-user")
def create_user():
    payload = request.get_json(silent=True) or {}
    username = payload.get("username", "")
    if not username.strip():
        return jsonify({"error": "username is required"}), 400

    user = get_or_create_user(username)
    return jsonify({"id": user.id, "username": user.username, "created_at": user.created_at.isoformat()})


@app.get("/api/user/<username>")
def get_user(username: str):
    normalized = normalize_username(username)
    user = User.query.filter_by(username=normalized).first()
    if not user:
        return jsonify({"error": "user not found"}), 404

    return jsonify({"id": user.id, "username": user.username, "created_at": user.created_at.isoformat()})


@app.get("/api/search-user")
def search_user():
    q = (request.args.get("q") or "").strip().lower()
    limit = int(request.args.get("limit", 15))
    if limit <= 0:
        limit = 15
    if limit > 50:
        limit = 50
    if not q:
        return jsonify([])

    users = (
        User.query.filter(User.username.ilike(f"%{q}%"))
        .order_by(User.username.asc())
        .limit(limit)
        .all()
    )
    return jsonify([{"username": u.username, "created_at": u.created_at.isoformat()} for u in users])


@app.get("/api/stocks")
def list_stocks():
    exchange = (request.args.get("exchange") or "").strip().upper()
    q = (request.args.get("q") or "").strip()
    limit = int(request.args.get("limit", 20))
    if limit > 50:
        limit = 50

    universe = search_stocks(q, limit=200) if q else STOCK_UNIVERSE
    if exchange:
        universe = [s for s in universe if s.exchange == exchange]

    selected = universe[:limit]
    return jsonify([fetch_quote(stock) for stock in selected])


@app.get("/api/search-stock")
def search_stock():
    q = (request.args.get("q") or "").strip()
    limit = int(request.args.get("limit", 10))
    if limit > 30:
        limit = 30

    stocks = search_stocks(q, limit=limit)
    return jsonify([serialize_stock_meta(stock) for stock in stocks])


@app.get("/api/stock/<ticker>")
def get_stock(ticker: str):
    exchange = request.args.get("exchange")
    stock = lookup_stock(ticker, exchange)
    if not stock:
        return jsonify({"error": "stock not found"}), 404

    return jsonify(fetch_quote(stock))


@app.get("/api/stock/<ticker>/chart")
def get_stock_chart(ticker: str):
    exchange = request.args.get("exchange")
    timeframe = (request.args.get("timeframe") or "1D").upper()

    stock = lookup_stock(ticker, exchange)
    if not stock:
        return jsonify({"error": "stock not found"}), 404

    points = fetch_chart(stock, timeframe)
    return jsonify({"symbol": f"{stock.exchange}:{stock.ticker}", "timeframe": timeframe, "points": points})


@app.get("/api/trending")
def trending():
    q = [fetch_quote(stock) for stock in STOCK_UNIVERSE[:14]]
    valid = [item for item in q if item.get("daily_change_pct") is not None]

    gainers = sorted(valid, key=lambda x: x["daily_change_pct"], reverse=True)[:5]
    losers = sorted(valid, key=lambda x: x["daily_change_pct"])[:5]

    return jsonify({"gainers": gainers, "losers": losers})


def validate_trade_payload(payload: Dict):
    username = payload.get("username", "")
    ticker_raw = payload.get("stock_ticker", "")
    exchange_raw = payload.get("exchange")
    quantity = payload.get("quantity")

    if not username or not str(username).strip():
        return None, (jsonify({"error": "username is required"}), 400)

    if not ticker_raw or not str(ticker_raw).strip():
        return None, (jsonify({"error": "stock_ticker is required"}), 400)

    try:
        quantity = int(quantity)
    except Exception:
        return None, (jsonify({"error": "quantity must be an integer"}), 400)

    if quantity <= 0:
        return None, (jsonify({"error": "quantity must be positive"}), 400)

    ticker, exchange = parse_ticker_and_exchange(ticker_raw, exchange_raw)
    stock = lookup_stock(ticker, exchange)
    if not stock:
        return None, (jsonify({"error": "stock not found"}), 404)

    user = get_or_create_user(str(username))
    quote = fetch_quote(stock)
    price = quote.get("current_price")
    if price is None:
        return None, (jsonify({"error": "price unavailable for stock"}), 400)

    return {
        "user": user,
        "stock": stock,
        "quantity": quantity,
        "price": float(price),
    }, None


@app.post("/api/buy")
def buy_stock():
    payload = request.get_json(silent=True) or {}
    trade_data, error = validate_trade_payload(payload)
    if error:
        return error

    trade = Trade(
        username=trade_data["user"].username,
        stock_ticker=trade_data["stock"].ticker,
        exchange=trade_data["stock"].exchange,
        trade_type="buy",
        quantity=trade_data["quantity"],
        price=trade_data["price"],
    )
    db.session.add(trade)
    db.session.commit()

    return jsonify({"message": "buy order executed", "trade_id": trade.id, "price": trade.price})


@app.post("/api/sell")
def sell_stock():
    payload = request.get_json(silent=True) or {}
    trade_data, error = validate_trade_payload(payload)
    if error:
        return error

    username = trade_data["user"].username
    ticker = trade_data["stock"].ticker
    exchange = trade_data["stock"].exchange

    holdings = compute_holdings(username)
    key = f"{exchange}:{ticker}"
    available = holdings.get(key, {}).get("quantity", 0)
    if available < trade_data["quantity"]:
        return jsonify({"error": f"insufficient quantity to sell. available={available}"}), 400

    trade = Trade(
        username=username,
        stock_ticker=ticker,
        exchange=exchange,
        trade_type="sell",
        quantity=trade_data["quantity"],
        price=trade_data["price"],
    )
    db.session.add(trade)
    db.session.commit()

    return jsonify({"message": "sell order executed", "trade_id": trade.id, "price": trade.price})


@app.get("/api/portfolio/<username>")
def portfolio(username: str):
    response = build_portfolio_response(username)
    return jsonify(response)


@app.get("/api/transactions/<username>")
def transactions(username: str):
    normalized = normalize_username(username)
    rows = Trade.query.filter_by(username=normalized).order_by(Trade.timestamp.desc(), Trade.id.desc()).all()
    return jsonify(
        [
            {
                "id": t.id,
                "username": t.username,
                "stock_ticker": t.stock_ticker,
                "exchange": t.exchange,
                "type": t.trade_type,
                "quantity": t.quantity,
                "price": t.price,
                "timestamp": t.timestamp.isoformat(),
            }
            for t in rows
        ]
    )


@app.get("/api/social/<username>")
def social_profile(username: str):
    return jsonify(build_portfolio_response(username))


@app.get("/api/creators")
def list_creators():
    limit = int(request.args.get("limit", 20))
    if limit <= 0:
        limit = 20
    if limit > 50:
        limit = 50

    return jsonify(creator_leaderboard(limit))


@app.post("/api/subscribe")
def subscribe_creator():
    payload = request.get_json(silent=True) or {}
    follower_raw = payload.get("follower_username", "")
    creator_raw = payload.get("creator_username", "")
    monthly_price = payload.get("monthly_price", 199)

    if not follower_raw or not str(follower_raw).strip():
        return jsonify({"error": "follower_username is required"}), 400
    if not creator_raw or not str(creator_raw).strip():
        return jsonify({"error": "creator_username is required"}), 400

    follower = normalize_username(str(follower_raw))
    creator = normalize_username(str(creator_raw))
    if follower == creator:
        return jsonify({"error": "cannot subscribe to yourself"}), 400

    creator_user = User.query.filter_by(username=creator).first()
    if not creator_user:
        return jsonify({"error": "creator not found"}), 404

    creator_stats = creator_stats_for_user(creator)
    if creator_stats["trades_count"] <= 0:
        return jsonify({"error": "creator has no portfolio activity yet"}), 400

    try:
        monthly_price = float(monthly_price)
    except Exception:
        return jsonify({"error": "monthly_price must be numeric"}), 400
    if monthly_price < 0:
        return jsonify({"error": "monthly_price cannot be negative"}), 400

    get_or_create_user(follower)

    existing = CreatorSubscription.query.filter_by(
        follower_username=follower,
        creator_username=creator,
    ).first()
    if existing:
        return jsonify(
            {
                "message": "already subscribed",
                "follower_username": existing.follower_username,
                "creator_username": existing.creator_username,
                "monthly_price": existing.monthly_price,
                "created_at": existing.created_at.isoformat(),
            }
        )

    row = CreatorSubscription(
        follower_username=follower,
        creator_username=creator,
        monthly_price=monthly_price,
    )
    db.session.add(row)
    db.session.commit()

    return jsonify(
        {
            "message": "subscription created",
            "follower_username": row.follower_username,
            "creator_username": row.creator_username,
            "monthly_price": row.monthly_price,
            "created_at": row.created_at.isoformat(),
        }
    )


@app.get("/api/subscriptions/<username>")
def list_subscriptions(username: str):
    normalized = normalize_username(username)
    rows = (
        CreatorSubscription.query.filter_by(follower_username=normalized)
        .order_by(CreatorSubscription.created_at.desc(), CreatorSubscription.id.desc())
        .all()
    )

    payload = []
    for row in rows:
        stats = creator_stats_for_user(row.creator_username)
        payload.append(
            {
                "id": row.id,
                "follower_username": row.follower_username,
                "creator_username": row.creator_username,
                "monthly_price": row.monthly_price,
                "created_at": row.created_at.isoformat(),
                "creator_stats": stats,
            }
        )
    return jsonify(payload)


@app.post("/api/copy-portfolio")
def copy_portfolio():
    payload = request.get_json(silent=True) or {}
    source_raw = payload.get("source_username", "")
    target_raw = payload.get("target_username", "")

    if not source_raw or not str(source_raw).strip():
        return jsonify({"error": "source_username is required"}), 400
    if not target_raw or not str(target_raw).strip():
        return jsonify({"error": "target_username is required"}), 400

    source = normalize_username(str(source_raw))
    target = normalize_username(str(target_raw))
    if source == target:
        return jsonify({"error": "source and target must be different users"}), 400

    source_portfolio = build_portfolio_response(source)
    holdings = source_portfolio.get("holdings", [])
    if not holdings:
        return jsonify({"error": "source portfolio has no holdings"}), 400

    source_total = float(source_portfolio["summary"]["total_value"] or 0.0)
    if source_total <= 0:
        source_total = sum(float(h.get("market_value", 0.0) or 0.0) for h in holdings)
    if source_total <= 0:
        return jsonify({"error": "source portfolio value is zero"}), 400

    budget_raw = payload.get("budget", source_total)
    try:
        budget = float(budget_raw)
    except Exception:
        return jsonify({"error": "budget must be numeric"}), 400
    if budget <= 0:
        return jsonify({"error": "budget must be positive"}), 400

    get_or_create_user(target)

    executed_orders: List[Dict] = []
    sorted_holdings = sorted(holdings, key=lambda h: float(h.get("market_value", 0.0) or 0.0), reverse=True)
    for holding in sorted_holdings:
        ticker = str(holding.get("ticker", "")).strip().upper()
        exchange = str(holding.get("exchange", "")).strip().upper()
        if not ticker or not exchange:
            continue

        market_value = float(holding.get("market_value", 0.0) or 0.0)
        if market_value <= 0:
            continue
        allocation = budget * (market_value / source_total)
        if allocation <= 0:
            continue

        stock = lookup_stock(ticker, exchange)
        quote = fetch_quote(stock) if stock else None
        current_price = quote.get("current_price") if quote else None
        if current_price is None:
            current_price = float(holding.get("current_price", 0.0) or 0.0)
        if current_price <= 0:
            continue

        quantity = int(allocation / current_price)
        if quantity <= 0:
            continue

        trade = Trade(
            username=target,
            stock_ticker=ticker,
            exchange=exchange,
            trade_type="buy",
            quantity=quantity,
            price=float(current_price),
        )
        db.session.add(trade)
        executed_orders.append(
            {
                "symbol": f"{exchange}:{ticker}",
                "quantity": quantity,
                "price": round(float(current_price), 2),
                "amount": round(quantity * float(current_price), 2),
            }
        )

    if not executed_orders:
        return jsonify({"error": "budget too small to copy any position"}), 400

    db.session.commit()
    total_deployed = round(sum(order["amount"] for order in executed_orders), 2)
    return jsonify(
        {
            "message": "portfolio copied",
            "source_username": source,
            "target_username": target,
            "budget": round(budget, 2),
            "deployed_amount": total_deployed,
            "orders_count": len(executed_orders),
            "orders": executed_orders,
        }
    )


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=True)
