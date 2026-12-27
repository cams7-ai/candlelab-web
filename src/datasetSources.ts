import { allPages } from "./api";
import { candleIntervals } from "./candleIntervals";
import { useQuery } from "./hooks";
import type { Dataset } from "./types";

export const visualSourcesPath = (id: string) =>
  `/datasets/${encodeURIComponent(id)}/visual-sources`;

export async function loadVisualSources(id: string, signal?: AbortSignal) {
  const sources = await allPages<Dataset>(
    visualSourcesPath(id),
    signal,
    (source) => source.id,
  );
  return sources.sort(
    (a, b) =>
      (candleIntervals[a.interval] ?? Infinity) -
      (candleIntervals[b.interval] ?? Infinity),
  );
}

export function useVisualSources(id: string) {
  return useQuery((signal) => loadVisualSources(id, signal), [id]);
}

/** New APIs return link metadata in bulk. Older APIs retain the original fallback. */
export async function loadDatasetCatalog(signal: AbortSignal) {
  const datasets = await allPages<Dataset>(
    "/datasets?include_links=true",
    signal,
    (d) => d.id,
  );
  if (
    datasets.every(
      (d) =>
        d.secondary_source_ids !== undefined && d.is_secondary !== undefined,
    )
  )
    return datasets;
  const secondaryIds = new Set<string>();
  const links = new Map<string, string[]>();
  for (let offset = 0; offset < datasets.length; offset += 6) {
    await Promise.all(
      datasets.slice(offset, offset + 6).map(async (dataset) => {
        const sources = await loadVisualSources(dataset.id, signal);
        links.set(
          dataset.id,
          sources.map((source) => source.id),
        );
        sources.forEach((source) => secondaryIds.add(source.id));
      }),
    );
  }
  return datasets.map((d) => ({
    ...d,
    secondary_source_ids: links.get(d.id) ?? [],
    is_secondary: secondaryIds.has(d.id),
  }));
}
