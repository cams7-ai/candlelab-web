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
    bid: "100.000000000001",
    ask: "101",
    maker_buy_filled: false,
    maker_sell_filled: false,
    capacity_base: "0.01",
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
        id: "maker-upload",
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
  await selectRunStrategy("MARKET_MAKING@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Fonte de Market Making" }),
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
  expect(importedStrategy).toBe("MARKET_MAKING@1");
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

it("valida flags booleanas e cobertura da sessão sem exigir preenchimentos", () => {
  expect(validateStrategyCoverage(raw, dataset, "MARKET_MAKING@1")).toBe(
    candles.length,
  );
  const rows = JSON.parse(raw);
  rows[0].maker_buy_filled = true;
  expect(
    validateStrategyCoverage(JSON.stringify(rows), dataset, "MARKET_MAKING@1"),
  ).toBe(candles.length);
  for (const change of [
    { maker_buy_filled: undefined },
    { maker_sell_filled: "false" },
    { maker_buy_filled: 1 },
    { ask: "99" },
    { capacity_base: "0" },
    { open_time_ms: 0 },
  ]) {
    const changed = JSON.parse(raw);
    Object.assign(changed[0], change);
    expect(() =>
      validateStrategyCoverage(
        JSON.stringify(changed),
        dataset,
        "MARKET_MAKING@1",
      ),
    ).toThrow();
  }
});

it("reutiliza fontes salvas e filtra estratégia e ativo", async () => {
  const source = {
    id: "maker-library",
    indicator_id: "MARKET_MAKING@1",
    symbol: dataset.symbol,
    currency: dataset.quote_asset,
    name: "Quotes e fills passivos",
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
    http.get(apiBase + "/external-sources/maker-library", () =>
      HttpResponse.json({ ...source, snapshot_json: raw }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("MARKET_MAKING@1");
  await screen.findByRole("option", { name: /Quotes e fills passivos/ });
  expect(
    screen.queryByRole("option", { name: /Scalping|Outro ativo/ }),
  ).not.toBeInTheDocument();
  const select = screen.getByRole("combobox", { name: "Fonte de BTCUSDT" });
  await userEvent.selectOptions(select, "maker-library");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled(),
  );
  expect(select).toHaveValue("maker-library");
  await selectRunStrategy("DCA@1");
  await selectRunStrategy("MARKET_MAKING@1");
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

it("consulta o Mockoon pela API, preserva a fonte após falha e envia o snapshot ao processar", async () => {
  let requestedBody: unknown;
  let sentSnapshot: unknown;
  let count = 0;
  server.use(
    http.post(
      apiBase + "/external-sources/market-making/mockoon",
      async ({ request }) => {
        requestedBody = await request.json();
        if (++count > 1)
          return HttpResponse.json(
            {
              error: {
                code: "MARKET_MAKING_PROVIDER_ERROR",
                message: "Mockoon indisponível",
                details: [],
              },
            },
            { status: 503 },
          );
        return HttpResponse.json({
          id: "mm-mock",
          indicator_id: "MARKET_MAKING@1",
          symbol: dataset.symbol,
          currency: dataset.quote_asset,
          name: "Demonstração — Mockoon Market Making 10",
          source: "MOCK_MARKET_MAKING@1 — HTTP/WebSocket",
          snapshot_json: raw,
          observation_count: candles.length,
          synthetic: true,
        });
      },
    ),
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      sentSnapshot = (
        (await request.json()) as { parameters: { auxiliary_json: string } }
      ).parameters.auxiliary_json;
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("MARKET_MAKING@1");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  expect(
    screen.getByLabelText("Fonte da consulta de Market Making"),
  ).toHaveValue("mock");
  expect(
    screen.getByRole("option", {
      name: "Demonstração — Mockoon Market Making 10",
    }),
  ).toBeVisible();
  expect(
    screen.getByRole("option", { name: "Binance oficial · Spot (conta)" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Consultar e carregar fonte" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(requestedBody).toEqual({ dataset_id: dataset.id });
  expect(navigate).not.toHaveBeenCalled();
  expect(
    screen.getByText("Demonstração ativa — dados sintéticos."),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  await userEvent.click(
    screen.getByRole("button", { name: "Consultar e carregar fonte" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Mockoon indisponível",
  );
  await userEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Cancelar",
    }),
  );
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toHaveValue("mm-mock");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(sentSnapshot).toBe(raw);
});

it("exibe os requisitos da fonte oficial sem consultar a conta ou o Mockoon", async () => {
  const acquired = vi.fn();
  server.use(
    http.post(apiBase + "/external-sources/market-making/mockoon", () => {
      acquired();
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("MARKET_MAKING@1");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  const dialog = within(screen.getByRole("dialog"));
  const selector = dialog.getByLabelText("Fonte da consulta de Market Making");
  expect(selector).toHaveValue("mock");
  await userEvent.selectOptions(selector, "official");
  expect(dialog.getByRole("status")).toHaveTextContent(
    "acesso autenticado à conta Binance em modo somente leitura",
  );
  const unavailable = dialog.getByRole("button", {
    name: "Consulta oficial indisponível",
  });
  expect(unavailable).toBeDisabled();
  await userEvent.click(unavailable);
  expect(acquired).not.toHaveBeenCalled();
  await userEvent.selectOptions(selector, "mock");
  expect(
    dialog.getByRole("button", { name: "Consultar e carregar fonte" }),
  ).toBeEnabled();
  await userEvent.click(dialog.getByRole("button", { name: "Enviar JSON" }));
  expect(
    dialog.getByLabelText("Arquivo de observações JSON"),
  ).toBeInTheDocument();
});
