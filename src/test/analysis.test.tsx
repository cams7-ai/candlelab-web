import { selectIndicator } from "./helpers/selectIndicator";
import { downloadAnalysisExport } from "../analysisExport";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { NewRun } from "../components/NewRun";
import { SessionDetail } from "../components/SessionDetail";
import { apiBase } from "../api";
import { ANALYSIS_ID } from "../analysis";
import { runs, session, candles, dataset } from "../mocks/fixtures";
import { server } from "./setup";
vi.mock("../analysisExport", () => ({ downloadAnalysisExport: vi.fn() }));
vi.mock("../components/Chart", () => ({
  Chart: ({ indicators }: { indicators: unknown[] }) => (
    <div>Gráfico independente: {indicators.length}</div>
  ),
}));
it("envia dois períodos da mesma fórmula com seus tipos e chave de idempotência", async () => {
  let sent: unknown,
    key: string | null = null;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      sent = await request.json();
      key = request.headers.get("Idempotency-Key");
      return HttpResponse.json(
        {
          ...runs[0],
          id: "analysis",
          kind: "analysis",
          strategy_id: ANALYSIS_ID,
          summary: null,
        },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  const add = await screen.findByRole("button", {
    name: "Adicionar indicador",
  });
  expect(add).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Selecionar indicador" }),
  ).toHaveTextContent("Selecione um indicador");
  await selectIndicator("SMA@1");
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  await userEvent.click(add);
  expect(add).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Selecionar indicador" }),
  ).toHaveTextContent("Selecione um indicador");
  await selectIndicator("SMA@1");
  await userEvent.click(add);
  const first = screen.getByLabelText(/indicador_1 ·/);
  await userEvent.clear(first);
  await userEvent.type(first, "2");
  const second = screen.getByLabelText(/indicador_2 ·/);
  await userEvent.clear(second);
  await userEvent.type(second, "5");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith(
      `/sessions/${session.id}?run=analysis`,
    ),
  );
  expect(key).toBeTruthy();
  expect(sent).toEqual({
    indicators: [
      { key: "indicador_1", indicator_id: "SMA@1", parameters: { period: 2 } },
      { key: "indicador_2", indicator_id: "SMA@1", parameters: { period: 5 } },
    ],
  });
});
it("limita a oito seleções e permite remover uma delas sem perder as outras", async () => {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  const add = await screen.findByRole("button", {
    name: "Adicionar indicador",
  });
  for (let i = 0; i < 8; i++) {
    await selectIndicator("SMA@1");
    await userEvent.click(add);
  }
  expect(add).toBeDisabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Remover indicador_3" }),
  );
  expect(add).toBeDisabled();
  await selectIndicator("SMA@1");
  expect(add).toBeEnabled();
  expect(screen.getByLabelText(/indicador_8 ·/)).toHaveValue("20");
}, 15000);
it("valida os parâmetros ao enviar sem quebrar a edição", async () => {
  const post = vi.fn();
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", () => {
      post();
      return HttpResponse.json({ id: "bad" });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator("SMA@1");
  await userEvent.click(
    await screen.findByRole("button", { name: "Adicionar indicador" }),
  );
  const period = screen.getByLabelText(/indicador_1 ·/);
  await userEvent.clear(period);
  await userEvent.type(period, "1.5");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  expect(
    await screen.findByText(/Informe um número inteiro/),
  ).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});
