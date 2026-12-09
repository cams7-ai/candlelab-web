import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { api, request } from "../api";
import { strategies, session } from "../mocks/fixtures";
import { strategyAliases } from "../mocks/reportCatalog";
import {
  strategyDefinitions,
  canonicalStrategies,
  strategyReferences,
  type StrategyCatalog,
} from "../strategyDefinitions";
import { StrategyDetail } from "../components/StrategyDetail";
import { NewRun } from "../components/NewRun";
import { Combinations } from "../components/Combinations";
import { Strategies } from "../components/Strategies";

it("lista apenas os 56 contratos canônicos e descreve os oito aliases separadamente", async () => {
  const catalog = await request<StrategyCatalog>("/strategies");
  expect(catalog.contract_version).toBe("STRATEGIES@2");
  expect(catalog.items).toHaveLength(56);
  expect(catalog.aliases).toEqual(strategyAliases);
  expect(catalog.items.some((item) => item.id in strategyAliases)).toBe(false);
  const definitions = await strategyDefinitions(
    catalog.items,
    Object.keys(strategyAliases),
    new AbortController().signal,
  );
  expect(definitions).toHaveLength(64);
  expect(
    definitions.find((item) => item.id === "TV_PRICE_CHANNEL@1")?.defaults,
  ).toMatchObject({ lookback: 20, tick: "0" });
  expect(canonicalStrategies(definitions)).toHaveLength(56);
  render(<Strategies />);
  const search = await screen.findByRole("searchbox");
  fireEvent.change(search, { target: { value: "TV_PRICE_CHANNEL@1" } });
  await waitFor(() =>
    expect(
      screen.queryByRole("link", { name: /Price channel/ }),
    ).not.toBeInTheDocument(),
  );
});

it("resolve somente as definições históricas necessárias, inclusive em grupos e snapshots", async () => {
  const ids = strategyReferences([
    { kind: "strategy", strategy_id: "TV_PRICE_CHANNEL@1", parameters: {} },
    {
      kind: "custom",
      members: [
        {
          combination: {
            kind: "strategy",
            strategy_id: "TV_BOLLINGER_DIRECTED_STOP@1",
          },
        },
      ],
    },
    { kind: "analysis", strategy_id: "INDICATOR_ANALYSIS@1" },
  ]);
  expect(ids).toEqual(["TV_PRICE_CHANNEL@1", "TV_BOLLINGER_DIRECTED_STOP@1"]);
  const definitions = await strategyDefinitions(
    strategies,
    ids,
    new AbortController().signal,
  );
  expect(definitions.filter((item) => item.id in strategyAliases)).toHaveLength(
    2,
  );
  expect(canonicalStrategies(definitions).map((item) => item.id)).toEqual(
    strategies.map((item) => item.id),
  );
});

it("reabre e edita uma configuração antiga preservando o contrato, os parâmetros e a execução", async () => {
  const saved = await api.saveCombination({
    name: "Canal histórico",
    kind: "strategy",
    strategy_id: "TV_PRICE_CHANNEL@1",
    parameters: { lookback: 20, tick: "0", warmup_bars: 240 },
    members: [],
    buy_rule: "all",
    sell_rule: "any",
  });
  const navigate = vi.fn();
  const view = render(
    <StrategyDetail id={saved.id} source="saved" navigate={navigate} />,
  );
  await screen.findByRole("heading", { name: "Canal histórico" });
  await userEvent.click(
    screen.getByRole("button", { name: "Editar parâmetros" }),
  );
  const form = screen.getByRole("region", { name: "Editar parâmetros" });
  const windowInput = within(form).getByDisplayValue("20");
  fireEvent.change(windowInput, { target: { value: "15" } });
  await userEvent.click(
    within(form).getByRole("button", { name: "Salvar configuração" }),
  );
  await waitFor(async () =>
    expect(
      (await api.combinations()).find((item) => item.id === saved.id)
        ?.parameters.lookback,
    ).toBe(15),
  );
  expect(
    (await api.combinations()).find((item) => item.id === saved.id)
      ?.strategy_id,
  ).toBe("TV_PRICE_CHANNEL@1");
  view.unmount();
  render(
    <NewRun id={session.id} combinationId={saved.id} navigate={navigate} />,
  );
  await screen.findAllByText("Canal histórico");
  const submit = await screen.findByRole("button", {
    name: "Iniciar processamento",
  });
  await waitFor(() => expect(submit).toBeEnabled());
  await userEvent.click(
    screen.getByRole("button", {
      name: "Editar parâmetros para esta execução",
    }),
  );
  const runWindow = await screen.findByDisplayValue("15");
  fireEvent.change(runWindow, { target: { value: "8" } });
  await userEvent.click(submit);
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining("?run=")),
  );
  const runs = await api.sessionRuns(session.id);
  expect(
    runs.some(
      (run) =>
        run.strategy_id === "TV_PRICE_CHANNEL@1" &&
        run.parameters.lookback === 8,
    ),
  ).toBe(true);
  expect(
    (await api.combinations()).find((item) => item.id === saved.id)?.parameters
      .lookback,
  ).toBe(15);
});

