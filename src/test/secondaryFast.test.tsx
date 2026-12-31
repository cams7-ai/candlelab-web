import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase, type RunRequest } from "../api";
import { NewRun } from "../components/NewRun";
import { ExecutionSettings } from "../components/ExecutionSettings";
import { defaultExecution } from "../execution";
import { dataset, runs, session, strategies } from "../mocks/fixtures";
import { server } from "./setup";
import { matchesRunConfiguration } from "../runConfiguration";
import {
  defaultSecondaryFilters,
  fastSecondaryContract,
  parseSecondarySignals,
  secondaryContractFor,
  secondaryParameterEntries,
  usesFastSecondaryExecutionClock,
  usesPrimaryExecutionClock,
} from "../secondarySignals";

const main = { ...dataset, interval: "1h" };
const source = { ...dataset, id: "fast-source", interval: "5m" };
const config = {
  ...defaultSecondaryFilters,
  dataset_id: source.id,
  interval: "5m" as const,
};
const fast = { ...config, execute_on_secondary: true };

it("seleciona contratos distintos e rejeita opções rápidas inválidas", () => {
  expect(secondaryContractFor(config)).toBe("SECONDARY_SIGNALS@4");
  expect(secondaryContractFor({ ...config, execute_on_secondary: false })).toBe(
    "SECONDARY_SIGNALS@4",
  );
  expect(secondaryContractFor(fast)).toBe(fastSecondaryContract);
  expect(parseSecondarySignals(JSON.stringify(fast))).toEqual(fast);
  expect(
    parseSecondarySignals(
      JSON.stringify({ ...fast, execute_on_secondary: "true" }),
    ),
  ).toBeUndefined();
});

function setupForm() {
  let sent: RunRequest | undefined;
  server.use(
    http.get(apiBase + `/datasets/${dataset.id}`, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + `/datasets/${dataset.id}/visual-sources`, () =>
      HttpResponse.json({ items: [source], next_cursor: null }),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.post(apiBase + `/sessions/${session.id}/runs`, async ({ request }) => {
      sent = (await request.json()) as RunRequest;
      return HttpResponse.json(
        { ...runs[0], id: "new-clock" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  return () => sent;
}

async function enableSecondary() {
  const enabled = await screen.findByRole("checkbox", {
    name: "Processar sinais nos candles secundários",
  });
  await waitFor(() => expect(enabled).toBeEnabled());
  await userEvent.click(enabled);
  return screen.getByRole("checkbox", {
    name: "Executar na próxima abertura secundária (reação rápida)",
  });
}

it("mantém reação rápida desmarcada e permite ativar por processamento", async () => {
  const sent = setupForm();
  const toggle = await enableSecondary();
  expect(toggle).not.toBeChecked();
  await userEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.getByText(/Reação rápida ativada/)).toHaveTextContent(
    "abertura secundária seguinte",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(sent()?.secondary_signals).toEqual(fast));
});

it("desmarcar a opção remove o parâmetro do pedido e restaura o modo principal", async () => {
  const sent = setupForm();
  const toggle = await enableSecondary();
  await userEvent.click(toggle);
  await userEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(screen.queryByText(/Reação rápida ativada/)).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(sent()?.secondary_signals).toEqual(config));
  expect(sent()?.secondary_signals).not.toHaveProperty("execute_on_secondary");
});

it("não reutiliza processamento com outro relógio e identifica o modo nos detalhes", () => {
  const strategy = strategies[0];
  const body = {
    strategy_id: strategy.id,
    parameters: strategy.defaults,
    secondary_signals: fast,
  };
  const run = {
    ...runs[0],
    session_id: session.id,
    strategy_id: strategy.id,
    parameters: strategy.defaults,
    dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
    policy: {
      secondary_contract: fastSecondaryContract,
      secondary_signals: JSON.stringify(fast),
      secondary_dataset_id: source.id,
      secondary_interval: "5m",
      secondary_execution_interval: "5m",
    },
  };
  expect(
    matchesRunConfiguration(run, body, session, dataset, strategies, []),
  ).toBe(true);
  expect(
    matchesRunConfiguration(
      run,
      { ...body, secondary_signals: config },
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
  expect(
    matchesRunConfiguration(
      {
        ...run,
        policy: { ...run.policy, secondary_contract: "SECONDARY_SIGNALS@4" },
      },
      body,
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
  expect(usesFastSecondaryExecutionClock(run)).toBe(true);
  expect(usesPrimaryExecutionClock(run)).toBe(false);
  expect(secondaryParameterEntries(run)).toContainEqual([
    "Intervalo das execuções",
    "5m · Próxima abertura secundária (reação rápida)",
  ]);
});

it("exibe o relógio secundário na liquidação comum e trimestral", () => {
  render(
    <ExecutionSettings
      value={defaultExecution}
      onChange={vi.fn()}
      quarterly
      onQuarterly={vi.fn()}
      disabled={false}
      symbol="BTCUSDT"
      secondaryEnabled
      secondaryFast
    />,
  );
  expect(
    screen.getByRole("option", {
      name: "Liquidar na última abertura secundária",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Cria uma sessão por trimestre observado/),
  ).toHaveTextContent("última abertura secundária de cada trimestre");
  expect(
    screen.getByLabelText("Dataset de intrabarras de execução"),
  ).toBeDisabled();
});
