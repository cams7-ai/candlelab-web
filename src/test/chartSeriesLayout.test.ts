import { expect, it } from "vitest";
import { chartSeriesLayout } from "../chartSeriesLayout";
import { candles, runs } from "../mocks/fixtures";
import type { Run } from "../types";

function runFor(id: string, parameters = {}): Run {
  return {
    ...runs[0],
    kind: "analysis",
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [{ key: "indicator", indicator_id: id, parameters }],
      }),
    },
    series_metadata: {
      indicator__value: {
        label: id,
        unit: "volume",
        pane: "indicator",
        style: "histogram",
        bounds: null,
      },
      indicator__mean: {
        label: "Média",
        unit: "volume",
        pane: "indicator",
        style: "histogram",
        bounds: null,
      },
    },
  };
}

it.each([
  "VOLUME_MEAN@1",
  "VOLUME@1",
  "TAKER_VOLUME@1",
  "NET_VOLUME@1",
  "VOLUME_24H@1",
])("permite %s no painel das barras", (id) => {
  const layout = chartSeriesLayout(
    "indicator__mean",
    runFor(id),
    candles,
    true,
  );
  expect(layout.sharedVolume).toBe(true);
  expect(layout.quoteVolume).toBe(id === "VOLUME_24H@1");
});
it.each([
  "ADL@1",
  "OBV@1",
  "PVT@1",
  "CVD@1",
  "CVD_INTRABAR@1",
  "CMF@1",
  "MFI@1",
  "PVO@1",
  "CHAIKIN_OSCILLATOR@1",
  "KLINGER@1",
  "ELDER_FORCE@1",
  "EASE_OF_MOVEMENT@1",
  "NVI@1",
  "PVI@1",
  "RELATIVE_VOLUME_TIME@1",
  "VOLUME_DELTA_INTRABAR@1",
])("mantém %s independente apesar da unidade volume", (id) => {
  expect(
    chartSeriesLayout("indicator__value", runFor(id), candles, true),
  ).toMatchObject({
    sharedVolume: false,
    separatePane: "indicator",
    hidden: false,
  });
});
it.each([
  "VWAP@1",
  "VWMA@1",
  "ANCHORED_VWAP@1",
  "ANCHORED_VWAP@2",
  "VWAP_PERIODIC@1",
])("mantém %s junto ao preço", (id) => {
  const layout = chartSeriesLayout(
    "indicator__value",
    runFor(id),
    candles,
    true,
  );
  expect(layout.sharedVolume).toBe(false);
  expect(layout.presentation.pane).toBe("price");
});
it("omite o volume duplicado e apresenta sua média como linha", () => {
  const run = runFor("VOLUME@1");
  expect(chartSeriesLayout("indicator__value", run, candles, true).hidden).toBe(
    true,
  );
  expect(
    chartSeriesLayout("indicator__value", run, candles, false).hidden,
  ).toBe(false);
  const mean = chartSeriesLayout("indicator__mean", run, candles, true);
  expect(mean.hidden).toBe(false);
  expect(mean.presentation.style).toBe("line");
});
it("compartilha intrabarras apenas com candles da mesma duração", () => {
  const source = [
    { ...candles[0], close_time_ms: candles[0].open_time_ms + 60 * 60_000 - 1 },
  ];
  expect(
    chartSeriesLayout(
      "indicator__value",
      runFor("UP_DOWN_INTRABAR@1", { aggregate_minutes: 60 }),
      source,
      true,
    ).sharedVolume,
  ).toBe(true);
  expect(
    chartSeriesLayout(
      "indicator__value",
      runFor("UP_DOWN_INTRABAR@1", { aggregate_minutes: 5 }),
      source,
      true,
    ),
  ).toMatchObject({ sharedVolume: false, separatePane: "indicator" });
});
it("preserva o painel de séries desconhecidas sem agrupá-las apenas pela unidade", () => {
  const layout = chartSeriesLayout(
    "indicator__value",
    runFor("CUSTOM@1"),
    candles,
    true,
  );
  expect(layout.sharedVolume).toBe(false);
  expect(layout.presentation.pane).toBe("indicator");
});
