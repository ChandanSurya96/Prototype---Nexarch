import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { CreatorProfile, Subscription } from "../types";

type Props = {
  activeUser: string;
};

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

export default function DiscoveryPage({ activeUser }: Props) {
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [budget, setBudget] = useState(25000);
  const [busyCreator, setBusyCreator] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function loadCreators() {
    try {
      const rows = await api.creators(25);
      setCreators(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load creators");
    }
  }

  async function loadSubscriptions(username: string) {
    if (!username) {
      setSubscriptions([]);
      return;
    }
    try {
      const rows = await api.subscriptions(username);
      setSubscriptions(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load subscriptions");
    }
  }

  useEffect(() => {
    loadCreators();
  }, []);

  useEffect(() => {
    loadSubscriptions(activeUser);
  }, [activeUser]);

  const subscribedUsernames = useMemo(
    () => new Set(subscriptions.map((s) => s.creator_username)),
    [subscriptions],
  );

  async function subscribeToCreator(creatorUsername: string) {
    setError("");
    setStatus("");
    if (!activeUser) {
      setError("Set your username first from the top bar.");
      return;
    }

    try {
      setBusyCreator(creatorUsername);
      const res = await api.subscribe(activeUser, creatorUsername, 199);
      setStatus(`${res.message}: @${creatorUsername}`);
      await loadSubscriptions(activeUser);
      await loadCreators();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Subscription failed");
    } finally {
      setBusyCreator("");
    }
  }

  async function copyCreator(creatorUsername: string) {
    setError("");
    setStatus("");
    if (!activeUser) {
      setError("Set your username first from the top bar.");
      return;
    }
    if (!Number.isFinite(budget) || budget <= 0) {
      setError("Budget must be a positive number.");
      return;
    }

    try {
      setBusyCreator(creatorUsername);
      const res = await api.copyPortfolio(creatorUsername, activeUser, budget);
      setStatus(`Copied ${res.orders_count} positions from @${creatorUsername}. Deployed ${formatMoney(res.deployed_amount)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Copy failed");
    } finally {
      setBusyCreator("");
    }
  }

  return (
    <div className="page-grid">
      <section className="card hero">
        <p className="eyebrow">Nexarch Discover</p>
        <h2>Performance-first investor feed</h2>
        <p>Follow creators by real portfolio performance, then copy their allocation into your paper account.</p>

        <label className="search-block">
          <span>Copy Budget (INR)</span>
          <input type="number" min={1} value={budget} onChange={(e) => setBudget(Number(e.target.value || 0))} />
        </label>

        {activeUser ? <p>Active account: @{activeUser}</p> : <p>Set a username above to subscribe and copy portfolios.</p>}
        {status ? <p className="pos">{status}</p> : null}
        {error ? <p className="error-banner">{error}</p> : null}
      </section>

      <section className="card">
        <h2>Top Creators</h2>
        {creators.length === 0 ? (
          <p>No active creators yet. Place some paper trades and refresh.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Creator</th>
                  <th>Portfolio</th>
                  <th>P/L</th>
                  <th>Return</th>
                  <th>Activity</th>
                  <th>Subscribers</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {creators.map((creator) => {
                  const isBusy = busyCreator === creator.username;
                  const isSubscribed = subscribedUsernames.has(creator.username);
                  return (
                    <tr key={creator.username}>
                      <td>
                        @{creator.username} {creator.verified ? <span className="verified-pill">Verified</span> : null}
                      </td>
                      <td>{formatMoney(creator.portfolio_value)}</td>
                      <td className={creator.unrealized_pnl >= 0 ? "pos" : "neg"}>{formatMoney(creator.unrealized_pnl)}</td>
                      <td className={creator.return_pct >= 0 ? "pos" : "neg"}>{creator.return_pct.toFixed(2)}%</td>
                      <td>
                        {creator.trades_count} trades, {creator.holdings_count} holdings
                      </td>
                      <td>{creator.subscribers_count}</td>
                      <td>
                        <div className="row">
                          <button type="button" onClick={() => subscribeToCreator(creator.username)} disabled={isBusy || isSubscribed}>
                            {isSubscribed ? "Subscribed" : isBusy ? "Working..." : "Subscribe"}
                          </button>
                          <button type="button" className="ghost" onClick={() => copyCreator(creator.username)} disabled={isBusy}>
                            {isBusy ? "Copying..." : "Copy"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Your Subscriptions</h2>
        {!activeUser ? (
          <p>Load a username to see your active subscriptions.</p>
        ) : subscriptions.length === 0 ? (
          <p>No subscriptions yet.</p>
        ) : (
          <ul className="user-list">
            {subscriptions.map((s) => (
              <li key={s.id}>
                <div>
                  <p>@{s.creator_username}</p>
                  <small>
                    {formatMoney(s.monthly_price)}/month | Return {s.creator_stats.return_pct.toFixed(2)}%
                  </small>
                </div>
                <small>Since {new Date(s.created_at).toLocaleDateString("en-IN")}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
