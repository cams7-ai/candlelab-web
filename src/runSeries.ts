import { allPages, resource } from "./api";
import type { Equity, Indicator, TradeEvent } from "./types";

type RunSeries = {
  indicators: Indicator;
  equity: Equity;
  equity_secondary: Equity;
  events: TradeEvent;
};

/** Persisted indicators stay untouched so export validation can detect bad rows. */
export function loadRunSeries<K extends keyof RunSeries>(
  id: string,
  kind: K,
  signal?: AbortSignal,
  view: "persisted" | "chart" = "persisted",
): Promise<RunSeries[K][]> {
  const key =
    kind === "events"
      ? (point: RunSeries[K]) => (point as TradeEvent).id
      : kind === "equity" || kind === "equity_secondary" || view === "chart"
        ? (point: RunSeries[K]) => String(point.open_time_ms)
        : undefined;
  return allPages<RunSeries[K]>(
    `/runs/${resource(id)}/series?kind=${kind}&limit=1000`,
    signal,
    key,
  );
}

export async function loadChartSeries(id: string, signal: AbortSignal) {
  const [indicators, equity] = await Promise.all([
    loadRunSeries(id, "indicators", signal, "chart"),
    loadRunSeries(id, "equity", signal, "chart"),
  ]);
  return {
    runId: id,
    indicators: indicators.sort((a, b) => a.open_time_ms - b.open_time_ms),
    equity: equity.sort((a, b) => a.open_time_ms - b.open_time_ms),
  };
}