it("reabre análise concluída sem resumo financeiro, ordens ou comparação de rentabilidade", async () => {
  const run = {
    ...runs[0],
    id: "analysis-reopen",
    kind: "analysis" as const,
    strategy_id: ANALYSIS_ID,
    summary: null,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          { key: "average", indicator_id: "SMA@1", parameters: { period: 2 } },
        ],
      }),
    },
    series_metadata: {
      average__value: {
        label: "Média",
        unit: "price",
        pane: "price",
        style: "line" as const,
      },
    },
    diagnostics: [],
  };
  server.use(
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [run], next_cursor: null }),
    ),
    http.get(apiBase + "/runs/:id", () => HttpResponse.json(run)),
    http.get(apiBase + "/runs/:id/series", ({ request }) =>
      HttpResponse.json({
        items:
          new URL(request.url).searchParams.get("kind") === "indicators"
            ? [
                {
                  open_time_ms: candles[0].open_time_ms,
                  values: { average__value: "100" },
                },
              ]
            : [],
        next_cursor: null,
      }),
    ),
  );
  render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
  expect(
    await screen.findByText(/Gráfico independente: 1/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: /Resumo financeiro/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Análise de indicadores" }),
  ).not.toBeInTheDocument();
  expect(document.querySelector(".results-column")).not.toBeInTheDocument();
  expect(document.querySelector(".detail-grid")).toHaveClass(
    "detail-grid-full",
  );
  expect(
    screen.queryByRole("checkbox", { name: /Sinais/ }),
  ).not.toBeInTheDocument();
  const row = screen.getByRole("row", { name: /analysis-reopen/ });
  expect(within(row).getByText("Não se aplica")).toBeInTheDocument();
  expect(
    within(row).getByRole("button", { name: "Exportar PDF" }),
  ).toBeEnabled();
  expect(screen.getAllByText(/SMA@1 · period: 2/).length).toBeGreaterThan(0);
  await userEvent.click(
    within(row).getByRole("button", { name: "Exportar CSV" }),
  );
  await waitFor(() =>
    expect(downloadAnalysisExport).toHaveBeenCalledWith(
      run.id,
      "csv",
      expect.anything(),
    ),
  );
  await waitFor(() =>
    expect(
      within(row).getByRole("button", { name: "Exportar JSON" }),
    ).toBeEnabled(),
  );
  vi.mocked(downloadAnalysisExport).mockRejectedValueOnce(
    new Error("Falha ao exportar séries"),
  );
  await userEvent.click(
    within(row).getByRole("button", { name: "Exportar JSON" }),
  );
  expect(
    await screen.findByText("Falha ao exportar séries"),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(
      within(row).getByRole("button", { name: "Exportar JSON" }),
    ).toBeEnabled(),
  );
});

