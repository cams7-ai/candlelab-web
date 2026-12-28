import { expect, it, vi } from "vitest";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesApi,
  Logical,
  SeriesAttachedParameter,
  UTCTimestamp,
} from "lightweight-charts";
import { GroupedSignalMarkersPrimitive } from "../groupedSignalMarkersPrimitive";
import type { Candle } from "../types";
import type { TradeMarker } from "../tradeMarkersPrimitive";

function fixture(count = 200, offset = 0) {
  const candles: Candle[] = Array.from({ length: count }, (_, index) => ({
    open_time_ms: index * 60000,
    close_time_ms: (index + 1) * 60000 - 1,
    open: "100",
    close: "100",
    high: "101",
    low: "99",
    base_volume: "1",
  }));
  let width = 800;
  let range = { from: offset, to: offset + count - 1 };
  const spacing = () => width / (range.to - range.from + 1);
  const scale = {
    width: () => width,
    getVisibleLogicalRange: () => range,
    logicalToCoordinate: (index: number) =>
      Number.isInteger(index) ? (index - range.from + 0.5) * spacing() : 0,
    coordinateToLogical: (x: number) => x / spacing() + range.from - 0.5,
    timeToCoordinate: (time: number) =>
      (Number(time) / 60 + offset - range.from + 0.5) * spacing(),
    subscribeVisibleLogicalRangeChange: vi.fn((_callback: () => void) => {}),
    unsubscribeVisibleLogicalRangeChange: vi.fn(),
    subscribeSizeChange: vi.fn((_callback: () => void) => {}),
    unsubscribeSizeChange: vi.fn(),
  };
  const series = {
    attachPrimitive: vi.fn(),
    detachPrimitive: vi.fn(),
    priceToCoordinate: vi.fn((price: number) => 150 - (price - 100) * 10),
  };
  const requestUpdate = vi.fn();
  const primitive = new GroupedSignalMarkersPrimitive(
    series as unknown as ISeriesApi<"Candlestick">,
    candles,
  );
  primitive.attached({
    series,
    chart: { timeScale: () => scale },
    requestUpdate,
  } as unknown as SeriesAttachedParameter);
  const context = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    roundRect: vi.fn(
      (
        _x: number,
        _y: number,
        _width: number,
        _height: number,
        _radius: number,
      ) => {},
    ),
    fillText: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    translate: vi.fn((_x: number, _y: number) => {}),
    scale: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
  };
  const target = {
    useMediaCoordinateSpace: (draw: (scope: unknown) => void) =>
      draw({ context, mediaSize: { width, height: 300 } }),
  } as unknown as CanvasRenderingTarget2D;
  const markers: TradeMarker[] = candles.map((candle, index) => ({
    id: `signal-${index}`,
    time: (candle.open_time_ms / 1000) as UTCTimestamp,
    position: "belowBar",
    shape: "arrowUp",
    color: "#8fa3b5",
    execution: false,
  }));
  const drawnGroups = () =>
    [
      ...context.roundRect.mock.calls.map(([x, y, w, h]) => [
        x + w / 2,
        y + h / 2,
      ]),
      ...context.translate.mock.calls,
    ].map(
      ([x, y]) =>
        primitive.getGroup(String(primitive.hitTest(x, y)?.externalId))!,
    );
  const resetDrawing = () => {
    context.roundRect.mockClear();
    context.translate.mockClear();
    context.fillText.mockClear();
  };
  return {
    primitive,
    candles,
    markers,
    series,
    scale,
    context,
    target,
    requestUpdate,
    drawnGroups,
    resetDrawing,
    viewport: (from: number, to: number, size = width) => {
      range = { from, to };
      width = size;
    },
  };
}

