import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import type { ChartPoint, StockQuote } from "../types";

type Props = {
  activeUser: string;
};

const TIMEFRAMES = ["1D", "1W", "1M", "1Y"] as const;

type Timeframe = (typeof TIMEFRAMES)[number];

function formatMoney(v: number | null) {
  if (v === null || Number.isNaN(v)) return "-";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(v);
}

export default function StockPage({ activeUser }: Props) {
  const { exchange = "NSE", ticker = "" } = useParams();
  const [quote, setQuote] = useState<StockQuote | null>(null);
  const [chart, setChart] = useState<ChartPoint[]>([]);
  const [timeframe, setTimeframe] = useState<Timeframe>("1D");
  const [quantity, setQuantity] = useState(1);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [q, c] = await Promise.all([
          api.stock(ticker, exchange),
          api.chart(ticker, exchange, timeframe),
        ]);

        if (!cancelled) {
          setQuote(q);
          setChart(c.points);
        }
      } catch {
        if (!cancelled) {
          setQuote(null);
          setChart([]);
        }
      }
    }

    load();
    const timer = setInterval(load, timeframe === "1D" ? 15000 : 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [exchange, ticker, timeframe]);

  const chartData = useMemo(
    () =>
      chart.map((p) => ({
        ...p,
        label: new Date(p.time).toLocaleString("en-IN", {
          month: "short",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
      })),
    [chart],
  );

  async function trade(type: "buy" | "sell") {
    setFeedback("");
    if (!activeUser) {
      setFeedback("Set your username first from the top bar.");
      return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFeedback("Quantity must be positive.");
      return;
    }

    try {
      setBusy(true);
      if (type === "buy") {
        await api.buy(activeUser, ticker, exchange, quantity);
        setFeedback(`Bought ${quantity} ${exchange}:${ticker}`);
      } else {
        await api.sell(activeUser, ticker, exchange, quantity);
        setFeedback(`Sold ${quantity} ${exchange}:${ticker}`);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Trade failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <section className="card hero">
        <p className="eyebrow">Stock</p>
        <h2>
          {exchange}:{ticker}
        </h2>
        <p>{quote?.company_name ?? "Loading company details..."}</p>

        <div className="kpis">
          <p>
            <span>Current Price</span>
            <strong>{formatMoney(quote?.current_price ?? null)}</strong>
          </p>
          <p>
            <span>Daily Change</span>
            <strong className={(quote?.daily_change_pct || 0) >= 0 ? "pos" : "neg"}>
              {formatMoney(quote?.daily_change_inr ?? null)} ({quote?.daily_change_pct?.toFixed(2) ?? "-"}%)
            </strong>
          </p>
          <p>
            <span>Market Cap</span>
            <strong>{quote?.market_cap ? quote.market_cap.toLocaleString("en-IN") : "-"}</strong>
          </p>
          <p>
            <span>Volume</span>
            <strong>{quote?.volume ? quote.volume.toLocaleString("en-IN") : "-"}</strong>
          </p>
        </div>
      </section>

      <section className="card">
        <div className="timeframe-row">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              className={tf === timeframe ? "active" : ""}
              onClick={() => setTimeframe(tf)}
              type="button"
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="stockFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1f7a58" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#1f7a58" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#d8dee9" />
              <XAxis dataKey="label" minTickGap={40} />
              <YAxis domain={["auto", "auto"]} />
              <Tooltip />
              <Area type="monotone" dataKey="close" stroke="#1f7a58" fill="url(#stockFill)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card trade-box">
        <h2>Paper Trade</h2>
        <p>All orders are simulated and stored in the backend database.</p>
        <label>
          Quantity
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value || 0))}
          />
        </label>

        <div className="row">
          <button type="button" onClick={() => trade("buy")} disabled={busy}>
            Buy
          </button>
          <button type="button" className="danger" onClick={() => trade("sell")} disabled={busy}>
            Sell
          </button>
          <Link to="/profile" className="link-btn">
            View My Portfolio
          </Link>
        </div>

        {feedback ? <p className="hint">{feedback}</p> : null}
      </section>
    </div>
  );
}
