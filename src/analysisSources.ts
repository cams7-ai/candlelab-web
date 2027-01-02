import { analysisSelections, isAnalysis, parseStringList } from "./analysis";
import { candleIntervals } from "./candleIntervals";
import type { Dataset, Run } from "./types";

export interface AnalysisChartSource {
  id: string;
  symbol: string;
  interval: string;
  content_hash?: string;
  indicators: string[];
}

export function isPrimaryAnalysisSource(
  source: AnalysisChartSource,
  main: Dataset,
) {
  return (
    source.id === main.id &&
    source.symbol === main.symbol &&
    source.interval === main.interval &&
    (source.content_hash === undefined ||
      source.content_hash === main.content_hash)
  );
}

/** Display only dataset identities recorded by the completed calculation. */
export function analysisChartSources(run?: Run): AnalysisChartSource[] {
  if (!isAnalysis(run) || run?.status !== "completed") return [];
  try {
    const snapshot: unknown = JSON.parse(run.policy?.analysis_sources ?? "{}");
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
      return [];
    const sources = new Map<string, AnalysisChartSource>();
    for (const selection of analysisSelections(run)) {
      const bindings: unknown = (snapshot as Record<string, unknown>)[
        selection.key
      ];
      if (!bindings || typeof bindings !== "object" || Array.isArray(bindings))
        continue;
      const symbols = [
        ...new Set([
          ...parseStringList(selection.parameters.universe_json, []),
          ...Object.keys(bindings),
        ]),
      ];
      for (const symbol of symbols) {
        const value: unknown = (bindings as Record<string, unknown>)[symbol];
        if (!value || typeof value !== "object" || Array.isArray(value))
          continue;
        const source = value as Record<string, unknown>;
        if (
          typeof source.id !== "string" ||
          !source.id.trim() ||
          source.symbol !== symbol ||
          typeof source.interval !== "string" ||
          !Object.hasOwn(candleIntervals, source.interval) ||
          (source.content_hash !== undefined &&
            typeof source.content_hash !== "string")
        )
          continue;
        const key = JSON.stringify([
          source.id,
          symbol,
          source.interval,
          source.content_hash,
        ]);
        const label = `${selection.key} · ${selection.indicator_id}`;
        const existing = sources.get(key);
        if (existing) {
          existing.indicators.push(label);
        } else {
          sources.set(key, {
            id: source.id,
            symbol,
            interval: source.interval,
            ...(typeof source.content_hash === "string"
              ? { content_hash: source.content_hash }
              : {}),
            indicators: [label],
          });
        }
      }
    }
    return [...sources.values()];
  } catch {
    return [];
  }
}
