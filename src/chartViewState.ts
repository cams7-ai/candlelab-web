import type { LogicalRange } from "lightweight-charts";
import type { Candle } from "./types";

function candleRangeKey(candles: Candle[]) {
  return JSON.stringify([
    candles.length,
    candles[0]?.open_time_ms,
    candles.at(-1)?.open_time_ms,
  ]);
}

function storageKey(sessionId: string, name: string) {
  return `candlelab:session-view:v1:${encodeURIComponent(sessionId)}:${name}`;
}

export function readChartRange(
  sessionId: string | undefined,
  name: string,
  candles: Candle[],
): LogicalRange | null {
  if (!sessionId) return null;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(storageKey(sessionId, name)) ?? "null",
    );
    if (
      saved?.candles === candleRangeKey(candles) &&
      Number.isFinite(saved.range?.from) &&
      Number.isFinite(saved.range?.to) &&
      saved.range.to > saved.range.from
    )
      return saved.range as LogicalRange;
  } catch {
    // Opening a chart must remain possible without browser storage.
  }
  return null;
}

export function saveChartRange(
  sessionId: string | undefined,
  name: string,
  candles: Candle[],
  range: LogicalRange | null,
) {
  if (!sessionId || !range) return;
  try {
    sessionStorage.setItem(
      storageKey(sessionId, name),
      JSON.stringify({
        candles: candleRangeKey(candles),
        range,
      }),
    );
  } catch {
    // Zoom and panning still work without browser storage.
  }
}
