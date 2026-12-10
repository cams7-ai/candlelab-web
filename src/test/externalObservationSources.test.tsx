import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { NewRun } from "../components/NewRun";
import { apiBase } from "../api";
import { dataset, runs, session } from "../mocks/fixtures";
import { priceTargetMock } from "../priceTargetMock";
import { validateExternalObservations } from "../externalObservationSources";
import { server } from "./setup";
import { selectIndicator } from "./helpers/selectIndicator";

const oi = JSON.stringify([
  {
    observed_at_ms: dataset.first_open_time_ms,
    quantity: "10",
    value_usdt: "700000",
  },
]);
const consensus = priceTargetMock(dataset).snapshot_json;
async function add(id: string) {
  await selectIndicator(id);
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
}
async function form(id: string) {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await add(id);
}
async function open(study = "indicador_1") {
  await userEvent.click(
    screen.getByRole("button", { name: `Carregar observações de ${study}` }),
  );
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.click(dialog.getByRole("button", { name: "Enviar JSON" }));
  return dialog;
}

it.each([
  ["OPEN_INTEREST@1", oi],
  ["ANALYST_PRICE_TARGET@1", consensus],
])(
  "importa e reutiliza uma fonte de %s sem iniciar o processamento",
  async (id, raw) => {
    let body:
      | {
          indicators: { parameters: Record<string, string> }[];
          dataset_sources?: unknown;
        }
      | undefined;
    server.use(
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json(
          { ...runs[0], kind: "analysis" },
          { status: 202 },
        );
      }),
    );
    await form(id);
    expect(screen.getByLabelText("Fonte externa indicador_1")).toBeVisible();
    expect(
      screen
        .getByText("Configurações avançadas e observações manuais")
        .closest("details"),
    ).not.toHaveAttribute("open");
    if (id === "OPEN_INTEREST@1")
      expect(
        screen.getByRole("button", { name: "Iniciar processamento" }),
      ).toBeDisabled();
    const dialog = await open();
    await userEvent.type(
      dialog.getByLabelText("Origem das observações"),
      "Provedor de teste",
    );
    await userEvent.upload(
      dialog.getByLabelText("Arquivo de observações (JSON)"),
      new File([raw], "observacoes.json", { type: "application/json" }),
    );
    expect(await dialog.findByRole("status")).toHaveTextContent(
      "1 observações prontas",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Selecionar fonte" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(body).toBeUndefined();
    expect(screen.getByText("Fonte selecionada")).toBeVisible();
    const selected = (
      screen.getByLabelText("Fonte externa indicador_1") as HTMLSelectElement
    ).value;
    expect(selected).not.toBe("");
    await add(id);
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte externa indicador_2"),
      selected,
    );
    expect(screen.getAllByText("Fonte selecionada")).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    );
    await waitFor(() => expect(body?.indicators).toHaveLength(2));
    for (const item of body!.indicators)
      expect(item.parameters).toMatchObject({
        source: "Provedor de teste",
        snapshot_json: raw,
      });
    expect(body?.dataset_sources).toBeUndefined();
  },
);

it("preserva a fonte selecionada após arquivo inválido ou cancelamento e restaura o foco", async () => {
  await form("OPEN_INTEREST@1");
  let dialog = await open();
  await userEvent.type(
    dialog.getByLabelText("Origem das observações"),
    "Futuros",
  );
  await userEvent.upload(
    dialog.getByLabelText("Arquivo de observações (JSON)"),
    new File([oi], "oi.json", { type: "application/json" }),
  );
  await userEvent.click(
    dialog.getByRole("button", { name: "Selecionar fonte" }),
  );
  const selected = (
    screen.getByLabelText("Fonte externa indicador_1") as HTMLSelectElement
  ).value;
  dialog = await open();
  await userEvent.upload(
    dialog.getByLabelText("Arquivo de observações (JSON)"),
    new File([consensus], "candles.json", { type: "application/json" }),
  );
  expect(await dialog.findByRole("alert")).toHaveTextContent("observed_at_ms");
  expect(
    dialog.getByRole("button", { name: "Selecionar fonte" }),
  ).toBeDisabled();
  await userEvent.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("button", { name: "Carregar observações de indicador_1" }),
  ).toHaveFocus();
  expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue(
    selected,
  );
  fireEvent.change(
    screen.getByLabelText("indicador_1 · Contrato perpétuo USD-M"),
    { target: { value: "ETHUSDT" } },
  );
  expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
});

