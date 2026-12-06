import type { IndicatorSelection } from "./analysis";
import type { IndicatorDefinition, Run } from "./types";
import { format, parameterDisplayValue, parameterLabel } from "./utils";

export function analysisOutputs(
  run: Run,
  selection: IndicatorSelection,
  indicator?: IndicatorDefinition,
) {
  const prefix = `${selection.key}__`;
  const recorded = Object.keys(run.series_metadata ?? {})
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
  return (
    selection.outputs ??
    (recorded.length ? recorded : (indicator?.outputs ?? []))
  );
}

/** Source identity comes from the execution snapshot, never the current dataset catalog. */
export function analysisCalculationSource(
  run: Run,
  key: string,
): string | undefined {
  try {
    const sources: unknown = JSON.parse(run.policy?.analysis_sources ?? "{}");
    if (!sources || typeof sources !== "object" || !(key in sources)) return;
    const bindings: unknown = (sources as Record<string, unknown>)[key];
    if (!bindings || typeof bindings !== "object") return;
    for (const source of Object.values(bindings)) {
      if (
        source &&
        typeof source === "object" &&
        typeof source.id === "string" &&
        typeof source.symbol === "string" &&
        source.interval === "1m"
      )
        return `${source.symbol} · 1m · ${source.id}`;
    }
  } catch {
    // Older analyses may have no source snapshot.
  }
}

export function analysisParameterLabel(
  key: string,
  indicator?: IndicatorDefinition,
) {
  const labels: Record<string, string> = {
    source: "Origem declarada",
    snapshot_json: "Fonte externa",
    comparison_json: "Comparação",
    universe_json: "Universo de ativos",
  };
  return labels[key] ?? parameterLabel(key, indicator);
}

export function analysisParameterText(
  key: string,
  value: string | number,
  indicator?: IndicatorDefinition,
) {
  if (["snapshot_json", "comparison_json", "auxiliary_json"].includes(key)) {
    try {
      const rows: unknown = JSON.parse(String(value));
      if (Array.isArray(rows))
        return rows.length === 1
          ? "1 observação importada"
          : `${rows.length} observações importadas`;
    } catch {
      /* Invalid snapshots keep the same summary as the interface. */
    }
    return "Quantidade indisponível";
  }
  const displayed = parameterDisplayValue(
    value,
    indicator?.parameters_schema.properties[key],
  );
  try {
    const parsed: unknown = JSON.parse(String(displayed));
    if (
      Array.isArray(parsed) &&
      parsed.every((item) => typeof item === "string")
    )
      return parsed.length ? parsed.join(", ") : "Nenhum";
    if (parsed !== null && typeof parsed === "object")
      return JSON.stringify(parsed, null, 2);
  } catch {
    /* Plain text is displayed as saved. */
  }
  return typeof displayed === "number" || /^-?\d+(\.\d+)?$/.test(displayed)
    ? format(displayed)
    : displayed;
}
