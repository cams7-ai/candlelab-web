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
  return within(screen.getByRole("dialog"));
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

it("busca consenso fictício na API e reaproveita a biblioteca ao reabrir o formulário", async () => {
  await form("ANALYST_PRICE_TARGET@1");
  const dialog = await open();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar no Mockoon" }),
  );
  expect(dialog.getByText(/não representam consenso real/)).toBeVisible();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar consenso fictício" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByText(/MOCK ativo/)).toBeVisible();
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
  expect(screen.getByText(/MOCK ativo/)).toBeVisible();
});

it("carrega Open Interest pelo Mockoon com identificação explícita e preserva a seleção em falhas", async () => {
  await form("OPEN_INTEREST@1");
  let dialog = await open();
  expect(
    dialog.getByRole("button", { name: "Buscar na Binance Futures" }),
  ).toBeVisible();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar no Mockoon" }),
  );
  expect(
    dialog.getByText(/Não representa dados reais da Binance/),
  ).toBeVisible();
  expect(
    dialog.queryByLabelText("Período das observações"),
  ).not.toBeInTheDocument();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar Open Interest fictício" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByText(/MOCK de Open Interest ativo/)).toBeVisible();
  const selected = (
    screen.getByLabelText("Fonte externa indicador_1") as HTMLSelectElement
  ).value;
  expect(selected).not.toBe("");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
  server.use(
    http.post(apiBase + "/external-sources/open-interest/mockoon", () =>
      HttpResponse.json(
        { error: { message: "Mockoon indisponível" } },
        { status: 503 },
      ),
    ),
  );
  dialog = await open();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar no Mockoon" }),
  );
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar Open Interest fictício" }),
  );
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "Mockoon indisponível",
  );
  await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByLabelText("Fonte externa indicador_1")).toHaveValue(
    selected,
  );
  expect(screen.getByText(/MOCK de Open Interest ativo/)).toBeVisible();
});
