import { afterEach, expect, it, vi } from "vitest";
import {
  CandlestickSeries,
  createChart,
  LineSeries,
  type UTCTimestamp,
} from "lightweight-charts";
import { ChartNavigation, connectTimeNavigation } from "../chartNavigation";
import type { Candle } from "../types";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("aguarda a criação do eixo esquerdo ao trocar para volume financeiro", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
  // Keep the real chart lifecycle; only the unavailable canvas drawing is stubbed.
  const context = new Proxy<Record<PropertyKey, unknown>>(
    { measureText: () => ({ width: 20 }) },
    {
      get: (target, key) => target[key] ?? (() => {}),
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
  const host = document.createElement("div");
  document.body.append(host);
  const chart = createChart(host, {
    width: 640,
    height: 480,
    leftPriceScale: { visible: false, minimumWidth: 72 },
  });
  const candles: Candle[] = [0, 60_000].map((open_time_ms) => ({
    open_time_ms,
    close_time_ms: open_time_ms + 59_999,
    open: "10",
    high: "12",
    low: "9",
    close: "11",
    base_volume: "100",
  }));
  const navigation = new ChartNavigation();
  let disconnect = () => {};
  const nextFrame = () =>
    new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  try {
    const time = 0 as UTCTimestamp;
    const price = chart.addSeries(CandlestickSeries);
    price.setData([{ time, open: 10, high: 12, low: 9, close: 11 }]);
    const previous = chart.addSeries(LineSeries, {}, 1);
    previous.setData([{ time, value: 50 }]);
    disconnect = connectTimeNavigation(chart, candles, navigation, true);
    await nextFrame();
    disconnect();
    chart.removeSeries(previous);

    chart.applyOptions({
      leftPriceScale: { visible: true, minimumWidth: 72 },
    });
    const volume = chart.addSeries(
      LineSeries,
      { priceScaleId: "left", priceFormat: { type: "volume" } },
      1,
    );
    volume.setData([{ time, value: 1_000_000 }]);
    // Before the fix this connection reads the absent axis widget and throws
    // "Value is null", causing React to unmount the entire application.
    disconnect = connectTimeNavigation(chart, candles, navigation, true);
    await nextFrame();
    expect(chart.options().leftPriceScale.visible).toBe(true);
    expect(chart.priceScale("left").width()).toBeGreaterThanOrEqual(72);
    expect(navigation.range).toBeDefined();

    disconnect();
    chart.removeSeries(volume);
    chart.applyOptions({ leftPriceScale: { visible: false } });
    disconnect = connectTimeNavigation(chart, candles, navigation, true);
    await nextFrame();
    expect(chart.options().leftPriceScale.visible).toBe(false);
  } finally {
    disconnect();
    chart.remove();
    host.remove();
  }
});
