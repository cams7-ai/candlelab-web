import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import { loadChartSeries, loadRunSeries } from "../runSeries";
import { server } from "./setup";

const precise = "1234567890.123456789012345678901234567890";
const points = [
  { open_time_ms: 2, values: { value: precise } },
  { open_time_ms: 1, values: { value: null } },
  { open_time_ms: 2, values: { value: "0" } },
];

function paginatedSeries() {
  const requests: URL[] = [];
  server.use(
    http.get(apiBase + "/runs/:id/series", ({ request, params }) => {
      expect(params.id).toBe("run/with space");
      const url = new URL(request.url);
      requests.push(url);
      const items =
        url.searchParams.get("kind") === "equity"
          ? points.map((p) => ({ open_time_ms: p.open_time_ms, equity: "100" }))
          : points;
      return HttpResponse.json(
        url.searchParams.has("cursor")
          ? { items: items.slice(1), next_cursor: null }
          : { items: items.slice(0, 1), next_cursor: "next" },
      );
    }),
  );
  return requests;
}

it("preserva ordem, duplicatas, nulls e decimais para validar a exportação", async () => {
  const requests = paginatedSeries();
  expect(await loadRunSeries("run/with space", "indicators")).toEqual(points);
  expect(requests).toHaveLength(2);
  expect(
    requests.every((url) => url.searchParams.get("limit") === "1000"),
  ).toBe(true);
});

it("ordena as séries do gráfico e conserva o último registro de cada timestamp", async () => {
  paginatedSeries();
  const result = await loadChartSeries(
    "run/with space",
    new AbortController().signal,
  );
  expect(result.runId).toBe("run/with space");
  expect(result.indicators).toEqual([points[1], points[2]]);
  expect(result.equity.map((p) => p.open_time_ms)).toEqual([1, 2]);
  expect(points[0].values.value).toBe(precise);
});

it("deduplica eventos por id sem eliminar operações distintas no mesmo candle", async () => {
  const buy = { id: "buy", open_time_ms: 1, seq: 1 };
  const sell = { id: "sell", open_time_ms: 1, seq: 2 };
  server.use(
    http.get(apiBase + "/runs/:id/series", () =>
      HttpResponse.json({ items: [buy, sell, buy], next_cursor: null }),
    ),
  );
  expect(await loadRunSeries("run", "events")).toEqual([buy, sell]);
});

it("respeita o cancelamento antes de buscar séries", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    loadRunSeries("run", "indicators", controller.signal),
  ).rejects.toMatchObject({ name: "AbortError" });
});
