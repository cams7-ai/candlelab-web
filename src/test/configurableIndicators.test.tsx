import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiBase } from "../api";
import { NewRun } from "../components/NewRun";
import { runs, session } from "../mocks/fixtures";
import { selectIndicator } from "./helpers/selectIndicator";
import { server } from "./setup";

it.each([
  ["EMA@3", { initialization: "sma_seed" }, { Inicialização: "sma_seed" }],
  ["MACD@3", { initialization: "sma_seed" }, { Inicialização: "sma_seed" }],
  [
    "DONCHIAN@3",
    { window: "previous_candles" },
    { "Janela de cálculo": "previous_candles" },
  ],
  [
    "TECHNICAL_RATINGS@3",
    { group: "mas", ma_rules: "unshifted_cloud" },
    {
      "Grupo de componentes": "mas",
      "Regra da nuvem Ichimoku": "unshifted_cloud",
    },
  ],
  [
    "ANCHORED_VWAP@3",
    { anchor: "dataset_period", period_days: 2 },
    { "Reinício do cálculo": "dataset_period" },
  ],
] as const)(
  "envia as opções explícitas de %s",
  async (identifier, parameters, choices) => {
    let body: unknown;
    server.use(
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { ...runs[0], id: "configured", kind: "analysis" },
          { status: 202 },
        );
      }),
    );
    render(<NewRun id={session.id} navigate={vi.fn()} />);
    await userEvent.click(
      await screen.findByRole("radio", { name: /Análise de indicadores/ }),
    );
    await selectIndicator(identifier);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    for (const [label, value] of Object.entries(choices)) {
      await userEvent.selectOptions(
        screen.getByRole("combobox", { name: `indicador_1 · ${label}` }),
        value,
      );
    }
    if (identifier === "ANCHORED_VWAP@3") {
      fireEvent.change(
        screen.getByLabelText("indicador_1 · Duração do período (dias)", {
          exact: true,
        }),
        { target: { value: "2" } },
      );
    }
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    );
    await waitFor(() =>
      expect(body).toMatchObject({
        indicators: [{ indicator_id: identifier, parameters }],
      }),
    );
  },
);
