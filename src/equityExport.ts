import { request, resource } from "./api";
import { candleIntervals } from "./candleIntervals";
import { loadRunSeries } from "./runSeries";
import type { Equity, Run } from "./types";

export function buildDetailedEquityCsv(run: Run, points: Equity[]) {
  const interval = run.policy?.secondary_equity_interval;
  const duration = interval ? candleIntervals[interval] : undefined;
  if (
    !duration ||
    !points.length ||
    !run.summary ||
    run.policy?.secondary_detailed_equity !== "equity_secondary"
  )
    throw new Error(
      "A curva detalhada não está disponível neste processamento.",
    );
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (
      !Number.isSafeInteger(point.open_time_ms) ||
      !/^\d+(?:\.\d+)?$/.test(point.equity) ||
      (i > 0 && point.open_time_ms - points[i - 1].open_time_ms !== duration)
    )
      throw new Error("A curva recebida está incompleta ou inválida.");
  }
  if (points.at(-1)!.equity !== run.summary.final_equity)
    throw new Error("A curva recebida diverge do patrimônio final registrado.");
  return (
    [
      "abertura_utc,fechamento_utc,patrimonio",
      ...points.map(
        (p) =>
          `${new Date(p.open_time_ms).toISOString()},${new Date(p.open_time_ms + duration - 1).toISOString()},${p.equity}`,
      ),
    ].join("\r\n") + "\r\n"
  );
}

export async function downloadDetailedEquity(id: string) {
  const run = await request<Run>(`/runs/${resource(id)}`);
  if (run.status !== "completed")
    throw new Error("Selecione um processamento concluído.");
  const points = await loadRunSeries(id, "equity_secondary");
  const content = buildDetailedEquityCsv(run, points);
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `patrimonio-${id}-${run.policy!.secondary_equity_interval}.csv`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
