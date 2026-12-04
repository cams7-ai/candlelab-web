import { expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import { tradeColors } from "../tradeOutcomes";
import {
  drawAnalysisPdf,
  preparePdfTradeMarkers,
  isPdfPriceOverlay,
  drawPdfSeries,
} from "../analysisPdf";
import { prepareBacktestPdf } from "../backtestPdf";
import { buildRunPdf } from "../runPdf";
import { candles, dataset, runs, session, makeSeries } from "../mocks/fixtures";
import type { Indicator, Run, SeriesDescriptor } from "../types";
const descriptor: SeriesDescriptor = {
  label: "MACD",
  unit: "price",
  pane: "macd",
  style: "line",
};
function fixture() {
  const points: Indicator[] = candles.map((c) => ({
    open_time_ms: c.open_time_ms,
    values: { macd: c.close },
  }));
  const run: Run = {
    ...runs[0],
    series_metadata: {
      macd: descriptor,
      atr_stop: { ...descriptor, pane: "price" },
    },
    dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
  };
  return { points, run };
}
it.each([{}, undefined])(
  "exporta backtest sem indicadores com metadados %s preservando o relatório financeiro",
  (metadata) => {
    const { run } = fixture();
    run.strategy_id = "TV_INSIDE_BAR@1";
    run.series_metadata = metadata;
    const points = candles.map((c) => ({
      open_time_ms: c.open_time_ms,
      values: {},
    }));
    const { model } = prepareBacktestPdf(run, dataset, points, candles);
    expect(model.panels).toEqual([]);
    expect(model.points).toBe(candles.length);
    const { events, equity } = makeSeries(run, candles);
    const doc = buildRunPdf({
      session,
      dataset,
      run,
      candles,
      events,
      equity,
      indicators: points,
      strategyName: "Inside Bar",
    });
    expect(doc.output()).toMatch(/^%PDF-/);
    const text = doc.internal.pages.flat().join("\n");
    expect(text).toContain("Resumo financeiro");
    expect(text).toContain("Candles e operações executadas");
    expect(text).toContain("Evolução do patrimônio");
    expect(text).toContain("Histórico de sinais e execuções");
    expect(text).toContain("Este backtest não possui séries de indicadores");
    expect(text).not.toContain("Indicadores técnicos");
    expect(text).not.toContain("Estatísticas dos indicadores");
    expect(text).not.toContain("Nenhuma saída selecionada para apresentar.");
    const newPage = vi.fn();
    drawAnalysisPdf(doc, model, newPage);
    expect(newPage).not.toHaveBeenCalled();
    expect(() =>
      prepareBacktestPdf(run, dataset, points.slice(1), candles),
    ).toThrow(/incompletas/);
    const misaligned = structuredClone(points);
    misaligned[5].open_time_ms++;
    expect(() => prepareBacktestPdf(run, dataset, misaligned, candles)).toThrow(
      /desalinhados/,
    );
  },
);
it("preserva séries opcionais ausentes como lacunas sem mutar a resposta", () => {
  const { run, points } = fixture();
  delete points[4].values.macd;
  const original = JSON.stringify(points);
  const { model, notes } = prepareBacktestPdf(run, dataset, points, candles);
  expect(model.panels).toHaveLength(2);
  expect(model.panels[0].series[0].count).toBe(points.length - 1);
  expect(model.panels[1].series[0].count).toBe(0);
  expect(notes.join(" ")).toContain("lacunas");
  expect(JSON.stringify(points)).toBe(original);
});
it("isola saídas sem metadados e aplica mapeamento legado apenas sem snapshot", () => {
  const { run, points } = fixture();
  points[0].values.unknown = "0.123456789012345678901";
  points[0].values.rsi = "50";
  let result = prepareBacktestPdf(run, dataset, points, candles);
  expect(
    result.model.panels.filter((p) => p.unit === "unclassified"),
  ).toHaveLength(2);
  result = prepareBacktestPdf(
    { ...run, series_metadata: undefined, dataset_snapshot: undefined },
    dataset,
    points,
    candles,
  );
  expect(result.model.panels.find((p) => p.pane === "rsi")?.range).toEqual([
    0, 100,
  ]);
  expect(result.notes.join(" ")).toContain("histórica");
  expect(
    result.model.panels.find((p) => p.unit === "unclassified")?.series[0].max,
  ).toBe(points[0].values.unknown);
});
it("recusa páginas faltantes, snapshot divergente, timestamps desalinhados e valores inválidos", () => {
  const { run, points } = fixture();
  expect(() =>
    prepareBacktestPdf(run, dataset, points.slice(1), candles),
  ).toThrow(/incompletas/);
  expect(() =>
    prepareBacktestPdf(
      run,
      { ...dataset, content_hash: "other" },
      points,
      candles,
    ),
  ).toThrow(/snapshot/);
  const changed = structuredClone(points);
  changed[5].open_time_ms++;
  expect(() => prepareBacktestPdf(run, dataset, changed, candles)).toThrow(
    /desalinhados/,
  );
  changed[5] = { ...points[5], values: { macd: "NaN" } };
  expect(() => prepareBacktestPdf(run, dataset, changed, candles)).toThrow(
    /inválido/,
  );
});
it("acrescenta painéis mantendo resumo financeiro, eventos e identificação do backtest", () => {
  const { run, points } = fixture();
  const pdf = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events: [],
    equity: [],
    indicators: points,
    strategyName: "MACD",
  });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("Resumo financeiro");
  expect(text).toContain("Indicadores técnicos");
  expect(text).toContain("Backtest histórico");
  expect(text).toContain("valores opcionais ausentes");
});

