import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import type { ChartNavigation } from "../chartNavigation";
import { SessionDetail } from "../components/SessionDetail";
import { dataset, runs, session, candles } from "../mocks/fixtures";
import type { Dataset, Run, TimeWindowRange } from "../types";
import { server } from "./setup";

const charts = vi.hoisted(() => ({
  instances: [] as ReturnType<typeof makeChart>[],
}));
function makeChart() {
  const scale = {
    fitContent: vi.fn(),
    subscribeVisibleLogicalRangeChange: vi.fn(),
    unsubscribeVisibleLogicalRangeChange: vi.fn(),
    subscribeSizeChange: vi.fn(),
    unsubscribeSizeChange: vi.fn(),
    getVisibleLogicalRange: () => null,
    setVisibleLogicalRange: vi.fn(),
  };
  return {
    addSeries: vi.fn(() => ({
      setData: vi.fn(),
      attachPrimitive: vi.fn(),
      detachPrimitive: vi.fn(),
    })),
    panes: () => [{ attachPrimitive: vi.fn(), detachPrimitive: vi.fn() }],
    timeScale: () => scale,
    applyOptions: vi.fn(),
    subscribeCrosshairMove: vi.fn(),
    unsubscribeCrosshairMove: vi.fn(),
    remove: vi.fn(),
  };
}
vi.mock("lightweight-charts", async (original) => ({
  ...(await original<typeof import("lightweight-charts")>()),
  createChart: vi.fn(() => {
    const chart = makeChart();
    charts.instances.push(chart);
    return chart;
  }),
}));
vi.mock("../components/Chart", () => ({
  Chart: ({
    run,
    navigation,
    onTimeWindowChange,
    dataset: main,
  }: {
    run?: Run;
    navigation: ChartNavigation;
    dataset: Dataset;
    onTimeWindowChange: (range: TimeWindowRange) => void;
  }) => (
    <div>
      <span>Processamento {run?.id}</span>
      <button
        onClick={() =>
          navigation.publish({
            from: main.first_open_time_ms,
            to: main.last_open_time_ms,
          })
        }
      >
        Mover gráfico principal
      </button>
      <button
        onClick={() =>
          onTimeWindowChange({
            start_time_ms: main.last_open_time_ms,
            end_time_ms: main.last_open_time_ms,
          })
        }
      >
        Recortar gráfico principal
      </button>
    </div>
  ),
}));

const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"];
const first = Date.UTC(2026, 5, 11);
const main = {
  ...dataset,
  interval: "1h",
  first_open_time_ms: first,
  last_open_time_ms: first + 3_600_000,
  candle_count: 2,
};
const rows = [0, 1].map((i) => ({
  ...candles[0],
  open_time_ms: first + i * 3_600_000,
  close_time_ms: first + (i + 1) * 3_600_000 - 1,
}));
const sources = symbols.map((symbol) => ({
  ...main,
  id: `saved-${symbol}`,
  symbol,
  base_asset: symbol.replace("USDT", ""),
  quote_asset: "USDT",
  content_hash: `hash-${symbol}`,
}));
const run: Run = {
  ...runs[0],
  id: "breadth-with-sources",
  kind: "analysis",
  strategy_id: "INDICATOR_ANALYSIS@1",
  parameters: {
    indicators_json: JSON.stringify({
      indicators: [
        {
          key: "universe",
          indicator_id: "BREADTH_LINE@1",
          parameters: { universe_json: JSON.stringify(symbols) },
        },
      ],
    }),
  },
  policy: {
    analysis_sources: JSON.stringify({
      universe: Object.fromEntries(
        sources.map((s) => [
          s.symbol,
          {
            id: s.id,
            symbol: s.symbol,
            interval: s.interval,
            content_hash: s.content_hash,
          },
        ]),
      ),
    }),
  },
};

function serveSources(overrides: Partial<Dataset> = {}) {
  const requested: URL[] = [];
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json(session),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [run, runs[1]], next_cursor: null }),
    ),
    http.get(apiBase + `/runs/${run.id}`, () => HttpResponse.json(run)),
    http.get(apiBase + `/runs/${runs[1].id}`, () => HttpResponse.json(runs[1])),
    http.get(apiBase + "/runs/:id/series", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.get(apiBase + "/datasets/:id", ({ params }) =>
      HttpResponse.json(
        params.id === main.id
          ? main
          : { ...sources.find((s) => s.id === params.id), ...overrides },
      ),
    ),
    http.get(apiBase + "/datasets/:id/candles", ({ request }) => {
      const url = new URL(request.url);
      requested.push(url);
      return HttpResponse.json({
        items: url.searchParams.has("cursor")
          ? rows.slice(1)
          : rows.slice(0, 1),
        next_cursor: url.searchParams.has("cursor") ? null : "second",
      });
    }),
  );
  return requested;
}