it("seleciona saídas e bloqueia envio quando a seleção fica vazia", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "chosen" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("MACD@3");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  for (const name of ["macd", "signal", "histogram"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${name} de indicador_1` }),
    );
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  expect(
    screen.getByText("Selecione ao menos uma saída para indicador_1."),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Saída histogram de indicador_1" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [{ indicator_id: "MACD@3", outputs: ["histogram"] }],
  });
});

it("configura ALMA pelo schema e seleciona um novo oscilador", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "alma" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("ALMA@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const offset = screen.getByLabelText(
    "indicador_1 · Deslocamento relativo dos pesos",
    { exact: true },
  );
  await userEvent.clear(offset);
  await userEvent.type(offset, "0.7");
  await selectIndicator("MFI@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "ALMA@1",
        parameters: { period: 20, offset: "0.7", sigma: "6" },
      },
      { indicator_id: "MFI@1", parameters: { period: 14 } },
    ],
  });
});

it("configura Connors e KAMA com seus parâmetros próprios", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "connors" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("CONNORS_RSI@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const rank = screen.getByLabelText(
    "indicador_1 · Retornos anteriores para o rank",
    { exact: true },
  );
  await userEvent.clear(rank);
  await userEvent.type(rank, "5");
  await selectIndicator("KAMA@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const efficiency = screen.getByLabelText(
    "indicador_2 · Janela de eficiência",
    { exact: true },
  );
  await userEvent.clear(efficiency);
  await userEvent.type(efficiency, "2");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "CONNORS_RSI@1",
        parameters: { price_period: 3, streak_period: 2, rank_period: 5 },
      },
      { indicator_id: "KAMA@1", parameters: { period: 2, fast: 2, slow: 30 } },
    ],
  });
});

it("configura StochRSI e RCI Ribbon pelo catálogo", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "stoch-rci" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("STOCH_RSI@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const k = screen.getByLabelText("indicador_1 · Suavização K (SMA)", {
    exact: true,
  });
  await userEvent.clear(k);
  await userEvent.type(k, "2");
  await selectIndicator("RCI_RIBBON@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const short = screen.getByLabelText("indicador_2 · Janela curta", {
    exact: true,
  });
  await userEvent.clear(short);
  await userEvent.type(short, "3");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "STOCH_RSI@1",
        parameters: {
          rsi_period: 14,
          stoch_period: 14,
          k_period: 2,
          d_period: 3,
        },
      },
      {
        indicator_id: "RCI_RIBBON@1",
        parameters: { short: 3, medium: 26, long: 52 },
      },
    ],
  });
});

it("configura deslocamento zero do Alligator e o sinal longo do Special K", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "alligator-special" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("WILLIAMS_ALLIGATOR@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const shift = screen.getByLabelText("indicador_1 · Deslocamento dos lábios", {
    exact: true,
  });
  await userEvent.clear(shift);
  await userEvent.type(shift, "0");
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Saída jaw de indicador_1",
    }),
  );
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Saída teeth de indicador_1",
    }),
  );
  await selectIndicator("SPECIAL_K@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const signal = screen.getByLabelText(
    "indicador_2 · Período de cada SMA do sinal duplo",
    { exact: true },
  );
  expect(signal).toHaveValue("100");
  await userEvent.clear(signal);
  await userEvent.type(signal, "50");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "WILLIAMS_ALLIGATOR@1",
        parameters: {
          jaw_period: 13,
          teeth_period: 8,
          lips_period: 5,
          jaw_shift: 8,
          teeth_shift: 5,
          lips_shift: 0,
        },
        outputs: ["lips"],
      },
      { indicator_id: "SPECIAL_K@1", parameters: { signal_period: 50 } },
    ],
  });
});

it("configura volume relativo acumulado e sessões UTC que atravessam meia-noite", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "utc-context" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("RELATIVE_VOLUME_TIME@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.selectOptions(
    screen.getByLabelText("indicador_1 · Modo de volume", { exact: true }),
    "cumulative",
  );
  await selectIndicator("UTC_SESSIONS@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const start = screen.getByLabelText("indicador_2 · Início A (hora UTC)", {
    exact: true,
  });
  const end = screen.getByLabelText(
    "indicador_2 · Fim A exclusivo (hora UTC)",
    { exact: true },
  );
  await userEvent.clear(start);
  await userEvent.type(start, "22");
  await userEvent.clear(end);
  await userEvent.type(end, "2");
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Saída active_b de indicador_2" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "RELATIVE_VOLUME_TIME@1",
        parameters: { days: 5, mode: "cumulative" },
      },
      {
        indicator_id: "UTC_SESSIONS@1",
        parameters: { start_a: 22, end_a: 2, start_b: 13, end_b: 21 },
        outputs: ["active_a"],
      },
    ],
  });
});

it("configura confirmação de divergências e blocos UTC pelo catálogo", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "confirmed" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("RSI_DIVERGENCE@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const right = screen.getByLabelText(
    "indicador_1 · Barras à direita para confirmação",
    { exact: true },
  );
  await userEvent.clear(right);
  await userEvent.type(right, "3");
  for (const field of ["oscillator", "pivot_time_ms"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_1` }),
    );
  await selectIndicator("MISSED_PIVOT@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const hours = screen.getByLabelText(
    "indicador_2 · Duração do bloco UTC (horas)",
    { exact: true },
  );
  expect(hours).toHaveValue("24");
  await userEvent.clear(hours);
  await userEvent.type(hours, "8");
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Saída pivot de indicador_2" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "RSI_DIVERGENCE@1",
        parameters: {
          left: 5,
          right: 3,
          min_distance: 5,
          max_distance: 60,
          rsi_period: 14,
        },
        outputs: ["bullish", "bearish"],
      },
      {
        indicator_id: "MISSED_PIVOT@1",
        parameters: { hours: 8 },
        outputs: ["missed_pivot"],
      },
    ],
  });
});

