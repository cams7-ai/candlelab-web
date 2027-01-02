import {
  candleIntervals as intervals,
  compatibleSecondaryIntervals,
} from "../candleIntervals";
import { loadVisualSources, visualSourcesPath } from "../datasetSources";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, request, allPages } from "../api";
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
  lockPeriod = false,
  onComplete,
  onStart,
  onBusyChange,
  existingDatasets = [],
  allowSecondary = false,
}: {
  mode: "binance" | "json";
  preset?: CandleAcquisitionPreset;
  lockPeriod?: boolean;
  onComplete: (
    dataset: Dataset,
    reused?: boolean,
    auxiliaryId?: string,
    partial?: boolean,
    auxiliaryDataset?: Dataset,
    auxiliaryDatasets?: Dataset[],
  ) => void | Promise<void>;
  allowSecondary?: boolean;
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
  const auxiliaryHelpId = useId();
  const [secondary, setSecondary] = useState(false);
  const [auxInterval, setAuxInterval] = useState("1m");
  const [auxFile, setAuxFile] = useState<File>();
  const [primary, setPrimary] = useState<Dataset>();
  const [existingPrimary, setExistingPrimary] = useState(false);
  const [savedSources, setSavedSources] = useState<Dataset[]>([]);
  const [auxStatus, setAuxStatus] = useState("");
  const [auxDone, setAuxDone] = useState(false);
  const [symbol, setSymbol] = useState(preset?.symbol ?? "");
  const [interval, setInterval] = useState(preset?.interval ?? "");
  const [editableStart, setStart] = useState(preset?.start ?? "");
  const [editableEnd, setEnd] = useState(preset?.end ?? "");
  const start = lockPeriod && preset ? preset.start : editableStart;
  const end = lockPeriod && preset ? preset.end : editableEnd;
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
    setPrimary(undefined);
    setExistingPrimary(false);
    setSavedSources([]);
    setAuxFile(undefined);
    setAuxStatus("");
    setAuxDone(false);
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
    acquisitionLimits?.interval_ms[actualInterval] ?? intervals[actualInterval];
  const estimated =
    mode === "binance"
      ? estimateAcquisitionCandles(start, end, duration)
      : undefined;
  const compatibleIntervals = compatibleSecondaryIntervals(
    duration,
    instrument?.intervals ?? [],
  );
  const selectedAuxInterval = compatibleIntervals.includes(auxInterval)
    ? auxInterval
    : (compatibleIntervals[0] ?? "");
  useEffect(() => {
    if (!selectedAuxInterval) {
      setSecondary(false);
      setAuxDone(false);
      setAuxStatus("");
    }
  }, [selectedAuxInterval]);
  const auxiliaryDuration = intervals[selectedAuxInterval];
  const coverageStart = primary?.first_open_time_ms ?? utcInputMillis(start);
  const coverageEnd = primary
    ? primary.last_open_time_ms + intervals[primary.interval]
    : utcInputMillis(end) + duration;
  const auxiliaryCount =
    Number.isFinite(coverageStart) &&
    Number.isFinite(coverageEnd) &&
    auxiliaryDuration
      ? Math.ceil((coverageEnd - coverageStart) / auxiliaryDuration)
      : undefined;
  async function loadExistingPrimary(result: Dataset, signal: AbortSignal) {
    const sources = await loadVisualSources(result.id, signal);
    if (signal.aborted) return;
    setPrimary(result);
    setExistingPrimary(true);
    setSavedSources(sources);
    setSymbol(result.symbol);
    setInterval(result.interval);
    setStart(new Date(result.first_open_time_ms).toISOString().slice(0, 19));
    setEnd(new Date(result.last_open_time_ms).toISOString().slice(0, 19));
    setSecondary(sources.length > 0);
    if (sources.length) setAuxInterval(sources[0].interval);
    setAuxDone(true);
    setReuseCandidate(undefined);
    setAuxStatus(
      "Conjunto existente carregado para consulta. Gerencie os candles secundários na tela de edição.",
    );
    await onComplete(
      result,
      true,
      sources.length === 1 ? sources[0].id : undefined,
      false,
      sources.length === 1 ? sources[0] : undefined,
      sources,
    );
  }
  async function completePrimary(
    result: Dataset,
    reused = false,
    signal?: AbortSignal,
  ) {
    if (!secondary) {
      await onComplete(result, reused);
      return;
    }
    setPrimary(result);
    setAuxDone(false);
    onComplete(result, reused, undefined, true);
    setAuxStatus("Principal disponível. Carregando auxiliar…");
    try {
      if (!selectedAuxInterval)
        throw new Error("Selecione um intervalo auxiliar menor e compatível.");
      const first = result.first_open_time_ms;
      const last =
        result.last_open_time_ms +
        intervals[result.interval] -
        auxiliaryDuration;
      const existing = await allPages<Dataset>(
        "/datasets",
        signal,
        (d) => d.id,
      );
      const candidate = (mode === "binance" ? existing : [])
        .filter(
          (d) =>
            d.symbol === result.symbol &&
            d.interval === selectedAuxInterval &&
            d.first_open_time_ms <= first &&
            d.last_open_time_ms >= last,
        )
        .sort(
          (a, b) => a.candle_count - b.candle_count || a.id.localeCompare(b.id),
        )[0];
      const auxiliary =
        candidate ??
        (mode === "binance"
          ? await api.binance(
              binanceInput(
                result.symbol,
                selectedAuxInterval,
                new Date(first).toISOString().slice(0, 19),
                new Date(last).toISOString().slice(0, 19),
                limit,
              ),
              signal,
            )
          : auxFile
            ? await api.upload(
                auxFile,
                result.symbol,
                selectedAuxInterval,
                signal,
              )
            : (() => {
                throw new Error("Selecione o arquivo JSON auxiliar.");
              })());
      await request(visualSourcesPath(result.id), {
        method: "POST",
        body: JSON.stringify({
          dataset_id: auxiliary.id,
          reused: existing.some((item) => item.id === auxiliary.id),
        }),
        signal,
      });
      if (signal?.aborted) return;
      setAuxStatus("Principal e auxiliar disponíveis. Vínculo visual salvo.");
      setAuxDone(true);
      onComplete(result, reused, auxiliary.id, false, auxiliary);
    } catch (error) {
      if (!signal?.aborted)
        setAuxStatus(
          "Falha parcial: principal preservado; auxiliar indisponível. Corrija o problema e tente somente o auxiliar.",
        );
      throw error;
    }
  }
  function markAuxiliaryPending() {
    setAuxDone(false);
    setError(undefined);
    if (primary) {
      setAuxStatus(
        "Principal preservado; alterações auxiliares ainda não carregadas.",
      );
      onComplete(primary, true, undefined, true);
    }
  }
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
  async function load(force = false, reused?: Dataset) {
    if (submitting.current || existingPrimary) return;
    submitting.current = true;
    const controller = new AbortController();
    active.current = controller;
    setError(undefined);
    setBusy(true);
    onBusyChange?.(true);
    if (!primary) onStart?.();
    try {
      if (reused) {
        setReuseCandidate(undefined);
        if (allowSecondary)
          await loadExistingPrimary(reused, controller.signal);
        else await completePrimary(reused, true, controller.signal);
        return;
      }
      if (primary && secondary) {
        await completePrimary(primary, true, controller.signal);
        return;
      }
      if (!actualSymbol || !actualInterval)
        throw new Error("Selecione símbolo e intervalo.");
      const available = allowSecondary
        ? await allPages<Dataset>("/datasets", controller.signal, (d) => d.id)
        : existingDatasets;
      if (mode === "binance" && !force && start && end) {
        const input = binanceInput(
          actualSymbol,
          actualInterval,
          start,
          end,
          limit,
        );
        const exact = allowSecondary
          ? available.find(
              (item) =>
                item.symbol === actualSymbol &&
                item.interval === actualInterval &&
                item.first_open_time_ms === Date.parse(input.startTime!) &&
                item.last_open_time_ms === Date.parse(input.endTime!),
            )
          : undefined;
        if (exact) {
          await loadExistingPrimary(exact, controller.signal);
          return;
        }
        const candidate = available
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
      if (!controller.signal.aborted) {
        const reused = available.some((item) => item.id === result.id);
        if (allowSecondary && reused)
          await loadExistingPrimary(result, controller.signal);
        else await completePrimary(result, reused, controller.signal);
      }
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
    <form
      className="panel form candle-acquisition-form"
      onSubmit={submit}
      aria-busy={busy}
    >
      <fieldset disabled={busy || !!primary} className="acquisition-fields">
        {allowSecondary && <legend>Candles principais</legend>}
        <div className="field-grid acquisition-instrument-fields">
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
        </div>
        {mode === "binance" ? (
          <>
            <div className="field-grid">
              <label>
                Início (UTC)
                <input
                  type="datetime-local"
                  step="1"
                  value={start}
                  disabled={lockPeriod && !!preset}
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
                  disabled={lockPeriod && !!preset}
                  required={!!preset}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            <div className="acquisition-search-settings">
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
                  ? `O ativo e o intervalo de ${preset.interval} seguem os requisitos do indicador. ${lockPeriod ? "As datas UTC são calculadas automaticamente conforme os candles principais e os requisitos do indicador." : "As datas UTC já cobrem o período necessário."} O período completo é buscado em páginas; o limite define o tamanho de cada requisição.`
                  : "Datas em UTC referem-se à abertura dos candles. Sem datas, a busca retorna os mais recentes (até 500 por padrão)."}
              </p>
            </div>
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
      </fieldset>
      {allowSecondary && (
        <fieldset
          disabled={busy || existingPrimary}
          className="acquisition-secondary acquisition-fields"
        >
          <label className="acquisition-toggle">
            <input
              type="checkbox"
              checked={secondary}
              disabled={!compatibleIntervals.length}
              aria-describedby={auxiliaryHelpId}
              onChange={(e) => {
                setSecondary(e.target.checked);
                if (!e.target.checked && primary) {
                  onComplete(primary, true);
                  setPrimary(undefined);
                  setAuxStatus("");
                }
              }}
            />{" "}
            Carregar candles para o gráfico secundário
          </label>
          <p className="muted acquisition-secondary-help" id={auxiliaryHelpId}>
            {compatibleIntervals.length
              ? "Use candles menores para visualizar os sinais, sem recalculá-los."
              : `O intervalo principal de ${actualInterval} não possui uma resolução auxiliar disponível. Escolha um intervalo principal maior para habilitar esta opção.`}
          </p>
          {existingPrimary
            ? savedSources.length > 0 && (
                <div className="acquisition-secondary-options">
                  <h3>Candles secundários cadastrados</h3>
                  {savedSources.map((source) => (
                    <section
                      key={source.id}
                      aria-label={`Secundário cadastrado ${datasetName(source)}`}
                    >
                      <p>
                        <strong>
                          {source.base_asset}/{source.quote_asset} ·{" "}
                          {source.interval}
                        </strong>{" "}
                        · {source.candle_count.toLocaleString("pt-BR")} candles
                      </p>
                      <p>{datasetName(source)}</p>
                      <p className="muted">
                        {utc(source.first_open_time_ms)} —{" "}
                        {utc(source.last_open_time_ms)} (UTC)
                      </p>
                    </section>
                  ))}
                </div>
              )
            : secondary &&
              !!selectedAuxInterval && (
                <div className="acquisition-secondary-options">
                  <label>
                    Intervalo dos candles auxiliares
                    <select
                      value={selectedAuxInterval}
                      required
                      onChange={(e) => {
                        setAuxInterval(e.target.value);
                        markAuxiliaryPending();
                      }}
                    >
                      {!compatibleIntervals.length && (
                        <option value="">Sem intervalo menor compatível</option>
                      )}
                      {compatibleIntervals.map((i) => (
                        <option key={i}>{i}</option>
                      ))}
                    </select>
                  </label>
                  {auxiliaryCount !== undefined && auxiliaryCount > 0 && (
                    <p role="status">
                      {primary ? "Cobertura efetiva" : "Estimativa preliminar"}:{" "}
                      {utc(coverageStart)} — {utc(coverageEnd - 1)} UTC ·{" "}
                      {auxiliaryCount.toLocaleString("pt-BR")} candles
                      auxiliares.
                    </p>
                  )}
                  {auxiliaryCount !== undefined &&
                    acquisitionLimits &&
                    auxiliaryCount > acquisitionLimits.max_candles && (
                      <p role="alert">
                        A cobertura auxiliar excede o limite de{" "}
                        {acquisitionLimits.max_candles.toLocaleString("pt-BR")}{" "}
                        candles por aquisição. Use um intervalo auxiliar maior
                        ou uma fonte existente compatível.
                      </p>
                    )}
                  {mode === "json" && (
                    <label>
                      Arquivo JSON auxiliar *
                      <input
                        type="file"
                        accept=".json,application/json"
                        required
                        onChange={(e) => {
                          setAuxFile(e.target.files?.[0]);
                          markAuxiliaryPending();
                        }}
                      />
                    </label>
                  )}
                  <p className="muted">
                    Ativo compartilhado: {actualSymbol}. O período final será
                    calculado dos candles principais carregados.
                  </p>
                </div>
              )}
        </fieldset>
      )}
      {auxStatus && (
        <p role="status" aria-live="polite">
          {auxStatus}
        </p>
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
                void load(false, reuseCandidate);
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
          existingPrimary ||
          auxDone ||
          (secondary && !selectedAuxInterval) ||
          !!reuseCandidate ||
          !actualSymbol ||
          !actualInterval ||
          (!primary && overLimit && !compatibleSource)
        }
        aria-busy={busy}
      >
        <Icon
          name={busy ? "loading" : mode === "binance" ? "download" : "import"}
          spin={busy}
        />
        {busy
          ? secondary && primary
            ? "Carregando auxiliar…"
            : secondary
              ? "Carregando principal…"
              : "Aguarde…"
          : existingPrimary
            ? "Conjunto já cadastrado"
            : primary && secondary
              ? "Tentar novamente somente o auxiliar"
              : mode === "binance"
                ? "Buscar candles"
                : "Importar candles"}
      </button>
      {primary && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setPrimary(undefined);
            setExistingPrimary(false);
            setSavedSources([]);
            setSecondary(false);
            setAuxDone(false);
            setAuxStatus("");
            setError(undefined);
            onStart?.();
          }}
        >
          Iniciar novo carregamento
        </button>
      )}
    </form>
  );
}
