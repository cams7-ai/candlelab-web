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
    probability: "0.700000000001",
    trained_until_ms: 0,
    model_id: "test-model",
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
  const modal = screen.getByRole("dialog", {
    name: "Carregar Machine Learning",
  });
  const dialog = within(modal);
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
  const reference = dialog.getByLabelText(
    "Candles de referência do Machine Learning",
  ) as HTMLSelectElement;
  await waitFor(() =>
    expect(
      Array.from(reference.options).some((option) => option.value === id),
    ).toBe(true),
  );
  await userEvent.selectOptions(reference, id);
  expect(
    screen.getByRole("dialog", { name: "Carregar Machine Learning" }),
  ).toBe(modal);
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
  const file = new File([snapshot], "machine-learning.json", {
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

it("importa, salva, reabre e edita Machine Learning preservando decimais e execuções anteriores", async () => {
  const navigate = vi.fn();
  const view = render(
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      navigate={navigate}
    />,
  );
  const form = await editor();
  expect(
    within(form).getByRole("heading", { name: "Fonte de Machine Learning" }),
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
  expect(saved.strategy_id).toBe("MACHINE_LEARNING@1");
  expect(saved.kind).toBe("strategy");
  expect(saved.parameters.auxiliary_json).toBe(raw);
  expect(saved.auxiliary_filename).toBe("machine-learning.json");
  expect(saved.parameters.stop_pct).toBe("6");
  const run = await api.createRun(session.id, { combination_id: saved.id });
  view.unmount();
  render(<StrategyDetail id={saved.id} source="saved" navigate={vi.fn()} />);
  const composition = within(
    await screen.findByRole("region", { name: "Composição e parâmetros" }),
  );
  expect(composition.getByText("Fonte de Machine Learning")).toBeVisible();
  expect(composition.getByText("machine-learning.json")).toBeVisible();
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
  expect(screen.getByText(/Fonte salva: machine-learning.json/)).toBeVisible();
  await chooseReference();
  const option = await screen.findByRole("option", {
    name: /machine-learning.json ·/,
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
      id="MACHINE_LEARNING@1"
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
    screen.queryByText(/observações selecionadas · machine-learning.json/),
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
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      navigate={vi.fn()}
    />,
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
  id: "tutorial-12",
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
      http.get(
        apiBase + "/external-sources/machine-learning/replay-context",
        () => HttpResponse.json(replayContext),
      ),
    );
    render(
      <StrategyDetail
        id="MACHINE_LEARNING@1"
        source="catalog"
        navigate={vi.fn()}
      />,
    );
    await editor();
    await openSource();
    const modal = screen.getByRole("dialog", {
      name: "Carregar Machine Learning",
    });
    const dialog = within(modal);
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Machine Learning"),
      "mock",
    );
    await dialog.findByText(/Replay Machine Learning 12 identificado/);
    expect(dialog.getByLabelText("Símbolo de Machine Learning")).toHaveValue(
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
      dialog.getByLabelText("Candles de referência do Machine Learning"),
    ).toHaveValue(kind === "unique" ? replayDataset.id : "");
    if (kind !== "unique")
      expect(
        dialog.getByRole("button", { name: "Consultar e carregar fonte" }),
      ).toBeDisabled();
    await userEvent.selectOptions(
      dialog.getByLabelText("Fonte da consulta de Machine Learning"),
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
    http.get(
      apiBase + "/external-sources/machine-learning/replay-context",
      () => HttpResponse.json(replayContext),
    ),
  );
  render(
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      navigate={vi.fn()}
    />,
  );
  await editor();
  await chooseReference(dataset.id);
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Machine Learning" }),
  );
  await userEvent.selectOptions(
    dialog.getByLabelText("Fonte da consulta de Machine Learning"),
    "mock",
  );
  await dialog.findByText(/Replay Machine Learning 12 identificado/);
  expect(
    dialog.getByLabelText("Candles de referência do Machine Learning"),
  ).toHaveValue(dataset.id);
  expect(dialog.getByLabelText("Período das observações")).toHaveValue(
    dataset.interval,
  );
});

it("consulta o Mockoon HTTP/WebSocket pela API e salva a fonte sem iniciar execução", async () => {
  let body: unknown;
  server.use(
    http.post(
      apiBase + "/external-sources/machine-learning/mockoon",
      async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          id: "ml12-source",
          indicator_id: "MACHINE_LEARNING@1",
          symbol: dataset.symbol,
          currency: "USDT",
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
  render(
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={navigate}
    />,
  );
  await editor();
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Machine Learning" }),
  );
  expect(
    dialog.getByLabelText("Fonte da consulta de Machine Learning"),
  ).toHaveValue("mock");
  expect(
    dialog.queryByLabelText("Candles de referência do Machine Learning"),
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
    "Demonstração — Mockoon Machine Learning 12",
  );
});

it("exibe o mesmo modal e mantém a opção oficial informativa sem consultar provedor", async () => {
  const acquired = vi.fn();
  server.use(
    http.post(apiBase + "/external-sources/machine-learning/mockoon", () => {
      acquired();
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  render(
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={vi.fn()}
    />,
  );
  await editor();
  await openSource();
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar Machine Learning" }),
  );
  expect(dialog.getByRole("button", { name: "Consultar fonte" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Enviar JSON" })).toBeVisible();
  expect(
    dialog.queryByRole("button", { name: "Continuar" }),
  ).not.toBeInTheDocument();
  const selector = dialog.getByLabelText(
    "Fonte da consulta de Machine Learning",
  );
  expect(selector).toHaveValue("mock");
  await userEvent.selectOptions(selector, "official");
  expect(dialog.getByRole("status")).toHaveTextContent(
    "Fonte oficial não configurada",
  );
  const unavailable = dialog.getByRole("button", {
    name: "Fonte oficial não configurada",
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

it.each([
  { probability: "1.1" },
  { probability: 0.7 },
  { trained_until_ms: candles[0].open_time_ms },
  { model_id: "" },
])("rejeita previsões inválidas: %j", async (change) => {
  render(
    <StrategyDetail
      id="MACHINE_LEARNING@1"
      source="catalog"
      returnTo={returnTo}
      navigate={vi.fn()}
    />,
  );
  await editor();
  const rows = JSON.parse(raw);
  Object.assign(rows[0], change);
  await uploadSource(JSON.stringify(rows));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(await api.combinations()).toEqual([]);
  expect(
    screen.getByRole("button", { name: "Salvar configuração" }),
  ).toBeDisabled();
});
