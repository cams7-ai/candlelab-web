import { afterEach, expect, it, vi } from "vitest";
import * as plots from "../analysisPdf";
import { buildRunPdf, type RunReport } from "../runPdf";
import { candles, dataset, runs, session } from "../mocks/fixtures";
import { tradeColors } from "../tradeOutcomes";

function report(analysis: boolean): RunReport {
  return {
    session: { ...session, fee_rate: "0" },
    dataset,
    run: {
      ...runs[0],
      ...(analysis
        ? {
            kind: "analysis",
            strategy_id: "INDICATOR_ANALYSIS@1",
            summary: null,
            parameters: { indicators_json: '{"indicators":[]}' },
          }
        : {}),
      dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
      series_metadata: {
        average: {
          label: "Média",
          unit: "price",
          pane: "price",
          style: "line",
        },
        oscillator: {
          label: "Oscilador",
          unit: "ratio",
          pane: "oscillator",
          style: "line",
        },
      },
    },
    strategyName: analysis ? "Análise de indicadores" : "Backtest",
    candles,
    indicators: candles.map((c, i) => ({
      open_time_ms: c.open_time_ms,
      values: { average: String(i), oscillator: String(i * 2) },
    })),
    events: analysis
      ? []
      : [
          {
            id: "before",
            seq: 1,
            kind: "fill",
            side: "BUY",
            open_time_ms: candles[5].open_time_ms,
            occurred_at_ms: candles[5].open_time_ms,
            price: "100",
            quantity: "1",
          },
          {
            id: "inside",
            seq: 2,
            kind: "fill",
            side: "SELL",
            open_time_ms: candles[40].open_time_ms,
            occurred_at_ms: candles[40].open_time_ms,
            price: "110",
            quantity: "1",
          },
        ],
    equity: analysis
      ? []
      : candles.map((c, i) => ({
          open_time_ms: c.open_time_ms,
          equity: String(1000 + i),
        })),
    selectedTimeWindow: {
      start_time_ms: candles[30].open_time_ms,
      end_time_ms: candles[70].open_time_ms,
    },
  };
}

afterEach(() => vi.restoreAllMocks());

it.each([true, false])(
  "recorta os gráficos após validar o histórico completo e mantém valores originais (análise=%s)",
  (analysis) => {
    const input = report(analysis);
    const original = structuredClone(input);
    const draw = vi.spyOn(plots, "drawAnalysisPdf");
    const doc = buildRunPdf(input);
    const model = draw.mock.calls[0][1];
    expect(model.points).toBe(41);
    expect(model.first).toBe(candles[30].open_time_ms);
    expect(model.last).toBe(candles[70].open_time_ms);
    const series = model.panels
      .flatMap((p) => p.series)
      .find((s) => s.key === "average")!;
    expect([series.min, series.max, series.last]).toEqual(["30", "70", "70"]);
    expect(series.samples.every((p) => p.index >= 0 && p.index < 41)).toBe(
      true,
    );
    expect(draw.mock.calls[0][4]).toMatchObject({ timeWindowClipped: true });
    const text = doc.internal.pages.flat().join("\n");
    expect(text).toContain("41 de 180 candles");
    expect(text).toContain("Visão da janela selecionada: 41 candles");
    expect(text).not.toContain("Janela selecionada fora deste período");
    if (!analysis) {
      expect(draw.mock.calls[0][3]).toEqual([
        { index: 10, side: "SELL", color: tradeColors.profit },
      ]);
      const pages = (doc.internal.pages as unknown as string[][])
        .slice(1)
        .map((p) => p.join("\n"));
      const equity = pages.find((p) => p.includes("Evolução do patrimônio"))!;
      expect(equity).toContain("Mínimo: 1030 USDT | Máximo: 1070 USDT");
      expect(equity).not.toContain("1179 USDT");
      expect(text).toContain("Resumo financeiro");
      expect(text).toContain("Histórico de sinais e execuções");
    }
    expect(input).toEqual(original);
  },
);

it.each([true, false])(
  "mantém todos os pontos quando não há janela selecionada (análise=%s)",
  (analysis) => {
    const input = report(analysis);
    input.selectedTimeWindow = undefined;
    const draw = vi.spyOn(plots, "drawAnalysisPdf");
    const doc = buildRunPdf(input);
    expect(draw.mock.calls[0][1].points).toBe(candles.length);
    expect(doc.internal.pages.flat().join("\n")).toContain(
      "Visão do período completo: 180 candles",
    );
  },
);

it("aceita uma janela com somente um candle, incluindo os dois limites", () => {
  const input = report(true);
  input.selectedTimeWindow = {
    start_time_ms: candles[50].open_time_ms,
    end_time_ms: candles[50].open_time_ms,
  };
  const draw = vi.spyOn(plots, "drawAnalysisPdf");
  expect(buildRunPdf(input).output()).toMatch(/^%PDF/);
  expect(draw.mock.calls[0][1].points).toBe(1);
});

it("informa quando a janela não contém candles em vez de exportar o período completo", () => {
  const input = report(true);
  input.selectedTimeWindow = { start_time_ms: 0, end_time_ms: 1000 };
  expect(() => buildRunPdf(input)).toThrow(
    "A janela selecionada não contém candles deste processamento.",
  );
});

it.each([true, false])(
  "rejeita séries incompletas mesmo quando a parte ausente está fora da janela (análise=%s)",
  (analysis) => {
    const input = report(analysis);
    input.indicators = input.indicators!.slice(1);
    expect(() => buildRunPdf(input)).toThrow(/incomplet/);
  },
);

it("intersecta a janela visual com o snapshot de uma análise salva", () => {
  const input = report(true);
  input.candles = candles.slice(20, 130);
  input.indicators = input.indicators!.slice(20, 130);
  input.run.policy = {
    analysis_time_window: JSON.stringify({
      id: "saved",
      name: "Janela salva",
      start_time_ms: candles[20].open_time_ms,
      end_time_ms: candles[129].open_time_ms,
      first_open_time_ms: candles[20].open_time_ms,
      last_open_time_ms: candles[129].open_time_ms,
      candle_count: 110,
    }),
  };
  input.selectedTimeWindow = {
    start_time_ms: candles[10].open_time_ms,
    end_time_ms: candles[30].open_time_ms,
  };
  const draw = vi.spyOn(plots, "drawAnalysisPdf");
  buildRunPdf(input);
  expect(draw.mock.calls[0][1].points).toBe(11);
  expect(draw.mock.calls[0][1].first).toBe(candles[20].open_time_ms);
});
