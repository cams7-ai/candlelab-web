import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, expect, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { api, apiBase, request } from "../api";
import { StrategyDetail } from "../components/StrategyDetail";
import { candles, dataset, session } from "../mocks/fixtures";
import type { Run } from "../types";
import { server } from "./setup";

const raw = JSON.stringify(
  candles.map((c) => ({
    open_time_ms: c.open_time_ms,
    bid: "100.000000000001",
    ask: "101",
    bid_b: "102.000000000001",
    ask_b: "103",
    capacity_base: "0.01",
  })),
);
const returnTo = `/strategies?returnTo=${encodeURIComponent(`/sessions/${session.id}/runs/new`)}`;
async function editor() {
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Criar configuração personalizada",
    }),
  );
  return screen.getByRole("region", {
    name: "Nova configuração personalizada",
  });
}
async function openSource() {
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
}
async function chooseReference(id = dataset.id) {
  await openSource();
  const modal = screen.getByRole("dialog", { name: "Carregar Arbitragem" });
  const dialog = within(modal);
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
  const reference = dialog.getByLabelText(
    "Candles de referência da Arbitragem",
  ) as HTMLSelectElement;
  await waitFor(() =>
    expect(
      Array.from(reference.options).some((option) => option.value === id),
    ).toBe(true),
  );
  await userEvent.selectOptions(reference, id);
  expect(screen.getByRole("dialog", { name: "Carregar Arbitragem" })).toBe(
    modal,
  );
  const close = dialog.getByRole("button", {
    name: "Fechar carregamento de observações",
  });
  await waitFor(() => expect(close).toBeEnabled());
  await userEvent.click(close);
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
}
async function uploadSource(snapshot = raw) {
  await openSource();
  await userEvent.click(screen.getByRole("button", { name: "Enviar JSON" }));
  const file = new File([snapshot], "arbitragem.json", {
    type: "application/json",
  });
  Object.defineProperty(file, "text", { value: async () => snapshot });
  await userEvent.upload(
    screen.getByLabelText("Arquivo de observações JSON"),
    file,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Selecionar fonte" }),
  );
}

