import { isAnalysis } from "./analysis";
import { prepareIndicatorPanels } from "./analysisPdf";
import legacyMetadata from "./legacySeriesMetadata";
import type {
  Candle,
  Dataset,
  Indicator,
  Run,
  SeriesDescriptor,
} from "./types";

/** Missing optional outputs are gaps, never zeroes or recalculated indicators. */
export function prepareBacktestPdf(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
  candles: Candle[],
) {
  if (isAnalysis(run) || run.status !== "completed")
    throw new Error("Selecione um backtest concluído para exportar.");
  if (
    run.dataset_snapshot &&
    (run.dataset_snapshot.id !== dataset.id ||
      run.dataset_snapshot.content_hash !== dataset.content_hash)
  )
    throw new Error(
      "O snapshot do backtest não corresponde ao conjunto de dados.",
    );
  if (
    !points.length ||
    points.length !== dataset.candle_count ||
    candles.length !== points.length ||
    points[0].open_time_ms !== dataset.first_open_time_ms ||
    points.at(-1)!.open_time_ms !== dataset.last_open_time_ms
  )
    throw new Error(
      "As séries do backtest estão incompletas. Tente exportar novamente.",
    );
  const metadata: Record<string, SeriesDescriptor> = { ...run.series_metadata };
  const rawKeys = new Set(points.flatMap((p) => Object.keys(p.values)));
  const unclassified: string[] = [];
  for (const key of rawKeys) {
    if (!metadata[key]) {
      // Snapshot fields always take precedence. Historical mappings apply only without one.
      const historical = !run.series_metadata ? legacyMetadata[key] : undefined;
      if (historical) metadata[key] = historical;
      else {
        unclassified.push(key);
        metadata[key] = {
          label: key,
          unit: "unclassified",
          pane: key,
          style: "line",
        };
      }
    }
  }
  const keys = Object.keys(metadata);
  let gaps = 0;
  const normalized = points.map((point, i) => {
    if (
      !Number.isSafeInteger(point.open_time_ms) ||
      (i > 0 && point.open_time_ms <= points[i - 1].open_time_ms) ||
      candles[i].open_time_ms !== point.open_time_ms
    )
      throw new Error("Candles e indicadores do backtest estão desalinhados.");
    const values: Indicator["values"] = {};
    for (const key of keys) {
      const value = point.values[key];
      if (value === undefined) {
        values[key] = null;
        gaps++;
      } else if (
        value === null ||
        (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value))
      )
        values[key] = value;
      else
        throw new Error("Valor inválido na série de indicadores do backtest.");
    }
    return { open_time_ms: point.open_time_ms, values };
  });
  return {
    model: prepareIndicatorPanels(metadata, dataset, normalized),
    metadata,
    points: normalized,
    notes: [
      ...(!keys.length
        ? ["Este backtest não possui séries de indicadores técnicos."]
        : []),
      ...(!run.series_metadata
        ? [
            "Execução histórica: apresentação pelo mapeamento legado, sem snapshot de metadados.",
          ]
        : []),
      ...(!run.dataset_snapshot
        ? [
            "Execução histórica sem snapshot do conjunto de dados; conferidos período e alinhamento dos candles.",
          ]
        : []),
      ...(gaps
        ? [
            `${gaps} valores opcionais ausentes são apresentados como lacunas, sem interpolação.`,
          ]
        : []),
      ...(unclassified.length
        ? [
            `Séries sem metadados, em painéis individuais e unidade não classificada: ${unclassified.join(", ")}.`,
          ]
        : []),
    ],
  };
}
