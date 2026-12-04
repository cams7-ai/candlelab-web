import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SeasonalityTables } from "../components/SeasonalityTables";
import {
  calendarMonths,
  calendarMetrics,
  calendarOutput,
  calendarSeriesKeys,
} from "../seasonality";
import { runs } from "../mocks/fixtures";
import type { Run, Indicator } from "../types";
function fixture() {
  const values = Object.fromEntries(
    calendarMonths.flatMap((_, i) =>
      calendarMetrics.map((metric) => [
        `ano__${calendarOutput(i + 1, metric)}`,
        metric === "sample_count" ? "0" : null,
      ]),
    ),
  );
  values.ano__m01_mean_return_pct = "1.123456789012345678901234567890";
  const run: Run = {
    ...runs[0],
    kind: "analysis",
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "ano",
            indicator_id: "SEASONALITY_CALENDAR@1",
            parameters: {},
          },
        ],
      }),
    },
    series_metadata: Object.fromEntries(
      Object.keys(values).map((key) => [
        key,
        {
          label: key,
          unit: key.endsWith("sample_count") ? "count" : "percent",
          pane: "ano",
          style: "line",
        },
      ]),
    ),
  };
  const points: Indicator[] = [{ open_time_ms: 60000, values }];
  return { run, points };
}
it("exibe os 12 meses usando as strings da última observação, sem arredondar ou depender do zoom", () => {
  const { run, points } = fixture();
  render(
    <SeasonalityTables
      run={run}
      points={[{ ...points[0], open_time_ms: 0, values: {} }, ...points]}
    />,
  );
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("row")).toHaveLength(13);
  for (const month of calendarMonths)
    expect(
      within(table).getByRole("rowheader", { name: month }),
    ).toBeInTheDocument();
  const january = within(table)
    .getByRole("rowheader", { name: "Janeiro" })
    .closest("tr")!;
  expect(
    within(january).getByText("1,123456789012345678901234567890"),
  ).toBeInTheDocument();
  expect(within(january).getByText("0")).toBeInTheDocument();
  expect(within(january).getByText("Indisponível")).toBeInTheDocument();
});
it("distingue saída não selecionada de estatística nula", () => {
  const { run, points } = fixture();
  delete run.series_metadata!.ano__m01_sample_count;
  render(<SeasonalityTables run={run} points={points} />);
  const january = screen
    .getByRole("rowheader", { name: "Janeiro" })
    .closest("tr")!;
  expect(within(january).getByText("Não selecionado")).toBeInTheDocument();
  expect(within(january).getByText("Indisponível")).toBeInTheDocument();
});
it("preserva as análises antigas e ignora snapshots inválidos", () => {
  const { run, points } = fixture();
  expect(calendarSeriesKeys(run).size).toBe(36);
  const old = {
    ...run,
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "ano",
            indicator_id: "SEASONALITY_MONTH@1",
            parameters: { month: 1 },
          },
        ],
      }),
    },
  };
  expect(calendarSeriesKeys(old).size).toBe(0);
  const { container, rerender } = render(
    <SeasonalityTables run={old} points={points} />,
  );
  expect(container).toBeEmptyDOMElement();
  rerender(
    <SeasonalityTables
      run={{ ...run, parameters: { indicators_json: "{" } }}
      points={points}
    />,
  );
  expect(container).toBeEmptyDOMElement();
});