it("importa, salva, reabre e edita Arbitragem preservando decimais e execuções anteriores", async () => {
  const navigate = vi.fn();
  const view = render(
    <StrategyDetail id="ARBITRAGE@1" source="catalog" navigate={navigate} />,
  );
  const form = await editor();
  expect(
    within(form).getByRole("heading", { name: "Fonte de Arbitragem" }),
  ).toBeVisible();
  expect(
    within(form).getByRole("button", { name: /Carregar fonte/ }),
  ).toBeEnabled();
  expect(
    within(form).queryByText("Selecione os candles de referência"),
  ).not.toBeInTheDocument();
  expect(within(form).queryByRole("radio")).not.toBeInTheDocument();
  expect(
    within(form).queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Salvar configuração" }),
  ).toBeDisabled();
  await chooseReference();
  await uploadSource();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Margem líquida mínima/), {
    target: { value: "6" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar configuração" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  const saved = (await api.combinations())[0];
  expect(saved.strategy_id).toBe("ARBITRAGE@1");
  expect(saved.kind).toBe("strategy");
  expect(saved.parameters.auxiliary_json).toBe(raw);
  expect(saved.auxiliary_filename).toBe("arbitragem.json");
  expect(saved.parameters.min_edge_bps).toBe("6");
  const run = await api.createRun(session.id, { combination_id: saved.id });
  view.unmount();
  render(<StrategyDetail id={saved.id} source="saved" navigate={vi.fn()} />);
  const composition = within(
    await screen.findByRole("region", { name: "Composição e parâmetros" }),
  );
  expect(composition.getByText("Fonte de Arbitragem")).toBeVisible();
  expect(composition.getByText("arbitragem.json")).toBeVisible();
  expect(
    composition.getByText(`${candles.length} observações importadas`),
  ).toBeVisible();
  expect(
    composition.queryByText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  expect(composition.queryByText(raw)).not.toBeInTheDocument();
  await userEvent.click(
    await screen.findByRole("button", { name: "Editar parâmetros" }),
  );
  expect(screen.getByText(/Fonte salva: arbitragem.json/)).toBeVisible();
  await chooseReference();
  const option = await screen.findByRole("option", {
    name: /arbitragem.json ·/,
  });
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
    (option as HTMLOptionElement).value,
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Salvar configuração" }),
    ).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText(/Margem líquida mínima/), {
    target: { value: "7" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar configuração" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByLabelText("Nome da configuração"),
    ).not.toBeInTheDocument(),
  );
  expect((await api.combinations())[0].parameters.min_edge_bps).toBe("7");
  const historical = await request<Run>(`/runs/${run.id}`);
  expect(historical.combination_snapshot).toEqual(saved);
  expect(historical.parameters.auxiliary_json).toBe(raw);
});

it.each(["official", "mock"] as const)(
  "carrega a fonte %s para os candles da sessão sem salvar a configuração automaticamente",
  async (mode) => {
    let body: unknown;
    server.use(
      http.get(apiBase + "/external-sources/arbitrage/collection", () =>
        HttpResponse.json({
          status: "COMPLETED",
          mode,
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
          method: "SPOT_TOP_BOOK_FLOW60S@1",
        }),
      ),
      http.post(
        apiBase + "/external-sources/arbitrage/spot",
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({
            id: "arbitrage-" + mode,
            indicator_id: "ARBITRAGE@1",
            symbol: dataset.symbol,
            currency: "USDT",
            name:
              mode === "mock"
                ? "Demonstração — Mockoon Arbitragem 08"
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
    render(
      <StrategyDetail
        id="ARBITRAGE@1"
        source="catalog"
        returnTo={returnTo}
        navigate={navigate}
      />,
    );
    await editor();
    await openSource();
    expect(
      screen.queryByLabelText("Candles de referência da Arbitragem"),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte da consulta de Arbitragem"),
      mode,
    );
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
    expect(body).toEqual({ dataset_id: dataset.id, mode });
    expect(await api.combinations()).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Salvar configuração" }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect((await api.combinations())[0].parameters.auxiliary_json).toBe(raw);
  },
);

it("rejeita arquivos sem cobertura e restaura padrões descartando a fonte selecionada", async () => {
  render(
    <StrategyDetail
      id="ARBITRAGE@1"
      source="catalog"
      returnTo={returnTo}
      navigate={vi.fn()}
    />,
  );
  await editor();
  await uploadSource();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await uploadSource(JSON.stringify(JSON.parse(raw).slice(1)));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "exatamente uma observação",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Fechar carregamento de observações" }),
  );
  expect(
    screen.getByRole("button", { name: "Salvar configuração" }),
  ).toBeEnabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Restaurar padrões" }),
  );
  expect(
    screen.getByRole("button", { name: "Salvar configuração" }),
  ).toBeDisabled();
  expect(screen.getByText("Fonte pendente")).toBeVisible();
  expect(
    screen.queryByText(/observações selecionadas · arbitragem.json/),
  ).not.toBeInTheDocument();
});

it("bloqueia salvar ao trocar para candles de outro período sem perder o snapshot", async () => {
  const other = {
    ...dataset,
    id: "other-period",
    first_open_time_ms: dataset.first_open_time_ms + 300000,
    last_open_time_ms: dataset.last_open_time_ms + 300000,
  };
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: [dataset, other], next_cursor: null }),
    ),
  );
  render(
    <StrategyDetail id="ARBITRAGE@1" source="catalog" navigate={vi.fn()} />,
  );
  await editor();
  await chooseReference();
  await uploadSource();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("button", { name: "Salvar configuração" }),
  ).toBeEnabled();
  await chooseReference(other.id);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Salvar configuração" }),
    ).toBeDisabled(),
  );
  await chooseReference(dataset.id);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Salvar configuração" }),
    ).toBeEnabled(),
  );
});

it("abre diretamente as abas padrão sem etapa intermediária e preserva a fonte escolhida ao definir referência", async () => {
  render(
    <StrategyDetail id="ARBITRAGE@1" source="catalog" navigate={vi.fn()} />,
  );
  await editor();
  await openSource();
  const modal = screen.getByRole("dialog", { name: "Carregar Arbitragem" });
  const dialog = within(modal);
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(dialog.getByLabelText("Fonte da consulta de Arbitragem")).toHaveValue(
    "official",
  );
  expect(
    dialog.getByRole("option", { name: "Binance + OKX oficiais · Spot" }),
  ).toBeInTheDocument();
  expect(
    dialog.getByRole("option", {
      name: "Demonstração — Mockoon Arbitragem 08",
    }),
  ).toBeInTheDocument();
  expect(dialog.getByLabelText("Símbolo de Arbitragem")).toHaveValue("");
  expect(dialog.getByLabelText("Período das observações")).toHaveValue("");
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
  expect(
    dialog.getByRole("button", { name: "Carregar observações coletadas" }),
  ).toBeDisabled();
  await userEvent.selectOptions(
    dialog.getByLabelText("Fonte da consulta de Arbitragem"),
    "mock",
  );
  const reference = dialog.getByLabelText(
    "Candles de referência da Arbitragem",
  ) as HTMLSelectElement;
  await waitFor(() =>
    expect(
      Array.from(reference.options).some(
        (option) => option.value === dataset.id,
      ),
    ).toBe(true),
  );
  await userEvent.selectOptions(reference, dataset.id);
  expect(screen.getByRole("dialog", { name: "Carregar Arbitragem" })).toBe(
    modal,
  );
  expect(dialog.getByLabelText("Fonte da consulta de Arbitragem")).toHaveValue(
    "mock",
  );
  expect(dialog.getByLabelText("Símbolo de Arbitragem")).toHaveValue(
    dataset.symbol,
  );
  expect(dialog.getByLabelText("Período das observações")).toHaveValue(
    dataset.interval,
  );
  expect(
    Date.parse(
      (
        dialog.getByLabelText(
          "Início das observações (UTC)",
        ) as HTMLInputElement
      ).value + "Z",
    ),
  ).toBe(dataset.first_open_time_ms);
  expect(
    Date.parse(
      (dialog.getByLabelText("Fim das observações (UTC)") as HTMLInputElement)
        .value + "Z",
    ),
  ).toBe(dataset.last_open_time_ms);
  await userEvent.click(dialog.getByRole("button", { name: "Enviar JSON" }));
  expect(dialog.getByLabelText("Origem das observações")).toBeVisible();
  expect(dialog.getByLabelText("Arquivo de observações JSON")).toBeVisible();
});

