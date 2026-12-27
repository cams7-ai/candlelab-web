import { expect, it, vi } from "vitest";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesApi,
  Logical,
  SeriesAttachedParameter,
  PaneAttachedParameter,
  UTCTimestamp,
} from "lightweight-charts";
import {
  TradeMarkersPrimitive,
  ExecutionLinesPrimitive,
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
  const anchorIndices = new Map<number, number>();
  Object.assign(scale, {
    timeToCoordinate: vi.fn((time: number) => {
      const index = candles.findIndex(
        (candle) => Math.floor(candle.open_time_ms / 1000) === Number(time),
      );
      if (index < 0) return null;
      const x = scale.logicalToCoordinate(index);
      anchorIndices.set(x, index);
      return x;
    }),
    coordinateToLogical: vi.fn((x: number) => anchorIndices.get(x) ?? null),
  });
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

it("alinha a execução ao horário intrabar e mantém seu hover no ponto desenhado", () => {
  const { primitive, markers, target, context } = fixture();
  primitive.setMarkers([{ ...markers[1], timeOffset: 0.5 }]);
  primitive.draw(target);
  const [x, y] = context.translate.mock.calls[0] as [number, number];
  expect(x).toBe(120);
  expect(primitive.hitTest(x, y)?.externalId).toBe(markers[1].id);
});

it("estende guias tracejadas pela altura do painel no horário fracionário da execução", () => {
  const { markers, scale, requestUpdate, context, target } = fixture();
  const primitive = new ExecutionLinesPrimitive();
  primitive.attached({
    chart: { timeScale: () => scale },
    requestUpdate,
  } as unknown as PaneAttachedParameter);
  primitive.setMarkers([markers[0], { ...markers[1], timeOffset: 0.5 }]);
  primitive.draw(target);
  expect(context.setLineDash).toHaveBeenCalledWith([1, 5]);
  expect(context.moveTo).toHaveBeenCalledWith(120, 0);
  expect(context.lineTo).toHaveBeenCalledWith(120, 400);
  expect(context.stroke).toHaveBeenCalledTimes(1);
  primitive.setMarkers([]);
  context.stroke.mockClear();
  primitive.draw(target);
  expect(context.stroke).not.toHaveBeenCalled();
});

it("posiciona execuções e guias pela escala global mesmo com índices locais diferentes", () => {
  const { primitive, markers, scale, target, context, requestUpdate } =
    fixture();
  scale.getVisibleLogicalRange.mockReturnValue({ from: 10, to: 12 });
  // Match the real library: fractional logical inputs return x=0.
  scale.logicalToCoordinate.mockImplementation((index) =>
    Number.isInteger(index) ? 100 + index * 40 : 0,
  );
  const timeScale = scale as typeof scale & {
    timeToCoordinate: ReturnType<typeof vi.fn>;
    coordinateToLogical: ReturnType<typeof vi.fn>;
  };
  timeScale.timeToCoordinate.mockImplementation((time: number) => {
    const index = candles.findIndex(
      (c) => Math.floor(c.open_time_ms / 1000) === Number(time),
    );
    return index < 0 ? null : 100 + (index + 10) * 40;
  });
  timeScale.coordinateToLogical.mockImplementation(
    (x: number) => (x - 100) / 40,
  );
  const fill = { ...markers[1], timeOffset: 0.5 };
  primitive.setMarkers([fill]);
  primitive.draw(target);
  expect(context.translate.mock.calls[0][0]).toBe(520);
  const [x, y] = context.translate.mock.calls[0] as [number, number];
  expect(primitive.hitTest(x, y)?.externalId).toBe(fill.id);
  expect(
    primitive.autoscaleInfo(10 as Logical, 12 as Logical).margins.below,
  ).toBeGreaterThan(0);
  const guide = new ExecutionLinesPrimitive();
  guide.attached({
    chart: { timeScale: () => timeScale },
    requestUpdate,
  } as unknown as PaneAttachedParameter);
  guide.setMarkers([fill]);
  guide.draw(target);
  expect(context.moveTo).toHaveBeenCalledWith(520, 0);
  expect(context.lineTo).toHaveBeenCalledWith(520, 400);
  expect(
    scale.logicalToCoordinate.mock.calls.every(([index]) =>
      Number.isInteger(index),
    ),
  ).toBe(true);
});
