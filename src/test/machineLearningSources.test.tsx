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
    probability: "0.700000000001",
    trained_until_ms: 0,
    model_id: "test-model",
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
        id: "ml-upload",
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
  await selectRunStrategy("MACHINE_LEARNING@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Fonte de Machine Learning" }),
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
  expect(importedStrategy).toBe("MACHINE_LEARNING@1");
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

it("valida probabilidade, modelo e limite temporal de treinamento", () => {
  expect(validateStrategyCoverage(raw, dataset, "MACHINE_LEARNING@1")).toBe(
    candles.length,
  );
  for (const probability of ["0", "1"]) {
    const rows = JSON.parse(raw);
    rows[0].probability = probability;
    expect(
      validateStrategyCoverage(
        JSON.stringify(rows),
        dataset,
        "MACHINE_LEARNING@1",
      ),
    ).toBe(candles.length);
  }
  for (const change of [
    { probability: "1.1" },
    { probability: 0.7 },
    { trained_until_ms: candles[0].open_time_ms },
    { trained_until_ms: true },
    { model_id: " " },
    { model_id: "x".repeat(201) },
    { open_time_ms: 0 },
  ]) {
    const rows = JSON.parse(raw);
    Object.assign(rows[0], change);
    expect(() =>
      validateStrategyCoverage(
        JSON.stringify(rows),
        dataset,
        "MACHINE_LEARNING@1",
      ),
    ).toThrow();
  }
});

it("reutiliza fontes salvas e filtra estratégia e ativo", async () => {
  const source = {
    id: "ml-library",
    indicator_id: "MACHINE_LEARNING@1",
    symbol: dataset.symbol,
    currency: dataset.quote_asset,
    name: "Previsões do modelo",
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
    http.get(apiBase + "/external-sources/ml-library", () =>
      HttpResponse.json({ ...source, snapshot_json: raw }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("MACHINE_LEARNING@1");
  await screen.findByRole("option", { name: /Previsões do modelo/ });
  expect(
    screen.queryByRole("option", { name: /Scalping|Outro ativo/ }),
  ).not.toBeInTheDocument();
  const select = screen.getByRole("combobox", { name: "Fonte de BTCUSDT" });
  await userEvent.selectOptions(select, "ml-library");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    ).toBeEnabled(),
  );
  expect(select).toHaveValue("ml-library");
  await selectRunStrategy("DCA@1");
  await selectRunStrategy("MACHINE_LEARNING@1");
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

it("consulta o replay pela API e seleciona previsões sem iniciar o processamento", async () => {
  let body: unknown;
  server.use(
    http.post(
      apiBase + "/external-sources/machine-learning/mockoon",
      async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          id: "ml-mock",
          indicator_id: "MACHINE_LEARNING@1",
          symbol: dataset.symbol,
          currency: dataset.quote_asset,
          name: "Demonstração — Mockoon Machine Learning 12",
          source: "MOCK_MACHINE_LEARNING@1 — HTTP/WebSocket",
          snapshot_json: raw,
          observation_count: candles.length,
          synthetic: true,
        });
      },
    ),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("MACHINE_LEARNING@1");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  expect(
    screen.getByLabelText("Fonte da consulta de Machine Learning"),
  ).toHaveValue("mock");
  expect(
    screen.getByRole("option", {
      name: "Demonstração — Mockoon Machine Learning 12",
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
  expect(
    screen.getByText("Demonstração ativa — dados sintéticos."),
  ).toBeVisible();
});

it("exibe requisitos do provedor oficial sem habilitar consultas", async () => {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("MACHINE_LEARNING@1");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte da consulta de Machine Learning"),
    "official",
  );
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("status")).toHaveTextContent(
    "probability, trained_until_ms e model_id",
  );
  expect(
    dialog.getByRole("button", { name: "Fonte oficial não configurada" }),
  ).toBeDisabled();
  await userEvent.selectOptions(
    dialog.getByLabelText("Fonte da consulta de Machine Learning"),
    "mock",
  );
  expect(
    dialog.getByRole("button", { name: "Consultar e carregar fonte" }),
  ).toBeEnabled();
});
