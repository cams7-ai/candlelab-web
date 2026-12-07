import type {
  CandlestickData,
  LineData,
  WhitespaceData,
  UTCTimestamp,
} from "lightweight-charts";
import type { Candle, Equity, Indicator } from "./types";

const time = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp;
const candleCache = new WeakMap<Candle[], CandlestickData[]>();
const indicatorCache = new WeakMap<
  Indicator[],
  Map<string, (LineData | WhitespaceData)[]>
>();
const equityCache = new WeakMap<Equity[], LineData[]>();

// Weak keys let prepared points survive run switches while their source is
// cached, and release them when the session's source arrays are discarded.
export function candleData(candles: Candle[]) {
  let data = candleCache.get(candles);
  if (!data) {
    data = candles.map((c) => ({
      time: time(c.open_time_ms),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
    }));
    candleCache.set(candles, data);
  }
  return data;
}

export function indicatorData(points: Indicator[], key: string) {
  let series = indicatorCache.get(points);
  if (!series) indicatorCache.set(points, (series = new Map()));
  let data = series.get(key);
  if (!data) {
    data = points.map((p) => {
      const value = p.values[key] == null ? NaN : Number(p.values[key]);
      return Number.isFinite(value)
        ? { time: time(p.open_time_ms), value }
        : { time: time(p.open_time_ms) };
    });
    series.set(key, data);
  }
  return data;
}

export function equityData(points: Equity[]) {
  let data = equityCache.get(points);
  if (!data) {
    data = points.map((p) => ({
      time: time(p.open_time_ms),
      value: Number(p.equity),
    }));
    equityCache.set(points, data);
  }
  return data;
}
