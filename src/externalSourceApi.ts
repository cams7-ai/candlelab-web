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
  kind:
    | "open-interest/binance"
    | "analyst-mock"
    | "scalping/spot"
    | "arbitrage/spot"
    | "market-making/mockoon"
    | "pairs-trading/binance"
    | "pairs-trading/mockoon"
    | "machine-learning/mockoon"
    | "momentum-ranking/binance"
    | "momentum-ranking/mockoon",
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

export type SpotMode = "official" | "mock";
export interface SpotCoverage {
  mode: SpotMode;
  symbol: string;
  required: number;
  available: number;
  missing: number;
  first_missing_open_time_ms?: number | null;
  method: string;
}
export interface SpotCollection {
  status: "IDLE" | "RUNNING" | "STOPPING" | "STOPPED" | "COMPLETED" | "FAILED";
  mode: SpotMode;
  symbol: string;
  observation_count: number;
  last_open_time_ms?: number;
  replay_fixture?: string | null;
  error?: string | null;
}
export const spotCoverage = (
  datasetId: string,
  mode: SpotMode,
  signal: AbortSignal,
  strategy: "scalping" | "arbitrage" = "scalping",
) =>
  request<SpotCoverage>(
    `/external-sources/${strategy}/coverage?${new URLSearchParams({ dataset_id: datasetId, mode })}`,
    { signal },
  );
export const spotCollection = (
  symbol: string,
  mode: SpotMode,
  signal: AbortSignal,
  strategy: "scalping" | "arbitrage" = "scalping",
) =>
  request<SpotCollection>(
    `/external-sources/${strategy}/collection?${new URLSearchParams({ symbol, mode })}`,
    { signal },
  );
export const changeSpotCollection = (
  symbol: string,
  mode: SpotMode,
  stop: boolean,
  signal: AbortSignal,
  strategy: "scalping" | "arbitrage" = "scalping",
) =>
  request<SpotCollection>(
    `/external-sources/${strategy}/collection${stop ? "/stop" : ""}`,
    {
      method: "POST",
      signal,
      body: JSON.stringify({
        symbol,
        mode,
        ...(stop ? {} : { duration_seconds: 180 }),
      }),
    },
  );
