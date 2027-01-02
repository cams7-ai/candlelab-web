import { expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import {
  prepareAnalysisPdf,
  samplePdfSeries,
  PDF_TIME_BUCKETS,
  prepareReportPanels,
  drawPdfSeries,
  drawAnalysisPdf,
  PDF_HISTOGRAM_COLORS,
  PDF_SERIES_COLORS,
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
it("histogramas preservam cada candle, seu sinal e suas ausências", () => {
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
  expect(result.buckets).toHaveLength(1000);
  expect(result.buckets[10]).toEqual({ from: 10, to: 10, min: 23, max: 23 });
  expect(result.buckets[11]).toEqual({ from: 11, to: 11, min: -11, max: -11 });
  expect(result.buckets[15]).toMatchObject({ min: null, max: null });
});
it.each(["oscillator", "shared-volume", "candle-volume"])(
  "colore cada barra conforme seu sinal e preserva cores próprias de volume (%s)",
  (mode) => {
    const customColors = mode === "candle-volume";
    const { points } = fixture(1000);
    points[0].values.alpha = "8";
    points[1].values.alpha = "-4";
    for (let i = 5; i < 10; i++) points[i].values.alpha = null;
    const original = JSON.stringify(points);
    const series = samplePdfSeries(points, "alpha", {
      ...line,
      pane: mode === "shared-volume" ? "volume_bars" : line.pane,
      style: "histogram",
    });
    if (customColors) series.barColors = series.buckets.map(() => "#123456");
    const doc = new jsPDF();
    const fills: string[] = [];
    let currentFill = "";
    const setFill = doc.setFillColor.bind(doc);
    vi.spyOn(doc, "setFillColor").mockImplementation((...args) => {
      currentFill = String(args[0]);
      return setFill(...args);
    });
    const rect = doc.rect.bind(doc);
    vi.spyOn(doc, "rect").mockImplementation((...args) => {
      fills.push(currentFill);
      return rect(...args);
    });
    drawPdfSeries(
      doc,
      [series],
      (index) => index,
      (value) => 100 - value,
      200,
    );
    expect(fills).toEqual(
      customColors
        ? ["#123456", "#123456"]
        : [
            mode === "shared-volume"
              ? PDF_SERIES_COLORS[0]
              : PDF_HISTOGRAM_COLORS.positive,
            PDF_HISTOGRAM_COLORS.negative,
          ],
    );
    expect(JSON.stringify(points)).toBe(original);
  },
);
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
    true,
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
    volumeEnabled: true,
  });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("Volume por candle");
  expect(text).toContain("Eixo esquerdo: Volume financeiro");
  expect(text).toContain("Eixo direito: Volume");
  expect(JSON.stringify(f)).toBe(before);
});
it.each(["analysis", "backtest"] as const)(
  "mantém volume abaixo dos candles com stops sobrepostos no PDF de %s",
  (kind) => {
    const f = fixture(20);
    f.run = {
      ...f.run,
      kind,
      strategy_id:
        kind === "backtest" ? "TV_TECHNICAL_RATINGS@2" : f.run.strategy_id,
      summary: kind === "backtest" ? runs[0].summary : null,
      series_metadata: {
        protective_stop: { ...line, label: "Stop de proteção" },
        trailing_stop: { ...line, label: "Stop móvel" },
      },
    };
    f.source.forEach((c, i) => (c.base_volume = String(i * 10)));
    f.points.forEach(
      (p) => (p.values = { protective_stop: "100", trailing_stop: "110" }),
    );
    const pdf = buildRunPdf({
      session,
      dataset: f.data,
      run: f.run,
      candles: f.source,
      indicators: f.points,
      events: [],
      equity: [],
      strategyName: "Stops e volume",
      volumeEnabled: true,
    });
    const pages = (pdf.internal.pages as unknown as string[][])
      .slice(1)
      .map((page) => page.join("\n"));
    const chartIndex = pages.findIndex((page) =>
      page.includes(
        kind === "backtest"
          ? "Candles e operações executadas"
          : "Candles da análise",
      ),
    );
    expect(chartIndex).toBeGreaterThanOrEqual(0);
    expect(pages[chartIndex]).toContain("Indicadores técnicos sobrepostos");
    expect(pages[chartIndex]).toContain("Volume por candle e indicadores");
    expect(pages[chartIndex]).toContain("Indicadores técnicos - 1/2");
    const statisticsIndex = pages.findIndex((page) =>
      page.includes("Estatísticas dos indicadores - 2/2"),
    );
    expect(statisticsIndex).toBeGreaterThan(chartIndex);
    expect(pages[statisticsIndex]).toContain("protective_stop");
    expect(pages[statisticsIndex]).toContain("trailing_stop");
  },
);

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
    true,
  );
  expect(model.panels).toHaveLength(2);
  expect(model.panels[1].series.map((s) => s.key)).toEqual(["adl__value"]);
  expect(model.panels[0].series.map((s) => s.key)).toEqual([
    "candle_volume",
    "vol__mean",
  ]);
  // Reordering panels must not change the color assigned to a source series.
  expect(model.panels[1].series[0].color).toBe(PDF_SERIES_COLORS[0]);
  expect(model.panels[0].series[1].color).toBe(PDF_SERIES_COLORS[2]);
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

