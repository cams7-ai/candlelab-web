import { expect, it, vi } from "vitest";
import type { Candle, TradeEvent } from "../types";
import { aggregateVisualCandles, visualSignalCandles } from "../visualCandles";
import { ChartNavigation, connectTimeNavigation } from "../chartNavigation";
import type { IChartApi } from "lightweight-charts";
const rows = (count = 15): Candle[] =>
  Array.from({ length: count }, (_, i) => ({
    open_time_ms: i * 60000,
    close_time_ms: (i + 1) * 60000 - 1,
    open: "1.000000000000000001",
    high: "2.000000000000000001",
    low: "1",
    close: "2",
    base_volume: "0.000000000000000001",
  }));
it("aggregates only complete UTC groups and preserves decimal precision", () => {
  const result = aggregateVisualCandles(rows(), 60000, 300000);
  expect(result).toHaveLength(3);
  expect(result[0]).toMatchObject({
    open: "1.000000000000000001",
    high: "2.000000000000000001",
    low: "1",
    close: "2",
    base_volume: "0.000000000000000005",
    close_time_ms: 299999,
  });
  expect(aggregateVisualCandles(rows(14), 60000, 900000)).toEqual([]);
  expect(aggregateVisualCandles(rows().slice(1), 60000, 300000)).toEqual([]);
  const gap = rows();
  gap.splice(2, 1);
  expect(aggregateVisualCandles(gap, 60000, 60000)).toEqual([]);
  expect(aggregateVisualCandles(rows(), 300000, 60000)).toEqual([]);
});
it("places signals by occurrence without changing their original timestamp or anchor", () => {
  const event = {
    id: "event",
    kind: "signal",
    occurred_at_ms: 123456,
    open_time_ms: 0,
    seq: 1,
  } as TradeEvent;
  const original = { ...event };
  expect(visualSignalCandles([event], rows(), 60000)).toEqual([
    { event, candleTime: 120000 },
  ]);
  expect(event).toEqual(original);
  expect(
    visualSignalCandles([{ ...event, occurred_at_ms: 900000 }], rows(), 60000),
  ).toEqual([]);
});
it("synchronizes UTC bounds across different resolutions without feedback loops", async () => {
  function fake(step: number) {
    let range = { from: 0, to: 2 };
    const listeners = new Set<() => void>();
    const scale = {
      getVisibleLogicalRange: () => range,
      setVisibleLogicalRange: vi.fn((next: typeof range) => {
        range = next;
        listeners.forEach((fn) => fn());
      }),
      subscribeVisibleLogicalRangeChange: (fn: () => void) => listeners.add(fn),
      unsubscribeVisibleLogicalRangeChange: (fn: () => void) =>
        listeners.delete(fn),
    };
    return {
      chart: { timeScale: () => scale } as unknown as IChartApi,
      scale,
      change: (next: typeof range) => scale.setVisibleLogicalRange(next),
      candles: [{ ...rows()[0], close_time_ms: step - 1 }],
    };
  }
  const bus = new ChartNavigation();
  const primary = fake(300000),
    auxiliary = fake(60000);
  const stopPrimary = connectTimeNavigation(
    primary.chart,
    primary.candles,
    bus,
    true,
  );
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const stopAux = connectTimeNavigation(
    auxiliary.chart,
    auxiliary.candles,
    bus,
  );
  expect(auxiliary.scale.getVisibleLogicalRange()).toEqual({
    from: -2,
    to: 12,
  });
  auxiliary.change({ from: 2.5, to: 7.5 });
  expect(primary.scale.getVisibleLogicalRange()).toEqual({
    from: 0.9,
    to: 1.1,
  });
  expect(primary.scale.setVisibleLogicalRange.mock.calls.length).toBeLessThan(
    5,
  );
  primary.change({ from: 1, to: 2 });
  expect(auxiliary.scale.getVisibleLogicalRange()).toEqual({ from: 3, to: 12 });
  primary.change({ from: 1.25, to: 1.75 });
  expect(auxiliary.scale.getVisibleLogicalRange()).toEqual({
    from: 4.25,
    to: 10.75,
  });
  stopPrimary();
  stopAux();
  const previous = primary.scale.getVisibleLogicalRange();
  auxiliary.change({ from: 0, to: 10 });
  expect(primary.scale.getVisibleLogicalRange()).toEqual(previous);
});

