import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Dataset, ParameterSchema } from "../types";
import {
  externalObservationIssue,
  validateExternalObservations,
  type ExternalObservationSource,
} from "../externalObservationSources";
import {
  loadExternalSource,
  saveExternalSource,
  acquireExternalSource,
} from "../externalSourceApi";
import { parameterValue } from "../utils";
import { Icon } from "./Icon";

export function ExternalObservationSources({
  study,
  indicatorId,
  parameters,
  dataset,
  schema,
  sources,
  onImport,
  onChange,
  onBusyChange,
  libraryError,
  libraryLoading,
  onRefresh,
}: {
  study: string;
  indicatorId: string;
  parameters: Record<string, string | number>;
  dataset?: Dataset;
  schema: ParameterSchema;
  sources: ExternalObservationSource[];
  onImport: (source: ExternalObservationSource) => void;
  onChange: (parameters: Record<string, string | number>) => void;
  onBusyChange: (busy: boolean) => void;
  libraryError?: Error;
  libraryLoading: boolean;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectionError, setSelectionError] = useState("");
  const selectionRequest = useRef<AbortController>();
  useEffect(() => () => selectionRequest.current?.abort(), []);
  const oi = indicatorId === "OPEN_INTEREST@1";
  const symbol = oi
    ? String(parameters.contract_symbol ?? "")
    : (dataset?.symbol ?? "");
  const currency = oi ? undefined : String(parameters.quote_currency ?? "USDT");
  const compatible = sources.filter(
    (s) =>
      s.indicatorId === indicatorId &&
      s.symbol === symbol &&
      s.currency === currency,
  );
  const selected = compatible.find(
    (s) =>
      s.snapshot === parameters.snapshot_json && s.source === parameters.source,
  );
  const issue = externalObservationIssue(indicatorId, parameters, dataset);
  const hasRows =
    !issue &&
    String(parameters.snapshot_json ?? "[]").replace(/\s/g, "") !== "[]";
  const select = (source?: ExternalObservationSource) =>
    onChange({
      ...parameters,
      snapshot_json: source?.snapshot ?? "[]",
      source: source?.source ?? "Snapshot fornecido pelo usuário",
    });
  return (
    <details open className="breadth-sources">
      <summary>
        {oi ? "Fonte de Open Interest" : "Fonte de consenso de analistas"}
      </summary>
      <div className="breadth-source-description">
        <p>
          {oi
            ? "Importe observações reais de Open Interest de contratos perpétuos USD-M. Cada observação deve informar observed_at_ms, quantity e value_usdt."
            : "Importe um consenso de analistas com símbolo, moeda, preços, fornecedor, URL da fonte, data de publicação e horizonte."}
        </p>
        <p className="muted">
          As fontes são cadastradas na biblioteca e podem ser reutilizadas em
          outras sessões. Os dados selecionados são salvos junto ao
          processamento.
        </p>
        {!oi && (
          <p className="muted">
            Sem consenso, o processamento registra indisponibilidade. As
            projeções só são usadas após sua publicação e dentro do horizonte
            informado.
          </p>
        )}
      </div>
      <div className="actions profile-source-actions">
        <button type="button" disabled={libraryLoading} onClick={onRefresh}>
          Atualizar fontes
        </button>
      </div>
      {libraryError && (
        <p role="alert">
          Não foi possível carregar a biblioteca de fontes externas. Verifique
          se a API está atualizada e tente novamente.
        </p>
      )}
      {selectionError && <p role="alert">{selectionError}</p>}
      <div className="breadth-source-grid">
        <div className="breadth-source-card">
          <label>
            Fonte de {symbol}
            {currency ? ` · ${currency}` : " · USD-M Futures"}
            <select
              aria-label={`Fonte externa ${study}`}
              value={selected?.id ?? ""}
              onChange={async (e) => {
                const chosen = compatible.find((s) => s.id === e.target.value);
                setSelectionError("");
                if (!chosen) {
                  select();
                  return;
                }
                if (chosen.snapshot !== undefined) {
                  select(chosen);
                  return;
                }
                const controller = new AbortController();
                selectionRequest.current?.abort();
                selectionRequest.current = controller;
                onBusyChange(true);
                try {
                  const loaded = await loadExternalSource(
                    chosen.id,
                    controller.signal,
                  );
                  if (controller.signal.aborted) return;
                  onImport(loaded);
                  select(loaded);
                } catch (error) {
                  if (!controller.signal.aborted)
                    setSelectionError(
                      error instanceof Error
                        ? error.message
                        : "Falha ao selecionar fonte.",
                    );
                } finally {
                  if (!controller.signal.aborted) onBusyChange(false);
                }
              }}
            >
              <option value="">
                {hasRows
                  ? "Observações manuais / exemplo"
                  : "Selecione uma fonte de observações"}
              </option>
              {compatible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.count} observações
                </option>
              ))}
            </select>
          </label>
          <small className={hasRows ? "accent" : "muted"}>
            {selected
              ? "Fonte selecionada"
              : hasRows
                ? "Observações fornecidas"
                : oi
                  ? "Fonte pendente"
                  : "Sem consenso informado"}
          </small>
          <button
            type="button"
            disabled={!dataset}
            aria-label={`Carregar observações de ${study}`}
            onClick={() => setOpen(true)}
          >
            <Icon name="upload" />
            Carregar fonte
          </button>
        </div>
      </div>
      {oi &&
        String(parameters.source ?? "").startsWith("MOCK_OPEN_INTEREST@1") && (
          <p role="status">
            MOCK de Open Interest ativo: observações fictícias para teste, sem
            dados reais de mercado.
          </p>
        )}
      {issue && <p className="muted">{issue}</p>}
      {open && (
        <ObservationImportDialog
          indicatorId={indicatorId}
          parameters={parameters}
          dataset={dataset}
          schema={schema}
          onBusyChange={onBusyChange}
          onClose={() => setOpen(false)}
          onComplete={(source) => {
            onImport(source);
            select(source);
            setOpen(false);
          }}
        />
      )}
    </details>
  );
}

