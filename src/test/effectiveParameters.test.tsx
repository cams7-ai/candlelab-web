import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { AnalysisEffectiveParameters } from "../components/AnalysisEffectiveParameters";
import { apiBase } from "../api";
import { runs } from "../mocks/fixtures";
import { server } from "./setup";

function analysisRun() {
  return {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "indicador_1",
            indicator_id: "BREADTH_LINE@1",
            parameters: {
              source: "observacoes-externas.json",
              snapshot_json: JSON.stringify([{ secret: "raw-snapshot" }, {}]),
              universe_json: '["BTCUSDT","ETHUSDT"]',
            },
            outputs: ["advances", "declines"],
          },
        ],
      }),
    },
  };
}

it("separa indicador, fonte, observações e ativos sem expor o snapshot bruto", async () => {
  render(<AnalysisEffectiveParameters run={analysisRun()} />);
  await screen.findByRole("heading", { name: "Linha A/D multiativos" });
  const section = screen.getByRole("region", {
    name: "Parâmetros de indicador_1",
  });
  expect(section).toHaveTextContent("BREADTH_LINE@1");
  expect(section).toHaveTextContent("observacoes-externas.json");
  expect(section).toHaveTextContent("2 observações importadas");
  expect(section).not.toHaveTextContent("raw-snapshot");
  expect(within(section).getByText("BTCUSDT").tagName).toBe("LI");
  expect(within(section).getByText("ETHUSDT").tagName).toBe("LI");
  expect(section).toHaveTextContent("Saídas selecionadas");
  expect(within(section).getByText("advances").tagName).toBe("LI");
});

it("preserva os parâmetros salvos quando o catálogo está indisponível", async () => {
  server.use(
    http.get(apiBase + "/indicators", () => HttpResponse.json({ items: [] })),
  );
  const run = analysisRun();
  const original = structuredClone(run);
  render(<AnalysisEffectiveParameters run={run} />);
  expect(
    await screen.findByRole("heading", { name: "BREADTH_LINE@1" }),
  ).toBeVisible();
  expect(screen.getByText("BTCUSDT")).toBeVisible();
  expect(run).toEqual(original);
});
