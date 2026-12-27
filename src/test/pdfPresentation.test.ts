import { afterEach, expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import { buildRunPdf } from "../runPdf";
import { hasRetrospectiveDrawings, reportScene } from "../reportScene";
import * as pdfScene from "../pdfScene";
import * as analysisPdf from "../analysisPdf";
import {
  geometryIndicators,
  presentationReport,
} from "./helpers/pdfPresentationFixtures";
import {
  calendarMonths,
  calendarMetrics,
  calendarOutput,
} from "../seasonality";

afterEach(() => vi.restoreAllMocks());

it.each(geometryIndicators)(
  "reutiliza a geometria da tela e oculta linhas substituídas de %s",
  (id) => {
    const report = presentationReport(id);
    expect(hasRetrospectiveDrawings(report.run)).toBe(true);
    const before = JSON.stringify(report);
    const expected = reportScene(report.candles, report.indicators, report.run);
    expect(expected.shapes.length).toBeGreaterThan(0);
    const scene = vi.spyOn(pdfScene, "drawPdfScene");
    const series = vi.spyOn(analysisPdf, "drawPdfSeries");
    buildRunPdf(report);
    expect(scene).toHaveBeenCalledOnce();
    expect(scene.mock.calls[0][1]).toEqual(expected);
    const drawnKeys = series.mock.calls.flatMap((call) =>
      call[1].map((s) => s.key),
    );
    expected.hiddenKeys.forEach((key) => expect(drawnKeys).not.toContain(key));
    if (id === "ICHIMOKU@1" || id === "WILLIAMS_ALLIGATOR@1") {
      const [, , px, , frame] = scene.mock.calls[0];
      expect(px(report.candles.length - 1)).toBeLessThan(
        frame.left + frame.width,
      );
    }
    expect(JSON.stringify(report)).toBe(before);
  },
);

it("preserva o último pitchfork e o recorte sem restaurar projeções retrospectivas", () => {
  const report = presentationReport("PIVOT_PITCHFORK@1");
  const scene = vi.spyOn(pdfScene, "drawPdfScene");
  buildRunPdf({
    ...report,
    latestPitchforkOnly: true,
    selectedTimeWindow: {
      start_time_ms: report.candles[20].open_time_ms,
      end_time_ms: report.candles[40].open_time_ms,
    },
  });
  expect(scene.mock.calls[0][1].shapes).toHaveLength(0);
  const [, , px] = scene.mock.calls[0];
  expect(px(0)).toBeLessThan(px(20));
});

it("desenha caixas, transparências, tracejados e rótulos com recorte do painel", () => {
  const doc = new jsPDF();
  const clip = vi.spyOn(doc, "clip");
  const colors = vi.spyOn(doc, "setDrawColor");
  const text = vi.spyOn(doc, "text");
  pdfScene.drawPdfScene(
    doc,
    {
      shapes: [
        {
          kind: "box",
          x1: -10,
          x2: 30,
          y1: 1,
          y2: 4,
          color: "#00000055",
          dashed: true,
        },
        {
          kind: "line",
          x1: 2,
          x2: 2,
          y1: 1,
          y2: 4,
          color: "#123456",
          label: "Lua cheia",
        },
      ],
      hiddenKeys: [],
      notes: [],
      gaps: [],
      activeGaps: 0,
    },
    (i) => 20 + i,
    (v) => 50 - v,
    { left: 20, top: 30, width: 40, height: 20 },
  );
  expect(clip).toHaveBeenCalledOnce();
  expect(colors).toHaveBeenCalledWith(170, 170, 170);
  expect(text).toHaveBeenCalledWith(
    "Lua cheia",
    expect.any(Number),
    expect.any(Number),
  );
});

it("exporta tabela e barras mensais com a última observação completa, independente da janela", () => {
  const report = presentationReport("SEASONALITY_CALENDAR@1");
  report.run.series_metadata = {};
  for (let month = 1; month <= 12; month++)
    for (const metric of calendarMetrics) {
      const key = `study__${calendarOutput(month, metric)}`;
      if (month === 2 && metric === "stddev_sample_pct") continue;
      report.run.series_metadata[key] = {
        label: key,
        pane: "study",
        unit: metric === "sample_count" ? "count" : "percent",
        style: "line",
      };
    }
  report.indicators.forEach(
    (p, i) =>
      (p.values = Object.fromEntries(
        Object.keys(report.run.series_metadata!).map((key) => [
          key,
          key.includes("stddev")
            ? null
            : key.includes("sample_count")
              ? "0"
              : String(i),
        ]),
      )),
  );
  const series = vi.spyOn(analysisPdf, "drawPdfSeries");
  const pdf = buildRunPdf({
    ...report,
    selectedTimeWindow: {
      start_time_ms: 0,
      end_time_ms: report.candles[10].open_time_ms,
    },
  });
  const text = pdf.internal.pages.flat().join("\n");
  calendarMonths.forEach((month) => expect(text).toContain(month));
  expect(text).toContain("Sazonalidade dos 12 meses");
  expect(text).toContain("Não selecionado");
  expect(text).toContain("Sem amostra");
  expect(text).toContain("79"); // Last persisted point, not the end of the chart window.
  expect(series.mock.calls.flatMap((call) => call[1])).toHaveLength(0);
});

it("exporta limiares de parâmetros selecionados e ignora referências fora da escala", () => {
  const report = presentationReport("RSI@1");
  report.run.parameters = {
    indicators_json: JSON.stringify({
      indicators: [
        {
          key: "study",
          indicator_id: "RSI@1",
          parameters: { oversold: 30, overbought: 70, outside: 150 },
        },
      ],
    }),
  };
  report.run.series_metadata!.study__value = {
    label: "RSI",
    pane: "study",
    unit: "index",
    bounds: [0, 100],
    style: "line",
    threshold_parameters: ["oversold", "overbought", "outside"],
  };
  report.indicators.forEach(
    (p, i) => (p.values.study__value = String(40 + (i % 20))),
  );
  const pdf = buildRunPdf(report);
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("oversold: 30");
  expect(text).toContain("overbought: 70");
  expect(text).not.toContain("outside: 150");
});

it("desenha séries de estado com degraus e referências da estratégia", () => {
  const report = presentationReport("RSI@1");
  report.run.parameters = { limit: 2 };
  const model = analysisPdf.prepareIndicatorPanels(
    {
      daily_peak: {
        label: "Pico",
        unit: "price",
        pane: "price",
        style: "line",
        threshold_parameters: ["limit"],
      },
    },
    report.dataset,
    [
      { open_time_ms: 0, values: { daily_peak: "1" } },
      { open_time_ms: 1, values: { daily_peak: "3" } },
    ],
  );
  analysisPdf.configurePdfSeries(model, report.run);
  const doc = new jsPDF();
  const line = vi.spyOn(doc, "line");
  analysisPdf.drawPdfSeries(
    doc,
    model.panels[0].series,
    (i) => i * 10,
    (v) => 100 - v,
    100,
  );
  expect(line).toHaveBeenCalledWith(0, 99, 10, 99);
  expect(line).toHaveBeenCalledWith(10, 99, 10, 97);
});

it("mantém as séries causais quando os desenhos retrospectivos estão desativados", () => {
  const report = presentationReport("ICHIMOKU@1");
  const scene = vi.spyOn(pdfScene, "drawPdfScene");
  const series = vi.spyOn(analysisPdf, "drawPdfSeries");
  buildRunPdf({ ...report, retrospectiveOverlays: false });
  expect(scene.mock.calls[0][1].shapes).toHaveLength(0);
  const keys = series.mock.calls.flatMap((call) => call[1].map((s) => s.key));
  expect(keys).toContain("study__span_a");
  expect(keys).toContain("study__span_b");
});
