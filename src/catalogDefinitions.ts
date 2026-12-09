import { request, resource } from "./api";

/** Enrich a published catalog with only the historical contracts requested. */
export async function catalogDefinitions<T extends { id: string }>(
  items: T[],
  ids: string[],
  entity: "indicators" | "strategies",
  signal: AbortSignal,
) {
  const missing = [...new Set(ids)].filter(
    (id) => !items.some((item) => item.id === id),
  );
  const historical = await Promise.all(
    missing.map((id) => request<T>(`/${entity}/${resource(id)}`, { signal })),
  );
  return [...items, ...historical];
}
