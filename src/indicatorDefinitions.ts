import { request, resource } from "./api";
import type { IndicatorDefinition } from "./types";

/** Resolve historical inputs without adding their aliases to the picker catalog. */
export async function indicatorDefinitions(
  catalog: IndicatorDefinition[],
  ids: string[],
  signal: AbortSignal,
) {
  const missing = [...new Set(ids)].filter(
    (id) => !catalog.some((item) => item.id === id),
  );
  const compatible = await Promise.all(
    missing.map((id) =>
      request<IndicatorDefinition>(`/indicators/${resource(id)}`, { signal }),
    ),
  );
  return [...catalog, ...compatible];
}
