import { ListDetails } from "./ListDetails";
import { DatasetMetadata } from "./DatasetMetadata";
import { useVisualSources, loadDatasetCatalog } from "../datasetSources";
import { IconButton } from "./IconButton";
import { Icon } from "./Icon";
import { RowDragHandle, SortableHeader, useTableSort } from "./SortableHeader";
import { Pagination, PaginationSummary, usePagination } from "./Pagination";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { api } from "../api";
import { useQuery } from "../hooks";
import type { Dataset, Session } from "../types";
import { datasetName, utc } from "../utils";
import {
  DatasetCard,
  Empty,
  ErrorNotice,
  Loading,
  SecondaryDatasetTabs,
} from "./common";
import { DeleteConfirmationDialog } from "./DeleteConfirmationDialog";
import { CandleAcquisitionForm } from "./CandleAcquisitionForm";

function LinkedSecondaryCandles({ datasetId }: { datasetId: string }) {
  const sources = useVisualSources(datasetId);
  if (sources.loading) return <Loading />;
  if (sources.error)
    return <ErrorNotice error={sources.error} retry={sources.retry} />;
  return sources.data?.length ? (
    <SecondaryCandlesDetails sources={sources.data} tabbed />
  ) : (
    <p className="muted">Nenhum conjunto secundário vinculado.</p>
  );
}

function SecondaryCandlesDetails({
  sources,
  tabbed = false,
}: {
  sources: Dataset[];
  tabbed?: boolean;
}) {
  const renderSource = (source: Dataset) => (
    <section key={source.id} aria-label={datasetName(source)}>
      <p className="dataset-card-instrument">
        {source.base_asset}/{source.quote_asset} · {source.interval}
      </p>
      <p className="accent">
        {source.candle_count.toLocaleString("pt-BR")} candles
      </p>
      <DatasetMetadata dataset={source} utcLabels grouped />
    </section>
  );
  return (
    <section
      className="dataset-card-secondary"
      aria-label="Candles secundários vinculados"
    >
      <h3>Candles secundários</h3>
      {tabbed ? (
        <SecondaryDatasetTabs sources={sources} renderSource={renderSource} />
      ) : (
        sources.map(renderSource)
      )}
    </section>
  );
}

