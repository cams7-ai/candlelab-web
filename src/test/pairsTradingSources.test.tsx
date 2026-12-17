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
    eth_price: "3000.000000000001",
    eth_close: "3010",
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
        id: "pairs-upload",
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
  await selectRunStrategy("PAIRS_TRADING@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Fonte de Pairs Trading" }),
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
  expect(importedStrategy).toBe("PAIRS_TRADING@1");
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

it("valida ETH e exige sessão BTCUSDT com cobertura completa", () => {
  expect(validateStrategyCoverage(raw, dataset, "PAIRS_TRADING@1")).toBe(
    candles.length,
  );
  for (const change of [
    { eth_price: "0" },
    { eth_close: undefined },
    { eth_close: 3010 },
    { open_time_ms: 0 },
  ]) {
    const rows = JSON.parse(raw);
    Object.assign(rows[0], change);
    expect(() =>
      validateStrategyCoverage(
        JSON.stringify(rows),
        dataset,
        "PAIRS_TRADING@1",
      ),
    ).toThrow();
  }
  expect(() =>
    validateStrategyCoverage(
      raw,
      { ...dataset, symbol: "ETHUSDT" },
      "PAIRS_TRADING@1",
    ),
  ).toThrow("BTCUSDT");
});

it("reutiliza fontes salvas e filtra estratégia e ativo", async () => {
  const source = {
    id: "pairs-library",
    indicator_id: "PAIRS_TRADING@1",
    symbol: dataset.symbol,
    currency: dataset.quote_asset,
    name: "Candles ETH",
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
    http.get(apiBase + "/external-sources/pairs-library", () =>
      HttpResponse.json({ ...source, snapshot_json: raw }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("PAIRS_TRADING@1");
  await screen.findByRole("option", { name: /Candles ETH/ });
  expect(
    screen.queryByRole("option", { name: /Scalping|Outro ativo/ }),
  ).not.toBeInTheDocument();
  const select = screen.getByRole("combobox", { name: "Fonte de BTCUSDT" });
  await userEvent.selectOptions(select, "pairs-library");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled(),
  );
  expect(select).toHaveValue("pairs-library");
  await selectRunStrategy("DCA@1");
  await selectRunStrategy("PAIRS_TRADING@1");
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
  "consulta fonte de ETH %s e seleciona snapshot sem iniciar processamento",
  async (mode) => {
    let body: unknown;
    server.use(
      http.post(
        apiBase +
          "/external-sources/pairs-trading/" +
          (mode === "official" ? "binance" : "mockoon"),
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({
            id: "pairs-" + mode,
            indicator_id: "PAIRS_TRADING@1",
            symbol: dataset.symbol,
            currency: dataset.quote_asset,
            name:
              mode === "official"
                ? "Binance oficial — ETHUSDT"
                : "Demonstração — Mockoon Pairs Trading 11",
            source:
              mode === "official"
                ? "BINANCE_PAIRS_TRADING@1 — klines ETHUSDT"
                : "MOCK_PAIRS_TRADING@1 — HTTP/WebSocket",
            snapshot_json: raw,
            observation_count: candles.length,
            synthetic: mode === "mock",
          });
        },
      ),
    );
    const navigate = vi.fn();
    render(<NewRun id={session.id} navigate={navigate} />);
    await selectRunStrategy("PAIRS_TRADING@1");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Carregar fonte/ }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte da consulta de Pairs Trading"),
      mode,
    );
    expect(
      screen.getByRole("option", { name: "Binance oficial · ETHUSDT" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", {
        name: "Demonstração — Mockoon Pairs Trading 11",
      }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Consultar e carregar fonte" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(body).toEqual({ dataset_id: dataset.id });
    expect(navigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled();
    if (mode === "official")
      expect(
        screen.getByText(/Fonte oficial ativa — candles reais de ETHUSDT/),
      ).toBeVisible();
    else
      expect(
        screen.getByText("Demonstração ativa — dados sintéticos."),
      ).toBeVisible();
  },
);
