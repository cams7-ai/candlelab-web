import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { SessionDetail } from "../components/SessionDetail";
import { downloadRunPdf } from "../runPdf";
import { apiBase } from "../api";
import { runs, session, dataset, candles } from "../mocks/fixtures";
import { server } from "./setup";
vi.mock("../runPdf", () => ({ downloadRunPdf: vi.fn() }));
vi.mock("../components/Chart", () => ({
  Chart: ({ indicators }: { indicators: unknown[] }) => (
    <div>Dados completos: {indicators.length}</div>
  ),
}));
function source(backtest = false) {
  const run = {
    ...runs[0],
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
  const points = candles.map((c) => ({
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
      return HttpResponse.json(
        new URL(request.url).searchParams.has("cursor")
          ? { items: candles.slice(90), next_cursor: null }
          : { items: candles.slice(0, 90), next_cursor: "second" },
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