function LoadedDatasets({
  selectedId,
  onSelect,
  onDelete,
  onEdit,
}: {
  selectedId?: string;
  onSelect: (dataset: Dataset) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  const detailsPrefix = useId();
  const [expanded, setExpanded] = useState<string>();
  const [deleteTarget, setDeleteTarget] = useState<Dataset>();
  const [deleting, setDeleting] = useState(false);
  const [checkingBeforeDelete, setCheckingBeforeDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>();
  const [validation, setValidation] = useState<{
    id: string;
    sessions?: Session[];
    error?: unknown;
  }>();
  const [revision, setRevision] = useState(0);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [interval, setInterval] = useState("");
  const activeDelete = useRef<AbortController>();
  useEffect(() => () => activeDelete.current?.abort(), []);
  const query = useQuery(loadDatasetCatalog, []);
  useEffect(() => {
    if (!deleteTarget) return;
    const controller = new AbortController();
    setValidation(undefined);
    api.datasetSessions(deleteTarget.id, controller.signal).then(
      (sessions) => {
        if (!controller.signal.aborted)
          setValidation({ id: deleteTarget.id, sessions });
      },
      (error) => {
        if (!controller.signal.aborted)
          setValidation({ id: deleteTarget.id, error });
      },
    );
    return () => controller.abort();
  }, [deleteTarget?.id, revision]);
  const linkedSessions =
    validation?.id === deleteTarget?.id ? validation?.sessions : undefined;
  const blocked = !linkedSessions || linkedSessions.length > 0;
  const retryValidation = () => {
    setDeleteError(undefined);
    setValidation(undefined);
    setRevision((value) => value + 1);
  };
  const available = query.data?.filter((d) => !deletedIds.includes(d.id)) ?? [];
  const linkedSecondaryIds = new Set(
    available.flatMap((d) => d.secondary_source_ids ?? []),
  );
  const datasets = available.filter((d) => !linkedSecondaryIds.has(d.id));
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
  const term = normalize(search);
  const filtered = datasets.filter(
    (dataset) =>
      (!interval || dataset.interval === interval) &&
      normalize(datasetName(dataset)).includes(term),
  );
  const sorting = useTableSort(
    filtered,
    {
      name: (d) => datasetName(d),
      pair: (d) => `${d.base_asset}/${d.quote_asset} ${d.interval}`,
      period: (d) => d.first_open_time_ms,
    },
    { column: "period", descending: true },
    undefined,
    { storageKey: "datasets", getId: (d) => d.id },
  );
  const pagination = usePagination(
    sorting.items,
    JSON.stringify([search, interval, sorting.resetKey]),
  );
  useEffect(() => {
    setExpanded(undefined);
  }, [
    search,
    interval,
    sorting.resetKey,
    pagination.page,
    pagination.pageSize,
  ]);
  async function deleteDataset() {
    if (!deleteTarget || deleting || blocked) return;
    const controller = new AbortController();
    activeDelete.current = controller;
    setDeleting(true);
    setCheckingBeforeDelete(true);
    setDeleteError(undefined);
    let checking = true;
    try {
      const sessions = await api.datasetSessions(
        deleteTarget.id,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setValidation({ id: deleteTarget.id, sessions });
      if (sessions.length) return;
      checking = false;
      setCheckingBeforeDelete(false);
      await api.deleteDataset(deleteTarget.id, controller.signal);
      if (controller.signal.aborted) return;
      setDeletedIds((previous) => [...previous, deleteTarget.id]);
      onDelete(deleteTarget.id);
      setDeleteTarget(undefined);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (checking) setValidation({ id: deleteTarget.id, error });
        else setDeleteError(error);
      }
    } finally {
      if (!controller.signal.aborted) {
        setDeleting(false);
        setCheckingBeforeDelete(false);
      }
    }
  }
  return (
    <section
      className="panel loaded-datasets-panel"
      aria-label="Conjuntos de candles carregados"
    >
      {deleteTarget && (
        <DeleteConfirmationDialog
          targetId={deleteTarget.id}
          targetName={datasetName(deleteTarget)}
          title="Excluir conjunto de candles?"
          description="Este conjunto só pode ser excluído quando não houver sessões vinculadas. A exclusão dos candles não pode ser desfeita."
          confirmLabel="Excluir candles"
          busy={deleting}
          busyLabel={checkingBeforeDelete ? "Verificando vínculos…" : undefined}
          confirmDisabled={blocked}
          validation={
            !validation || validation.id !== deleteTarget.id ? (
              <p role="status">
                <Icon name="loading" spin />
                Verificando sessões vinculadas…
              </p>
            ) : validation.error ? (
              <div>
                <p>
                  A exclusão permanece desabilitada porque não foi possível
                  consultar as sessões.
                </p>
                <ErrorNotice error={validation.error} retry={retryValidation} />
              </div>
            ) : linkedSessions?.length ? (
              <div className="deletion-warning" role="alert">
                <p>
                  <Icon name="warning" />
                  Este conjunto não pode ser excluído.
                </p>
                <p>
                  Sessões vinculadas: {linkedSessions.length}.{" "}
                  {linkedSessions
                    .slice(0, 3)
                    .map((session) => session.name)
                    .join(", ")}
                  {linkedSessions.length > 3
                    ? ` e mais ${linkedSessions.length - 3}`
                    : ""}
                  .
                </p>
                <button type="button" onClick={retryValidation}>
                  <Icon name="refresh" />
                  Verificar vínculos novamente
                </button>
              </div>
            ) : null
          }
          error={deleteError}
          onCancel={() => setDeleteTarget(undefined)}
          onConfirm={() => void deleteDataset()}
        />
      )}
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        <>
          <div className="catalog-toolbar">
            <label>
              Buscar conjuntos de candles
              <span className="search-field">
                <Icon name="search" standalone />
                <input
                  type="search"
                  placeholder="Nome do conjunto de candles"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </span>
            </label>
            <label>
              <span>
                <Icon name="filter" />
                Intervalo dos candles
              </span>
              <select
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
              >
                <option value="">Todos</option>
                {[...new Set(datasets.map((dataset) => dataset.interval))]
                  .sort()
                  .map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <PaginationSummary
            pagination={pagination}
            label="Candles carregados"
            noun="conjuntos de candles"
            total={datasets.length}
          />
          <div className="table-wrap responsive-list-wrap loaded-datasets-wrap">
            <table className="loaded-datasets-table stable-list-table">
              <colgroup>
                {[38, 16, 24, 22].map((width, index) => (
                  <col key={index} style={{ width: `${width}%` }} />
                ))}
              </colgroup>
              <caption className="sr-only">
                Conjuntos de candles carregados
              </caption>
              <thead>
                <tr>
                  <SortableHeader {...sorting.header("name")}>
                    Nome
                  </SortableHeader>
                  <SortableHeader {...sorting.header("pair")}>
                    Par/intervalo
                  </SortableHeader>
                  <SortableHeader {...sorting.header("period")}>
                    Período (UTC)
                  </SortableHeader>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {pagination.visible.map((d) => {
                  const open = expanded === d.id;
                  const detailId = `${detailsPrefix}-${encodeURIComponent(d.id)}`;
                  return (
                    <Fragment key={d.id}>
                      <tr
                        {...sorting.rowProps(d.id)}
                        className={[
                          selectedId === d.id ? "selected" : "",
                          open ? "list-row-expanded" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <td data-label="Nome">
                          <RowDragHandle {...sorting.handleProps(d.id)} />
                          <button
                            type="button"
                            className="text-button dataset-name"
                            aria-pressed={selectedId === d.id}
                            onClick={() => onSelect(d)}
                          >
                            <Icon
                              name={selectedId === d.id ? "check" : "database"}
                            />
                            {datasetName(d)}
                          </button>
                          {!!d.secondary_source_ids?.length && (
                            <span
                              className="accent dataset-secondary-indicator"
                              role="img"
                              aria-label="Possui candles secundários"
                              title="Possui candles secundários"
                            >
                              <Icon name="combination" standalone />
                            </span>
                          )}
                        </td>
                        <td data-label="Par/intervalo">
                          {d.base_asset}/{d.quote_asset} · {d.interval}
                        </td>
                        <td data-label="Período (UTC)">
                          {utc(d.first_open_time_ms)}
                          <br />
                          {utc(d.last_open_time_ms)}
                        </td>
                        <td data-label="Ações">
                          <div className="actions table-row-actions">
                            <IconButton
                              type="button"
                              className="table-row-action details-toggle"
                              aria-expanded={open}
                              aria-controls={open ? detailId : undefined}
                              aria-label={`${open ? "Ocultar" : "Ver"} detalhes do conjunto ${datasetName(d)}`}
                              onClick={() =>
                                setExpanded((current) =>
                                  current === d.id ? undefined : d.id,
                                )
                              }
                              label={open ? "Ocultar detalhes" : "Ver detalhes"}
                              icon={open ? "collapse" : "expand"}
                            />
                            <div className="actions dataset-modification-actions">
                              <IconButton
                                type="button"
                                className="table-row-action"
                                onClick={() => onEdit(d.id)}
                                aria-label={`Editar conjunto ${datasetName(d)}`}
                                label="Editar"
                                icon="edit"
                              />
                              <IconButton
                                type="button"
                                className="table-row-action danger-outline"
                                disabled={deleting}
                                onClick={() => {
                                  setDeleteError(undefined);
                                  setValidation(undefined);
                                  setDeleteTarget(d);
                                }}
                                label="Excluir"
                                icon="delete"
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="event-history-detail list-detail-row">
                          <td colSpan={4} id={detailId}>
                            <ListDetails
                              headingId={`${detailId}-heading`}
                              title={`Detalhes de ${datasetName(d)}`}
                              subtitle={`${d.base_asset}/${d.quote_asset} · ${d.interval}`}
                              identifier={d.id}
                            >
                              <dl>
                                {[
                                  ["Nome", datasetName(d)],
                                  ["Identificador", d.id],
                                  [
                                    "Candles",
                                    d.candle_count.toLocaleString("pt-BR"),
                                  ],
                                  ["Origem", d.source],
                                  ["Símbolo", d.symbol],
                                  ["Intervalo", d.interval],
                                  [
                                    "Primeira abertura (UTC)",
                                    utc(d.first_open_time_ms),
                                  ],
                                  [
                                    "Última abertura (UTC)",
                                    utc(d.last_open_time_ms),
                                  ],
                                  ["Hash do conteúdo", d.content_hash],
                                ].map(([label, value]) => (
                                  <div key={label}>
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
                                  </div>
                                ))}
                              </dl>
                              {!!d.secondary_source_ids?.length && (
                                <LinkedSecondaryCandles datasetId={d.id} />
                              )}
                            </ListDetails>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination pagination={pagination} label="Candles carregados" />
          {!datasets.length ? (
            <Empty>
              Nenhum conjunto carregado. Busque candles na Binance ou envie um
              JSON.
            </Empty>
          ) : (
            !filtered.length && (
              <Empty>
                Nenhum conjunto encontrado para os filtros informados.
              </Empty>
            )
          )}
        </>
      )}
    </section>
  );
}

type CandlesPageProps = { navigate: (path: string) => void };

export function Acquisition(props: CandlesPageProps) {
  return <CandlesPage {...props} />;
}

export function NewCandles(props: CandlesPageProps) {
  return <CandlesPage {...props} creating />;
}

function CandlesPage({
  navigate,
  creating = false,
}: CandlesPageProps & { creating?: boolean }) {
  const [auxiliaryId, setAuxiliaryId] = useState<string>();
  const [auxiliaryDataset, setAuxiliaryDataset] = useState<Dataset>();
  const [savedSources, setSavedSources] = useState<Dataset[] | undefined>();
  const [partial, setPartial] = useState(false);
  const [mode, setMode] = useState<"binance" | "json">("binance");
  const [dataset, setDataset] = useState<Dataset>();
  const datasetDetails = useRef<HTMLElement>(null);
  function showDetails() {
    datasetDetails.current?.scrollIntoView?.({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "auto"
        : "smooth",
      block: "nearest",
    });
  }
  useEffect(() => {
    if (!creating && dataset) showDetails();
  }, [creating, dataset?.id]);

  function switchMode(next: "binance" | "json") {
    setDataset(undefined);
    setPartial(false);
    setAuxiliaryId(undefined);
    setAuxiliaryDataset(undefined);
    setSavedSources(undefined);
    setMode(next);
  }
  return (
    <>
      <header>
        <div>
          {creating && (
            <a
              className="breadcrumb"
              href="#/candles"
              aria-label="Voltar para Candles"
            >
              <Icon name="back" />
              Candles
            </a>
          )}
          {!creating && <p className="eyebrow">DADOS DE MERCADO</p>}
          <h1>{creating ? "Novos candles" : "Candles"}</h1>
          {creating && (
            <p className="muted">
              Busque dados na Binance ou importe um arquivo JSON para adicionar
              um conjunto de candles.
            </p>
          )}
        </div>
        {!creating && (
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => navigate("/candles/new")}
            >
              <Icon name="add" />
              Novos candles
            </button>
          </div>
        )}
      </header>
      {creating && (
        <div className="tabs" role="tablist" aria-label="Aquisição de candles">
          <button
            role="tab"
            aria-selected={mode === "binance"}
            onClick={() => switchMode("binance")}
          >
            <Icon name="download" />
            Buscar na Binance
          </button>
          <button
            role="tab"
            aria-selected={mode === "json"}
            onClick={() => switchMode("json")}
          >
            <Icon name="upload" />
            Enviar JSON
          </button>
        </div>
      )}
      <div
        className={
          !creating
            ? `loaded-datasets-layout${!dataset ? " loaded-datasets-unselected" : ""}`
            : "two-columns acquisition-layout"
        }
      >
        {!creating ? (
          <LoadedDatasets
            onEdit={(id) => navigate(`/candles/${encodeURIComponent(id)}/edit`)}
            selectedId={dataset?.id}
            onSelect={(next) => {
              setDataset(next);
              if (next.id === dataset?.id) showDetails();
            }}
            onDelete={(id) =>
              setDataset((current) =>
                current?.id === id ? undefined : current,
              )
            }
          />
        ) : (
          <CandleAcquisitionForm
            mode={mode}
            allowSecondary
            onComplete={(
              main,
              _reused,
              auxiliary,
              partial,
              auxiliaryDataset,
              auxiliaryDatasets,
            ) => {
              setDataset(main);
              setAuxiliaryId(auxiliary);
              setAuxiliaryDataset(auxiliaryDataset);
              setSavedSources(auxiliaryDatasets);
              setPartial(!!partial);
            }}
            onStart={() => {
              setDataset(undefined);
              setAuxiliaryId(undefined);
              setAuxiliaryDataset(undefined);
              setSavedSources(undefined);
              setPartial(false);
            }}
          />
        )}
        {creating && !dataset ? (
          <aside
            className="panel acquisition-next-step"
            aria-label="Próxima etapa"
          >
            <span className="acquisition-step-label">PRÓXIMA ETAPA</span>
            <h2>
              <Icon name="database" /> Confira os dados
            </h2>
            <p className="muted">
              Após o carregamento, confira o ativo, o intervalo e a cobertura
              dos candles antes de criar a sessão.
            </p>
          </aside>
        ) : dataset ? (
          <DatasetCard
            dataset={dataset}
            secondaryDataset={auxiliaryDataset}
            secondaryDatasets={savedSources}
            elementRef={datasetDetails}
          >
            {!creating && (
              <LinkedSecondaryCandles key={dataset.id} datasetId={dataset.id} />
            )}
            {dataset && (
              <>
                <p role="status" className="accent">
                  <Icon name="check" />
                  {partial
                    ? "Principal disponível; auxiliar pendente"
                    : !creating
                      ? "Conjunto pronto para criar sessão"
                      : savedSources !== undefined
                        ? "Conjunto existente carregado"
                        : mode === "json"
                          ? "Importação concluída"
                          : "Dados disponíveis"}
                </p>
                {creating && savedSources !== undefined && (
                  <a
                    className="button-link"
                    href={`#/candles/${encodeURIComponent(dataset.id)}/edit`}
                  >
                    <Icon name="edit" />
                    Editar candles secundários
                  </a>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    navigate(
                      "/sessions/new?dataset=" +
                        encodeURIComponent(dataset.id) +
                        (creating ? "&from=candles-new" : "") +
                        (auxiliaryId
                          ? "&auxiliary=" + encodeURIComponent(auxiliaryId)
                          : ""),
                    )
                  }
                >
                  <Icon name="add" />
                  {partial
                    ? "Criar sessão somente com principal"
                    : "Criar sessão"}
                </button>
                {creating && (
                  <a className="loaded-candles-link" href="#/candles">
                    Ver candles carregados
                    <span aria-hidden="true">→</span>
                  </a>
                )}
              </>
            )}
          </DatasetCard>
        ) : null}
      </div>
    </>
  );
}
