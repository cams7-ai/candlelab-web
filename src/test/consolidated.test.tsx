import { selectIndicator } from "./helpers/selectIndicator";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { NewRun } from "../components/NewRun";
import { runs, session, dataset, candles } from "../mocks/fixtures";
import { server } from "./setup";
import { apiBase } from "../api";
import { periodBoxes } from "../periodBoxes";
import { reportScene } from "../reportScene";
import { volumeCandleGroups } from "../volumeCandles";

it("envia o contrato comum explicitamente e mantém os parâmetros da estratégia", async () => {
  let body: Record<string, unknown> | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Usar contrato comum de execução Spot",
    }),
  );
  fireEvent.change(screen.getByLabelText("Slippage comum (bps)"), {
    target: { value: "7" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() =>
    expect(body?.execution).toMatchObject({
      contract: "UNIFORM_SPOT@1",
      slippage_bps: "7",
      end_policy: "liquidate",
    }),
  );
  expect(body?.parameters).toBeDefined();
});
it.each([1, 2])(
  "abre a primeira sessão após criar %i sessão(ões) trimestral(is)",
  async (count) => {
    const navigate = vi.fn();
    server.use(
      http.post(apiBase + "/sessions/:id/quarterly-runs", () =>
        HttpResponse.json(
          {
            items: Array.from({ length: count }, (_, index) => ({
              quarter: `2026-Q${index + 1}`,
              partial: true,
              session_id: `q${index + 1}`,
              run: { id: `r${index + 1}` },
            })),
          },
          { status: 202 },
        ),
      ),
    );
    render(<NewRun id={session.id} navigate={navigate} />);
    await userEvent.click(
      await screen.findByRole("checkbox", {
        name: "Usar contrato comum de execução Spot",
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Criar sessões trimestrais independentes",
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledExactlyOnceWith("/sessions/q1?run=r1"),
    );
  },
);
it("envia uma fonte de comparação carregada sem exigir JSON manual", async () => {
  let body: unknown;
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({
        items: [
          { ...dataset, id: "eth-source", symbol: "ETHUSDT" },
          { ...dataset, id: "wrong-symbol", symbol: "SOLUSDT" },
          {
            ...dataset,
            id: "wrong-interval",
            symbol: "ETHUSDT",
            interval: "1h",
          },
          {
            ...dataset,
            id: "short-coverage",
            symbol: "ETHUSDT",
            first_open_time_ms: dataset.first_open_time_ms + 300_000,
          },
        ],
        next_cursor: null,
      }),
    ),
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "linked", kind: "analysis" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator("CORRELATION@2");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  expect(
    screen.getByText("Fonte do ativo de comparação").closest("details"),
  ).toHaveAttribute("open");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  const picker = await screen.findByLabelText("Fonte indicador_1 · ETHUSDT");
  await waitFor(() =>
    expect(picker.querySelectorAll("option")).toHaveLength(2),
  );
  expect(screen.getByText("Fonte pendente")).toBeVisible();
  expect(
    screen
      .getByText("Configurações avançadas e fechamentos manuais")
      .closest("details"),
  ).not.toHaveAttribute("open");
  await userEvent.selectOptions(picker, "eth-source");
  expect(screen.getByText("Fonte selecionada")).toBeVisible();
  const symbolInput = screen.getByLabelText(
    "indicador_1 · Ativo de comparação",
  );
  fireEvent.change(symbolInput, { target: { value: "BNBUSDT" } });
  expect(screen.getByLabelText("Fonte indicador_1 · BNBUSDT")).toHaveValue("");
  expect(screen.getByText("Fonte pendente")).toBeVisible();
  fireEvent.change(symbolInput, { target: { value: "ETHUSDT" } });
  expect(screen.getByLabelText("Fonte indicador_1 · ETHUSDT")).toHaveValue("");
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte indicador_1 · ETHUSDT"),
    "eth-source",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() =>
    expect(body).toMatchObject({
      dataset_sources: { indicador_1: { ETHUSDT: "eth-source" } },
    }),
  );
});
it("agrega períodos UTC e Heikin Ashi sem alterar a fonte de preços", () => {
  const data = [0, 1].map((i) => ({
    ...candles[0],
    open_time_ms: i * 86400000,
    close_time_ms: (i + 1) * 86400000 - 1,
    open: "2",
    high: "4",
    low: "1",
    close: "3",
  }));
  const before = JSON.stringify(data);
  expect(periodBoxes(data, "day").map((b) => b.complete)).toEqual([true, true]);
  expect(periodBoxes(data, "week")).toHaveLength(1);
  expect(periodBoxes(data, "month")[0]).toMatchObject({
    count: 2,
    complete: false,
  });
  expect(periodBoxes(data, "day", true)[0]).toMatchObject({
    open: "2.5",
    close: "2.5",
    high: "4",
    low: "1",
  });
  expect(JSON.stringify(data)).toBe(before);
});
it("prepara Zigzag retrospectivo nas origens e candles OHLC de volume em painel próprio", () => {
  const source = candles.slice(0, 3);
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          { key: "zig", indicator_id: "ZIGZAG_CONFIRMED@1", parameters: {} },
        ],
      }),
    },
  };
  const points = source.map((c, i) => ({
    open_time_ms: c.open_time_ms,
    values: {
      zig__value: String(i + 1),
      zig__side: i % 2 ? "1" : "-1",
      zig__pivot_time_ms: String(c.open_time_ms),
    },
  }));
  const scene = reportScene(source, points, run);
  expect(scene.shapes).toHaveLength(2);
  expect(scene.shapes.at(-1)?.dashed).toBe(true);
  const metadata = Object.fromEntries(
    ["open", "high", "low", "close"].map((k) => [
      "vol__" + k,
      { label: k, unit: "volume", pane: "volume", style: "line" as const },
    ]),
  );
  const groups = volumeCandleGroups(
    [
      {
        open_time_ms: source[0].open_time_ms,
        values: {
          vol__open: "0",
          vol__high: "12",
          vol__low: "-4",
          vol__close: "7",
        },
      },
    ],
    metadata,
  );
  expect(groups[0].candles[0]).toMatchObject({
    open: 0,
    high: 12,
    low: -4,
    close: 7,
  });
});
