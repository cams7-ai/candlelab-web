import { ExecutionLinesPrimitive } from "../tradeMarkersPrimitive";
import { GroupedSignalMarkersPrimitive } from "../groupedSignalMarkersPrimitive";
import { act, render, screen, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { createChart } from "lightweight-charts";
import SecondaryChart from "../components/SecondaryChart";
import { ChartNavigation } from "../chartNavigation";
import { apiBase } from "../api";
import { candles as fixtureCandles, dataset } from "../mocks/fixtures";
import { server } from "./setup";

vi.mock("lightweight-charts", async (original) => {
  const actual = await original<typeof import("lightweight-charts")>();
  return { ...actual, createChart: vi.fn(actual.createChart) };
});

it("mantém a altura do gráfico real limitada durante redimensionamentos sucessivos", async () => {
  const observers = new Map<Element, ResizeObserverCallback>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        observers.set(target, this.callback);
      }
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1100);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const height = 300;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1100,
        bottom: height,
        width: 1100,
        height,
        toJSON() {},
      };
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return new Proxy(
        {
          canvas: this,
          measureText(text: string) {
            return {
              width: text.length * 7,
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
  const first = Date.UTC(2026, 10, 11, 13);
  const main = {
    ...dataset,
    interval: "1h",
    first_open_time_ms: first,
    last_open_time_ms: first + 3600000,
    candle_count: 2,
  };
  const rows = Array.from({ length: 24 }, (_, i) => ({
    ...fixtureCandles[i],
    open_time_ms: first + i * 300000,
    close_time_ms: first + (i + 1) * 300000 - 1,
  }));
  const auxiliary = {
    ...main,
    id: "sizing-secondary",
    interval: "5m",
    last_open_time_ms: rows.at(-1)!.open_time_ms,
    candle_count: rows.length,
  };
  const candleRequests: URL[] = [];
  server.use(
    http.get(apiBase + "/datasets/sizing-secondary", () =>
      HttpResponse.json(auxiliary),
    ),
    http.get(apiBase + "/datasets/sizing-secondary/candles", ({ request }) => {
      const url = new URL(request.url);
      candleRequests.push(url);
      const secondPage = url.searchParams.get("cursor") === "next-page";
      return HttpResponse.json({
        items: secondPage ? rows.slice(12) : rows.slice(0, 12),
        next_cursor: secondPage ? null : "next-page",
      });
    }),
  );
  const signalMarkers = vi.spyOn(
    GroupedSignalMarkersPrimitive.prototype,
    "setMarkers",
  );
  const executionMarkers = vi.spyOn(
    ExecutionLinesPrimitive.prototype,
    "setMarkers",
  );
  const view = render(
    <SecondaryChart
      datasetId={auxiliary.id}
      interval="5m"
      main={main}
      events={[
        {
          id: "signal",
          seq: 0,
          kind: "signal",
          side: "BUY",
          open_time_ms: first,
          occurred_at_ms: first + 300000 - 1,
        },
        {
          id: "fill",
          seq: 1,
          kind: "fill",
          side: "BUY",
          open_time_ms: first,
          occurred_at_ms: first + 450000,
        },
      ]}
      navigation={new ChartNavigation()}
      showSignals={true}
      showFills={true}
      preciseExecutions={true}
    />,
  );
  try {
    await waitFor(() => expect(createChart).toHaveBeenCalled());
    expect(candleRequests).toHaveLength(2);
    for (const url of candleRequests) {
      expect(url.searchParams.get("from_ms")).toBe(String(first));
      expect(url.searchParams.get("to_ms")).toBe(String(first + 7200000));
    }
    expect(signalMarkers.mock.calls.at(-1)![0]).toEqual([
      expect.objectContaining({ id: "signal", execution: false }),
    ]);
    expect(executionMarkers.mock.calls.at(-1)![0]).toEqual([
      expect.objectContaining({
        id: "fill",
        execution: true,
        time: (first + 300000) / 1000,
        timeOffset: 0.5,
      }),
    ]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    const host = screen.getByLabelText("Gráfico secundário BTCUSDT 5m");
    for (const label of ["Aproximar", "Afastar", "Anterior", "Próximo"]) {
      expect(
        screen.queryByRole("button", { name: label }),
      ).not.toBeInTheDocument();
    }
    // The library observes this element; a minimum height alone lets its own table grow it.
    expect(host).toHaveStyle({ height: "300px", overflow: "hidden" });
    const resized = observers.get(host)!;
    expect(resized).toBeDefined();
    for (const width of [360, 768, 1440, 360, 1440]) {
      act(() =>
        resized(
          [
            {
              target: host,
              contentRect: new DOMRect(0, 0, width, 300),
              borderBoxSize: [{ inlineSize: width, blockSize: 300 }],
              contentBoxSize: [{ inlineSize: width, blockSize: 300 }],
              devicePixelContentBoxSize: [
                { inlineSize: width, blockSize: 300 },
              ],
            },
          ],
          {} as ResizeObserver,
        ),
      );
      expect(host.style.height).toBe("300px");
      expect(host.querySelector("table")!.style.height).toBe("300px");
    }
    const chart = vi.mocked(createChart).mock.results.at(-1)!
      .value as ReturnType<typeof createChart>;
    expect(chart.options().rightPriceScale.scaleMargins).toEqual({
      top: 0.08,
      bottom: 0.08,
    });
    expect(host.parentElement!.querySelector("button")).toBeNull();
    expect(host.parentElement!.querySelector('[role="group"]')).toBeNull();
    const remove = vi.spyOn(chart, "remove");
    view.unmount();
    expect(remove).toHaveBeenCalledOnce();
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
