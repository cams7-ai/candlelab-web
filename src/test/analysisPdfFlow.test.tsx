import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { SessionDetail } from "../components/SessionDetail";
import { downloadRunPdf } from "../runPdf";
import { apiBase } from "../api";
import { runs, session, dataset, candles } from "../mocks/fixtures";
import { server } from "./setup";
import { breadthPdfFixture } from "./fixtures/breadthPdf";
import type { TimeWindowRange } from "../types";
vi.mock("../runPdf", () => ({ downloadRunPdf: vi.fn() }));
vi.mock("../components/SecondaryChart", () => ({ default: () => <div /> }));
vi.mock("../components/Chart", () => ({
  Chart: ({
    indicators,
    onTimeWindowChange,
    onLatestPitchforkOnlyChange,
    onRetrospectiveOverlaysChange,
    onVolumeEnabledChange,
  }: {
    indicators: unknown[];
    onTimeWindowChange?: (range: TimeWindowRange | undefined) => void;
    onLatestPitchforkOnlyChange?: (enabled: boolean) => void;
    onRetrospectiveOverlaysChange?: (enabled: boolean) => void;
    onVolumeEnabledChange?: (enabled: boolean) => void;
  }) => (
    <div>
      Dados completos: {indicators.length}
      <button onClick={() => onVolumeEnabledChange?.(true)}>
        Ativar volume de teste
      </button>
      <button onClick={() => onVolumeEnabledChange?.(false)}>
        Desativar volume de teste
      </button>
      <button onClick={() => onRetrospectiveOverlaysChange?.(true)}>
        Ativar desenhos de teste
      </button>
      <button onClick={() => onRetrospectiveOverlaysChange?.(false)}>
        Desativar desenhos de teste
      </button>
      <button onClick={() => onLatestPitchforkOnlyChange?.(true)}>
        Último garfo de teste
      </button>
      <button onClick={() => onLatestPitchforkOnlyChange?.(false)}>
        Histórico de teste
      </button>
      <button
        onClick={() =>
          onTimeWindowChange?.({
            start_time_ms: candles[30].open_time_ms,
            end_time_ms: candles[70].open_time_ms,
          })
        }
      >
        Aplicar janela de teste
      </button>
      <button onClick={() => onTimeWindowChange?.(undefined)}>
        Limpar janela de teste
      </button>
    </div>
  ),
}));
function source(backtest = false, windowed = false) {
  const selected = windowed ? candles.slice(20, 130) : candles;
  const window = {
    id: "saved-window",
    name: "Período selecionado",
    start_time_ms: selected[0].open_time_ms,
    end_time_ms: selected.at(-1)!.open_time_ms,
    first_open_time_ms: selected[0].open_time_ms,
    last_open_time_ms: selected.at(-1)!.open_time_ms,
    candle_count: selected.length,
  };
  const run = {
    ...runs[0],
    policy: windowed
      ? { analysis_time_window: JSON.stringify(window) }
      : undefined,
    kind: "analysis",
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
    series_metadata: {
      alpha: { label: "Média", unit: "price", pane: "price", style: "line" },
    },
    parameters: { indicators_json: '{"indicators":[]}' },
  };
  if (backtest)
    Object.assign(run, {
      kind: "backtest",
      strategy_id: runs[0].strategy_id,
      summary: runs[0].summary,
    });
  const points = selected.map((c) => ({
    open_time_ms: c.open_time_ms,
    values: { alpha: c.close },
  }));
  let incomplete = false,
    seriesRequests = 0,
    candleRequests = 0;
  server.use(
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [run], next_cursor: null }),
    ),
    http.get(apiBase + "/runs/:id", () => HttpResponse.json(run)),
    http.get(apiBase + "/datasets/:id", () => HttpResponse.json(dataset)),
    http.get(apiBase + "/runs/:id/series", ({ request }) => {
      const u = new URL(request.url);
      if (u.searchParams.get("kind") !== "indicators")
        return HttpResponse.json({ items: [], next_cursor: null });
      seriesRequests++;
      return HttpResponse.json(
        incomplete
          ? { items: points.slice(0, 1), next_cursor: null }
          : u.searchParams.has("cursor")
            ? { items: points.slice(90), next_cursor: null }
            : { items: points.slice(0, 90), next_cursor: "second" },
      );
    }),
    http.get(apiBase + "/datasets/:id/candles", ({ request }) => {
      candleRequests++;
      const url = new URL(request.url);
      const filtered = candles.filter(
        (c) =>
          (!url.searchParams.has("from_ms") ||
            c.open_time_ms >= Number(url.searchParams.get("from_ms"))) &&
          (!url.searchParams.has("to_ms") ||
            c.open_time_ms < Number(url.searchParams.get("to_ms"))),
      );
      return HttpResponse.json(
        new URL(request.url).searchParams.has("cursor")
          ? { items: filtered.slice(90), next_cursor: null }
          : { items: filtered.slice(0, 90), next_cursor: "second" },
      );
    }),
  );
  return {
    run,
    points,
    counts: () => [seriesRequests, candleRequests],
    fail: () => {
      incomplete = true;
    },
  };
}
it("PDF de análise recarrega todas as páginas de séries e candles e usa o snapshot da API", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = source();
  const indicatorCatalog = [
    {
      id: "INDICATOR@1",
      name: "Indicador do catálogo",
      defaults: {},
      outputs: ["value"],
      parameters_schema: { properties: {} },
    },
  ];
  server.use(
    http.get(apiBase + "/indicators", () =>
      HttpResponse.json({ items: indicatorCatalog }),
    ),
  );
  render(
    <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Dados completos: ${candles.length}`);
  const before = data.counts();
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({
      run: data.run,
      dataset,
      candles,
      indicators: data.points,
      indicatorCatalog,
      volumeEnabled: false,
      events: [],
      equity: [],
    }),
  );
  expect(data.counts()).toEqual([before[0] + 2, before[1] + 2]);
});
it("PDF de análise não baixa documento parcial quando falta uma página de indicadores", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = source();
  render(
    <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Dados completos: ${candles.length}`);
  data.fail();
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  expect(
    await screen.findByText(/séries recebidas estão incompletas/),
  ).toBeInTheDocument();
  expect(downloadRunPdf).not.toHaveBeenCalled();
});

