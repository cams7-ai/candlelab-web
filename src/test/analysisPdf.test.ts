import { expect, it } from "vitest";
import {
  prepareAnalysisPdf,
  samplePdfSeries,
  PDF_TIME_BUCKETS,
  prepareReportPanels,
} from "../analysisPdf";
import { analysisParameters } from "../analysis";
import { buildRunPdf } from "../runPdf";
import { dataset, candles, runs, session } from "../mocks/fixtures";
import type { Indicator, SeriesDescriptor, Run } from "../types";
const line: SeriesDescriptor = {
  label: "Série original",
  unit: "price",
  pane: "price",
  style: "line",
};
function fixture(count = 1200) {
  const source = Array.from({ length: count }, (_, i) => ({
    ...candles[0],
    open_time_ms: i * 60000,
    close_time_ms: (i + 1) * 60000 - 1,
  }));
  const data = {
    ...dataset,
    interval: "1m",
    candle_count: count,
    first_open_time_ms: 0,
    last_open_time_ms: (count - 1) * 60000,
  };
  const points: Indicator[] = source.map((c) => ({
    open_time_ms: c.open_time_ms,
    values: { alpha: "0" },
  }));
  const run: Run = {
    ...runs[0],
    kind: "analysis",
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    dataset_snapshot: { id: data.id, content_hash: data.content_hash },
    series_metadata: { alpha: line },
    parameters: { indicators_json: '{"indicators":[]}' },
  };
  return { source, data, points, run };
}
it("reduz por faixas preservando extremos, ordem, strings originais e separação das lacunas", () => {
  const { points } = fixture();
  points[403].values.alpha = "123456.12345678901234567890123456789";
  points[406].values.alpha = "-777";
  for (let i = 500; i < 504; i++) points[i].values.alpha = null;
  const result = samplePdfSeries(points, "alpha", line);
  expect(result.count).toBe(1196);
  expect(result.min).toBe("-777");
  expect(result.max).toBe(points[403].values.alpha);
  expect(result.last).toBe("0");
  expect(result.samples.length).toBeLessThanOrEqual(PDF_TIME_BUCKETS * 4);
  expect(result.buckets.length).toBeLessThanOrEqual(PDF_TIME_BUCKETS);
  expect(result.samples.some((p) => p.index === 403)).toBe(true);
  expect(result.samples.some((p) => p.index === 406)).toBe(true);
  for (let i = 1; i < result.samples.length; i++) {
    const a = result.samples[i - 1],
      b = result.samples[i];
    expect(b.index).toBeGreaterThan(a.index);
    if (a.index < 500 && b.index > 503) expect(a.run).not.toBe(b.run);
  }
});
it("histogramas preservam máximos/mínimos por faixa sem somar volumes ou preencher ausências", () => {
  const { points } = fixture(1000);
  points[10].values.alpha = "23";
  points[11].values.alpha = "-11";
  points[15].values.alpha = null;
  points[16].values.alpha = null;
  points[17].values.alpha = null;
  points[18].values.alpha = null;
  points[19].values.alpha = null;
  const result = samplePdfSeries(points, "alpha", {
    ...line,
    style: "histogram",
  });
  expect(result.buckets[2]).toMatchObject({
    from: 10,
    to: 14,
    min: -11,
    max: 23,
  });
  expect(result.buckets[3]).toMatchObject({ min: null, max: null });
});
it("inclui barras OHLCV e Volume 24h no PDF com escalas independentes", () => {
  const f = fixture(3);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      { key: "alpha", indicator_id: "VOLUME_24H@1", parameters: {} },
    ],
  });
  f.run.series_metadata = {
    alpha__value: {
      ...line,
      label: "Volume 24h",
      unit: "quote_currency",
      pane: "alpha",
    },
  };
  f.points.forEach(
    (p, i) => (p.values = { alpha__value: String((i + 1) * 1_000_000) }),
  );
  f.source.forEach((c, i) => (c.base_volume = String(i * 10)));
  const before = JSON.stringify(f);
  const model = prepareReportPanels(
    f.run,
    f.data,
    f.points,
    f.source,
    prepareAnalysisPdf(f.run, f.data, f.points, f.source),
  );
  expect(model.panels).toHaveLength(1);
  const panel = model.panels[0];
  expect(panel.unit).toBe("volume");
  expect(panel.range).toEqual([0, 20]);
  expect(panel.series[0].descriptor.style).toBe("histogram");
  expect(panel.series[0].samples.map((p) => p.value)).toEqual([0, 10, 20]);
  expect(panel.series[0].barColors).toHaveLength(3);
  expect(panel.secondary?.unit).toBe("quote_currency");
  expect(panel.secondary?.range).toEqual([1_000_000, 3_000_000]);
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    candles: f.source,
    indicators: f.points,
    events: [],
    equity: [],
    strategyName: "Volume 24h",
  });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("Volume por candle");
  expect(text).toContain("Eixo esquerdo: Volume financeiro");
  expect(text).toContain("Eixo direito: Volume");
  expect(JSON.stringify(f)).toBe(before);
});
it("mantém ADL independente e evita duplicar a saída de VOLUME no relatório", () => {
  const f = fixture(3);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      { key: "adl", indicator_id: "ADL@1", parameters: {} },
      { key: "vol", indicator_id: "VOLUME@1", parameters: {} },
    ],
  });
  f.run.series_metadata = {
    adl__value: { ...line, label: "ADL", unit: "volume", pane: "adl" },
    vol__value: {
      ...line,
      label: "Volume",
      unit: "volume",
      pane: "vol",
      style: "histogram",
    },
    vol__mean: { ...line, label: "Média", unit: "volume", pane: "vol" },
  };
  f.points.forEach(
    (p) =>
      (p.values = { adl__value: "-1000", vol__value: "2", vol__mean: "3" }),
  );
  const model = prepareReportPanels(
    f.run,
    f.data,
    f.points,
    f.source,
    prepareAnalysisPdf(f.run, f.data, f.points, f.source),
  );
  expect(model.panels).toHaveLength(2);
  expect(model.panels[0].series.map((s) => s.key)).toEqual(["adl__value"]);
  expect(model.panels[1].series.map((s) => s.key)).toEqual([
    "candle_volume",
    "vol__mean",
  ]);
});
it.each(["ADL@1", "OBV@1", "MFI@1", "SMA@1"])(
  "omite as barras de volume quando %s não compartilha seu painel",
  (id) => {
    const f = fixture(3);
    f.run.parameters.indicators_json = JSON.stringify({
      indicators: [{ key: "alpha", indicator_id: id, parameters: {} }],
    });
    f.run.series_metadata = {
      alpha__value: {
        ...line,
        label: id,
        unit: id === "SMA@1" ? "price" : id === "MFI@1" ? "index" : "volume",
        pane: id === "SMA@1" ? "price" : "alpha",
      },
    };
    f.points.forEach((point) => (point.values = { alpha__value: "10" }));
    const model = prepareReportPanels(
      f.run,
      f.data,
      f.points,
      f.source,
      prepareAnalysisPdf(f.run, f.data, f.points, f.source),
    );
    expect(model.panels).toHaveLength(1);
    expect(model.panels[0].series.map((s) => s.key)).toEqual(["alpha__value"]);
    expect(model.panels.some((p) => p.pane === "volume_bars")).toBe(false);
    const pdf = buildRunPdf({
      session,
      dataset: f.data,
      run: f.run,
      candles: f.source,
      indicators: f.points,
      events: [],
      equity: [],
      strategyName: id,
    });
    expect(pdf.internal.pages.flat().join("\n")).not.toContain(
      "Volume por candle",
    );
  },
);
it("agrupa por painel/unidade e divide muitas séries em páginas legíveis", () => {
  const f = fixture(3);
  f.run.series_metadata = Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => [
      "v" + i,
      { ...line, label: "Linha " + i },
    ]),
  );
  f.run.series_metadata.ratio = { ...line, unit: "ratio" };
  f.points.forEach(
    (p) =>
      (p.values = Object.fromEntries(
        Object.keys(f.run.series_metadata!).map((k) => [k, "1"]),
      )),
  );
  const model = prepareAnalysisPdf(f.run, f.data, f.points, f.source);
  expect(model.panels.map((p) => p.series.length)).toEqual([4, 2, 1]);
  expect(model.panels[2].unit).toBe("ratio");
  expect(model.panels[0].range![0]).toBeLessThan(1);
  expect(model.panels[0].range![1]).toBeGreaterThan(1);
});
it("origens temporais ficam fora das escalas e preservam zero válido", () => {
  const f = fixture(3);
  f.run.series_metadata = { alpha: { ...line, unit: "timestamp_ms" } };
  const model = prepareAnalysisPdf(f.run, f.data, f.points, f.source);
  expect(model.panels).toHaveLength(0);
  expect(model.origins[0].last).toBe("0");
  expect(model.origins[0].count).toBe(3);
});
it("mostra painel ausente e inclui valores fora dos limites declarados sem recortar dados", () => {
  const f = fixture(3);
  f.points.forEach((p) => (p.values.alpha = null));
  expect(
    prepareAnalysisPdf(f.run, f.data, f.points, f.source).panels[0].range,
  ).toBeNull();
  f.run.series_metadata!.alpha = { ...line, bounds: [0, 100] };
  f.points[2].values.alpha = "120";
  expect(
    prepareAnalysisPdf(f.run, f.data, f.points, f.source).panels[0].range,
  ).toEqual([0, 120]);
});
it("rejeita snapshots, candles e séries incompletos ou desalinhados antes de gerar PDF", () => {
  const f = fixture(3);
  expect(() =>
    prepareAnalysisPdf(f.run, f.data, f.points.slice(1), f.source),
  ).toThrow("incompletas");
  expect(() =>
    prepareAnalysisPdf(
      f.run,
      { ...f.data, content_hash: "wrong" },
      f.points,
      f.source,
    ),
  ).toThrow("snapshot");
  expect(() =>
    prepareAnalysisPdf(f.run, f.data, f.points, f.source.slice(1)),
  ).toThrow("desalinhados");
  const source = f.source.map((c) => ({ ...c }));
  source[1].open_time_ms++;
  expect(() => prepareAnalysisPdf(f.run, f.data, f.points, source)).toThrow(
    "desalinhados",
  );
  f.points[1].values.unknown = "1";
  expect(() => prepareAnalysisPdf(f.run, f.data, f.points, f.source)).toThrow(
    "metadados",
  );
});
it("recusa números fora da representação gráfica e timestamps inválidos", () => {
  const f = fixture(3);
  f.points[1].values.alpha = "1" + "0".repeat(309);
  expect(() => prepareAnalysisPdf(f.run, f.data, f.points, f.source)).toThrow(
    "precisão",
  );
  f.points[1].values.alpha = "0." + "0".repeat(330) + "1";
  expect(() => prepareAnalysisPdf(f.run, f.data, f.points, f.source)).toThrow(
    "precisão",
  );
  f.points[1].values.alpha = "99999999999999999";
  f.run.series_metadata!.alpha = { ...line, unit: "timestamp_ms" };
  expect(() => prepareAnalysisPdf(f.run, f.data, f.points, f.source)).toThrow(
    "Timestamp",
  );
});
it("gera páginas vetoriais para todas as saídas, sem resumo financeiro nem legenda de ordens", () => {
  const f = fixture(20);
  f.run.series_metadata = {
    alpha: { ...line, label: "Média" },
    empty: { ...line, pane: "osc", unit: "ratio" },
    origin: { ...line, label: "Origem", unit: "timestamp_ms" },
  };
  f.points.forEach(
    (p, i) =>
      (p.values = {
        alpha: i ? String(i) : null,
        empty: null,
        origin: i ? String(p.open_time_ms) : null,
      }),
  );
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    strategyName: "Análise",
    candles: f.source,
    indicators: f.points,
    events: [],
    equity: [],
  });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("alpha");
  expect(text).toContain("empty");
  expect(text).toContain("origin");
  expect(text).toContain("Sem valores válidos");
  expect(text).toContain("Origens temporais");
  expect(text).not.toContain("Resumo financeiro");
  expect(text).not.toContain("Triângulo verde");
  const pages = (pdf.internal.pages as unknown as string[][])
    .slice(1)
    .map((page) => page.join("\n"));
  const chart = pages.find((page) => page.includes("Candles da análise"))!;
  expect(chart).toContain("Indicadores técnicos sobrepostos");
  expect(chart).toContain("Estatísticas dos indicadores - 1/2");
  expect(text).toContain("Indicadores técnicos - 2/2");
  expect(text).toContain("Estatísticas dos indicadores - 2/2");
  expect(pdf.output()).toMatch(/^%PDF/);
});

