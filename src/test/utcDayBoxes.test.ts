import { expect, it, vi } from "vitest";
import type { SeriesAttachedParameter } from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { candles } from "../mocks/fixtures";
import { utcDayBoxes, visibleDayBoxes, UTC_DAY_MS } from "../utcDayBoxes";
import { UTCDayBoxesPrimitive } from "../utcDayBoxesPrimitive";
import reference from "./fixtures/daily_boxes_reference.json";
import source from "./fixtures/visible_average_reference.json";
const rows = source.candles.map((r) => ({
  ...candles[0],
  open_time_ms: Number(r[0]),
  close_time_ms: Number(r[6]),
  open: String(r[1]),
  high: String(r[2]),
  low: String(r[3]),
  close: String(r[4]),
}));
it("confere todos os dias UTC com a referência Decimal e o anexo 066", () => {
  expect(utcDayBoxes(rows)).toEqual(reference.boxes);
  expect(reference.matched_annex_days).toBe(reference.boxes.length - 1);
  const before = JSON.stringify(rows);
  utcDayBoxes(rows);
  expect(JSON.stringify(rows)).toBe(before);
});
it.each([60000, 300000, 3600000])(
  "reconhece um dia completo na resolução %s",
  (step) => {
    const data = Array.from({ length: UTC_DAY_MS / step }, (_, i) => ({
      ...candles[0],
      open: "2",
      high: "3",
      low: "1",
      close: "2.5",
      open_time_ms: i * step,
      close_time_ms: (i + 1) * step - 1,
    }));
    expect(utcDayBoxes(data)[0]).toMatchObject({
      complete: true,
      open: "2",
      close: "2.5",
      count: data.length,
    });
    expect(utcDayBoxes(data.slice(1))[0].complete).toBe(false);
    expect(utcDayBoxes(data.slice(0, -1))[0].complete).toBe(false);
    expect(utcDayBoxes(data.filter((_, i) => i !== 2))[0].complete).toBe(false);
  },
);
it("reinicia extremos na meia-noite e compara preços sem perder precisão decimal", () => {
  const data = [0, 1].map((i) => ({
    ...candles[0],
    open_time_ms: i * UTC_DAY_MS,
    close_time_ms: (i + 1) * UTC_DAY_MS - 1,
    open: "999999999999.999999999998",
    close: "999999999999.999999999998",
    low: "999999999999.999999999997",
    high: i ? "999999999999.999999999999" : "999999999999.999999999998",
  }));
  expect(utcDayBoxes(data).map((b) => b.high)).toEqual(data.map((c) => c.high));
  const sameDay = data.map((c, i) => ({
    ...c,
    open_time_ms: i * 3600000,
    close_time_ms: (i + 1) * 3600000 - 1,
  }));
  expect(utcDayBoxes(sameDay)[0].high).toBe(data[1].high);
});
it("recusa fontes incoerentes sem desenhar caixas enganosas", () => {
  expect(utcDayBoxes([])).toEqual([]);
  for (const patch of [
    { high: "1" },
    { low: "999999999999" },
    { open: "0" },
    { close: "NaN" },
    { close_time_ms: rows[0].close_time_ms - 1 },
    { open_time_ms: rows[0].open_time_ms + 1 },
  ])
    expect(utcDayBoxes([{ ...rows[0], ...patch }])).toEqual([]);
  expect(utcDayBoxes([rows[1], rows[0]])).toEqual([]);
  expect(utcDayBoxes([rows[0], rows[0]])).toEqual([]);
  expect(
    utcDayBoxes([
      rows[0],
      { ...rows[1], close_time_ms: rows[1].open_time_ms + 60000 - 1 },
    ]),
  ).toEqual([]);
});
it("seleciona só caixas que intersectam o viewport inclusive nas meias barras", () => {
  const boxes = utcDayBoxes(rows);
  expect(visibleDayBoxes(boxes, 7.5, 7.5)).toEqual(boxes.slice(0, 2));
  expect(visibleDayBoxes(boxes, 8, 30)).toEqual(boxes.slice(1, 2));
  for (const [a, b] of [
    [NaN, 2],
    [3, 2],
    [-4, -1],
    [2000, 3000],
  ])
    expect(visibleDayBoxes(boxes, a, b)).toEqual([]);
});
it.each([1, 2])(
  "desenha contornos retrospectivos com DPR %s e limpa a primitiva",
  (ratio) => {
    const boxes = utcDayBoxes(rows).slice(0, 2),
      primitive = new UTCDayBoxesPrimitive(boxes);
    const context = {
      setLineDash: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      strokeStyle: "",
      fillStyle: "",
      lineWidth: 0,
      font: "",
    };
    const target = {
      useBitmapCoordinateSpace: (draw: (scope: unknown) => void) =>
        draw({
          context,
          horizontalPixelRatio: ratio,
          verticalPixelRatio: ratio,
          bitmapSize: { width: 1200 * ratio, height: 600 * ratio },
        }),
    } as unknown as CanvasRenderingTarget2D;
    let range: { from: number; to: number } | null = { from: 0, to: 31 };
    const coordinates = vi.fn((i: number) =>
        Number.isInteger(i) ? (i + 0.5) * 10 : 0,
      ),
      requestUpdate = vi.fn();
    primitive.attached({
      chart: {
        timeScale: () => ({
          getVisibleLogicalRange: () => range,
          logicalToCoordinate: coordinates,
        }),
      },
      series: { priceToCoordinate: (p: number) => (90000 - p) / 100 },
      requestUpdate,
    } as unknown as SeriesAttachedParameter);
    primitive.draw(target);
    expect(context.strokeRect).not.toHaveBeenCalled();
    primitive.setVisible(true);
    primitive.draw(target);
    expect(requestUpdate).toHaveBeenCalledOnce();
    expect(context.strokeRect).toHaveBeenCalledTimes(2);
    expect(context.setLineDash.mock.calls).toEqual([
      [[4 * ratio, 3 * ratio]],
      [[]],
    ]);
    expect(coordinates).toHaveBeenCalledWith(0);
    expect(coordinates).toHaveBeenCalledWith(7);
    expect(context.strokeRect.mock.calls[0][2]).toBe(80 * ratio);
    expect(context.fillText).toHaveBeenCalledOnce();
    expect(primitive.zOrder()).toBe("bottom");
    expect(primitive.renderer()).toBe(primitive);
    expect(primitive.paneViews()).toBe(primitive.paneViews());
    range = null;
    primitive.draw(target);
    expect(context.strokeRect).toHaveBeenCalledTimes(2);
    range = { from: 0, to: 31 };
    coordinates.mockReturnValue(null as unknown as number);
    primitive.draw(target);
    expect(context.strokeRect).toHaveBeenCalledTimes(2);
    primitive.detached();
    primitive.draw(target);
    expect(context.strokeRect).toHaveBeenCalledTimes(2);
  },
);
