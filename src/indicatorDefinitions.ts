import { catalogDefinitions } from "./catalogDefinitions";
import type { IndicatorDefinition } from "./types";

/** Resolve historical inputs without adding their aliases to the picker catalog. */
export async function indicatorDefinitions(
  catalog: IndicatorDefinition[],
  ids: string[],
  signal: AbortSignal,
) {
  return catalogDefinitions(catalog, ids, "indicators", signal);
}
