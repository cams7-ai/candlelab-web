import type { Candle } from "./types";
import { scaledCandlePrice } from "./candlePrice";
export const UTC_DAY_MS = 86400000;
export interface UTCDayBox {
  day: number;
  firstIndex: number;
  lastIndex: number;
  first: number;
  last: number;
  count: number;
  open: string;
  high: string;
  low: string;
  close: string;
  complete: boolean;
}
/** Retrospective OHLC over the loaded dataset; no unobserved candle is synthesized. */
export function utcDayBoxes(candles: Candle[]): UTCDayBox[] {
  const boxes: UTCDayBox[] = [];
  let step: number | undefined,
    high = 0n,
    low = 0n;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i],
      duration = c.close_time_ms - c.open_time_ms + 1;
    const o = scaledCandlePrice(c.open),
      h = scaledCandlePrice(c.high),
      l = scaledCandlePrice(c.low),
      close = scaledCandlePrice(c.close);
    if (
      !Number.isSafeInteger(c.open_time_ms) ||
      c.open_time_ms < 0 ||
      !Number.isFinite(new Date(c.open_time_ms).getTime()) ||
      !Number.isSafeInteger(c.close_time_ms) ||
      !Number.isSafeInteger(duration) ||
      duration <= 0 ||
      UTC_DAY_MS % duration ||
      c.open_time_ms % duration ||
      (step !== undefined && step !== duration) ||
      (i > 0 && c.open_time_ms <= candles[i - 1].open_time_ms) ||
      o === null ||
      h === null ||
      l === null ||
      close === null ||
      l > o ||
      l > close ||
      h < o ||
      h < close ||
      h < l
    )
      return [];
    step = duration;
    const day = Math.floor(c.open_time_ms / UTC_DAY_MS);
    let box = boxes.at(-1);
    if (!box || box.day !== day) {
      box = {
        day,
        firstIndex: i,
        lastIndex: i,
        first: c.open_time_ms,
        last: c.close_time_ms,
        count: 0,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        complete: false,
      };
      boxes.push(box);
      high = h;
      low = l;
    }
    if (h > high) {
      high = h;
      box.high = c.high;
    }
    if (l < low) {
      low = l;
      box.low = c.low;
    }
    box.close = c.close;
    box.last = c.close_time_ms;
    box.lastIndex = i;
    box.count++;
    box.complete =
      box.first === day * UTC_DAY_MS &&
      box.last === (day + 1) * UTC_DAY_MS - 1 &&
      box.count === UTC_DAY_MS / step;
  }
  return boxes;
}
/** Binary search avoids scanning the full calendar on every paint. */
export function visibleDayBoxes(boxes: UTCDayBox[], from: number, to: number) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return [];
  let left = 0,
    right = boxes.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (boxes[middle].lastIndex + 0.5 < from) left = middle + 1;
    else right = middle;
  }
  const result: UTCDayBox[] = [];
  for (let i = left; i < boxes.length && boxes[i].firstIndex - 0.5 <= to; i++)
    result.push(boxes[i]);
  return result;
}
