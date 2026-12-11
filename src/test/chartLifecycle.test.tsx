import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createChart } from "lightweight-charts";
import { Chart } from "../components/Chart";
import { candles, makeSeries, runs } from "../mocks/fixtures";

vi.mock("lightweight-charts", async (original) => {
  const actual = await original<typeof import("lightweight-charts")>();
  return { ...actual, createChart: vi.fn(actual.createChart) };
});

it("reuses the real chart and candles while removing and restoring indicator panes", () => {
  // Exercise the actual chart lifecycle and layout; canvas pixels are not
  // available in jsdom, so only the drawing context and browser sizing are stubbed.
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.delete(id);
  });
  const flush = () =>
    act(() => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((frame) => frame(performance.now()));
    });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(580);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1200,
    bottom: 580,
    width: 1200,
    height: 580,
    toJSON() {},
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return new Proxy(
        {
          canvas: this,
          measureText(text: string) {
            return {
              width: String(text).length * 7,
              actualBoundingBoxAscent: 10,
              actualBoundingBoxDescent: 3,
            };
          },
        },
        {
          get(target, key) {
            return key in target
              ? target[key as keyof typeof target]
              : () => {};
          },
        },
      ) as unknown as CanvasRenderingContext2D;
    },
  );
  const first = makeSeries(runs[0], candles);
  const second = makeSeries(runs[1], candles);
  const element = (index: number) => (
    <StrictMode>
      <Chart
        candles={candles}
        {...(index === 0 ? first : second)}
        run={runs[index]}
        signals
        fills
      />
    </StrictMode>
  );
  const view = render(element(0));
  try {
    const chart: ReturnType<typeof createChart> = vi
      .mocked(createChart)
      .mock.results.at(-1)!.value;
    const creations = vi.mocked(createChart).mock.calls.length;
    const price = chart.panes()[0].getSeries()[0];
    expect(chart.panes()).toHaveLength(3);
    expect(chart.panes().map((pane) => pane.getStretchFactor())).toEqual([
      400, 140, 160,
    ]);
    expect(
      view.container.querySelector<HTMLElement>(".chart")!.style.height,
    ).toBe("730px");
    const candleWrites = vi.spyOn(price, "setData");
    const remove = vi.spyOn(chart, "remove");
    flush();
    chart.timeScale().setVisibleLogicalRange({ from: 10, to: 50 });
    flush();
    for (const index of [1, 0, 1, 0]) {
      view.rerender(element(index));
      expect(chart.panes()).toHaveLength(index === 0 ? 3 : 2);
      expect(
        view.container.querySelector<HTMLElement>(".chart")!.style.height,
      ).toBe(index === 0 ? "730px" : "589px");
      expect(chart.panes()[0].getSeries()[0]).toBe(price);
      flush();
      expect(chart.timeScale().getVisibleLogicalRange()).toEqual({
        from: 10,
        to: 50,
      });
    }
    expect(createChart).toHaveBeenCalledTimes(creations);
    expect(candleWrites).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    view.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});
