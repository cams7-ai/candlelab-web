import type { Dataset } from "./types";

export const PRIOR_DAY_PROFILE = "PRIOR_DAY_VOLUME_PROFILE@1";
const DAY_MS = 86_400_000;

export function profileSourceRange(dataset: Dataset) {
  return {
    start: Math.floor(dataset.first_open_time_ms / DAY_MS) * DAY_MS - DAY_MS,
    end: Math.floor(dataset.last_open_time_ms / DAY_MS) * DAY_MS - 60_000,
  };
}

export function coversProfileSource(source: Dataset, main: Dataset) {
  const { start, end } = profileSourceRange(main);
  return (
    source.symbol === main.symbol &&
    source.interval === "1m" &&
    source.first_open_time_ms <= start &&
    source.last_open_time_ms >= end
  );
}

/** Saved windows select inclusive candle opening times; dataset identity is unchanged. */
export function datasetForTimeWindow(
  dataset: Dataset,
  window: { start_time_ms: number; end_time_ms: number },
): Dataset | undefined {
  const step = (
    { "1m": 60000, "5m": 300000, "1h": 3600000 } as Record<string, number>
  )[dataset.interval];
  if (!step) return undefined;
  const first = Math.max(
    dataset.first_open_time_ms,
    Math.ceil(window.start_time_ms / step) * step,
  );
  const last = Math.min(
    dataset.last_open_time_ms,
    Math.floor(window.end_time_ms / step) * step,
  );
  if (first > last) return undefined;
  return {
    ...dataset,
    first_open_time_ms: first,
    last_open_time_ms: last,
    candle_count: (last - first) / step + 1,
  };
}
