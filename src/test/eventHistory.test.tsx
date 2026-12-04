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
  fireEvent.click(screen.getByRole("button", { name: "Primeira" }));
  expect(screen.queryByText("Código do motivo")).not.toBeInTheDocument();
  change("Linhas por página", "25");
  expect(history().getAllByRole("row")).toHaveLength(26);
  change("Página do histórico", "5");
  expect(screen.getByRole("status")).toHaveTextContent("101–123");
  change("Ordem dos candles", "desc");
  expect(screen.getByRole("status")).toHaveTextContent("1–25");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-122");
});

it("combines filters and searches hidden details within the chosen UTC period", () => {
  render(<EventHistory events={events} />);
  change("Tipo de evento", "fill");
  change("Lado", "SELL");
  change("Candle de (UTC)", "2026-10-01T00:00:00");
  change("Candle até (UTC)", "2026-10-01T00:00:00");
  change("Candle até (UTC)", "2026-10-01T23:59:59");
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
  change("Candle até (UTC)", "2026-10-01T00:00:00");
  change("Candle até (UTC)", "2026-10-01T23:59:59");
  expect(screen.getByRole("status")).toHaveTextContent("1–1 de 1 eventos");
  change("Candle de (UTC)", "2026-10-02T00:00:00");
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
      open_time_ms: start + offset,
    }),
  );
  render(<EventHistory events={preciseEvents} />);
  expect(screen.getByLabelText("Candle de (UTC)")).toHaveAttribute(
    "type",
    "datetime-local",
  );
  expect(screen.getByLabelText("Candle até (UTC)")).toHaveAttribute(
    "step",
    "1",
  );
  expect(screen.queryByLabelText("Hora inicial (UTC)")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Hora final (UTC)")).not.toBeInTheDocument();
  change("Candle de (UTC)", "2026-10-01T00:00:00");
  change("Candle até (UTC)", "2026-10-01T00:00:00");
  expect(screen.getByRole("status")).toHaveTextContent("1–1 de 1 eventos");
  change("Candle até (UTC)", "2026-10-01T12:34:55");
  change("Candle de (UTC)", "2026-10-01T12:34:55");
  expect(screen.getByRole("status")).toHaveTextContent("1–2 de 2 eventos");
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento precise-1" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Ver detalhes do evento precise-2" }),
  ).toBeInTheDocument();
  change("Candle de (UTC)", "2026-10-01T12:34:56");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  change("Candle de (UTC)", "");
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
  change("Ordem dos candles", "desc");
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

it("sorts all filtered events before paging and keeps candle order controls in sync", () => {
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
  expect(screen.getByLabelText("Ordem dos candles")).toHaveValue("column");
  fireEvent.click(history().getByRole("button", { name: "Preço" }));
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-121");
  change("Buscar no histórico", "event-122");
  expect(history().getAllByRole("row")).toHaveLength(2);
  change("Buscar no histórico", "");
  change("Ordem dos candles", "asc");
  expect(
    history().getByRole("columnheader", { name: "Candle (UTC)" }),
  ).toHaveAttribute("aria-sort", "ascending");
  expect(
    history().getByRole("columnheader", { name: "Preço" }),
  ).toHaveAttribute("aria-sort", "none");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento event-0");
  expect(JSON.stringify(source)).toBe(before);
});

it("uses sequence to break candle ties in both directions", () => {
  render(
    <EventHistory
      events={[2, 0, 1].map((seq) => ({ ...events[0], id: `tie-${seq}`, seq }))}
    />,
  );
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento tie-0");
  change("Ordem dos candles", "desc");
  expect(
    within(history().getAllByRole("row")[1]).getByRole("button"),
  ).toHaveAccessibleName("Ver detalhes do evento tie-2");
});