it("permite indicador intrabar com fonte auxiliar em sessão de 5m e mantém indicadores compatíveis disponíveis", async () => {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  const trigger = screen.getByRole("button", { name: "Selecionar indicador" });
  await userEvent.click(trigger);
  const dialog = within(
    screen.getByRole("dialog", { name: "Selecionar indicador" }),
  );
  expect(dialog.getByRole("searchbox")).toHaveFocus();
  await userEvent.type(dialog.getByRole("searchbox"), "CVD_INTRABAR@1");
  expect(dialog.getByRole("radio")).toBeEnabled();
  expect(
    dialog.getByText(/aceita dataset auxiliar do mesmo ativo/),
  ).toBeInTheDocument();
  await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveTextContent("Selecione um indicador");
  await selectIndicator("SMA@1");
  expect(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  ).toBeEnabled();
  expect(
    screen.queryByText(/Este indicador exige candles/),
  ).not.toBeInTheDocument();
});

it("envia agregação de 5 minutos como inteiro em sessão com candles de 1m", async () => {
  let body: unknown;
  server.use(
    http.get(apiBase + "/datasets/:id", () =>
      HttpResponse.json({ ...dataset, interval: "1m" }),
    ),
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "intrabar" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("CVD_INTRABAR@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.selectOptions(
    screen.getByLabelText("indicador_1 · Duração agregada (minutos)", {
      exact: true,
    }),
    "5",
  );
  for (const field of ["open", "high", "low", "bar_open_time_ms"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_1` }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "CVD_INTRABAR@1",
        parameters: { aggregate_minutes: 5 },
        outputs: ["close"],
      },
    ],
  });
});

it("configura âncoras Fibonacci e reta por topos confirmados", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "geometry" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("PIVOT_FIB_EXTENSION@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const right = screen.getByLabelText(
    "indicador_1 · Barras à direita para confirmação",
    { exact: true },
  );
  await userEvent.clear(right);
  await userEvent.type(right, "2");
  for (const field of [
    "r_1000",
    "r_1272",
    "a_time_ms",
    "b_time_ms",
    "c_time_ms",
  ])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_1` }),
    );
  await selectIndicator("PIVOT_TRENDLINE@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.selectOptions(
    screen.getByLabelText("indicador_2 · Extremos da reta", { exact: true }),
    "high",
  );
  for (const field of ["first_time_ms", "second_time_ms"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_2` }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "PIVOT_FIB_EXTENSION@1",
        parameters: { left: 3, right: 2 },
        outputs: ["r_1618"],
      },
      {
        indicator_id: "PIVOT_TRENDLINE@1",
        parameters: { left: 3, right: 3, side: "high" },
        outputs: ["value"],
      },
    ],
  });
});

it("configura o mês UTC da sazonalidade e seleciona apenas estatísticas de retorno", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "calendar" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("SEASONALITY_MONTH@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const month = screen.getByLabelText("indicador_1 · Mês UTC (1 a 12)", {
    exact: true,
  });
  await userEvent.clear(month);
  await userEvent.type(month, "2");
  for (const output of [
    "sample_count",
    "last_return_pct",
    "last_month_time_ms",
  ])
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: `Saída ${output} de indicador_1`,
      }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "SEASONALITY_MONTH@1",
        parameters: { month: 2 },
        outputs: ["mean_return_pct", "stddev_sample_pct"],
      },
    ],
  });
});

it("configura as faixas e a área de valor do perfil diário em sessão de 1m", async () => {
  let body: unknown;
  server.use(
    http.get(apiBase + "/datasets/:id", () =>
      HttpResponse.json({ ...dataset, interval: "1m" }),
    ),
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "profile" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("PRIOR_DAY_VOLUME_PROFILE@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const bins = screen.getByLabelText("indicador_1 · Faixas de preço", {
    exact: true,
  });
  await userEvent.clear(bins);
  await userEvent.type(bins, "12");
  const fraction = screen.getByLabelText(
    "indicador_1 · Fração da área de valor",
    { exact: true },
  );
  await userEvent.clear(fraction);
  await userEvent.type(fraction, "0.8");
  for (const output of [
    "val",
    "vah",
    "previous_high",
    "previous_low",
    "profile_day_time_ms",
  ])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${output} de indicador_1` }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "PRIOR_DAY_VOLUME_PROFILE@1",
        parameters: { bins: 12, value_area_fraction: "0.8" },
        outputs: ["poc"],
      },
    ],
  });
});

