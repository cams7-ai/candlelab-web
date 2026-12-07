import type {
  CandlestickData,
  HistogramData,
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
const histogramCache = new WeakMap<
  Indicator[],
  Map<string, (HistogramData | WhitespaceData)[]>
>();
export const histogramColors = { positive: "#13dfbe80", negative: "#ff626e80" };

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

export function histogramData(
  points: Indicator[],
  key: string,
  positiveColor = histogramColors.positive,
) {
  let series = histogramCache.get(points);
  if (!series) histogramCache.set(points, (series = new Map()));
  const cacheKey = JSON.stringify([key, positiveColor]);
  let data = series.get(cacheKey);
  if (!data) {
    data = indicatorData(points, key).map((point) =>
      "value" in point
        ? {
            ...point,
            color: point.value < 0 ? histogramColors.negative : positiveColor,
          }
        : point,
    );
    series.set(cacheKey, data);
  }
  return data;
}
