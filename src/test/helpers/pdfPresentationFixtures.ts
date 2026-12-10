import { candles, dataset, runs, session } from "../../mocks/fixtures";
import type { Indicator, Run, SeriesDescriptor } from "../../types";

export const geometryIndicators = [
  "ICHIMOKU@1",
  "WILLIAMS_ALLIGATOR@1",
  "ZIGZAG_CONFIRMED@1",
  "WILLIAMS_FRACTAL@1",
  "RSI_DIVERGENCE@1",
  "KNOXVILLE_DIVERGENCE@1",
  "RANGE_GAPS@1",
  "ROLLING_REGRESSION_CHANNEL@1",
  "PIVOT_TRENDLINE@1",
  "PIVOT_PITCHFORK@1",
  "PIVOT_FIB_EXTENSION@1",
  "PIVOT_FIB_RETRACEMENT@1",
  "MOON_PHASES@1",
  "MA_RIBBON@1",
];

export function presentationReport(id: string) {
  const source = Array.from({ length: 80 }, (_, i) => {
    const open = 100 + i * 0.3 + Math.sin(i / 4) * 4 + (i >= 40 ? 20 : 0);
    const close = open + (i % 2 ? -1 : 1);
    return {
      ...candles[0],
      open_time_ms: i * 3_600_000,
      close_time_ms: (i + 1) * 3_600_000 - 1,
      open: open.toFixed(6),
      close: close.toFixed(6),
      high: (Math.max(open, close) + 0.5).toFixed(6),
      low: (Math.min(open, close) - 0.5).toFixed(6),
    };
  });
  const data = {
    ...dataset,
    interval: "1h",
    candle_count: source.length,
    first_open_time_ms: 0,
    last_open_time_ms: source.at(-1)!.open_time_ms,
  };
  const metadata: Record<string, SeriesDescriptor> = {};
  const add = (name: string, unit = "price", pane = "price") => {
    metadata[`study__${name}`] = { label: name, unit, pane, style: "line" };
  };
  let outputs = ["value"];
  if (id === "ICHIMOKU@1") outputs = ["conversion", "base", "span_a", "span_b"];
  if (id === "WILLIAMS_ALLIGATOR@1") outputs = ["jaw", "teeth", "lips"];
  if (id === "WILLIAMS_FRACTAL@1") outputs = ["low", "high"];
  if (id.includes("DIVERGENCE")) outputs = ["bullish", "bearish"];
  if (id === "RANGE_GAPS@1") outputs = ["lower", "upper"];
  if (id === "ROLLING_REGRESSION_CHANNEL@1")
    outputs = ["lower", "middle", "upper"];
  if (id === "PIVOT_PITCHFORK@1")
    outputs = ["median", "parallel_b", "parallel_c"];
  if (id.startsWith("PIVOT_FIB")) outputs = ["r_0500", "r_1000"];
  if (id.startsWith("MA_RIBBON")) outputs = ["short", "longest"];
  outputs.forEach((key) => add(key));
  if (id.includes("PIVOT_"))
    ["a_time_ms", "b_time_ms", "c_time_ms"].forEach((key) =>
      add(key, "timestamp_ms", "origin"),
    );
  if (
    id.includes("FRACTAL") ||
    id.includes("DIVERGENCE") ||
    id.includes("ZIGZAG")
  )
    add("pivot_time_ms", "timestamp_ms", "origin");
  if (id.includes("ZIGZAG")) add("side", "index", "study");
  if (id === "MOON_PHASES@1") {
    delete metadata.study__value;
    add("quarter", "index", "study");
  }
  const points: Indicator[] = source.map((c, i) => ({
    open_time_ms: c.open_time_ms,
    values: Object.fromEntries(
      Object.keys(metadata).map((key, j) => {
        let value = String(Number(c.close) + j * 0.5);
        if (key.endsWith("pivot_time_ms"))
          value = String(source[Math.max(0, i - 2)].open_time_ms);
        if (/__[abc]_time_ms$/.test(key))
          value = String(
            source[key.includes("__a_") ? 5 : key.includes("__b_") ? 10 : 15]
              .open_time_ms,
          );
        if (key.endsWith("__side")) value = i % 2 ? "1" : "-1";
        if (key.endsWith("__quarter"))
          value = i % 20 === 0 ? String(i / 20) : "-1";
        if (key.endsWith("__bullish") || key.endsWith("__bearish"))
          value = i % 10 === 0 ? "1" : "0";
        return [key, value];
      }),
    ),
  }));
  const run: Run = {
    ...runs[0],
    kind: "analysis",
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    dataset_snapshot: { id: data.id, content_hash: data.content_hash },
    series_metadata: metadata,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "study",
            indicator_id: id,
            parameters: { base: 5, period: 20 },
          },
        ],
      }),
    },
  };
  return {
    run,
    dataset: data,
    session,
    candles: source,
    indicators: points,
    events: [],
    equity: [],
    strategyName: id,
    retrospectiveOverlays: true,
  };
}
