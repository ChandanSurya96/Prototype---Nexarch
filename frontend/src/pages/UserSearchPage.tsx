import { useEffect, useState } from "react";
import { api } from "../api";
import type { PortfolioResponse, UserSummary } from "../types";

type Props = {
  activeUser: string;
};

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

export default function UserSearchPage({ activeUser }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSummary[]>([]);
  const [activeProfile, setActiveProfile] = useState<PortfolioResponse | null>(null);
  const [copyBudget, setCopyBudget] = useState(15000);
  const [copyStatus, setCopyStatus] = useState("");
  const [copyBusy, setCopyBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }

    const timer = setTimeout(() => {
      api.searchUsers(q)
        .then(setResults)
        .catch((err) => setError(err instanceof Error ? err.message : "Could not search users"));
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  async function openProfile(username: string) {
    try {
      const profile = await api.socialProfile(username);
      setActiveProfile(profile);
      setError("");
      setCopyStatus("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load user profile");
    }
  }

  async function copyActiveProfile() {
    if (!activeProfile) return;
    if (!activeUser) {
      setError("Set your username first from the top bar.");
      return;
    }
    if (!Number.isFinite(copyBudget) || copyBudget <= 0) {
      setError("Copy budget must be positive.");
      return;
    }

    try {
      setCopyBusy(true);
      setError("");
      const res = await api.copyPortfolio(activeProfile.username, activeUser, copyBudget);
      setCopyStatus(`Copied ${res.orders_count} positions. Deployed ${formatMoney(res.deployed_amount)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy portfolio");
    } finally {
      setCopyBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <section className="card hero">
        <p className="eyebrow">Social View</p>
        <h2>Search Users</h2>
        <p>Inspect other traders' portfolios and transaction activity.</p>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search username (e.g. raj123)" />
      </section>

      <section className="card">
        <h2>Matches</h2>
        {error ? <p className="error-banner">{error}</p> : null}
        {results.length === 0 ? (
          <p>No users found yet.</p>
        ) : (
          <ul className="user-list">
            {results.map((u) => (
              <li key={u.username}>
                <div>
                  <p>@{u.username}</p>
                  <small>Joined {new Date(u.created_at).toLocaleDateString("en-IN")}</small>
                </div>
                <button type="button" onClick={() => openProfile(u.username)}>
                  View Portfolio
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {activeProfile ? (
        <div className="modal-backdrop" onClick={() => setActiveProfile(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>@{activeProfile.username}</h3>
            <p>
              Portfolio Value: <strong>{formatMoney(activeProfile.summary.total_value)}</strong>
            </p>
            <p>
              Unrealized P/L: <strong className={activeProfile.summary.unrealized_pnl >= 0 ? "pos" : "neg"}>{formatMoney(activeProfile.summary.unrealized_pnl)}</strong>
            </p>

            <h4>Holdings</h4>
            <ul>
              {activeProfile.holdings.map((h) => (
                <li key={h.symbol}>
                  {h.symbol} | Qty {h.quantity} | Avg {formatMoney(h.average_buy_price)} | P/L {formatMoney(h.profit_loss)}
                </li>
              ))}
            </ul>

            <h4>Transactions</h4>
            <ul>
              {activeProfile.transactions.slice(0, 12).map((t) => (
                <li key={t.id}>
                  {t.type.toUpperCase()} {t.exchange}:{t.stock_ticker} x{t.quantity} @ {formatMoney(t.price)} ({new Date(t.timestamp).toLocaleString("en-IN")})
                </li>
              ))}
            </ul>
            <div className="copy-tools">
              <label>
                Copy Budget (INR)
                <input type="number" min={1} value={copyBudget} onChange={(e) => setCopyBudget(Number(e.target.value || 0))} />
              </label>
              <button type="button" onClick={copyActiveProfile} disabled={copyBusy}>
                {copyBusy ? "Copying..." : activeUser ? `Copy to @${activeUser}` : "Set username to copy"}
              </button>
              {copyStatus ? <p className="pos">{copyStatus}</p> : null}
            </div>
            <button type="button" onClick={() => setActiveProfile(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