it("alinha a largura dos eixos para manter as guias no mesmo x e remove inscrições", async () => {
  const navigation = new ChartNavigation();
  let widths = { left: 72, right: 84 };
  let resized: (() => void) | undefined;
  const scale = {
    getVisibleLogicalRange: () => ({ from: 0, to: 1 }),
    setVisibleLogicalRange: vi.fn(),
    subscribeVisibleLogicalRangeChange: vi.fn(),
    unsubscribeVisibleLogicalRangeChange: vi.fn(),
    subscribeSizeChange: vi.fn((fn: () => void) => {
      resized = fn;
    }),
    unsubscribeSizeChange: vi.fn(),
  };
  const primary = {
    timeScale: () => scale,
    applyOptions: vi.fn(),
    priceScale: (side: "left" | "right") => ({ width: () => widths[side] }),
  } as unknown as IChartApi;
  const secondaryScale = {
    ...scale,
    subscribeSizeChange: vi.fn(),
    unsubscribeSizeChange: vi.fn(),
  };
  const secondary = { timeScale: () => secondaryScale, applyOptions: vi.fn() };
  const stopMain = connectTimeNavigation(primary, rows(), navigation, true);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const stopSecondary = connectTimeNavigation(
    secondary as unknown as IChartApi,
    rows(),
    navigation,
  );
  expect(secondary.applyOptions).toHaveBeenLastCalledWith({
    leftPriceScale: { visible: true, minimumWidth: 72 },
    rightPriceScale: { minimumWidth: 84 },
  });
  widths = { left: 0, right: 96 };
  resized!();
  expect(secondary.applyOptions).toHaveBeenLastCalledWith({
    leftPriceScale: { visible: false, minimumWidth: 0 },
    rightPriceScale: { minimumWidth: 96 },
  });
  stopSecondary();
  const calls = secondary.applyOptions.mock.calls.length;
  widths = { left: 0, right: 100 };
  resized!();
  expect(secondary.applyOptions).toHaveBeenCalledTimes(calls);
  stopMain();
  expect(scale.unsubscribeSizeChange).toHaveBeenCalledWith(resized);
});

it("aguarda o fit assíncrono do principal sem ecoar o intervalo antigo nem cortar os últimos candles secundários", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(++nextFrame, cb);
    return nextFrame;
  });
  const cancel = vi.fn((id: number) => frames.delete(id));
  vi.stubGlobal("cancelAnimationFrame", cancel);
  try {
    let mainRange = { from: -100, to: 44 };
    const mainScale = {
      getVisibleLogicalRange: () => mainRange,
      setVisibleLogicalRange: vi.fn((range: typeof mainRange) => {
        mainRange = range;
      }),
      subscribeVisibleLogicalRangeChange: vi.fn(),
      unsubscribeVisibleLogicalRangeChange: vi.fn(),
    };
    const lowerScale = { ...mainScale, setVisibleLogicalRange: vi.fn() };
    const bus = new ChartNavigation();
    bus.publish({ from: -999999, to: 999999 }); // stale range from the preceding snapshot
    const stopMain = connectTimeNavigation(
      { timeScale: () => mainScale } as unknown as IChartApi,
      [{ ...rows()[0], close_time_ms: 3599999 }],
      bus,
      true,
    );
    expect(mainScale.setVisibleLogicalRange).not.toHaveBeenCalled();
    const stopLower = connectTimeNavigation(
      { timeScale: () => lowerScale } as unknown as IChartApi,
      [{ ...rows()[0], close_time_ms: 299999 }],
      bus,
    );
    lowerScale.setVisibleLogicalRange.mockClear();
    mainRange = { from: 0, to: 44.5 }; // fitContent is applied on the library's next frame
    for (const callback of frames.values()) callback(0);
    expect(mainScale.setVisibleLogicalRange).toHaveBeenLastCalledWith(
      mainRange,
    );
    expect(lowerScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({
      from: -5.5,
      to: 539.5,
    });
    stopLower();
    stopMain();
    expect(cancel).toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("cancela a publicação inicial quando o gráfico é desmontado antes do fit", () => {
  const request = vi.fn(() => 7),
    cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  try {
    const bus = new ChartNavigation();
    const scale = {
      getVisibleLogicalRange: () => ({ from: 0, to: 10 }),
      setVisibleLogicalRange: vi.fn(),
      subscribeVisibleLogicalRangeChange: vi.fn(),
      unsubscribeVisibleLogicalRangeChange: vi.fn(),
    };
    const stop = connectTimeNavigation(
      { timeScale: () => scale } as unknown as IChartApi,
      rows(),
      bus,
      true,
    );
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
    expect(bus.range).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("reserva o maior eixo direito dos dois gráficos sem impedir ocultar o eixo esquerdo do principal", () => {
  const bus = new ChartNavigation();
  const listener = vi.fn();
  const stop = bus.subscribeAxes(listener);
  bus.publishAxes({ left: 72, right: 84 });
  bus.publishAxes({ left: 0, right: 100 }, false);
  expect(listener).toHaveBeenLastCalledWith({ left: 72, right: 100 });
  bus.publishAxes({ left: 0, right: 92 });
  expect(listener).toHaveBeenLastCalledWith({ left: 0, right: 100 });
  stop();
});
