import { ListDetails } from "./ListDetails";
import { IconButton } from "./IconButton";
import { Fragment, useId, useMemo, useRef, useState } from "react";
import { eventDetails } from "../eventPresentation";
import { saleAccounting } from "../tradeOutcomes";
import type { TradeEvent } from "../types";
import { format, utc } from "../utils";
import { Empty } from "./common";
import { SortableHeader, useTableSort } from "./SortableHeader";

const kindLabels = {
  signal: "Sinal",
  fill: "Execução",
  skipped: "Sem execução",
};
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function EventHistory({
  events,
  initialCash,
  feeRate,
  primaryInterval,
  secondaryInterval,
}: {
  events: TradeEvent[];
  initialCash?: string;
  feeRate?: string;
  primaryInterval?: string;
  secondaryInterval?: string;
}) {
  const sales = useMemo(
    () => saleAccounting(events, feeRate, initialCash),
    [events, feeRate, initialCash],
  );
  const id = useId();
  const table = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [side, setSide] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string>();
  const entries = useMemo(
    () =>
      events.map((event) => {
        const details = eventDetails(event).join(" ");
        return {
          event,
          details,
          searchable: normalize(
            [
              event.id,
              event.signal_id,
              event.reason,
              event.order_type,
              kindLabels[event.kind],
              event.side === "BUY" ? "Compra" : "Venda",
              details,
            ].join(" "),
          ),
        };
      }),
    [events],
  );
  const counts = useMemo(
    () =>
      events.reduce(
        (acc, event) => {
          acc[event.kind]++;
          return acc;
        },
        { signal: 0, fill: 0, skipped: 0 },
      ),
    [events],
  );
  const startMs = start ? Date.parse(`${start}Z`) : null;
  const endMs = end ? Date.parse(`${end}Z`) : null;
  const invalidPeriod = startMs != null && endMs != null && startMs > endMs;
  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    if (invalidPeriod) return [];
    return entries.filter(
      ({ event, searchable }) =>
        (!kind || event.kind === kind) &&
        (!side || event.side === side) &&
        (startMs == null || event.occurred_at_ms >= startMs) &&
        (endMs == null || event.occurred_at_ms <= endMs + 999) &&
        (!term || searchable.includes(term)),
    );
  }, [entries, search, kind, side, startMs, endMs, invalidPeriod]);
  const sorting = useTableSort(
    filtered,
    {
      kind: ({ event }) => kindLabels[event.kind],
      side: ({ event }) => (event.side === "BUY" ? "Compra" : "Venda"),
      candle: ({ event }) => event.open_time_ms,
      occurrence: ({ event }) => event.occurred_at_ms,
      price: ({ event }) =>
        event.price == null ? undefined : Number(event.price),
      quantity: ({ event }) =>
        event.quantity == null ? undefined : Number(event.quantity),
      pnl: ({ event }) => {
        const value = sales.get(event.id)?.netPnl;
        return value == null ? undefined : Number(value);
      },
      equity: ({ event }) => {
        const value = sales.get(event.id)?.equityAfter;
        return value == null ? undefined : Number(value);
      },
      details: ({ details }) => details,
    },
    { column: "candle", descending: false },
    (a, b) =>
      a.event.occurred_at_ms - b.event.occurred_at_ms ||
      a.event.seq - b.event.seq ||
      a.event.id.localeCompare(b.event.id),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const visible = sorting.items.slice(offset, offset + pageSize);
  const hasFilters = Boolean(search || kind || side || start || end);
  function resetPage() {
    setPage(1);
    setExpanded(undefined);
    if (table.current) table.current.scrollTop = 0;
  }
  function changePage(next: number) {
    setPage(next);
    setExpanded(undefined);
    if (table.current) table.current.scrollTop = 0;
  }
  function clearFilters() {
    setSearch("");
    setKind("");
    setSide("");
    setStart("");
    setEnd("");
    resetPage();
  }

  return (
    <div className="event-history">
      <div
        className="event-history-counts"
        aria-label="Totais do processamento"
      >
        <span>
          <strong>{events.length.toLocaleString("pt-BR")}</strong> eventos
        </span>
        <span>
          <strong>{counts.signal.toLocaleString("pt-BR")}</strong> sinais
        </span>
        <span>
          <strong>{counts.fill.toLocaleString("pt-BR")}</strong> execuções
        </span>
        <span>
          <strong>{counts.skipped.toLocaleString("pt-BR")}</strong> sem execução
        </span>
      </div>
      <div className="event-history-filters">
        <label className="event-history-search">
          Buscar no histórico
          <input
            type="search"
            placeholder="Identificador, vínculo ou motivo"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
          />
        </label>
        <label>
          Tipo de evento
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              resetPage();
            }}
          >
            <option value="">Todos os tipos</option>
            {Object.entries(kindLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lado
          <select
            value={side}
            onChange={(e) => {
              setSide(e.target.value);
              resetPage();
            }}
          >
            <option value="">Todos os lados</option>
            <option value="BUY">Compra</option>
            <option value="SELL">Venda</option>
          </select>
        </label>
        <label className="event-history-datetime">
          Ocorrência de (UTC)
          <input
            type="datetime-local"
            step="1"
            value={start}
            aria-invalid={invalidPeriod}
            aria-describedby={invalidPeriod ? `${id}-period-error` : undefined}
            onChange={(e) => {
              const value = e.target.value;
              setStart(
                value && !value.includes("T") ? `${value}T00:00:00` : value,
              );
              resetPage();
            }}
          />
        </label>
        <label className="event-history-datetime">
          Ocorrência até (UTC)
          <input
            type="datetime-local"
            step="1"
            value={end}
            aria-invalid={invalidPeriod}
            aria-describedby={invalidPeriod ? `${id}-period-error` : undefined}
            onChange={(e) => {
              const value = e.target.value;
              setEnd(
                value && !value.includes("T") ? `${value}T00:00:00` : value,
              );
              resetPage();
            }}
          />
        </label>
        <label>
          Ordem dos eventos
          <select
            value={
              sorting.sort?.column === "occurrence"
                ? sorting.sort.descending
                  ? "desc"
                  : "asc"
                : "column"
            }
            onChange={(e) => {
              sorting.setSort({
                column: "occurrence",
                descending: e.target.value === "desc",
              });
              resetPage();
            }}
          >
            {sorting.sort?.column !== "occurrence" && (
              <option value="column" disabled>
                Ordenação por coluna
              </option>
            )}
            <option value="asc">Mais antigos primeiro</option>
            <option value="desc">Mais recentes primeiro</option>
          </select>
        </label>
        <IconButton
          type="button"
          disabled={!hasFilters}
          onClick={clearFilters}
          label="Limpar filtros"
          icon="clear"
        />
      </div>
      {invalidPeriod && (
        <p role="alert" className="negative" id={`${id}-period-error`}>
          A data e hora iniciais devem ser anteriores ou iguais às finais.
        </p>
      )}
      <p className="muted">
        A ordem inicial usa a abertura do candle, da mais antiga à mais recente.
        O filtro de período usa a ocorrência ou disponibilidade do evento. A
        abertura do candle é uma referência gráfica e pode anteceder o sinal ou
        a execução.
      </p>
      <p className="muted">
        O P&amp;L líquido de cada venda desconta as taxas de compra e venda,
        usando o custo médio da quantidade vendida. O patrimônio após venda
        inclui o caixa residual e aparece quando todas as posições estão
        encerradas. Valores calculados a partir das execuções, exibidos com até
        12 casas decimais. Campos sem dados suficientes aparecem como —.
      </p>
      <div className="event-history-pagination">
        <p role="status">
          {filtered.length
            ? `${(offset + 1).toLocaleString("pt-BR")}–${Math.min(offset + pageSize, filtered.length).toLocaleString("pt-BR")} de ${filtered.length.toLocaleString("pt-BR")} eventos`
            : "0 eventos"}
          {hasFilters
            ? ` · ${events.length.toLocaleString("pt-BR")} no total`
            : ""}
        </p>
        <label>
          Linhas por página
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              resetPage();
            }}
          >
            {[25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      {visible.length ? (
        <div
          className="table-wrap event-history-table responsive-list-wrap"
          ref={table}
          role="region"
          aria-label="Eventos do processamento"
          tabIndex={0}
        >
          <table className="event-history-sorted-table stable-list-table">
            <colgroup>
              {[8, 7, 12, 14, 10, 10, 12, 12, 15].map((width, index) => (
                <col key={index} style={{ width: `${width}%` }} />
              ))}
            </colgroup>
            <caption className="sr-only">
              Histórico de sinais e execuções. Horários em UTC; clique nos
              cabeçalhos para ordenar.
            </caption>
            <thead>
              <tr>
                {(
                  [
                    ["kind", "Tipo"],
                    ["side", "Lado"],
                    ["candle", "Candle (UTC)"],
                    ["occurrence", "Ocorrência / disponibilidade (UTC)"],
                    ["price", "Preço"],
                    ["quantity", "Quantidade"],
                    ["pnl", "P&L líquido da venda (USDT)"],
                    ["equity", "Patrimônio após venda (USDT)"],
                    ["details", "Vínculo / motivo"],
                  ] as const
                ).map(([column, label], index) => {
                  const header = sorting.header(column);
                  return (
                    <SortableHeader
                      key={column}
                      {...header}
                      className={
                        index >= 4 && index <= 7
                          ? "event-history-number"
                          : undefined
                      }
                      onSort={() => {
                        header.onSort();
                        resetPage();
                      }}
                    >
                      {label}
                    </SortableHeader>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ event: e, details }) => {
                const candleSource =
                  secondaryInterval && e.kind === "signal"
                    ? `Secundário · ${secondaryInterval}`
                    : primaryInterval
                      ? `Principal · ${primaryInterval}`
                      : undefined;
                const sale = sales.get(e.id);
                const open = expanded === e.id;
                const detailId = `${id}-${encodeURIComponent(e.id)}`;
                const summary =
                  eventDetails({ ...e, signal_id: undefined })[0] ||
                  "Informações do evento";
                return (
                  <Fragment key={e.id}>
                    <tr className={open ? "list-row-expanded" : undefined}>
                      <td data-label="Tipo">{kindLabels[e.kind]}</td>
                      <td
                        data-label="Lado"
                        className={e.side === "BUY" ? "accent" : "negative"}
                      >
                        {e.side === "BUY" ? "Compra" : "Venda"}
                      </td>
                      <td data-label="Candle (UTC)">
                        {utc(e.open_time_ms)}
                        {candleSource && (
                          <div className="muted">{candleSource}</div>
                        )}
                      </td>
                      <td data-label="Ocorrência / disponibilidade (UTC)">
                        {utc(e.occurred_at_ms)}
                      </td>
                      <td data-label="Preço" className="event-history-number">
                        {e.price == null ? "—" : format(e.price)}
                      </td>
                      <td
                        data-label="Quantidade"
                        className="event-history-number"
                      >
                        {e.quantity == null
                          ? "—"
                          : `${format(e.quantity)} ${e.asset ?? ""}`}
                      </td>
                      <td
                        data-label="P&L líquido da venda (USDT)"
                        className={`event-history-number ${sale?.outcome === "profit" ? "accent" : sale?.outcome === "loss" ? "negative" : ""}`}
                      >
                        {sale?.netPnl == null ? "—" : format(sale.netPnl)}
                      </td>
                      <td
                        data-label="Patrimônio após venda (USDT)"
                        className="event-history-number"
                      >
                        {sale?.equityAfter == null
                          ? "—"
                          : format(sale.equityAfter)}
                      </td>
                      <td
                        data-label="Vínculo / motivo"
                        className="event-history-reason"
                      >
                        <div className="event-history-reason-content">
                          <span className="event-history-summary">
                            {e.signal_id && (
                              <span className="muted">{e.signal_id} · </span>
                            )}
                            {summary}
                          </span>
                          <IconButton
                            className="details-toggle"
                            type="button"
                            aria-expanded={open}
                            aria-controls={open ? detailId : undefined}
                            aria-label={`${open ? "Ocultar" : "Ver"} detalhes do evento ${e.id}`}
                            onClick={() =>
                              setExpanded((current) =>
                                current === e.id ? undefined : e.id,
                              )
                            }
                            label={open ? "Ocultar detalhes" : "Ver detalhes"}
                            icon={open ? "collapse" : "expand"}
                          />
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr className="event-history-detail list-detail-row">
                        <td colSpan={9} id={detailId}>
                          <ListDetails
                            headingId={`${detailId}-heading`}
                            title={`Detalhes do evento · ${kindLabels[e.kind]} · ${e.side === "BUY" ? "Compra" : "Venda"}`}
                            subtitle={`${utc(e.open_time_ms)}${candleSource ? ` · ${candleSource}` : ""}`}
                            identifier={e.id}
                          >
                            <p>
                              {details ||
                                "Nenhuma informação adicional disponível."}
                            </p>
                            <dl>
                              {sale && (
                                <>
                                  <div>
                                    <dt>
                                      Custo da quantidade vendida com taxa de
                                      compra (USDT)
                                    </dt>
                                    <dd>
                                      {sale.entryCost == null
                                        ? "—"
                                        : format(sale.entryCost)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Recebimento líquido da venda (USDT)</dt>
                                    <dd>
                                      {sale.netProceeds == null
                                        ? "—"
                                        : format(sale.netProceeds)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Caixa após execução (USDT)</dt>
                                    <dd>
                                      {sale.cashAfter == null
                                        ? "—"
                                        : format(sale.cashAfter)}
                                    </dd>
                                  </div>
                                </>
                              )}
                              <div>
                                <dt>Identificador do evento</dt>
                                <dd>{e.id}</dd>
                              </div>
                              <div>
                                <dt>Vínculo do sinal</dt>
                                <dd>{e.signal_id || "—"}</dd>
                              </div>
                              <div>
                                <dt>Código do motivo</dt>
                                <dd>{e.reason || "—"}</dd>
                              </div>
                              <div>
                                <dt>Sequência</dt>
                                <dd>{e.seq}</dd>
                              </div>
                              <div>
                                <dt>Candle (UTC)</dt>
                                <dd>{utc(e.open_time_ms)}</dd>
                              </div>
                              <div>
                                <dt>Referência gráfica do candle</dt>
                                <dd>
                                  {candleSource ?? "Intervalo indisponível"}
                                </dd>
                              </div>
                              <div>
                                <dt>Ocorrência / disponibilidade (UTC)</dt>
                                <dd>{utc(e.occurred_at_ms)}</dd>
                              </div>
                              {e.valid_open_time_ms != null && (
                                <div>
                                  <dt>Disponível / válida a partir de (UTC)</dt>
                                  <dd>{utc(e.valid_open_time_ms)}</dd>
                                </div>
                              )}
                            </dl>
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
      ) : (
        <Empty>
          {invalidPeriod
            ? "Corrija o período para consultar os eventos."
            : events.length
              ? "Nenhum evento corresponde aos filtros."
              : "Nenhum evento disponível."}
        </Empty>
      )}
      <nav className="event-history-pages" aria-label="Paginação do histórico">
        <IconButton
          type="button"
          disabled={currentPage === 1}
          onClick={() => changePage(1)}
          label="Primeira"
          icon="firstPage"
        />
        <IconButton
          type="button"
          disabled={currentPage === 1}
          onClick={() => changePage(currentPage - 1)}
          label="Anterior"
          icon="previousPage"
        />
        <label>
          Página
          <input
            aria-label="Página do histórico"
            type="number"
            min={1}
            max={pageCount}
            value={currentPage}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isInteger(next) && next >= 1 && next <= pageCount)
                changePage(next);
            }}
          />
          <span>de {pageCount.toLocaleString("pt-BR")}</span>
        </label>
        <IconButton
          type="button"
          disabled={currentPage === pageCount}
          onClick={() => changePage(currentPage + 1)}
          label="Próxima"
          icon="nextPage"
        />
        <IconButton
          type="button"
          disabled={currentPage === pageCount}
          onClick={() => changePage(pageCount)}
          label="Última"
          icon="lastPage"
        />
      </nav>
    </div>
  );
}
