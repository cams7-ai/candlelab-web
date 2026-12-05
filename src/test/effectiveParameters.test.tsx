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
  expect(section).toHaveTextContent("Séries exibidas");
  expect(within(section).getByText("advances").tagName).toBe("LI");
});

it("exibe todas as séries do resultado quando outputs não foi salvo", async () => {
  server.use(
    http.get(apiBase + "/indicators", () => HttpResponse.json({ items: [] })),
  );
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "indicador_1",
            indicator_id: "AROON@1",
            parameters: { period: 25 },
          },
        ],
      }),
    },
    series_metadata: Object.fromEntries(
      ["up", "down", "oscillator"].map((output) => [
        `indicador_1__${output}`,
        {
          label: output,
          unit: "index",
          pane: "indicador_1",
          style: "line" as const,
        },
      ]),
    ),
  };
  const original = structuredClone(run);
  render(<AnalysisEffectiveParameters run={run} />);
  const section = screen.getByRole("region", {
    name: "Parâmetros de indicador_1",
  });
  expect(within(section).getByText("Séries exibidas")).toBeVisible();
  expect(
    within(section)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["up", "down", "oscillator"]);
  expect(run).toEqual(original);
});

it("usa as saídas do catálogo quando não há seleção nem metadados salvos", async () => {
  const run = analysisRun();
  const snapshot = JSON.parse(run.parameters.indicators_json);
  delete snapshot.indicators[0].outputs;
  run.parameters.indicators_json = JSON.stringify(snapshot);
  run.series_metadata = {};
  render(<AnalysisEffectiveParameters run={run} />);
  await screen.findByRole("heading", { name: "Linha A/D multiativos" });
  expect(screen.getByText("Séries exibidas")).toBeVisible();
  expect(screen.getByText("advances")).toBeVisible();
  expect(screen.getByText("declines")).toBeVisible();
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

it("identifica a fonte auxiliar de 1m nos parâmetros efetivos do perfil", async () => {
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "perfil",
            indicator_id: "PRIOR_DAY_VOLUME_PROFILE@1",
            parameters: { bins: 24, value_area_fraction: "0.7" },
          },
        ],
      }),
    },
    policy: {
      analysis_sources: JSON.stringify({
        perfil: {
          BTCUSDT: {
            id: "minute-source",
            symbol: "BTCUSDT",
            interval: "1m",
            content_hash: "minute-hash",
          },
        },
      }),
    },
  };
  render(<AnalysisEffectiveParameters run={run} />);
  expect(screen.getByText("Fonte de cálculo")).toBeVisible();
  expect(screen.getByText("BTCUSDT · 1m · minute-source")).toBeVisible();
});

it("exibe o período congelado mesmo sem consultar a janela original", async () => {
  const run = analysisRun();
  render(
    <AnalysisEffectiveParameters
      run={{
        ...run,
        policy: {
          ...run.policy,
          analysis_time_window: JSON.stringify({
            id: "saved",
            name: "Últimas seis horas",
            start_time_ms: 3600000,
            end_time_ms: 21600000,
            first_open_time_ms: 3600000,
            last_open_time_ms: 21600000,
            candle_count: 6,
          }),
        },
      }}
    />,
  );
  const section = await screen.findByRole("region", {
    name: "Janela processada",
  });
  expect(section).toHaveTextContent("Últimas seis horas");
  expect(section).toHaveTextContent("Candles processados6");
});
