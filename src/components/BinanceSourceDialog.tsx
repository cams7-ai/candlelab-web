import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Dataset } from "../types";
import { coversSource, type SourceRequirement } from "../indicatorSources";
import { CandleAcquisitionForm } from "./CandleAcquisitionForm";
import { Icon } from "./Icon";
import { utc } from "../utils";

export function BinanceSourceDialog({
  requirement,
  onComplete,
  onClose,
  existingDatasets,
}: {
  requirement: SourceRequirement;
  onComplete: (source: Dataset, reused?: boolean) => void;
  existingDatasets?: Dataset[];
  onClose: () => void;
}) {
  const title = useId();
  const description = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"binance" | "json">("binance");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelId = useId();
  const range = requirement;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const app = document.querySelector<HTMLElement>(".app");
    const inert = app?.inert ?? false;
    if (app) app.inert = true;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      if (app) app.inert = inert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    if (busy) dialog.current?.focus();
  }, [busy]);
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialog}
        className="binance-source-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        aria-describedby={description}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) onClose();
          }
          if (event.key !== "Tab") return;
          const fields = dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]',
          );
          if (!fields?.length) {
            event.preventDefault();
            dialog.current?.focus();
            return;
          }
          const first = fields[0],
            last = fields[fields.length - 1];
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === dialog.current)
          ) {
            event.preventDefault();
            last.focus();
          } else if (
            !event.shiftKey &&
            (document.activeElement === last ||
              document.activeElement === dialog.current)
          ) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="binance-source-heading">
          <div>
            <h2 id={title}>
              <Icon name="download" />
              Carregar fonte de {requirement.interval}
            </h2>
            <p id={description}>
              Fonte auxiliar de {requirement.interval} de {requirement.symbol}.{" "}
              {requirement.description} Após carregar, os dados serão vinculados
              a este indicador.
            </p>
          </div>
          <button
            ref={close}
            type="button"
            className="icon-button"
            aria-label="Fechar carregamento de fonte"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="cancel" standalone />
          </button>
        </header>
        <div
          className="tabs"
          role="tablist"
          aria-label="Origem da fonte auxiliar"
        >
          {(["binance", "json"] as const).map((value, index) => (
            <button
              key={value}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              id={`${panelId}-${value}`}
              type="button"
              role="tab"
              aria-selected={mode === value}
              aria-controls={panelId}
              tabIndex={mode === value ? 0 : -1}
              disabled={busy}
              onClick={() => setMode(value)}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? 1
                      : 1 - index;
                setMode(next === 0 ? "binance" : "json");
                tabs.current[next]?.focus();
              }}
            >
              <Icon name={value === "binance" ? "download" : "upload"} />
              {value === "binance" ? "Buscar na Binance" : "Enviar JSON"}
            </button>
          ))}
        </div>
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-${mode}`}
        >
          {mode === "json" && (
            <p className="binance-source-coverage muted">
              Envie candles reais de {requirement.interval} de{" "}
              {requirement.symbol}, cobrindo de {utc(range.start)} até{" "}
              {utc(range.end)} (abertura do último candle, UTC), sem lacunas.
            </p>
          )}
          <CandleAcquisitionForm
            mode={mode}
            existingDatasets={existingDatasets}
            preset={{
              symbol: requirement.symbol,
              interval: requirement.interval,
              start: new Date(range.start).toISOString().slice(0, 19),
              end: new Date(range.end).toISOString().slice(0, 19),
            }}
            onBusyChange={setBusy}
            onComplete={(source, reused) => {
              if (!coversSource(source, requirement))
                throw new Error(
                  mode === "json"
                    ? "Os dados importados não cobrem o ativo, intervalo e período necessários. Envie um arquivo com a cobertura completa; a fonte ainda não foi vinculada."
                    : "Os dados retornados não cobrem o ativo, intervalo e período necessários. Amplie o período ou tente novamente; a fonte ainda não foi vinculada.",
                );
              onComplete(source, reused);
            }}
          />
        </div>
        <footer className="binance-source-footer">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
