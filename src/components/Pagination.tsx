import { IconButton } from "./IconButton";
import { useEffect, useState } from "react";

export function usePagination<T>(
  items: T[],
  resetKey = "",
  options?: { storageKey: string; ready: boolean },
) {
  const storageKey = options
    ? `candlelab:list-pagination:${options.storageKey}`
    : undefined;
  const ready = options?.ready ?? true;
  const [saved] = useState(() => {
    try {
      const value = storageKey
        ? JSON.parse(sessionStorage.getItem(storageKey) ?? "null")
        : null;
      if (
        value &&
        Number.isSafeInteger(value.page) &&
        value.page >= 1 &&
        [25, 50, 100].includes(value.pageSize) &&
        typeof value.key === "string"
      )
        return value as { key: string; page: number; pageSize: number };
    } catch {
      // Pagination remains available without browser storage.
    }
    return { key: resetKey, page: 1, pageSize: 50 };
  });
  const [pageSize, setPageSize] = useState(saved.pageSize);
  const [position, setPosition] = useState({
    key: saved.key,
    page: saved.page,
  });
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(
    position.key === resetKey ? position.page : 1,
    ready ? pageCount : Infinity,
  );
  if (position.key !== resetKey || position.page !== page)
    setPosition({ key: resetKey, page });
  useEffect(() => {
    if (!storageKey || !ready) return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ key: resetKey, page, pageSize }),
      );
    } catch {
      // Pagination remains available without browser storage.
    }
  }, [storageKey, ready, resetKey, page, pageSize]);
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
      <IconButton
        type="button"
        disabled={p.page === 1}
        onClick={() => p.changePage(1)}
        label="Primeira"
        icon="firstPage"
      />
      <IconButton
        type="button"
        disabled={p.page === 1}
        onClick={() => p.changePage(p.page - 1)}
        label="Anterior"
        icon="previousPage"
      />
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
      <IconButton
        type="button"
        disabled={p.page === p.pageCount}
        onClick={() => p.changePage(p.page + 1)}
        label="Próxima"
        icon="nextPage"
      />
      <IconButton
        type="button"
        disabled={p.page === p.pageCount}
        onClick={() => p.changePage(p.pageCount)}
        label="Última"
        icon="lastPage"
      />
    </nav>
  );
}
