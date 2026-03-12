import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { StockMeta, StockQuote } from "../types";

function formatCompact(value: number | null) {
  if (value === null || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 2 }).format(value);
}

function formatMoney(value: number | null) {
  if (value === null || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

function PriceTable({ title, stocks }: { title: string; stocks: StockQuote[] }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Stock</th>
              <th>Price</th>
              <th>Change</th>
              <th>MCap</th>
              <th>Volume</th>
            </tr>
          </thead>
          <tbody>
            {stocks.map((s) => (
              <tr key={`${s.exchange}:${s.ticker}`}>
                <td>
                  <Link to={`/stock/${s.exchange}/${s.ticker}`}>{s.exchange}:{s.ticker}</Link>
                  <small>{s.company_name}</small>
                </td>
                <td>{formatMoney(s.current_price)}</td>
                <td className={(s.daily_change_pct || 0) >= 0 ? "pos" : "neg"}>
                  {formatMoney(s.daily_change_inr)} ({s.daily_change_pct?.toFixed(2) ?? "-"}%)
                </td>
                <td>{formatCompact(s.market_cap)}</td>
                <td>{formatCompact(s.volume)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [nseStocks, setNseStocks] = useState<StockQuote[]>([]);
  const [bseStocks, setBseStocks] = useState<StockQuote[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<StockMeta[]>([]);
  const [gainers, setGainers] = useState<StockQuote[]>([]);
  const [losers, setLosers] = useState<StockQuote[]>([]);

  useEffect(() => {
    api.listStocks("NSE", "", 10).then(setNseStocks).catch(() => setNseStocks([]));
    api.listStocks("BSE", "", 10).then(setBseStocks).catch(() => setBseStocks([]));
    api.trending().then((res) => {
      setGainers(res.gainers);
      setLosers(res.losers);
    });
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(() => {
      api.searchStocks(q).then(setSearchResults).catch(() => setSearchResults([]));
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const marketStatus = useMemo(() => {
    const indiaNow = new Date(
      new Date().toLocaleString("en-US", {
        timeZone: "Asia/Kolkata",
      }),
    );

    const day = indiaNow.getDay();
    const mins = indiaNow.getHours() * 60 + indiaNow.getMinutes();
    const isWeekday = day >= 1 && day <= 5;
    const open = mins >= 555 && mins <= 930; // 9:15 to 15:30
    return isWeekday && open ? "Market Open" : "Market Closed";
  }, []);

  return (
    <div className="page-grid">
      <section className="hero card">
        <p className="eyebrow">Home</p>
        <h2>Market + Creator Overview</h2>
        <p>Track Indian stocks, run paper trades, and discover performance-driven creators.</p>
        <p className={marketStatus === "Market Open" ? "pos" : "neg"}>{marketStatus}</p>

        <label className="search-block">
          <span>Search any NSE/BSE stock</span>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Reliance, INFY, HDFCBANK..."
          />
        </label>

        {searchResults.length > 0 ? (
          <ul className="autocomplete">
            {searchResults.map((item) => (
              <li key={`${item.exchange}:${item.ticker}`}>
                <Link to={`/stock/${item.exchange}/${item.ticker}`}>
                  {item.company_name} ({item.exchange}:{item.ticker})
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="card split-list">
        <div>
          <h2>Top Gainers</h2>
          {gainers.map((s) => (
            <p key={`g-${s.exchange}:${s.ticker}`}>
              <Link to={`/stock/${s.exchange}/${s.ticker}`}>{s.exchange}:{s.ticker}</Link>
              <span className="pos"> {s.daily_change_pct?.toFixed(2)}%</span>
            </p>
          ))}
        </div>
        <div>
          <h2>Top Losers</h2>
          {losers.map((s) => (
            <p key={`l-${s.exchange}:${s.ticker}`}>
              <Link to={`/stock/${s.exchange}/${s.ticker}`}>{s.exchange}:{s.ticker}</Link>
              <span className="neg"> {s.daily_change_pct?.toFixed(2)}%</span>
            </p>
          ))}
        </div>
      </section>

      <PriceTable title="NSE Listings" stocks={nseStocks} />
      <PriceTable title="BSE Listings" stocks={bseStocks} />
    </div>
  );
}
