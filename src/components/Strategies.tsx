import { ListDetails } from "./ListDetails";
import { IconButton } from "./IconButton";
import { Icon } from "./Icon";
import { RowDragHandle, SortableHeader, useTableSort } from "./SortableHeader";
import { Pagination, PaginationSummary, usePagination } from "./Pagination";
import { Fragment, useEffect, useId, useState } from "react";
import {
  StrategyComposition,
  StrategyInformation,
} from "./StrategyInformation";
import {
  combinationPath,
  strategyPath,
  strategyRole,
  useStrategyCatalog,
  withStrategyReturn,
  type StrategyFilters,
  strategyWorkspacePath,
} from "../strategies";
import { useRefreshOnActivate } from "../hooks";
import { Empty, ErrorNotice, Loading } from "./common";
import { useCombinationDeletion } from "./CombinationDeletion";

export function Strategies({
  filters,
  onFiltersChange,
  embedded = false,
  active = true,
  processingReturnTo,
}: {
  embedded?: boolean;
  active?: boolean;
  processingReturnTo?: string | null;
  filters?: StrategyFilters;
  onFiltersChange?: (filters: StrategyFilters) => void;
} = {}) {
  const query = useStrategyCatalog();
  const [expanded, setExpanded] = useState<string>();
  const detailsPrefix = useId();
  useRefreshOnActivate(active, query.retry);
  const [localFilters, setLocalFilters] = useState<StrategyFilters>({
    search: "",
    kind: "all",
  });
  const { search, kind } = filters ?? localFilters;
  const returnTo = strategyWorkspacePath({
    filters: { search, kind },
    returnTo: processingReturnTo,
  });
  function changeFilters(patch: Partial<StrategyFilters>) {
    const next = { search, kind, ...patch };
    setLocalFilters(next);
    onFiltersChange?.(next);
  }
  const [notice, setNotice] = useState("");
  const deletion = useCombinationDeletion((combination) => {
    setNotice(
      `${combination.kind === "strategy" ? "Configuração" : "Combinação"} “${combination.name}” excluída.`,
    );
    query.retry();
  });
  useEffect(() => {
    if (!active) deletion.close();
  }, [active]);
  const entries = [
    ...(query.data?.strategies ?? []).map((strategy) => ({
      key: `catalog:${strategy.id}`,
      name: strategy.name,
      id: strategy.id,
      kind:
        strategyRole(strategy) === "Combinação pronta"
          ? "recipe"
          : "individual",
      role: strategyRole(strategy),
      description: strategy.rules ?? "",
      path: strategyPath(strategy.id),
      combinable: strategy.combinable,
      combination: undefined,
      strategy,
    })),
    ...(query.data?.combinations ?? []).map((combination) => ({
      key: `saved:${combination.id}`,
      name: combination.name,
      id: combination.id,
      kind: combination.kind === "strategy" ? "configuration" : "saved",
      role:
        combination.kind === "strategy"
          ? "Configuração personalizada"
          : "Combinação cadastrada",
      description: "Configuração salva",
      path: combinationPath(combination.id),
      combinable: undefined,
      combination,
      strategy: undefined,
    })),
  ];
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
  const searchText = normalize(search);
  const visible = entries.filter(
    (entry) =>
      (kind === "all" || kind === entry.kind) &&
      normalize(entry.name).includes(searchText),
  );
  const usage = (entry: (typeof entries)[number]) =>
    entry.combination
      ? "Configuração salva"
      : entry.combinable
        ? "Composição livre"
        : "Política própria";
  const sorting = useTableSort(
    visible,
    {
      name: (entry) => entry.name,
      role: (entry) => entry.role,
      usage,
    },
    { column: "name", descending: false },
    undefined,
    { storageKey: "strategies", getId: (entry) => entry.key },
  );
  const pagination = usePagination(
    sorting.items,
    JSON.stringify([search, kind, sorting.resetKey]),
  );
  return (
    <>
      {!embedded && (
        <header>
          <div>
            <h1>Estratégias</h1>
            <p className="muted">
              Explore o catálogo completo e suas combinações cadastradas.
            </p>
          </div>
        </header>
      )}
      {notice && (
        <p role="status" className="accent">
          {notice}
        </p>
      )}
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        <section className="panel">
          <div className="catalog-toolbar">
            <label>
              Buscar estratégias
              <span className="search-field">
                <Icon name="search" standalone />
                <input
                  type="search"
                  value={search}
                  onChange={(event) =>
                    changeFilters({ search: event.target.value })
                  }
                  placeholder="Nome da estratégia"
                />
              </span>
            </label>
            <label>
              <span>
                <Icon name="filter" />
                Tipo de estratégia
              </span>
              <select
                value={kind}
                onChange={(event) =>
                  changeFilters({
                    kind: event.target.value as StrategyFilters["kind"],
                  })
                }
              >
                <option value="all">Todas</option>
                <option value="individual">Individuais</option>
                <option value="recipe">Combinações prontas</option>
                <option value="saved">Combinações cadastradas</option>
                <option value="configuration">
                  Configurações personalizadas
                </option>
              </select>
            </label>
          </div>
          <PaginationSummary
            pagination={pagination}
            label="Catálogo"
            noun="estratégias"
            total={entries.length}
          />
          {!visible.length ? (
            <Empty>
              {entries.length
                ? "Nenhuma estratégia encontrada para estes filtros."
                : "Nenhuma estratégia disponível."}
            </Empty>
          ) : (
            <div className="table-wrap responsive-list-wrap">
              <table className="strategy-catalog-table stable-list-table">
                <colgroup>
                  {[44, 22, 22, 12].map((width, index) => (
                    <col key={index} style={{ width: `${width}%` }} />
                  ))}
                </colgroup>
                <caption className="sr-only">
                  Lista de estratégias e combinações cadastradas
                </caption>
                <thead>
                  <tr>
                    <SortableHeader {...sorting.header("name")}>
                      Estratégia
                    </SortableHeader>
                    <SortableHeader {...sorting.header("role")}>
                      Função
                    </SortableHeader>
                    <SortableHeader {...sorting.header("usage")}>
                      Uso
                    </SortableHeader>
                    <th scope="col">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.visible.map((entry) => {
                    const open = expanded === entry.key;
                    const detailId = `${detailsPrefix}-${encodeURIComponent(entry.key)}`;
                    const detailPath = (id: string) =>
                      withStrategyReturn(strategyPath(id), returnTo);
                    const base =
                      entry.combination?.kind !== "custom"
                        ? query.data?.definitions.find(
                            (strategy) =>
                              strategy.id === entry.combination?.strategy_id,
                          )
                        : undefined;
                    return (
                      <Fragment key={entry.key}>
                        <tr
                          {...sorting.rowProps(entry.key)}
                          className={open ? "list-row-expanded" : undefined}
                        >
                          <td data-label="Estratégia">
                            <RowDragHandle
                              {...sorting.handleProps(entry.key)}
                            />
                            <a
                              className="strategy-catalog-name"
                              href={`#${withStrategyReturn(entry.path, returnTo)}`}
                            >
                              {entry.name}
                            </a>
                            <small className="muted strategy-catalog-id">
                              {entry.id}
                            </small>
                          </td>
                          <td data-label="Função">
                            <span className="strategy-badge">{entry.role}</span>
                          </td>
                          <td data-label="Uso">{usage(entry)}</td>
                          <td data-label="Ações">
                            <div className="actions table-row-actions">
                              <IconButton
                                className="table-row-action details-toggle"
                                aria-expanded={open}
                                aria-controls={open ? detailId : undefined}
                                aria-label={`${open ? "Ocultar" : "Ver"} detalhes de ${entry.name}`}
                                onClick={() =>
                                  setExpanded((current) =>
                                    current === entry.key
                                      ? undefined
                                      : entry.key,
                                  )
                                }
                                label={
                                  open ? "Ocultar detalhes" : "Ver detalhes"
                                }
                                icon={open ? "collapse" : "expand"}
                              />
                              {entry.combination && (
                                <IconButton
                                  type="button"
                                  className="table-row-action danger-outline"
                                  disabled={deletion.busy}
                                  aria-label={`Excluir ${entry.combination.kind === "strategy" ? "configuração" : "combinação"} ${entry.name}`}
                                  onClick={() =>
                                    deletion.choose(entry.combination!)
                                  }
                                  label="Excluir"
                                  icon="delete"
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                        {open && (
                          <tr className="event-history-detail list-detail-row">
                            <td colSpan={4} id={detailId}>
                              <ListDetails
                                headingId={`${detailId}-heading`}
                                title={`Detalhes de ${entry.name}`}
                                subtitle={entry.role}
                                identifier={entry.id}
                              >
                                <div className="strategy-list-details">
                                  {entry.strategy && (
                                    <StrategyInformation
                                      strategy={entry.strategy}
                                      strategies={query.data?.definitions ?? []}
                                      detailPath={detailPath}
                                    />
                                  )}
                                  {entry.combination && (
                                    <>
                                      <section
                                        aria-label={`Composição e parâmetros de ${entry.name}`}
                                      >
                                        <h2>Composição e parâmetros</h2>
                                        <StrategyComposition
                                          definition={entry.combination}
                                          strategies={
                                            query.data?.definitions ?? []
                                          }
                                          detailPath={detailPath}
                                        />
                                      </section>
                                      {base && (
                                        <StrategyInformation
                                          strategy={base}
                                          strategies={
                                            query.data?.definitions ?? []
                                          }
                                          detailPath={detailPath}
                                        />
                                      )}
                                    </>
                                  )}
                                </div>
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
          )}
          <Pagination pagination={pagination} label="Catálogo" />
        </section>
      )}
      {deletion.dialog}
    </>
  );
}
