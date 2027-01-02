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
import { useState } from "react";
import { DatasetSources } from "../components/DatasetSources";
import { NewRun } from "../components/NewRun";
import { apiBase } from "../api";
import { dataset, session, runs } from "../mocks/fixtures";
import { server } from "./setup";
import { selectIndicator } from "./helpers/selectIndicator";
import { PRIOR_DAY_PROFILE, profileSourceRange } from "../profileSource";
import { breadthSourceIssue, breadthDatasetSources } from "../indicatorSources";

it("vincula uma fonte de 1m ao perfil em sessão de 1h e bloqueia envio sem fonte", async () => {
  const main = { ...dataset, interval: "1h" };
  const range = profileSourceRange(main);
  const source = {
    ...main,
    id: "minute-source",
    interval: "1m",
    first_open_time_ms: range.start,
    last_open_time_ms: range.end,
  };
  let body: unknown;
  server.use(
    http.get(apiBase + "/datasets/" + dataset.id, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({
        items: [
          source,
          main,
          { ...source, id: "wrong-symbol", symbol: "ETHUSDT" },
          {
            ...source,
            id: "missing-day",
            first_open_time_ms: range.start + 60_000,
          },
        ],
        next_cursor: null,
      }),
    ),
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], kind: "analysis" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator(PRIOR_DAY_PROFILE);
  const add = screen.getByRole("button", { name: "Adicionar indicador" });
  expect(add).toBeEnabled();
  await userEvent.click(add);
  const start = screen.getByRole("button", { name: "Iniciar processamento" });
  expect(start).toBeDisabled();
  const picker = await screen.findByLabelText("Fonte indicador_1 · BTCUSDT");
  await waitFor(() =>
    expect(within(picker).getAllByRole("option")).toHaveLength(2),
  );
  await userEvent.selectOptions(picker, source.id);
  expect(start).toBeEnabled();
  await userEvent.click(start);
  await waitFor(() =>
    expect(body).toEqual({
      indicators: [
        {
          key: "indicador_1",
          indicator_id: PRIOR_DAY_PROFILE,
          parameters: { bins: 24, value_area_fraction: "0.7" },
        },
      ],
      dataset_sources: { indicador_1: { BTCUSDT: source.id } },
    }),
  );
});

