import { catalogDefinitions } from "./catalogDefinitions";
import type { Strategy } from "./types";

export type StrategyCatalog = {
  items: Strategy[];
  aliases?: Record<string, string>;
  contract_version?: string;
};

const replacements: Record<string, string> = {
  "TV_BOLLINGER_DIRECTED_STOP@1": "TV_BOLLINGER_STOP@1",
  "TV_PRICE_CHANNEL@1": "TV_CHANNEL_BREAKOUT@1",
  "BOLLINGER_RECOVERY@1": "BOLLINGER_RECOVERY@2",
  "MEAN_REVERSION@1": "MEAN_REVERSION@2",
  "RSI_BOLLINGER@1": "RSI_BOLLINGER@2",
  "RANKING_CONFIRMATION@1": "RANKING_CONFIRMATION@2",
  "MOMENTUM_RANKING@1": "MOMENTUM_RANKING@2",
  "TV_TECHNICAL_RATINGS@1": "TV_TECHNICAL_RATINGS@2",
};

export function canonicalStrategies(items: Strategy[]) {
  const available = new Set(items.map((item) => item.id));
  return items.filter((item) => !available.has(replacements[item.id]));
}

/** Find contracts in saved snapshots without reading auxiliary market data. */
export function strategyReferences(value: unknown): string[] {
  const ids = new Set<string>();
  function visit(node: unknown) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const row = node as Record<string, unknown>;
    if (row.kind === "analysis") return;
    if (
      typeof row.strategy_id === "string" &&
      row.strategy_id !== "CUSTOM_COMBINATION@1"
    )
      ids.add(row.strategy_id);
    for (const key of [
      "members",
      "components",
      "combination",
      "combination_snapshot",
      "parameters",
    ])
      visit(row[key]);
    for (const key of ["definition_json", "members_json"])
      if (typeof row[key] === "string") {
        try {
          visit(JSON.parse(row[key] as string));
        } catch {
          /* Existing validation reports malformed definitions. */
        }
      }
  }
  visit(value);
  return [...ids];
}

export async function strategyDefinitions(
  items: Strategy[],
  ids: string[],
  signal: AbortSignal,
  aliases: Record<string, string> = replacements,
) {
  let definitions = await catalogDefinitions(
    items,
    ids.filter((id) => id in aliases),
    "strategies",
    signal,
  );
  // Historical recipes keep their original component versions as well.
  while (true) {
    const missing = strategyReferences(definitions).filter(
      (id) => id in aliases && !definitions.some((item) => item.id === id),
    );
    if (!missing.length) return definitions;
    definitions = await catalogDefinitions(
      definitions,
      missing,
      "strategies",
      signal,
    );
  }
}
