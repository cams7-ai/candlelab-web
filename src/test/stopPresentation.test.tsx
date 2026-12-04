import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { eventDetails } from "../eventPresentation";
import { buildRunPdf } from "../runPdf";
import { SessionDetail } from "../components/SessionDetail";
import { apiBase, request } from "../api";
import { runs, dataset, session } from "../mocks/fixtures";
import { server } from "./setup";
import type { TradeEvent, Strategy } from "../types";

vi.mock("../components/Chart", () => ({ Chart: () => <div /> }));
const event: TradeEvent = {
  id: "stop-fill",
  seq: 1,
  kind: "fill",
  side: "BUY",
  open_time_ms: 120000,
  occurred_at_ms: 179999,
  price: "100.125",
  quantity: "1",
  order_type: "STOP_NEXT_BAR@1",
  trigger_price: "100.125",
  opposing_trigger_price: "90",
  valid_open_time_ms: 120000,
  time_resolution: "INTRABAR_UNKNOWN",
};

it("preserves historical event text and explains stop uncertainty in history", async () => {
  expect(
    eventDetails({
      ...event,
      order_type: undefined,
      trigger_price: undefined,
      time_resolution: undefined,
      signal_id: "s1",
      reason: "NO_FUTURE_OPEN",
    }),
  ).toEqual(["s1", "NO_FUTURE_OPEN"]);
  const run = {
    ...runs[0],
    id: "stop-history",
    strategy_id: "TV_CHANNEL_BREAKOUT@1",
  };
  server.use(
    http.get(apiBase + "/runs/stop-history", () => HttpResponse.json(run)),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [run], next_cursor: null }),
    ),
    http.get(apiBase + "/runs/stop-history/series", ({ request }) =>
      HttpResponse.json({
        items:
          new URL(request.url).searchParams.get("kind") === "events"
            ? [event]
            : [],
        next_cursor: null,
      }),
    ),
  );
  render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Ver detalhes do evento stop-fill",
    }),
  );
  const note = await screen.findByText(/horário exato indisponível/);
  expect(note).toHaveTextContent("Ordem stop: gatilho 100,125");
  expect(note).toHaveTextContent("Gatilho oposto 90");
  expect(note).toHaveTextContent("Válida para 1970-01-01 00:02:00 UTC");
});

it("keeps trigger and unknown intrabar time in the exported PDF", () => {
  const doc = buildRunPdf({
    session,
    dataset,
    run: runs[0],
    strategyName: "Canal stop",
    candles: [],
    equity: [],
    events: [event],
  });
  const text = doc.internal.pages.flat().join("\n");
  expect(text).toContain("Ordem stop");
  expect(text).toContain("100,125");
  expect(text).toContain("indisponível");
  expect(text).toContain("fechamento");
});

it("publishes stop strategies for direct runs without offering vote composition", async () => {
  const result = await request<{ items: Strategy[] }>("/strategies");
  const stop = result.items.find((s) => s.id === "TV_CHANNEL_BREAKOUT@1")!;
  expect(stop).toBeTruthy();
  expect(stop.combinable).toBe(false);
  expect(stop.defaults).toMatchObject({
    lookback: 5,
    tick: "0.01",
    warmup_bars: 240,
  });
  expect(
    eventDetails({
      ...event,
      kind: "skipped",
      reason: "STOP_NOT_TOUCHED",
      time_resolution: undefined,
    }).join(" "),
  ).toContain("Gatilho stop não alcançado");
});

it("apresenta os tipos e resoluções do motor uniforme sem inventar precisão temporal", () => {
  expect(
    eventDetails({
      ...event,
      order_type: "MARKET",
      time_resolution: "BAR",
      execution_bar_open_time_ms: 120000,
    }).join(" "),
  ).toContain("Ordem a mercado");
  for (const order_type of [
    "MARKET",
    "MARKET_CLOSE",
    "STOP",
    "LIMIT",
    "PROTECTIVE_STOP",
    "TAKE_PROFIT",
  ] as const) {
    const text = eventDetails({
      ...event,
      order_type,
      time_resolution: "1m",
    }).join(" ");
    expect(text).not.toContain("undefined");
    expect(text).toContain("Resolução de execução: candles de 1 minuto.");
    expect(text).not.toContain("Execução na abertura.");
  }
  const text = eventDetails({
    ...event,
    order_type: "MARKET",
    time_resolution: "BAR",
    execution_bar_open_time_ms: 120000,
  }).join(" ");
  expect(text).toContain("Resolução de execução: candle do conjunto de dados.");
  expect(text).toContain("Candle de execução: 1970-01-01 00:02:00 UTC.");
});

it("explica a liquidação final do motor uniforme no histórico e no PDF", () => {
  const closing: TradeEvent = {
    ...event,
    order_type: "MARKET_CLOSE",
    reason: "END_LIQUIDATION",
    time_resolution: "CLOSE",
  };
  const text = eventDetails(closing).join(" ");
  expect(text).toContain("Ordem a mercado no fechamento final");
  expect(text).toContain("Liquidação no fechamento final");
  expect(text).toContain("Execução no fechamento.");
  expect(text).not.toContain("undefined");
  const pdf = buildRunPdf({
    session,
    dataset,
    run: runs[0],
    strategyName: "Bar up/down",
    candles: [],
    equity: [],
    events: [closing],
  });
  expect(pdf.internal.pages.flat().join("\n")).toContain("fechamento final");
});
