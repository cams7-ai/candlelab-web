import { expect, it } from "vitest";
import { chartPaneLayout } from "../chartPaneLayout";

it.each([1, 2, 4, 12])(
  "keeps %i panes readable with compact studies and room for the time axis",
  (count) => {
    const layout = chartPaneLayout(count);
    expect(layout.height).toBeGreaterThanOrEqual(580);
    expect(layout.paneHeights[0]).toBeGreaterThanOrEqual(400);
    expect(layout.paneHeights).toHaveLength(count);
    for (const height of layout.paneHeights.slice(1)) {
      expect(height).toBe(140);
      expect(height * layout.scaleMargins.top).toBe(12);
      expect(height * layout.scaleMargins.bottom).toBe(12);
    }
    expect(
      layout.paneHeights.reduce((sum, height) => sum + height, 0) +
        (count - 1) +
        28,
    ).toBe(layout.height);
  },
);
