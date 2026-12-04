import type { Run } from "./types";
export const ANALYSIS_ID = "INDICATOR_ANALYSIS@1";
export const isAnalysis = (run?: Run | null) =>
  run?.kind === "analysis" || run?.strategy_id === ANALYSIS_ID;
export interface IndicatorSelection {
  key: string;
  indicator_id: string;
  parameters: Record<string, string | number>;
  outputs?: string[];
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Read persisted snapshots at one boundary; corrupted entries never reach renderers. */
export function analysisSelections(run?: Run | null): IndicatorSelection[] {
  if (!run) return [];
  try {
    const snapshot: unknown = JSON.parse(
      String(run.parameters.indicators_json),
    );
    if (!isRecord(snapshot) || !Array.isArray(snapshot.indicators)) return [];
    return snapshot.indicators.flatMap(
      (item: unknown): IndicatorSelection[] => {
        if (
          !isRecord(item) ||
          typeof item.key !== "string" ||
          !/^[a-z][a-z0-9_]{0,31}$/.test(item.key) ||
          typeof item.indicator_id !== "string" ||
          !item.indicator_id
        )
          return [];
        const parameters = item.parameters ?? {};
        if (
          !isRecord(parameters) ||
          !Object.values(parameters).every(
            (value) =>
              typeof value === "string" ||
              (typeof value === "number" && Number.isFinite(value)),
          )
        )
          return [];
        if (
          item.outputs !== undefined &&
          (!Array.isArray(item.outputs) ||
            !item.outputs.every((value) => typeof value === "string"))
        )
          return [];
        return [
          {
            key: item.key,
            indicator_id: item.indicator_id,
            parameters: parameters as Record<string, string | number>,
            ...(item.outputs === undefined
              ? {}
              : { outputs: item.outputs as string[] }),
          },
        ];
      },
    );
  } catch {
    return [];
  }
}

/** Invalid JSON remains editable in forms; consumers receive an empty list. */
export function parseStringList(
  value: unknown,
  fallback: readonly string[] = [],
): string[] {
  if (value === undefined) return [...fallback];
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) &&
      parsed.every((item) => typeof item === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
}

export function analysisParameters(run: Run): [string, string][] {
  return analysisSelections(run).map((s) => {
    const parts = [
      s.indicator_id,
      ...Object.entries(s.parameters).map(([k, v]) => {
        if (k === "comparison_json" || k === "snapshot_json") {
          try {
            const rows: unknown = JSON.parse(String(v));
            return `${k === "comparison_json" ? "Comparação" : "Fonte externa"}: ${Array.isArray(rows) ? rows.length : "quantidade indisponível"} observações no snapshot`;
          } catch {
            return "Comparação: snapshot indisponível";
          }
        }
        return `${k}: ${v}`;
      }),
    ];
    if (s.outputs?.length) parts.push(`Saídas: ${s.outputs.join(", ")}`);
    return [s.key, parts.join(" · ")];
  });
}
