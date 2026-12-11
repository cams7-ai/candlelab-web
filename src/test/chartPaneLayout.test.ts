import { expect, it } from "vitest";
import { chartPaneLayout, type ChartPaneKind } from "../chartPaneLayout";

it.each([1, 2, 4, 12])(
  "keeps %i panes readable with compact studies and room for the time axis",
  (count) => {
    const layout = chartPaneLayout([
      "price",
      ...Array<ChartPaneKind>(count - 1).fill("study"),
    ]);
    expect(layout.height).toBeGreaterThanOrEqual(580);
    expect(layout.paneHeights[0]).toBeGreaterThanOrEqual(400);
    expect(layout.paneHeights).toHaveLength(count);
    for (const [index, height] of layout.paneHeights.entries()) {
      if (index === 0) continue;
      expect(height).toBe(140);
      expect(height * layout.scaleMargins[index].top).toBe(32);
      expect(height * layout.scaleMargins[index].bottom).toBe(12);
    }
    expect(
      layout.paneHeights.reduce((sum, height) => sum + height, 0) +
        (count - 1) +
        28,
    ).toBe(layout.height);
  },
);

it("prioritizes price and equity while keeping volume and binary states compact", () => {
  const layout = chartPaneLayout([
    "price",
    "volume",
    "study",
    "state",
    "equity",
  ]);
  expect(layout.paneHeights).toEqual([400, 104, 140, 80, 160]);
  expect(layout.height).toBe(916);
  expect(layout.scaleMargins.every(({ top, bottom }) => top + bottom < 1)).toBe(
    true,
  );
});

it("allocates minimum-height surplus to price rather than stretching states", () => {
  expect(chartPaneLayout(["price", "state"]).paneHeights).toEqual([471, 80]);
});
