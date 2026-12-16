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
    flow: "0.2",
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
        id: "scalp-upload",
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
  await selectRunStrategy("SCALPING@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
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

it("rejeita observações fora das aberturas da sessão", () => {
  expect(() =>
    validateStrategyCoverage(
      JSON.stringify([
        {
          open_time_ms: dataset.first_open_time_ms - 3600000,
          bid: "100",
          ask: "101",
          flow: "0.2",
          capacity_base: "0.01",
        },
      ]),
      dataset,
    ),
  ).toThrow("abertura do dataset");
});

it.each(["official", "mock"] as const)(
  "seleciona dados coletados da fonte %s com cobertura completa",
  async (mode) => {
    let sentMode: unknown;
    server.use(
      http.get(apiBase + "/external-sources/scalping/collection", () =>
        HttpResponse.json({
          status: "COMPLETED",
          mode,
          symbol: dataset.symbol,
          observation_count: candles.length,
          replay_fixture: mode === "mock" ? "SCALPING_07" : null,
        }),
      ),
      http.get(apiBase + "/external-sources/scalping/coverage", () =>
        HttpResponse.json({
          mode,
          symbol: dataset.symbol,
          required: candles.length,
          available: candles.length,
          missing: 0,
          method: "SPOT_TOP_BOOK_FLOW60S@1",
        }),
      ),
      http.post(
        apiBase + "/external-sources/scalping/spot",
        async ({ request }) => {
          sentMode = ((await request.json()) as { mode: unknown }).mode;
          return HttpResponse.json({
            id: "collected-" + mode,
            indicator_id: "SCALPING@1",
            symbol: dataset.symbol,
            currency: dataset.quote_asset,
            name:
              mode === "mock"
                ? "Demonstração — APIs Binance Spot"
                : "Binance Spot oficial",
            source: mode === "mock" ? "MOCK_SCALPING@1" : "BINANCE_SPOT@1",
            snapshot_json: raw,
            observation_count: candles.length,
            synthetic: mode === "mock",
          });
        },
      ),
    );
    const navigate = vi.fn();
    render(<NewRun id={session.id} navigate={navigate} />);
    await selectRunStrategy("SCALPING@1");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Carregar fonte/ }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: /Carregar fonte/,
      }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte da consulta de Scalping"),
      mode,
    );
    const options = within(
      screen.getByLabelText("Fonte da consulta de Scalping"),
    ).getAllByRole("option");
    expect(options.map((option) => option.getAttribute("value"))).toEqual([
      "official",
      "mock",
    ]);
    const load = screen.getByRole("button", {
      name: "Carregar observações coletadas",
    });
    await waitFor(() => expect(load).toBeEnabled());
    if (mode === "mock")
      expect(
        screen.getByText(/Reprodução histórica Scalping 07/),
      ).toBeVisible();
    await userEvent.click(load);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(sentMode).toBe(mode);
    if (mode === "official") {
      expect(
        screen.getByText("Fonte oficial ativa — dados reais da Binance Spot."),
      ).toBeVisible();
      expect(screen.queryByText(/Demonstração ativa/)).not.toBeInTheDocument();
    }
    expect(navigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled();
  },
);

it("inicia e interrompe a coleta sem inventar cobertura histórica", async () => {
  let active = false;
  let startBody: unknown;
  server.use(
    http.get(apiBase + "/external-sources/scalping/collection", () =>
      HttpResponse.json({
        status: active ? "RUNNING" : "IDLE",
        mode: "official",
        symbol: dataset.symbol,
        observation_count: 0,
      }),
    ),
    http.post(
      apiBase + "/external-sources/scalping/collection",
      async ({ request }) => {
        startBody = await request.json();
        active = true;
        return HttpResponse.json(
          { status: "RUNNING", observation_count: 0 },
          { status: 202 },
        );
      },
    ),
    http.post(apiBase + "/external-sources/scalping/collection/stop", () => {
      active = false;
      return HttpResponse.json({ status: "STOPPING", observation_count: 0 });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("SCALPING@1");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  const start = await screen.findByRole("button", {
    name: "Iniciar coleta (3 minutos)",
  });
  await waitFor(() => expect(start).toBeEnabled());
  expect(
    screen.getByRole("button", { name: "Carregar observações coletadas" }),
  ).toBeDisabled();
  await userEvent.click(start);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Interromper coleta" }),
    ).toBeEnabled(),
  );
  expect(startBody).toEqual({
    symbol: dataset.symbol,
    mode: "official",
    duration_seconds: 180,
  });
  expect(
    screen.getByText(/A coleta atual não recupera o livro histórico/),
  ).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Interromper coleta" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar coleta (3 minutos)" }),
    ).toBeEnabled(),
  );
  expect(
    screen.getByRole("button", { name: "Carregar observações coletadas" }),
  ).toBeDisabled();
});

it("trocar para a Binance oficial descarta a cobertura da demonstração", async () => {
  server.use(
    http.get(apiBase + "/external-sources/scalping/coverage", ({ request }) => {
      const mode = new URL(request.url).searchParams.get("mode");
      const complete = mode === "mock";
      return HttpResponse.json({
        mode,
        symbol: dataset.symbol,
        required: candles.length,
        available: complete ? candles.length : 0,
        missing: complete ? 0 : candles.length,
        first_missing_open_time_ms: complete
          ? null
          : dataset.first_open_time_ms,
        method: "SPOT_TOP_BOOK_FLOW60S@1",
      });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("SCALPING@1");
  const load = screen.getByRole("button", { name: /Carregar fonte/ });
  await waitFor(() => expect(load).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte da consulta de Scalping"),
    "mock",
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Carregar observações coletadas" }),
    ).toBeEnabled(),
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte da consulta de Scalping"),
    "official",
  );
  expect(screen.getByLabelText("Fonte da consulta de Scalping")).toHaveValue(
    "official",
  );
  await waitFor(() =>
    expect(
      screen.getByText(
        `Cobertura da sessão: 0 de ${candles.length} aberturas.`,
      ),
    ).toBeVisible(),
  );
  expect(
    screen.getByRole("button", { name: "Carregar observações coletadas" }),
  ).toBeDisabled();
  expect(
    screen.getByText(/A Binance oficial fornece dados atuais/),
  ).toBeVisible();
});
