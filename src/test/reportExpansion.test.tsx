import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase, request } from "../api";
import { NewRun } from "../components/NewRun";
import { reportCatalog, reportSeries } from "../mocks/reportCatalog";
import { session, runs } from "../mocks/fixtures";
import { server } from "./setup";
import { selectRunStrategy } from "./helpers/selectRunStrategy";

it("publishes the expanded technical catalog without changing historical versions", async () => {
  const result = await request<{ items: { id: string }[] }>("/indicators");
  expect(result.items).toHaveLength(137);
  expect(result.items.map((i) => i.id)).toEqual(
    expect.arrayContaining([
      "EMA@1",
      "EMA@2",
      "MACD@1",
      "MACD@2",
      "SUPERTREND@1",
      "STOCHASTIC@1",
    ]),
  );
  expect(reportCatalog).toHaveLength(25);
  expect(reportSeries["TV_MACD@1"].macd_histogram).toMatchObject({
    pane: "macd",
    style: "histogram",
  });
  expect(reportSeries["TV_STOCHASTIC_SLOW@1"].stoch_k.bounds).toEqual([0, 100]);
});

it("selects and configures the report stochastic from its schema", async () => {
  let body: Record<string, unknown> | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(
        { ...runs[0], ...body, id: "report-stoch" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("TV_STOCHASTIC_SLOW@1");
  const warmup = screen.getByLabelText("Aquecimento (candles)", {
    exact: false,
  });
  expect(warmup).toHaveValue("240");
  await userEvent.clear(warmup);
  await userEvent.type(warmup, "0");
  expect(
    screen.getByLabelText("Suavização de K", { exact: false }),
  ).toHaveValue("3");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    strategy_id: "TV_STOCHASTIC_SLOW@1",
    parameters: {
      warmup_bars: 0,
      period: 14,
      smooth_k: 3,
      smooth_d: 3,
      oversold: "20",
      overbought: "80",
    },
  });
});

it("configura orçamento, proteção e encerramento da estratégia Greedy", async () => {
  let body: Record<string, unknown> | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(
        { ...runs[0], ...body, id: "greedy-risk" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("TV_GREEDY@1");
  expect(
    screen.getByLabelText("Caixa inicial por adição (%)", { exact: false }),
  ).toHaveValue("10");
  expect(
    screen.getByLabelText("Distância do stop (ticks)", { exact: false }),
  ).toHaveValue("10");
  await userEvent.selectOptions(
    screen.getByLabelText("Posição no fim da amostra", { exact: false }),
    "liquidate",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    strategy_id: "TV_GREEDY@1",
    parameters: {
      entry_budget_pct: "10",
      max_entries: 100,
      max_daily_fills: 5,
      slippage_bps: "5",
      min_notional: "5",
      end_policy: "liquidate",
    },
  });
});
