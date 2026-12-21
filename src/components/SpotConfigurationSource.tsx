import { useEffect, useState } from "react";
import { allPages, request } from "../api";
import { useQuery } from "../hooks";
import type { Dataset, Session } from "../types";
import { StrategyObservationSources } from "./StrategyObservationSources";
import { ErrorNotice, Loading } from "./common";
import { utc } from "../utils";

type ReplayContext =
  | { available: false; reason: string }
  | {
      available: true;
      symbol: string;
      interval: string;
      first_open_time_ms: number;
      last_open_time_ms: number;
      candle_count: number;
    };

export function SpotConfigurationSource({
  strategyId,
  sessionId,
  value,
  filename,
  onChange,
  onReferenceChange,
  onBusyChange,
}: {
  strategyId:
    | "SCALPING@1"
    | "ARBITRAGE@1"
    | "MARKET_MAKING@1"
    | "PAIRS_TRADING@1"
    | "MACHINE_LEARNING@1";
  sessionId?: string;
  value: string;
  filename?: string | null;
  onChange: (raw: string, name: string) => void;
  onReferenceChange: (dataset: Dataset | undefined) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const ml = strategyId === "MACHINE_LEARNING@1";
  const pairs = strategyId === "PAIRS_TRADING@1";
  const arbitrage = strategyId === "ARBITRAGE@1";
  const marketMaking = strategyId === "MARKET_MAKING@1";
  const sourceName = ml
    ? "Machine Learning"
    : pairs
      ? "Pairs Trading"
      : marketMaking
        ? "Market Making"
        : arbitrage
          ? "Arbitragem"
          : "Scalping";
  const referenceLabel = ml
    ? "Candles de referência do Machine Learning"
    : pairs
      ? "Candles de referência do Pairs Trading"
      : marketMaking
        ? "Candles de referência do Market Making"
        : arbitrage
          ? "Candles de referência da Arbitragem"
          : "Candles de referência do Scalping";
  const replayName = ml
    ? "Machine Learning 12"
    : pairs
      ? "Pairs Trading 11"
      : marketMaking
        ? "Market Making 10"
        : arbitrage
          ? "Arbitragem 08"
          : "Scalping 07";
  const endpoint = ml
    ? "machine-learning"
    : pairs
      ? "pairs-trading"
      : marketMaking
        ? "market-making"
        : arbitrage
          ? "arbitrage"
          : "scalping";
  const candidates = useQuery(
    async (signal) => {
      if (sessionId) {
        const session = await request<Session>(
          `/sessions/${encodeURIComponent(sessionId)}`,
          { signal },
        );
        return [
          await request<Dataset>(
            `/datasets/${encodeURIComponent(session.dataset_id)}`,
            { signal },
          ),
        ];
      }
      return allPages<Dataset>("/datasets", signal, (item) => item.id);
    },
    [sessionId],
  );
  const [referenceId, setReferenceId] = useState<string>();
  const [mode, setMode] = useState<"official" | "mock">(
    marketMaking || ml ? "mock" : "official",
  );
  const replay = useQuery(
    (signal) =>
      !sessionId && mode === "mock"
        ? request<ReplayContext>(
            `/external-sources/${endpoint}/replay-context`,
            {
              signal,
            },
          )
        : Promise.resolve(undefined),
    [sessionId, mode, endpoint],
  );
  const context =
    mode === "mock" && replay.data?.available ? replay.data : undefined;
  const matches = context
    ? (candidates.data ?? []).filter(
        (item) =>
          item.symbol === context.symbol &&
          item.quote_asset === "USDT" &&
          item.interval === context.interval &&
          item.candle_count === context.candle_count &&
          item.first_open_time_ms === context.first_open_time_ms &&
          item.last_open_time_ms === context.last_open_time_ms,
      )
    : [];
  const automatic = matches.length === 1 ? matches[0] : undefined;
  const reference = sessionId
    ? candidates.data?.[0]
    : referenceId !== undefined
      ? candidates.data?.find((item) => item.id === referenceId)
      : automatic;
  useEffect(() => onReferenceChange(reference), [reference, onReferenceChange]);
  return (
    <div className="spot-configuration-source">
      <StrategyObservationSources
        dataset={reference?.quote_asset === "USDT" ? reference : undefined}
        indicatorId={strategyId}
        onProviderModeChange={setMode}
        observationContext={context}
        value={value}
        filename={filename ?? undefined}
        onChange={onChange}
        onBusyChange={onBusyChange}
        referenceControl={
          !sessionId ? (
            <>
              <label>
                {referenceLabel}
                <select
                  value={reference?.id ?? referenceId ?? ""}
                  onChange={(event) => setReferenceId(event.target.value)}
                >
                  <option value="">Selecione os candles de referência</option>
                  {(candidates.data ?? [])
                    .filter((item) => item.quote_asset === "USDT")
                    .map((item, index) => (
                      <option key={item.id} value={item.id}>
                        {item.symbol} · {item.interval} · {item.candle_count}{" "}
                        candles · {utc(item.first_open_time_ms)} —{" "}
                        {utc(item.last_open_time_ms)} UTC · Conjunto {index + 1}
                      </option>
                    ))}
                </select>
              </label>
              {candidates.loading && <Loading />}
              {candidates.error && (
                <ErrorNotice
                  error={candidates.error}
                  retry={candidates.retry}
                />
              )}
              {mode === "mock" && replay.loading && (
                <p role="status">Consultando o período da demonstração…</p>
              )}
              {mode === "mock" && replay.error && (
                <ErrorNotice error={replay.error} retry={replay.retry} />
              )}
              {context && (
                <p role="status">
                  Replay {replayName} identificado: {context.candle_count}{" "}
                  observações de {utc(context.first_open_time_ms)} a{" "}
                  {utc(context.last_open_time_ms)} UTC.
                </p>
              )}
              {context && !reference && (
                <small className="muted">
                  {matches.length > 1
                    ? "Há vários conjuntos no período do replay. Escolha os candles que deseja usar."
                    : "Importe ou selecione os candles compatíveis com o período do replay para carregar a fonte."}
                </small>
              )}
              {mode === "mock" && replay.data?.available === false && (
                <small className="muted">
                  A demonstração configurada não informa um replay histórico.
                  Selecione os candles de referência ou configure o replay
                  {replayName}.
                </small>
              )}
              {!context && (
                <small className="muted">
                  A referência preenche símbolo, intervalo e período da fonte.
                </small>
              )}
            </>
          ) : undefined
        }
      />
      {sessionId && candidates.loading && <Loading />}
      {sessionId && candidates.error && (
        <ErrorNotice error={candidates.error} retry={candidates.retry} />
      )}
      {reference && reference.quote_asset !== "USDT" && (
        <p role="alert">
          A fonte de {sourceName} exige candles cotados em USDT.
        </p>
      )}
    </div>
  );
}
