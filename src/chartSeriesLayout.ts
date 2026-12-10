import { analysisSelections } from "./analysis";
import { indicatorContext } from "./combinations";
import { seriesPresentation } from "./seriesPresentation";
import type { Candle, Run } from "./types";

const sharedVolumeIndicators = new Set([
  "VOLUME_MEAN@1",
  "VOLUME@1",
  "TAKER_VOLUME@1",
  "NET_VOLUME@1",
  "VOLUME_24H@1",
]);
const separateIndicators = new Set([
  "ADL@1",
  "OBV@1",
  "PVT@1",
  "CVD@1",
  "CVD_INTRABAR@1",
  "CMF@1",
  "MFI@1",
  "PVO@1",
  "CHAIKIN_OSCILLATOR@1",
  "KLINGER@1",
  "ELDER_FORCE@1",
  "EASE_OF_MOVEMENT@1",
  "NVI@1",
  "PVI@1",
  "RELATIVE_VOLUME_TIME@1",
  "VOLUME_DELTA_INTRABAR@1",
]);
const zeroCenteredIndicators = new Set([
  "CMF@1",
  "BALANCE_OF_POWER@1",
  "TREND_STRENGTH@1",
  "RELATIVE_VIGOR@1",
  "SMI_ERGODIC@1",
  "TRUE_STRENGTH@1",
  "PPO@1",
  "PVO@1",
  "TRIX@1",
  "DPO@1",
]);
const zeroCenteredOutputs = new Set(["value", "signal", "histogram"]);

const priceIndicators = new Set([
  "VWAP@1",
  "VWMA@1",
  "ANCHORED_VWAP@1",
  "ANCHORED_VWAP@2",
  "VWAP_PERIODIC@1",
]);

/** Placement follows the meaning of an output, rather than its unit alone. */
export function chartSeriesLayout(
  key: string,
  run: Run | undefined,
  candles: Candle[],
  hasCandleVolume: boolean,
) {
  const { indicatorKey } = indicatorContext(run, key);
  const presentation = {
    ...seriesPresentation(key, indicatorKey, run?.series_metadata),
  };
  const selection = analysisSelections(run).find((item) =>
    key.startsWith(item.key + "__"),
  );
  const id = selection?.indicator_id;
  const output = selection ? key.slice(selection.key.length + 2) : indicatorKey;
  const ratingVote =
    id?.startsWith("TECHNICAL_RATINGS@") && output.endsWith("_vote")
      ? selection!.key
      : undefined;
  const referenceLevel =
    id && zeroCenteredIndicators.has(id) && zeroCenteredOutputs.has(output)
      ? 0
      : undefined;
  // Domain bounds do not constrain the visible scale of zero-centered oscillators.
  if (referenceLevel !== undefined) presentation.bounds = null;
  const matchingIntrabars =
    id === "UP_DOWN_INTRABAR@1" &&
    candles.length > 0 &&
    candles.every(
      (c) =>
        c.close_time_ms - c.open_time_ms + 1 ===
        Number(selection?.parameters.aggregate_minutes ?? 60) * 60_000,
    );
  const sharedVolume =
    (id != null && sharedVolumeIndicators.has(id)) ||
    matchingIntrabars ||
    (!selection && indicatorKey === "volume_mean");
  const quoteVolume = id === "VOLUME_24H@1";
  const hidden =
    presentation.unit === "timestamp_ms" ||
    (id === "VOLUME@1" && output === "value" && hasCandleVolume);
  if (id && priceIndicators.has(id)) presentation.pane = "price";
  if (
    (id === "VOLUME@1" && output === "mean") ||
    id === "VOLUME_MEAN@1" ||
    (!selection && indicatorKey === "volume_mean")
  )
    presentation.style = "line";
  const separatePane = ratingVote
    ? `${ratingVote}__votes`
    : id && (separateIndicators.has(id) || id === "UP_DOWN_INTRABAR@1")
      ? selection!.key
      : undefined;
  return {
    presentation,
    sharedVolume,
    quoteVolume,
    hidden,
    separatePane,
    referenceLevel,
    ratingVote,
  };
}
