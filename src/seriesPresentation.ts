import type { SeriesDescriptor } from "./types";
import legacyMetadata from "./legacySeriesMetadata";

/** Compatibility for runs created before the presentation contract existed. */
export function seriesPresentation(
  key: string,
  indicatorKey: string,
  metadata?: Record<string, SeriesDescriptor>,
): SeriesDescriptor {
  return (
    metadata?.[key] ??
    legacyMetadata[indicatorKey] ?? {
      label: indicatorKey,
      unit: "price",
      pane: "price",
      style: "line",
      bounds: null,
      threshold_parameters: [],
    }
  );
}