it("exibe as cinco fontes salvas, sincroniza zoom e recorte e remove os gráficos ao trocar de processamento", async () => {
  charts.instances.length = 0;
  const requested = serveSources();
  const view = render(
    <SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />,
  );
  for (const symbol of symbols) {
    expect(
      await screen.findByLabelText(`Gráfico da fonte ${symbol} 1h`),
    ).toBeInTheDocument();
  }
  await waitFor(() => expect(charts.instances).toHaveLength(5));
  for (const symbol of symbols) {
    const panel = screen.getByRole("region", { name: `Fonte de ${symbol}` });
    expect(panel).toHaveClass("panel", "secondary-chart-panel");
    expect(within(panel).queryByRole("heading")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    expect(
      within(panel).getByTitle(`${symbol.replace("USDT", "")}/USDT · 1h`),
    ).toBeInTheDocument();
  }

  for (const source of sources) {
    const urls = requested.filter((url) => url.pathname.includes(source.id));
    expect(urls).toHaveLength(2);
    expect(urls[0].searchParams.get("from_ms")).toBe(String(first));
    expect(urls[0].searchParams.get("to_ms")).toBe(String(first + 7_200_000));
  }
  fireEvent.click(
    screen.getByRole("button", { name: "Mover gráfico principal" }),
  );
  for (const chart of charts.instances) {
    expect(chart.timeScale().setVisibleLogicalRange).toHaveBeenLastCalledWith({
      from: 0.5,
      to: 0.5,
    });
  }
  const previous = [...charts.instances];
  fireEvent.click(
    screen.getByRole("button", { name: "Recortar gráfico principal" }),
  );
  await waitFor(() => expect(charts.instances).toHaveLength(10));
  for (const chart of previous) expect(chart.remove).toHaveBeenCalled();
  for (const chart of charts.instances.slice(5)) {
    expect(chart.addSeries.mock.results[0].value.setData).toHaveBeenCalledWith([
      expect.objectContaining({ time: (first + 3_600_000) / 1000 }),
    ]);
  }
  view.rerender(
    <SessionDetail id={session.id} runId={runs[1].id} navigate={vi.fn()} />,
  );
  await screen.findByText(`Processamento ${runs[1].id}`);
  expect(
    screen.queryByRole("region", { name: "Fonte de BTCUSDT" }),
  ).not.toBeInTheDocument();
  for (const chart of charts.instances) expect(chart.remove).toHaveBeenCalled();
});

it("omite a fonte que reutiliza os candles principais e carrega somente as outras quatro", async () => {
  charts.instances.length = 0;
  const requested = serveSources();
  const snapshot = JSON.parse(run.policy!.analysis_sources);
  snapshot.universe.BTCUSDT = {
    id: main.id,
    symbol: main.symbol,
    interval: main.interval,
    content_hash: main.content_hash,
  };
  server.use(
    http.get(apiBase + `/runs/${run.id}`, () =>
      HttpResponse.json({
        ...run,
        policy: { ...run.policy, analysis_sources: JSON.stringify(snapshot) },
      }),
    ),
  );
  render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
  for (const symbol of symbols.slice(1)) {
    expect(
      await screen.findByLabelText(`Gráfico da fonte ${symbol} 1h`),
    ).toBeInTheDocument();
  }
  await waitFor(() => expect(charts.instances).toHaveLength(4));
  expect(
    screen.queryByLabelText("Gráfico da fonte BTCUSDT 1h"),
  ).not.toBeInTheDocument();
  expect(screen.getByText(`Processamento ${run.id}`)).toBeInTheDocument();
  expect(
    requested.filter(
      (url) => url.pathname === `/api/v1/datasets/${main.id}/candles`,
    ),
  ).toHaveLength(2);
});

it.each([
  { symbol: "UNEXPECTED" },
  { interval: "5m" },
  { content_hash: "changed-after-processing" },
])(
  "mantém o principal disponível e rejeita uma fonte que difere do snapshot: %j",
  async (override) => {
    charts.instances.length = 0;
    serveSources(override);
    render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(5));
    expect(screen.getByText(`Processamento ${run.id}`)).toBeInTheDocument();
    expect(charts.instances).toHaveLength(0);
  },
);