it("seleciona as 36 saídas da tabela sazonal em uma única seleção", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "calendar-table" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("SEASONALITY_CALENDAR@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  expect(screen.getAllByRole("checkbox")).toHaveLength(36);
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [{ indicator_id: "SEASONALITY_CALENDAR@1", parameters: {} }],
  });
});

it("configura a janela da razão de candles e exporta apenas a saída selecionada", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(
        { ...runs[0], id: "bar-ratio" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("ADVANCE_DECLINE_BARS@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const period = screen.getByLabelText("indicador_1 · Período", {
    exact: true,
  });
  await userEvent.clear(period);
  await userEvent.type(period, "3");
  for (const field of ["advances", "declines"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_1` }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "ADVANCE_DECLINE_BARS@1",
        parameters: { period: 3 },
        outputs: ["value"],
      },
    ],
  });
});

it("configura confirmação e desvio do Zigzag e preserva a origem selecionada", async () => {
  let body: unknown;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...runs[0], id: "zigzag" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await screen.findByRole("button", { name: "Adicionar indicador" });
  await selectIndicator("ZIGZAG_CONFIRMED@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const right = screen.getByLabelText(
    "indicador_1 · Barras à direita para confirmação",
    { exact: true },
  );
  await userEvent.clear(right);
  await userEvent.type(right, "2");
  const threshold = screen.getByLabelText("indicador_1 · Reversão mínima (%)", {
    exact: true,
  });
  await userEvent.clear(threshold);
  await userEvent.type(threshold, "0.5");
  for (const field of ["previous", "high", "low", "previous_time_ms"])
    await userEvent.click(
      screen.getByRole("checkbox", { name: `Saída ${field} de indicador_1` }),
    );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(body).toMatchObject({
    indicators: [
      {
        indicator_id: "ZIGZAG_CONFIRMED@1",
        parameters: { left: 3, right: 2, minimum_reversal_pct: "0.5" },
        outputs: ["value", "side", "pivot_time_ms"],
      },
    ],
  });
});

it("ordena a comparação por valores financeiros e mantém análises sem resumo no fim", async () => {
  const completed = [100, 2, 10].map((equity) => ({
    ...runs[0],
    id: `sort-${equity}`,
    status: "completed",
    summary: {
      ...runs[0].summary!,
      final_equity: String(equity),
      return_pct: String(equity - 10),
    },
  }));
  const analysis = {
    ...runs[0],
    id: "sort-analysis",
    kind: "analysis",
    strategy_id: ANALYSIS_ID,
    summary: null,
  };
  const items = [...completed, analysis];
  server.use(
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
    http.get(apiBase + "/runs/:id", ({ params }) =>
      HttpResponse.json(items.find((r) => r.id === params.id)),
    ),
    http.get(apiBase + "/runs/:id/series", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  render(
    <SessionDetail
      id={session.id}
      runId={completed[0].id}
      navigate={vi.fn()}
    />,
  );
  const heading = await screen.findByRole("heading", {
    name: "Comparar processamentos",
  });
  const comparison = within(heading.closest("section")!);
  const header = comparison.getByRole("columnheader", {
    name: "Patrimônio final",
  });
  await userEvent.click(within(header).getByRole("button"));
  const order = () =>
    comparison
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getByText(/^sort-/).textContent);
  expect(order()[0]).toContain("sort-2");
  expect(order().at(-1)).toContain("sort-analysis");
  await userEvent.click(within(header).getByRole("button"));
  expect(header).toHaveAttribute("aria-sort", "descending");
  expect(order()[0]).toContain("sort-100");
  expect(order().at(-1)).toContain("sort-analysis");
  expect(
    comparison.getAllByRole("button", { name: "Exportar PDF" }),
  ).toHaveLength(4);
});
