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
    maker_buy_filled: false,
    maker_sell_filled: false,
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
  const modal = screen.getByRole("dialog", { name: "Carregar Market Making" });
  const dialog = within(modal);
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
  const reference = dialog.getByLabelText(
    "Candles de referência do Market Making",
  ) as HTMLSelectElement;
  await waitFor(() =>
    expect(
      Array.from(reference.options).some((option) => option.value === id),
    ).toBe(true),
  );
  await userEvent.selectOptions(reference, id);
  expect(screen.getByRole("dialog", { name: "Carregar Market Making" })).toBe(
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
  const file = new File([snapshot], "market-making.json", {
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

it("importa, salva, reabre e edita Market Making preservando decimais e execuções anteriores", async () => {
  const navigate = vi.fn();
  const view = render(
    <StrategyDetail
      id="MARKET_MAKING@1"
      source="catalog"
      navigate={navigate}
    />,
  );
  const form = await editor();
  expect(
    within(form).getByRole("heading", { name: "Fonte de Market Making" }),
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
  fireEvent.change(screen.getByLabelText(/Stop no fechamento/), {
    target: { value: "6" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar configuração" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  const saved = (await api.combinations())[0];
  expect(saved.strategy_id).toBe("MARKET_MAKING@1");
  expect(saved.kind).toBe("strategy");
  expect(saved.parameters.auxiliary_json).toBe(raw);
  expect(saved.auxiliary_filename).toBe("market-making.json");
  expect(saved.parameters.stop_pct).toBe("6");
  const run = await api.createRun(session.id, { combination_id: saved.id });
  view.unmount();
  render(<StrategyDetail id={saved.id} source="saved" navigate={vi.fn()} />);
  const composition = within(
    await screen.findByRole("region", { name: "Composição e parâmetros" }),
  );
  expect(composition.getByText("Fonte de Market Making")).toBeVisible();
  expect(composition.getByText("market-making.json")).toBeVisible();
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
  expect(screen.getByText(/Fonte salva: market-making.json/)).toBeVisible();
  await chooseReference();
  const option = await screen.findByRole("option", {
    name: /market-making.json ·/,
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
  fireEvent.change(screen.getByLabelText(/Stop no fechamento/), {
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
  expect((await api.combinations())[0].parameters.stop_pct).toBe("7");
  const historical = await request<Run>(`/runs/${run.id}`);
  expect(historical.combination_snapshot).toEqual(saved);
  expect(historical.parameters.auxiliary_json).toBe(raw);
});

it("rejeita arquivos sem cobertura e restaura padrões descartando a fonte selecionada", async () => {
  render(
    <StrategyDetail
      id="MARKET_MAKING@1"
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
    screen.queryByText(/observações selecionadas · market-making.json/),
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
    <StrategyDetail id="MARKET_MAKING@1" source="catalog" navigate={vi.fn()} />,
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
  id: "tutorial-10",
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
      http.get(apiBase + "/external-sources/market-making/replay-context", () =>
        HttpResponse.json(replayContext),
      ),
    );
    render(
      <StrategyDetail
        id="MARKET_MAKING@1"
        source="catalog"
        navigate={vi.fn()}
      />,
    );
    await editor();
    await openSource();
    const modal = screen.getByRole("dialog", {
      name: "Carregar Market Making",
    });
    const dialog = within(modal);
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Market Making"),
      "mock",
    );
    await dialog.findByText(/Replay Market Making 10 identificado/);
    expect(dialog.getByLabelText("Símbolo de Market Making")).toHaveValue(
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
      dialog.getByLabelText("Candles de referência do Market Making"),
    ).toHaveValue(kind === "unique" ? replayDataset.id : "");
    if (kind !== "unique")
      expect(
        dialog.getByRole("button", { name: "Consultar e carregar fonte" }),
      ).toBeDisabled();
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Market Making"),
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
    http.get(apiBase + "/external-sources/market-making/replay-context", () =>
      HttpResponse.json(replayContext),
    ),
  );
  render(
    <StrategyDetail id="MARKET_MAKING@1" source="catalog" navigate={vi.fn()} />,
  );
  await editor();
  await chooseReference(dataset.id);
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Market Making" }),
  );
  await userEvent.selectOptions(
    dialog.getByLabelText("Fonte da consulta de Market Making"),
    "mock",
  );
  await dialog.findByText(/Replay Market Making 10 identificado/);
  expect(
    dialog.getByLabelText("Candles de referência do Market Making"),
  ).toHaveValue(dataset.id);
  expect(dialog.getByLabelText("Período das observações")).toHaveValue(
    dataset.interval,
  );
});

it("consulta o Mockoon HTTP/WebSocket pela API e salva a fonte sem iniciar execução", async () => {
  let body: unknown;
  server.use(
    http.post(
      apiBase + "/external-sources/market-making/mockoon",
      async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          id: "mm10-source",
          indicator_id: "MARKET_MAKING@1",
          symbol: dataset.symbol,
          currency: "USDT",
          name: "Demonstração — Mockoon Market Making 10",
          source: "MOCK_MARKET_MAKING@1 — HTTP/WebSocket",
          snapshot_json: raw,
          observation_count: candles.length,
          synthetic: true,
        });
      },
    ),
  );
  const navigate = vi.fn();
  render(
    <StrategyDetail
      id="MARKET_MAKING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={navigate}
    />,
  );
  await editor();
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Market Making" }),
  );
  expect(
    dialog.getByLabelText("Fonte da consulta de Market Making"),
  ).toHaveValue("mock");
  expect(
    dialog.queryByLabelText("Candles de referência do Market Making"),
  ).not.toBeInTheDocument();
  await userEvent.click(
    dialog.getByRole("button", { name: "Consultar e carregar fonte" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(body).toEqual({ dataset_id: dataset.id });
  expect(navigate).not.toHaveBeenCalled();
  expect(await api.combinations()).toEqual([]);
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar configuração" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect((await api.combinations())[0].parameters.auxiliary_json).toBe(raw);
  expect((await api.combinations())[0].auxiliary_filename).toBe(
    "Demonstração — Mockoon Market Making 10",
  );
});

it("exibe o mesmo modal e mantém a opção oficial informativa sem consultar conta", async () => {
  const acquired = vi.fn();
  server.use(
    http.post(apiBase + "/external-sources/market-making/mockoon", () => {
      acquired();
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  render(
    <StrategyDetail
      id="MARKET_MAKING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={vi.fn()}
    />,
  );
  await editor();
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Market Making" }),
  );
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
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
  expect(dialog.getByLabelText("Arquivo de observações JSON")).toBeVisible();
});

it("rejeita flags de preenchimento sem booleanos estritos", async () => {
  render(
    <StrategyDetail
      id="MARKET_MAKING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={vi.fn()}
    />,
  );
  await editor();
  const rows = JSON.parse(raw);
  rows[0].maker_buy_filled = "true";
  await uploadSource(JSON.stringify(rows));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "maker_buy_filled",
  );
  expect(await api.combinations()).toEqual([]);
});
