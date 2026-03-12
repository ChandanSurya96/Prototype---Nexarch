export type StockMeta = {
  ticker: string;
  company_name: string;
  exchange: string;
  symbol: string;
  yahoo_symbol: string;
};

export type StockQuote = StockMeta & {
  current_price: number | null;
  previous_close: number | null;
  market_cap: number | null;
  volume: number | null;
  daily_change_inr: number | null;
  daily_change_pct: number | null;
  currency: string;
  updated_at: string;
};

export type ChartPoint = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type ChartResponse = {
  symbol: string;
  timeframe: "1D" | "1W" | "1M" | "1Y";
  points: ChartPoint[];
};

export type Trade = {
  id: number;
  username: string;
  stock_ticker: string;
  exchange: string;
  type: "buy" | "sell";
  quantity: number;
  price: number;
  timestamp: string;
};

export type Holding = {
  symbol: string;
  ticker: string;
  exchange: string;
  quantity: number;
  average_buy_price: number;
  current_price: number;
  profit_loss: number;
  market_value: number;
};

export type PortfolioResponse = {
  username: string;
  holdings: Holding[];
  transactions: Trade[];
  summary: {
    total_value: number;
    total_cost: number;
    unrealized_pnl: number;
  };
};

export type UserSummary = {
  username: string;
  created_at: string;
};

export type TrendingResponse = {
  gainers: StockQuote[];
  losers: StockQuote[];
};

export type CreatorProfile = {
  username: string;
  portfolio_value: number;
  total_cost: number;
  unrealized_pnl: number;
  return_pct: number;
  trades_count: number;
  holdings_count: number;
  subscribers_count: number;
  verified: boolean;
};

export type Subscription = {
  id: number;
  follower_username: string;
  creator_username: string;
  monthly_price: number;
  created_at: string;
  creator_stats: CreatorProfile;
};

export type SubscribeResponse = {
  message: string;
  follower_username: string;
  creator_username: string;
  monthly_price: number;
  created_at: string;
};

export type CopyPortfolioResponse = {
  message: string;
  source_username: string;
  target_username: string;
  budget: number;
  deployed_amount: number;
  orders_count: number;
  orders: Array<{
    symbol: string;
    quantity: number;
    price: number;
    amount: number;
  }>;
};