it("PDF de backtest recarrega indicadores e candles completos antes de baixar", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = source(true);
  render(
    <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Dados completos: ${candles.length}`);
  const before = data.counts();
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({
      run: data.run,
      dataset,
      candles,
      indicators: data.points,
    }),
  );
  expect(data.counts()).toEqual([before[0] + 2, before[1] + 2]);
});

it("PDF de análise com janela usa somente os candles e as séries do snapshot", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = source(false, true);
  render(
    <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Dados completos: ${data.points.length}`);
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenCalledWith(
    expect.objectContaining({
      dataset,
      run: data.run,
      candles: candles.slice(20, 130),
      indicators: data.points,
    }),
  );
  vi.mocked(downloadRunPdf).mockClear();
  data.fail();
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  expect(
    await screen.findByText(/séries recebidas estão incompletas/),
  ).toBeInTheDocument();
  expect(downloadRunPdf).not.toHaveBeenCalled();
});

it("não baixa PDF parcial se o catálogo de rótulos falhar", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const data = source();
  render(
    <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Dados completos: ${candles.length}`);
  server.use(
    http.get(apiBase + "/indicators", () =>
      HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Catálogo indisponível",
            details: null,
          },
        },
        { status: 503 },
      ),
    ),
  );
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  expect(await screen.findByText(/Catálogo indisponível/)).toBeInTheDocument();
  expect(downloadRunPdf).not.toHaveBeenCalled();
});

it.each([false, true])(
  "PDF preserva a janela do clique mesmo se ela mudar durante a exportação (backtest=%s)",
  async (backtest) => {
    vi.mocked(downloadRunPdf).mockClear();
    const data = source(backtest);
    render(
      <SessionDetail id={session.id} runId={data.run.id} navigate={vi.fn()} />,
    );
    await screen.findByText(`Dados completos: ${candles.length}`);
    await userEvent.click(
      screen.getByRole("button", { name: "Aplicar janela de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Último garfo de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Ativar desenhos de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Ativar volume de teste" }),
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(apiBase + "/runs/:id", async () => {
        await gate;
        return HttpResponse.json(data.run);
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Limpar janela de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Histórico de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Desativar desenhos de teste" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Desativar volume de teste" }),
    );
    release();
    await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
    expect(downloadRunPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        latestPitchforkOnly: true,
        retrospectiveOverlays: true,
        volumeEnabled: true,
        selectedTimeWindow: {
          start_time_ms: candles[30].open_time_ms,
          end_time_ms: candles[70].open_time_ms,
        },
        candles,
        indicators: data.points,
      }),
    );
  },
);

it("Exportar PDF carrega as fontes registradas e rejeita conteúdo alterado sem baixar outro arquivo", async () => {
  vi.mocked(downloadRunPdf).mockClear();
  const { report, sources } = breadthPdfFixture();
  let changed = false;
  const requested: URL[] = [];
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json(report.session),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [report.run], next_cursor: null }),
    ),
    http.get(apiBase + `/runs/${report.run.id}`, () =>
      HttpResponse.json(report.run),
    ),
    http.get(apiBase + `/runs/${report.run.id}/series`, ({ request }) =>
      HttpResponse.json({
        items:
          new URL(request.url).searchParams.get("kind") === "indicators"
            ? report.indicators
            : [],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + "/datasets/:id", ({ params }) => {
      const source = sources.find((s) => s.dataset.id === params.id)!;
      return HttpResponse.json(
        changed && source.dataset.symbol === "ETHUSDT"
          ? { ...source.dataset, content_hash: "changed" }
          : source.dataset,
      );
    }),
    http.get(apiBase + "/datasets/:id/candles", ({ params, request }) => {
      const url = new URL(request.url);
      requested.push(url);
      const source = sources.find((s) => s.dataset.id === params.id)!;
      const second = url.searchParams.has("cursor");
      return HttpResponse.json({
        items: second ? source.candles.slice(48) : source.candles.slice(0, 48),
        next_cursor: second ? null : "second",
      });
    }),
  );
  render(
    <SessionDetail id={session.id} runId={report.run.id} navigate={vi.fn()} />,
  );
  await screen.findByText("Dados completos: 96");
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  await waitFor(() => expect(downloadRunPdf).toHaveBeenCalledOnce());
  expect(downloadRunPdf).toHaveBeenLastCalledWith(
    expect.objectContaining({
      analysisSources: sources,
      run: report.run,
      dataset: report.dataset,
      candles: report.candles,
    }),
  );
  for (const source of sources.slice(1))
    expect(
      requested.filter((u) => u.pathname.includes(source.dataset.id)),
    ).toHaveLength(2);
  changed = true;
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Exportar PDF" })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
  expect(
    await screen.findByText(
      "A fonte ETHUSDT não corresponde ao snapshot do processamento.",
    ),
  ).toBeInTheDocument();
  expect(downloadRunPdf).toHaveBeenCalledOnce();
});