it("posiciona execuções no candle original, ignora sinais e outros ativos e reúne preenchimentos do mesmo lado", () => {
  const data = makeSeries(runs[0], candles);
  const fill = data.events.find((event) => event.kind === "fill")!;
  const events = [
    { ...fill, open_time_ms: candles[0].open_time_ms, side: "BUY" as const },
    { ...fill, open_time_ms: candles[0].open_time_ms, side: "BUY" as const },
    { ...fill, open_time_ms: candles[0].open_time_ms, side: "SELL" as const },
    {
      ...fill,
      open_time_ms: candles.at(-1)!.open_time_ms,
      side: "SELL" as const,
    },
    { ...fill, asset: "OTHER" },
    { ...fill, kind: "signal" as const },
    { ...fill, kind: "skipped" as const },
    { ...fill, open_time_ms: -1 },
  ];
  const before = JSON.stringify(events);
  expect(
    preparePdfTradeMarkers([...candles].reverse(), events, dataset.base_asset),
  ).toEqual([
    { index: 0, side: "BUY", color: tradeColors.buy },
    { index: 0, side: "SELL", color: tradeColors.unknown },
    { index: candles.length - 1, side: "SELL", color: tradeColors.unknown },
  ]);
  expect(JSON.stringify(events)).toBe(before);
});

it("repete as marcações e a legenda em cada painel usando o eixo temporal, mesmo com lacunas", () => {
  const { run, points } = fixture();
  const { model } = prepareBacktestPdf(run, dataset, points, candles);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const triangle = vi.spyOn(doc, "triangle");
  drawAnalysisPdf(
    doc,
    model,
    () => {
      doc.addPage();
    },
    [
      { index: 0, side: "BUY", color: tradeColors.buy },
      { index: candles.length - 1, side: "SELL", color: tradeColors.unknown },
    ],
  );
  const w = doc.internal.pageSize.getWidth();
  // Two executions plus four legend symbols per panel. The empty stop series also receives markers.
  expect(triangle).toHaveBeenCalledTimes(model.panels.length * 6);
  expect(triangle).toHaveBeenCalledWith(
    39,
    105,
    38.25,
    106.4,
    39.75,
    106.4,
    "F",
  );
  expect(triangle).toHaveBeenCalledWith(
    w - 14,
    57,
    w - 14.75,
    55.6,
    w - 13.25,
    55.6,
    "F",
  );
  const pages = (doc.internal.pages as unknown as string[][]).slice(2);
  for (const page of pages) {
    expect(page.join("\n")).toContain("Compra executada");
    expect(page.join("\n")).toContain("Venda executada");
  }
});

