import { SpotCollectionControls } from "./SpotCollectionControls";
import { validateScalpingCoverage } from "../scalpingSource";
import { useEffect, useRef, useState } from "react";
import { AuxiliaryObservationSourceDialog } from "./AuxiliaryObservationSourceDialog";
import type { Dataset } from "../types";
import type { ExternalObservationSource } from "../externalObservationSources";
import {
  acquireExternalSource,
  listExternalSources,
  loadExternalSource,
  saveExternalSource,
} from "../externalSourceApi";
import { Icon } from "./Icon";

export function ScalpingSources({
  dataset,
  value,
  filename,
  onChange,
  onBusyChange,
}: {
  dataset: Dataset;
  value: string;
  filename?: string;
  onChange: (raw: string, name: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [providerMode, setProviderMode] = useState<
    "official" | "mock" | "tutorial"
  >("official");
  const [hasCoverage, setHasCoverage] = useState(false);
  const [sources, setSources] = useState<ExternalObservationSource[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController>();
  const revision = useRef(0);
  const busyCallback = useRef(onBusyChange);
  busyCallback.current = onBusyChange;
  useEffect(
    () => () => {
      revision.current++;
      controller.current?.abort();
      busyCallback.current(false);
    },
    [],
  );
  async function perform(
    work: (signal: AbortSignal, current: () => boolean) => Promise<void>,
  ) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const version = ++revision.current;
    const current = () =>
      version === revision.current && !request.signal.aborted;
    setBusy(true);
    busyCallback.current(true);
    setError("");
    try {
      await work(request.signal, current);
    } catch (e) {
      if (current())
        setError(e instanceof Error ? e.message : "Falha ao carregar a fonte.");
    } finally {
      if (current()) {
        setBusy(false);
        busyCallback.current(false);
      }
    }
  }
  function refresh() {
    void perform(async (signal, current) => {
      const items = await listExternalSources(signal);
      if (current()) setSources(items);
    });
  }
  useEffect(refresh, [dataset.id]);
  function useSource(source: ExternalObservationSource) {
    if (
      source.indicatorId !== "SCALPING@1" ||
      source.symbol !== dataset.symbol ||
      source.currency !== dataset.quote_asset
    )
      throw new Error("Fonte incompatível com o ativo da sessão.");
    validateScalpingCoverage(source.snapshot ?? "[]", dataset);
    setSources((items) => [
      ...items.filter((item) => item.id !== source.id),
      source,
    ]);
    onChange(source.snapshot!, source.name);
    setOpen(false);
  }
  const selected = sources.find((s) => s.snapshot === value);
  let count = 0;
  try {
    count = validateScalpingCoverage(value, dataset);
  } catch {
    /* An empty/default snapshot is pending. */
  }
  return (
    <section className="breadth-sources">
      <h3>Fonte de Scalping</h3>
      <p>
        Carregue bid, ask, fluxo e capacidade executável para cada abertura do
        dataset. As fontes são salvas na biblioteca e o snapshot selecionado
        acompanha o processamento.
      </p>
      <button type="button" disabled={busy} onClick={refresh}>
        Atualizar fontes
      </button>
      <div className="breadth-source-card">
        <label>
          Fonte de {dataset.symbol}
          <select
            aria-label="Fonte de Scalping"
            disabled={busy}
            value={selected?.id ?? ""}
            onChange={(e) => {
              const source = sources.find((s) => s.id === e.target.value);
              if (source)
                void perform(async (signal, current) => {
                  const full =
                    source.snapshot === undefined
                      ? await loadExternalSource(source.id, signal)
                      : source;
                  if (current()) useSource(full);
                });
            }}
          >
            <option value="">
              {count
                ? (filename ?? "Observações fornecidas")
                : "Selecione uma fonte de observações"}
            </option>
            {sources
              .filter(
                (s) =>
                  s.indicatorId === "SCALPING@1" &&
                  s.symbol === dataset.symbol &&
                  s.currency === dataset.quote_asset,
              )
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.count} observações
                </option>
              ))}
          </select>
        </label>
        <small className="muted">
          {count
            ? `${count} observações selecionadas · ${filename ?? "snapshot"}`
            : "Fonte pendente"}
        </small>
        {filename?.includes("Demonstração") && (
          <p role="status">Demonstração ativa — dados sintéticos.</p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setOpen(true);
          }}
        >
          <Icon name="upload" /> Carregar fonte
        </button>
      </div>
      {error && !open && <p role="alert">{error}</p>}
      {open && (
        <AuxiliaryObservationSourceDialog
          sourceName="Scalping"
          marketLabel="Spot"
          requiredFields={[
            "open_time_ms",
            "bid",
            "ask",
            "flow",
            "capacity_base",
          ]}
          providerOptions={[
            { id: "official", name: "Binance oficial · Spot" },
            { id: "mock", name: "Demonstração — APIs Binance Spot" },
            { id: "tutorial", name: "Demonstração — Scalping 07" },
          ]}
          providerValue={providerMode}
          onProviderChange={(value) => {
            if (value === providerMode) return;
            setHasCoverage(false);
            setError("");
            setProviderMode(value as "official" | "mock" | "tutorial");
          }}
          providerDisabled={providerMode !== "tutorial" && !hasCoverage}
          providerContent={
            providerMode !== "tutorial" ? (
              <SpotCollectionControls
                key={providerMode}
                dataset={dataset}
                mode={providerMode}
                onCoverageChange={setHasCoverage}
              />
            ) : undefined
          }
          provider={
            providerMode === "tutorial"
              ? {
                  label: "Consultar fonte",
                  name: "Demonstração — Scalping 07",
                  description:
                    "Exemplo 07 — Scalping: 66 observações sintéticas para os candles BTCUSDT/1h do tutorial. A fonte preserva os timestamps originais e exige o dataset correspondente.",
                  note: "Período da sessão em UTC. A demonstração contém bid, ask, flow e capacity_base sintéticos; datasets incompatíveis são rejeitados.",
                  actionLabel: "Carregar dados de demonstração",
                }
              : {
                  label: "Consultar fonte",
                  name:
                    providerMode === "official"
                      ? "Binance oficial · Spot"
                      : "Demonstração — APIs Binance Spot",
                  description:
                    providerMode === "official"
                      ? "Colete dados públicos do livro e dos negócios da Binance Spot ou carregue observações oficiais já coletadas."
                      : "Colete dados sintéticos das APIs REST e WebSocket do mesmo ambiente Mockoon.",
                  note: "O carregamento exige cobertura de todas as aberturas do dataset. Períodos históricos sem coleta permanecem indisponíveis.",
                  actionLabel: "Carregar observações coletadas",
                }
          }
          dataset={dataset}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onLoadProvider={() =>
            void perform(async (signal, current) => {
              const source = await acquireExternalSource(
                providerMode === "tutorial" ? "scalping-mock" : "scalping/spot",
                {
                  dataset_id: dataset.id,
                  ...(providerMode === "tutorial"
                    ? {}
                    : { mode: providerMode }),
                },
                signal,
              );
              if (current()) useSource(source);
            })
          }
          onFile={(file, origin) =>
            void perform(async (signal, current) => {
              if (file.size > 8 * 1024 * 1024)
                throw new Error("Arquivo auxiliar excede 8 MiB.");
              const raw = await file.text();
              if (!current()) return;
              const count = validateScalpingCoverage(raw, dataset);
              const source = await saveExternalSource(
                {
                  id: "",
                  indicatorId: "SCALPING@1",
                  symbol: dataset.symbol,
                  currency: dataset.quote_asset,
                  name: file.name.slice(0, 200),
                  source: origin,
                  snapshot: raw,
                  count,
                },
                signal,
              );
              if (current()) useSource(source);
            })
          }
        />
      )}
    </section>
  );
}
