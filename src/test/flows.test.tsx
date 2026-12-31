import { selectRunStrategy } from "./helpers/selectRunStrategy";
import {
  render,
  screen,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, it, expect } from "vitest";
import { http, HttpResponse } from "msw";
import App from "../App";
import { apiBase, request } from "../api";
import { Acquisition, NewCandles } from "../components/Acquisition";
import { NewSession } from "../components/Sessions";
import { NewRun } from "../components/NewRun";
import { SessionDetail } from "../components/SessionDetail";
import {
  candles,
  dataset,
  makeSeries,
  runs,
  session,
  strategies,
} from "../mocks/fixtures";
import { downloadRunPdf } from "../runPdf";
import { server } from "./setup";
vi.mock("../runPdf", () => ({ downloadRunPdf: vi.fn() }));
vi.mock("../components/Chart", () => ({
  Chart: (props: { run?: { id: string }; indicators: unknown[] }) => (
    <div data-testid="chart">
      Gráfico {props.run?.id} · {props.indicators.length} indicadores
    </div>
  ),
}));
it("cria sessão com taxa exata e navega para o detalhe", async () => {
  const navigate = vi.fn();
  let sent: unknown;
  server.use(
    http.post(apiBase + "/sessions", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ ...session, id: "created" }, { status: 201 });
    }),
  );
  render(<NewSession navigate={navigate} datasetId={dataset.id} />);
  await screen.findByLabelText("Nome da sessão");
  await userEvent.type(screen.getByLabelText("Nome da sessão"), "Minha sessão");
  await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith("/sessions/created"),
  );
  expect(sent).toEqual({
    name: "Minha sessão",
    dataset_id: dataset.id,
    initial_cash: "1000",
    fee_rate: "0.001",
  });
});
it("alterna as abas e exibe validação por linha e campo", async () => {
  server.use(
    http.post(apiBase + "/datasets", () =>
      HttpResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Preço inválido",
            details: { line: 2, field: "close" },
          },
        },
        { status: 422 },
      ),
    ),
  );
  render(<NewCandles navigate={vi.fn()} />);
  await screen.findByLabelText("Símbolo *");
  expect(screen.getByLabelText("Início (UTC)")).toHaveValue("");
  await userEvent.click(screen.getByRole("tab", { name: "Enviar JSON" }));
  expect(screen.queryByLabelText("Início (UTC)")).not.toBeInTheDocument();
  await userEvent.upload(
    screen.getByLabelText(/Arquivo JSON/),
    new File(["[]"], "bad.json", { type: "application/json" }),
  );
  // jsdom does not update its internal required-file validity after userEvent.upload.
  expect(
    (screen.getByLabelText(/Arquivo JSON/) as HTMLInputElement).files,
  ).toHaveLength(1);
  fireEvent.submit(
    screen.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Preço inválido");
  expect(alert).toHaveTextContent('"line": 2');
  expect(alert).toHaveTextContent("close");
  await userEvent.click(screen.getByRole("tab", { name: "Buscar na Binance" }));
  expect(screen.getByLabelText("Fim (UTC)")).toBeInTheDocument();
});
it("consulta mínima apresenta conjunto e ação de criar sessão", async () => {
  const view = render(<NewCandles navigate={vi.fn()} />);
  await screen.findByLabelText("Símbolo *");
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  await screen.findByText("Dados disponíveis");
  expect(screen.getByText("500 candles")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Criar sessão" })).toBeEnabled();
  view.unmount();
  render(<Acquisition navigate={vi.fn()} />);
  await screen.findByRole("table");
  expect(screen.getAllByRole("row")).toHaveLength(3);
});
it("lista todas as páginas de conjuntos carregados e permite selecionar para criar sessão", async () => {
  const second = {
    ...dataset,
    id: "loaded-eth",
    name: "eth-candles.json",
    base_asset: "ETH",
    symbol: "ETHUSDT",
    candle_count: 250,
  };
  server.use(
    http.get(apiBase + "/datasets", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.has("cursor")
          ? { items: [second], next_cursor: null }
          : { items: [dataset], next_cursor: "next" },
      ),
    ),
  );
  const navigate = vi.fn();
  render(<Acquisition navigate={navigate} />);

  await screen.findByRole("table");
  expect(screen.getAllByRole("row")).toHaveLength(3);
  const select = screen.getByRole("button", {
    name: "eth-candles.json",
  });
  expect(screen.queryByText("loaded-eth")).not.toBeInTheDocument();
  expect(screen.queryByText(dataset.id)).not.toBeInTheDocument();
  await userEvent.click(select);
  expect(select).toHaveAttribute("aria-pressed", "true");
  expect(select.closest("tr")).toHaveClass("selected");
  expect(screen.getByText("250 candles")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
  expect(navigate).toHaveBeenCalledWith("/sessions/new?dataset=loaded-eth");
});
it("salva o nome do JSON e o exibe na lista de conjuntos carregados", async () => {
  const view = render(<NewCandles navigate={vi.fn()} />);
  await screen.findByLabelText("Símbolo *");
  await userEvent.click(screen.getByRole("tab", { name: "Enviar JSON" }));
  const rows = [
    [
      1787097600000,
      "1",
      "2",
      "1",
      "2",
      "1",
      1787097899999,
      "2",
      1,
      "1",
      "2",
      "0",
    ],
  ];
  await userEvent.upload(
    screen.getByLabelText(/Arquivo JSON/),
    new File([JSON.stringify(rows)], "meus candles.json", {
      type: "application/json",
    }),
  );
  fireEvent.submit(
    screen.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  await screen.findByText("Importação concluída");
  expect(screen.getByText("meus candles.json")).toBeInTheDocument();
  view.unmount();
  render(<Acquisition navigate={vi.fn()} />);
  await screen.findByRole("button", { name: "meus candles.json" });
});
it("nomeia a aquisição Binance com símbolo, intervalo e datas em UTC", async () => {
  const view = render(<NewCandles navigate={vi.fn()} />);
  await screen.findByLabelText("Símbolo *");
  await userEvent.selectOptions(screen.getByLabelText("Intervalo *"), "1m");
  fireEvent.change(screen.getByLabelText("Início (UTC)"), {
    target: { value: "2026-11-13T13:00" },
  });
  fireEvent.change(screen.getByLabelText("Fim (UTC)"), {
    target: { value: "2026-11-13T18:00" },
  });
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  await screen.findByText("Dados disponíveis");
  const name = "btcusdt_1m_2026-11-13T1300Z_2026-11-13T1800Z";
  expect(screen.getByText(name)).toBeInTheDocument();
  view.unmount();
  render(<Acquisition navigate={vi.fn()} />);
  await screen.findByRole("button", { name });
});
it("permite tentar novamente ao falhar a listagem e informa quando não há conjuntos", async () => {
  let reads = 0;
  server.use(
    http.get(apiBase + "/datasets", () => {
      reads++;
      return reads === 1
        ? HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Falha na listagem",
                details: null,
              },
            },
            { status: 503 },
          )
        : HttpResponse.json({ items: [], next_cursor: null });
    }),
  );
  render(<Acquisition navigate={vi.fn()} />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha na listagem",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  await screen.findByText(/Nenhum conjunto carregado/);
  expect(
    screen.queryByRole("button", { name: "Criar sessão" }),
  ).not.toBeInTheDocument();
});
it("carrega estratégias novas e parâmetros a partir do catálogo HTTP", async () => {
  let sent: unknown;
  const future = {
    id: "FUTURE@2",
    name: "Nova combinação",
    defaults: { window: 15, threshold: "0.1" },
    parameters_schema: {
      properties: {
        window: { type: "integer", minimum: 1, title: "Janela futura" },
        threshold: {
          type: "string",
          minimum: 0,
          maximum: 1,
          title: "Limiar futuro",
        },
      },
    },
  };
  server.use(
    http.get(apiBase + "/strategies", () =>
      HttpResponse.json({ items: [...strategies, future] }),
    ),
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      sent = await request.json();
      expect(request.headers.get("Idempotency-Key")).toBeTruthy();
      return HttpResponse.json({ ...runs[0], id: "new-run" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await selectRunStrategy("FUTURE@2");
  expect(screen.getByLabelText(/Janela futura/)).toHaveValue("15");
  await userEvent.clear(screen.getByLabelText(/Limiar futuro/));
  await userEvent.type(
    screen.getByLabelText(/Limiar futuro/),
    "0,123456789012345678",
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Iniciar processamento/ }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(sent).toEqual({
    strategy_id: "FUTURE@2",
    parameters: { window: 15, threshold: "0.123456789012345678" },
  });
});
it("reabre sessão pela URL e troca resumo, parâmetros, eventos e gráfico", async () => {
  location.hash = "/sessions/demo-session?run=demo-sma-rsi";
  const view = render(<App />);
  await screen.findByRole("heading", { name: "BTC · Agosto 2026" });
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent("demo-sma-rsi"),
  );
  expect(screen.getAllByText("1024,80 USDT").length).toBeGreaterThan(0);
  expect(screen.getByText("NO_FUTURE_OPEN")).toBeInTheDocument();
  expect(screen.queryByText("Processamento", { exact: true })).toBeNull();
  expect(screen.queryByLabelText("Buscar estratégia")).toBeNull();
  const row = screen
    .getByText("demo-ema", { selector: "small" })
    .closest("tr")!;
  await userEvent.click(within(row).getByRole("button", { name: /EMA/ }));
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent("demo-ema"),
  );
  expect(location.hash).toContain("run=demo-ema");
  expect(screen.getAllByText("1018,40 USDT").length).toBeGreaterThan(0);
  expect(
    screen.queryByText("Confirmação mínima do RSI"),
  ).not.toBeInTheDocument();
  view.unmount();
  render(<App />);
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent("demo-ema"),
  );
});
it("lista os processamentos por criação mais recente e mantém essa ordem ao reabrir", async () => {
  const items = [
    { ...runs[0], id: "z-antigo", created_at: "2026-12-01T12:00:00Z" },
    { ...runs[0], id: "legado-sem-data" },
    { ...runs[1], id: "a-recente", created_at: "2026-12-07T12:00:00Z" },
  ];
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
  const element = (
    <SessionDetail id={session.id} runId={items[0].id} navigate={vi.fn()} />
  );
  const view = render(element);
  const checkOrder = async () => {
    const heading = await screen.findByRole("heading", {
      name: "Comparar processamentos",
    });
    const rows = within(heading.closest("section")!)
      .getAllByRole("row")
      .slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("a-recente");
    expect(rows[1]).toHaveTextContent("z-antigo");
    expect(rows[2]).toHaveTextContent("legado-sem-data");
  };
  await checkOrder();
  view.unmount();
  render(element);
  await checkOrder();
});

