import type { Dataset } from "./types";
import { PRIOR_DAY_PROFILE, profileSourceRange } from "./profileSource";
import { parseStringList } from "./analysis";

/** Reuse the session's candles for its asset in the required source bindings. */
export function breadthDatasetSources(
  id: string,
  parameters: Record<string, string | number>,
  dataset?: Dataset,
  sources?: Record<string, string>,
): Record<string, string> {
  if (!id.startsWith("BREADTH_")) return sources ?? {};
  const symbols = parseStringList(parameters.universe_json);
  const selected = Object.fromEntries(
    Object.entries(sources ?? {}).filter(([symbol]) =>
      symbols.includes(symbol),
    ),
  );
  if (
    dataset &&
    dataset.candle_count > 0 &&
    symbols.includes(dataset.symbol) &&
    !selected[dataset.symbol] &&
    coversSource(dataset, indicatorSourceRequirement(id, parameters, dataset))
  )
    selected[dataset.symbol] = dataset.id;
  return selected;
}

export function breadthSourceIssue(
  id: string,
  parameters: Record<string, string | number>,
  sources?: Record<string, string>,
) {
  if (!id.startsWith("BREADTH_")) return undefined;
  const symbols = parseStringList(parameters.universe_json);
  if (symbols.length < 2 || new Set(symbols).size !== symbols.length)
    return "Defina pelo menos dois ativos distintos no universo.";
  const pending = symbols.filter((symbol) => !sources?.[symbol]);
  return pending.length
    ? `Selecione as fontes restantes: ${pending.join(", ")}.`
    : undefined;
}

export function correlationSourceIssue(
  id: string,
  parameters: Record<string, string | number>,
  sources?: Record<string, string>,
) {
  if (!["RETURN_CORRELATION@1", "CORRELATION@2"].includes(id)) return undefined;
  const symbol = String(parameters.comparison_symbol ?? "ETHUSDT");
  if (sources?.[symbol]) return undefined;
  try {
    const rows: unknown = JSON.parse(
      String(parameters.comparison_json ?? "[]"),
    );
    if (Array.isArray(rows) && rows.length) return undefined;
  } catch {
    /* Incomplete manual input remains editable. */
  }
  return "Carregue uma fonte para o ativo de comparação ou informe os fechamentos nas configurações avançadas.";
}

export const INTRABAR_IDS = [
  "UP_DOWN_INTRABAR@1",
  "VOLUME_DELTA_INTRABAR@1",
  "CVD_INTRABAR@1",
];
export const isMinuteSource = (id: string) =>
  id === PRIOR_DAY_PROFILE || INTRABAR_IDS.includes(id);
export interface SourceRequirement {
  symbol: string;
  interval: string;
  start: number;
  end: number;
  description: string;
}
export function intrabarIntervalIssue(
  id: string,
  interval?: string,
  minutes?: number,
) {
  if (!INTRABAR_IDS.includes(id)) return undefined;
  if (!["1m", "5m", "1h"].includes(interval ?? ""))
    return "Use uma sessão de 1m, 5m ou 1h para este indicador intrabar.";
  if (
    interval !== "1m" &&
    minutes !== undefined &&
    minutes !== (interval === "5m" ? 5 : 60)
  )
    return "A duração agregada deve coincidir com o intervalo da sessão (5 minutos ou 60 minutos).";
}
export function indicatorSourceRequirement(
  id: string,
  parameters: Record<string, string | number>,
  dataset: Dataset,
  symbol = dataset.symbol,
): SourceRequirement {
  if (id === PRIOR_DAY_PROFILE)
    return {
      symbol,
      interval: "1m",
      ...profileSourceRange(dataset),
      description: "Dias UTC anteriores completos, sem lacunas.",
    };
  if (INTRABAR_IDS.includes(id)) {
    const unit =
      id === "CVD_INTRABAR@1"
        ? 86_400_000
        : Number(parameters.aggregate_minutes ?? 60) * 60_000;
    const duration =
      dataset.interval === "1h"
        ? 3_600_000
        : dataset.interval === "5m"
          ? 300_000
          : 60_000;
    return {
      symbol,
      interval: "1m",
      start: Math.floor(dataset.first_open_time_ms / unit) * unit,
      end: dataset.last_open_time_ms + duration - 60_000,
      description:
        id === "CVD_INTRABAR@1"
          ? "Todos os minutos da sessão, com início à meia-noite UTC ou antes para o CVD diário."
          : "Todos os minutos até o fechamento de cada candle da sessão, sem lacunas.",
    };
  }
  return {
    symbol,
    interval: dataset.interval,
    start: dataset.first_open_time_ms,
    end: dataset.last_open_time_ms,
    description:
      "Mesmo intervalo e horários de abertura e fechamento da sessão, sem lacunas.",
  };
}
export function coversSource(source: Dataset, requirement: SourceRequirement) {
  return (
    source.symbol === requirement.symbol &&
    source.interval === requirement.interval &&
    source.first_open_time_ms <= requirement.start &&
    source.last_open_time_ms >= requirement.end
  );
}
