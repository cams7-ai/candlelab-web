import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import {
  loadAnalysisPdfSources,
  prepareAnalysisSourcePdfs,
} from "../analysisSourcePdf";
import { buildRunPdf } from "../runPdf";
import { server } from "./setup";
import { breadthPdfFixture } from "./fixtures/breadthPdf";

it("exporta quatro gráficos adicionais na mesma janela e registra as cinco fontes", () => {
  const { report, first, step } = breadthPdfFixture();
  const original = structuredClone(report.run);
  const window = {
    start_time_ms: first + 24 * step,
    end_time_ms: first + 47 * step,
  };
  const models = prepareAnalysisSourcePdfs(
    report.run,
    report.dataset,
    report.candles,
    report.analysisSources!,
    report.candles.slice(24, 48),
  );
  expect(models).toHaveLength(5);
  expect(models.filter((m) => m.primary)).toHaveLength(1);
  for (const model of models) {
    expect(model.candles).toHaveLength(24);
    expect(model.candles[0].open_time_ms).toBe(window.start_time_ms);
    expect(model.candles.at(-1)!.open_time_ms).toBe(window.end_time_ms);
  }
  const pdf = buildRunPdf({ ...report, selectedTimeWindow: window });
  const text = pdf.internal.pages.flat().join("\n");
  for (const source of report.analysisSources!) {
    expect(text).toContain(source.dataset.id);
    expect(text).toContain(source.dataset.content_hash);
  }
  for (const symbol of ["ETH", "BNB", "SOL", "XRP"])
    expect(text).toContain(`Fonte do indicador - ${symbol}/USDT | 1h`);
  expect(text).not.toContain("Fonte do indicador - BTC/USDT");
  expect(text).toContain("Candles principais reutilizados");
  expect(text).toContain("Ativos do universo");
  expect(text).toContain("24 candles em 24 barras OHLC");
  expect(text).not.toContain("Setas cinza");
  expect(text).not.toContain("Resumo financeiro");
  expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(6);
  expect(report.run).toEqual(original);
});

it.each([
  "missing",
  "hash",
  "symbol",
  "interval",
  "gap",
  "duplicate",
  "order",
  "price",
])("impede relatório incompleto ou fonte divergente: %s", (failure) => {
  const { report } = breadthPdfFixture();
  const source = report.analysisSources![1];
  if (failure === "missing") report.analysisSources!.splice(1, 1);
  if (failure === "hash") source.dataset.content_hash = "changed";
  if (failure === "symbol") source.dataset.symbol = "BTCUSDT";
  if (failure === "interval") source.dataset.interval = "5m";
  if (failure === "gap") source.candles.splice(1, 1);
  if (failure === "duplicate") source.candles[1] = source.candles[0];
  if (failure === "order") source.candles.reverse();
  if (failure === "price") source.candles[0].close = "invalid";
  expect(() =>
    buildRunPdf({
      ...report,
      selectedTimeWindow: {
        start_time_ms: report.candles[24].open_time_ms,
        end_time_ms: report.candles[47].open_time_ms,
      },
    }),
  ).toThrow(/fonte ETHUSDT/);
});

it("carrega as páginas de todas as fontes e reutiliza os candles principais sem outra requisição", async () => {
  const { report, sources, first, step } = breadthPdfFixture();
  const requested: URL[] = [];
  server.use(
    http.get(apiBase + "/datasets/:id", ({ params }) => {
      requested.push(new URL(apiBase + `/datasets/${params.id}`));
      return HttpResponse.json(
        sources.find((s) => s.dataset.id === params.id)!.dataset,
      );
    }),
    http.get(apiBase + "/datasets/:id/candles", ({ request, params }) => {
      const url = new URL(request.url);
      requested.push(url);
      const source = sources.find((s) => s.dataset.id === params.id)!;
      const second = url.searchParams.has("cursor");
      return HttpResponse.json({
        items: second ? source.candles.slice(48) : source.candles.slice(0, 48),
        next_cursor: second ? null : "next",
      });
    }),
  );
  const loaded = await loadAnalysisPdfSources(
    report.run,
    report.dataset,
    report.candles,
  );
  expect(loaded).toHaveLength(5);
  expect(loaded[0].candles).toBe(report.candles);
  expect(requested).toHaveLength(12);
  expect(
    requested.some((url) => url.pathname.includes(report.dataset.id)),
  ).toBe(false);
  for (const url of requested.filter((u) => u.pathname.endsWith("/candles"))) {
    expect(url.searchParams.get("from_ms")).toBe(String(first));
    expect(url.searchParams.get("to_ms")).toBe(String(first + 96 * step));
  }
  for (const source of loaded) expect(source.candles).toHaveLength(96);
});

it("respeita o cancelamento do carregamento das fontes", async () => {
  const { report } = breadthPdfFixture();
  const controller = new AbortController();
  controller.abort();
  await expect(
    loadAnalysisPdfSources(
      report.run,
      report.dataset,
      report.candles,
      controller.signal,
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
});

it("preserva fontes de cálculo de 1m que cobrem dias anteriores sem exigir candles no período do gráfico", async () => {
  const { report, first } = breadthPdfFixture();
  const source = {
    ...report.dataset,
    id: "previous-day-minutes",
    interval: "1m",
    content_hash: "minute-hash",
    first_open_time_ms: first - 86_400_000,
    last_open_time_ms: first - 60_000,
    candle_count: 1440,
  };
  report.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "profile",
        indicator_id: "PRIOR_DAY_VOLUME_PROFILE@1",
        parameters: { bins: 24 },
      },
    ],
  });
  report.run.policy = {
    analysis_sources: JSON.stringify({
      profile: {
        BTCUSDT: {
          id: source.id,
          symbol: source.symbol,
          interval: source.interval,
          content_hash: source.content_hash,
        },
      },
    }),
  };
  let candleRequests = 0;
  server.use(
    http.get(apiBase + `/datasets/${source.id}`, () =>
      HttpResponse.json(source),
    ),
    http.get(apiBase + `/datasets/${source.id}/candles`, () => {
      candleRequests++;
      return HttpResponse.json({ items: [], next_cursor: null });
    }),
  );
  const loaded = await loadAnalysisPdfSources(
    report.run,
    report.dataset,
    report.candles,
  );
  expect(loaded).toEqual([{ dataset: source, candles: [] }]);
  expect(candleRequests).toBe(0);
  const pdf = buildRunPdf({ ...report, analysisSources: loaded });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain(source.id);
  expect(text).toContain(source.content_hash);
  expect(text).not.toContain("Fonte do indicador -");
});
