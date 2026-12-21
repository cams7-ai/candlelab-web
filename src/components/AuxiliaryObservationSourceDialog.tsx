import { useState, type ReactNode } from "react";
import { SourceDialog } from "./SourceDialog";
import type { Dataset } from "../types";

export interface AuxiliaryObservationSourceDialogProps {
  sourceName: string;
  jsonOnly?: boolean;
  dataset?: Dataset;
  referenceControl?: ReactNode;
  observationContext?: Pick<
    Dataset,
    "symbol" | "interval" | "first_open_time_ms" | "last_open_time_ms"
  >;
  marketLabel?: string;
  requiredFields: readonly string[];
  provider: {
    label: string;
    name: string;
    description: string;
    note: string;
    actionLabel: string;
  };
  providerOptions?: readonly { id: string; name: string }[];
  providerValue?: string;
  onProviderChange?: (value: string) => void;
  providerContent?: ReactNode;
  providerDisabled?: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onLoadProvider: () => void;
  onFile: (file: File, origin: string) => void;
}

// The caller owns acquisition, validation and persistence for each observation source.
export function AuxiliaryObservationSourceDialog({
  sourceName,
  jsonOnly = false,
  dataset,
  referenceControl,
  observationContext,
  marketLabel,
  requiredFields,
  provider,
  providerOptions,
  providerValue,
  onProviderChange,
  providerContent,
  providerDisabled,
  busy,
  error,
  onClose,
  onLoadProvider,
  onFile,
}: AuxiliaryObservationSourceDialogProps) {
  const context = dataset ?? observationContext;
  const [file, setFile] = useState<File>();
  const [origin, setOrigin] = useState("Snapshot fornecido pelo usuário");
  const [tab, setTab] = useState<"provider" | "json">(
    jsonOnly ? "json" : "provider",
  );
  return (
    <SourceDialog
      title={<>Carregar {sourceName}</>}
      description={
        jsonOnly
          ? "Envie um JSON e declare sua origem. A fonte fica salva na biblioteca para reutilização, sem iniciar o processamento."
          : "Consulte o provedor ou envie um JSON e declare sua origem. O carregamento seleciona a fonte sem iniciar o processamento."
      }
      busy={busy}
      onClose={onClose}
      tabs={[
        ...(!jsonOnly ? [{ id: "provider", label: provider.label }] : []),
        { id: "json", label: "Enviar JSON" },
      ]}
      activeTab={tab}
      onTabChange={(value) => setTab(value as "provider" | "json")}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              busy ||
              !dataset ||
              (tab === "provider" && providerDisabled) ||
              (tab === "json" && (!file || !origin.trim()))
            }
            onClick={() => {
              if (tab === "provider") onLoadProvider();
              else if (file && origin.trim()) onFile(file, origin.trim());
            }}
          >
            {tab === "json" ? "Selecionar fonte" : provider.actionLabel}
          </button>
        </>
      }
    >
      {tab === "provider" ? (
        <fieldset className="panel form" disabled={busy}>
          <p>{provider.description}</p>
          <label>
            Fonte da consulta
            <select
              aria-label={`Fonte da consulta de ${sourceName}`}
              value={providerValue ?? "provider"}
              onChange={(event) => onProviderChange?.(event.target.value)}
              disabled={!providerOptions || busy}
            >
              {providerOptions ? (
                providerOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))
              ) : (
                <option value="provider">{provider.name}</option>
              )}
            </select>
          </label>
          {referenceControl}
          <label>
            Símbolo
            <select
              aria-label={`Símbolo de ${sourceName}`}
              value={context?.symbol ?? ""}
              disabled
            >
              <option value={context?.symbol ?? ""}>
                {context?.symbol ?? "Selecione os candles de referência"}
                {context && marketLabel ? ` · ${marketLabel}` : ""}
              </option>
            </select>
          </label>
          <small className="muted">
            A fonte deve corresponder ao ativo da sessão.
          </small>
          <label>
            Intervalo das observações
            <select
              aria-label="Período das observações"
              value={context?.interval ?? ""}
              disabled
            >
              <option value={context?.interval ?? ""}>
                {context?.interval ?? "Selecione a referência"}
              </option>
            </select>
          </label>
          <div className="field-grid">
            <label>
              Início (UTC)
              <input
                type="datetime-local"
                step="0.001"
                aria-label="Início das observações (UTC)"
                value={
                  context
                    ? new Date(context.first_open_time_ms)
                        .toISOString()
                        .slice(0, 23)
                    : ""
                }
                readOnly
              />
            </label>
            <label>
              Fim (UTC)
              <input
                type="datetime-local"
                step="0.001"
                aria-label="Fim das observações (UTC)"
                value={
                  context
                    ? new Date(context.last_open_time_ms)
                        .toISOString()
                        .slice(0, 23)
                    : ""
                }
                readOnly
              />
            </label>
          </div>
          <p className="muted">{provider.note}</p>
          {providerContent}
        </fieldset>
      ) : (
        <fieldset className="panel form" disabled={busy}>
          {referenceControl}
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
            Arquivo de observações JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                e.target.value = "";
                if (selected) setFile(selected);
              }}
            />
          </label>
          <p className="muted">
            Uma observação por abertura da sessão, com{" "}
            {requiredFields.join(", ")}. Até 8 MiB e 100000 observações.
          </p>
          {file && <p role="status">Arquivo selecionado: {file.name}</p>}
        </fieldset>
      )}
      {busy && <p role="status">Carregando fonte…</p>}
      {error && <p role="alert">{error}</p>}
    </SourceDialog>
  );
}