it("limita o espaço dos marcadores e conserva todos os sinais sem comprimir os candles", () => {
  const { primitive, markers, target, drawnGroups } = fixture(1200);
  markers.forEach((marker, index) => {
    if (index % 3 === 0) marker.position = "aboveBar";
  });
  const original = structuredClone(markers);
  primitive.setMarkers(markers);
  expect(primitive.autoscaleInfo(0 as Logical, 1199 as Logical)).toEqual({
    priceRange: null,
    margins: { above: 40, below: 32 },
  });
  primitive.draw(target);
  const drawn = drawnGroups();
  expect(drawn.length).toBeLessThan(1200);
  expect(drawn.every(Boolean)).toBe(true);
  expect(drawn.flatMap((group) => group.markers)).toHaveLength(1200);
  expect(
    new Set(drawn.flatMap((group) => group.markers.map((marker) => marker.id)))
      .size,
  ).toBe(1200);
  expect(markers).toEqual(original);
  expect(
    primitive.autoscaleInfo(1300 as Logical, 1500 as Logical).margins,
  ).toEqual({ above: 0, below: 0 });
});

it("mantém sinais próximos individuais quando cabem em duas linhas fora dos candles", () => {
  const view = fixture(20);
  view.viewport(0, 19, 160);
  view.primitive.setMarkers(view.markers.slice(4, 11));
  view.primitive.draw(view.target);
  expect(view.context.fillText).not.toHaveBeenCalled();
  expect(view.context.translate.mock.calls.map(([x]) => x)).toEqual([
    36, 44, 52, 60, 68, 76, 84,
  ]);
  expect(view.drawnGroups()).toHaveLength(7);
  expect(view.drawnGroups().every((group) => group.markers.length === 1)).toBe(
    true,
  );
  for (const [, y] of view.context.translate.mock.calls) {
    expect(y - 5).toBeGreaterThan(view.series.priceToCoordinate(99));
    expect(y + 5 - view.series.priceToCoordinate(99)).toBeLessThanOrEqual(32);
  }
});

it("separa duas ocorrências simultâneas quando o pequeno deslocamento vertical é suficiente", () => {
  const view = fixture(20);
  view.primitive.setMarkers([
    view.markers[5],
    { ...view.markers[5], id: "same-time" },
  ]);
  view.primitive.draw(view.target);
  expect(view.context.roundRect).not.toHaveBeenCalled();
  const positions = view.context.translate.mock.calls;
  expect(positions).toHaveLength(2);
  expect(positions[0][0]).toBe(positions[1][0]);
  expect(Math.abs(positions[0][1] - positions[1][1])).toBe(12);
  expect(
    view.primitive.hitTest(positions[1][0], positions[1][1] - 5)?.externalId,
  ).toBe("same-time");
  expect(view.drawnGroups().map((group) => group.markers[0].id)).toEqual([
    "signal-5",
    "same-time",
  ]);
});

it("agrupa somente a região densa e mantém os demais sinais individuais", () => {
  const view = fixture(30);
  const source = [
    view.markers[0],
    view.markers[5],
    { ...view.markers[5], id: "dense-2" },
    { ...view.markers[5], id: "dense-3" },
    view.markers[10],
    view.markers[20],
    view.markers[25],
  ];
  view.primitive.setMarkers(source);
  view.primitive.draw(view.target);
  const groups = view.drawnGroups();
  expect(groups.filter((group) => group.markers.length > 1)).toHaveLength(1);
  expect(groups.filter((group) => group.markers.length === 1)).toHaveLength(4);
  expect(groups.flatMap((group) => group.markers)).toHaveLength(7);
});