it("formata análise sem parâmetros sem separadores duplicados", () => {
  const f = fixture(3);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "gaps",
        indicator_id: "RANGE_GAPS@1",
        parameters: {},
        outputs: ["direction"],
      },
    ],
  });
  expect(analysisParameters(f.run)).toEqual([
    ["gaps", "RANGE_GAPS@1 · Saídas: direction"],
  ]);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [{ key: "gaps", indicator_id: "RANGE_GAPS@1", parameters: {} }],
  });
  expect(analysisParameters(f.run)).toEqual([["gaps", "RANGE_GAPS@1"]]);
});

it("mínimos e máximos da tabela distinguem decimais além da precisão de Number", () => {
  const f = fixture(3);
  f.points[0].values.alpha = "100.000000000000000000000002";
  f.points[1].values.alpha = "100.000000000000000000000001";
  f.points[2].values.alpha = "-100.000000000000000000000002";
  let series = samplePdfSeries(f.points, "alpha", line);
  expect(series.max).toBe(f.points[0].values.alpha);
  expect(series.min).toBe(f.points[2].values.alpha);
  f.points[0].values.alpha = "-1.000000000000000000000001";
  f.points[1].values.alpha = "-1.000000000000000000000002";
  f.points[2].values.alpha = "-1.000000000000000000000001";
  series = samplePdfSeries(f.points, "alpha", line);
  expect(series.min).toBe(f.points[1].values.alpha);
  expect(series.max).toBe(f.points[0].values.alpha);
});
