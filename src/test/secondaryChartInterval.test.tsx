import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { createChart } from "lightweight-charts";
import SecondaryChart from "../components/SecondaryChart";
import { ChartNavigation } from "../chartNavigation";
import { apiBase } from "../api";
import { dataset, candles } from "../mocks/fixtures";
import { server } from "./setup";

vi.mock("lightweight-charts", async (original) => ({
  ...(await original<typeof import("lightweight-charts")>()),
  createChart: vi.fn(),
}));
afterEach(() => vi.unstubAllGlobals());

it("rejeita uma fonte com intervalo diferente do processamento sem agregar ou escolher alternativa", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const start = Date.UTC(2026, 10, 11, 13);
  const main = {
    ...dataset,
    interval: "1h",
    first_open_time_ms: start,
    last_open_time_ms: start,
  };
  const source = { ...main, id: "source-wrong-interval", interval: "1m" };
  const rows = Array.from({ length: 60 }, (_, i) => ({
    ...candles[0],
    open_time_ms: start + i * 60000,
    close_time_ms: start + (i + 1) * 60000 - 1,
  }));
  server.use(
    http.get(apiBase + `/datasets/${source.id}`, () =>
      HttpResponse.json(source),
    ),
    http.get(apiBase + `/datasets/${source.id}/candles`, () =>
      HttpResponse.json({ items: rows, next_cursor: null }),
    ),
  );
  render(
    <SecondaryChart
      datasetId={source.id}
      interval="5m"
      main={main}
      events={[]}
      showSignals
      showFills
      navigation={new ChartNavigation()}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Dados auxiliares incompatíveis",
  );
  expect(createChart).not.toHaveBeenCalled();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});