it.each([
  ["BOLLINGER_RECOVERY@1", "BOLLINGER_RECOVERY@2"],
  ["MEAN_REVERSION@1", "MEAN_REVERSION@2"],
  ["RSI_BOLLINGER@1", "RSI_BOLLINGER@2"],
  ["RANKING_CONFIRMATION@1", "RANKING_CONFIRMATION@2"],
  ["MOMENTUM_RANKING@1", "MOMENTUM_RANKING@2"],
  ["TV_TECHNICAL_RATINGS@1", "TV_TECHNICAL_RATINGS@2"],
])(
  "resolve %s mantendo seu contrato e publica somente %s",
  async (oldId, target) => {
    const catalog = await request<StrategyCatalog>("/strategies");
    expect(catalog.items.some((item) => item.id === oldId)).toBe(false);
    expect(catalog.items.some((item) => item.id === target)).toBe(true);
    expect(catalog.aliases?.[oldId]).toBe(target);
    const definitions = await strategyDefinitions(
      catalog.items,
      [oldId],
      new AbortController().signal,
    );
    const historical = definitions.find((item) => item.id === oldId)!;
    expect(historical.id).toBe(oldId);
    for (const component of historical.components ?? []) {
      expect(
        definitions.some((item) => item.id === component.strategy_id),
      ).toBe(true);
    }
    if (oldId === "TV_TECHNICAL_RATINGS@1") {
      expect(historical.parameters_schema.properties).not.toHaveProperty(
        "group",
      );
      expect(historical.name).toContain("MAs 15");
    } else {
      expect(historical.limitations).toContain("Versão histórica @1");
    }
    expect(canonicalStrategies(definitions)).toHaveLength(56);
  },
);

it("oculta receitas históricas no novo cadastro e preserva a receita antiga ao editar", async () => {
  const saved = await api.saveCombination({
    name: "Receita histórica de RSI",
    kind: "preset",
    strategy_id: "RSI_BOLLINGER@1",
    parameters: {},
    members: [],
    buy_rule: "all",
    sell_rule: "any",
  });
  const view = render(<Combinations navigate={vi.fn()} />);
  await screen.findByLabelText("Tipo de combinação");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de combinação"),
    "preset",
  );
  const picker = screen.getByLabelText("Combinação publicada");
  expect(
    within(picker).queryByRole("option", { name: /RSI_BOLLINGER@1/ }),
  ).not.toBeInTheDocument();
  expect(
    within(picker).getByRole("option", { name: /RSI_BOLLINGER@2/ }),
  ).toBeInTheDocument();
  view.unmount();
  render(<Combinations navigate={vi.fn()} editId={saved.id} />);
  await screen.findByDisplayValue("Receita histórica de RSI");
  expect(screen.getByLabelText("Combinação publicada")).toHaveValue(
    "RSI_BOLLINGER@1",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar combinação" }),
  );
  await screen.findByText("Combinação “Receita histórica de RSI” salva.");
  expect(
    (await api.combinations()).find((item) => item.id === saved.id)
      ?.strategy_id,
  ).toBe("RSI_BOLLINGER@1");
});
