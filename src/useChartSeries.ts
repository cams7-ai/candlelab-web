import { useMemo } from "react";
import type { Candle, Indicator, Run } from "./types";
import { useSessionViewState } from "./useSessionViewState";
import { volumeCandleGroups } from "./volumeCandles";
import { chartSeriesLayout } from "./chartSeriesLayout";
import { indicatorContext } from "./combinations";
import { chartTime } from "./chartMarkers";

export const chartPalette = [
  "#f5c344",
  "#19d9e2",
  "#cb77f3",
  "#77c783",
  "#ed9567",
];

/** Derive series presentation separately from chart creation and event listeners. */
export function useChartSeries(
  candles: Candle[],
  indicators: Indicator[],
  run: Run | undefined,
  sessionId?: string,
) {
  const hasCandleVolume = useMemo(
    () =>
      candles.some(
        (c) =>
          c.base_volume != null &&
          Number.isFinite(Number(c.base_volume)) &&
          Number(c.base_volume) >= 0,
      ),
    [candles],
  );
  const seriesKeys = useMemo(
    () =>
      Array.from(
        new Set(indicators.flatMap((point) => Object.keys(point.values))),
      ),
    [indicators],
  );
  const seriesLayouts = useMemo(
    () =>
      new Map(
        seriesKeys.map((key) => [
          key,
          chartSeriesLayout(key, run, candles, hasCandleVolume),
        ]),
      ),
    [seriesKeys, run, candles, hasCandleVolume],
  );
  const [ratingVotes, setRatingVotes] = useSessionViewState<
    Record<string, string>
  >(sessionId, "ratingVotes", {});
  const ratingVoteGroups = useMemo(() => {
    const groups = new Map<string, { key: string; label: string }[]>();
    for (const key of seriesKeys) {
      const { ratingVote, presentation } = seriesLayouts.get(key)!;
      if (!ratingVote) continue;
      if (!groups.has(ratingVote)) groups.set(ratingVote, []);
      groups.get(ratingVote)!.push({ key, label: presentation.label });
    }
    return [...groups];
  }, [seriesKeys, seriesLayouts]);
  const volumeLegend = useMemo(
    () =>
      seriesKeys.flatMap((key, index) => {
        const { presentation, sharedVolume, quoteVolume, hidden } =
          seriesLayouts.get(key)!;
        if (
          !sharedVolume ||
          hidden ||
          !indicators.some(
            (point) =>
              point.values[key] != null &&
              Number.isFinite(Number(point.values[key])),
          )
        )
          return [];
        const { prefix } = indicatorContext(run, key);
        return [
          {
            key,
            label: prefix + presentation.label,
            quoteVolume,
            color: chartPalette[index % chartPalette.length],
          },
        ];
      }),
    [seriesKeys, seriesLayouts, indicators, run],
  );
  const volumeData = useMemo(
    () =>
      candles.map((c) => {
        const value = Number(c.base_volume);
        const time = chartTime(c.open_time_ms);
        return c.base_volume == null || !Number.isFinite(value) || value < 0
          ? { time }
          : {
              time,
              value,
              color:
                Number(c.close) >= Number(c.open) ? "#13dfbe80" : "#ff626e80",
            };
      }),
    [candles],
  );
  const preparedVolumeGroups = useMemo(
    () => volumeCandleGroups(indicators, run?.series_metadata),
    [indicators, run?.series_metadata],
  );
  const hasQuoteVolume = volumeLegend.some((item) => item.quoteVolume);
  return {
    hasCandleVolume,
    seriesKeys,
    seriesLayouts,
    ratingVotes,
    setRatingVotes,
    ratingVoteGroups,
    volumeLegend,
    volumeData,
    preparedVolumeGroups,
    hasQuoteVolume,
  };
}