it("mantém o novo resultado na comparação ao selecionar outro processamento", async () => {
  const completed = { ...runs[1], created_at: "2026-12-07T12:00:00Z" };
  const pending = { ...completed, status: "running", summary: null };
  let reads = 0;
  server.use(
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [runs[0], pending], next_cursor: null }),
    ),
    http.get(apiBase + `/runs/${pending.id}`, () => {
      reads++;
      return HttpResponse.json(reads === 1 ? pending : completed);
    }),
  );
  location.hash = `/sessions/${session.id}?run=${pending.id}`;
  render(<App />);
  await screen.findByText("Em andamento");
  await within(
    screen.getByRole("heading", { name: "Resumo financeiro" }).parentElement!,
  ).findByText("Patrimônio final", {}, { timeout: 1800 });
  const comparison = screen.getByRole("heading", {
    name: "Comparar processamentos",
  }).parentElement!;
  expect(within(comparison).getAllByRole("row")).toHaveLength(3);
  expect(within(comparison).getAllByRole("row")[1]).toHaveTextContent(
    pending.id,
  );

  await userEvent.click(
    within(comparison).getByText(runs[0].id).closest("button")!,
  );
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent(runs[0].id),
  );
  expect(within(comparison).getAllByRole("row")).toHaveLength(3);
  expect(within(comparison).getAllByRole("row")[1]).toHaveTextContent(
    pending.id,
  );

  await userEvent.click(
    within(comparison).getByText(pending.id).closest("button")!,
  );
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent(pending.id),
  );
  expect(within(comparison).getAllByRole("row")).toHaveLength(3);
});
it("exporta o processamento da linha sem alterar a seleção e carrega todas as páginas", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = makeSeries(runs[1], candles);
  const kinds: string[] = [];
  server.use(
    http.get(apiBase + `/runs/${runs[1].id}/series`, ({ request }) => {
      const url = new URL(request.url);
      const kind = url.searchParams.get("kind")!;
      kinds.push(kind);
      return HttpResponse.json(
        kind === "events"
          ? url.searchParams.has("cursor")
            ? { items: data.events.slice(1), next_cursor: null }
            : { items: data.events.slice(0, 1), next_cursor: "next" }
          : { items: data.equity, next_cursor: null },
      );
    }),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent(runs[0].id),
  );
  const comparison = screen.getByRole("heading", {
    name: "Comparar processamentos",
  }).parentElement!;
  const row = within(comparison).getByText(runs[1].id).closest("tr")!;
  await userEvent.click(
    within(row).getByRole("button", { name: "Exportar PDF" }),
  );
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({
      run: runs[1],
      strategies: expect.arrayContaining([
        expect.objectContaining({ id: runs[1].strategy_id }),
      ]),
      candles,
      events: data.events,
      equity: data.equity,
      session: expect.objectContaining({ id: session.id }),
    }),
  );
  expect(kinds.filter((kind) => kind === "events")).toHaveLength(2);
  expect(screen.getByTestId("chart")).toHaveTextContent(runs[0].id);
});
it("mostra falhas na exportação e permite tentar novamente", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  server.use(
    http.get(apiBase + `/runs/${runs[1].id}/series`, () =>
      HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Falha ao carregar relatório",
            details: null,
          },
        },
        { status: 503 },
      ),
    ),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  const comparison = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  const row = within(comparison).getByText(runs[1].id).closest("tr")!;
  const button = within(row).getByRole("button", { name: "Exportar PDF" });
  await userEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha ao carregar relatório",
  );
  expect(button).toBeEnabled();
  expect(downloadRunPdf).not.toHaveBeenCalled();
});
it("acompanha queued e running até completed e termina o polling", async () => {
  let reads = 0;
  const queued = { ...runs[0], id: "pending", status: "queued", summary: null };
  server.use(
    http.get(apiBase + "/runs/pending", () => {
      reads++;
      return HttpResponse.json(
        reads === 1
          ? queued
          : reads === 2
            ? { ...queued, status: "running" }
            : { ...runs[0], id: "pending" },
      );
    }),
    http.get(apiBase + "/runs/pending/series", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  const view = render(
    <SessionDetail id={session.id} runId="pending" navigate={vi.fn()} />,
  );
  await screen.findByText("Na fila");
  await screen.findByText("Em andamento", {}, { timeout: 1800 });
  await within(
    screen.getByRole("heading", { name: "Resumo financeiro" }).parentElement!,
  ).findByText("Patrimônio final", {}, { timeout: 1800 });
  expect(reads).toBe(3);
  await new Promise((r) => setTimeout(r, 1100));
  expect(reads).toBe(3);
  view.unmount();
}, 7000);
it("interrompe polling ao trocar execução e apresenta failed", async () => {
  let reads = 0;
  server.use(
    http.get(apiBase + "/runs/pending", () => {
      reads++;
      return HttpResponse.json({
        ...runs[0],
        id: "pending",
        status: "running",
        summary: null,
      });
    }),
    http.get(apiBase + "/runs/broken", () =>
      HttpResponse.json({
        ...runs[0],
        id: "broken",
        status: "failed",
        summary: null,
        error: {
          error: {
            code: "FAILED",
            message: "Falha na estratégia",
            details: { field: "period" },
          },
        },
      }),
    ),
  );
  const view = render(
    <SessionDetail id={session.id} runId="pending" navigate={vi.fn()} />,
  );
  await screen.findByText("Em andamento");
  view.rerender(
    <SessionDetail id={session.id} runId="broken" navigate={vi.fn()} />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha na estratégia",
  );
  await new Promise((r) => setTimeout(r, 1100));
  expect(reads).toBe(1);
});
it("mostra acerto indisponível sem arredondar resumo financeiro", async () => {
  server.use(
    http.get(apiBase + "/runs/demo-sma-rsi", () =>
      HttpResponse.json({
        ...runs[0],
        summary: {
          ...runs[0].summary,
          win_rate_pct: null,
          final_equity: "1024.123456789012345678",
        },
      }),
    ),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  await screen.findAllByText("1024,123456789012345678 USDT");
  const metric = screen.getByText("Acerto").parentElement!;
  expect(metric).toHaveTextContent("Indisponível");
});
it("exibe falha de consulta e permite retentativa", async () => {
  let calls = 0;
  server.use(
    http.get(apiBase + "/instruments", () => {
      calls++;
      return calls === 1
        ? HttpResponse.json(
            {
              error: {
                code: "DEPENDENCY",
                message: "Serviço indisponível",
                details: null,
              },
            },
            { status: 503 },
          )
        : HttpResponse.json({
            items: [
              {
                symbol: "BTCUSDT",
                base_asset: "BTC",
                quote_asset: "USDT",
                intervals: ["5m"],
              },
            ],
          });
    }),
  );
  render(<NewCandles navigate={vi.fn()} />);
  await screen.findByRole("alert");
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  await screen.findByLabelText("Símbolo *");
});

it("exclui o processamento selecionado, atualiza a URL e persiste a exclusão", async () => {
  location.hash = `/sessions/${session.id}?run=${runs[0].id}`;
  const view = render(<App />);
  const comparison = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  const row = within(comparison).getByText(runs[0].id).closest("tr")!;
  await userEvent.click(within(row).getByRole("button", { name: "Excluir" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir processamento" }),
  );
  await waitFor(() => expect(location.hash).toContain(`run=${runs[1].id}`));
  await waitFor(() =>
    expect(screen.getByTestId("chart")).toHaveTextContent(runs[1].id),
  );
  expect(within(comparison).getAllByRole("row")).toHaveLength(2);
  view.unmount();
  render(<App />);
  const refreshed = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  expect(within(refreshed).getAllByRole("row")).toHaveLength(2);
  expect(within(refreshed).queryByText(runs[0].id)).not.toBeInTheDocument();
  await userEvent.click(
    within(refreshed).getByRole("button", { name: "Excluir" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir processamento" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Comparar processamentos" }),
    ).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(location.hash).toBe(`#/sessions/${session.id}`));
  await screen.findByText(/Nenhum processamento\. Inicie/);
  expect(
    screen.queryByRole("heading", { name: "Histórico de sinais e execuções" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Resumo financeiro" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Parâmetros efetivos" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Parâmetros" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText("Selecionar processamento"),
  ).not.toBeInTheDocument();
});

it("preserva a linha ao cancelar ou falhar a exclusão e permite tentar novamente", async () => {
  let calls = 0;
  server.use(
    http.delete(apiBase + `/runs/${runs[1].id}`, () => {
      calls++;
      return HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Falha ao excluir",
            details: null,
          },
        },
        { status: 503 },
      );
    }),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  const comparison = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  const row = within(comparison).getByText(runs[1].id).closest("tr")!;
  const button = within(row).getByRole("button", { name: "Excluir" });
  await userEvent.click(button);
  expect(calls).toBe(0);
  const modal = screen.getByRole("alertdialog");
  expect(modal).toHaveTextContent(runs[1].id);
  expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  await userEvent.tab({ shift: true });
  expect(
    screen.getByRole("button", { name: "Excluir processamento" }),
  ).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
  await userEvent.click(button);
  await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(calls).toBe(0);
  await userEvent.click(button);
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir processamento" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha ao excluir",
  );
  const retry = screen.getByRole("button", { name: "Excluir processamento" });
  expect(retry).toBeEnabled();
  expect(within(comparison).getAllByRole("row")).toHaveLength(3);
  await userEvent.click(retry);
  await waitFor(() => expect(calls).toBe(2));
});

it("bloqueia a exclusão de sessão com processamentos e preserva os dados", async () => {
  const remove = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(http.delete(apiBase + `/sessions/${session.id}`, remove));
  location.hash = "/sessions";
  render(<App />);
  const link = await screen.findByRole("link", { name: session.name });
  await userEvent.click(
    within(link.closest("tr")!).getByRole("button", { name: "Excluir" }),
  );
  const modal = within(
    screen.getByRole("alertdialog", { name: "Excluir sessão?" }),
  );
  expect(await modal.findByRole("alert")).toHaveTextContent(
    "Processamentos vinculados: 2",
  );
  expect(modal.getByRole("button", { name: "Excluir sessão" })).toBeDisabled();
  expect(remove).not.toHaveBeenCalled();
  await userEvent.click(modal.getByRole("button", { name: "Cancelar" }));
  expect(link).toBeInTheDocument();
  for (const run of runs)
    expect(await request(`/runs/${run.id}`)).toMatchObject({ id: run.id });
});

it("exclui uma sessão sem processamentos e preserva as demais sessões e os candles", async () => {
  const other = await request<{ id: string }>("/sessions", {
    method: "POST",
    body: JSON.stringify({ ...session, id: undefined, name: "Outra sessão" }),
  });
  location.hash = "/sessions";
  render(<App />);
  const link = await screen.findByRole("link", { name: "Outra sessão" });
  await userEvent.click(
    within(link.closest("tr")!).getByRole("button", { name: "Excluir" }),
  );
  const confirm = screen.getByRole("button", { name: "Excluir sessão" });
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
  await waitFor(() => expect(link).not.toBeInTheDocument());
  await expect(request(`/sessions/${other.id}`)).rejects.toMatchObject({
    status: 404,
  });
  expect(await request(`/sessions/${session.id}`)).toMatchObject({
    id: session.id,
  });
  expect(await request(`/datasets/${dataset.id}`)).toMatchObject({
    id: dataset.id,
  });
});

it("mantém a sessão após falha na exclusão e permite tentar novamente no modal", async () => {
  for (const run of runs)
    await request(`/runs/${run.id}`, { method: "DELETE" });
  let calls = 0;
  server.use(
    http.delete(apiBase + `/sessions/${session.id}`, () => {
      calls++;
      return HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Falha ao excluir sessão",
            details: null,
          },
        },
        { status: 503 },
      );
    }),
  );
  location.hash = "/sessions";
  render(<App />);
  const link = await screen.findByRole("link", { name: session.name });
  await userEvent.click(
    within(link.closest("tr")!).getByRole("button", { name: "Excluir" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Excluir sessão" }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: "Excluir sessão" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha ao excluir sessão",
  );
  expect(link).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Excluir sessão" }));
  await waitFor(() => expect(calls).toBe(2));
});

it("bloqueia a exclusão dos candles vinculados e preserva sessões e processamentos", async () => {
  const remove = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(http.delete(apiBase + `/datasets/${dataset.id}`, remove));
  render(<Acquisition navigate={vi.fn()} />);

  const table = await screen.findByRole("table");
  const row = within(table).getAllByRole("row")[1];
  await userEvent.click(within(row).getByRole("button", { pressed: false }));
  await userEvent.click(within(row).getByRole("button", { name: "Excluir" }));
  const modal = within(
    screen.getByRole("alertdialog", { name: "Excluir conjunto de candles?" }),
  );
  expect(await modal.findByRole("alert")).toHaveTextContent(session.name);
  expect(modal.getByRole("button", { name: "Excluir candles" })).toBeDisabled();
  expect(remove).not.toHaveBeenCalled();
  expect(await request(`/sessions/${session.id}`)).toMatchObject({
    id: session.id,
  });
  for (const run of runs)
    expect(await request(`/runs/${run.id}`)).toMatchObject({ id: run.id });
  await userEvent.click(modal.getByRole("button", { name: "Cancelar" }));
  expect(row).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Criar sessão" }),
  ).toBeInTheDocument();
});

it("exclui um conjunto sem sessões vinculadas e limpa a seleção", async () => {
  for (const run of runs)
    await request(`/runs/${run.id}`, { method: "DELETE" });
  await request(`/sessions/${session.id}`, { method: "DELETE" });
  render(<Acquisition navigate={vi.fn()} />);

  const table = await screen.findByRole("table");
  const row = within(table).getAllByRole("row")[1];
  await userEvent.click(within(row).getByRole("button", { pressed: false }));
  await userEvent.click(within(row).getByRole("button", { name: "Excluir" }));
  const confirm = screen.getByRole("button", { name: "Excluir candles" });
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
  await waitFor(() => expect(row).not.toBeInTheDocument());
  expect(
    screen.queryByRole("button", { name: "Criar sessão" }),
  ).not.toBeInTheDocument();
  await expect(request(`/datasets/${dataset.id}`)).rejects.toMatchObject({
    status: 404,
  });
  await screen.findByText(/Nenhum conjunto carregado/);
});

it("mantém o conjunto selecionado após falha na exclusão e permite tentar novamente", async () => {
  for (const run of runs)
    await request(`/runs/${run.id}`, { method: "DELETE" });
  await request(`/sessions/${session.id}`, { method: "DELETE" });
  let calls = 0;
  server.use(
    http.delete(apiBase + `/datasets/${dataset.id}`, () => {
      calls++;
      return HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Falha ao excluir candles",
            details: null,
          },
        },
        { status: 503 },
      );
    }),
  );
  render(<Acquisition navigate={vi.fn()} />);

  const table = await screen.findByRole("table");
  await userEvent.click(within(table).getByRole("button", { pressed: false }));
  await userEvent.click(within(table).getByRole("button", { name: "Excluir" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Excluir candles" }),
    ).toBeEnabled(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir candles" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha ao excluir candles",
  );
  expect(
    within(table).getByRole("button", { pressed: true }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir candles" }),
  );
  await waitFor(() => expect(calls).toBe(2));
});

it("consulta o detalhe completo da execução ao exportar, preservando os parâmetros efetivos", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const execution = {
    ...runs[1],
    parameters: { short_window: 7, long_window: 30 },
  };
  server.use(
    http.get(apiBase + `/runs/${runs[1].id}`, () =>
      HttpResponse.json(execution),
    ),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  const comparison = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  const row = within(comparison).getByText(runs[1].id).closest("tr")!;
  await userEvent.click(
    within(row).getByRole("button", { name: "Exportar PDF" }),
  );
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({ run: execution }),
  );
});

