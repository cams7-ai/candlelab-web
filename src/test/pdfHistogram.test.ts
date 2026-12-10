import { afterEach, expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import * as plots from "../analysisPdf";
import { buildRunPdf } from "../runPdf";
import { presentationReport } from "./helpers/pdfPresentationFixtures";
import { runs } from "../mocks/fixtures";
import type { SeriesDescriptor } from "../types";

const histogram: SeriesDescriptor = {
  label: "Histograma",
  unit: "volume",
  pane: "study",
  style: "histogram",
};
afterEach(() => vi.restoreAllMocks());

it("preserva 4000 barras com sinais alternados, zero, lacunas e posições individuais", () => {
  const points = Array.from({ length: 4000 }, (_, i) => ({
    open_time_ms: i * 3_600_000,
    values: { value: ["12", "-7", "0", null][i % 4] },
  }));
  const original = JSON.stringify(points);
  const series = plots.samplePdfSeries(points, "value", histogram);
  expect(series.count).toBe(3000);
  expect(series.buckets).toHaveLength(4000);
  expect(series.samples).toHaveLength(3000);
  expect(series.samples.slice(0, 4).map((p) => p.index)).toEqual([0, 1, 2, 4]);
  expect(series.min).toBe("-7");
  expect(series.max).toBe("12");
  const doc = new jsPDF();
  const rect = vi.spyOn(doc, "rect");
  const line = vi.spyOn(doc, "line");
  plots.drawPdfSeries(
    doc,
    [series],
    (i) => 20 + (i / 3999) * 240,
    (v) => 80 - v,
    240,
  );
  expect(rect).toHaveBeenCalledTimes(2000);
  expect(line).toHaveBeenCalledTimes(1000);
  expect(rect.mock.calls[0][0]).toBeLessThan(rect.mock.calls[1][0]);
  expect(rect.mock.calls[0][2]).toBeLessThan(240 / 4000);
  expect(rect.mock.calls.every(([x, , w]) => x >= 20 && x + w <= 260)).toBe(
    true,
  );
  expect(JSON.stringify(points)).toBe(original);
});

it.each([
  "NET_VOLUME@1",
  "VOLUME@1",
  "VOLUME_MEAN@1",
  "TAKER_VOLUME@1",
  "VOLUME_24H@1",
  "UP_DOWN_INTRABAR@1",
  "AWESOME_OSCILLATOR@1",
])(
  "respeita a camada de volume e mantém as saídas selecionadas de %s",
  (id) => {
    const report = presentationReport(id);
    const outputs =
      id === "VOLUME@1"
        ? ["value", "mean"]
        : id === "TAKER_VOLUME@1"
          ? ["buy", "sell"]
          : id === "UP_DOWN_INTRABAR@1"
            ? ["up", "down"]
            : ["value"];
    report.run.parameters.indicators_json = JSON.stringify({
      indicators: [
        {
          key: "study",
          indicator_id: id,
          parameters: { aggregate_minutes: 60 },
        },
      ],
    });
    report.run.series_metadata = Object.fromEntries(
      outputs.map((key) => [
        `study__${key}`,
        {
          ...histogram,
          unit: id === "VOLUME_24H@1" ? "quote_currency" : "volume",
        },
      ]),
    );
    report.indicators.forEach(
      (p, i) =>
        (p.values = Object.fromEntries(
          outputs.map((key) => [`study__${key}`, i % 2 ? "4" : "-3"]),
        )),
    );
    report.candles.forEach((c) => (c.base_volume = "999999"));
    const before = JSON.stringify(report);
    const original = plots.prepareAnalysisPdf(
      report.run,
      report.dataset,
      report.indicators,
      report.candles,
    );
    for (const enabled of [false, true]) {
      const model = plots.prepareReportPanels(
        report.run,
        report.dataset,
        report.indicators,
        report.candles,
        original,
        enabled,
      );
      const allSeries = model.panels.flatMap((p) => [
        ...p.series,
        ...(p.secondary?.series ?? []),
      ]);
      expect(allSeries.some((s) => s.key === "candle_volume")).toBe(enabled);
      for (const output of outputs) {
        const key = `study__${output}`;
        expect(allSeries.some((s) => s.key === key)).toBe(
          !(id === "VOLUME@1" && output === "value"),
        );
      }
      if (id === "NET_VOLUME@1")
        expect(model.panels[0].range).toEqual(enabled ? [-3, 999999] : [-3, 4]);
      if (enabled) {
        const volume = allSeries.find((s) => s.key === "candle_volume")!;
        expect(volume.buckets).toHaveLength(report.candles.length);
        expect(volume.samples.every((p) => p.value === 999999)).toBe(true);
        expect(volume.barColors?.[0]).toBe(plots.PDF_HISTOGRAM_COLORS.positive);
        expect(volume.barColors?.[1]).toBe(plots.PDF_HISTOGRAM_COLORS.negative);
      }
    }
    expect(JSON.stringify(report)).toBe(before);
  },
);

it.each([false, true])(
  "respeita a camada de volume e o recorte no PDF completo (backtest=%s)",
  (backtest) => {
    const report = presentationReport("NET_VOLUME@1");
    if (backtest) {
      report.run.kind = "backtest";
      report.run.strategy_id = "SMA_RSI@1";
      report.run.summary = runs[0].summary;
    }
    report.run.series_metadata = { study__value: histogram };
    report.indicators.forEach(
      (p, i) => (p.values = { study__value: i % 2 ? "4" : "-3" }),
    );
    const spy = vi.spyOn(plots, "drawAnalysisPdf");
    const selectedTimeWindow = {
      start_time_ms: report.candles[10].open_time_ms,
      end_time_ms: report.candles[20].open_time_ms,
    };
    for (const volumeEnabled of [false, true]) {
      spy.mockClear();
      buildRunPdf({ ...report, selectedTimeWindow, volumeEnabled });
      const series = spy.mock.calls.flatMap((call) =>
        call[1].panels.flatMap((p) => [
          ...p.series,
          ...(p.secondary?.series ?? []),
        ]),
      );
      expect(series.some((s) => s.key === "candle_volume")).toBe(volumeEnabled);
      const net = series.find((s) => s.key === "study__value")!;
      expect(net.buckets).toHaveLength(11);
      expect(net.samples.map((p) => p.value)).toEqual(
        Array.from({ length: 11 }, (_, i) => (i % 2 ? 4 : -3)),
      );
    }
  },
);

it("ignora volume de candles indisponível mesmo com a camada ativada", () => {
  const report = presentationReport("NET_VOLUME@1");
  report.candles.forEach((c) => (c.base_volume = "invalid"));
  const model = plots.prepareReportPanels(
    report.run,
    report.dataset,
    report.indicators,
    report.candles,
    plots.prepareAnalysisPdf(
      report.run,
      report.dataset,
      report.indicators,
      report.candles,
    ),
    true,
  );
  expect(
    model.panels
      .flatMap((p) => p.series)
      .some((s) => s.key === "candle_volume"),
  ).toBe(false);
});

it("centraliza uma única barra sem transformar zero em ausência", () => {
  const doc = new jsPDF();
  const line = vi.spyOn(doc, "line");
  const series = plots.samplePdfSeries(
    [{ open_time_ms: 0, values: { value: "0" } }],
    "value",
    histogram,
  );
  plots.drawPdfSeries(
    doc,
    [series],
    () => 140,
    (v) => 80 - v,
    240,
  );
  expect(line).toHaveBeenCalledWith(138.5, 80, 141.5, 80);
});