const replayContext = {
  available: true,
  symbol: "BTCUSDT",
  interval: "1h",
  first_open_time_ms: 1768176000000,
  last_open_time_ms: 1768410000000,
  candle_count: 66,
};
const replayDataset = {
  ...dataset,
  id: "tutorial-08",
  interval: "1h",
  first_open_time_ms: replayContext.first_open_time_ms,
  last_open_time_ms: replayContext.last_open_time_ms,
  candle_count: 66,
};

it.each(["unique", "ambiguous", "missing"])(
  "preenche o período do replay sem referência manual: %s",
  async (kind) => {
    const candidates =
      kind === "unique"
        ? [replayDataset]
        : kind === "ambiguous"
          ? [
              replayDataset,
              {
                ...replayDataset,
                id: "other-tutorial",
                content_hash: "different",
              },
            ]
          : [dataset];
    server.use(
      http.get(apiBase + "/datasets", () =>
        HttpResponse.json({ items: candidates, next_cursor: null }),
      ),
      http.get(apiBase + "/external-sources/arbitrage/replay-context", () =>
        HttpResponse.json(replayContext),
      ),
    );
    render(
      <StrategyDetail id="ARBITRAGE@1" source="catalog" navigate={vi.fn()} />,
    );
    await editor();
    await openSource();
    const modal = screen.getByRole("dialog", { name: "Carregar Arbitragem" });
    const dialog = within(modal);
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Arbitragem"),
      "mock",
    );
    await dialog.findByText(/Replay Arbitragem 08 identificado/);
    expect(dialog.getByLabelText("Símbolo de Arbitragem")).toHaveValue(
      "BTCUSDT",
    );
    expect(dialog.getByLabelText("Período das observações")).toHaveValue("1h");
    expect(
      Date.parse(
        (
          dialog.getByLabelText(
            "Início das observações (UTC)",
          ) as HTMLInputElement
        ).value + "Z",
      ),
    ).toBe(1768176000000);
    expect(
      Date.parse(
        (dialog.getByLabelText("Fim das observações (UTC)") as HTMLInputElement)
          .value + "Z",
      ),
    ).toBe(1768410000000);
    expect(
      dialog.getByLabelText("Candles de referência da Arbitragem"),
    ).toHaveValue(kind === "unique" ? replayDataset.id : "");
    if (kind !== "unique")
      expect(
        dialog.getByRole("button", { name: "Carregar observações coletadas" }),
      ).toBeDisabled();
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Arbitragem"),
      "official",
    );
    await waitFor(() =>
      expect(dialog.getByLabelText("Período das observações")).toHaveValue(""),
    );
    expect(dialog.getByLabelText("Início das observações (UTC)")).toHaveValue(
      "",
    );
  },
);

it("não substitui uma referência manual ao identificar o replay", async () => {
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: [dataset, replayDataset], next_cursor: null }),
    ),
    http.get(apiBase + "/external-sources/arbitrage/replay-context", () =>
      HttpResponse.json(replayContext),
    ),
  );
  render(
    <StrategyDetail id="ARBITRAGE@1" source="catalog" navigate={vi.fn()} />,
  );
  await editor();
  await chooseReference(dataset.id);
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Arbitragem" }),
  );
  await userEvent.selectOptions(
    dialog.getByLabelText("Fonte da consulta de Arbitragem"),
    "mock",
  );
  await dialog.findByText(/Replay Arbitragem 08 identificado/);
  expect(
    dialog.getByLabelText("Candles de referência da Arbitragem"),
  ).toHaveValue(dataset.id);
  expect(dialog.getByLabelText("Período das observações")).toHaveValue(
    dataset.interval,
  );
});