async function openProfileSearch(existing = false) {
  const main = { ...dataset, interval: "1h" };
  const range = profileSourceRange(main);
  const source = {
    ...main,
    id: "acquired-minutes",
    interval: "1m",
    first_open_time_ms: range.start,
    last_open_time_ms: range.end,
  };
  server.use(
    http.get(apiBase + "/datasets/" + dataset.id, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: existing ? [source] : [], next_cursor: null }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator(PRIOR_DAY_PROFILE);
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const bins = screen.getByLabelText("Faixas de preço");
  await userEvent.clear(bins);
  await userEvent.type(bins, "12");
  const trigger = screen.getByRole("button", { name: "Carregar fonte de 1m" });
  await userEvent.click(trigger);
  const dialog = within(
    screen.getByRole("dialog", { name: "Carregar fonte de 1m" }),
  );
  await dialog.findByLabelText("Símbolo *");
  return { dialog, source, range, bins, trigger };
}

it("busca no modal com ativo e intervalo fixos e vincula sem enviar o processamento", async () => {
  let body: unknown;
  const submitAnalysis = vi.fn();
  const { dialog, source, range, bins, trigger } = await openProfileSearch();
  server.use(
    http.post(apiBase + "/datasets/binance", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(source, { status: 201 });
    }),
    http.post(apiBase + "/sessions/:id/analyses", () => {
      submitAnalysis();
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  expect(dialog.getByLabelText("Símbolo *")).toBeDisabled();
  expect(dialog.getByLabelText("Intervalo *")).toHaveValue("1m");
  expect(dialog.getByLabelText("Intervalo *")).toBeDisabled();
  expect(dialog.getByLabelText("Início (UTC)")).toBeDisabled();
  expect(dialog.getByLabelText("Fim (UTC)")).toBeDisabled();
  expect(dialog.getByLabelText("Início (UTC)")).toHaveValue(
    new Date(range.start).toISOString().slice(0, 19).replace(/:00$/, ""),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Buscar candles" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(body).toEqual({
    symbol: dataset.symbol,
    interval: "1m",
    startTime: new Date(range.start).toISOString().replace(".000Z", "Z"),
    endTime: new Date(range.end).toISOString().replace(".000Z", "Z"),
  });
  expect(screen.getByLabelText("Fonte indicador_1 · BTCUSDT")).toHaveValue(
    source.id,
  );
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
  expect(bins).toHaveValue("12");
  expect(submitAnalysis).not.toHaveBeenCalled();
  expect(trigger).toHaveFocus();
  expect(
    screen.getByText(
      "Fonte de 1m carregada e selecionada para este indicador.",
    ),
  ).toBeVisible();
});

it("mantém o modal aberto em falha ou cobertura insuficiente e permite tentar novamente", async () => {
  const { dialog, source } = await openProfileSearch();
  server.use(
    http.post(apiBase + "/datasets/binance", () =>
      HttpResponse.json(
        {
          error: {
            code: "BINANCE_ERROR",
            message: "Binance temporariamente indisponível",
            details: null,
          },
        },
        { status: 502 },
      ),
    ),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Buscar candles" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "Binance temporariamente indisponível",
  );
  server.use(
    http.post(apiBase + "/datasets/binance", () =>
      HttpResponse.json({
        ...source,
        first_open_time_ms: source.first_open_time_ms + 60_000,
      }),
    ),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Buscar candles" }));
  await waitFor(() =>
    expect(dialog.getByRole("alert")).toHaveTextContent(
      "não cobrem o ativo, intervalo e período",
    ),
  );
  expect(screen.getByLabelText("Fonte indicador_1 · BTCUSDT")).toHaveValue("");
  await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("fecha com Escape e devolve o foco sem perder a configuração", async () => {
  const { bins, trigger, dialog } = await openProfileSearch();
  const last = dialog.getByRole("button", { name: "Cancelar" });
  last.focus();
  await userEvent.tab();
  expect(
    dialog.getByRole("button", { name: "Fechar carregamento de fonte" }),
  ).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(bins).toHaveValue("12");
});

it("importa JSON pelo formulário compartilhado e seleciona a fonte sem iniciar processamento", async () => {
  const { dialog, source, bins } = await openProfileSearch();
  let uploaded: FormData | undefined;
  const analysis = vi.fn();
  server.use(
    http.post(apiBase + "/datasets", async ({ request }) => {
      uploaded = await request.formData();
      return HttpResponse.json(source, { status: 201 });
    }),
    http.post(apiBase + "/sessions/:id/analyses", () => {
      analysis();
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  await userEvent.click(dialog.getByRole("tab", { name: "Enviar JSON" }));
  expect(dialog.getByRole("tab", { name: "Enviar JSON" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(dialog.queryByLabelText("Início (UTC)")).not.toBeInTheDocument();
  expect(dialog.getByLabelText("Símbolo *")).toBeDisabled();
  expect(dialog.getByLabelText("Intervalo *")).toHaveValue("1m");
  await userEvent.upload(
    dialog.getByLabelText(/Arquivo JSON/),
    new File(["[]"], "minutos.json", { type: "application/json" }),
  );
  fireEvent.submit(
    dialog.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(uploaded?.get("symbol")).toBe(dataset.symbol);
  expect(uploaded?.get("interval")).toBe("1m");
  expect((uploaded?.get("file") as File).name).toBe("minutos.json");
  expect(screen.getByLabelText("Fonte indicador_1 · BTCUSDT")).toHaveValue(
    source.id,
  );
  expect(bins).toHaveValue("12");
  expect(analysis).not.toHaveBeenCalled();
});

it("mostra falhas do JSON e de cobertura no modal e limpa o erro ao alternar as abas", async () => {
  const { dialog, source } = await openProfileSearch();
  server.use(
    http.post(apiBase + "/datasets", () =>
      HttpResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Candle inválido",
            details: { line: 2, field: "close" },
          },
        },
        { status: 422 },
      ),
    ),
  );
  await userEvent.click(dialog.getByRole("tab", { name: "Enviar JSON" }));
  const file = dialog.getByLabelText(/Arquivo JSON/);
  await userEvent.upload(
    file,
    new File(["[]"], "minutos.json", { type: "application/json" }),
  );
  const submit = dialog.getByRole("button", { name: "Importar candles" });
  fireEvent.submit(submit.closest("form")!);
  expect(await dialog.findByRole("alert")).toHaveTextContent("Candle inválido");
  server.use(
    http.post(apiBase + "/datasets", () =>
      HttpResponse.json({
        ...source,
        last_open_time_ms: source.last_open_time_ms - 60_000,
      }),
    ),
  );
  fireEvent.submit(submit.closest("form")!);
  await waitFor(() =>
    expect(dialog.getByRole("alert")).toHaveTextContent(
      "Envie um arquivo com a cobertura completa",
    ),
  );
  expect(screen.getByLabelText("Fonte indicador_1 · BTCUSDT")).toHaveValue("");
  await userEvent.click(dialog.getByRole("tab", { name: "Buscar na Binance" }));
  expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
  expect(dialog.getByLabelText("Início (UTC)")).not.toHaveValue("");
  await userEvent.keyboard("{ArrowRight}");
  expect(dialog.getByRole("tab", { name: "Enviar JSON" })).toHaveFocus();
  expect(dialog.getByLabelText(/Arquivo JSON/)).toHaveValue("");
});

it.each(["UP_DOWN_INTRABAR@1", "VOLUME_DELTA_INTRABAR@1", "CVD_INTRABAR@1"])(
  "vincula fonte de 1m a %s em sessão de 5m",
  async (indicatorId) => {
    const source = {
      ...dataset,
      id: "intrabar-minutes",
      interval: "1m",
      first_open_time_ms: 0,
      last_open_time_ms: dataset.last_open_time_ms + 240_000,
    };
    let body: unknown;
    server.use(
      http.get(apiBase + "/datasets", () =>
        HttpResponse.json({ items: [source], next_cursor: null }),
      ),
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { ...runs[0], kind: "analysis" },
          { status: 202 },
        );
      }),
    );
    render(<NewRun id={session.id} navigate={vi.fn()} />);
    await userEvent.click(
      await screen.findByRole("radio", { name: /Análise de indicadores/ }),
    );
    await selectIndicator(indicatorId);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    const start = screen.getByRole("button", { name: "Iniciar processamento" });
    expect(start).toBeDisabled();
    const picker = await screen.findByLabelText("Fonte indicador_1 · BTCUSDT");
    await waitFor(() =>
      expect(within(picker).getAllByRole("option")).toHaveLength(2),
    );
    await userEvent.selectOptions(picker, source.id);
    expect(start).toBeEnabled();
    await userEvent.click(start);
    await waitFor(() =>
      expect(body).toMatchObject({
        indicators: [
          { indicator_id: indicatorId, parameters: { aggregate_minutes: 5 } },
        ],
        dataset_sources: { indicador_1: { BTCUSDT: source.id } },
      }),
    );
  },
);

it.each(["CORRELATION@2"])(
  "carrega o ativo de comparação no modal de %s",
  async (indicatorId) => {
    const source = {
      ...dataset,
      id: "comparison-loaded",
      symbol: "ETHUSDT",
      base_asset: "ETH",
    };
    let body: unknown;
    let acquisition: unknown;
    server.use(
      http.post(apiBase + "/datasets/binance", async ({ request }) => {
        acquisition = await request.json();
        return HttpResponse.json(source);
      }),
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { ...runs[0], kind: "analysis" },
          { status: 202 },
        );
      }),
    );
    render(<NewRun id={session.id} navigate={vi.fn()} />);
    await userEvent.click(
      await screen.findByRole("radio", { name: /Análise de indicadores/ }),
    );
    await selectIndicator(indicatorId);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    expect(
      screen.getByText("Fonte do ativo de comparação").closest("details"),
    ).toHaveAttribute("open");
    expect(screen.getByText("Fonte pendente")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Carregar candles de ETHUSDT" }),
    );
    const dialog = within(
      screen.getByRole("dialog", { name: "Carregar fonte de 5m" }),
    );
    expect(await dialog.findByLabelText("Símbolo *")).toHaveValue("ETHUSDT");
    expect(dialog.getByLabelText("Intervalo *")).toHaveValue("5m");
    await userEvent.click(
      dialog.getByRole("button", { name: "Buscar candles" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(acquisition).toMatchObject({ symbol: "ETHUSDT", interval: "5m" });
    expect(screen.getByLabelText("Fonte indicador_1 · ETHUSDT")).toHaveValue(
      source.id,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    );
    await waitFor(() =>
      expect(body).toMatchObject({
        dataset_sources: { indicador_1: { ETHUSDT: source.id } },
      }),
    );
  },
);

it.each(["BREADTH_LINE@1", "BREADTH_RATIO@1", "BREADTH_CVI@1"])(
  "preserva os vínculos ao carregar vários ativos no modal de %s",
  async (indicatorId) => {
    server.use(
      http.get(apiBase + "/instruments", () =>
        HttpResponse.json({
          items: ["BTCUSDT", "ETHUSDT", "BNBUSDT"].map((symbol) => ({
            symbol,
            base_asset: symbol.replace("USDT", ""),
            quote_asset: "USDT",
            intervals: ["5m"],
          })),
        }),
      ),
      http.get(apiBase + "/datasets", () =>
        HttpResponse.json({ items: [], next_cursor: null }),
      ),
      http.post(apiBase + "/datasets/binance", async ({ request }) => {
        const body = (await request.json()) as { symbol: string };
        return HttpResponse.json({
          ...dataset,
          symbol: body.symbol,
          id: body.symbol + "-loaded",
        });
      }),
    );
    function Study() {
      const [sources, setSources] = useState<Record<string, string>>({});
      return (
        <DatasetSources
          study="breadth"
          indicatorId={indicatorId}
          parameters={{ universe_json: '["BTCUSDT","ETHUSDT","BNBUSDT"]' }}
          value={sources}
          onChange={setSources}
          dataset={dataset}
          interval={dataset.interval}
        />
      );
    }
    render(<Study />);
    expect(
      screen.getByText("Fontes dos ativos do universo").closest("details"),
    ).toHaveAttribute("open");
    for (const symbol of ["ETHUSDT", "BNBUSDT"]) {
      await userEvent.click(
        screen.getByRole("button", { name: `Carregar candles de ${symbol}` }),
      );
      const dialog = within(
        screen.getByRole("dialog", { name: "Carregar fonte de 5m" }),
      );
      expect(await dialog.findByLabelText("Símbolo *")).toHaveValue(symbol);
      expect(dialog.getByLabelText("Início (UTC)")).toBeDisabled();
      expect(dialog.getByLabelText("Fim (UTC)")).toBeDisabled();
      expect(dialog.getByLabelText("Início (UTC)")).toHaveValue(
        new Date(dataset.first_open_time_ms)
          .toISOString()
          .slice(0, 19)
          .replace(/:00$/, ""),
      );
      expect(dialog.getByLabelText("Fim (UTC)")).toHaveValue(
        new Date(dataset.last_open_time_ms)
          .toISOString()
          .slice(0, 19)
          .replace(/:00$/, ""),
      );
      await userEvent.click(
        dialog.getByRole("button", { name: "Buscar candles" }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    }
    expect(
      screen.queryByRole("combobox", { name: "Fonte breadth · BTCUSDT" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Candles principais da sessão selecionados automaticamente",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Fonte breadth · ETHUSDT")).toHaveValue(
      "ETHUSDT-loaded",
    );
  },
);

it.each([
  ["BREADTH_LINE@1", "BTCUSDT"],
  ["BREADTH_LINE@1", "ETHUSDT"],
  ["BREADTH_RATIO@1", "BTCUSDT"],
])(
  "reutiliza o principal %s / %s e solicita apenas as outras quatro fontes",
  async (indicatorId, mainSymbol) => {
    const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"];
    const main = { ...dataset, interval: "1h", symbol: mainSymbol };
    const sources = symbols.map((symbol) => ({
      ...main,
      id: symbol + "-hour",
      symbol,
    }));
    let body: unknown;
    server.use(
      http.get(apiBase + "/datasets/" + dataset.id, () =>
        HttpResponse.json(main),
      ),
      http.get(apiBase + "/datasets", () =>
        HttpResponse.json({ items: sources, next_cursor: null }),
      ),
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { ...runs[0], kind: "analysis" },
          { status: 202 },
        );
      }),
    );
    render(<NewRun id={session.id} navigate={vi.fn()} />);
    await userEvent.click(
      await screen.findByRole("radio", { name: /Análise de indicadores/ }),
    );
    await selectIndicator(indicatorId);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    expect(
      screen.getByText("Fontes dos ativos do universo").closest("details"),
    ).toHaveAttribute("open");
    expect(
      screen.getByText("Configurações do indicador").closest("details"),
    ).not.toHaveAttribute("open");
    await userEvent.click(screen.getByText("Configurações do indicador"));
    const universe = screen.getByRole("group", {
      name: "indicador_1 · Ativos do universo",
    });
    expect(universe).toHaveTextContent(symbols.join(", "));
    expect(
      screen.queryByLabelText("indicador_1 · Universo fixo (JSON)"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Importar indicador_1 · Universo fixo (JSON)"),
    ).not.toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Iniciar processamento" });
    expect(start).toBeDisabled();
    expect(screen.getByText("1 de 5 fontes selecionadas.")).toBeVisible();
    expect(
      screen.queryByRole("combobox", {
        name: `Fonte indicador_1 · ${mainSymbol}`,
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Candles principais da sessão selecionados automaticamente",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", {
        name: `Carregar candles de ${mainSymbol}`,
      }),
    ).not.toBeInTheDocument();
    for (const [index, symbol] of symbols
      .filter((symbol) => symbol !== mainSymbol)
      .entries()) {
      expect(
        screen.getByRole("button", { name: `Carregar candles de ${symbol}` }),
      ).toBeVisible();
      const picker = screen.getByLabelText(`Fonte indicador_1 · ${symbol}`);
      await waitFor(() =>
        expect(within(picker).getAllByRole("option")).toHaveLength(2),
      );
      await userEvent.selectOptions(picker, symbol + "-hour");
      if (index < 3) expect(start).toBeDisabled();
    }
    expect(start).toBeEnabled();
    expect(screen.getByText("5 de 5 fontes selecionadas.")).toBeVisible();
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte indicador_1 · XRPUSDT"),
      "",
    );
    expect(start).toBeDisabled();
    expect(universe).toHaveTextContent(symbols.join(", "));
    await userEvent.selectOptions(
      screen.getByLabelText("Fonte indicador_1 · XRPUSDT"),
      "XRPUSDT-hour",
    );
    await userEvent.click(start);
    await waitFor(() =>
      expect(body).toMatchObject({
        indicators: [
          expect.objectContaining({
            parameters: expect.objectContaining({
              universe_json: JSON.stringify(symbols),
              snapshot_json: "[]",
            }),
          }),
        ],
        dataset_sources: {
          indicador_1: Object.fromEntries(
            symbols.map((symbol) => [
              symbol,
              symbol === mainSymbol ? main.id : symbol + "-hour",
            ]),
          ),
        },
      }),
    );
  },
);

it("remove observações manuais e exige as fontes antes de enviar o processamento", async () => {
  const createAnalysis = vi.fn(() =>
    HttpResponse.json(runs[0], { status: 202 }),
  );
  server.use(http.post(apiBase + "/sessions/:id/analyses", createAnalysis));
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator("BREADTH_RATIO@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.click(screen.getByText("Configurações do indicador"));
  expect(
    screen.queryByLabelText("indicador_1 · Observações externas (JSON)"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText(
      "Importar indicador_1 · Observações externas (JSON)",
    ),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("group", { name: "indicador_1 · Ativos do universo" }),
  ).toHaveTextContent("BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT, XRPUSDT");
  expect(
    screen.queryByText("Observações manuais fornecidas."),
  ).not.toBeInTheDocument();
  const start = screen.getByRole("button", { name: "Iniciar processamento" });
  expect(start).toBeDisabled();
  fireEvent.submit(start.closest("form")!);
  expect(createAnalysis).not.toHaveBeenCalled();
  expect(start).toBeDisabled();
});

it("um snapshot manual anterior não substitui os vínculos obrigatórios", () => {
  const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"];
  const parameters = {
    universe_json: JSON.stringify(symbols),
    snapshot_json: JSON.stringify([
      {
        open_time_ms: dataset.first_open_time_ms,
        close_time_ms: dataset.first_open_time_ms + 299999,
        assets: Object.fromEntries(
          symbols.map((symbol) => [
            symbol,
            { close: "100", quote_volume: "1000" },
          ]),
        ),
      },
    ]),
  };
  const sources = breadthDatasetSources("BREADTH_LINE@1", parameters, dataset);
  expect(sources).toEqual({ BTCUSDT: dataset.id });
  expect(breadthSourceIssue("BREADTH_LINE@1", parameters, sources)).toBe(
    "Selecione as fontes restantes: ETHUSDT, BNBUSDT, SOLUSDT, XRPUSDT.",
  );
  expect(breadthSourceIssue("BREADTH_LINE@1", parameters, {})).toContain(
    "BTCUSDT",
  );
});

it("oferece reutilizar uma fonte existente antes de repetir a busca e evita duplicá-la no seletor", async () => {
  const { dialog, source } = await openProfileSearch(true);
  const acquire = vi.fn();
  server.use(
    http.post(apiBase + "/datasets/binance", () => {
      acquire();
      return HttpResponse.json(source);
    }),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Buscar candles" }));
  expect(
    dialog.getByRole("region", { name: "Fonte já disponível" }),
  ).toBeVisible();
  expect(acquire).not.toHaveBeenCalled();
  await userEvent.click(
    dialog.getByRole("button", { name: "Usar fonte existente" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByText(
      "Fonte já cadastrada reutilizada e selecionada. Nenhum dataset duplicado foi criado.",
    ),
  ).toBeVisible();
  const picker = screen.getByLabelText("Fonte indicador_1 · BTCUSDT");
  expect(picker).toHaveValue(source.id);
  expect(
    within(picker)
      .getAllByRole("option")
      .filter((option) => (option as HTMLOptionElement).value === source.id),
  ).toHaveLength(1);
  expect(acquire).not.toHaveBeenCalled();
});

it("permite buscar novamente por escolha explícita e informa quando a API reutiliza o mesmo dataset", async () => {
  const { dialog, source } = await openProfileSearch(true);
  const acquire = vi.fn();
  server.use(
    http.post(apiBase + "/datasets/binance", () => {
      acquire();
      return HttpResponse.json(source);
    }),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Buscar candles" }));
  expect(acquire).not.toHaveBeenCalled();
  await userEvent.click(
    dialog.getByRole("button", { name: "Buscar novamente na Binance" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(acquire).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Fonte já cadastrada reutilizada/)).toBeVisible();
});

it.each([true, false])(
  "distingue conteúdo JSON já cadastrado de conteúdo novo retornado pela API (reuso=%s)",
  async (reused) => {
    const { dialog, source } = await openProfileSearch(true);
    const result = { ...source, id: reused ? source.id : "new-content" };
    server.use(
      http.post(apiBase + "/datasets", () => HttpResponse.json(result)),
    );
    await userEvent.click(dialog.getByRole("tab", { name: "Enviar JSON" }));
    await userEvent.upload(
      dialog.getByLabelText(/Arquivo JSON/),
      new File(["[]"], "mesmo-nome.json", { type: "application/json" }),
    );
    fireEvent.submit(
      dialog.getByRole("button", { name: "Importar candles" }).closest("form")!,
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Fonte indicador_1 · BTCUSDT")).toHaveValue(
      result.id,
    );
    if (reused)
      expect(screen.getByText(/Fonte já cadastrada reutilizada/)).toBeVisible();
    else {
      expect(
        screen.queryByText(/Fonte já cadastrada reutilizada/),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(
          "Fonte de 1m carregada e selecionada para este indicador.",
        ),
      ).toBeVisible();
    }
  },
);

it("recorta a cobertura pela janela salva e envia o período escolhido", async () => {
  const day = Date.UTC(2026, 10, 24);
  const main = {
    ...dataset,
    interval: "1h",
    first_open_time_ms: day,
    last_open_time_ms: day + 47 * 3600000,
    candle_count: 48,
  };
  const window = {
    id: "recent",
    session_id: session.id,
    name: "Janela recente",
    start_time_ms: day + 10 * 3600000,
    end_time_ms: day + 15 * 3600000,
  };
  const source = {
    ...main,
    id: "short-source",
    interval: "1m",
    first_open_time_ms: day - 86400000,
    last_open_time_ms: day - 60000,
    candle_count: 1440,
  };
  let body: Record<string, unknown> | undefined;
  server.use(
    http.get(apiBase + "/datasets/" + dataset.id, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + "/sessions/:id/time-windows", () =>
      HttpResponse.json({ items: [window] }),
    ),
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: [source], next_cursor: null }),
    ),
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(
        { ...runs[0], kind: "analysis" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator(PRIOR_DAY_PROFILE);
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const period = await screen.findByLabelText("Período do processamento");
  await waitFor(() => expect(period).toBeEnabled());
  expect(screen.getByText(/^Cobertura necessária:/)).toHaveTextContent(
    "2026-11-23 00:00:00 UTC até 2026-11-24 23:59:00 UTC",
  );
  const picker = await screen.findByLabelText("Fonte indicador_1 · BTCUSDT");
  expect(within(picker).getAllByRole("option")).toHaveLength(1);
  await userEvent.selectOptions(period, window.id);
  expect(
    screen.getByText(/^Cobertura necessária para a janela selecionada/),
  ).toHaveTextContent(
    "Cobertura necessária para a janela selecionada (Janela recente): 2026-11-23 00:00:00 UTC até 2026-11-23 23:59:00 UTC",
  );
  await waitFor(() =>
    expect(within(picker).getAllByRole("option")).toHaveLength(2),
  );
  await userEvent.selectOptions(picker, source.id);
  await userEvent.selectOptions(period, "");
  expect(screen.getByText(/^Cobertura necessária:/)).toHaveTextContent(
    "2026-11-23 00:00:00 UTC até 2026-11-24 23:59:00 UTC",
  );
  expect(
    screen.queryByText(/^Cobertura necessária para a janela selecionada/),
  ).not.toBeInTheDocument();
  expect(picker).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  await userEvent.selectOptions(period, window.id);
  await userEvent.click(
    screen.getByRole("button", { name: "Carregar fonte de 1m" }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByLabelText("Início (UTC)")).toHaveValue(
    "2026-11-23T00:00",
  );
  expect(dialog.getByLabelText("Fim (UTC)")).toHaveValue("2026-11-23T23:59");
  expect(dialog.getByLabelText("Início (UTC)")).toBeDisabled();
  expect(dialog.getByLabelText("Fim (UTC)")).toBeDisabled();
  await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  await userEvent.selectOptions(picker, source.id);
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(body?.time_window_id).toBe(window.id));
  expect(body?.dataset_sources).toEqual({
    indicador_1: { BTCUSDT: source.id },
  });
});
