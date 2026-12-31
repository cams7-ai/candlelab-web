export type Decimal = string;
export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}
export interface Instrument {
  symbol: string;
  base_asset: string;
  quote_asset: string;
  intervals: string[];
}
export interface Dataset {
  secondary_source_ids?: string[];
  is_secondary?: boolean;
  id: string;
  name?: string;
  source: string;
  symbol: string;
  interval: string;
  base_asset: string;
  quote_asset: string;
  candle_count: number;
  first_open_time_ms: number;
  last_open_time_ms: number;
  content_hash: string;
}
export interface Candle {
  open_time_ms: number;
  close_time_ms: number;
  open: Decimal;
  high: Decimal;
  low: Decimal;
  close: Decimal;
  base_volume: Decimal;
}
export interface Session {
  id: string;
  name: string;
  dataset_id: string;
  visual_dataset_id?: string | null;
  initial_cash: Decimal;
  fee_rate: Decimal;
}
export interface TimeWindowRange {
  start_time_ms: number;
  end_time_ms: number;
}
export interface SessionTimeWindow extends TimeWindowRange {
  id: string;
  session_id: string;
  name: string;
  created_at: string;
}
export interface ParameterSchema {
  enum?: (string | number)[];
  "x-enum-labels"?: Record<string, string>;
  description?: string;
  contentMediaType?: string;
  "x-allow-empty"?: boolean;
  "x-min"?: string;
  "x-max"?: string;
  "x-decimal-minimum"?: string;
  "x-decimal-maximum"?: string;
  "x-decimal-exclusiveMinimum"?: string;
  "x-decimal-exclusiveMaximum"?: string;
  maxLength?: number;
  type: "integer" | "number" | "string";
  title?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  default?: string | number;
  pattern?: string;
}
export interface Strategy {
  composition_role?: "signal" | "filter" | "exit";
  components?: {
    strategy_id: string;
    role: "signal" | "filter" | "exit";
    parameter_overrides?: Record<string, string | number>;
  }[];
  combinable?: boolean;
  category?: "legacy" | "individual" | "combination";
  rules?: string;
  limitations?: string;
  required_data?: string[];
  id: string;
  name: string;
  parameters_schema: {
    title?: string;
    additionalProperties?: boolean;
    type?: string;
    properties: Record<string, ParameterSchema>;
    required?: string[];
  };
  defaults: Record<string, string | number>;
}
export type IndicatorDefinition = Pick<
  Strategy,
  "id" | "name" | "parameters_schema" | "defaults"
> & { outputs: string[]; required_interval?: string };

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown };
}
export interface Summary {
  initial_cash: Decimal;
  final_cash: Decimal;
  final_position_qty: Decimal;
  final_position_value: Decimal;
  initial_equity: Decimal;
  final_equity: Decimal;
  total_fees: Decimal;
  realized_pnl: Decimal;
  unrealized_pnl: Decimal;
  return_pct: Decimal;
  buy_fills: number;
  sell_fills: number;
  closed_trades: number;
  win_rate_pct: Decimal | null;
  max_drawdown_pct: Decimal;
  max_drawdown_primary_pct?: Decimal | null;
}
export interface SeriesDescriptor {
  label: string;
  unit: string;
  pane: string;
  style: "line" | "histogram";
  bounds?: [number, number] | null;
  threshold_parameters?: string[];
}
export interface Run {
  created_at?: string | null;
  kind?: "backtest" | "analysis";
  policy?: Record<string, string>;
  dataset_snapshot?: Record<string, string>;
  diagnostics?: string[];
  series_metadata?: Record<string, SeriesDescriptor>;
  combination_snapshot?: StrategyCombination | null;
  id: string;
  session_id: string;
  strategy_id: string;
  parameters: Record<string, string | number>;
  auxiliary_filename?: string | null;
  status: "queued" | "running" | "completed" | "failed";
  summary: Summary | null;
  error: ApiErrorBody | null;
}
export interface CombinationMember {
  auxiliary_filename?: string | null;
  combination?: CombinationDefinition | null;
  strategy_id: string;
  parameters: Record<string, string | number>;
}
export interface CombinationDefinition {
  auxiliary_filename?: string | null;
  name: string;
  kind: "preset" | "custom" | "strategy";
  strategy_id: string | null;
  parameters: Record<string, string | number>;
  members: CombinationMember[];
  buy_rule: "all" | "any";
  sell_rule: "all" | "any";
}
export interface StrategyCombination extends CombinationDefinition {
  id: string;
}
export interface Indicator {
  open_time_ms: number;
  values: Record<string, Decimal | null>;
}
export interface Equity {
  open_time_ms: number;
  equity: Decimal;
}
export interface TradeEvent {
  id: string;
  seq: number;
  kind: "signal" | "fill" | "skipped";
  side: "BUY" | "SELL";
  open_time_ms: number;
  occurred_at_ms: number;
  asset?: string | null;
  signal_id?: string;
  order_type?:
    | "STOP_NEXT_BAR@1"
    | "REPORT_MARKET_RISK@1"
    | "PROTECTIVE_STOP@1"
    | "TAKE_PROFIT@1"
    | "MARKET"
    | "MARKET_CLOSE"
    | "STOP"
    | "LIMIT"
    | "PROTECTIVE_STOP"
    | "TAKE_PROFIT";
  trigger_price?: Decimal;
  opposing_trigger_price?: Decimal;
  valid_open_time_ms?: number;
  time_resolution?: "OPEN" | "INTRABAR_UNKNOWN" | "CLOSE" | "BAR" | "1m";
  execution_bar_open_time_ms?: number;
  price?: Decimal;
  quantity?: Decimal;
  fee?: Decimal | null;
  gross?: Decimal | null;
  reason?: string;
}
export interface BinanceInput {
  symbol: string;
  interval: string;
  startTime?: string;
  endTime?: string;
  limit?: number;
}
