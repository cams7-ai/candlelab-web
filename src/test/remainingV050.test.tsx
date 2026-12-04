import { selectIndicator } from "./helpers/selectIndicator";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { NewRun } from "../components/NewRun";
import { RatingsTimeframesTable } from "../components/RatingsTimeframesTable";
import { priceTargetMock } from "../priceTargetMock";
import { session, dataset, runs } from "../mocks/fixtures";
import { server } from "./setup";
import { apiBase } from "../api";

it("envia mock explicitamente fictício e preserva publicação, moeda e horizonte", async () => {
  let body:
    | { indicators: { parameters: Record<string, string> }[] }
    | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
      body = (await request.json()) as typeof body;
      return HttpResponse.json(
        { ...runs[0], kind: "analysis" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator("ANALYST_PRICE_TARGET@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Usar mock fictício de Price Target/ }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("MOCK ativo");
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() =>
    expect(body?.indicators[0].parameters.source).toMatch(/^MOCK_PRICE_TARGET/),
  );
  const row = JSON.parse(body!.indicators[0].parameters.snapshot_json)[0];
  expect(row).toMatchObject({
    symbol: dataset.symbol,
    currency: "USDT",
    provider: "MOCK — três analistas fictícios",
    published_at_ms: dataset.first_open_time_ms,
  });
  expect(row.horizon_end_ms).toBeGreaterThan(dataset.last_open_time_ms);
  expect(JSON.parse(priceTargetMock(dataset).snapshot_json)[0]).toEqual(row);
});

it("mostra os grupos por timeframe e identifica aquecimento e fechamento confirmado", () => {
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "mtf",
            indicator_id: "TECHNICAL_RATINGS_MTF@1",
            parameters: { timeframes_json: '["1h","4h"]' },
          },
        ],
      }),
    },
  };
  render(
    <RatingsTimeframesTable
      run={run}
      points={[
        {
          open_time_ms: dataset.last_open_time_ms,
          values: {
            mtf__tf_1h_rating: "0.25",
            mtf__tf_1h_ma_rating: "0.5",
            mtf__tf_1h_oscillator_rating: "0",
            mtf__tf_1h_closed_at_ms: String(dataset.last_open_time_ms),
            mtf__tf_4h_rating: null,
          },
        },
      ]}
    />,
  );
  expect(screen.getByRole("table")).toHaveTextContent("1h");
  expect(screen.getByRole("table")).toHaveTextContent("4h");
  expect(screen.getAllByText("Indisponível")).toHaveLength(4);
  expect(screen.getByText(/Somente candles UTC completos/)).toBeInTheDocument();
});

it("permite iniciar trimestres com motor nativo sem marcar contrato comum", async () => {
  const navigate = vi.fn();
  let body: Record<string, unknown> | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/quarterly-runs", async ({ request }) => {
      body = (await request.json()) as typeof body;
      return HttpResponse.json({ items: [] }, { status: 202 });
    }),
  );
  render(<NewRun id={session.id} navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Criar sessões trimestrais independentes",
    }),
  );
  expect(
    screen.getByRole("checkbox", {
      name: "Usar contrato comum de execução Spot",
    }),
  ).not.toBeChecked();
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(body).toHaveProperty("strategy_id"));
  expect(body).not.toHaveProperty("execution");
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/sessions"),
  );
});
