import { allPages, request } from "./api";
import type { ExternalObservationSource } from "./externalObservationSources";

export interface StoredSource {
  id: string;
  indicator_id: string;
  symbol: string;
  currency?: string | null;
  name: string;
  source: string;
  snapshot_json?: string;
  observation_count: number;
  synthetic: boolean;
}
const decode = (source: StoredSource): ExternalObservationSource => ({
  id: source.id,
  indicatorId: source.indicator_id,
  symbol: source.symbol,
  currency: source.currency ?? undefined,
  name: source.name,
  source: source.source,
  snapshot: source.snapshot_json,
  count: source.observation_count,
});
export const listExternalSources = async (signal: AbortSignal) =>
  (await allPages<StoredSource>("/external-sources?limit=100", signal)).map(
    decode,
  );
export const loadExternalSource = async (id: string, signal: AbortSignal) =>
  decode(
    await request<StoredSource>(`/external-sources/${encodeURIComponent(id)}`, {
      signal,
    }),
  );
export const saveExternalSource = async (
  source: ExternalObservationSource,
  signal: AbortSignal,
) =>
  decode(
    await request<StoredSource>("/external-sources", {
      method: "POST",
      signal,
      body: JSON.stringify({
        indicator_id: source.indicatorId,
        symbol: source.symbol,
        currency: source.currency,
        name: source.name,
        source: source.source,
        snapshot_json: source.snapshot,
      }),
    }),
  );
export const acquireExternalSource = async (
  kind: "open-interest/binance" | "open-interest/mockoon" | "analyst-mock",
  body: Record<string, string | number>,
  signal: AbortSignal,
) =>
  decode(
    await request<StoredSource>(`/external-sources/${kind}`, {
      method: "POST",
      body: JSON.stringify(body),
      signal,
    }),
  );