it("PDF inclui janela preservada, fonte 1m, rótulos, enums e séries dos metadados", () => {
  const f = fixture(5);
  const selected = f.source.slice(1, 4);
  const points = f.points
    .slice(1, 4)
    .map((p) => ({ ...p, values: { perfil__poc: "123" } }));
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "perfil",
        indicator_id: "PRIOR_DAY_VOLUME_PROFILE@1",
        parameters: { bins: 24, mode: "daily" },
      },
    ],
  });
  f.run.series_metadata = { perfil__poc: line };
  f.run.policy = {
    analysis_time_window: JSON.stringify({
      id: "removed-window",
      name: "Janela preservada",
      start_time_ms: 60000,
      end_time_ms: 240000,
      first_open_time_ms: 60000,
      last_open_time_ms: 180000,
      candle_count: 3,
    }),
    analysis_sources: JSON.stringify({
      perfil: {
        BTCUSDT: {
          id: "source-snapshot",
          symbol: "BTCUSDT",
          interval: "1m",
          content_hash: "source-hash",
        },
      },
    }),
  };
  const original = structuredClone(f.run);
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    candles: selected,
    analysisSources: [
      {
        dataset: {
          ...f.data,
          id: "source-snapshot",
          content_hash: "source-hash",
        },
        candles: selected,
      },
    ],
    indicators: points,
    events: [],
    equity: [],
    strategyName: "Análise de indicadores",
    indicatorCatalog: [
      {
        id: "PRIOR_DAY_VOLUME_PROFILE@1",
        name: "Perfil diário",
        defaults: {},
        outputs: ["poc", "unrecorded"],
        parameters_schema: {
          properties: {
            bins: { type: "integer", title: "Faixas de preço" },
            mode: {
              type: "string",
              title: "Modo",
              "x-enum-labels": { daily: "Diário" },
            },
          },
        },
      },
    ],
  });
  const text = pdf.internal.pages.flat().join("\n");
  for (const expected of [
    "Janela preservada",
    "Candles processados",
    "Perfil diário",
    "PRIOR_DAY_VOLUME_PROFILE@1",
    "Fonte de cálculo",
    "BTCUSDT",
    "1m",
    "source-snapshot",
    "Faixas de preço",
    "Diário",
    "Séries exibidas",
    "(poc) Tj",
  ])
    expect(text).toContain(expected);
  expect(text).not.toContain("unrecorded");
  expect(text).not.toContain("Resumo financeiro");
  expect(f.run).toEqual(original);
});

it("PDF resume observações auxiliares e apresenta universo e saídas explícitas", () => {
  const f = fixture(3);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "alpha",
        indicator_id: "BREADTH_LINE@1",
        outputs: ["value"],
        parameters: {
          source: "fonte.json",
          universe_json: '["BTCUSDT","ETHUSDT"]',
          snapshot_json: '[{"secret":"do-not-print"},{}]',
        },
      },
    ],
  });
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    candles: f.source,
    indicators: f.points,
    events: [],
    equity: [],
    strategyName: "Análise",
  });
  const text = pdf.internal.pages.flat().join("\n");
  for (const expected of [
    "BREADTH_LINE@1",
    "Origem declarada",
    "fonte.json",
    "Universo de ativos",
    "BTCUSDT, ETHUSDT",
    "Fonte externa",
    "2 observações importadas",
    "Séries exibidas",
    "(value) Tj",
  ])
    expect(text).toContain(expected);
  expect(text).not.toContain("do-not-print");
});

