import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { EventHistory } from "../components/EventHistory";
import type { TradeEvent } from "../types";

const start = Date.UTC(2026, 9, 1);
const events: TradeEvent[] = Array.from({ length: 123 }, (_, index) => ({
  id: `event-${index}`,
  seq: index,
  kind: index % 3 === 0 ? "signal" : index % 3 === 1 ? "fill" : "skipped",
  side: index % 2 === 0 ? "BUY" : "SELL",
  open_time_ms: start + index * 3600000,
  occurred_at_ms: start + index * 3600000 + 3599999,
  signal_id: `signal-${Math.floor(index / 3)}`,
  reason: index === 122 ? "DAILY_LOSS_BLOCK" : undefined,
  price: index % 3 === 1 ? "100.25" : undefined,
}));
const history = () => within(screen.getByRole("table"));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("bounds rendered rows, navigates all pages and preserves complete event details", () => {
  render(<EventHistory events={[...events].reverse()} />);
  expect(history().getAllByRole("row")).toHaveLength(51);
  expect(screen.getByRole("status")).toHaveTextContent("1–50 de 123 eventos");
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Última" }));
  expect(history().getAllByRole("row")).toHaveLength(24);
  expect(screen.getByRole("status")).toHaveTextContent(
    "101–123 de 123 eventos",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Ver detalhes do evento event-122" }),
  );
  expect(
    screen.getByText("Código do motivo").nextElementSibling,
  ).toHaveTextContent("DAILY_LOSS_BLOCK");
  expect(
    screen.getByText("Identificador do evento").nextElementSibling,
  ).toHaveTextContent("event-122");
  const sourceRow = screen
    .getByRole("button", { name: "Ocultar detalhes do evento event-122" })
    .closest("tr")!;
  expect(sourceRow).toHaveClass("list-row-expanded");
  const detailRow = sourceRow.nextElementSibling!;
  expect(detailRow).toHaveClass("list-detail-row");
  expect(
    within(detailRow as HTMLElement).getByRole("region", {
      name: /^Detalhes do evento/,
    }),
  ).toHaveTextContent("ID event-122");
  fireEvent.click(
    screen.getByRole("button", { name: "Ver detalhes do evento event-121" }),
  );
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento event-122" }),
  ).toHaveAttribute("aria-expanded", "false");
  expect(sourceRow).not.toHaveClass("list-row-expanded");
  expect(
    screen.getByText("Identificador do evento").nextElementSibling,
  ).toHaveTextContent("event-121");
  expect(history().getAllByRole("row")).toHaveLength(25);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Ocultar detalhes do evento event-121",
    }),
  );
  expect(screen.queryByText("Identificador do evento")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Primeira" }));
  expect(screen.queryByText("Código do motivo")).not.toBeInTheDocument();
  change("Linhas por página", "25");
  expect(history().getAllByRole("row")).toHaveLength(26);
  change("Página do histórico", "5");
  expect(screen.getByRole("status")).toHaveTextContent("101–123");
  change("Ordem dos eventos", "desc");
  expect(screen.getByRole("status")).toHaveTextContent("1–25");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-122");
});

it("combines filters and searches hidden details within the chosen UTC period", () => {
  render(<EventHistory events={events} />);
  change("Tipo de evento", "fill");
  change("Lado", "SELL");
  change("Ocorrência de (UTC)", "2026-10-01T00:00:00");
  change("Ocorrência até (UTC)", "2026-10-01T00:00:00");
  change("Ocorrência até (UTC)", "2026-10-01T23:59:59");
  expect(screen.getByRole("status")).toHaveTextContent(
    "1–4 de 4 eventos · 123 no total",
  );
  fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
  change("Buscar no histórico", "bloqueadas pelo limite de perda diaria");
  expect(screen.getByRole("status")).toHaveTextContent("1–1 de 1 eventos");
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento event-122" }),
  ).toBeInTheDocument();
  change("Buscar no histórico", "event-23");
  change("Ocorrência até (UTC)", "2026-10-01T00:00:00");
  change("Ocorrência até (UTC)", "2026-10-01T23:59:59");
  expect(screen.getByRole("status")).toHaveTextContent("1–1 de 1 eventos");
  change("Ocorrência de (UTC)", "2026-10-02T00:00:00");
  expect(screen.getByRole("alert")).toHaveTextContent(
    "A data e hora iniciais devem ser anteriores ou iguais às finais",
  );
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
  change("Buscar no histórico", "missing-event");
  expect(
    screen.getByText("Nenhum evento corresponde aos filtros."),
  ).toBeInTheDocument();
});

