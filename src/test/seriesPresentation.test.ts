import { expect, it } from "vitest";
import { seriesPresentation } from "../seriesPresentation";

it("uses explicit metadata for an unknown indicator, independently of its name", () => {
  expect(
    seriesPresentation("custom", "custom", {
      custom: {
        label: "Impulso",
        pane: "momentum",
        unit: "ratio",
        style: "histogram",
        bounds: [-1, 1],
      },
    }),
  ).toMatchObject({
    label: "Impulso",
    pane: "momentum",
    style: "histogram",
    bounds: [-1, 1],
  });
});
it("preserves historical RSI and volume rendering without guessing new names", () => {
  expect(seriesPresentation("member_1__rsi", "rsi")).toMatchObject({
    pane: "rsi",
    bounds: [0, 100],
  });
  expect(seriesPresentation("volume_mean", "volume_mean")).toMatchObject({
    style: "histogram",
  });
  expect(
    seriesPresentation("new_volume_metric", "new_volume_metric"),
  ).toMatchObject({ pane: "price", style: "line" });
});
