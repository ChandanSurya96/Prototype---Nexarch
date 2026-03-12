import type {
  ChartResponse,
  CopyPortfolioResponse,
  CreatorProfile,
  PortfolioResponse,
  SubscribeResponse,
  Subscription,
  StockMeta,
  StockQuote,
  Trade,
  TrendingResponse,
  UserSummary,
} from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      // no-op
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const api = {
  createUser: (username: string) =>
    request<UserSummary>("/api/create-user", {
      method: "POST",
      body: JSON.stringify({ username }),
    }),

  searchUsers: (q: string) => request<UserSummary[]>(`/api/search-user?q=${encodeURIComponent(q)}`),

  listStocks: (exchange?: "NSE" | "BSE", q?: string, limit = 20) => {
    const params = new URLSearchParams();
    if (exchange) params.set("exchange", exchange);
    if (q) params.set("q", q);
    params.set("limit", String(limit));
    return request<StockQuote[]>(`/api/stocks?${params.toString()}`);
  },

  searchStocks: (q: string) => request<StockMeta[]>(`/api/search-stock?q=${encodeURIComponent(q)}`),

  stock: (ticker: string, exchange = "NSE") =>
    request<StockQuote>(`/api/stock/${encodeURIComponent(ticker)}?exchange=${encodeURIComponent(exchange)}`),

  chart: (ticker: string, exchange: string, timeframe: "1D" | "1W" | "1M" | "1Y") =>
    request<ChartResponse>(
      `/api/stock/${encodeURIComponent(ticker)}/chart?exchange=${encodeURIComponent(exchange)}&timeframe=${encodeURIComponent(timeframe)}`,
    ),

  trending: () => request<TrendingResponse>("/api/trending"),

  buy: (username: string, stock_ticker: string, exchange: string, quantity: number) =>
    request<{ message: string; trade_id: number; price: number }>("/api/buy", {
      method: "POST",
      body: JSON.stringify({ username, stock_ticker, exchange, quantity }),
    }),

  sell: (username: string, stock_ticker: string, exchange: string, quantity: number) =>
    request<{ message: string; trade_id: number; price: number }>("/api/sell", {
      method: "POST",
      body: JSON.stringify({ username, stock_ticker, exchange, quantity }),
    }),

  portfolio: (username: string) => request<PortfolioResponse>(`/api/portfolio/${encodeURIComponent(username)}`),

  transactions: (username: string) => request<Trade[]>(`/api/transactions/${encodeURIComponent(username)}`),

  socialProfile: (username: string) => request<PortfolioResponse>(`/api/social/${encodeURIComponent(username)}`),

  creators: (limit = 20) => request<CreatorProfile[]>(`/api/creators?limit=${encodeURIComponent(String(limit))}`),

  subscribe: (follower_username: string, creator_username: string, monthly_price = 199) =>
    request<SubscribeResponse>("/api/subscribe", {
      method: "POST",
      body: JSON.stringify({ follower_username, creator_username, monthly_price }),
    }),

  subscriptions: (username: string) =>
    request<Subscription[]>(`/api/subscriptions/${encodeURIComponent(username)}`),

  copyPortfolio: (source_username: string, target_username: string, budget: number) =>
    request<CopyPortfolioResponse>("/api/copy-portfolio", {
      method: "POST",
      body: JSON.stringify({ source_username, target_username, budget }),
    }),
};
