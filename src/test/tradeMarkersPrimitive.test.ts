import { expect, it, vi } from "vitest";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesApi,
  Logical,
  SeriesAttachedParameter,
  UTCTimestamp,
} from "lightweight-charts";
import {
  TradeMarkersPrimitive,
  type TradeMarker,
} from "../tradeMarkersPrimitive";
import { candles } from "../mocks/fixtures";

function fixture() {
  const series = {
    attachPrimitive: vi.fn(),
    detachPrimitive: vi.fn(),
    priceToCoordinate: vi.fn(() => 200),
  };
  const scale = {
    getVisibleLogicalRange: vi.fn(() => ({ from: 0, to: 2 })),
    logicalToCoordinate: vi.fn((index: number) => 100 + index * 40),
  };
  const requestUpdate = vi.fn();
  const primitive = new TradeMarkersPrimitive(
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
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
  };
  const target = {
    useMediaCoordinateSpace: (
      draw: (scope: {
        context: typeof context;
        mediaSize: { width: number; height: number };
      }) => void,
    ) => draw({ context, mediaSize: { width: 800, height: 400 } }),
  } as unknown as CanvasRenderingTarget2D;
  const time = Math.floor(candles[0].open_time_ms / 1000) as UTCTimestamp;
  const markers: TradeMarker[] = [
    {
      id: "signal",
      time,
      position: "belowBar",
      color: "#13dfbe",
      shape: "arrowUp",
      execution: false,
    },
    {
      id: "buy",
      time,
      position: "belowBar",
      color: "#13dfbe",
      shape: "arrowUp",
      execution: true,
    },
    {
      id: "sell",
      time,
      position: "aboveBar",
      color: "#ff626e",
      shape: "arrowDown",
      execution: true,
    },
  ];
  primitive.setMarkers(markers);
  return { primitive, series, scale, requestUpdate, context, target, markers };
}

it("desenha círculo apenas nas execuções, contém a seta e preserva o hover do círculo", () => {
  const { primitive, target, context } = fixture();
  primitive.draw(target);
  expect(context.arc).toHaveBeenCalledTimes(2);
  expect(context.arc).toHaveBeenCalledWith(0, 0, 8, 0, 2 * Math.PI);
  expect(context.fill).toHaveBeenCalledTimes(3);
  expect(context.scale.mock.calls).toEqual([
    [5 / 8, 5 / 8],
    [8 / 12, 8 / 12],
    [8 / 12, -8 / 12],
  ]);
  expect(context.translate.mock.calls).toEqual([
    [100, 209],
    [100, 225],
    [100, 188],
  ]);
  expect(primitive.hitTest(107, 225)?.externalId).toBe("buy");
  expect(primitive.hitTest(100, 188)?.externalId).toBe("sell");
  expect(primitive.hitTest(100, 209)?.externalId).toBe("signal");
  expect(primitive.hitTest(130, 225)).toBeNull();
  expect(primitive.autoscaleInfo(0 as Logical, 2 as Logical).margins).toEqual({
    above: 23,
    below: 36,
  });
});

it("acompanha zoom e escala de preços, oculta camadas e limpa hits ao desmontar", () => {
  const { primitive, target, series, scale, markers, requestUpdate } =
    fixture();
  primitive.draw(target);
  scale.logicalToCoordinate.mockReturnValue(180);
  series.priceToCoordinate.mockReturnValue(300);
  primitive.draw(target);
  expect(primitive.hitTest(100, 225)).toBeNull();
  expect(primitive.hitTest(180, 321)?.externalId).toBe("buy");
  primitive.setMarkers([markers[0]]);
  primitive.draw(target);
  expect(primitive.hitTest(180, 321)).toBeNull();
  expect(primitive.hitTest(180, 308)?.externalId).toBe("signal");
  primitive.setMarkers([]);
  expect(primitive.hitTest(180, 308)).toBeNull();
  expect(requestUpdate).toHaveBeenCalledTimes(3);
  primitive.detach();
  expect(series.detachPrimitive).toHaveBeenCalledWith(primitive);
  primitive.detached();
  primitive.draw(target);
  expect(primitive.hitTest(180, 308)).toBeNull();
});

it("separa marcadores de candles vizinhos sem deslocar o horário nem perder o hover", () => {
  const { primitive, target, context, scale, markers } = fixture();
  scale.logicalToCoordinate.mockImplementation((index) => 100 + index * 3);
  const time = Math.floor(candles[1].open_time_ms / 1000) as UTCTimestamp;
  primitive.setMarkers([
    markers[0],
    markers[1],
    { ...markers[0], id: "near-signal", time },
    { ...markers[1], id: "near-fill", time },
  ]);
  primitive.draw(target);
  const positions = context.translate.mock.calls as [number, number][];
  expect(positions.map(([x]) => x)).toEqual([100, 100, 103, 103]);
  const radii = [4, 6, 4, 6];
  for (let i = 0; i < positions.length; i++) {
    for (let j = 0; j < i; j++)
      expect(
        Math.hypot(
          positions[i][0] - positions[j][0],
          positions[i][1] - positions[j][1],
        ),
      ).toBeGreaterThanOrEqual(radii[i] + radii[j] + 3);
    expect(primitive.hitTest(...positions[i])?.externalId).toBe(
      ["signal", "buy", "near-signal", "near-fill"][i],
    );
  }
  expect(context.arc).toHaveBeenCalledWith(0, 0, 6, 0, 2 * Math.PI);
  expect(
    primitive.autoscaleInfo(0 as Logical, 2 as Logical).margins.above,
  ).toBe(0);
  expect(
    primitive.autoscaleInfo(0 as Logical, 0 as Logical).margins.below,
  ).toBeLessThan(36);
});

it("termina a separação com coordenadas fracionárias sem repetir a mesma colisão", () => {
  const { primitive, series, scale, target, context, markers } = fixture();
  series.priceToCoordinate.mockReturnValue(0.01);
  scale.logicalToCoordinate.mockImplementation((index) => 100 + index * 3);
  primitive.setMarkers([markers[0], markers[1]]);
  // A synchronous infinite loop cannot be stopped by a test timeout. This
  // budget makes the previous renderer fail promptly rather than hang Vitest.
  const hypot = Math.hypot;
  let comparisons = 0;
  const guard = vi.spyOn(Math, "hypot").mockImplementation((...values) => {
    if (++comparisons > 100)
      throw new Error("Marcadores repetiram a mesma colisão.");
    return hypot(...values);
  });
  expect(() => primitive.draw(target)).not.toThrow();
  expect(comparisons).toBeLessThan(10);
  guard.mockRestore();
  const [signal, fill] = context.translate.mock.calls as [number, number][];
  expect(fill[1] - signal[1]).toBeCloseTo(13, 7);
  expect(primitive.hitTest(...signal)?.externalId).toBe("signal");
  expect(primitive.hitTest(...fill)?.externalId).toBe("buy");
});