it("shows an empty history with disabled pagination", () => {
  render(<EventHistory events={[]} />);
  expect(screen.getByText("Nenhum evento disponível.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Próxima" })).toBeDisabled();
});

it("uses integrated calendars with seconds and compares timestamps in UTC", () => {
  const preciseEvents: TradeEvent[] = [0, 45295000, 45295999, 45296000].map(
    (offset, index) => ({
      ...events[0],
      id: `precise-${index}`,
      seq: index,
      open_time_ms: start,
      occurred_at_ms: start + offset,
    }),
  );
  render(<EventHistory events={preciseEvents} />);
  expect(screen.getByLabelText("Ocorrência de (UTC)")).toHaveAttribute(
    "type",
    "datetime-local",
  );
  expect(screen.getByLabelText("Ocorrência até (UTC)")).toHaveAttribute(
    "step",
    "1",
  );
  expect(screen.queryByLabelText("Hora inicial (UTC)")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Hora final (UTC)")).not.toBeInTheDocument();
  change("Ocorrência de (UTC)", "2026-10-01T00:00:00");
  change("Ocorrência até (UTC)", "2026-10-01T00:00:00");
  expect(screen.getByRole("status")).toHaveTextContent("1–1 de 1 eventos");
  change("Ocorrência até (UTC)", "2026-10-01T12:34:55");
  change("Ocorrência de (UTC)", "2026-10-01T12:34:55");
  expect(screen.getByRole("status")).toHaveTextContent("1–2 de 2 eventos");
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento precise-1" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento precise-2" }),
  ).toBeInTheDocument();
  change("Ocorrência de (UTC)", "2026-10-01T12:34:56");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  change("Ocorrência de (UTC)", "");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect(screen.getByRole("status")).toHaveTextContent("1–4 de 4 eventos");
});

it("mantém o resultado financeiro completo ao filtrar apenas vendas e inverter a ordem", () => {
  const fills: TradeEvent[] = [
    {
      ...events[0],
      id: "buy",
      seq: 1,
      kind: "fill",
      side: "BUY",
      price: "100",
      quantity: "2",
      fee: "0.2",
    },
    {
      ...events[1],
      id: "sell",
      seq: 2,
      kind: "fill",
      side: "SELL",
      price: "110",
      quantity: "2",
      fee: "0.22",
    },
  ];
  render(<EventHistory events={fills} initialCash="1000" />);
  change("Lado", "SELL");
  change("Ordem dos eventos", "desc");
  const row = history().getAllByRole("row")[1];
  expect(within(row).getByText("19,58")).toHaveClass("accent");
  expect(within(row).getByText("1019,58")).toBeInTheDocument();
  fireEvent.click(within(row).getByRole("button"));
  expect(
    screen.getByText("Custo da quantidade vendida com taxa de compra (USDT)")
      .nextElementSibling,
  ).toHaveTextContent("200,2");
  expect(
    screen.getByText("Recebimento líquido da venda (USDT)").nextElementSibling,
  ).toHaveTextContent("219,78");
  expect(
    screen.getByText("Caixa após execução (USDT)").nextElementSibling,
  ).toHaveTextContent("1019,58");
});

it("sorts all filtered events before paging and keeps occurrence order controls in sync", () => {
  const source = events.map((event, index) => ({
    ...event,
    price: String(index === 122 ? 2 : 100 + index),
  }));
  const before = JSON.stringify(source);
  render(<EventHistory events={source} />);
  fireEvent.click(screen.getByRole("button", { name: "Última" }));
  fireEvent.click(history().getByRole("button", { name: "Preço" }));
  expect(screen.getByRole("status")).toHaveTextContent("1–50");
  expect(
    history().getByRole("columnheader", { name: "Preço" }),
  ).toHaveAttribute("aria-sort", "ascending");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-122");
  expect(screen.getByLabelText("Ordem dos eventos")).toHaveValue("column");
  fireEvent.click(history().getByRole("button", { name: "Preço" }));
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-121");
  change("Buscar no histórico", "event-122");
  expect(history().getAllByRole("row")).toHaveLength(2);
  change("Buscar no histórico", "");
  change("Ordem dos eventos", "asc");
  expect(
    history().getByRole("columnheader", {
      name: "Ocorrência / disponibilidade (UTC)",
    }),
  ).toHaveAttribute("aria-sort", "ascending");
  expect(
    history().getByRole("columnheader", { name: "Preço" }),
  ).toHaveAttribute("aria-sort", "none");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-0");
  expect(JSON.stringify(source)).toBe(before);
});

