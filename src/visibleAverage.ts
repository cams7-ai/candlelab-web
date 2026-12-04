import type { Candle } from "./types";

import { CANDLE_PRICE_SCALE as SCALE, scaledCandlePrice } from "./candlePrice";
export interface VisibleAverage {
  count: number;
  first: number;
  last: number;
  mean: string;
}
/** Exact decimal prefix sums; round only the visual mean to 12 places, half-even. */
export function visibleAverageIndex(candles: Candle[]) {
  const prefix = [0n];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (
      !Number.isSafeInteger(c.open_time_ms) ||
      (i > 0 && c.open_time_ms <= candles[i - 1].open_time_ms)
    )
      return (_from: number, _to: number): VisibleAverage | null => null;
    const value = scaledCandlePrice(c.close);
    if (value === null)
      return (_from: number, _to: number): VisibleAverage | null => null;
    prefix.push(prefix.at(-1)! + value);
  }
  return (from: number, to: number): VisibleAverage | null => {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to)
      return null;
    // Include bar centers, with a tiny tolerance for chart coordinate roundoff.
    const first = Math.max(0, Math.ceil(from - 1e-9)),
      last = Math.min(candles.length - 1, Math.floor(to + 1e-9));
    if (first > last) return null;
    const count = last - first + 1,
      divisor = BigInt(count),
      sum = prefix[last + 1] - prefix[first];
    let rounded = sum / divisor;
    const remainder = sum % divisor;
    if (
      remainder * 2n > divisor ||
      (remainder * 2n === divisor && rounded % 2n !== 0n)
    )
      rounded++;
    const fractional = (rounded % SCALE)
      .toString()
      .padStart(12, "0")
      .replace(/0+$/, "");
    return {
      count,
      first: candles[first].open_time_ms,
      last: candles[last].open_time_ms,
      mean: (rounded / SCALE).toString() + (fractional ? "." + fractional : ""),
    };
  };
}
