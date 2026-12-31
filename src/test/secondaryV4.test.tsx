import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import { server } from "./setup";
import { runs, summary } from "../mocks/fixtures";
import { eventDetails } from "../eventPresentation";
import { buildDetailedEquityCsv } from "../equityExport";
import { FinancialSummary } from "../components/SessionDetail";
import {
  secondaryContract,
  usesPrimaryExecutionClock,
} from "../secondarySignals";
import { loadRunSeries } from "../runSeries";
import type { Run, TradeEvent } from "../types";

const detailed: Run = {
  ...runs[0],
  summary: {
    ...summary,
    final_equity: "1000.1234567890123456789",
    max_drawdown_primary_pct: "0",
  },
  policy: {
    secondary_contract: secondaryContract,
    secondary_equity_interval: "1m",
    secondary_detailed_equity: "equity_secondary",
  },
};
const points = [
  { open_time_ms: Date.UTC(2026, 0, 1), equity: "900.1234567890123456789" },
  {
    open_time_ms: Date.UTC(2026, 0, 1, 0, 1),
    equity: "1000.1234567890123456789",
  },
];

it("mantém os relógios históricos e identifica o novo contrato", () => {
  expect(secondaryContract).toBe("SECONDARY_SIGNALS@4");
  for (const version of ["2", "3", "4"])
    expect(
      usesPrimaryExecutionClock({
        ...runs[0],
        policy: { secondary_contract: `SECONDARY_SIGNALS@${version}` },
      }),
    ).toBe(true);
  expect(
    usesPrimaryExecutionClock({
      ...runs[0],
      policy: { secondary_contract: "SECONDARY_SIGNALS@1" },
    }),
  ).toBe(false);
});

it("exibe a frequência do drawdown sem inventar a métrica nova para históricos", () => {
  const { rerender } = render(
    <FinancialSummary summary={summary} drawdownInterval="1m" />,
  );
  expect(
    screen.getByText("Drawdown máximo (fechamentos de 1m)"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Drawdown nos fechamentos principais"),
  ).not.toBeInTheDocument();
  rerender(
    <FinancialSummary summary={detailed.summary!} drawdownInterval="1m" />,
  );
  expect(
    screen.getByText("Drawdown nos fechamentos principais"),
  ).toBeInTheDocument();
});

it("descreve a liquidação na resolução efetiva sem afirmar fechamento para OPEN", () => {
  const event = {
    kind: "fill",
    side: "SELL",
    reason: "END_LIQUIDATION",
    time_resolution: "OPEN",
  } as TradeEvent;
  const text = eventDetails(event).join(" ");
  expect(text).toContain("Liquidação final");
  expect(text).toContain("Execução na abertura");
  expect(text).not.toContain("fechamento final");
  expect(
    eventDetails({ ...event, time_resolution: "CLOSE" }).join(" "),
  ).toContain("Execução no fechamento");
});

it("exporta a curva detalhada sem arredondar ou reduzir os pontos", () => {
  const csv = buildDetailedEquityCsv(detailed, points);
  expect(csv).toContain("900.1234567890123456789");
  expect(csv).toContain("2026-01-01T00:00:59.999Z");
  expect(csv.split("\r\n")).toHaveLength(4);
  expect(() =>
    buildDetailedEquityCsv(detailed, [
      points[0],
      { ...points[1], open_time_ms: points[1].open_time_ms + 60000 },
    ]),
  ).toThrow(/incompleta/);
  expect(() => buildDetailedEquityCsv(detailed, points.slice(0, 1))).toThrow(
    /diverge/,
  );
});

it("carrega todas as páginas da série detalhada sem substituir pela curva horária", async () => {
  const requests: string[] = [];
  server.use(
    http.get(apiBase + "/runs/:id/series", ({ request }) => {
      const url = new URL(request.url);
      requests.push(url.searchParams.get("kind")!);
      return HttpResponse.json(
        url.searchParams.has("cursor")
          ? { items: [points[1]], next_cursor: null }
          : { items: [points[0]], next_cursor: "second" },
      );
    }),
  );
  expect(await loadRunSeries(detailed.id, "equity_secondary")).toEqual(points);
  expect(requests).toEqual(["equity_secondary", "equity_secondary"]);
});
