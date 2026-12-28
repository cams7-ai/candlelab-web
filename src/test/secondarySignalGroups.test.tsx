import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type { SeriesAttachedParameter } from "lightweight-charts";
import SecondaryChart from "../components/SecondaryChart";
import { GroupedSignalMarkersPrimitive } from "../groupedSignalMarkersPrimitive";
import { ChartNavigation } from "../chartNavigation";
import { apiBase } from "../api";
import { dataset } from "../mocks/fixtures";
import { utc } from "../utils";
import { server } from "./setup";

const mocks = vi.hoisted(() => {
  const state = { from: 0, to: 199, first: 0 };
  const spacing = () => 120 / (state.to - state.from + 1);
  const scale = {
    width: () => 120,
    getVisibleLogicalRange: () => ({ from: state.from, to: state.to }),
    timeToCoordinate: (time: number) =>
      ((Number(time) * 1000 - state.first) / 300000 - state.from + 0.5) *
      spacing(),
    coordinateToLogical: (x: number) => x / spacing() + state.from - 0.5,
    logicalToCoordinate: (index: number) =>
      (index - state.from + 0.5) * spacing(),
    fitContent: vi.fn(),
    setVisibleLogicalRange: vi.fn(),
    subscribeVisibleLogicalRangeChange: vi.fn(
      (_callback: (range: unknown) => void) => {},
    ),
    unsubscribeVisibleLogicalRangeChange: vi.fn(),
    subscribeSizeChange: vi.fn((_callback: () => void) => {}),
    unsubscribeSizeChange: vi.fn(),
  };
  const series = {
    setData: vi.fn(),
    attachPrimitive: vi.fn(),
    detachPrimitive: vi.fn(),
    priceToCoordinate: (price: number) => 150 - (price - 100) * 10,
  };
  const chart = {
    addSeries: () => series,
    timeScale: () => scale,
    panes: () => [{ attachPrimitive: vi.fn(), detachPrimitive: vi.fn() }],
    priceScale: () => ({ width: () => 0 }),
    applyOptions: vi.fn(),
    subscribeCrosshairMove: vi.fn((_callback: (params: unknown) => void) => {}),
    unsubscribeCrosshairMove: vi.fn(),
    remove: vi.fn(),
  };
  return { chart, scale, series, state, requestUpdate: vi.fn() };
});

vi.mock("lightweight-charts", async (original) => {
  const actual = await original<typeof import("lightweight-charts")>();
  return { ...actual, createChart: vi.fn(() => mocks.chart) };
});

it("mostra a quantidade e os horários do grupo e limpa o tooltip ao ampliar ou ocultar sinais", async () => {
  const first = Date.UTC(2026, 10, 21);
  mocks.state.first = first;
  const main = {
    ...dataset,
    interval: "1h",
    first_open_time_ms: first,
    last_open_time_ms: first + 3600000,
  };
  const secondary = { ...main, id: "grouped-secondary", interval: "5m" };
  const candles = Array.from({ length: 24 }, (_, index) => ({
    open_time_ms: first + index * 300000,
    close_time_ms: first + (index + 1) * 300000 - 1,
    open: "100",
    close: "100",
    high: "101",
    low: "99",
    base_volume: "1",
  }));
  server.use(
    http.get(apiBase + "/datasets/grouped-secondary", () =>
      HttpResponse.json(secondary),
    ),
    http.get(apiBase + "/datasets/grouped-secondary/candles", () =>
      HttpResponse.json({ items: candles, next_cursor: null }),
    ),
  );
  mocks.series.attachPrimitive.mockImplementation(
    (primitive: GroupedSignalMarkersPrimitive) => {
      primitive.attached({
        chart: mocks.chart,
        series: mocks.series,
        requestUpdate: mocks.requestUpdate,
      } as unknown as SeriesAttachedParameter);
    },
  );
  mocks.series.detachPrimitive.mockImplementation(
    (primitive: GroupedSignalMarkersPrimitive) => primitive.detached(),
  );
  const props = {
    datasetId: secondary.id,
    interval: "5m",
    main,
    navigation: new ChartNavigation(),
    events: [0, 1, 2, 3].map((index) => ({
      id: `signal-${index}`,
      seq: index,
      kind: "signal" as const,
      side: "BUY" as const,
      open_time_ms: first,
      occurred_at_ms: first + (index + 1) * 300000 - 1,
    })),
  };
  const view = render(<SecondaryChart {...props} showSignals />);
  await waitFor(() => expect(mocks.series.attachPrimitive).toHaveBeenCalled());
  const primitive = mocks.series.attachPrimitive.mock
    .calls[0][0] as GroupedSignalMarkersPrimitive;
  const boxes: number[][] = [],
    arrows: number[][] = [];
  const context = new Proxy(
    {
      roundRect: (...args: number[]) => boxes.push(args),
      translate: (...args: number[]) => arrows.push(args),
    },
    {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : () => {},
    },
  );
  const target = {
    useMediaCoordinateSpace: (draw: (scope: unknown) => void) =>
      draw({ context, mediaSize: { width: 120, height: 300 } }),
  } as unknown as CanvasRenderingTarget2D;
  primitive.draw(target);
  expect(boxes).toHaveLength(1);
  const [x, y, width, height] = boxes[0];
  const point = { x: x + width / 2, y: y + height / 2 };
  const hover = mocks.chart.subscribeCrosshairMove.mock.calls[0][0];
  act(() =>
    hover({
      point,
      hoveredObjectId: primitive.hitTest(point.x, point.y)?.externalId,
    }),
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent(
    "4 sinais agrupados de compra",
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent(
    utc(props.events[0].occurred_at_ms),
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent(
    utc(props.events[3].occurred_at_ms),
  );
  act(() => {
    mocks.state.to = 3;
    for (const [changed] of mocks.scale.subscribeVisibleLogicalRangeChange.mock
      .calls)
      changed({ from: 0, to: 3 });
  });
  expect(screen.queryByRole("tooltip")).toBeNull();
  boxes.length = 0;
  primitive.draw(target);
  expect(boxes).toHaveLength(0);
  expect(arrows).toHaveLength(4);
  act(() =>
    hover({
      point: { x: arrows[0][0], y: arrows[0][1] },
      hoveredObjectId: "signal-0",
    }),
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent("Sinal de compra");
  act(() => {
    for (const [changed] of mocks.scale.subscribeSizeChange.mock.calls)
      changed();
  });
  expect(screen.queryByRole("tooltip")).toBeNull();
  primitive.draw(target);
  act(() =>
    hover({
      point: { x: arrows[0][0], y: arrows[0][1] },
      hoveredObjectId: "signal-0",
    }),
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent("Sinal de compra");
  fireEvent.mouseLeave(
    screen.getByLabelText("Gráfico secundário BTCUSDT 5m").parentElement!,
  );
  expect(screen.queryByRole("tooltip")).toBeNull();
  view.rerender(<SecondaryChart {...props} showSignals={false} />);
  expect(screen.queryByRole("tooltip")).toBeNull();
  expect(mocks.chart.unsubscribeCrosshairMove).toHaveBeenCalled();
  view.unmount();
  expect(mocks.chart.remove).toHaveBeenCalledTimes(2);
});
