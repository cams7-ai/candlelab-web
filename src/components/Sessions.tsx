import { IconButton } from "./IconButton";
import { Icon } from "./Icon";
import { RowDragHandle, SortableHeader, useTableSort } from "./SortableHeader";
import { Pagination, PaginationSummary, usePagination } from "./Pagination";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { SessionListDetails } from "./SessionListDetails";
import { allPages, api, ApiError, request } from "../api";
import { useQuery } from "../hooks";
import type { Dataset, Session, Run } from "../types";
import {
  datasetName,
  decimal,
  format,
  percentToRate,
  rateToPercent,
} from "../utils";
import { DatasetCard, Empty, ErrorNotice, Loading } from "./common";
import { DeleteConfirmationDialog } from "./DeleteConfirmationDialog";
type SessionFilters = {
  symbol: string;
  interval: string;
  runs: "all" | "with" | "without";
};
const emptySessionFilters: SessionFilters = {
  symbol: "",
  interval: "",
  runs: "all",
};
export function Sessions({ navigate }: { navigate: (path: string) => void }) {
  const [expanded, setExpanded] = useState<string>();
  const detailsPrefix = useId();
  const [search, setSearch] = useState(() => {
    try {
      return sessionStorage.getItem("candlelab:sessions-search") ?? "";
    } catch {
      return "";
    }
  });
  const [filters, setFilters] = useState<SessionFilters>(() => {
    try {
      const saved = JSON.parse(
        sessionStorage.getItem("candlelab:sessions-filters") ?? "null",
      );
      return {
        symbol: typeof saved?.symbol === "string" ? saved.symbol : "",
        interval: typeof saved?.interval === "string" ? saved.interval : "",
        runs: ["with", "without"].includes(saved?.runs) ? saved.runs : "all",
      };
    } catch {
      return emptySessionFilters;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(
        "candlelab:sessions-filters",
        JSON.stringify(filters),
      );
    } catch {
      /* Filters remain usable without browser storage. */
    }
  }, [filters]);
  useEffect(() => {
    try {
      sessionStorage.setItem("candlelab:sessions-search", search);
    } catch {
      // Search remains available without browser storage.
    }
  }, [search]);
  const [deleteTarget, setDeleteTarget] = useState<Session>();
  const [deleting, setDeleting] = useState(false);
  const [checkingBeforeDelete, setCheckingBeforeDelete] = useState(false);
  const [validation, setValidation] = useState<{
    id: string;
    runs?: Run[];
    error?: unknown;
  }>();
  const [revision, setRevision] = useState(0);
  const [deleteError, setDeleteError] = useState<unknown>();
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const activeDelete = useRef<AbortController>();
  useEffect(() => () => activeDelete.current?.abort(), []);
  const query = useQuery(async (signal) => {
    const [sessions, datasets] = await Promise.all([
      allPages<Session>("/sessions", signal, (s) => s.id),
      allPages<Dataset>("/datasets", signal, (d) => d.id),
    ]);
    const counts = await Promise.all(
      sessions.map((s) =>
        api.sessionRuns(s.id, signal).then((r) => [s.id, r.length] as const),
      ),
    );
    return { sessions, datasets, counts: new Map(counts) };
  }, []);
  const allSessions =
    query.data?.sessions.filter((s) => !deletedIds.includes(s.id)) ?? [];
  const datasetFor = (s: Session) =>
    query.data?.datasets.find((d) => d.id === s.dataset_id);
  const normalize = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
  const searchText = normalize(search);
  const sessions = allSessions.filter((s) => {
    const d = datasetFor(s);
    const count = query.data?.counts.get(s.id) ?? 0;
    return (
      normalize(s.name).includes(searchText) &&
      (!filters.symbol || d?.symbol === filters.symbol) &&
      (!filters.interval || d?.interval === filters.interval) &&
      (filters.runs === "all" ||
        (filters.runs === "with" ? count > 0 : count === 0))
    );
  });
  const sessionDatasets = (query.data?.datasets ?? []).filter((d) =>
    allSessions.some((s) => s.dataset_id === d.id),
  );
  const symbols = [
    ...new Map(
      sessionDatasets.map((d) => [
        d.symbol,
        `${d.base_asset}/${d.quote_asset}`,
      ]),
    ).entries(),
  ].sort(([a], [b]) => a.localeCompare(b));
  const intervals = [...new Set(sessionDatasets.map((d) => d.interval))].sort();
  const hasFilters =
    !!search ||
    !!filters.symbol ||
    !!filters.interval ||
    filters.runs !== "all";
  const sorting = useTableSort(
    sessions,
    {
      name: (s) => s.name,
      pair: (s) => {
        const d = datasetFor(s);
        return d ? `${d.base_asset}/${d.quote_asset}` : undefined;
      },
      interval: (s) => datasetFor(s)?.interval,
      cash: (s) => Number(s.initial_cash),
      fee: (s) => Number(s.fee_rate),
      runs: (s) => query.data?.counts.get(s.id),
    },
    { column: "name", descending: false },
    undefined,
    { storageKey: "sessions", getId: (s) => s.id, persistSort: true },
  );
  const pagination = usePagination(
    sorting.items,
    JSON.stringify([
      search,
      filters.symbol,
      filters.interval,
      filters.runs,
      sorting.resetKey,
    ]),
    { storageKey: "sessions", ready: !!query.data && !query.loading },
  );
  useEffect(() => {
    setExpanded(undefined);
  }, [
    search,
    filters.symbol,
    filters.interval,
    filters.runs,
    sorting.resetKey,
    pagination.page,
    pagination.pageSize,
  ]);
  useEffect(() => {
    if (!deleteTarget) return;
    const controller = new AbortController();
    setValidation(undefined);
    api.sessionRuns(deleteTarget.id, controller.signal).then(
      (runs) => {
        if (!controller.signal.aborted)
          setValidation({ id: deleteTarget.id, runs });
      },
      (error) => {
        if (!controller.signal.aborted)
          setValidation({ id: deleteTarget.id, error });
      },
    );
    return () => controller.abort();
  }, [deleteTarget?.id, revision]);
  const linkedRuns =
    validation?.id === deleteTarget?.id ? validation?.runs : undefined;
  const blocked = !linkedRuns || linkedRuns.length > 0;
  const retryValidation = () => {
    setDeleteError(undefined);
    setValidation(undefined);
    setRevision((value) => value + 1);
  };
  async function deleteSession() {
    if (!deleteTarget || deleting || blocked) return;
    const controller = new AbortController();
    activeDelete.current = controller;
    setDeleting(true);
    setCheckingBeforeDelete(true);
    setDeleteError(undefined);
    let checking = true;
    try {
      const runs = await api.sessionRuns(deleteTarget.id, controller.signal);
      if (controller.signal.aborted) return;
      setValidation({ id: deleteTarget.id, runs });
      if (runs.length) return;
      checking = false;
      setCheckingBeforeDelete(false);
      await api.deleteSession(deleteTarget.id, controller.signal);
      if (controller.signal.aborted) return;
      setDeletedIds((previous) => [...previous, deleteTarget.id]);
      setDeleteTarget(undefined);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (
          checking ||
          (error instanceof ApiError &&
            error.body.error.code === "SESSION_IN_USE")
        )
          setValidation({ id: deleteTarget.id, error });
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
    <>
      {deleteTarget && (
        <DeleteConfirmationDialog
          targetId={deleteTarget.id}
          targetName={deleteTarget.name}
          title="Excluir sessão?"
          description="A sessão só pode ser excluída quando não houver processamentos vinculados. A exclusão não pode ser desfeita."
          confirmLabel="Excluir sessão"
          busy={deleting}
          busyLabel={checkingBeforeDelete ? "Verificando vínculos…" : undefined}
          confirmDisabled={blocked}
          validation={
            !validation || validation.id !== deleteTarget.id ? (
              <p role="status">
                <Icon name="loading" spin />
                Verificando processamentos vinculados…
              </p>
            ) : validation.error ? (
              <div>
                <p>
                  A exclusão permanece desabilitada porque não foi possível
                  confirmar a ausência de processamentos.
                </p>
                <ErrorNotice error={validation.error} retry={retryValidation} />
              </div>
            ) : linkedRuns?.length ? (
              <div className="deletion-warning" role="alert">
                <p>
                  <Icon name="warning" />
                  Esta sessão não pode ser excluída.
                </p>
                <p>
                  Processamentos vinculados: {linkedRuns.length}.{" "}
                  {linkedRuns
                    .slice(0, 3)
                    .map((run) => run.id)
                    .join(", ")}
                  {linkedRuns.length > 3
                    ? ` e mais ${linkedRuns.length - 3}`
                    : ""}
                  .
                </p>
                <p>Remova os processamentos antes de excluir a sessão.</p>
                <button type="button" onClick={retryValidation}>
                  <Icon name="refresh" />
                  Verificar vínculos novamente
                </button>
              </div>
            ) : null
          }
          error={deleteError}
          onCancel={() => setDeleteTarget(undefined)}
          onConfirm={() => void deleteSession()}
        />
      )}
      <header>
        <div>
          <p className="eyebrow">LABORATÓRIO DE BACKTEST</p>
          <h1>Sessões</h1>
        </div>
        <div className="actions">
          <button className="primary" onClick={() => navigate("/sessions/new")}>
            <Icon name="add" />
            Nova sessão
          </button>
        </div>
      </header>
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        query.data && (
          <div className="panel">
            <div
              className="catalog-toolbar sessions-filters"
              role="group"
              aria-label="Filtros de sessões"
            >
              <label>
                Buscar sessões
                <span className="search-field">
                  <Icon name="search" standalone />
                  <input
                    type="search"
                    aria-label="Buscar sessão"
                    placeholder="Nome da sessão"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </span>
              </label>
              <label>
                <span>
                  <Icon name="filter" />
                  Par de negociação
                </span>
                <select
                  value={filters.symbol}
                  onChange={(e) =>
                    setFilters({ ...filters, symbol: e.target.value })
                  }
                >
                  <option value="">Todos os pares</option>
                  {symbols.map(([symbol, name]) => (
                    <option key={symbol} value={symbol}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  <Icon name="filter" />
                  Intervalo dos candles
                </span>
                <select
                  value={filters.interval}
                  onChange={(e) =>
                    setFilters({ ...filters, interval: e.target.value })
                  }
                >
                  <option value="">Todos os intervalos</option>
                  {intervals.map((interval) => (
                    <option key={interval}>{interval}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  <Icon name="filter" />
                  Processamentos vinculados
                </span>
                <select
                  value={filters.runs}
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      runs: e.target.value as SessionFilters["runs"],
                    })
                  }
                >
                  <option value="all">Todos</option>
                  <option value="with">Com processamentos</option>
                  <option value="without">Sem processamentos</option>
                </select>
              </label>
            </div>
            {hasFilters && (
              <div className="actions sessions-filter-actions">
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setFilters(emptySessionFilters);
                  }}
                >
                  <Icon name="cancel" />
                  Limpar filtros
                </button>
              </div>
            )}
            <PaginationSummary
              pagination={pagination}
              label="Sessões"
              noun="sessões"
              total={allSessions.length}
            />
            <div className="table-wrap responsive-list-wrap">
              <table className="sessions-table stable-list-table">
                <colgroup>
                  {[27, 13, 10, 15, 9, 14, 12].map((width, index) => (
                    <col key={index} style={{ width: `${width}%` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <SortableHeader {...sorting.header("name")}>
                      Sessão
                    </SortableHeader>
                    <SortableHeader {...sorting.header("pair")}>
                      Par
                    </SortableHeader>
                    <SortableHeader {...sorting.header("interval")}>
                      Intervalo
                    </SortableHeader>
                    <SortableHeader {...sorting.header("cash")}>
                      Caixa inicial
                    </SortableHeader>
                    <SortableHeader {...sorting.header("fee")}>
                      Taxa
                    </SortableHeader>
                    <SortableHeader {...sorting.header("runs")}>
                      Processamentos
                    </SortableHeader>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.visible.map((s) => {
                    const open = expanded === s.id;
                    const detailId = `${detailsPrefix}-${encodeURIComponent(s.id)}`;
                    const d = query.data!.datasets.find(
                      (d) => d.id === s.dataset_id,
                    );
                    return (
                      <Fragment key={s.id}>
                        <tr
                          {...sorting.rowProps(s.id)}
                          className={open ? "list-row-expanded" : undefined}
                        >
                          <td data-label="Sessão">
                            <RowDragHandle {...sorting.handleProps(s.id)} />
                            <a href={"#/sessions/" + encodeURIComponent(s.id)}>
                              {s.name}
                            </a>
                          </td>
                          <td data-label="Par">
                            {d
                              ? `${d.base_asset}/${d.quote_asset}`
                              : "Indisponível"}
                          </td>
                          <td data-label="Intervalo">{d?.interval ?? "—"}</td>
                          <td data-label="Caixa inicial">
                            {format(s.initial_cash)} USDT
                          </td>
                          <td data-label="Taxa">
                            {format(rateToPercent(s.fee_rate))}%
                          </td>
                          <td data-label="Processamentos">
                            {query.data!.counts.get(s.id)}
                          </td>
                          <td data-label="Ações">
                            <div className="actions table-row-actions">
                              <IconButton
                                className="table-row-action details-toggle"
                                aria-expanded={open}
                                aria-controls={open ? detailId : undefined}
                                aria-label={`${open ? "Ocultar" : "Ver"} detalhes da sessão ${s.name}`}
                                onClick={() =>
                                  setExpanded((current) =>
                                    current === s.id ? undefined : s.id,
                                  )
                                }
                                label={
                                  open ? "Ocultar detalhes" : "Ver detalhes"
                                }
                                icon={open ? "collapse" : "expand"}
                              />
                              <IconButton
                                type="button"
                                className="negative"
                                disabled={deleting}
                                onClick={() => {
                                  setDeleteError(undefined);
                                  setValidation(undefined);
                                  setDeleteTarget(s);
                                }}
                                label="Excluir"
                                icon="delete"
                              />
                            </div>
                          </td>
                        </tr>
                        {open && (
                          <tr className="event-history-detail list-detail-row">
                            <td colSpan={7} id={detailId}>
                              <SessionListDetails
                                session={s}
                                dataset={d}
                                runCount={query.data!.counts.get(s.id) ?? 0}
                                headingId={`${detailId}-heading`}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} label="Sessões" />
            {!sessions.length && (
              <Empty>
                {allSessions.length
                  ? "Nenhuma sessão encontrada para os filtros informados."
                  : "Nenhuma sessão encontrada. Crie uma sessão para começar."}
              </Empty>
            )}
          </div>
        )
      )}
    </>
  );
}
export function NewSession({
  navigate,
  datasetId,
  fromNewCandles = false,
}: {
  navigate: (path: string) => void;
  datasetId: string | null;
  fromNewCandles?: boolean;
}) {
  const query = useQuery(
    (signal) => allPages<Dataset>("/datasets", signal, (d) => d.id),
    [],
  );
  const [selected, setSelected] = useState(datasetId ?? "");
  const [name, setName] = useState("");
  const [cash, setCash] = useState("1000");
  const [fee, setFee] = useState("0,1");
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController>();
  useEffect(() => () => active.current?.abort(), []);
  const dataset = query.data?.find((d) => d.id === selected) ?? query.data?.[0];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!dataset) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const initial_cash = decimal(cash);
      if (!/[1-9]/.test(initial_cash))
        throw new Error("O caixa inicial deve ser maior que zero.");
      if (!name.trim()) throw new Error("Informe o nome da sessão.");
      const s = await api.createSession(
        {
          name: name.trim(),
          dataset_id: dataset.id,
          initial_cash,
          fee_rate: percentToRate(fee),
        },
        controller.signal,
      );
      if (!controller.signal.aborted)
        navigate("/sessions/" + encodeURIComponent(s.id));
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <header>
        <div>
          {!fromNewCandles && (
            <a
              className="breadcrumb"
              href="#/sessions"
              aria-label="Voltar para Sessões"
            >
              <Icon name="back" />
              Sessões
            </a>
          )}
          <h1>Nova sessão</h1>
          <p className="muted">
            Crie uma nova sessão de backtest com um conjunto de candles.
          </p>
        </div>
      </header>
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        <div className="two-columns">
          <form className="panel form" onSubmit={submit}>
            <label>
              Nome da sessão
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="BTC · Agosto 2026"
              />
            </label>
            <label>
              Conjunto de candles
              <select
                required
                value={dataset?.id ?? ""}
                onChange={(e) => setSelected(e.target.value)}
              >
                {query.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.base_asset}/{d.quote_asset} · {d.interval} ·{" "}
                    {d.candle_count} candles · {datasetName(d)}
                  </option>
                ))}
              </select>
            </label>
            {!dataset && <a href="#/candles/new">Adicionar candles</a>}
            <p className="muted">
              Os candles secundários cadastrados ficam disponíveis nos
              processamentos desta sessão.
            </p>
            <div className="field-grid">
              <label>
                Caixa inicial (USDT)
                <input
                  inputMode="decimal"
                  required
                  value={cash}
                  onChange={(e) => setCash(e.target.value)}
                />
              </label>
              <label>
                Taxa por preenchimento (%)
                <input
                  inputMode="decimal"
                  required
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                />
              </label>
            </div>
            {error != null && <ErrorNotice error={error} />}
            <footer className="actions">
              <button type="button" onClick={() => navigate("/sessions")}>
                <Icon name="cancel" />
                Cancelar
              </button>
              <button className="primary" disabled={busy || !dataset}>
                <Icon name={busy ? "loading" : "add"} spin={busy} />
                {busy ? "Criando…" : "Criar sessão"}
              </button>
            </footer>
          </form>
          <DatasetCard dataset={dataset} />
        </div>
      )}
    </>
  );
}
