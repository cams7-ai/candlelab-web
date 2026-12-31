import type { Run } from "./types";
import { format } from "./utils";
import {
  candleIntervals,
  secondaryIntervals,
  type SecondaryInterval,
} from "./candleIntervals";
/** Persisted per-run clock and causal entry filters. */
export interface SecondarySignals {
  dataset_id: string;
  interval: SecondaryInterval;
  context_period: number;
  confirmations: number;
  cooldown_bars: number;
  min_body_ratio: string;
  warmup_basis?: "primary" | "secondary";
  trend_filter?: boolean;
  confirmation_filter?: boolean;
  body_filter?: boolean;
  cooldown_filter?: boolean;
  execute_on_secondary?: boolean;
}
export const secondaryFilterLabels = {
  trend_filter: "Aplicar tendência do principal",
  confirmation_filter: "Aplicar confirmação de alta",
  body_filter: "Aplicar corpo mínimo",
  cooldown_filter: "Aplicar pausa entre entradas",
} as const;
export const defaultSecondaryFilters = {
  warmup_basis: "primary" as const,
  trend_filter: true,
  confirmation_filter: true,
  body_filter: true,
  cooldown_filter: true,
  context_period: 20,
  confirmations: 2,
  cooldown_bars: 3,
  min_body_ratio: "0.25",
};

export function parseSecondarySignals(
  raw: unknown,
): SecondarySignals | undefined {
  if (typeof raw !== "string") return undefined;
  try {
    const value = JSON.parse(raw);
    if (
      !value ||
      typeof value !== "object" ||
      Object.keys(value).some(
        (key) =>
          ![
            "dataset_id",
            "interval",
            "context_period",
            "confirmations",
            "cooldown_bars",
            "min_body_ratio",
            "warmup_basis",
            "execute_on_secondary",
            ...Object.keys(secondaryFilterLabels),
          ].includes(key),
      ) ||
      (value.warmup_basis !== undefined &&
        !["primary", "secondary"].includes(value.warmup_basis)) ||
      (value.execute_on_secondary !== undefined &&
        typeof value.execute_on_secondary !== "boolean") ||
      Object.keys(secondaryFilterLabels).some(
        (key) => value[key] !== undefined && typeof value[key] !== "boolean",
      ) ||
      typeof value.dataset_id !== "string" ||
      value.dataset_id.length > 128 ||
      !value.dataset_id ||
      !secondaryIntervals.includes(value.interval) ||
      !Number.isInteger(value.context_period) ||
      value.context_period < 2 ||
      value.context_period > 500 ||
      !Number.isInteger(value.confirmations) ||
      value.confirmations < 1 ||
      value.confirmations > 5 ||
      !Number.isInteger(value.cooldown_bars) ||
      value.cooldown_bars < 0 ||
      value.cooldown_bars > 1000 ||
      typeof value.min_body_ratio !== "string" ||
      !/^(?:0(?:\.\d{1,8})?|1(?:\.0{1,8})?)$/.test(value.min_body_ratio)
    )
      return undefined;
    return {
      dataset_id: value.dataset_id,
      interval: value.interval,
      context_period: value.context_period,
      confirmations: value.confirmations,
      cooldown_bars: value.cooldown_bars,
      min_body_ratio: value.min_body_ratio,
      ...(value.execute_on_secondary === true
        ? { execute_on_secondary: true }
        : {}),
      ...(value.warmup_basis !== undefined
        ? { warmup_basis: value.warmup_basis }
        : {}),
      ...Object.fromEntries(
        Object.keys(secondaryFilterLabels)
          .filter((key) => value[key] !== undefined)
          .map((key) => [key, value[key]]),
      ),
    };
  } catch {
    return undefined;
  }
}

