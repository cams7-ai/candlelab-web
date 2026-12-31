import { selectRunStrategy } from "./helpers/selectRunStrategy";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { NewRun } from "../components/NewRun";
import { SessionDetail } from "../components/SessionDetail";
import { apiBase } from "../api";
import { candles, runs, strategies } from "../mocks/fixtures";
import { parameterValue } from "../utils";
import { server } from "./setup";
import { tutorialCatalog } from "../mocks/tutorialCatalog";

vi.mock("../components/Chart", () => ({ Chart: () => <div /> }));

it("publica componentes reutilizáveis e preserva as 18 estratégias do tutorial e quatro legadas", () => {
  expect(strategies).toHaveLength(56);
  expect(strategies.filter((s) => s.id.endsWith("@1"))).toHaveLength(50);
  expect(strategies.filter((s) => s.category === "individual")).toHaveLength(
    45,
  );
  expect(strategies.filter((s) => s.category === "combination")).toHaveLength(
    7,
  );
});

it("rejeita JSON auxiliar inválido, vazio e limites numéricos novos", () => {
  const schema = {
    type: "string" as const,
    contentMediaType: "application/json",
  };
  expect(() => parameterValue("{", schema)).toThrow("JSON inválido");
  expect(() => parameterValue("[]", schema)).toThrow("não vazia");
  expect(parameterValue('[{"probability":"0.6"}]', schema)).toBe(
    '[{"probability":"0.6"}]',
  );
  expect(() =>
    parameterValue("101", { type: "string", "x-max": "100" }),
  ).toThrow("limites");
});

it("importa e envia previsões preservando os decimais", async () => {
  let sent:
    | { parameters: { auxiliary_json: string }; strategy_id: string }
    | undefined;
  const navigate = vi.fn();
  server.use(
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      sent = (await request.json()) as typeof sent;
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  render(<NewRun id="demo-session" navigate={navigate} />);
  await selectRunStrategy("MACHINE_LEARNING@1");
  expect(screen.getByText(/Dados auxiliares obrigatórios/)).toHaveTextContent(
    "trained_until_ms",
  );
  const raw = JSON.stringify(
    candles.map((c) => ({
      open_time_ms: c.open_time_ms,
      probability: "0.700000000001",
      trained_until_ms: 0,
      model_id: "validated-model",
    })),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  await userEvent.click(screen.getByRole("button", { name: "Enviar JSON" }));
  const file = new File([raw], "predictions.json", {
    type: "application/json",
  });
  Object.defineProperty(file, "text", { value: async () => raw });
  await userEvent.upload(
    screen.getByLabelText("Arquivo de observações JSON"),
    file,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Selecionar fonte" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Iniciar processamento/ }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(sent?.strategy_id).toBe("MACHINE_LEARNING@1");
  expect(sent?.parameters.auxiliary_json).toBe(raw);
  expect(sent).toHaveProperty("auxiliary_filename", "predictions.json");
});

it("preserva o editor JSON em catálogos históricos e mostra erro de conteúdo inválido", async () => {
  server.use(
    http.get(apiBase + "/strategies", () =>
      HttpResponse.json({
        items: [
          ...strategies.filter((s) => s.id !== "MOMENTUM_RANKING@2"),
          tutorialCatalog.find((s) => s.id === "MOMENTUM_RANKING@1")!,
        ],
        aliases: [],
        next_cursor: null,
      }),
    ),
  );
  render(<NewRun id="demo-session" navigate={vi.fn()} />);
  await selectRunStrategy("MOMENTUM_RANKING@1");
  const file = new File(
    ['[{"open_time_ms":1787097600000,"bid":"100"}]'],
    "aux.json",
    { type: "application/json" },
  );
  Object.defineProperty(file, "text", {
    value: async () => '[{"open_time_ms":1787097600000,"bid":"100"}]',
  });
  await userEvent.upload(
    screen.getByLabelText("Importar dados auxiliares JSON"),
    file,
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Dados auxiliares JSON")).toHaveValue(
      '[{"open_time_ms":1787097600000,"bid":"100"}]',
    ),
  );
  expect(screen.getByText("Arquivo carregado: aux.json")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Dados auxiliares JSON"), {
    target: { value: "{" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: /Iniciar processamento/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("JSON inválido");
  await selectRunStrategy("DCA@1");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  await selectRunStrategy("MOMENTUM_RANKING@1");
  expect(
    screen.queryByText("Arquivo carregado: aux.json"),
  ).not.toBeInTheDocument();
  expect(
    (
      screen.getByLabelText(
        "Importar dados auxiliares JSON",
      ) as HTMLInputElement
    ).files,
  ).toHaveLength(0);
});

it("persiste o nome do arquivo importado e o exibe ao reabrir o detalhe", async () => {
  const navigate = vi.fn();
  const view = render(<NewRun id="demo-session" navigate={navigate} />);
  await selectRunStrategy("ARBITRAGE@1");
  const raw = JSON.stringify(
    candles.map((candle) => ({
      open_time_ms: candle.open_time_ms,
      bid: "100",
      ask: "101",
      bid_b: "102",
      ask_b: "103",
      capacity_base: "1",
    })),
  );
  const file = new File([raw], "arbitragem-btc.json", {
    type: "application/json",
  });
  Object.defineProperty(file, "text", { value: async () => raw });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
  await userEvent.click(screen.getByRole("button", { name: "Enviar JSON" }));
  await userEvent.upload(
    screen.getByLabelText("Arquivo de observações JSON"),
    file,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Selecionar fonte" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Iniciar processamento/ }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  const runId = new URL(
    navigate.mock.calls[0][0],
    "http://localhost",
  ).searchParams.get("run");
  view.unmount();
  const detail = render(
    <SessionDetail id="demo-session" runId={runId} navigate={vi.fn()} />,
  );
  await userEvent.click(
    await screen.findByRole(
      "button",
      {
        name: `Ver detalhes do processamento ${runId}`,
      },
      { timeout: 4000 },
    ),
  );
  expect(await screen.findByText("arbitragem-btc.json")).toBeInTheDocument();
  expect(screen.getByText("Arquivo auxiliar JSON")).toBeInTheDocument();
  expect(
    screen.getByText(`${candles.length} observações importadas`),
  ).toBeInTheDocument();
  detail.unmount();
  render(<SessionDetail id="demo-session" runId={runId} navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole(
      "button",
      {
        name: `Ver detalhes do processamento ${runId}`,
      },
      { timeout: 4000 },
    ),
  );
  expect(await screen.findByText("arbitragem-btc.json")).toBeInTheDocument();
}, 10000);
