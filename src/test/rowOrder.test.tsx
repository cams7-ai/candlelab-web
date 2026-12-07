import {
  fireEvent,
  render,
  screen,
  within,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import {
  RowDragHandle,
  SortableHeader,
  useTableSort,
} from "../components/SortableHeader";

const records = [
  { id: "a", name: "Alpha" },
  { id: "b", name: "Beta" },
  { id: "c", name: "Charlie" },
];
function Table({ scope = "test", items = records, newItemsFirst = false }) {
  const sorting = useTableSort(
    items,
    { name: (item) => item.name },
    undefined,
    undefined,
    { storageKey: scope, getId: (item) => item.id, newItemsFirst },
  );
  return (
    <table>
      <thead>
        <tr>
          <SortableHeader {...sorting.header("name")}>Nome</SortableHeader>
        </tr>
      </thead>
      <tbody>
        {sorting.items.map((item) => (
          <tr key={item.id} {...sorting.rowProps(item.id)}>
            <td>
              <RowDragHandle {...sorting.handleProps(item.id)} />
              {item.name}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
const rows = () => screen.getAllByRole("row").slice(1);
const names = () => rows().map((row) => row.textContent?.replace("⠿", ""));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("arrasta nos dois sentidos, preserva a ordem ao reabrir e permite ordenar pela coluna", () => {
  const { unmount } = render(<Table />);
  const dataTransfer = {
    setData() {},
    setDragImage() {},
    effectAllowed: "",
    dropEffect: "",
  };
  fireEvent.dragStart(within(rows()[2]).getByRole("button"), { dataTransfer });
  fireEvent.dragOver(rows()[0], { dataTransfer });
  fireEvent.drop(rows()[0], { dataTransfer });
  expect(names()).toEqual(["Charlie", "Alpha", "Beta"]);
  fireEvent.dragStart(within(rows()[0]).getByRole("button"), { dataTransfer });
  fireEvent.drop(rows()[1], { dataTransfer });
  expect(names()).toEqual(["Alpha", "Charlie", "Beta"]);
  unmount();
  render(<Table />);
  expect(names()).toEqual(["Alpha", "Charlie", "Beta"]);
  fireEvent.click(screen.getByRole("button", { name: "Nome" }));
  expect(names()).toEqual(["Alpha", "Beta", "Charlie"]);
});

it("reordena pelo teclado, mantém registros ocultos e isola a ordem entre listas", () => {
  const view = render(<Table />);
  fireEvent.keyDown(within(rows()[1]).getByRole("button"), {
    key: "ArrowUp",
    altKey: true,
  });
  expect(names()).toEqual(["Beta", "Alpha", "Charlie"]);
  view.rerender(<Table items={[records[0], records[2]]} />);
  fireEvent.keyDown(within(rows()[1]).getByRole("button"), {
    key: "ArrowUp",
    altKey: true,
  });
  view.rerender(<Table />);
  expect(names()).toEqual(["Beta", "Charlie", "Alpha"]);
  view.rerender(<Table scope="other" />);
  expect(names()).toEqual(["Alpha", "Beta", "Charlie"]);
});

it("insere novos registros no topo preservando a ordem manual e a ordenação por coluna", () => {
  const view = render(<Table newItemsFirst />);
  fireEvent.keyDown(within(rows()[1]).getByRole("button"), {
    key: "ArrowUp",
    altKey: true,
  });
  expect(names()).toEqual(["Beta", "Alpha", "Charlie"]);
  const items = [
    { id: "d", name: "Delta" },
    { id: "e", name: "Echo" },
    ...records,
  ];
  view.rerender(<Table items={items} newItemsFirst />);
  expect(names()).toEqual(["Delta", "Echo", "Beta", "Alpha", "Charlie"]);
  view.unmount();
  render(<Table items={items} newItemsFirst />);
  expect(names()).toEqual(["Delta", "Echo", "Beta", "Alpha", "Charlie"]);
  fireEvent.click(screen.getByRole("button", { name: "Nome" }));
  expect(names()).toEqual(["Alpha", "Beta", "Charlie", "Delta", "Echo"]);
});
