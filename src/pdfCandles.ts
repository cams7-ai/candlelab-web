import type { Candle } from "./types";

// Group consecutive candles into OHLC bars so long histories remain readable on paper.
export function reportBars(candles: Candle[], maxBars = 160) {
  const sorted = [...candles].sort((a, b) => a.open_time_ms - b.open_time_ms);
  const size = Math.max(1, Math.ceil(sorted.length / maxBars));
  return Array.from({ length: Math.ceil(sorted.length / size) }, (_, i) => {
    const group = sorted.slice(i * size, (i + 1) * size);
    return {
      from: group[0].open_time_ms,
      to: group.at(-1)!.open_time_ms,
      open: Number(group[0].open),
      close: Number(group.at(-1)!.close),
      high: Math.max(...group.map((c) => Number(c.high))),
      low: Math.min(...group.map((c) => Number(c.low))),
      count: group.length,
    };
  });
}