it("reúne a abertura, preserva tabelas curtas e compartilha a página das origens temporais", () => {
  const f = fixture(240);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "perfil",
        indicator_id: "PRIOR_DAY_VOLUME_PROFILE@1",
        parameters: { bins: 24, value_area_fraction: "0.7" },
      },
    ],
  });
  f.run.policy = {
    analysis_time_window: JSON.stringify({
      id: "saved",
      name: "Janela processada",
      start_time_ms: 0,
      end_time_ms: 240 * 60000,
      first_open_time_ms: 0,
      last_open_time_ms: 239 * 60000,
      candle_count: 240,
    }),
  };
  f.run.series_metadata = Object.fromEntries(
    ["poc", "val", "vah", "previous_high", "previous_low"].map((key) => [
      `perfil__${key}`,
      { ...line, label: key },
    ]),
  );
  f.run.series_metadata.perfil__origin = {
    ...line,
    label: "Origem do perfil",
    unit: "timestamp_ms",
    pane: "origin",
  };
  f.points.forEach((p) => {
    p.values = Object.fromEntries(
      Object.keys(f.run.series_metadata!).map((key) => [
        key,
        key.endsWith("origin")
          ? String(p.open_time_ms)
          : "12345.12345678901234567890123456789012345678901234567890",
      ]),
    );
  });
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    candles: f.source,
    indicators: f.points,
    events: [],
    equity: [],
    strategyName: "Análise de indicadores",
    generatedAt: new Date("2026-12-06T17:00:00Z"),
  });
  const pages = (pdf.internal.pages as unknown as string[][])
    .slice(1)
    .map((p) => p.join("\n"));
  expect(pages).toHaveLength(3);
  expect(pages[0]).toContain("Contexto do processamento");
  expect(pages[0]).toContain("Janela processada");
  expect(pages[0]).toContain("Parâmetros efetivos");
  expect(pages[1]).toContain("Candles da análise");
  const statistics = pages.filter((p) =>
    p.includes("Estatísticas dos indicadores"),
  );
  expect(statistics).toHaveLength(1);
  expect(statistics[0]).toContain("Origens temporais");
  for (const page of pages) {
    expect(page).toContain("CandleLab v");
    expect(page).toContain("Emissão: 2026-12-06 17:00:00 UTC");
    expect(page).toContain(`Processamento: ${f.run.id}`);
  }
});

it("PDF aplica o modo de último garfo às linhas e estatísticas sem alterar as séries originais", () => {
  const f = fixture(6);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      {
        key: "fork",
        indicator_id: "PIVOT_PITCHFORK@1",
        parameters: { left: 3, right: 3 },
      },
    ],
  });
  f.run.series_metadata = Object.fromEntries(
    [
      "median",
      "parallel_b",
      "parallel_c",
      "a_time_ms",
      "b_time_ms",
      "c_time_ms",
    ].map((key) => [
      `fork__${key}`,
      {
        ...line,
        label: key,
        unit: key.endsWith("time_ms") ? "timestamp_ms" : "price",
      },
    ]),
  );
  f.points.forEach((p, i) => {
    p.values = {
      fork__median: String(10 + i),
      fork__parallel_b: String(20 + i),
      fork__parallel_c: String(30 + i),
      fork__a_time_ms: "0",
      fork__b_time_ms: "60000",
      fork__c_time_ms: i < 3 ? "120000" : "180000",
    };
  });
  const original = structuredClone(f.points);
  const pdf = buildRunPdf({
    session,
    dataset: f.data,
    run: f.run,
    candles: f.source,
    indicators: f.points,
    events: [],
    equity: [],
    strategyName: "Pitchfork",
    latestPitchforkOnly: true,
  });
  const text = pdf.internal.pages.flat().join("\n");
  expect(text).toContain("somente o último garfo confirmado");
  expect(text.match(/3 \/ 6/g)).toHaveLength(6);
  expect(f.points).toEqual(original);
});

it.each([
  "CMF@1",
  "BALANCE_OF_POWER@1",
  "TREND_STRENGTH@1",
  "RELATIVE_VIGOR@1",
  "SMI_ERGODIC@1",
  "TRUE_STRENGTH@1",
  "PPO@1",
  "PVO@1",
  "TRIX@1",
  "DPO@1",
  "MFI@1",
])(
  "renders the report zero reference and automatic scale for %s when applicable",
  (id) => {
    const f = fixture(3);
    f.run.parameters.indicators_json = JSON.stringify({
      indicators: [{ key: "alpha", indicator_id: id, parameters: {} }],
    });
    const outputs =
      id === "SMI_ERGODIC@1"
        ? ["value", "signal", "histogram"]
        : ["value", "signal"];
    f.run.series_metadata = Object.fromEntries(
      outputs.map((output) => [
        `alpha__${output}`,
        {
          label: `${id} ${output}`,
          unit: "ratio",
          pane: output === "histogram" ? "alpha_histogram" : "alpha",
          style: output === "histogram" ? "histogram" : "line",
          bounds: [-1, 1],
        },
      ]),
    );
    f.points.forEach(
      (point, i) =>
        (point.values = Object.fromEntries(
          outputs.map((output) => [`alpha__${output}`, String((i - 1) * 0.1)]),
        )),
    );
    const before = JSON.stringify(f);
    const model = prepareReportPanels(
      f.run,
      f.data,
      f.points,
      f.source,
      prepareAnalysisPdf(f.run, f.data, f.points, f.source),
    );
    const automatic = id !== "MFI@1";
    expect(model.panels).toHaveLength(id === "SMI_ERGODIC@1" ? 2 : 1);
    for (const panel of model.panels) {
      expect(panel.range).toEqual(automatic ? [-0.1, 0.1] : [-1, 1]);
      for (const series of panel.series)
        expect(series.referenceLevel).toBe(automatic ? 0 : undefined);
    }
    const doc = new jsPDF({ orientation: "landscape" });
    const dash = vi.spyOn(doc, "setLineDashPattern");
    drawAnalysisPdf(doc, model, () => {
      doc.addPage();
    });
    const references = dash.mock.calls.filter(
      ([pattern]) => JSON.stringify(pattern) === "[1,1]",
    );
    expect(references).toHaveLength(automatic ? model.panels.length : 0);
    expect(doc.internal.pages.flat().join("\n").includes("(Zero)")).toBe(
      automatic,
    );
    expect(JSON.stringify(f)).toBe(before);
  },
);

