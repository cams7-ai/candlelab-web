import type { UTCTimestamp } from "lightweight-charts";
import type { Candle, TradeEvent } from "./types";
import type { TradeMarker } from "./tradeMarkersPrimitive";
import { saleOutcomes, tradeColors } from "./tradeOutcomes";
export const chartTime = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp;
export function markersFor(
  events: TradeEvent[],
  signals: boolean,
  fills: boolean,
  feeRate?: string,
  executionIntervalMs?: number,
): TradeMarker[] {
  const outcomes = saleOutcomes(events, feeRate);
  return events
    .filter((e) => e.asset !== "ETH")
    .filter(
      (e) =>
        !(
          e.kind === "signal" &&
          (e.order_type === "PROTECTIVE_STOP@1" ||
            e.order_type === "TAKE_PROFIT@1" ||
            e.order_type === "PROTECTIVE_STOP" ||
            e.order_type === "TAKE_PROFIT")
        ),
    )
    .filter((e) =>
      e.kind === "signal" ? signals : e.kind === "fill" ? fills : false,
    )
    .sort((a, b) => a.open_time_ms - b.open_time_ms || a.seq - b.seq)
    .map((e) => ({
      time: chartTime(e.open_time_ms),
      position: e.side === "BUY" ? "belowBar" : "aboveBar",
      color:
        e.kind === "signal"
          ? tradeColors.unknown
          : e.side === "BUY"
            ? tradeColors.buy
            : tradeColors[outcomes.get(e.id) ?? "unknown"],
      shape: e.side === "BUY" ? "arrowUp" : "arrowDown",
      size: e.kind === "fill" ? 1 : 0.7,
      text: "",
      execution: e.kind === "fill",
      ...(e.kind === "fill" && executionIntervalMs
        ? {
            timeOffset: Math.min(
              1,
              Math.max(
                0,
                (e.occurred_at_ms - e.open_time_ms) / executionIntervalMs,
              ),
            ),
          }
        : {}),
      id: e.id,
    }));
}

/** Project events onto each chart's candles without modifying the persisted timestamps. */
export function markersForCandles(
  events: TradeEvent[],
  candles: Candle[],
  signals: boolean,
  fills: boolean,
  feeRate?: string,
  {
    signalOccurrence = false,
    executionOccurrence = false,
  }: {
    signalOccurrence?: boolean;
    executionOccurrence?: boolean;
  } = {},
): TradeMarker[] {
  if (!candles.length) return [];
  const byId = new Map(events.map((event) => [event.id, event]));
  // Compute outcomes before clipping so a sale keeps the cost of entries outside the window.
  return markersFor(events, signals, fills, feeRate).flatMap((marker) => {
    const event = byId.get(marker.id!)!;
    const at = (
      event.kind === "signal" ? signalOccurrence : executionOccurrence
    )
      ? event.occurred_at_ms
      : event.open_time_ms;
    let left = 0,
      right = candles.length;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      if (candles[middle].open_time_ms <= at) left = middle + 1;
      else right = middle;
    }
    const candle = candles[left - 1];
    if (!candle || at > candle.close_time_ms) return [];
    return [
      {
        ...marker,
        time: chartTime(candle.open_time_ms),
        ...(marker.execution && executionOccurrence
          ? {
              timeOffset:
                (at - candle.open_time_ms) /
                (candle.close_time_ms - candle.open_time_ms + 1),
            }
          : {}),
      },
    ];
  });
}
