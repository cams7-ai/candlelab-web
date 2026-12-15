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
import { validateScalpingCoverage } from "../scalpingSource";
import tutorial from "../mocks/scalpingTutorial.json";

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

it("rejeita os timestamps do tutorial em outra sessão", () => {
  expect(() =>
    validateScalpingCoverage(JSON.stringify(tutorial), dataset),
  ).toThrow("abertura do dataset");
});

it("carrega a demonstração sem iniciar o processamento e identifica os dados sintéticos", async () => {
  server.use(
    http.post(apiBase + "/external-sources/scalping-mock", () =>
      HttpResponse.json({
        id: "scalp-demo",
        indicator_id: "SCALPING@1",
        symbol: dataset.symbol,
        currency: dataset.quote_asset,
        name: "Demonstração — Scalping 07",
        source: "MOCK_SCALPING@1",
        snapshot_json: raw,
        observation_count: candles.length,
        synthetic: true,
      }),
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
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  expect(
    screen.getByRole("dialog", { name: "Carregar Scalping" }),
  ).toBeVisible();
  expect(screen.getByLabelText("Símbolo de Scalping")).toBeDisabled();
  expect(screen.getByLabelText("Período das observações")).toHaveValue(
    dataset.interval,
  );
  expect(
    Date.parse(
      (
        screen.getByLabelText(
          "Início das observações (UTC)",
        ) as HTMLInputElement
      ).value + "Z",
    ),
  ).toBe(dataset.first_open_time_ms);
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte da consulta de Scalping"),
    "tutorial",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Carregar dados de demonstração" }),
  );
  expect(await screen.findByText(/Demonstração ativa/)).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
});

it.each(["official", "mock"] as const)(
  "seleciona dados coletados da fonte %s com cobertura completa",
  async (mode) => {
    let sentMode: unknown;
    server.use(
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
      screen.getByRole("button", { name: /Carregar fonte/ }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte da consulta de Scalping"),
      mode,
    );
    const load = screen.getByRole("button", {
      name: "Carregar observações coletadas",
    });
    await waitFor(() => expect(load).toBeEnabled());
    await userEvent.click(load);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(sentMode).toBe(mode);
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
