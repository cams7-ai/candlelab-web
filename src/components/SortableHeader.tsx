import { useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, DragEvent, KeyboardEvent } from "react";
import { Icon } from "./Icon";

const collator = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
type SortValue = string | number | null | undefined;

export function useTableSort<T, K extends string>(
  items: T[],
  columns: Record<K, (item: T) => SortValue>,
  initialSort?: { column: NoInfer<K>; descending: boolean },
  tieBreaker?: (a: T, b: T, column: K) => number,
  reorder?: {
    storageKey: string;
    getId: (item: T) => string;
    persistSort?: boolean;
    newItemsFirst?: boolean;
  },
) {
  const sortStorageKey = reorder?.persistSort
    ? `candlelab:list-sort:${reorder.storageKey}`
    : undefined;
  const [sort, setSort] = useState(() => {
    if (sortStorageKey) {
      try {
        const saved = JSON.parse(
          sessionStorage.getItem(sortStorageKey) ?? "null",
        );
        if (
          saved &&
          Object.hasOwn(columns, saved.column) &&
          typeof saved.descending === "boolean"
        )
          return {
            column: saved.column as K,
            descending: saved.descending as boolean,
          };
      } catch {
        // Sorting remains available without browser storage.
      }
    }
    return initialSort;
  });
  useEffect(() => {
    if (!sortStorageKey) return;
    try {
      if (sort) sessionStorage.setItem(sortStorageKey, JSON.stringify(sort));
      else sessionStorage.removeItem(sortStorageKey);
    } catch {
      // Sorting remains available without browser storage.
    }
  }, [sortStorageKey, sort]);
  const storageKey = reorder ? `candlelab:row-order:${reorder.storageKey}` : "";
  const readOrder = (): string[] => {
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem(storageKey) ?? "[]",
      );
      return Array.isArray(value) && value.every((id) => typeof id === "string")
        ? value
        : [];
    } catch {
      return [];
    }
  };
  const [manual, setManual] = useState(() => ({
    key: storageKey,
    ids: readOrder(),
  }));
  const order = manual.key === storageKey ? manual.ids : readOrder();
  const dragged = useRef<string>();
  const [dropTarget, setDropTarget] = useState<string>();
  let sorted = sort
    ? [...items].sort((a, b) => {
        const left = columns[sort.column](a);
        const right = columns[sort.column](b);
        // Missing values stay last in either direction.
        if (left == null) return right == null ? 0 : 1;
        if (right == null) return -1;
        const primary =
          typeof left === "number" && typeof right === "number"
            ? left - right
            : collator.compare(String(left), String(right));
        const order = primary || tieBreaker?.(a, b, sort.column) || 0;
        return sort.descending ? -order : order;
      })
    : items;
  if (!sort && reorder && order.length) {
    const rank = new Map(order.map((id, index) => [id, index]));
    sorted = [...items].sort(
      (a, b) =>
        (rank.get(reorder.getId(a)) ??
          (reorder.newItemsFirst ? -1 : Infinity)) -
        (rank.get(reorder.getId(b)) ?? (reorder.newItemsFirst ? -1 : Infinity)),
    );
  }
  const move = (source: string, target: string) => {
    if (!reorder || source === target) return;
    const ids = sorted.map(reorder.getId);
    const from = ids.indexOf(source);
    const to = ids.indexOf(target);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, source);
    // Preserve the positions of rows hidden by a search or filter.
    const visible = new Set(ids);
    let index = 0;
    const saved = order.map((id) => (visible.has(id) ? ids[index++] : id));
    saved.push(...ids.slice(index));
    setManual({ key: storageKey, ids: saved });
    setSort(undefined);
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      /* Ordering still works without storage. */
    }
  };
  return {
    sort,
    setSort,
    items: sorted,
    resetKey: JSON.stringify(sort),
    rowProps: (id: string) => ({
      "data-drop-target": dropTarget === id ? "true" : undefined,
      onDragOver: (event: DragEvent<HTMLTableRowElement>) => {
        if (!dragged.current) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropTarget(id);
      },
      onDrop: (event: DragEvent<HTMLTableRowElement>) => {
        if (!dragged.current) return;
        event.preventDefault();
        move(dragged.current, id);
        dragged.current = undefined;
        setDropTarget(undefined);
      },
    }),
    handleProps: (id: string) => ({
      draggable: true,
      onDragStart: (event: DragEvent<HTMLButtonElement>) => {
        dragged.current = id;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
        const row = event.currentTarget.closest("tr");
        if (row) event.dataTransfer.setDragImage(row, 20, 20);
      },
      onDragEnd: () => {
        dragged.current = undefined;
        setDropTarget(undefined);
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (
          !reorder ||
          !event.altKey ||
          !["ArrowUp", "ArrowDown"].includes(event.key)
        )
          return;
        event.preventDefault();
        const index = sorted.findIndex((item) => reorder.getId(item) === id);
        const target = sorted[index + (event.key === "ArrowUp" ? -1 : 1)];
        if (target) move(id, reorder.getId(target));
      },
    }),
    header: (column: K) => ({
      direction:
        sort?.column === column
          ? sort.descending
            ? ("descending" as const)
            : ("ascending" as const)
          : ("none" as const),
      onSort: () =>
        setSort({
          column,
          descending: sort?.column === column && !sort.descending,
        }),
    }),
  };
}

export function RowDragHandle(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      type="button"
      className="row-drag-handle"
      aria-label="Mover linha"
      title="Arraste para mover a linha. Pelo teclado: Alt + seta para cima ou para baixo."
    >
      <svg
        aria-hidden="true"
        width="14"
        height="18"
        viewBox="0 0 14 18"
        fill="currentColor"
      >
        {[4, 9, 14].flatMap((cy) =>
          [4, 10].map((cx) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.5" />
          )),
        )}
      </svg>
    </button>
  );
}

export function SortableHeader({
  children,
  direction,
  onSort,
  className,
}: {
  children: string;
  direction: "none" | "ascending" | "descending";
  onSort: () => void;
  className?: string;
}) {
  return (
    <th scope="col" aria-sort={direction} className={className}>
      <button
        type="button"
        className="sortable-header"
        title={`Ordenar por ${children}: ${direction === "ascending" ? "decrescente" : "crescente"}`}
        onClick={onSort}
      >
        {children}
        <Icon
          name={
            direction === "none"
              ? "sort"
              : direction === "ascending"
                ? "sortAscending"
                : "sortDescending"
          }
        />
      </button>
    </th>
  );
}