it("inclui as execuções dos dados exportados nos painéis do PDF de backtest", () => {
  const { run, points } = fixture();
  const { events } = makeSeries(run, candles);
  const doc = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events,
    equity: [],
    indicators: points,
    strategyName: "MACD",
  });
  const pages = (doc.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const panels = pages.filter((page) => page.includes("Indicadores técnicos"));
  expect(panels).toHaveLength(2);
  expect(
    panels.every(
      (page) =>
        page.includes("Compra executada") && page.includes("Venda executada"),
    ),
  ).toBe(true);
});

it.each([
  ["0", tradeColors.profit],
  ["0.01", tradeColors.loss],
  [undefined, tradeColors.unknown],
])("usa a cor da aplicação nas vendas com taxa %s", (feeRate, expected) => {
  const base = {
    open_time_ms: candles[0].open_time_ms,
    occurred_at_ms: candles[0].open_time_ms,
    quantity: "1",
    kind: "fill" as const,
  };
  const markers = preparePdfTradeMarkers(
    candles,
    [
      { ...base, id: "buy", seq: 0, side: "BUY", price: "100" },
      { ...base, id: "sell", seq: 1, side: "SELL", price: "101" },
    ],
    dataset.base_asset,
    feeRate,
  );
  expect(markers).toEqual([
    { index: 0, side: "BUY", color: tradeColors.buy },
    { index: 0, side: "SELL", color: expected },
  ]);
});

it("coloca o primeiro painel abaixo dos candles na mesma página e preserva os demais painéis e estatísticas", () => {
  const { run, points } = fixture();
  const doc = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events: [],
    equity: [],
    indicators: points,
    strategyName: "MACD",
  });
  const pages = (doc.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const chartIndex = pages.findIndex((page) =>
    page.includes("Candles e operações executadas"),
  );
  expect(pages[chartIndex]).toContain("Indicadores técnicos - 1/2");
  expect(pages[chartIndex].indexOf("Indicadores técnicos")).toBeGreaterThan(
    pages[chartIndex].indexOf("Candles e operações executadas"),
  );
  expect(pages[chartIndex + 1]).toContain("Indicadores técnicos - 2/2");
  expect(pages[chartIndex]).toContain("Estatísticas dos indicadores - 1/2");
  expect(pages[chartIndex]).toContain("macd");
  expect(pages[chartIndex + 1]).toContain("Estatísticas dos indicadores - 2/2");
  expect(
    pages.filter((page) => page.includes("Estatísticas dos indicadores")),
  ).toHaveLength(2);
});

it("mantém quatro séries e suas estatísticas na página de candles quando os valores cabem nas células", () => {
  const { run, points } = fixture();
  run.series_metadata = Object.fromEntries(
    Array.from({ length: 4 }, (_, i) => [
      `media${i}`,
      { ...descriptor, label: `Média móvel ${i}`, pane: "price" },
    ]),
  );
  points.forEach((point) => {
    point.values = Object.fromEntries(
      Object.keys(run.series_metadata!).map((key) => [key, "123.45"]),
    );
  });
  const doc = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events: [],
    equity: [],
    indicators: points,
    strategyName: "Médias",
  });
  const pages = (doc.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const chart = pages.find((page) =>
    page.includes("Candles e operações executadas"),
  )!;
  for (let i = 0; i < 4; i++) expect(chart).toContain(`media${i}`);
  expect(
    pages.filter((page) => page.includes("Estatísticas dos indicadores")),
  ).toHaveLength(1);
});

