import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { analysisParameters, analysisSelections } from "../analysis";
import { reportScene } from "../reportScene";
import { RatingsTimeframesTable } from "../components/RatingsTimeframesTable";
import { ExecutionSettings } from "../components/ExecutionSettings";
import { defaultExecution } from "../execution";
import { dataset, runs, candles } from "../mocks/fixtures";
import { apiBase } from "../api";
import { server } from "./setup";

it("isola entradas corrompidas do snapshot sem descartar estudos válidos", () => {
  const valid = {
    key: "average",
    indicator_id: "SMA@1",
    parameters: { period: 2 },
    outputs: ["value"],
  };
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          null,
          valid,
          { key: "bad", indicator_id: "SMA@1", parameters: [] },
        ],
      }),
    },
  };
  expect(analysisSelections(run)).toEqual([valid]);
  expect(analysisParameters(run)).toEqual([
    ["average", "SMA@1 · period: 2 · Saídas: value"],
  ]);
  expect(() => reportScene(candles, [], run)).not.toThrow();
  for (const raw of ["{", "null", '{"indicators":{}}']) {
    const invalid = { ...run, parameters: { indicators_json: raw } };
    expect(analysisSelections(invalid)).toEqual([]);
    expect(() => reportScene(candles, [], invalid)).not.toThrow();
  }
});

it("tolera lista de timeframes corrompida sem falhar ao renderizar o detalhe", () => {
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "mtf",
            indicator_id: "TECHNICAL_RATINGS_MTF@1",
            parameters: { timeframes_json: '{"1h":true}' },
          },
        ],
      }),
    },
  };
  expect(() =>
    render(
      <RatingsTimeframesTable
        run={run}
        points={[{ open_time_ms: 0, values: {} }]}
      />,
    ),
  ).not.toThrow();
  expect(screen.getByRole("table")).toBeInTheDocument();
});

it("encontra intrabarras na segunda página e envia o vínculo selecionado", async () => {
  const onChange = vi.fn(),
    pages: string[] = [];
  server.use(
    http.get(apiBase + "/datasets", ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      pages.push(cursor ?? "first");
      return HttpResponse.json(
        cursor
          ? {
              items: [
                {
                  ...dataset,
                  id: "minute-source",
                  name: "Fonte de minutos",
                  interval: "1m",
                },
              ],
              next_cursor: null,
            }
          : { items: [{ ...dataset, interval: "1h" }], next_cursor: "second" },
      );
    }),
  );
  render(
    <ExecutionSettings
      value={defaultExecution}
      onChange={onChange}
      quarterly={false}
      onQuarterly={vi.fn()}
      disabled={false}
      symbol={dataset.symbol}
    />,
  );
  await screen.findByRole("option", { name: /Fonte de minutos/ });
  await userEvent.selectOptions(
    screen.getByLabelText("Dataset de intrabarras de execução"),
    "minute-source",
  );
  expect(pages).toEqual(["first", "second"]);
  expect(onChange).toHaveBeenCalledWith({
    ...defaultExecution,
    intrabar_dataset_id: "minute-source",
  });
});
