import { allPages, request, resource } from "./api";
import { analysisSelections } from "./analysis";
import { isMinuteSource } from "./indicatorSources";
import {
  analysisChartSources,
  isPrimaryAnalysisSource,
} from "./analysisSources";
import { candleIntervals } from "./candleIntervals";
import type { Candle, Dataset, Run } from "./types";

export interface AnalysisPdfSource {
  dataset: Dataset;
  candles: Candle[];
}

function priceChartIndicators(run: Run) {
  return new Set(
    analysisSelections(run)
      .filter((selection) => !isMinuteSource(selection.indicator_id))
      .map((selection) => `${selection.key} · ${selection.indicator_id}`),
  );
}

/** Fetch the recorded datasets, including all pages of the processing period. */
export async function loadAnalysisPdfSources(
  run: Run,
  main: Dataset,
  primaryCandles: Candle[],
  signal?: AbortSignal,
): Promise<AnalysisPdfSource[]> {
  const descriptors = analysisChartSources(run);
  if (!descriptors.length) return [];
  if (!primaryCandles.length)
    throw new Error(
      "Não há candles principais para carregar as fontes do PDF.",
    );
  const first = primaryCandles[0].open_time_ms;
  const end = primaryCandles.at(-1)!.close_time_ms + 1;
  const plottedIndicators = priceChartIndicators(run);
  const loaded = await Promise.all(
    descriptors.map(async (source) => {
      if (source.id === main.id)
        return { dataset: main, candles: primaryCandles };
      // Calculation-only minute sources may cover preceding UTC days rather
      // than the displayed period. Identify them without inventing a price chart.
      if (!source.indicators.some((label) => plottedIndicators.has(label)))
        return {
          dataset: await request<Dataset>(`/datasets/${resource(source.id)}`, {
            signal,
          }),
          candles: [],
        };
      const [dataset, candles] = await Promise.all([
        request<Dataset>(`/datasets/${resource(source.id)}`, { signal }),
        allPages<Candle>(
          `/datasets/${resource(source.id)}/candles?limit=1000&from_ms=${first}&to_ms=${end}`,
          signal,
        ),
      ]);
      return { dataset, candles };
    }),
  );
  prepareAnalysisSourcePdfs(run, main, primaryCandles, loaded, primaryCandles);
  return loaded;
}

/** Validate the full processing coverage before clipping only the plotted candles. */
export function prepareAnalysisSourcePdfs(
  run: Run,
  main: Dataset,
  primaryCandles: Candle[],
  sources: AnalysisPdfSource[],
  visiblePrimary: Candle[],
) {
  const descriptors = analysisChartSources(run);
  if (!descriptors.length) return [];
  if (!primaryCandles.length || !visiblePrimary.length)
    throw new Error("Não há candles principais para alinhar as fontes do PDF.");
  const start = primaryCandles[0].open_time_ms;
  const end = primaryCandles.at(-1)!.close_time_ms + 1;
  const visibleStart = visiblePrimary[0].open_time_ms;
  const visibleEnd = visiblePrimary.at(-1)!.close_time_ms + 1;
  const plottedIndicators = priceChartIndicators(run);
  return descriptors.map((descriptor) => {
    const source = sources.find((item) => item.dataset.id === descriptor.id);
    if (!source)
      throw new Error(
        `A fonte ${descriptor.symbol} não foi carregada para o PDF. Tente exportar novamente.`,
      );
    const { dataset } = source;
    if (
      dataset.symbol !== descriptor.symbol ||
      dataset.interval !== descriptor.interval ||
      (descriptor.content_hash !== undefined &&
        dataset.content_hash !== descriptor.content_hash)
    )
      throw new Error(
        `A fonte ${descriptor.symbol} não corresponde ao snapshot do processamento.`,
      );
    if (!descriptor.indicators.some((label) => plottedIndicators.has(label))) {
      return {
        source: descriptor,
        dataset,
        candles: [],
        primary: isPrimaryAnalysisSource(descriptor, main),
      };
    }
    const step = candleIntervals[dataset.interval];
    const primaryStep = candleIntervals[main.interval];
    const candles = source.candles.filter(
      (c) => c.open_time_ms >= start && c.open_time_ms < end,
    );
    if (
      !step ||
      !primaryStep ||
      step > primaryStep ||
      primaryStep % step ||
      dataset.first_open_time_ms > start ||
      dataset.last_open_time_ms < end - step ||
      candles.length !== (end - start) / step ||
      candles.some((c, i) => {
        const prices = [c.open, c.high, c.low, c.close];
        return (
          c.open_time_ms !== start + i * step ||
          c.close_time_ms !== c.open_time_ms + step - 1 ||
          !prices.every(
            (value) =>
              typeof value === "string" &&
              value.trim() !== "" &&
              Number.isFinite(Number(value)) &&
              Number(value) > 0,
          ) ||
          Number(c.high) < Math.max(Number(c.open), Number(c.close)) ||
          Number(c.low) > Math.min(Number(c.open), Number(c.close))
        );
      })
    )
      throw new Error(
        `Os candles da fonte ${descriptor.symbol} estão incompletos ou desalinhados. Tente exportar novamente.`,
      );
    return {
      source: descriptor,
      dataset,
      candles: candles.filter(
        (c) => c.open_time_ms >= visibleStart && c.open_time_ms < visibleEnd,
      ),
      primary: isPrimaryAnalysisSource(descriptor, main),
    };
  });
}