it("keeps the automatic range when zero is outside the report panel", () => {
  const f = fixture(3);
  f.run.parameters.indicators_json = JSON.stringify({
    indicators: [
      { key: "alpha", indicator_id: "CMF@1", parameters: { period: 20 } },
    ],
  });
  f.run.series_metadata = {
    alpha__value: { ...line, unit: "ratio", pane: "alpha", bounds: [-1, 1] },
  };
  f.points.forEach(
    (point, i) => (point.values = { alpha__value: String(0.1 + i * 0.1) }),
  );
  const model = prepareReportPanels(
    f.run,
    f.data,
    f.points,
    f.source,
    prepareAnalysisPdf(f.run, f.data, f.points, f.source),
  );
  expect(model.panels[0].range).toEqual([0.1, 0.30000000000000004]);
  const doc = new jsPDF({ orientation: "landscape" });
  const dash = vi.spyOn(doc, "setLineDashPattern");
  drawAnalysisPdf(doc, model, () => {
    doc.addPage();
  });
  expect(
    dash.mock.calls.some(([pattern]) => JSON.stringify(pattern) === "[1,1]"),
  ).toBe(false);
});

it("desenha CVD OHLC como candles individuais, preservando lacunas e estatísticas", () => {
  const { source, data, points, run } = fixture(500);
  const keys = ["open", "high", "low", "close"].map((k) => `indicador_1__${k}`);
  run.parameters = {
    indicators_json: JSON.stringify({
      indicators: [
        {
          key: "indicador_1",
          indicator_id: "CVD_INTRABAR@1",
          parameters: { aggregate_minutes: 60 },
        },
      ],
    }),
  };
  // Interleave another output and shuffle OHLC metadata to exercise atomic grouping.
  run.series_metadata = Object.fromEntries(
    ["other", keys[2], keys[0], keys[3], keys[1]].map((key) => [
      key,
      { ...line, label: key, pane: "indicador_1", unit: "volume" },
    ]),
  );
  points.forEach((p, i) => {
    p.values = {
      other: "1",
      [keys[0]]: "2",
      [keys[1]]: "5",
      [keys[2]]: "-3",
      [keys[3]]: i % 2 ? "-1" : "4",
    };
  });
  keys.forEach((key) => (points[7].values[key] = null));
  points[8].values[keys[1]] = "0"; // Invalid OHLC is whitespace on screen too.
  const before = JSON.stringify(points);
  const original = prepareAnalysisPdf(run, data, points, source);
  const model = prepareReportPanels(run, data, points, source, original);
  const panel = model.panels.find((p) => p.series.some((s) => s.candleGroup))!;
  expect(panel.series.map((s) => s.key)).toEqual(keys);
  expect(panel.series[0].candleGroup!.candles).toHaveLength(500);
  expect(panel.series[0].count).toBe(499);
  const doc = new jsPDF();
  const lines = vi.spyOn(doc, "line");
  const rects = vi.spyOn(doc, "rect");
  const fills = vi.spyOn(doc, "setFillColor");
  drawPdfSeries(
    doc,
    panel.series,
    (i) => 20 + i,
    (v) => 100 - v,
    500,
  );
  expect(lines).toHaveBeenCalledTimes(498); // One wick per valid candle, no connecting lines.
  expect(rects).toHaveBeenCalledTimes(498);
  expect(fills).toHaveBeenCalledWith("#13dfbe");
  expect(fills).toHaveBeenCalledWith("#ff626e");
  expect(JSON.stringify(points)).toBe(before);
});
