import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { NewRun } from "../components/NewRun";
import { apiBase } from "../api";
import { candles, dataset, runs, session } from "../mocks/fixtures";
import { server } from "./setup";
import { selectRunStrategy } from "./helpers/selectRunStrategy";
import { validateStrategyCoverage } from "../strategyObservations";

const raw = JSON.stringify(
  candles.map((c) => ({
    open_time_ms: c.open_time_ms,
    universe: {
      BTCUSDT: { roc: "1.234567890123", liquidity: "2000000" },
      ETHUSDT: { roc: "-1", liquidity: "0" },
    },
  })),
);

it("carrega uma fonte, preserva-a após falha e envia o snapshot com decimais", async () => {
  const navigate = vi.fn();
  let importedOrigin: string | undefined;
  let importedStrategy: unknown;
  let sent:
    | { parameters: { auxiliary_json: string }; auxiliary_filename: string }
    | undefined;
  server.use(
    http.post(apiBase + "/external-sources", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      importedOrigin = String(body.source);
      importedStrategy = body.indicator_id;
      return HttpResponse.json({
        ...body,
        id: "ranking-upload",
        observation_count: candles.length,
        synthetic: false,
      });
    }),
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      sent = (await request.json()) as typeof sent;
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("MOMENTUM_RANKING@2");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "Fonte de Momentum + Ranking de moedas",
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole("heading", { name: "Fonte de Scalping" }),
  ).not.toBeInTheDocument();
  const start = screen.getByRole("button", { name: "Iniciar processamento" });
  expect(start).toBeDisabled();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  let dialog = within(screen.getByRole("dialog"));
  await userEvent.click(dialog.getByRole("button", { name: "Enviar JSON" }));
  expect(
    dialog.getByRole("button", { name: "Selecionar fonte" }),
  ).toBeDisabled();
  await userEvent.clear(dialog.getByLabelText("Origem das observações"));
  await userEvent.type(
    dialog.getByLabelText("Origem das observações"),
    "Provedor de teste",
  );
  const file = new File([raw], "quotes.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => raw });
  await userEvent.upload(
    dialog.getByLabelText("Arquivo de observações JSON"),
    file,
  );
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(importedOrigin).toBeUndefined();
  await userEvent.click(
    dialog.getByRole("button", { name: "Selecionar fonte" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(start).toBeEnabled();
  expect(importedOrigin).toBe("Provedor de teste");
  expect(importedStrategy).toBe("MOMENTUM_RANKING@2");
  expect(navigate).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  dialog = within(screen.getByRole("dialog"));
  await userEvent.click(dialog.getByRole("button", { name: "Enviar JSON" }));
  const invalid = new File(["[]"], "wrong.json", { type: "application/json" });
  Object.defineProperty(invalid, "text", { value: async () => "[]" });
  fireEvent.change(dialog.getByLabelText("Arquivo de observações JSON"), {
    target: { files: [invalid] },
  });
  await userEvent.click(
    dialog.getByRole("button", { name: "Selecionar fonte" }),
  );
  await waitFor(() =>
    expect(dialog.getByRole("alert")).toHaveTextContent("Importe uma lista"),
  );
  await userEvent.click(
    dialog.getByRole("button", { name: "Fechar carregamento de observações" }),
  );
  await userEvent.click(start);
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(sent?.parameters.auxiliary_json).toBe(raw);
  expect(sent?.auxiliary_filename).toBe("quotes.json");
});

it("valida universo, ROC, liquidez e cobertura", () => {
  expect(validateStrategyCoverage(raw, dataset, "MOMENTUM_RANKING@2")).toBe(
    candles.length,
  );
  for (const universe of [
    {},
    { ETHUSDT: { roc: "1", liquidity: "1" } },
    { BTCUSDT: { roc: "1", liquidity: "1" } },
    {
      BTCUSDT: { roc: 1, liquidity: "1" },
      ETHUSDT: { roc: "1", liquidity: "1" },
    },
    {
      BTCUSDT: { roc: "NaN", liquidity: "1" },
      ETHUSDT: { roc: "1", liquidity: "1" },
    },
    {
      BTCUSDT: { roc: "1", liquidity: "-1" },
      ETHUSDT: { roc: "1", liquidity: "1" },
    },
  ]) {
    const rows = JSON.parse(raw);
    rows[0].universe = universe;
    expect(() =>
      validateStrategyCoverage(
        JSON.stringify(rows),
        dataset,
        "MOMENTUM_RANKING@2",
      ),
    ).toThrow();
  }
  expect(() =>
    validateStrategyCoverage(
      raw,
      { ...dataset, symbol: "ETHUSDT" },
      "MOMENTUM_RANKING@2",
    ),
  ).toThrow();
  expect(() =>
    validateStrategyCoverage(
      JSON.stringify(JSON.parse(raw).slice(1)),
      dataset,
      "MOMENTUM_RANKING@2",
    ),
  ).toThrow();
});

it("reutiliza fontes salvas e filtra estratégia e ativo", async () => {
  const source = {
    id: "ranking-library",
    indicator_id: "MOMENTUM_RANKING@2",
    symbol: dataset.symbol,
    currency: dataset.quote_asset,
    name: "Universo de ranking",
    source: "Teste",
    observation_count: candles.length,
    synthetic: false,
  };
  server.use(
    http.get(apiBase + "/external-sources", () =>
      HttpResponse.json({
        items: [
          source,
          {
            ...source,
            id: "other-strategy",
            indicator_id: "SCALPING@1",
            name: "Scalping",
          },
          {
            ...source,
            id: "other-asset",
            symbol: "ETHUSDT",
            name: "Outro ativo",
          },
        ],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + "/external-sources/ranking-library", () =>
      HttpResponse.json({ ...source, snapshot_json: raw }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("MOMENTUM_RANKING@2");
  await screen.findByRole("option", { name: /Universo de ranking/ });
  expect(
    screen.queryByRole("option", { name: /Scalping|Outro ativo/ }),
  ).not.toBeInTheDocument();
  const select = screen.getByRole("combobox", { name: "Fonte de BTCUSDT" });
  await userEvent.selectOptions(select, "ranking-library");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled(),
  );
  expect(select).toHaveValue("ranking-library");
  await selectRunStrategy("DCA@1");
  await selectRunStrategy("MOMENTUM_RANKING@2");
  await waitFor(() =>
    expect(
      screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
    ).toBeEnabled(),
  );
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
});

it.each(["official", "mock"])(
  "consulta ranking %s e seleciona snapshot sem iniciar processamento",
  async (mode) => {
    let body: unknown;
    const path = mode === "official" ? "binance" : "mockoon";
    server.use(
      http.post(
        apiBase + "/external-sources/momentum-ranking/" + path,
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({
            id: "ranking-query",
            indicator_id: "MOMENTUM_RANKING@2",
            symbol: dataset.symbol,
            currency: dataset.quote_asset,
            name:
              mode === "official"
                ? "Ranking oficial"
                : "Demonstração — Mockoon Momentum Ranking 18",
            source:
              mode === "official"
                ? "BINANCE_MOMENTUM_RANKING@2 — klines BTC/ETH"
                : "MOCK_MOMENTUM_RANKING@2 — HTTP/WebSocket",
            snapshot_json: raw,
            observation_count: candles.length,
            synthetic: mode === "mock",
          });
        },
      ),
    );
    const navigate = vi.fn();
    render(<NewRun id={session.id} navigate={navigate} />);
    await selectRunStrategy("MOMENTUM_RANKING@2");
    if (mode === "official") {
      fireEvent.change(screen.getByLabelText(/Período do ROC/), {
        target: { value: "7" },
      });
      fireEvent.change(screen.getByLabelText(/Período do volume/), {
        target: { value: "12" },
      });
    }
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Carregar fonte/ }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    );
    const select = screen.getByLabelText(
      "Fonte da consulta de Momentum + Ranking de moedas",
    );
    expect(select).toHaveValue("official");
    await userEvent.selectOptions(select, mode);
    await userEvent.click(
      screen.getByRole("button", { name: "Consultar e carregar fonte" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(body).toEqual(
      mode === "official"
        ? { dataset_id: dataset.id, roc_period: 7, liquidity_period: 12 }
        : { dataset_id: dataset.id },
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      mode === "official" ? "Fonte oficial ativa" : "Demonstração ativa",
    );
  },
);
