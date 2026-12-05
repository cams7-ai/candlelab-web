import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, request } from "../api";
import { useQuery } from "../hooks";
import type { Dataset, Instrument } from "../types";
import { binanceInput, datasetName, utc } from "../utils";
import { ErrorNotice, Loading } from "./common";
import { Icon } from "./Icon";
import {
  estimateAcquisitionCandles,
  utcInputMillis,
  type AcquisitionLimits,
} from "../acquisitionLimits";

export interface CandleAcquisitionPreset {
  symbol: string;
  interval: string;
  start: string;
  end: string;
}

/** Shared acquisition form for the Candles page and auxiliary-source dialogs. */
export function CandleAcquisitionForm({
  mode,
  preset,
  onComplete,
  onStart,
  onBusyChange,
  existingDatasets = [],
}: {
  mode: "binance" | "json";
  preset?: CandleAcquisitionPreset;
  onComplete: (dataset: Dataset, reused?: boolean) => void;
  existingDatasets?: Dataset[];
  onStart?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const catalog = useQuery(
    (signal) =>
      request<{ items: Instrument[]; acquisition_limits?: AcquisitionLimits }>(
        "/instruments",
        { signal },
      ),
    [],
  );
  const [symbol, setSymbol] = useState(preset?.symbol ?? "");
  const [interval, setInterval] = useState(preset?.interval ?? "");
  const [start, setStart] = useState(preset?.start ?? "");
  const [end, setEnd] = useState(preset?.end ?? "");
  const [limit, setLimit] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [reuseCandidate, setReuseCandidate] = useState<Dataset>();
  const active = useRef<AbortController>();
  const submitting = useRef(false);
  useEffect(() => {
    setBusy(false);
    setError(undefined);
    setFile(undefined);
    submitting.current = false;
    return () => active.current?.abort();
  }, [mode]);
  useEffect(() => {
    setReuseCandidate(undefined);
  }, [mode, symbol, interval, start, end]);
  const instruments = catalog.data?.items ?? [];
  const instrument =
    instruments.find((i) => i.symbol === symbol) ??
    (preset ? undefined : instruments[0]);
  const actualSymbol = instrument?.symbol ?? "";
  const actualInterval = instrument?.intervals.includes(interval)
    ? interval
    : preset
      ? ""
      : (instrument?.intervals[0] ?? "");
  const acquisitionLimits = catalog.data?.acquisition_limits;
  const duration =
    acquisitionLimits?.interval_ms[actualInterval] ??
    (
      { "1m": 60_000, "5m": 300_000, "1h": 3_600_000 } as Record<string, number>
    )[actualInterval];
  const estimated =
    mode === "binance"
      ? estimateAcquisitionCandles(start, end, duration)
      : undefined;
  const overLimit =
    estimated !== undefined &&
    acquisitionLimits !== undefined &&
    estimated > acquisitionLimits.max_candles;
  const limitMessage = overLimit
    ? `O período exige ${estimated!.toLocaleString("pt-BR")} candles; o limite total da API é ${acquisitionLimits!.max_candles.toLocaleString("pt-BR")}. Reduza o período ou ajuste a configuração da API antes de buscar.`
    : undefined;
  const compatibleSource = existingDatasets.some(
    (item) =>
      item.symbol === actualSymbol &&
      item.interval === actualInterval &&
      item.first_open_time_ms <= utcInputMillis(start) &&
      item.last_open_time_ms >= utcInputMillis(end),
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    await load();
  }
  async function load(force = false) {
    if (submitting.current) return;
    submitting.current = true;
    const controller = new AbortController();
    active.current = controller;
    setError(undefined);
    setBusy(true);
    onBusyChange?.(true);
    onStart?.();
    try {
      if (!actualSymbol || !actualInterval)
        throw new Error("Selecione símbolo e intervalo.");
      if (mode === "binance" && !force && start && end) {
        const input = binanceInput(
          actualSymbol,
          actualInterval,
          start,
          end,
          limit,
        );
        const candidate = existingDatasets
          .filter(
            (item) =>
              item.symbol === actualSymbol &&
              item.interval === actualInterval &&
              item.first_open_time_ms <= Date.parse(input.startTime!) &&
              item.last_open_time_ms >= Date.parse(input.endTime!),
          )
          .sort(
            (a, b) =>
              a.candle_count - b.candle_count || a.id.localeCompare(b.id),
          )[0];
        if (candidate) {
          setReuseCandidate(candidate);
          return;
        }
      }
      if (mode === "binance" && overLimit) throw new Error(limitMessage);
      const result =
        mode === "binance"
          ? await api.binance(
              binanceInput(actualSymbol, actualInterval, start, end, limit),
              controller.signal,
            )
          : file
            ? await api.upload(
                file,
                actualSymbol,
                actualInterval,
                controller.signal,
              )
            : (() => {
                throw new Error("Selecione um arquivo JSON.");
              })();
      if (!controller.signal.aborted)
        onComplete(
          result,
          existingDatasets.some((item) => item.id === result.id),
        );
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) {
        submitting.current = false;
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  }
  if (catalog.loading) return <Loading />;
  if (catalog.error)
    return <ErrorNotice error={catalog.error} retry={catalog.retry} />;
  if (preset && (!actualSymbol || !actualInterval))
    return (
      <p role="alert">
        O ativo ou o intervalo necessário não está disponível na Binance.
      </p>
    );
  return (
    <form className="panel form" onSubmit={submit} aria-busy={busy}>
      <label>
        Símbolo *
        <select
          value={actualSymbol}
          disabled={!!preset}
          onChange={(e) => setSymbol(e.target.value)}
          required
        >
          {instruments.map((i) => (
            <option key={i.symbol} value={i.symbol}>
              {i.base_asset}/{i.quote_asset}
            </option>
          ))}
        </select>
      </label>
      <label>
        Intervalo *
        <select
          value={actualInterval}
          disabled={!!preset}
          onChange={(e) => setInterval(e.target.value)}
          required
        >
          {instrument?.intervals.map((i) => <option key={i}>{i}</option>)}
        </select>
      </label>
      {mode === "binance" ? (
        <>
          <div className="field-grid">
            <label>
              Início (UTC)
              <input
                type="datetime-local"
                step="1"
                value={start}
                required={!!preset}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              Fim (UTC)
              <input
                type="datetime-local"
                step="1"
                value={end}
                required={!!preset}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <label>
            Limite por requisição
            <input
              type="number"
              min="1"
              max={acquisitionLimits?.max_per_request ?? 1000}
              step="1"
              placeholder="Opcional"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
          <p className="muted">
            {preset
              ? `O ativo e o intervalo de ${preset.interval} seguem os requisitos do indicador. As datas UTC já cobrem o período necessário. O período completo é buscado em páginas; o limite define o tamanho de cada requisição.`
              : "Somente símbolo e intervalo são obrigatórios. Datas em UTC consideram a abertura dos candles. Sem datas, serão buscados os mais recentes; limite padrão de até 500."}
          </p>
          {estimated !== undefined && (
            <p role="status" className="muted" aria-live="polite">
              Estimativa: {estimated.toLocaleString("pt-BR")} candles
              {acquisitionLimits
                ? ` · Limite total: ${acquisitionLimits.max_candles.toLocaleString("pt-BR")}`
                : ""}
              .
            </p>
          )}
          {limitMessage && (
            <p role="alert" className="negative">
              {limitMessage}
              {compatibleSource &&
                " Uma fonte já carregada pode ser reutilizada sem novo download."}
            </p>
          )}
        </>
      ) : (
        <label className="upload">
          Arquivo JSON *
          <Icon name="json" standalone className="upload-icon" />
          <input
            type="file"
            accept=".json,application/json"
            required
            onChange={(e) => setFile(e.target.files?.[0])}
          />
          <span className="muted">
            Arquivo original de candles Binance, com os 12 campos por linha.
          </span>
        </label>
      )}
      {error != null && <ErrorNotice error={error} />}
      {reuseCandidate && (
        <section
          className="source-reuse-notice"
          aria-label="Fonte já disponível"
        >
          <p>
            <Icon name="check" />
            <strong>Já existe uma fonte que cobre esse período.</strong>
          </p>
          <p>
            {datasetName(reuseCandidate)} ·{" "}
            {reuseCandidate.candle_count.toLocaleString("pt-BR")} candles
          </p>
          <p className="muted">
            {utc(reuseCandidate.first_open_time_ms)} —{" "}
            {utc(reuseCandidate.last_open_time_ms)} (UTC). Reutilize os candles
            carregados ou busque novamente para conferir os dados da Binance.
          </p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                setError(undefined);
                try {
                  onComplete(reuseCandidate, true);
                } catch (error) {
                  setError(error);
                }
              }}
            >
              Usar fonte existente
            </button>
            <button
              type="button"
              disabled={busy || overLimit}
              onClick={() => void load(true)}
            >
              Buscar novamente na Binance
            </button>
          </div>
        </section>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          !!reuseCandidate ||
          !actualSymbol ||
          !actualInterval ||
          (overLimit && !compatibleSource)
        }
        aria-busy={busy}
      >
        <Icon
          name={busy ? "loading" : mode === "binance" ? "download" : "import"}
          spin={busy}
        />
        {busy
          ? "Aguarde…"
          : mode === "binance"
            ? "Buscar candles"
            : "Importar candles"}
      </button>
    </form>
  );
}
