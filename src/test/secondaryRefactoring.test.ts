import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import { dataset } from "../mocks/fixtures";
import { server } from "./setup";
import { loadDatasetCatalog } from "../datasetSources";
import {
  defaultSecondaryFilters,
  parseSecondarySignals,
  effectiveSecondaryWarmup,
  normalizeSecondarySignals,
} from "../secondarySignals";
import { compatibleSecondaryIntervals } from "../candleIntervals";

const config = {
  ...defaultSecondaryFilters,
  dataset_id: "source",
  interval: "5m",
};

it("interpreta configurações históricas sem aceitar snapshots incompletos ou inválidos", () => {
  expect(parseSecondarySignals(JSON.stringify(config))).toEqual(config);
  for (const raw of [
    undefined,
    "null",
    "{",
    "{}",
    JSON.stringify({ ...config, unknown_filter: true }),
    JSON.stringify({ ...config, confirmations: 0 }),
    JSON.stringify({ ...config, interval: "1h" }),
    JSON.stringify({ ...config, min_body_ratio: "1.1" }),
  ])
    expect(parseSecondarySignals(raw)).toBeUndefined();
});

it("carrega vínculos de todas as páginas sem consultar cada conjunto", async () => {
  const loadSources = vi.fn(() =>
    HttpResponse.json({ items: [], next_cursor: null }),
  );
  server.use(
    http.get(apiBase + "/datasets", ({ request }) => {
      const url = new URL(request.url);
      expect(url.searchParams.get("include_links")).toBe("true");
      return HttpResponse.json(
        url.searchParams.has("cursor")
          ? {
              items: [
                {
                  ...dataset,
                  id: "secondary",
                  secondary_source_ids: [],
                  is_secondary: true,
                },
              ],
              next_cursor: null,
            }
          : {
              items: [
                {
                  ...dataset,
                  secondary_source_ids: ["secondary"],
                  is_secondary: false,
                },
              ],
              next_cursor: "second-page",
            },
      );
    }),
    http.get(apiBase + "/datasets/:id/visual-sources", loadSources),
  );
  const items = await loadDatasetCatalog(new AbortController().signal);
  expect(items).toHaveLength(2);
  expect(items[0].secondary_source_ids).toEqual(["secondary"]);
  expect(items[1].is_secondary).toBe(true);
  expect(loadSources).not.toHaveBeenCalled();
});

it("mantém compatibilidade com catálogos anteriores sem metadados de vínculo", async () => {
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({
        items: [dataset, { ...dataset, id: "secondary" }],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + "/datasets/:id/visual-sources", ({ params }) =>
      HttpResponse.json({
        items:
          params.id === dataset.id ? [{ ...dataset, id: "secondary" }] : [],
        next_cursor: null,
      }),
    ),
  );
  const items = await loadDatasetCatalog(new AbortController().signal);
  expect(items[0].secondary_source_ids).toEqual(["secondary"]);
  expect(items[1].is_secondary).toBe(true);
});

it("usa a mesma compatibilidade de intervalos no cadastro e na edição", () => {
  expect(
    compatibleSecondaryIntervals(3600000, [
      "1m",
      "3m",
      "5m",
      "15m",
      "30m",
      "1h",
    ]),
  ).toEqual(["1m", "3m", "5m", "15m", "30m"]);
  expect(
    compatibleSecondaryIntervals(300000, ["1m", "3m", "5m", "30m"]),
  ).toEqual(["1m"]);
  expect(
    compatibleSecondaryIntervals(900000, ["1m", "3m", "5m", "15m", "30m"]),
  ).toEqual(["1m", "3m", "5m"]);
  expect(compatibleSecondaryIntervals(300000, ["1m", "5m"])).toEqual(["1m"]);
  expect(compatibleSecondaryIntervals(60000, ["1m"])).toEqual([]);
  expect(compatibleSecondaryIntervals(3600000, [])).toEqual([]);
});

it("preserva snapshots anteriores e valida os novos controles sem coerção de booleanos", () => {
  const {
    warmup_basis,
    trend_filter,
    confirmation_filter,
    body_filter,
    cooldown_filter,
    ...historical
  } = config;
  expect(parseSecondarySignals(JSON.stringify(historical))).toEqual(historical);
  expect(
    effectiveSecondaryWarmup(240, "1h", { ...config, interval: "5m" }),
  ).toBe(2880);
  expect(
    effectiveSecondaryWarmup(240, "1h", { ...config, interval: "1m" }),
  ).toBe(14400);
  expect(
    effectiveSecondaryWarmup(240, "1h", {
      ...config,
      interval: "5m",
      warmup_basis: "secondary",
    }),
  ).toBe(240);
  for (const extra of [
    { trend_filter: "false" },
    { warmup_basis: "hours" },
    { body_filter: 0 },
  ]) {
    expect(
      parseSecondarySignals(JSON.stringify({ ...config, ...extra })),
    ).toBeUndefined();
  }
  expect(
    normalizeSecondarySignals({
      ...config,
      interval: "5m",
      trend_filter: undefined,
    }).trend_filter,
  ).toBe(true);
});
