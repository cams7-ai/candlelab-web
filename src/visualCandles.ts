import type { Candle, TradeEvent } from "./types";
export { candleIntervals as visualIntervals } from "./candleIntervals";
function scaled(value: string, places: number) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(places, "0"));
}
function compare(a: string, b: string) {
  const places = Math.max(
    a.split(".")[1]?.length ?? 0,
    b.split(".")[1]?.length ?? 0,
  );
  return scaled(a, places) > scaled(b, places);
}
function sum(values: string[]) {
  const places = Math.max(...values.map((v) => v.split(".")[1]?.length ?? 0));
  const total = values
    .reduce((a, v) => a + scaled(v, places), 0n)
    .toString()
    .padStart(places + 1, "0");
  return places ? total.slice(0, -places) + "." + total.slice(-places) : total;
}
export function validVisualSequence(candles: Candle[], sourceMs: number) {
  if (!sourceMs || !candles.length) return false;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (
      c.open_time_ms % sourceMs ||
      c.close_time_ms !== c.open_time_ms + sourceMs - 1 ||
      (i > 0 && c.open_time_ms !== candles[i - 1].open_time_ms + sourceMs)
    )
      return false;
  }
  return true;
}

/** Complete UTC groups only. Decimal strings retain their precision. */
export function aggregateVisualCandles(
  candles: Candle[],
  sourceMs: number,
  targetMs: number,
): Candle[] {
  if (
    !sourceMs ||
    targetMs < sourceMs ||
    targetMs % sourceMs ||
    !candles.length
  )
    return [];
  if (!validVisualSequence(candles, sourceMs)) return [];
  if (targetMs === sourceMs) return candles;
  const count = targetMs / sourceMs;
  if (candles[0].open_time_ms % targetMs || candles.length % count) return [];
  const result: Candle[] = [];
  for (let i = 0; i < candles.length; i += count) {
    const group = candles.slice(i, i + count);
    result.push({
      ...group[0],
      close_time_ms: group[group.length - 1].close_time_ms,
      close: group[group.length - 1].close,
      high: group.reduce(
        (a, c) => (compare(c.high, a) ? c.high : a),
        group[0].high,
      ),
      low: group.reduce(
        (a, c) => (compare(a, c.low) ? c.low : a),
        group[0].low,
      ),
      base_volume: sum(group.map((c) => c.base_volume)),
    });
  }
  return result;
}
/** Map the occurrence to a candle without changing the persisted event. */
export function visualSignalCandles(
  events: TradeEvent[],
  candles: Candle[],
  duration: number,
) {
  const opens = new Set(candles.map((c) => c.open_time_ms));
  return events
    .filter((e) => e.kind === "signal")
    .flatMap((event) => {
      const time = Math.floor(event.occurred_at_ms / duration) * duration;
      return opens.has(time) ? [{ event, candleTime: time }] : [];
    })
    .sort((a, b) => a.candleTime - b.candleTime || a.event.seq - b.event.seq);
}