it("bloqueia o processamento durante a leitura e descarta a importação ao sair da análise", async () => {
  await form("ANALYST_PRICE_TARGET@1");
  const dialog = await open();
  let finish!: (raw: string) => void;
  const file = new File([consensus], "slow.json", { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  });
  await userEvent.upload(
    dialog.getByLabelText("Arquivo de observações (JSON)"),
    file,
  );
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  await userEvent.click(
    screen.getByRole("radio", { name: /Estratégia do catálogo/ }),
  );
  await act(async () => finish(consensus));
  await userEvent.click(
    screen.getByRole("radio", { name: /Análise de indicadores/ }),
  );
  expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
});

it("permite registrar indisponibilidade do consenso e rejeita moeda ou publicação incompatível", async () => {
  expect(
    validateExternalObservations(
      "ANALYST_PRICE_TARGET@1",
      "[]",
      { quote_currency: "USDT" },
      dataset,
    ),
  ).toBe(0);
  expect(() =>
    validateExternalObservations(
      "ANALYST_PRICE_TARGET@1",
      consensus,
      { quote_currency: "USD" },
      dataset,
    ),
  ).toThrow("moeda");
  const row = JSON.parse(consensus)[0];
  expect(() =>
    validateExternalObservations(
      "ANALYST_PRICE_TARGET@1",
      JSON.stringify([{ ...row, horizon_end_ms: row.published_at_ms }]),
      { quote_currency: "USDT" },
      dataset,
    ),
  ).toThrow("horizonte");
  expect(() =>
    validateExternalObservations(
      "OPEN_INTEREST@1",
      JSON.stringify([...JSON.parse(oi), ...JSON.parse(oi)]),
      { contract_symbol: dataset.symbol },
      dataset,
    ),
  ).toThrow("duplicatas");
});

it("rejeita diferenças decimais menores que a precisão de Number", () => {
  const row = JSON.parse(consensus)[0];
  const validate = (patch: Record<string, string>) =>
    validateExternalObservations(
      "ANALYST_PRICE_TARGET@1",
      JSON.stringify([{ ...row, ...patch }]),
      { quote_currency: "USDT" },
      dataset,
    );
  expect(() =>
    validate({
      low: "999999999999.000000000002",
      mean: "999999999999.000000000001",
      high: "999999999999.000000000003",
    }),
  ).toThrow("low <= mean <= high");
  expect(() =>
    validate({
      low: "1",
      mean: "1000000000000.000000000001",
      high: "1000000000000.000000000002",
    }),
  ).toThrow("limites");
  expect(
    validate({
      low: "999999999999.000000000001",
      mean: "999999999999.000000000002",
      high: "999999999999.000000000003",
    }),
  ).toBe(1);
});

it("carrega demonstração de consenso na API e reaproveita a biblioteca ao reabrir o formulário", async () => {
  await form("ANALYST_PRICE_TARGET@1");
  const dialog = await open();
  await userEvent.click(dialog.getByRole("button", { name: "Demonstração" }));
  expect(dialog.getByText(/Não representam consenso real/)).toBeVisible();
  await userEvent.click(
    dialog.getByRole("button", { name: "Carregar dados de demonstração" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByText(/Demonstração ativa/)).toBeVisible();
  const selected = (
    screen.getByLabelText("Fonte externa indicador_1") as HTMLSelectElement
  ).value;
  // A new analysis remounts IndicatorSelection and must reload server summaries.
  await userEvent.click(
    screen.getByRole("radio", { name: /Estratégia do catálogo/ }),
  );
  await userEvent.click(
    screen.getByRole("radio", { name: /Análise de indicadores/ }),
  );
  await waitFor(() =>
    expect(
      screen
        .getByLabelText("Fonte externa indicador_1")
        .querySelectorAll("option"),
    ).toHaveLength(2),
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte externa indicador_1"),
    selected,
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue(
      selected,
    ),
  );
  expect(screen.getByText(/Demonstração ativa/)).toBeVisible();
});

it("busca Open Interest oficial com intervalo e datas UTC e preserva a fonte em falhas", async () => {
  let acquired: Record<string, unknown> | undefined;
  server.use(
    http.post(
      apiBase + "/external-sources/open-interest/binance",
      async ({ request }) => {
        acquired = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: "official-oi",
          indicator_id: "OPEN_INTEREST@1",
          symbol: dataset.symbol,
          name: "Open Interest Binance",
          source: "Binance USD-M Futures — Open Interest Statistics",
          snapshot_json: oi,
          observation_count: 1,
          synthetic: false,
        });
      },
    ),
  );
  await form("OPEN_INTEREST@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Carregar observações de indicador_1" }),
  );
  let dialog = within(screen.getByRole("dialog"));
  expect(
    dialog.getByRole("button", { name: "Buscar na Binance Futures" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    dialog.queryByRole("button", { name: "Demonstração" }),
  ).not.toBeInTheDocument();
  expect(dialog.getByLabelText("Símbolo do contrato")).toHaveValue(
    dataset.symbol,
  );
  expect(dialog.getByLabelText("Símbolo do contrato")).toBeDisabled();
  await userEvent.selectOptions(
    dialog.getByLabelText("Período das observações"),
    "15m",
  );
  const start = dataset.first_open_time_ms + 60000;
  fireEvent.change(dialog.getByLabelText("Início das observações (UTC)"), {
    target: { value: new Date(start).toISOString().slice(0, 23) },
  });
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar Open Interest" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(acquired).toEqual({
    symbol: dataset.symbol,
    period: "15m",
    start_time_ms: start,
    end_time_ms: dataset.last_open_time_ms,
  });
  expect(
    screen.queryByText(/Fonte de demonstração de Open Interest ativa/),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
  const selected = (
    screen.getByLabelText("Fonte externa indicador_1") as HTMLSelectElement
  ).value;
  server.use(
    http.post(apiBase + "/external-sources/open-interest/binance", () =>
      HttpResponse.json(
        { error: { message: "Binance Futures indisponível" } },
        { status: 503 },
      ),
    ),
  );
  dialog = await open();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar na Binance Futures" }),
  );
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar Open Interest" }),
  );
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "Binance Futures indisponível",
  );
  await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue(
    selected,
  );
});

