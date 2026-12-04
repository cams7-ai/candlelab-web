import { useState } from "react";

export function usePagination<T>(items: T[], resetKey = "") {
  const [pageSize, setPageSize] = useState(50);
  const [position, setPosition] = useState({ key: resetKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(
    position.key === resetKey ? position.page : 1,
    pageCount,
  );
  if (position.key !== resetKey || position.page !== page)
    setPosition({ key: resetKey, page });
  const offset = (page - 1) * pageSize;
  return {
    visible: items.slice(offset, offset + pageSize),
    page,
    pageCount,
    pageSize,
    offset,
    total: items.length,
    changePage: (next: number) => {
      if (Number.isInteger(next) && next >= 1 && next <= pageCount)
        setPosition({ key: resetKey, page: next });
    },
    changePageSize: (size: number) => {
      setPageSize(size);
      setPosition({ key: resetKey, page: 1 });
    },
  };
}

type PaginationState = ReturnType<typeof usePagination>;
type PaginationProps = { pagination: PaginationState; label: string };

export function PaginationSummary({
  pagination: p,
  label,
  noun,
  total = p.total,
}: PaginationProps & { noun: string; total?: number }) {
  const number = (value: number) => value.toLocaleString("pt-BR");
  return (
    <div className="event-history-pagination">
      <p role="status">
        {p.total
          ? `${number(p.offset + 1)}–${number(Math.min(p.offset + p.pageSize, p.total))} de ${number(p.total)} ${noun}`
          : `0 ${noun}`}
        {total !== p.total ? ` · ${number(total)} no total` : ""}
      </p>
      <label>
        Linhas por página
        <select
          aria-label={`Linhas por página: ${label}`}
          value={p.pageSize}
          onChange={(e) => p.changePageSize(Number(e.target.value))}
        >
          {[25, 50, 100].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function Pagination({ pagination: p, label }: PaginationProps) {
  return (
    <nav className="event-history-pages" aria-label={`Paginação: ${label}`}>
      <button
        type="button"
        disabled={p.page === 1}
        onClick={() => p.changePage(1)}
      >
        Primeira
      </button>
      <button
        type="button"
        disabled={p.page === 1}
        onClick={() => p.changePage(p.page - 1)}
      >
        Anterior
      </button>
      <label>
        Página
        <input
          aria-label={`Página: ${label}`}
          type="number"
          min={1}
          max={p.pageCount}
          value={p.page}
          onChange={(e) => p.changePage(Number(e.target.value))}
        />
        <span>de {p.pageCount.toLocaleString("pt-BR")}</span>
      </label>
      <button
        type="button"
        disabled={p.page === p.pageCount}
        onClick={() => p.changePage(p.page + 1)}
      >
        Próxima
      </button>
      <button
        type="button"
        disabled={p.page === p.pageCount}
        onClick={() => p.changePage(p.pageCount)}
      >
        Última
      </button>
    </nav>
  );
}
