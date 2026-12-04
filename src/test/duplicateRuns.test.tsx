import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { apiBase } from "../api";
import { NewRun } from "../components/NewRun";
import { dataset, runs, session, strategies } from "../mocks/fixtures";
import { matchesRunConfiguration } from "../runConfiguration";
import { defaultExecution } from "../execution";
import { server } from "./setup";
import type { StrategyCombination } from "../types";

const strategy = strategies[0];
const parameters = strategy.defaults;
const existing = {
  ...runs[0],
  id: "existing-run",
  session_id: session.id,
  strategy_id: strategy.id,
  parameters,
  dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
};
const body = { strategy_id: strategy.id, parameters };
const match = (run = existing, request = body) =>
  matchesRunConfiguration(run, request, session, dataset, strategies, []);
function setup(items = [existing]) {
  server.use(
    http.get(apiBase + "/strategies", () =>
      HttpResponse.json({ items: [strategy] }),
    ),
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
  );
}
async function start() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Iniciar processamento" }),
  );
}

it("encontra configuração em outra página e abre o existente sem cadastrar", async () => {
  setup();
  const post = vi.fn(() => HttpResponse.json(existing, { status: 202 }));
  server.use(
    http.get(apiBase + "/sessions/:id/runs", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.has("cursor")
          ? { items: [existing], next_cursor: null }
          : { items: [], next_cursor: "page-2" },
      ),
    ),
    http.post(apiBase + "/sessions/:id/runs", post),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await start();
  const dialog = within(
    await screen.findByRole("dialog", { name: "Configuração já processada" }),
  );
  expect(dialog.getByRole("button", { name: "Abrir existente" })).toHaveFocus();
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(
    dialog.getByRole("button", { name: "Abrir existente" }),
  );
  expect(navigate).toHaveBeenCalledWith(
    `/sessions/${session.id}?run=existing-run`,
  );
  expect(post).not.toHaveBeenCalled();
});

it("repetição exige confirmação e reutiliza a chave após falha de rede", async () => {
  setup();
  const keys: (string | null)[] = [];
  server.use(
    http.post(apiBase + "/sessions/:id/runs", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return keys.length === 1
        ? HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Falha temporária",
                details: null,
              },
            },
            { status: 503 },
          )
        : HttpResponse.json({ ...existing, id: "repeat-run" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  await start();
  await screen.findByRole("dialog", { name: "Configuração já processada" });
  expect(keys).toHaveLength(0);
  await userEvent.click(
    screen.getByRole("button", { name: "Executar novamente" }),
  );
  await waitFor(() =>
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent(
      "Falha temporária",
    ),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Executar novamente" }),
  );
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith(
      `/sessions/${session.id}?run=repeat-run`,
    ),
  );
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

it("dois envios simultâneos e uma nova tentativa usam um único cadastro lógico", async () => {
  setup([]);
  const keys: (string | null)[] = [];
  server.use(
    http.post(apiBase + "/sessions/:id/runs", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return keys.length === 1
        ? HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Falha temporária",
                details: null,
              },
            },
            { status: 503 },
          )
        : HttpResponse.json({ ...existing, id: "new-run" }, { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  const button = await screen.findByRole("button", {
    name: "Iniciar processamento",
  });
  const form = button.closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await screen.findByRole("alert");
  expect(keys).toHaveLength(1);
  await start();
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

it("cancelar a confirmação não cria execução", async () => {
  setup();
  const post = vi.fn();
  server.use(http.post(apiBase + "/sessions/:id/runs", post));
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await start();
  const dialog = await screen.findByRole("dialog", {
    name: "Configuração já processada",
  });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(
    screen.queryByRole("dialog", { name: "Configuração já processada" }),
  ).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it("compara parâmetros sem arredondar decimais e distingue dados e execução", () => {
  expect(match()).toBe(true);
  expect(
    match({
      ...existing,
      parameters: Object.fromEntries(Object.entries(parameters).reverse()),
    }),
  ).toBe(true);
  expect(
    match({ ...existing, parameters: { ...parameters, short_window: 10 } }),
  ).toBe(false);
  expect(match({ ...existing, session_id: "another-session" })).toBe(false);
  expect(
    match({
      ...existing,
      dataset_snapshot: { id: dataset.id, content_hash: "changed" },
    }),
  ).toBe(false);
  expect(match({ ...existing, auxiliary_filename: "another.json" })).toBe(
    false,
  );
  expect(
    match({ ...existing, policy: { forced_end_policy: "liquidate" } }),
  ).toBe(false);
  const profileRun = {
    ...existing,
    policy: { execution_profile: JSON.stringify(defaultExecution) },
  };
  expect(match(profileRun)).toBe(false);
  expect(
    matchesRunConfiguration(
      profileRun,
      { ...body, execution: { ...defaultExecution, slippage_bps: "5.00" } },
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(true);
  expect(
    matchesRunConfiguration(
      profileRun,
      { ...body, execution: { ...defaultExecution, slippage_bps: "6" } },
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
  const rsi = strategies.find((s) => s.id === "RSI_REVERSION@1")!;
  const rsiRun = {
    ...existing,
    strategy_id: rsi.id,
    parameters: { ...rsi.defaults, oversold: "30.123456789012345678" },
  };
  expect(
    matchesRunConfiguration(
      rsiRun,
      {
        strategy_id: rsi.id,
        parameters: { ...rsi.defaults, oversold: "30.123456789012345679" },
      },
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
});

it("compara o conteúdo atual da configuração salva, sem depender do nome ou ID", () => {
  const saved: StrategyCombination = {
    id: "saved-configuration",
    name: "Minha configuração",
    kind: "strategy",
    strategy_id: strategy.id,
    parameters,
    members: [],
    buy_rule: "all",
    sell_rule: "any",
  };
  const request = { combination_id: saved.id };
  expect(
    matchesRunConfiguration(existing, request, session, dataset, strategies, [
      saved,
    ]),
  ).toBe(true);
  const changed = { ...saved, parameters: { ...parameters, long_window: 30 } };
  expect(
    matchesRunConfiguration(existing, request, session, dataset, strategies, [
      changed,
    ]),
  ).toBe(false);
  expect(
    matchesRunConfiguration(
      existing,
      request,
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
});
