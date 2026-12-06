import { allPages, request, resource } from "./api";
import { analysisTimeWindow, isAnalysis } from "./analysis";
import type { Dataset, Indicator, Run } from "./types";
export type AnalysisExportFormat = "csv" | "json";

/** Export authoritative persisted series; no rounding, resampling or chart conversion. */
export function validateAnalysisSeries(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
) {
  if (!isAnalysis(run) || run.status !== "completed")
    throw new Error("Selecione uma análise concluída para exportar.");
  const keys = Object.keys(run.series_metadata ?? {});
  if (
    !keys.length ||
    run.dataset_snapshot?.id !== dataset.id ||
    run.dataset_snapshot.content_hash !== dataset.content_hash
  )
    throw new Error(
      "O snapshot da análise não corresponde ao conjunto de dados.",
    );
  const period = analysisTimeWindow(run) ?? dataset;
  if (
    points.length !== period.candle_count ||
    points[0]?.open_time_ms !== period.first_open_time_ms ||
    points.at(-1)?.open_time_ms !== period.last_open_time_ms
  )
    throw new Error(
      "As séries recebidas estão incompletas. Tente exportar novamente.",
    );
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    if (
      !Number.isSafeInteger(point.open_time_ms) ||
      (index > 0 && point.open_time_ms <= points[index - 1].open_time_ms) ||
      Object.keys(point.values).length !== keys.length ||
      keys.some(
        (key) =>
          !(key in point.values) ||
          (point.values[key] !== null &&
            (typeof point.values[key] !== "string" ||
              !/^-?\d+(?:\.\d+)?$/.test(point.values[key]!))),
      )
    )
      throw new Error(
        "A série recebida não corresponde aos metadados da análise.",
      );
  }
  return keys;
}

export function buildAnalysisExport(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
  format: AnalysisExportFormat,
) {
  const keys = validateAnalysisSeries(run, dataset, points);
  return serializeAnalysisExport(run, dataset, points, format, keys);
}

function serializeAnalysisExport(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
  format: AnalysisExportFormat,
  keys: string[],
) {
  const filename = `candlelab-analise-${run.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.${format}`;
  if (format === "json")
    return {
      filename,
      type: "application/json;charset=utf-8",
      content:
        JSON.stringify(
          {
            contract_version: "INDICATOR_SERIES_EXPORT@1",
            availability: "candle_close",
            run,
            dataset,
            points,
          },
          null,
          2,
        ) + "\n",
    };
  const cell = (value: string | number | null) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;
  const rows = [["open_time_ms", "open_time_utc", ...keys].map(cell).join(",")];
  for (const point of points)
    rows.push(
      [
        point.open_time_ms,
        new Date(point.open_time_ms).toISOString(),
        ...keys.map((key) => point.values[key]),
      ]
        .map(cell)
        .join(","),
    );
  return {
    filename,
    type: "text/csv;charset=utf-8",
    content: "\uFEFF" + rows.join("\r\n") + "\r\n",
  };
}

export async function loadAnalysisData(id: string, signal?: AbortSignal) {
  const run = await request<Run>(`/runs/${resource(id)}`, { signal });
  if (
    run.id !== id ||
    !isAnalysis(run) ||
    run.status !== "completed" ||
    !run.dataset_snapshot?.id
  )
    throw new Error("Selecione uma análise concluída para exportar.");
  const [dataset, points] = await Promise.all([
    request<Dataset>(`/datasets/${resource(run.dataset_snapshot.id)}`, {
      signal,
    }),
    allPages<Indicator>(
      `/runs/${resource(id)}/series?kind=indicators&limit=1000`,
      signal,
    ),
  ]);
  validateAnalysisSeries(run, dataset, points);
  return { run, dataset, points };
}

export async function loadAnalysisExport(
  id: string,
  format: AnalysisExportFormat,
  signal?: AbortSignal,
) {
  const { run, dataset, points } = await loadAnalysisData(id, signal);
  return serializeAnalysisExport(
    run,
    dataset,
    points,
    format,
    Object.keys(run.series_metadata!),
  );
}

export async function downloadAnalysisExport(
  id: string,
  format: AnalysisExportFormat,
  signal?: AbortSignal,
) {
  const file = await loadAnalysisExport(id, format, signal);
  if (signal?.aborted) return;
  const url = URL.createObjectURL(
    new Blob([file.content], { type: file.type }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = file.filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
