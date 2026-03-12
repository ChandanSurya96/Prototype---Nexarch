import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { PortfolioResponse } from "../types";

type Props = {
  activeUser: string;
};

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

export default function ProfilePage({ activeUser }: Props) {
  const [data, setData] = useState<PortfolioResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!activeUser) return;

    let cancelled = false;

    async function load() {
      try {
        const portfolio = await api.portfolio(activeUser);
        if (!cancelled) {
          setData(portfolio);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load portfolio");
        }
      }
    }

    load();
    const timer = setInterval(load, 15000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeUser]);

  const hasHoldings = useMemo(() => (data?.holdings?.length || 0) > 0, [data]);

  if (!activeUser) {
    return (
      <section className="card">
        <h2>Profile</h2>
        <p>Set your username from the top bar to create/load your profile.</p>
      </section>
    );
  }

  return (
    <div className="page-grid">
      <section className="card hero">
        <p className="eyebrow">Profile</p>
        <h2>@{activeUser}</h2>
        {error ? <p className="error-banner">{error}</p> : null}

        <div className="kpis">
          <p>
            <span>Total Value</span>
            <strong>{formatMoney(data?.summary.total_value || 0)}</strong>
          </p>
          <p>
            <span>Total Cost</span>
            <strong>{formatMoney(data?.summary.total_cost || 0)}</strong>
          </p>
          <p>
            <span>Unrealized P/L</span>
            <strong className={(data?.summary.unrealized_pnl || 0) >= 0 ? "pos" : "neg"}>
              {formatMoney(data?.summary.unrealized_pnl || 0)}
            </strong>
          </p>
        </div>
      </section>

      <section className="card">
        <h2>Current Holdings</h2>
        {!hasHoldings ? (
          <p>No holdings yet. Buy stocks from a stock detail page.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th>Qty</th>
                  <th>Avg Buy</th>
                  <th>Current</th>
                  <th>P/L</th>
                </tr>
              </thead>
              <tbody>
                {data?.holdings.map((h) => (
                  <tr key={h.symbol}>
                    <td>{h.symbol}</td>
                    <td>{h.quantity}</td>
                    <td>{formatMoney(h.average_buy_price)}</td>
                    <td>{formatMoney(h.current_price)}</td>
                    <td className={h.profit_loss >= 0 ? "pos" : "neg"}>{formatMoney(h.profit_loss)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Transaction History</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Stock</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {data?.transactions.map((t) => (
                <tr key={t.id}>
                  <td className={t.type === "buy" ? "pos" : "neg"}>{t.type.toUpperCase()}</td>
                  <td>
                    {t.exchange}:{t.stock_ticker}
                  </td>
                  <td>{t.quantity}</td>
                  <td>{formatMoney(t.price)}</td>
                  <td>{new Date(t.timestamp).toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
