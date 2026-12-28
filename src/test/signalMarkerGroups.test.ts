import { expect, it } from "vitest";
import type { UTCTimestamp } from "lightweight-charts";
import {
  layoutSignalMarkers,
  type SignalPoint,
  type SignalGeometry,
} from "../signalMarkerGroups";

function points(count: number, spacing: number): SignalPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    marker: {
      id: `signal-${index}`,
      time: (index * 60) as UTCTimestamp,
      position: "belowBar",
      shape: "arrowUp",
      color: "#8fa3b5",
      execution: false,
    },
    x: (index + 0.5) * spacing,
    logical: index,
    candleIndex: index,
    barWidth: spacing,
  }));
}
const locate = (shape: SignalGeometry) =>
  shape.position === "belowBar"
    ? 160 + shape.height / 2 + 6
    : 140 - shape.height / 2 - 6;

it("mantém rajadas de sinais individuais em centenas de candles quando as setas compactas cabem", () => {
  const source = points(700, 1000 / 700).filter((_, index) => index % 60 < 25);
  const original = structuredClone(source);
  const placed = layoutSignalMarkers(source, 1000, locate);
  expect(placed).toHaveLength(source.length);
  expect(
    placed.every(({ group }) => group.markers.length === 1 && group.width < 6),
  ).toBe(true);
  for (const item of placed) {
    expect(item.y - item.height / 2).toBeGreaterThan(160);
    expect(item.y + item.height / 2).toBeLessThanOrEqual(192);
  }
  expect(source).toEqual(original);
});

it("agrupa somente colisões inevitáveis e separa compra de venda", () => {
  const source = points(6, 40).map((point) => ({
    ...point,
    x: 200,
    candleIndex: 0,
    logical: 0,
  }));
  source.slice(3).forEach((point) => {
    point.marker.position = "aboveBar";
  });
  const placed = layoutSignalMarkers(source, 400, locate);
  expect(placed).toHaveLength(2);
  for (const { group } of placed) {
    expect(group.markers).toHaveLength(3);
    expect(new Set(group.markers.map((marker) => marker.position)).size).toBe(
      1,
    );
  }
});

it("preserva todos os sinais, os limites e a ausência de sobreposição em alta densidade", () => {
  const source = points(10000, 0.03);
  const placed = layoutSignalMarkers(source, 300, locate);
  const ids = placed.flatMap(({ group }) =>
    group.markers.map((marker) => marker.id),
  );
  expect(ids).toHaveLength(10000);
  expect(new Set(ids).size).toBe(10000);
  expect(placed.some(({ group }) => group.markers.length > 1)).toBe(true);
  for (let index = 0; index < placed.length; index++) {
    const item = placed[index];
    expect(item.group.x - item.group.width / 2).toBeGreaterThanOrEqual(0);
    expect(item.group.x + item.group.width / 2).toBeLessThanOrEqual(300);
    for (const previous of placed.slice(0, index)) {
      const overlapsX =
        Math.abs(item.group.x - previous.group.x) <
        (item.group.width + previous.group.width) / 2;
      const overlapsY =
        Math.abs(item.y - previous.y) < (item.height + previous.height) / 2;
      expect(overlapsX && overlapsY).toBe(false);
    }
  }
});
