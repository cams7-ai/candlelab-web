import { selectIndicator } from "./helpers/selectIndicator";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { NewRun } from "../components/NewRun";
import { ANALYSIS_ID, analysisParameters } from "../analysis";
import { parameterValue } from "../utils";
import { apiBase } from "../api";
import { runs, session, candles } from "../mocks/fixtures";
import { server } from "./setup";
const label = "indicador_1 · Fechamentos de comparação (JSON)";
const snapshot = JSON.stringify(
  candles.slice(0, 3).map((c) => ({
    open_time_ms: c.open_time_ms,
    close_time_ms: c.close_time_ms,
    close: c.close,
  })),
);
async function form() {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("radio", { name: /Análise de indicadores/ }),
  );
  await selectIndicator("CORRELATION@2");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  const advanced = screen.getByText(
    "Configurações avançadas e fechamentos manuais",
  );
  expect(advanced.closest("details")).not.toHaveAttribute("open");
  expect(screen.getByLabelText(label, { exact: true })).not.toBeVisible();
  await userEvent.click(advanced);
}
it.each(["returns", "prices"])(
  "importa comparação explícita e envia o modo %s com a versão do cálculo",
  async (mode) => {
    let body: unknown;
    server.use(
      http.post(apiBase + "/sessions/:id/analyses", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            ...runs[0],
            id: "correlation",
            kind: "analysis",
            strategy_id: ANALYSIS_ID,
            summary: null,
          },
          { status: 202 },
        );
      }),
    );
    await form();
    const modeInput = screen.getByRole("combobox", {
      name: "indicador_1 · Mode",
    });
    expect(modeInput).toHaveValue("returns");
    if (mode === "prices") await userEvent.selectOptions(modeInput, mode);
    expect(screen.getByLabelText(label, { exact: true }).tagName).toBe(
      "TEXTAREA",
    );
    fireEvent.change(
      screen.getByLabelText("indicador_1 · Período", { exact: true }),
      { target: { value: "2" } },
    );
    fireEvent.change(
      screen.getByLabelText("indicador_1 · Ativo de comparação", {
        exact: true,
      }),
      { target: { value: "BTCUSDT" } },
    );
    await userEvent.upload(
      screen.getByLabelText("Importar " + label, { exact: true }),
      new File([snapshot], "eth.json", { type: "application/json" }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText(label, { exact: true })).toHaveValue(
        snapshot,
      ),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar processamento" }),
    );
    await waitFor(() =>
      expect(body).toEqual({
        indicators: [
          {
            key: "indicador_1",
            indicator_id: "CORRELATION@2",
            parameters: {
              period: 2,
              mode,
              returns_lag: 1,
              comparison_symbol: "BTCUSDT",
              comparison_json: snapshot,
            },
          },
        ],
      }),
    );
  },
);
it("preserva o snapshot anterior após importar JSON inválido", async () => {
  await form();
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value: snapshot },
  });
  await userEvent.upload(
    screen.getByLabelText("Importar " + label, { exact: true }),
    new File(["bad"], "bad.json", { type: "application/json" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("JSON inválido");
  expect(screen.getByLabelText(label, { exact: true })).toHaveValue(snapshot);
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeEnabled();
});
it("bloqueia submissão durante leitura e descarta uma importação ao trocar de modo", async () => {
  await form();
  let finish!: (text: string) => void;
  const file = new File([snapshot], "slow.json", { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  });
  await userEvent.upload(
    screen.getByLabelText("Importar " + label, { exact: true }),
    file,
  );
  expect(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  ).toBeDisabled();
  await userEvent.click(
    screen.getByRole("radio", { name: /Estratégia do catálogo/ }),
  );
  await act(async () => finish(snapshot));
  await userEvent.click(
    screen.getByRole("radio", { name: /Análise de indicadores/ }),
  );
  expect(screen.getByLabelText(label, { exact: true })).toHaveValue("[]");
});
it("resume snapshots no detalhe e PDF sem imprimir a lista e valida o símbolo como texto", () => {
  const run = {
    ...runs[0],
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "corr",
            indicator_id: "RETURN_CORRELATION@1",
            parameters: {
              comparison_symbol: "ETHUSDT",
              comparison_json: snapshot,
            },
          },
        ],
      }),
    },
  };
  expect(analysisParameters(run)).toEqual([
    [
      "corr",
      "RETURN_CORRELATION@1 · comparison_symbol: ETHUSDT · Comparação: 3 observações no snapshot",
    ],
  ]);
  expect(
    parameterValue(" ETHUSDT ", {
      type: "string",
      contentMediaType: "text/plain",
      pattern: "^[A-Z0-9]{2,30}$",
    }),
  ).toBe("ETHUSDT");
  expect(() =>
    parameterValue("ETH/USDT", {
      type: "string",
      contentMediaType: "text/plain",
      pattern: "^[A-Z0-9]{2,30}$",
    }),
  ).toThrow();
  expect(() =>
    parameterValue("[]", {
      type: "string",
      contentMediaType: "application/json",
    }),
  ).toThrow();
});
