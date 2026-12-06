import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { buildAnalysisExport, loadAnalysisExport } from "../analysisExport";
import { apiBase } from "../api";
import { runs, dataset, candles } from "../mocks/fixtures";
import { server } from "./setup";
import type { Indicator, Run } from "../types";
const data = {
  ...dataset,
  candle_count: 3,
  first_open_time_ms: candles[0].open_time_ms,
  last_open_time_ms: candles[2].open_time_ms,
};
const precise = "1234567890.123456789012345678901234567890123456789";
const points: Indicator[] = candles.slice(0, 3).map((c, index) => ({
  open_time_ms: c.open_time_ms,
  values: {
    average__value: index === 0 ? null : index === 1 ? "0" : precise,
    macd__histogram: index === 0 ? null : "-0.000000000000000000001",
  },
}));
const run: Run = {
  ...runs[0],
  id: "analysis-export",
  kind: "analysis",
  strategy_id: "INDICATOR_ANALYSIS@1",
  summary: null,
  dataset_snapshot: { id: data.id, content_hash: data.content_hash },
  policy: { execution_policy: "NO_ORDERS@1" },
  parameters: { indicators_json: '{"indicators":[]}' },
  series_metadata: {
    average__value: {
      label: "Média",
      unit: "price",
      pane: "price",
      style: "line",
    },
    macd__histogram: {
      label: "Histograma",
      unit: "price",
      pane: "macd",
      style: "histogram",
    },
  },
};
it("mantém strings decimais, nulls, metadados e snapshots no JSON completo", () => {
  const file = buildAnalysisExport(run, data, points, "json");
  const parsed = JSON.parse(file.content);
  expect(parsed.contract_version).toBe("INDICATOR_SERIES_EXPORT@1");
  expect(parsed.run).toEqual(run);
  expect(parsed.dataset).toEqual(data);
  expect(parsed.points).toEqual(points);
  expect(parsed.points[2].values.average__value).toBe(precise);
  expect(file.filename).toBe("candlelab-analise-analysis-export.json");
});
it("exporta todas as colunas e linhas CSV com zero preservado e null vazio", () => {
  const file = buildAnalysisExport(run, data, points, "csv");
  expect(file.content.startsWith("\uFEFF")).toBe(true);
  const lines = file.content.slice(1).trimEnd().split("\r\n");
  expect(lines).toHaveLength(4);
  expect(lines[0]).toBe(
    '"open_time_ms","open_time_utc","average__value","macd__histogram"',
  );
  expect(lines[1].endsWith(',"",""')).toBe(true);
  expect(lines[2].endsWith(',"0","-0.000000000000000000001"')).toBe(true);
  expect(lines[3]).toContain(`"${precise}"`);
  expect(lines[1]).toContain(new Date(points[0].open_time_ms).toISOString());
});
it.each(["csv", "json"] as const)(
  "busca todas as páginas para %s e usa o snapshot atual do processamento",
  async (format) => {
    const requests: string[] = [];
    server.use(
      http.get(apiBase + "/runs/:id", () => HttpResponse.json(run)),
      http.get(apiBase + "/datasets/:id", () => HttpResponse.json(data)),
      http.get(apiBase + "/runs/:id/series", ({ request }) => {
        const url = new URL(request.url);
        requests.push(url.search);
        return HttpResponse.json(
          url.searchParams.get("cursor")
            ? { items: points.slice(2), next_cursor: null }
            : { items: points.slice(0, 2), next_cursor: "page-2" },
        );
      }),
    );
    const file = await loadAnalysisExport(run.id, format);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toContain("limit=1000");
    expect(requests[1]).toContain("cursor=page-2");
    expect(file.content).toContain(precise);
  },
);
it("rejeita uma página que falhou sem produzir arquivo parcial", async () => {
  server.use(
    http.get(apiBase + "/runs/:id", () => HttpResponse.json(run)),
    http.get(apiBase + "/datasets/:id", () => HttpResponse.json(data)),
    http.get(apiBase + "/runs/:id/series", ({ request }) =>
      new URL(request.url).searchParams.has("cursor")
        ? HttpResponse.json(
            {
              error: {
                message: "Falha na segunda página",
                code: "FAILED",
                details: [],
              },
            },
            { status: 503 },
          )
        : HttpResponse.json({
            items: points.slice(0, 2),
            next_cursor: "page-2",
          }),
    ),
  );
  await expect(loadAnalysisExport(run.id, "csv")).rejects.toThrow(
    "Falha na segunda página",
  );
});
it("rejeita cursor repetido e paginação truncada", async () => {
  server.use(
    http.get(apiBase + "/runs/:id", () => HttpResponse.json(run)),
    http.get(apiBase + "/datasets/:id", () => HttpResponse.json(data)),
    http.get(apiBase + "/runs/:id/series", () =>
      HttpResponse.json({ items: points.slice(0, 2), next_cursor: "repeat" }),
    ),
  );
  await expect(loadAnalysisExport(run.id, "json")).rejects.toThrow(
    "repetiu o cursor",
  );
  expect(() =>
    buildAnalysisExport(run, data, points.slice(0, 2), "json"),
  ).toThrow("incompletas");
});
it("impede misturar dataset, colunas ou ordem das séries", () => {
  expect(() =>
    buildAnalysisExport(
      run,
      { ...data, content_hash: "different" },
      points,
      "csv",
    ),
  ).toThrow("snapshot");
  expect(() =>
    buildAnalysisExport(
      run,
      data,
      points.map((p, i) =>
        i === 1 ? { ...p, values: { average__value: "0" } } : p,
      ),
      "csv",
    ),
  ).toThrow("metadados");
  expect(() =>
    buildAnalysisExport(run, data, [points[0], points[0], points[2]], "json"),
  ).toThrow("metadados");
  expect(() =>
    buildAnalysisExport({ ...run, status: "running" }, data, points, "json"),
  ).toThrow("concluída");
});

it.each(["csv", "json"] as const)(
  "exporta %s da janela persistida e rejeita séries parciais",
  (format) => {
    const windowed = {
      ...run,
      policy: {
        analysis_time_window: JSON.stringify({
          id: "saved-window",
          name: "Janela",
          start_time_ms: points[1].open_time_ms,
          end_time_ms: points[2].open_time_ms,
          first_open_time_ms: points[1].open_time_ms,
          last_open_time_ms: points[2].open_time_ms,
          candle_count: 2,
        }),
      },
    };
    expect(
      buildAnalysisExport(windowed, data, points.slice(1), format).content,
    ).toContain(precise);
    expect(() =>
      buildAnalysisExport(windowed, data, points.slice(2), format),
    ).toThrow("incompletas");
    expect(() =>
      buildAnalysisExport(windowed, data, points.slice(0, 2), format),
    ).toThrow("incompletas");
    expect(() => buildAnalysisExport(windowed, data, points, format)).toThrow(
      "incompletas",
    );
  },
);
