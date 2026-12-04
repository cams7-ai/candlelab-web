import type { Indicator, SeriesDescriptor } from "./types";
export function volumeCandleGroups(
  points: Indicator[],
  metadata?: Record<string, SeriesDescriptor>,
) {
  if (!metadata) return [];
  const prefixes = [
    ...new Set(
      Object.keys(metadata)
        .filter(
          (key) => key.endsWith("__open") && metadata[key].unit === "volume",
        )
        .map((key) => key.slice(0, -6)),
    ),
  ];
  return prefixes.flatMap((prefix) => {
    const keys = ["open", "high", "low", "close"].map(
      (name) => prefix + "__" + name,
    );
    if (
      !keys.every(
        (key) =>
          metadata[key]?.unit === "volume" &&
          metadata[key].pane === metadata[keys[0]].pane,
      )
    )
      return [];
    const candles = points.map((p, index) => {
      const values = keys.map((key) => p.values[key]);
      if (values.some((v) => v == null))
        return { index, open_time_ms: p.open_time_ms };
      const [open, high, low, close] = values.map(Number);
      if (
        ![open, high, low, close].every(Number.isFinite) ||
        high < Math.max(open, close) ||
        low > Math.min(open, close)
      )
        return { index, open_time_ms: p.open_time_ms };
      return { index, open_time_ms: p.open_time_ms, open, high, low, close };
    });
    return [{ prefix, pane: metadata[keys[0]].pane, keys, candles }];
  });
}
