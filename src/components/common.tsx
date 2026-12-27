import { DatasetMetadata } from "./DatasetMetadata";
import { Icon } from "./Icon";
import { useId, useState, type ReactNode, type Ref } from "react";
import { ApiError } from "../api";
import type { Dataset } from "../types";
import { datasetName } from "../utils";
export function ErrorNotice({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error">
      <strong>
        <Icon name="warning" />
        {error instanceof Error ? error.message : "Ocorreu uma falha."}
      </strong>
      {error instanceof ApiError && error.body.error.details != null && (
        <pre>{JSON.stringify(error.body.error.details, null, 2)}</pre>
      )}
      {retry && (
        <button onClick={retry}>
          <Icon name="refresh" />
          Tentar novamente
        </button>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <p role="status" className="muted loading">
      <Icon name="loading" spin />
      Carregando…
    </p>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function DatasetCard({
  dataset,
  secondaryDataset,
  secondaryDatasets,
  children,
  elementRef,
}: {
  dataset?: Dataset;
  secondaryDataset?: Dataset;
  secondaryDatasets?: Dataset[];
  children?: ReactNode;
  elementRef?: Ref<HTMLElement>;
}) {
  const sources =
    secondaryDatasets ?? (secondaryDataset ? [secondaryDataset] : []);
  return (
    <aside ref={elementRef} className="panel dataset-card">
      <h2>
        <Icon name="database" />
        Conjunto selecionado
      </h2>
      {dataset ? (
        <>
          {sources.length ? (
            <>
              <section aria-label="Candles principais">
                <h3>Candles principais</h3>
                <DatasetSummary dataset={dataset} />
              </section>
              <section
                className="dataset-card-secondary"
                aria-label="Candles secundários"
              >
                <h3>Candles secundários</h3>
                <SecondaryDatasetTabs key={dataset.id} sources={sources} />
              </section>
            </>
          ) : (
            <DatasetSummary dataset={dataset} />
          )}
          {children}
        </>
      ) : (
        <Empty>
          Escolha um conjunto existente ou adicione candles para continuar.
        </Empty>
      )}
    </aside>
  );
}

export function SecondaryDatasetTabs({
  sources,
  renderSource = (source) => (
    <section aria-label={datasetName(source)}>
      <DatasetSummary dataset={source} />
    </section>
  ),
}: {
  sources: Dataset[];
  renderSource?: (source: Dataset) => ReactNode;
}) {
  const prefix = useId();
  const [selectedId, setSelectedId] = useState<string>();
  const selected =
    sources.find((source) => source.id === selectedId) ?? sources[0];
  if (!selected) return null;
  if (sources.length === 1) return <>{renderSource(selected)}</>;
  return (
    <>
      <div
        className="tabs secondary-dataset-tabs"
        role="tablist"
        aria-label="Candles secundários"
      >
        {sources.map((source, index) => (
          <button
            key={source.id}
            type="button"
            role="tab"
            id={`${prefix}-tab-${index}`}
            aria-controls={`${prefix}-panel-${index}`}
            aria-selected={source.id === selected.id}
            tabIndex={source.id === selected.id ? 0 : -1}
            title={datasetName(source)}
            onClick={() => setSelectedId(source.id)}
            onKeyDown={(event) => {
              let next: number;
              if (event.key === "ArrowRight")
                next = (index + 1) % sources.length;
              else if (event.key === "ArrowLeft")
                next = (index + sources.length - 1) % sources.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = sources.length - 1;
              else return;
              event.preventDefault();
              setSelectedId(sources[next].id);
              document.getElementById(`${prefix}-tab-${next}`)?.focus();
            }}
          >
            {source.interval}
            {sources.filter((item) => item.interval === source.interval)
              .length > 1
              ? ` · ${index + 1}`
              : ""}
          </button>
        ))}
      </div>
      {sources.map((source, index) => (
        <div
          key={source.id}
          role="tabpanel"
          id={`${prefix}-panel-${index}`}
          aria-labelledby={`${prefix}-tab-${index}`}
          hidden={source.id !== selected.id}
          tabIndex={0}
        >
          {source.id === selected.id ? renderSource(source) : null}
        </div>
      ))}
    </>
  );
}

function DatasetSummary({ dataset }: { dataset: Dataset }) {
  return (
    <>
      <p className="dataset-card-instrument">
        {dataset.base_asset}/{dataset.quote_asset} · {dataset.interval}
      </p>
      <p className="big accent">
        {dataset.candle_count.toLocaleString("pt-BR")} candles
      </p>
      <DatasetMetadata dataset={dataset} />
    </>
  );
}