it("sobrepõe as médias aos candles e mantém RSI em escala independente, sem duplicar os gráficos", () => {
  const { run, points } = fixture();
  run.series_metadata = {
    media: { ...descriptor, label: "Média", pane: "price" },
    rsi: { ...descriptor, label: "RSI", unit: "index", pane: "rsi" },
  };
  points.forEach((point, i) => {
    point.values = { media: i > 2 ? candles[i].close : null, rsi: "50" };
  });
  const model = prepareBacktestPdf(run, dataset, points, candles).model;
  expect(model.panels.map(isPdfPriceOverlay)).toEqual([true, false]);
  const doc = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events: [],
    equity: [],
    indicators: points,
    strategyName: "Média e RSI",
  });
  const pages = (doc.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const chartIndex = pages.findIndex((page) =>
    page.includes("Candles e operações executadas"),
  );
  expect(pages[chartIndex]).toContain("Indicadores técnicos sobrepostos");
  expect(pages[chartIndex]).toContain("Estatísticas dos indicadores - 1/2");
  expect(pages[chartIndex]).toContain("media");
  expect(pages[chartIndex]).not.toContain("Indicadores técnicos - 1/2");
  expect(pages[chartIndex + 1]).toContain("Indicadores técnicos - 2/2");
  expect(pages[chartIndex + 1]).toContain("rsi");
});

it("preserva lacunas ao desenhar indicadores na escala compartilhada dos candles", () => {
  const { run, points } = fixture();
  points.forEach((point, i) => {
    point.values = { macd: i === 2 ? null : String(100 + i) };
  });
  const series = prepareBacktestPdf(run, dataset, points, candles).model
    .panels[0].series[0];
  const doc = new jsPDF();
  const line = vi.spyOn(doc, "line");
  drawPdfSeries(
    doc,
    [series],
    (i) => i * 2,
    (value) => 1000 - value,
    200,
  );
  expect(line).toHaveBeenCalledWith(0, 900, 2, 899);
  expect(line).not.toHaveBeenCalledWith(2, 899, 6, 897);
  expect(line).toHaveBeenCalledWith(6, 897, 8, 896);
});

it("desenha pivôs como linhas sobre os candles, como na aplicação, sem duplicar o painel", () => {
  const { run, points } = fixture();
  const pivot = {
    label: "pivot_high",
    unit: "price",
    pane: "price",
    style: "line" as const,
  };
  run.series_metadata = {
    pivot_high: pivot,
    pivot_low: { ...pivot, label: "pivot_low" },
  };
  points.forEach((point, i) => {
    point.values = {
      pivot_high: i === 5 ? "65000" : i === 25 ? "64000" : null,
      pivot_low: i === 15 ? "62000" : i === 35 ? "61000" : null,
    };
  });
  const before = JSON.stringify(points);
  const { model } = prepareBacktestPdf(run, dataset, points, candles);
  const drawing = new jsPDF();
  const line = vi.spyOn(drawing, "line");
  drawPdfSeries(
    drawing,
    model.panels[0].series,
    (i) => i,
    (value) => value / 1000,
    100,
    { subtle: true, connectWhitespace: true },
  );
  expect(line).toHaveBeenCalledWith(5, 65, 25, 64);
  expect(line).toHaveBeenCalledWith(15, 62, 35, 61);
  const data = makeSeries(run, candles);
  const doc = buildRunPdf({
    session,
    dataset,
    run,
    candles,
    events: data.events,
    equity: data.equity,
    indicators: points,
    strategyName: "Pivot extension",
  });
  const pages = (doc.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const chart = pages.find((page) =>
    page.includes("Candles e operações executadas"),
  )!;
  expect(chart).toContain("Indicadores técnicos sobrepostos");
  expect(chart).toContain("Estatísticas dos indicadores");
  expect(chart).toContain("pivot_high");
  expect(chart).toContain("pivot_low");
  expect(pages.join("\n")).not.toContain("Indicadores técnicos - 1/1");
  expect(
    pages.filter((page) => page.includes("Estatísticas dos indicadores")),
  ).toHaveLength(1);
  expect(JSON.stringify(points)).toBe(before);
});
