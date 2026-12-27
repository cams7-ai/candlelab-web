import type { SecondarySignals } from "./secondarySignals";
import type { ExecutionProfile } from "./execution";
import type { IndicatorSelection } from "./analysis";
import { findConfigurationUsage } from "./configurationUsage";
import type {
  ApiErrorBody,
  BinanceInput,
  Dataset,
  Page,
  Run,
  Session,
  SessionTimeWindow,
  TimeWindowRange,
  CombinationDefinition,
  StrategyCombination,
} from "./types";
export type RunRequest =
  | (Pick<Run, "strategy_id" | "parameters" | "auxiliary_filename"> & {
      execution?: ExecutionProfile;
      secondary_signals?: SecondarySignals;
    })
  | {
      combination_id: string;
      execution?: ExecutionProfile;
      secondary_signals?: SecondarySignals;
    };

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: ApiErrorBody,
  ) {
    super(body.error.message);
  }
}
export const apiBase =
  (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(
    /\/$/,
    "",
  ) + "/api/v1";
export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(apiBase + path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : options.body
          ? { "Content-Type": "application/json" }
          : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    let body: ApiErrorBody;
    try {
      const payload = await response.json();
      if (!payload?.error?.message)
        throw new Error("Resposta de erro sem contrato HTTP.");
      body = payload;
    } catch {
      body = {
        error: {
          code: String(response.status),
          message: "Não foi possível concluir a requisição.",
          details: null,
        },
      };
    }
    throw new ApiError(response.status, body);
  }
  return response.status === 204 ? undefined : response.json();
}
export async function allPages<T>(
  path: string,
  signal?: AbortSignal,
  key?: (item: T) => string,
  options: Pick<RequestInit, "cache"> = {},
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  const cursors = new Set<string>();
  do {
    const query = new URLSearchParams();
    if (cursor) query.set("cursor", cursor);
    const page: Page<T> = await request(
      path + (path.includes("?") ? "&" : "?") + query,
      { ...options, signal },
    );
    items.push(...page.items);
    cursor = page.next_cursor;
    if (cursor && cursors.has(cursor))
      throw new Error("A API repetiu o cursor de paginação.");
    if (cursor) cursors.add(cursor);
  } while (cursor);
  return key
    ? Array.from(new Map(items.map((item) => [key(item), item])).values())
    : items;
}
export const api = {
  timeWindows: (sessionId: string, signal?: AbortSignal) =>
    allPages<SessionTimeWindow>(
      `/sessions/${resource(sessionId)}/time-windows`,
      signal,
      (item) => item.id,
    ),
  saveTimeWindow: (
    sessionId: string,
    body: TimeWindowRange & { name: string },
    signal?: AbortSignal,
  ) =>
    request<SessionTimeWindow>(
      `/sessions/${resource(sessionId)}/time-windows`,
      {
        method: "POST",
        body: JSON.stringify(body),
        signal,
      },
    ),
  deleteTimeWindow: (
    sessionId: string,
    windowId: string,
    signal?: AbortSignal,
  ) =>
    request<void>(
      `/sessions/${resource(sessionId)}/time-windows/${resource(windowId)}`,
      {
        method: "DELETE",
        signal,
      },
    ),
  combinations: (signal?: AbortSignal) =>
    allPages<StrategyCombination>("/strategy-combinations", signal, undefined, {
      cache: "no-store",
    }),
  configurationUsage: async (
    target: StrategyCombination,
    signal?: AbortSignal,
  ) => {
    const [combinations, sessions] = await Promise.all([
      allPages<StrategyCombination>(
        "/strategy-combinations",
        signal,
        (item) => item.id,
      ),
      allPages<Session>("/sessions", signal, (item) => item.id),
    ]);
    const current = combinations.find((item) => item.id === target.id);
    if (!current)
      throw new Error(
        "A configuração não está mais disponível. Atualize o catálogo.",
      );
    const runs: Run[] = [];
    for (let index = 0; index < sessions.length; index += 4) {
      const batches = await Promise.all(
        sessions
          .slice(index, index + 4)
          .map((session) =>
            allPages<Run>(
              `/sessions/${encodeURIComponent(session.id)}/runs`,
              signal,
              (item) => item.id,
            ),
          ),
      );
      runs.push(...batches.flat());
    }
    return findConfigurationUsage(current, combinations, runs);
  },
  saveCombination: (
    body: CombinationDefinition,
    id?: string,
    signal?: AbortSignal,
  ) =>
    request<StrategyCombination>(
      "/strategy-combinations" + (id ? `/${encodeURIComponent(id)}` : ""),
      { method: id ? "PUT" : "POST", body: JSON.stringify(body), signal },
    ),
  deleteCombination: (id: string, signal?: AbortSignal) =>
    request<void>(`/strategy-combinations/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
    }),
  datasetSessions: async (id: string, signal?: AbortSignal) =>
    (
      await allPages<Session>("/sessions", signal, (session) => session.id)
    ).filter(
      (session) =>
        session.dataset_id === id || session.visual_dataset_id === id,
    ),
  deleteDataset: (id: string, signal?: AbortSignal) =>
    request<void>(`/datasets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
    }),
  sessionRuns: (id: string, signal?: AbortSignal) =>
    allPages<Run>(
      `/sessions/${encodeURIComponent(id)}/runs`,
      signal,
      (run) => run.id,
    ),
  deleteSession: (id: string, signal?: AbortSignal) =>
    request<void>(`/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
    }),
  deleteRun: (id: string, signal?: AbortSignal) =>
    request<void>(`/runs/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
    }),
  binance: (body: BinanceInput, signal?: AbortSignal) =>
    request<Dataset>("/datasets/binance", {
      method: "POST",
      body: JSON.stringify(body),
      signal,
    }),
  upload: (
    file: File,
    symbol: string,
    interval: string,
    signal?: AbortSignal,
  ) => {
    const body = new FormData();
    body.set("file", file);
    body.set("symbol", symbol);
    body.set("interval", interval);
    return request<Dataset>("/datasets", { method: "POST", body, signal });
  },
  createSession: (body: Omit<Session, "id">, signal?: AbortSignal) =>
    request<Session>("/sessions", {
      method: "POST",
      body: JSON.stringify(body),
      signal,
    }),
  createAnalysis: (
    id: string,
    indicators: IndicatorSelection[],
    signal?: AbortSignal,
    datasetSources?: Record<string, Record<string, string>>,
    timeWindowId?: string,
  ) =>
    request<Run>(`/sessions/${encodeURIComponent(id)}/analyses`, {
      method: "POST",
      body: JSON.stringify({
        indicators,
        ...(timeWindowId ? { time_window_id: timeWindowId } : {}),
        ...(datasetSources && Object.keys(datasetSources).length
          ? { dataset_sources: datasetSources }
          : {}),
      }),
      headers: { "Idempotency-Key": crypto.randomUUID() },
      signal,
    }),
  createQuarterly: (
    id: string,
    body: Record<string, unknown>,
    key: string,
    signal?: AbortSignal,
  ) =>
    request<{
      items: {
        quarter: string;
        partial: boolean;
        session_id: string;
        run: Run;
      }[];
    }>(`/sessions/${encodeURIComponent(id)}/quarterly-runs`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Idempotency-Key": key },
      signal,
    }),
  createRun: (
    id: string,
    body: RunRequest,
    signal?: AbortSignal,
    key: string = crypto.randomUUID(),
  ) =>
    request<Run>(`/sessions/${encodeURIComponent(id)}/runs`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Idempotency-Key": key },
      signal,
    }),
};
export const resource = (id: string) => encodeURIComponent(id);