function ObservationImportDialog({
  indicatorId,
  parameters,
  dataset,
  schema,
  onClose,
  onComplete,
  onBusyChange,
}: {
  indicatorId: string;
  parameters: Record<string, string | number>;
  dataset?: Dataset;
  schema: ParameterSchema;
  onClose: () => void;
  onComplete: (source: ExternalObservationSource) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const title = useId();
  const description = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const revision = useRef(0);
  const busyCallback = useRef(onBusyChange);
  busyCallback.current = onBusyChange;
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  const [pending, setPending] = useState<{
    name: string;
    raw: string;
    count: number;
  }>();
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"json" | "provider" | "mock">("json");
  const [period, setPeriod] = useState("5m");
  const controller = useRef<AbortController>();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const app = document.querySelector<HTMLElement>(".app");
    const inert = app?.inert ?? false;
    if (app) app.inert = true;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      revision.current++;
      controller.current?.abort();
      busyCallback.current(false);
      if (app) app.inert = inert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        className="binance-source-dialog external-observation-dialog"
        aria-modal="true"
        aria-labelledby={title}
        aria-describedby={description}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            e.preventDefault();
            if (!busy) onClose();
          }
          if (e.key !== "Tab") return;
          const fields = dialog.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
          );
          if (!fields?.length) {
            e.preventDefault();
            dialog.current?.focus();
            return;
          }
          const first = fields[0],
            last = fields[fields.length - 1];
          if (
            e.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === dialog.current)
          ) {
            e.preventDefault();
            last.focus();
          } else if (
            !e.shiftKey &&
            (document.activeElement === last ||
              document.activeElement === dialog.current)
          ) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="binance-source-heading">
          <div>
            <h2 id={title}>
              Carregar{" "}
              {indicatorId === "OPEN_INTEREST@1"
                ? "Open Interest"
                : "consenso de analistas"}
            </h2>
            <p id={description}>
              Consulte o provedor de observações ou envie um JSON e declare sua
              origem. O carregamento seleciona a fonte sem iniciar o
              processamento.
            </p>
          </div>
          <button
            ref={close}
            type="button"
            className="icon-button"
            aria-label="Fechar carregamento de observações"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="cancel" standalone />
          </button>
        </header>
        <div className="tabs" role="group" aria-label="Método de carregamento">
          <button
            type="button"
            disabled={busy}
            aria-pressed={mode === "json"}
            onClick={() => {
              setMode("json");
              setError("");
            }}
          >
            Enviar JSON
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={mode === "provider"}
            onClick={() => {
              setMode("provider");
              setError("");
            }}
          >
            {indicatorId === "OPEN_INTEREST@1"
              ? "Buscar na Binance Futures"
              : "Buscar no Mockoon"}
          </button>
          {indicatorId === "OPEN_INTEREST@1" && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={mode === "mock"}
              onClick={() => {
                setMode("mock");
                setError("");
              }}
            >
              Buscar no Mockoon
            </button>
          )}
        </div>
        {(mode === "provider" || mode === "mock") && (
          <div className="panel">
            <p>
              {indicatorId === "OPEN_INTEREST@1" && mode === "mock"
                ? "API de exemplo Mockoon: gera observações fictícias de Open Interest para o período da sessão, inclusive períodos históricos. Não representa dados reais da Binance."
                : indicatorId === "OPEN_INTEREST@1"
                  ? "Busca observações USD-M para o período da sessão. A Binance disponibiliza somente os últimos 30 dias. Para períodos anteriores, envie um JSON histórico."
                  : "API de exemplo Mockoon: os preços e analistas são fictícios e não representam consenso real."}
            </p>
            {indicatorId === "OPEN_INTEREST@1" && mode === "provider" && (
              <label>
                Período das observações
                <select
                  aria-label="Período das observações"
                  disabled={busy}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                >
                  {[
                    "5m",
                    "15m",
                    "30m",
                    "1h",
                    "2h",
                    "4h",
                    "6h",
                    "12h",
                    "1d",
                  ].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {mode === "json" && (
          <fieldset className="panel" disabled={busy}>
            <label>
              Origem das observações
              <input
                aria-label="Origem das observações"
                value={origin}
                maxLength={200}
                onChange={(e) => setOrigin(e.target.value)}
              />
            </label>
            <label>
              Arquivo de observações (JSON)
              <input
                type="file"
                accept=".json,application/json"
                aria-label="Arquivo de observações (JSON)"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const current = ++revision.current;
                  setBusy(true);
                  busyCallback.current(true);
                  setError("");
                  setPending(undefined);
                  dialog.current?.focus();
                  try {
                    if (file.size > 8 * 1024 * 1024)
                      throw new Error("Arquivo de observações excede 8 MiB.");
                    const raw = await file.text();
                    if (current !== revision.current) return;
                    parameterValue(raw, schema);
                    const count = validateExternalObservations(
                      indicatorId,
                      raw,
                      parameters,
                      dataset,
                    );
                    setPending({ name: file.name, raw, count });
                  } catch (error) {
                    if (current === revision.current)
                      setError(
                        error instanceof Error
                          ? error.message
                          : "Falha ao importar observações.",
                      );
                  } finally {
                    if (current === revision.current) {
                      setBusy(false);
                      busyCallback.current(false);
                      close.current?.focus();
                    }
                  }
                }}
              />
            </label>
          </fieldset>
        )}
        {busy && <p role="status">Carregando fonte…</p>}
        {pending && mode === "json" && (
          <p role="status">{pending.count} observações prontas para seleção.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <footer className="binance-source-footer">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              busy ||
              (mode === "json" && (!pending || !origin.trim())) ||
              !dataset
            }
            onClick={async () => {
              if (!dataset || (mode === "json" && (!pending || !origin.trim())))
                return;
              const current = ++revision.current;
              controller.current = new AbortController();
              setBusy(true);
              busyCallback.current(true);
              setError("");
              try {
                const source =
                  mode === "json" && pending
                    ? await saveExternalSource(
                        {
                          id: "",
                          indicatorId,
                          symbol:
                            indicatorId === "OPEN_INTEREST@1"
                              ? String(parameters.contract_symbol)
                              : dataset.symbol,
                          currency:
                            indicatorId === "OPEN_INTEREST@1"
                              ? undefined
                              : String(parameters.quote_currency ?? "USDT"),
                          name: pending.name.slice(0, 200),
                          source: origin.trim(),
                          snapshot: pending.raw,
                          count: pending.count,
                        },
                        controller.current.signal,
                      )
                    : mode === "mock"
                      ? await acquireExternalSource(
                          "open-interest/mockoon",
                          { dataset_id: dataset.id },
                          controller.current.signal,
                        )
                      : indicatorId === "OPEN_INTEREST@1"
                        ? await acquireExternalSource(
                            "open-interest/binance",
                            {
                              symbol: String(parameters.contract_symbol),
                              period,
                              start_time_ms: dataset.first_open_time_ms,
                              end_time_ms: dataset.last_open_time_ms,
                            },
                            controller.current.signal,
                          )
                        : await acquireExternalSource(
                            "analyst-mock",
                            {
                              dataset_id: dataset.id,
                              currency: String(
                                parameters.quote_currency ?? "USDT",
                              ),
                            },
                            controller.current.signal,
                          );
                if (current !== revision.current) return;
                validateExternalObservations(
                  indicatorId,
                  source.snapshot ?? "[]",
                  parameters,
                  dataset,
                );
                onComplete(source);
              } catch (error) {
                if (current === revision.current)
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Falha ao carregar fonte.",
                  );
              } finally {
                if (current === revision.current) {
                  setBusy(false);
                  busyCallback.current(false);
                }
              }
            }}
          >
            {mode === "json"
              ? "Selecionar fonte"
              : mode === "mock"
                ? "Buscar Open Interest fictício"
                : indicatorId === "OPEN_INTEREST@1"
                  ? "Buscar observações"
                  : "Buscar consenso fictício"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
