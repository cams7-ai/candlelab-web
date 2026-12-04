import { expect, it } from "vitest";
import {
  BollingerBars,
  BOLLINGER_WICK_COLOR,
  type BollingerBar,
} from "../bollingerBars";
import type {
  PaneRendererCustomData,
  Time,
  PriceToCoordinateConverter,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import reference from "./fixtures/bollinger_bars_reference.json";
function paint(
  rows: BollingerBar[],
  ratio = 1,
  from = 0,
  to = rows.length,
  converter: PriceToCoordinateConverter = (p) =>
    (200 - p) as ReturnType<PriceToCoordinateConverter>,
) {
  const calls: { color: string; rect: number[] }[] = [];
  const context = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ color: this.fillStyle, rect: [x, y, w, h] });
    },
  };
  const target = {
    useBitmapCoordinateSpace(fn: (scope: unknown) => void) {
      fn({ context, horizontalPixelRatio: ratio, verticalPixelRatio: ratio });
    },
  } as unknown as CanvasRenderingTarget2D;
  const view = new BollingerBars();
  const data: PaneRendererCustomData<Time, BollingerBar> = {
    bars: rows.map((originalData, i) => ({
      originalData,
      x: i * 10 + 5,
      time: i,
      barColor: "",
    })),
    barSpacing: 10,
    conflationFactor: 1,
    visibleRange: { from, to },
  };
  view.update(data);
  view.renderer().draw(target, converter, false);
  return { calls, view, target };
}
it.each([1, 2, 1.5])(
  "usa a mesma largura de corpo/pavio no bitmap com DPR %s",
  (ratio) => {
    const rows = [
      { time: 1 as Time, open: 100, high: 110, low: 90, close: 105 },
      { time: 2 as Time, open: 105, high: 110, low: 90, close: 95 },
    ];
    const { calls } = paint(rows, ratio);
    expect(calls).toHaveLength(4);
    for (let i = 0; i < 4; i += 2) {
      expect(calls[i].rect[0]).toBe(calls[i + 1].rect[0]);
      expect(calls[i].rect[2]).toBe(calls[i + 1].rect[2]);
      expect(calls[i].color).toBe(BOLLINGER_WICK_COLOR);
      expect(calls[i].rect[3]).toBeGreaterThan(calls[i + 1].rect[3]);
    }
    expect(calls[1].color).toBe("#13dfbe");
    expect(calls[3].color).toBe("#ff626e");
  },
);
it("mantém doji visível em um pixel e respeita somente as barras do intervalo fornecido", () => {
  const rows = Array.from({ length: 3 }, (_, i) => ({
    time: i as Time,
    open: 100,
    high: 110,
    low: 90,
    close: 100,
  }));
  const { calls } = paint(rows, 1, 1, 2);
  expect(calls).toHaveLength(2);
  expect(calls[1].rect[3]).toBe(1);
  expect(calls[0].rect[0]).toBe(12);
});
it("preserva OHLC do anexo, incluindo fechamento para a escala e crosshair", () => {
  const rows = reference.bars.map((r) => ({
    time: (r.open_time_ms / 1000) as Time,
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
  }));
  const before = JSON.stringify(rows);
  const { view, calls } = paint(rows);
  expect(calls).toHaveLength(120);
  for (const row of rows)
    expect(view.priceValueBuilder(row)).toEqual([row.low, row.high, row.close]);
  expect(JSON.stringify(rows)).toBe(before);
});
it("não desenha coordenadas indisponíveis nem retém dados depois de destruído", () => {
  const rows = [{ time: 1 as Time, open: 100, high: 110, low: 90, close: 105 }];
  expect(paint(rows, 1, 0, 1, () => null).calls).toHaveLength(0);
  const { view, target, calls } = paint(rows);
  const before = calls.length;
  view.destroy();
  view
    .renderer()
    .draw(target, (p) => p as ReturnType<PriceToCoordinateConverter>, false);
  expect(calls).toHaveLength(before);
  expect(view.isWhitespace({ time: 1 as Time })).toBe(true);
  expect(view.isWhitespace(rows[0])).toBe(false);
});
it("agrega OHLC de visualização preservando a abertura mais antiga e fechamento mais recente", () => {
  const view = new BollingerBars();
  const a = {
      index: 0,
      data: { time: 1 as Time, open: 100, high: 110, low: 90, close: 105 },
    },
    b = {
      index: 1,
      data: { time: 2 as Time, open: 105, high: 120, low: 95, close: 115 },
    };
  type Context = Parameters<typeof view.conflationReducer>[0];
  expect(view.conflationReducer(b as Context, a as Context)).toEqual({
    time: 1,
    open: 100,
    high: 120,
    low: 90,
    close: 115,
  });
});