it("oculta controles e painéis de resultados quando a sessão não tem processamentos", async () => {
  server.use(
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  render(<SessionDetail id={session.id} runId={null} navigate={vi.fn()} />);
  await screen.findByText(/Nenhum processamento\. Inicie/);
  expect(
    screen.queryByRole("heading", { name: "Comparar processamentos" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Histórico de sinais e execuções" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("Buscar no histórico"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Resumo financeiro" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Parâmetros efetivos" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Parâmetros" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText("Selecionar processamento"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText("Processamento", { exact: true }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Novo processamento" }),
  ).toBeInTheDocument();
  expect(await screen.findByTestId("chart")).toBeInTheDocument();
});

it("carrega candles e séries em páginas de 1.000 sem perder registros", async () => {
  const source = Array.from({ length: 1201 }, (_, index) => ({
    ...candles[0],
    open_time_ms: candles[0].open_time_ms + index * 60000,
  }));
  const requests: Record<string, number> = {};
  function page(request: Request, kind: string, items: unknown[]) {
    const url = new URL(request.url);
    expect(url.searchParams.get("limit")).toBe("1000");
    requests[kind] = (requests[kind] ?? 0) + 1;
    const offset = Number(url.searchParams.get("cursor") ?? 0);
    return HttpResponse.json({
      items: items.slice(offset, offset + 1000),
      next_cursor: offset + 1000 < items.length ? String(offset + 1000) : null,
    });
  }
  server.use(
    http.get(apiBase + "/datasets/:id/candles", ({ request }) =>
      page(request, "candles", source),
    ),
    http.get(apiBase + "/runs/:id/series", ({ request }) => {
      const kind = new URL(request.url).searchParams.get("kind")!;
      return page(
        request,
        kind,
        kind === "indicators"
          ? source.map((c) => ({ open_time_ms: c.open_time_ms, values: {} }))
          : [],
      );
    }),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Gráfico ${runs[0].id} · 1201 indicadores`);
  await waitFor(() =>
    expect(requests).toEqual({
      candles: 2,
      indicators: 2,
      equity: 1,
      events: 1,
    }),
  );
});

it("reutiliza séries ao voltar ao processamento e recarrega se o snapshot mudar", async () => {
  const requests: Record<string, number> = {};
  let changed = false;
  server.use(
    http.get(apiBase + "/runs/:id", ({ params }) => {
      const run = runs.find((r) => r.id === params.id)!;
      return HttpResponse.json({
        ...run,
        completed_at: changed ? "2026-12-07T12:00:00Z" : "2026-12-07T11:00:00Z",
      });
    }),
    http.get(apiBase + "/runs/:id/series", ({ params, request }) => {
      const kind = new URL(request.url).searchParams.get("kind")!;
      const key = `${params.id}:${kind}`;
      requests[key] = (requests[key] ?? 0) + 1;
      return HttpResponse.json({
        items:
          kind === "indicators"
            ? [{ open_time_ms: candles[0].open_time_ms, values: {} }]
            : [],
        next_cursor: null,
      });
    }),
  );
  const props = { id: session.id, navigate: vi.fn() };
  const view = render(<SessionDetail {...props} runId={runs[0].id} />);
  await screen.findByText(`Gráfico ${runs[0].id} · 1 indicadores`);
  view.rerender(<SessionDetail {...props} runId={runs[1].id} />);
  await screen.findByText(`Gráfico ${runs[1].id} · 1 indicadores`);
  view.rerender(<SessionDetail {...props} runId={runs[0].id} />);
  await screen.findByText(`Gráfico ${runs[0].id} · 1 indicadores`);
  for (const kind of ["indicators", "equity", "events"])
    expect(requests[`${runs[0].id}:${kind}`]).toBe(1);

  view.rerender(<SessionDetail {...props} runId={runs[1].id} />);
  await screen.findByText(`Gráfico ${runs[1].id} · 1 indicadores`);
  changed = true;
  view.rerender(<SessionDetail {...props} runId={runs[0].id} />);
  await screen.findByText(`Gráfico ${runs[0].id} · 1 indicadores`);
  await waitFor(() => {
    for (const kind of ["indicators", "equity", "events"])
      expect(requests[`${runs[0].id}:${kind}`]).toBe(2);
  });
});

it.each(["indicators", "equity"])(
  "aguarda todas as páginas de %s antes de exibir os gráficos, inclusive ao trocar de processamento",
  async (delayedKind) => {
    const releases: (() => void)[] = [];
    const gates = runs.map(
      () => new Promise<void>((resolve) => releases.push(resolve)),
    );
    const pending = vi.fn();
    server.use(
      http.get(apiBase + "/runs/:id/series", async ({ params, request }) => {
        const index = runs.findIndex((run) => run.id === params.id);
        const url = new URL(request.url);
        const kind = url.searchParams.get("kind");
        if (kind === delayedKind && !url.searchParams.has("cursor"))
          return HttpResponse.json({ items: [], next_cursor: "last-page" });
        if (kind === delayedKind) {
          pending(params.id);
          await gates[index];
        }
        return HttpResponse.json({
          items:
            kind === "indicators"
              ? [{ open_time_ms: candles[0].open_time_ms, values: {} }]
              : [],
          next_cursor: null,
        });
      }),
    );
    const view = render(
      <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
    );
    try {
      await waitFor(() => expect(pending).toHaveBeenCalledWith(runs[0].id));
      expect(screen.queryByTestId("chart")).not.toBeInTheDocument();
      releases[0]();
      await screen.findByText(`Gráfico ${runs[0].id} · 1 indicadores`);
      const originalChart = screen.getByTestId("chart");

      view.rerender(
        <SessionDetail id={session.id} runId={runs[1].id} navigate={vi.fn()} />,
      );
      expect(screen.getByTestId("chart")).not.toBeVisible();
      await waitFor(() => expect(pending).toHaveBeenCalledWith(runs[1].id));
      expect(screen.getByTestId("chart")).not.toBeVisible();
      releases[1]();
      await screen.findByText(`Gráfico ${runs[1].id} · 1 indicadores`);
      expect(screen.getByTestId("chart")).toBe(originalChart);
      expect(originalChart).toBeVisible();
    } finally {
      releases.forEach((release) => release());
    }
  },
);

it("mantém resultados concluídos e oculta o histórico quando não há eventos", async () => {
  server.use(
    http.get(apiBase + `/runs/${runs[0].id}/series`, ({ request }) =>
      HttpResponse.json({
        items:
          new URL(request.url).searchParams.get("kind") === "indicators"
            ? [{ open_time_ms: candles[0].open_time_ms, values: {} }]
            : [],
        next_cursor: null,
      }),
    ),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Gráfico ${runs[0].id} · 1 indicadores`);
  expect(
    screen.getByRole("heading", { name: "Comparar processamentos" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Histórico de sinais e execuções" }),
  ).not.toBeInTheDocument();
});

it("preserva candles e indicadores quando os eventos falham e recupera apenas o histórico ao retentar", async () => {
  const data = makeSeries(runs[0], candles);
  let failEvents = true;
  const calls: Record<string, number> = {};
  server.use(
    http.get(apiBase + `/runs/${runs[0].id}/series`, ({ request }) => {
      const kind = new URL(request.url).searchParams.get("kind")!;
      calls[kind] = (calls[kind] ?? 0) + 1;
      if (kind === "events" && failEvents)
        return HttpResponse.json(
          {
            error: {
              code: "INTERNAL_ERROR",
              message: "Falha nos eventos",
              details: null,
            },
          },
          { status: 500 },
        );
      return HttpResponse.json({
        items: data[kind as keyof typeof data],
        next_cursor: null,
      });
    }),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "Não foi possível carregar os sinais e as execuções.",
  );
  await screen.findByText(
    `Gráfico ${runs[0].id} · ${data.indicators.length} indicadores`,
  );
  expect(screen.getByTestId("chart")).toBeVisible();
  const before = { ...calls };
  failEvents = false;
  await userEvent.click(
    within(alert).getByRole("button", { name: "Tentar novamente" }),
  );
  await screen.findByRole("button", {
    name: `Ver detalhes do evento ${data.events[0].id}`,
  });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(calls.indicators).toBe(before.indicators);
  expect(calls.equity).toBe(before.equity);
  expect(calls.events).toBe(before.events + 1);
});

it.each(["indicators", "equity"])(
  "mantém os candles visíveis quando a série %s falha",
  async (failedKind) => {
    server.use(
      http.get(apiBase + `/runs/${runs[0].id}/series`, ({ request }) => {
        const kind = new URL(request.url).searchParams.get("kind")!;
        if (kind === failedKind)
          return HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Série indisponível",
                details: null,
              },
            },
            { status: 503 },
          );
        return HttpResponse.json({ items: [], next_cursor: null });
      }),
    );
    render(
      <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os indicadores e o patrimônio.",
    );
    expect(screen.getByTestId("chart")).toBeVisible();
  },
);

it("mantém o processamento ao cancelar e concentra os parâmetros em Ver detalhes", async () => {
  location.hash = `/sessions/${session.id}?run=${runs[0].id}`;
  render(<App />);
  await screen.findByRole("button", {
    name: `Ver detalhes do processamento ${runs[0].id}`,
  });
  expect(document.querySelector(".parameters-toggle")).toBeNull();
  expect(
    screen.queryByRole("heading", { name: "Parâmetros efetivos" }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Novo processamento" }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Cancelar" }),
  );
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Ver detalhes do processamento ${runs[0].id}`,
    }),
  );
  expect(
    screen.getByRole("region", { name: "Parâmetros de entrada" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Parâmetros efetivos" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Buscar estratégia")).toBeNull();
});

it("exporta os candles secundários da fonte preservada na linha, incluindo todas as páginas", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const source = { ...dataset, id: "saved-pdf-secondary", interval: "5m" };
  const saved = {
    ...runs[1],
    policy: {
      secondary_contract: "SECONDARY_SIGNALS@3",
      secondary_dataset_id: source.id,
      secondary_content_hash: source.content_hash,
      secondary_interval: "5m",
      secondary_execution_interval: "1h",
    },
  };
  const pages: string[] = [];
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({
        ...session,
        visual_dataset_id: "different-current-source",
      }),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [runs[0], saved], next_cursor: null }),
    ),
    http.get(apiBase + `/runs/${saved.id}`, () => HttpResponse.json(saved)),
    http.get(apiBase + `/datasets/${source.id}`, () =>
      HttpResponse.json(source),
    ),
    http.get(apiBase + `/datasets/${source.id}/candles`, ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      pages.push(cursor ?? "first");
      return HttpResponse.json(
        cursor
          ? { items: candles.slice(1), next_cursor: null }
          : { items: candles.slice(0, 1), next_cursor: "next" },
      );
    }),
  );
  render(
    <SessionDetail id={session.id} runId={runs[0].id} navigate={vi.fn()} />,
  );
  const comparison = (
    await screen.findByRole("heading", { name: "Comparar processamentos" })
  ).parentElement!;
  const row = within(comparison).getByText(saved.id).closest("tr")!;
  await userEvent.click(
    within(row).getByRole("button", { name: "Exportar PDF" }),
  );
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({
      run: saved,
      secondary: { dataset: source, candles },
    }),
  );
  expect(pages).toEqual(["first", "next"]);
  expect(screen.getByTestId("chart")).toHaveTextContent(runs[0].id);
});
