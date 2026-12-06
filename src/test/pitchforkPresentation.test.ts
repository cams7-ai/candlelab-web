import { expect, it } from "vitest";
import {
  canShowLatestPitchfork,
  latestPitchforkPoints,
} from "../pitchforkPresentation";
import { reportScene } from "../reportScene";
import { candles } from "../mocks/fixtures";
import { runs } from "../mocks/fixtures";
import type { Indicator, Run } from "../types";
const descriptor = {
  label: "Série",
  unit: "price",
  pane: "price",
  style: "line" as const,
};
const run: Run = {
  ...runs[0],
  kind: "analysis",
  parameters: {
    indicators_json: JSON.stringify({
      indicators: [
        {
          key: "fork",
          indicator_id: "PIVOT_PITCHFORK@1",
          parameters: { left: 3, right: 3 },
        },
        { key: "average", indicator_id: "SMA@1", parameters: { period: 3 } },
      ],
    }),
  },
  series_metadata: Object.fromEntries(
    [
      "median",
      "parallel_b",
      "parallel_c",
      "a_time_ms",
      "b_time_ms",
      "c_time_ms",
    ].map((key) => [`fork__${key}`, descriptor]),
  ),
};
const points: Indicator[] = [1, 1, 2, 2, 3, 3, 3].map((anchor, i) => ({
  open_time_ms: i * 3600000,
  values: {
    fork__median: String(10 + i),
    fork__parallel_b: String(20 + i),
    fork__parallel_c: String(30 + i),
    fork__a_time_ms: "0",
    fork__b_time_ms: "3600000",
    fork__c_time_ms: String(anchor * 3600000),
    average__value: "99",
  },
}));
it("mostra só o último trio a partir de sua confirmação sem alterar dados ou outros estudos", () => {
  const original = structuredClone(points);
  const shown = latestPitchforkPoints(run, points);
  expect(shown.map((p) => p.values.fork__median)).toEqual([
    null,
    null,
    null,
    null,
    "14",
    "15",
    "16",
  ]);
  expect(shown.map((p) => p.values.fork__parallel_b)).toEqual([
    null,
    null,
    null,
    null,
    "24",
    "25",
    "26",
  ]);
  expect(shown.map((p) => p.values.average__value)).toEqual(
    points.map((p) => p.values.average__value),
  );
  expect(points).toEqual(original);
});
it("seleciona as âncoras confirmadas até o fim da janela sem usar confirmações futuras", () => {
  const shown = latestPitchforkPoints(run, points, points[3].open_time_ms);
  expect(shown.map((p) => p.values.fork__median)).toEqual([
    null,
    null,
    "12",
    "13",
    null,
    null,
    null,
  ]);
  expect(shown[3].values.fork__c_time_ms).toBe(String(2 * 3600000));
  expect(shown[4].values.fork__c_time_ms).toBeNull();
  expect(
    latestPitchforkPoints(run, points, -1).every(
      (p) => p.values.fork__median === null,
    ),
  ).toBe(true);
});
it("não inventa o último garfo sem as séries de origem e respeita o aquecimento", () => {
  const missing = { ...run, series_metadata: { fork__median: descriptor } };
  expect(canShowLatestPitchfork(missing)).toBe(false);
  expect(latestPitchforkPoints(missing, points)).toBe(points);
  const warmup = points.map((p) => ({
    ...p,
    values: { ...p.values, fork__c_time_ms: null, fork__median: null },
  }));
  expect(
    latestPitchforkPoints(run, warmup).every(
      (p) => p.values.fork__median === null,
    ),
  ).toBe(true);
});
it("seleciona cada garfo independentemente quando há vários no processamento", () => {
  const multi = {
    ...run,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          { key: "fork", indicator_id: "PIVOT_PITCHFORK@1", parameters: {} },
          { key: "other", indicator_id: "PIVOT_PITCHFORK@1", parameters: {} },
        ],
      }),
    },
    series_metadata: {
      ...run.series_metadata,
      ...Object.fromEntries(
        Object.keys(run.series_metadata!).map((k) => [
          k.replace("fork__", "other__"),
          descriptor,
        ]),
      ),
    },
  };
  const rows = points.map((p, i) => ({
    ...p,
    values: {
      ...p.values,
      other__median: "88",
      other__a_time_ms: "0",
      other__b_time_ms: "1",
      other__c_time_ms: i < 2 ? "2" : "3",
    },
  }));
  const shown = latestPitchforkPoints(multi, rows);
  expect(shown.map((p) => p.values.other__median)).toEqual([
    null,
    null,
    "88",
    "88",
    "88",
    "88",
    "88",
  ]);
  expect(shown[2].values.fork__median).toBeNull();
});

it("evita projeções retrospectivas sobre o último garfo sem afetar os demais desenhos", () => {
  const source = candles.slice(0, points.length);
  const rows = latestPitchforkPoints(run, points).map((p, i) => ({
    ...p,
    open_time_ms: source[i].open_time_ms,
    values: {
      ...p.values,
      fork__a_time_ms: String(source[0].open_time_ms),
      fork__b_time_ms: String(source[1].open_time_ms),
      fork__c_time_ms: String(source[2].open_time_ms),
    },
  }));
  const historical = reportScene(source, rows, run);
  expect(historical.shapes.length).toBeGreaterThan(0);
  const latest = reportScene(source, rows, run, { latestPitchforkOnly: true });
  expect(latest.shapes).toHaveLength(0);
  expect(latest.hiddenKeys).not.toContain("fork__median");
});