it("impede consultas oficiais com datas invertidas, ausentes ou fora da sessão", async () => {
  await form("OPEN_INTEREST@1");
  const dialog = await open();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar na Binance Futures" }),
  );
  const start = dialog.getByLabelText("Início das observações (UTC)");
  const end = dialog.getByLabelText("Fim das observações (UTC)");
  fireEvent.change(start, { target: { value: "" } });
  expect(dialog.getByRole("alert")).toHaveTextContent("Informe início e fim");
  expect(
    dialog.getByRole("button", { name: "Buscar Open Interest" }),
  ).toBeDisabled();
  fireEvent.change(start, {
    target: {
      value: new Date(dataset.last_open_time_ms).toISOString().slice(0, 23),
    },
  });
  fireEvent.change(end, {
    target: {
      value: new Date(dataset.first_open_time_ms).toISOString().slice(0, 23),
    },
  });
  expect(dialog.getByRole("alert")).toHaveTextContent("anterior ou igual");
  fireEvent.change(start, {
    target: {
      value: new Date(dataset.first_open_time_ms - 60000)
        .toISOString()
        .slice(0, 23),
    },
  });
  expect(dialog.getByRole("alert")).toHaveTextContent(
    "dentro do período da sessão",
  );
});

it("carrega a reprodução histórica 074 pelo fluxo Binance com identificação de demonstração", async () => {
  let acquired: Record<string, unknown> | undefined;
  server.use(
    http.post(
      apiBase + "/external-sources/open-interest/binance",
      async ({ request }) => {
        acquired = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: "replay-074",
          indicator_id: "OPEN_INTEREST@1",
          symbol: dataset.symbol,
          name: "Demonstração — reprodução histórica 074",
          source: "MOCK_OPEN_INTEREST@1 — reprodução histórica ficha 074",
          snapshot_json: oi,
          observation_count: 1,
          synthetic: true,
        });
      },
    ),
  );
  await form("OPEN_INTEREST@1");
  const dialog = await open();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar na Binance Futures" }),
  );
  const provider = dialog.getByLabelText("Fonte da consulta de Open Interest");
  expect(provider).toHaveValue("official");
  await userEvent.selectOptions(provider, "replay");
  expect(dialog.getByText(/sem a retenção de 30 dias/)).toBeVisible();
  expect(dialog.getByLabelText("Período das observações")).toHaveValue("1h");
  expect(
    within(dialog.getByLabelText("Período das observações")).getAllByRole(
      "option",
    ),
  ).toHaveLength(1);
  await userEvent.click(
    dialog.getByRole("button", { name: "Carregar reprodução histórica" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(acquired).toEqual({
    symbol: dataset.symbol,
    mode: "replay",
    period: "1h",
    start_time_ms: dataset.first_open_time_ms,
    end_time_ms: dataset.last_open_time_ms,
  });
  expect(screen.getByText(/reprodução histórica 074 ativa/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
});
