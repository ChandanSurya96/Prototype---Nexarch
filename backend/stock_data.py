from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class StockMeta:
    ticker: str
    company_name: str
    exchange: str
    yahoo_symbol: str


# Focused starter universe for prototype; can be expanded easily.
STOCK_UNIVERSE: List[StockMeta] = [
    StockMeta("RELIANCE", "Reliance Industries Ltd.", "NSE", "RELIANCE.NS"),
    StockMeta("TCS", "Tata Consultancy Services Ltd.", "NSE", "TCS.NS"),
    StockMeta("INFY", "Infosys Ltd.", "NSE", "INFY.NS"),
    StockMeta("HDFCBANK", "HDFC Bank Ltd.", "NSE", "HDFCBANK.NS"),
    StockMeta("ICICIBANK", "ICICI Bank Ltd.", "NSE", "ICICIBANK.NS"),
    StockMeta("SBIN", "State Bank of India", "NSE", "SBIN.NS"),
    StockMeta("ITC", "ITC Ltd.", "NSE", "ITC.NS"),
    StockMeta("LT", "Larsen & Toubro Ltd.", "NSE", "LT.NS"),
    StockMeta("HINDUNILVR", "Hindustan Unilever Ltd.", "NSE", "HINDUNILVR.NS"),
    StockMeta("KOTAKBANK", "Kotak Mahindra Bank Ltd.", "NSE", "KOTAKBANK.NS"),
    StockMeta("RELIANCE", "Reliance Industries Ltd.", "BSE", "500325.BO"),
    StockMeta("TCS", "Tata Consultancy Services Ltd.", "BSE", "532540.BO"),
    StockMeta("INFY", "Infosys Ltd.", "BSE", "500209.BO"),
    StockMeta("HDFCBANK", "HDFC Bank Ltd.", "BSE", "500180.BO"),
    StockMeta("ICICIBANK", "ICICI Bank Ltd.", "BSE", "532174.BO"),
    StockMeta("SBIN", "State Bank of India", "BSE", "500112.BO"),
    StockMeta("ITC", "ITC Ltd.", "BSE", "500875.BO"),
    StockMeta("LT", "Larsen & Toubro Ltd.", "BSE", "500510.BO"),
    StockMeta("HINDUNILVR", "Hindustan Unilever Ltd.", "BSE", "500696.BO"),
    StockMeta("KOTAKBANK", "Kotak Mahindra Bank Ltd.", "BSE", "500247.BO"),
]


BY_EXCHANGE_TICKER: Dict[str, StockMeta] = {
    f"{item.exchange}:{item.ticker}": item for item in STOCK_UNIVERSE
}


def lookup_stock(ticker: str, exchange: Optional[str] = None) -> Optional[StockMeta]:
    normalized = ticker.strip().upper()

    if ":" in normalized:
        ex, t = normalized.split(":", 1)
        return BY_EXCHANGE_TICKER.get(f"{ex}:{t}")

    if exchange:
        return BY_EXCHANGE_TICKER.get(f"{exchange.strip().upper()}:{normalized}")

    # Prefer NSE for generic symbols.
    return BY_EXCHANGE_TICKER.get(f"NSE:{normalized}") or BY_EXCHANGE_TICKER.get(f"BSE:{normalized}")


def search_stocks(query: str, limit: int = 10) -> List[StockMeta]:
    q = query.strip().lower()
    if not q:
        return STOCK_UNIVERSE[:limit]

    scored: List[tuple[int, StockMeta]] = []
    for item in STOCK_UNIVERSE:
        ticker_hit = item.ticker.lower().startswith(q)
        company_hit = q in item.company_name.lower()
        if ticker_hit or company_hit:
            score = 0 if ticker_hit else 1
            scored.append((score, item))

    scored.sort(key=lambda x: (x[0], x[1].ticker, x[1].exchange))
    return [item for _, item in scored[:limit]]
