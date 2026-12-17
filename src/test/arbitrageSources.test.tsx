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
    bid_b: "102",
    ask_b: "103",
    capacity_base: "0.01",
  })),
);

it("carrega uma fonte, preserva-a após falha e envia o snapshot com decimais", async () => {
  const navigate = vi.fn();
  let importedOrigin: string | undefined;
  let sent:
    | { parameters: { auxiliary_json: string }; auxiliary_filename: string }
    | undefined;
  server.use(
    http.post(apiBase + "/external-sources", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      importedOrigin = String(body.source);
      return HttpResponse.json({
        ...body,
        id: "arb-upload",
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
  await selectRunStrategy("ARBITRAGE@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toBeInTheDocument();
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

it("valida quotes dos dois mercados e cobertura da sessão", () => {
  expect(validateStrategyCoverage(raw, dataset, "ARBITRAGE@1")).toBe(
    candles.length,
  );
  for (const change of [
    { bid_b: undefined },
    { bid_b: "104" },
    { capacity_base: "0" },
    { open_time_ms: 0 },
  ]) {
    const rows = JSON.parse(raw);
    Object.assign(rows[0], change);
    expect(() =>
      validateStrategyCoverage(JSON.stringify(rows), dataset, "ARBITRAGE@1"),
    ).toThrow();
  }
});

it("reutiliza fontes salvas e filtra estratégia e ativo", async () => {
  const source = {
    id: "arb-library",
    indicator_id: "ARBITRAGE@1",
    symbol: dataset.symbol,
    currency: dataset.quote_asset,
    name: "Quotes A e B",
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
    http.get(apiBase + "/external-sources/arb-library", () =>
      HttpResponse.json({ ...source, snapshot_json: raw }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("ARBITRAGE@1");
  await screen.findByRole("option", { name: /Quotes A e B/ });
  expect(
    screen.queryByRole("option", { name: /Scalping|Outro ativo/ }),
  ).not.toBeInTheDocument();
  const select = screen.getByRole("combobox", { name: "Fonte de BTCUSDT" });
  await userEvent.selectOptions(select, "arb-library");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled(),
  );
  expect(select).toHaveValue("arb-library");
  await selectRunStrategy("DCA@1");
  await selectRunStrategy("ARBITRAGE@1");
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

it.each(["official", "mock"] as const)(
  "carrega quotes coletados da opção %s sem iniciar o processamento",
  async (mode) => {
    let requestedMode: unknown;
    server.use(
      http.get(
        apiBase + "/external-sources/arbitrage/collection",
        ({ request }) =>
          HttpResponse.json({
            status: "COMPLETED",
            mode: new URL(request.url).searchParams.get("mode"),
            symbol: dataset.symbol,
            observation_count: candles.length,
            replay_fixture: mode === "mock" ? "ARBITRAGE_08" : null,
          }),
      ),
      http.get(apiBase + "/external-sources/arbitrage/coverage", () =>
        HttpResponse.json({
          mode,
          symbol: dataset.symbol,
          required: candles.length,
          available: candles.length,
          missing: 0,
          method: "ARBITRAGE_TWO_BOOKS@1",
        }),
      ),
      http.post(
        apiBase + "/external-sources/arbitrage/spot",
        async ({ request }) => {
          requestedMode = ((await request.json()) as { mode: string }).mode;
          return HttpResponse.json({
            id: "arb-" + mode,
            indicator_id: "ARBITRAGE@1",
            symbol: dataset.symbol,
            currency: dataset.quote_asset,
            name:
              mode === "mock"
                ? "Demonstração — Arbitragem 08"
                : "Binance + OKX oficiais",
            source: mode === "mock" ? "MOCK_ARBITRAGE@1" : "BINANCE_OKX_SPOT@1",
            snapshot_json: raw,
            observation_count: candles.length,
            synthetic: mode === "mock",
          });
        },
      ),
    );
    const navigate = vi.fn();
    render(<NewRun id={session.id} navigate={navigate} />);
    await selectRunStrategy("ARBITRAGE@1");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Carregar fonte/ }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte da consulta de Arbitragem"),
      mode,
    );
    expect(
      screen.getByRole("option", { name: "Binance + OKX oficiais · Spot" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", {
        name: "Demonstração — Mockoon Arbitragem 08",
      }),
    ).toBeInTheDocument();
    const load = screen.getByRole("button", {
      name: "Carregar observações coletadas",
    });
    await waitFor(() => expect(load).toBeEnabled());
    if (mode === "mock")
      expect(
        screen.getByText(/Reprodução histórica Arbitragem 08/),
      ).toBeVisible();
    await userEvent.click(load);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(requestedMode).toBe(mode);
    expect(navigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled();
    if (mode === "official")
      expect(screen.getByText(/Fontes oficiais ativas/)).toBeVisible();
  },
);