export const secondaryContract = "SECONDARY_SIGNALS@4";
export const fastSecondaryContract = "SECONDARY_SIGNALS@5";
export function secondaryContractFor(config: SecondarySignals) {
  return config.execute_on_secondary
    ? fastSecondaryContract
    : secondaryContract;
}
export function usesFastSecondaryExecutionClock(run: Run) {
  return run.policy?.secondary_contract === fastSecondaryContract;
}
export function usesPrimaryExecutionClock(run: Run) {
  return [
    "SECONDARY_SIGNALS@2",
    "SECONDARY_SIGNALS@3",
    secondaryContract,
  ].includes(run.policy?.secondary_contract ?? "");
}

export function usesOpeningExecutionClock(run: Run) {
  return usesPrimaryExecutionClock(run) || usesFastSecondaryExecutionClock(run);
}

export function normalizeSecondarySignals(value: SecondarySignals) {
  return {
    ...defaultSecondaryFilters,
    ...value,
    warmup_basis: value.warmup_basis ?? "primary",
    trend_filter: value.trend_filter ?? true,
    confirmation_filter: value.confirmation_filter ?? true,
    body_filter: value.body_filter ?? true,
    cooldown_filter: value.cooldown_filter ?? true,
    execute_on_secondary: value.execute_on_secondary === true,
  };
}

export function effectiveSecondaryWarmup(
  bars: number,
  primaryInterval: string,
  config: SecondarySignals,
) {
  const ratio =
    candleIntervals[primaryInterval] / candleIntervals[config.interval];
  return config.warmup_basis === "primary" && Number.isFinite(ratio)
    ? bars * ratio
    : bars;
}

export function secondaryFilterSummary(filter: SecondarySignals) {
  return `Tendência: ${filter.trend_filter === false ? "desativada" : `${filter.context_period} candles principais`} · Confirmações: ${filter.confirmation_filter === false ? "desativadas" : filter.confirmations} · Pausa: ${filter.cooldown_filter === false ? "desativada" : `${filter.cooldown_bars} candles`} · Corpo mínimo: ${filter.body_filter === false ? "desativado" : format(filter.min_body_ratio)}`;
}

/** Historical runs retain the execution clock recorded by their own contract. */
export function secondaryExecutionInterval(run: Run) {
  return usesPrimaryExecutionClock(run)
    ? (run.policy?.secondary_execution_interval ??
        run.dataset_snapshot?.interval)
    : usesFastSecondaryExecutionClock(run)
      ? (run.policy?.secondary_execution_interval ??
        run.policy?.secondary_interval)
      : run.policy?.secondary_interval;
}

/** Labels shared by the effective parameters and the comparison of saved runs. */
export function secondaryParameterEntries(
  run: Run,
  { includeDatasetId = true }: { includeDatasetId?: boolean } = {},
): [string, string][] {
  if (!run.policy?.secondary_dataset_id) return [];
  const policy = run.policy;
  const filter = parseSecondarySignals(policy.secondary_signals);
  const aligned =
    policy.secondary_warmup_basis === "primary" ||
    filter?.warmup_basis === "primary";
  const warmup = aligned
    ? policy.secondary_effective_warmup_bars !== undefined
      ? "Alinhado ao período principal"
      : "Sem aquecimento global convertido"
    : "Contado no intervalo secundário";
  return [
    [
      "Intervalo dos sinais",
      `${policy.secondary_interval ?? "Intervalo indisponível"}${includeDatasetId ? ` · ${policy.secondary_dataset_id}` : ""}`,
    ],
    [
      "Intervalo das execuções",
      `${secondaryExecutionInterval(run) ?? "Intervalo indisponível"} · ${usesPrimaryExecutionClock(run) ? "Próxima abertura principal" : usesFastSecondaryExecutionClock(run) ? "Próxima abertura secundária (reação rápida)" : "Contrato histórico: execução no secundário"}`,
    ],
    [
      "Aquecimento explícito",
      warmup +
        (policy.secondary_effective_warmup_bars
          ? ` · ${policy.secondary_effective_warmup_bars} candles de ${policy.secondary_interval}`
          : ""),
    ],
    [
      "Filtros de entrada",
      filter
        ? secondaryFilterSummary(filter)
        : "Configuração registrada no processamento",
    ],
  ];
}