it("uses sequence to break occurrence ties in both directions", () => {
  render(
    <EventHistory
      events={[2, 0, 1].map((seq) => ({ ...events[0], id: `tie-${seq}`, seq }))}
    />,
  );
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento tie-0");
  change("Ordem dos eventos", "desc");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento tie-2");
});

it("inicia por candle crescente e permite ordenar e filtrar pela ocorrência", () => {
  const minute = 60_000;
  const source: TradeEvent[] = [
    {
      ...events[0],
      id: "signal-buy",
      seq: 1,
      kind: "signal",
      open_time_ms: start + 10 * minute,
      occurred_at_ms: start + 15 * minute - 1,
    },
    {
      ...events[0],
      id: "fill-buy",
      seq: 2,
      kind: "fill",
      open_time_ms: start,
      occurred_at_ms: start + 15 * minute,
      signal_id: "signal-buy",
    },
    {
      ...events[0],
      id: "signal-sell",
      seq: 3,
      kind: "signal",
      side: "SELL",
      open_time_ms: start + 15 * minute,
      occurred_at_ms: start + 20 * minute - 1,
    },
    {
      ...events[0],
      id: "fill-sell",
      seq: 4,
      kind: "fill",
      side: "SELL",
      open_time_ms: start,
      occurred_at_ms: start + 20 * minute,
      signal_id: "signal-sell",
    },
    {
      ...events[0],
      id: "signal-blocked",
      seq: 5,
      kind: "signal",
      open_time_ms: start + 20 * minute,
      occurred_at_ms: start + 25 * minute - 1,
    },
    {
      ...events[0],
      id: "skipped",
      seq: 6,
      kind: "skipped",
      open_time_ms: start,
      occurred_at_ms: start + 25 * minute,
      signal_id: "signal-blocked",
      reason: "DAILY_LOSS_BLOCK",
    },
  ];
  const before = JSON.stringify(source);
  render(
    <EventHistory
      events={[...source].reverse()}
      primaryInterval="1h"
      secondaryInterval="5m"
    />,
  );
  const ids = () =>
    history()
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getByRole("button").getAttribute("aria-label"));
  expect(
    history().getByRole("columnheader", { name: "Candle (UTC)" }),
  ).toHaveAttribute("aria-sort", "ascending");
  expect(ids()).toEqual(
    [source[1], source[3], source[5], source[0], source[2], source[4]].map(
      (event) => `Ver detalhes do evento ${event.id}`,
    ),
  );
  fireEvent.click(
    history().getByRole("button", {
      name: "Ocorrência / disponibilidade (UTC)",
    }),
  );
  expect(ids()).toEqual(
    source.map((event) => `Ver detalhes do evento ${event.id}`),
  );
  expect(screen.getAllByText("Secundário · 5m")).toHaveLength(3);
  expect(screen.getAllByText("Principal · 1h")).toHaveLength(3);
  change("Ocorrência de (UTC)", "2026-10-01T00:10:00");
  change("Ocorrência até (UTC)", "2026-10-01T00:20:00");
  expect(ids()).toEqual(
    source.slice(0, 4).map((event) => `Ver detalhes do evento ${event.id}`),
  );
  fireEvent.click(history().getByRole("button", { name: "Candle (UTC)" }));
  expect(screen.getByRole("status")).toHaveTextContent("1–4 de 4 eventos");
  change("Ordem dos eventos", "asc");
  expect(ids()[0]).toBe("Ver detalhes do evento signal-buy");
  expect(JSON.stringify(source)).toBe(before);
});

it("identifica apenas candles principais quando o processamento não usa secundários", () => {
  render(<EventHistory events={events.slice(0, 3)} primaryInterval="1h" />);
  expect(screen.getAllByText("Principal · 1h")).toHaveLength(3);
  expect(screen.queryByText(/Secundário ·/)).not.toBeInTheDocument();
});