it("separa e reagrupa pelo zoom e pelo tamanho do painel sem substituir os sinais", () => {
  const view = fixture(1200);
  const { primitive, markers, target, context, scale, requestUpdate } = view;
  primitive.setMarkers(markers);
  primitive.draw(target);
  expect(context.fillText).toHaveBeenCalled();
  const oldGroup = view.drawnGroups()[0];
  view.viewport(0, 19);
  scale.subscribeVisibleLogicalRangeChange.mock.calls[0][0]();
  expect(requestUpdate).toHaveBeenCalledTimes(2);
  expect(primitive.getGroup(oldGroup.id)).toBeUndefined();
  view.resetDrawing();
  primitive.draw(target);
  expect(context.fillText).not.toHaveBeenCalled();
  expect(view.drawnGroups()).toHaveLength(20);
  expect(view.drawnGroups().every((group) => group.markers.length === 1)).toBe(
    true,
  );
  view.viewport(0, 1199, 160);
  scale.subscribeSizeChange.mock.calls[0][0]();
  view.resetDrawing();
  primitive.draw(target);
  expect(context.fillText).toHaveBeenCalled();
  expect(view.drawnGroups().flatMap((group) => group.markers)).toHaveLength(
    1200,
  );
});

it("afasta os grupos de candles vizinhos e usa os índices globais corretos", () => {
  const view = fixture(20, 10);
  view.candles[1].high = "110";
  view.markers[0].position = "aboveBar";
  view.markers[1].position = "aboveBar";
  view.markers[2].position = "aboveBar";
  view.viewport(10, 29, 800);
  view.primitive.setMarkers([
    view.markers[0],
    { ...view.markers[0], id: "neighbor-2" },
    { ...view.markers[0], id: "neighbor-3" },
  ]);
  view.primitive.draw(view.target);
  const [x, y, width, height] = view.context.roundRect.mock.calls[0];
  expect(y + height).toBeLessThan(view.series.priceToCoordinate(110));
  expect(
    view.primitive.getGroup(
      String(view.primitive.hitTest(x + width / 2, y + height / 2)?.externalId),
    )?.markers,
  ).toHaveLength(3);
});

it("não posiciona grupos pelos extremos de candles fora da janela visível", () => {
  const view = fixture(20);
  view.candles[0].high = "10000";
  view.markers[1].position = "aboveBar";
  view.viewport(1, 5, 40);
  view.primitive.setMarkers([
    view.markers[1],
    { ...view.markers[1], id: "same-candle-2" },
    { ...view.markers[1], id: "same-candle-3" },
  ]);
  view.primitive.draw(view.target);
  expect(view.context.roundRect).toHaveBeenCalledTimes(1);
  expect(view.series.priceToCoordinate).toHaveBeenCalledWith(101);
  expect(view.series.priceToCoordinate).not.toHaveBeenCalledWith(10000);
  expect(view.context.roundRect.mock.calls[0][1]).toBeGreaterThan(0);
});

it("oculta os grupos, preserva execuções separadas e libera as assinaturas ao desmontar", () => {
  const view = fixture();
  view.primitive.setMarkers([
    ...view.markers,
    { ...view.markers[0], id: "execution", execution: true },
  ]);
  view.primitive.draw(view.target);
  expect(
    view
      .drawnGroups()
      .flatMap((group) => group.markers)
      .some((marker) => marker.execution),
  ).toBe(false);
  view.primitive.setMarkers([]);
  view.resetDrawing();
  view.primitive.draw(view.target);
  expect(view.drawnGroups()).toHaveLength(0);
  expect(
    view.primitive.autoscaleInfo(0 as Logical, 199 as Logical).margins,
  ).toEqual({ above: 0, below: 0 });
  view.primitive.detach();
  expect(view.series.detachPrimitive).toHaveBeenCalledWith(view.primitive);
  view.primitive.detached();
  expect(view.scale.unsubscribeVisibleLogicalRangeChange).toHaveBeenCalledWith(
    view.scale.subscribeVisibleLogicalRangeChange.mock.calls[0][0],
  );
  expect(view.scale.unsubscribeSizeChange).toHaveBeenCalledWith(
    view.scale.subscribeSizeChange.mock.calls[0][0],
  );
  const updates = view.requestUpdate.mock.calls.length;
  view.scale.subscribeSizeChange.mock.calls[0][0]();
  expect(view.requestUpdate).toHaveBeenCalledTimes(updates);
});
