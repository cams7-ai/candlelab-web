import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import App from "../App";
import { api, apiBase, request } from "../api";
import { Strategies } from "../components/Strategies";
import { StrategyDetail } from "../components/StrategyDetail";
import { Combinations } from "../components/Combinations";
import { session, strategies as catalog } from "../mocks/fixtures";
import type { CombinationDefinition, Run } from "../types";
import { server } from "./setup";
import { parameterLabel } from "../utils";

const definition = (name = "Minha combinação"): CombinationDefinition => ({
  name,
  kind: "custom",
  strategy_id: null,
  parameters: {},
  buy_rule: "any",
  sell_rule: "all",
  members: [
    {
      strategy_id: "SMA_CROSS@1",
      parameters: { short_window: 2, long_window: 5 },
    },
    {
      strategy_id: "EMA_CROSS@1",
      parameters: { short_window: 3, long_window: 6 },
    },
  ],
});

it("abre apenas um detalhe por vez com regras, parâmetros e componentes sem navegar", async () => {
  const strategy = {
    ...catalog[0],
    name: "Estratégia detalhada",
    rules: "Regra de entrada registrada no catálogo.",
    limitations: "Limitação específica da estratégia.",
    required_data: ["quote_time_ms"],
  };
  const recipe = {
    ...catalog[1],
    name: "Receita detalhada",
    category: "combination" as const,
    components: [
      {
        strategy_id: strategy.id,
        role: "signal" as const,
        parameter_overrides: { short_window: 3 },
      },
    ],
  };
  server.use(
    http.get(apiBase + "/strategies", () =>
      HttpResponse.json({ items: [strategy, recipe] }),
    ),
  );
  render(<Strategies />);
  const toggle = await screen.findByRole("button", {
    name: "Ver detalhes de Estratégia detalhada",
  });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  const details = document.getElementById(
    toggle.getAttribute("aria-controls")!,
  )!;
  expect(details).toHaveAttribute("colspan", "4");
  const sourceRow = toggle.closest("tr")!;
  expect(sourceRow).toHaveClass("list-row-expanded");
  expect(details.parentElement?.previousElementSibling).toBe(sourceRow);
  expect(
    within(details).getByRole("region", {
      name: "Detalhes de Estratégia detalhada",
    }),
  ).toBeVisible();
  expect(details).toHaveTextContent(strategy.rules);
  expect(details).toHaveTextContent(strategy.limitations);
  expect(details).toHaveTextContent("quote_time_ms");
  const parameters = within(details).getByRole("region", {
    name: "Parâmetros padrão",
  });
  expect(parameters).toHaveTextContent(
    parameterLabel("short_window", strategy),
  );
  expect(parameters).toHaveTextContent("Limites");
  const recipeToggle = screen.getByRole("button", {
    name: "Ver detalhes de Receita detalhada",
  });
  await userEvent.click(recipeToggle);
  expect(document.getElementById(details.id)).toBeNull();
  expect(sourceRow).not.toHaveClass("list-row-expanded");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  const recipeDetails = document.getElementById(
    recipeToggle.getAttribute("aria-controls")!,
  )!;
  expect(
    within(recipeDetails).getByRole("region", {
      name: "Componentes da receita",
    }),
  ).toHaveTextContent("Estratégia detalhada");
  expect(recipeDetails).toHaveTextContent(
    `${parameterLabel("short_window", strategy)}: 3`,
  );
  const ids = Array.from(
    document.querySelectorAll("[id]"),
    (element) => element.id,
  );
  expect(new Set(ids).size).toBe(ids.length);
  recipeToggle.focus();
  await userEvent.keyboard("{Enter}");
  expect(document.getElementById(recipeDetails.id)).toBeNull();
  expect(recipeToggle).toHaveAttribute("aria-expanded", "false");
  expect(location.hash).toBe("");
});

it("mostra a composição e os parâmetros salvos na expansão da linha e mantém a exclusão disponível", async () => {
  const saved = await api.saveCombination(definition());
  render(<Strategies />);
  await screen.findByLabelText("Tipo de estratégia");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "saved",
  );
  const toggle = await screen.findByRole("button", {
    name: `Ver detalhes de ${saved.name}`,
  });
  await userEvent.click(toggle);
  const details = document.getElementById(
    toggle.getAttribute("aria-controls")!,
  )!;
  expect(
    within(details).getByText("Regra de compra").nextElementSibling,
  ).toHaveTextContent("Qualquer uma");
  expect(
    within(details).getByText("Regra de venda").nextElementSibling,
  ).toHaveTextContent("Todas");
  const base = catalog.find((strategy) => strategy.id === "SMA_CROSS@1")!;
  expect(details).toHaveTextContent(parameterLabel("short_window", base));
  expect(
    within(details).getByRole("link", { name: base.name }),
  ).toHaveAttribute("href", expect.stringContaining("SMA_CROSS%401"));
  expect(
    screen.getByRole("button", { name: `Excluir combinação ${saved.name}` }),
  ).toBeEnabled();
});

it("lista o catálogo completo e cadastros, com busca sem acentos e filtros", async () => {
  await api.saveCombination(definition());
  render(<Strategies />);
  await screen.findByRole("link", { name: "Grid Trading" });
  expect(
    screen.getByRole("link", { name: "Machine Learning" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Saída trailing ATR" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(`1–50 de ${catalog.length + 1} estratégias`),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "Ações" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: /^Ver detalhes/ }),
  ).not.toBeInTheDocument();
  await userEvent.type(
    screen.getByLabelText("Buscar estratégias"),
    "recuperacao bollinger",
  );
  expect(
    screen.getByRole("link", {
      name: "Recuperação Bollinger",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(`1–1 de 1 estratégias · ${catalog.length + 1} no total`),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "Ações" }),
  ).toBeInTheDocument();
  for (const row of screen.getAllByRole("row").slice(1)) {
    expect(within(row).getAllByRole("cell")).toHaveLength(4);
  }
  await userEvent.clear(screen.getByLabelText("Buscar estratégias"));
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "saved",
  );
  expect(
    screen.getByRole("link", { name: "Minha combinação" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Grid Trading" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "Ações" }),
  ).toBeInTheDocument();
  await userEvent.type(
    screen.getByLabelText("Buscar estratégias"),
    "inexistente",
  );
  expect(
    screen.getByText("Nenhuma estratégia encontrada para estes filtros."),
  ).toBeInTheDocument();
});

it("abre detalhes pela lista e navega para os componentes da receita", async () => {
  location.hash = "/strategies";
  render(<App />);
  await userEvent.type(
    await screen.findByLabelText("Buscar estratégias"),
    "Trend Following + ADX + ATR",
  );
  await userEvent.click(
    await screen.findByRole("link", { name: "Trend Following + ADX + ATR" }),
  );
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Trend Following + ADX + ATR",
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Estratégias" })).toHaveClass(
    "active",
  );
  const components = screen.getByRole("region", {
    name: "Componentes da receita",
  });
  expect(within(components).getAllByRole("listitem")).toHaveLength(3);
  await userEvent.click(
    within(components).getByRole("link", { name: "Confirmação ADX" }),
  );
  expect(
    await screen.findByRole("heading", { level: 1, name: "Confirmação ADX" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Parâmetros padrão" }),
  ).toHaveTextContent("ADX mínimo");
});

it("abre URL direta com versão e exibe regras, limites e dados auxiliares", async () => {
  location.hash = "/strategies/SCALPING%401";
  render(<App />);
  await screen.findByRole("heading", { level: 1, name: "Scalping" });
  expect(
    screen.getByRole("region", { name: "Regras e funcionamento" }),
  ).toHaveTextContent("VWAP");
  const data = screen.getByRole("region", { name: "Dados necessários" });
  for (const field of ["bid", "ask", "flow", "capacity_base"])
    expect(within(data).getByText(field)).toBeInTheDocument();
  expect(
    screen.getByRole("table", { name: "Parâmetros padrão de Scalping" }),
  ).toHaveTextContent("≤ 1000");
  expect(
    screen.queryByRole("button", { name: "Excluir combinação" }),
  ).not.toBeInTheDocument();
});

it.each([
  [
    "SCALPING@1",
    "Scalping",
    "Binance oficial · Spot",
    "Demonstração — APIs Binance Spot",
  ],
  [
    "ARBITRAGE@1",
    "Arbitragem",
    "Binance + OKX oficiais · Spot",
    "Demonstração — Mockoon Arbitragem 08",
  ],
  [
    "MARKET_MAKING@1",
    "Market Making",
    "Binance oficial · Spot (conta)",
    "Demonstração — Mockoon Market Making 10",
  ],
  [
    "PAIRS_TRADING@1",
    "Pairs Trading",
    "Binance oficial · ETHUSDT",
    "Demonstração — Mockoon Pairs Trading 11",
  ],
  [
    "MACHINE_LEARNING@1",
    "Machine Learning",
    "Provedor oficial de previsões",
    "Demonstração — Mockoon Machine Learning 12",
  ],
])(
  "apresenta fontes atuais nos detalhes de %s sem o parâmetro JSON obsoleto",
  async (id, name, official, demonstration) => {
    render(<StrategyDetail id={id} source="catalog" navigate={vi.fn()} />);
    await screen.findByRole("heading", { level: 1, name });
    const parameters = within(
      screen.getByRole("region", { name: "Parâmetros padrão" }),
    );
    expect(
      parameters.queryByText("Dados auxiliares JSON"),
    ).not.toBeInTheDocument();
    expect(parameters.queryByText("auxiliary_json")).not.toBeInTheDocument();
    const strategy = catalog.find((item) => item.id === id)!;
    for (const key of Object.keys(strategy.parameters_schema.properties).filter(
      (key) => key !== "auxiliary_json",
    ))
      expect(parameters.getByText(key)).toBeInTheDocument();
    const source = within(
      screen.getByRole("region", { name: `Fonte de ${name}` }),
    );
    expect(source.getByText(official)).toBeVisible();
    expect(source.getByText(demonstration)).toBeVisible();
    expect(source.getByText("Candles de referência")).toBeVisible();
    expect(source.getByText(/Sem fonte padrão/)).toBeVisible();
    if (id === "MARKET_MAKING@1" || id === "MACHINE_LEARNING@1")
      expect(
        source.getByText(/A consulta oficial está desativada/),
      ).toBeVisible();
    const data = within(
      screen.getByRole("region", { name: "Dados necessários" }),
    );
    for (const field of strategy.required_data ?? [])
      expect(data.getByText(field)).toBeInTheDocument();
  },
);

it("preserva o parâmetro JSON dos demais contratos do catálogo", async () => {
  render(
    <StrategyDetail
      id="MOMENTUM_RANKING@2"
      source="catalog"
      navigate={vi.fn()}
    />,
  );
  await screen.findByRole("heading", { level: 1, name: /Momentum/ });
  const parameters = within(
    screen.getByRole("region", { name: "Parâmetros padrão" }),
  );
  expect(parameters.getByText("auxiliary_json")).toBeInTheDocument();
});

it("informa estratégia ausente e permite voltar à lista", async () => {
  render(<StrategyDetail id="missing@1" source="catalog" navigate={vi.fn()} />);
  await screen.findByRole("heading", { name: "Estratégia não encontrada" });
  expect(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  ).toHaveAttribute("href", "#/strategies");
});

it("permite tentar novamente após falha ao carregar o catálogo", async () => {
  server.use(
    http.get(apiBase + "/strategies", () =>
      HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Catálogo indisponível",
            details: null,
          },
        },
        { status: 503 },
      ),
    ),
  );
  render(<Strategies />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Catálogo indisponível",
  );
  server.resetHandlers();
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  expect(
    await screen.findByRole("link", { name: "Momentum" }),
  ).toBeInTheDocument();
});

it("mostra grupos e parâmetros preservados e abre a combinação para editar", async () => {
  const original = await api.saveCombination(definition("Origem"));
  const { id: _, ...snapshot } = original;
  const saved = await api.saveCombination({
    ...definition("Derivada"),
    members: [
      { strategy_id: "", parameters: {}, combination: snapshot },
      { strategy_id: "RSI_REVERSION@1", parameters: {} },
    ],
  });
  location.hash = `/strategies/combinations/${saved.id}`;
  render(<App />);
  await screen.findByRole("heading", { level: 1, name: "Derivada" });
  expect(
    screen.getByRole("region", { name: "Composição e parâmetros" }),
  ).toHaveTextContent("Qualquer uma");
  await userEvent.click(screen.getByText("Ver grupo Origem"));
  expect(screen.getByRole("link", { name: "SMA" })).toBeInTheDocument();
  expect(screen.getByText("SMA curta")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("link", { name: "Editar combinação" }),
  );
  await screen.findByRole("heading", { name: "Editar combinação" });
  expect(screen.getByLabelText("Nome da combinação")).toHaveValue("Derivada");
  expect(screen.getByLabelText("Regra de venda")).toHaveValue("all");
  await userEvent.clear(screen.getByLabelText("Nome da combinação"));
  await userEvent.type(
    screen.getByLabelText("Nome da combinação"),
    "Derivada editada",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar combinação" }),
  );
  await screen.findByRole("heading", { level: 1, name: "Derivada editada" });
  expect(location.hash).toBe(`#/strategies/combinations/${saved.id}`);
  expect(
    screen.getByRole("region", { name: "Composição e parâmetros" }),
  ).toHaveTextContent("Qualquer uma");
  expect(
    screen.queryByRole("heading", { name: "Nova combinação" }),
  ).not.toBeInTheDocument();
});

it("cancela e bloqueia exclusão na lista quando há processamento vinculado", async () => {
  const saved = await api.saveCombination(definition());
  const run = await api.createRun(session.id, { combination_id: saved.id });
  render(<Strategies />);
  await userEvent.selectOptions(
    await screen.findByLabelText("Linhas por página: Catálogo"),
    "100",
  );
  const remove = await screen.findByRole("button", {
    name: "Excluir combinação Minha combinação",
  });
  await userEvent.click(remove);
  const dialog = screen.getByRole("alertdialog", {
    name: "Excluir combinação?",
  });
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(run.id);
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Cancelar" }),
  );
  expect(await api.combinations()).toHaveLength(1);
  await userEvent.click(remove);
  expect(await screen.findByRole("alert")).toHaveTextContent(run.id);
  expect(
    screen.getByRole("button", { name: "Excluir combinação" }),
  ).toBeDisabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir combinação" }),
  );
  expect(
    screen.getByRole("link", { name: "Minha combinação" }),
  ).toBeInTheDocument();
  const historical = await request<Run>(`/runs/${run.id}`);
  expect(historical.combination_snapshot).toEqual(saved);
  expect(await api.combinations()).toEqual([saved]);
});

it("preserva o cadastro quando a exclusão falha e permite repetir pelos detalhes", async () => {
  const saved = await api.saveCombination(definition());
  const navigate = vi.fn();
  server.use(
    http.delete(apiBase + `/strategy-combinations/${saved.id}`, () =>
      HttpResponse.json(
        {
          error: {
            code: "UNAVAILABLE",
            message: "Não foi possível excluir",
            details: null,
          },
        },
        { status: 503 },
      ),
    ),
  );
  render(<StrategyDetail id={saved.id} source="saved" navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Excluir combinação" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir combinação",
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível excluir",
  );
  expect(await api.combinations()).toHaveLength(1);
  expect(navigate).not.toHaveBeenCalled();
  server.resetHandlers();
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir combinação",
    }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalledWith("/strategies"));
  expect(await api.combinations()).toEqual([]);
});

it("mantém apenas o formulário na tela de combinações", async () => {
  const saved = await api.saveCombination(definition());
  render(<Combinations navigate={vi.fn()} />);
  await screen.findByLabelText("Nome da combinação");
  expect(
    screen.queryByRole("heading", { name: "Combinações cadastradas" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Excluir Minha combinação" }),
  ).not.toBeInTheDocument();
  expect(await api.combinations()).toEqual([saved]);
});

it("exibe os parâmetros efetivos de uma receita cadastrada", async () => {
  const saved = await api.saveCombination({
    ...definition("RSI ajustada"),
    buy_rule: "all",
    sell_rule: "any",
    kind: "preset",
    strategy_id: "RSI_BOLLINGER@1",
    members: [],
    parameters: { recovery: "35" },
  });
  render(<StrategyDetail id={saved.id} source="saved" navigate={vi.fn()} />);
  await screen.findByRole("heading", { level: 1, name: "RSI ajustada" });
  const composition = screen.getByRole("region", {
    name: "Composição e parâmetros",
  });
  expect(
    within(composition).getByRole("link", { name: "RSI + Bollinger Bands" }),
  ).toHaveAttribute(
    "href",
    expect.stringContaining("#/strategies/RSI_BOLLINGER%401?trail="),
  );
  expect(composition).toHaveTextContent("35");
});

it("preserva busca e tipo ao voltar dos detalhes pelo link Voltar à lista de estratégias", async () => {
  location.hash = "/strategies";
  render(<App />);
  await screen.findByLabelText("Buscar estratégias");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "recipe",
  );
  await userEvent.type(screen.getByLabelText("Buscar estratégias"), "ADX");
  const filteredHash = location.hash;
  await userEvent.click(
    screen.getByRole("link", { name: "Trend Following + ADX + ATR" }),
  );
  await screen.findByRole("heading", {
    level: 1,
    name: "Trend Following + ADX + ATR",
  });
  expect(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  ).toHaveAttribute("href", filteredHash);
  await userEvent.click(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  );
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue("ADX");
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("recipe");
  expect(
    screen.getByRole("link", { name: "Grid + ADX + ATR" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Momentum" }),
  ).not.toBeInTheDocument();
});

it("preserva busca e tipo ao editar uma combinação e voltar dos detalhes à lista", async () => {
  const saved = await api.saveCombination(definition("Combinação filtrada"));
  location.hash = "/strategies";
  render(<App />);
  await screen.findByLabelText("Tipo de estratégia");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "saved",
  );
  await userEvent.type(screen.getByLabelText("Buscar estratégias"), "filtrada");
  const filteredHash = location.hash;
  await userEvent.click(
    screen.getByRole("link", { name: "Combinação filtrada" }),
  );
  await userEvent.click(
    await screen.findByRole("link", { name: "Editar combinação" }),
  );
  await screen.findByRole("heading", { name: "Editar combinação" });
  await userEvent.type(screen.getByLabelText("Nome da combinação"), " editada");
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar combinação" }),
  );
  await screen.findByRole("heading", {
    level: 1,
    name: "Combinação filtrada editada",
  });
  expect(location.hash).toContain(`/strategies/combinations/${saved.id}?`);
  expect(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  ).toHaveAttribute("href", filteredHash);
  await userEvent.click(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  );
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue(
    "filtrada",
  );
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("saved");
  expect(location.hash).toBe(filteredHash);
  expect(
    await screen.findByRole("link", { name: "Combinação filtrada editada" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Momentum" }),
  ).not.toBeInTheDocument();
});

it("preserva filtros após reabrir o detalhe por URL e navegar pelos seus componentes", async () => {
  const name = "RSI + EMA & confirmação";
  await api.saveCombination(definition(name));
  location.hash = "/strategies";
  const view = render(<App />);
  await screen.findByLabelText("Buscar estratégias");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "saved",
  );
  await userEvent.type(screen.getByLabelText("Buscar estratégias"), name);
  const filteredHash = location.hash;
  await userEvent.click(screen.getByRole("link", { name }));
  await screen.findByRole("heading", { level: 1, name });
  view.unmount();
  render(<App />);
  await screen.findByRole("heading", { level: 1, name });
  await userEvent.click(screen.getByRole("link", { name: "SMA" }));
  await screen.findByRole("heading", { level: 1, name: "SMA" });
  await userEvent.click(
    screen.getByRole("link", { name: `Voltar aos detalhes de ${name}` }),
  );
  await screen.findByRole("heading", { level: 1, name });
  expect(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  ).toHaveAttribute("href", filteredHash);
  await userEvent.click(
    screen.getByRole("link", { name: /Voltar à lista de estratégias/ }),
  );
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue(name);
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("saved");
  expect(screen.getByRole("link", { name })).toBeInTheDocument();
});

it("restaura filtros com o voltar do navegador sem criar histórico para cada letra", async () => {
  location.hash = "/strategies";
  render(<App />);
  await screen.findByLabelText("Buscar estratégias");
  const historyLength = history.length;
  await userEvent.type(screen.getByLabelText("Buscar estratégias"), "Momentum");
  await userEvent.selectOptions(
    screen.getByLabelText("Tipo de estratégia"),
    "individual",
  );
  expect(history.length).toBe(historyLength);
  const filteredHash = location.hash;
  await userEvent.click(screen.getByRole("link", { name: "Momentum" }));
  await screen.findByRole("heading", { level: 1, name: "Momentum" });
  history.back();
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue(
    "Momentum",
  );
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("individual");
  expect(location.hash).toBe(filteredHash);
});

it("retorna à listagem filtrada após excluir uma combinação pelos detalhes", async () => {
  await api.saveCombination(definition("Alvo"));
  location.hash = "/strategies?q=Alvo&type=saved";
  render(<App />);
  await userEvent.click(await screen.findByRole("link", { name: "Alvo" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "Excluir combinação" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir combinação",
    }),
  );
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue(
    "Alvo",
  );
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("saved");
  expect(
    screen.getByText("Nenhuma estratégia encontrada para estes filtros."),
  ).toBeInTheDocument();
});

it("volta ao detalhe de origem em vários níveis e mantém o filtro após reabrir a página", async () => {
  await api.saveCombination({
    ...definition("Combinação principal"),
    members: [
      { strategy_id: "EMA_ADX_ATR@1", parameters: {} },
      { strategy_id: "SMA_CROSS@1", parameters: {} },
    ],
  });
  location.hash = "/strategies?q=principal&type=saved";
  const view = render(<App />);
  await userEvent.click(
    await screen.findByRole("link", { name: "Combinação principal" }),
  );
  await screen.findByRole("heading", {
    level: 1,
    name: "Combinação principal",
  });
  const rootHash = location.hash;
  await userEvent.click(
    screen.getByRole("link", { name: "Trend Following + ADX + ATR" }),
  );
  await screen.findByRole("heading", {
    level: 1,
    name: "Trend Following + ADX + ATR",
  });
  expect(
    screen.getByRole("link", {
      name: "Voltar aos detalhes de Combinação principal",
    }),
  ).toHaveAttribute("href", rootHash);
  const recipeHash = location.hash;
  await userEvent.click(screen.getByRole("link", { name: "Confirmação ADX" }));
  await screen.findByRole("heading", { level: 1, name: "Confirmação ADX" });
  view.unmount();
  render(<App />);
  await screen.findByRole("heading", { level: 1, name: "Confirmação ADX" });
  const backToRecipe = screen.getByRole("link", {
    name: "Voltar aos detalhes de Trend Following + ADX + ATR",
  });
  expect(backToRecipe).toHaveAttribute("href", recipeHash);
  expect(
    screen.queryByRole("link", { name: "Voltar à lista de estratégias" }),
  ).not.toBeInTheDocument();
  await userEvent.click(backToRecipe);
  await screen.findByRole("heading", {
    level: 1,
    name: "Trend Following + ADX + ATR",
  });
  await userEvent.click(
    screen.getByRole("link", {
      name: "Voltar aos detalhes de Combinação principal",
    }),
  );
  await screen.findByRole("heading", {
    level: 1,
    name: "Combinação principal",
  });
  await userEvent.click(
    screen.getByRole("link", { name: "Voltar à lista de estratégias" }),
  );
  expect(await screen.findByLabelText("Buscar estratégias")).toHaveValue(
    "principal",
  );
  expect(screen.getByLabelText("Tipo de estratégia")).toHaveValue("saved");
});

it.each([
  "not-json",
  JSON.stringify([{ id: "SMA_CROSS@1", source: "invalid" }]),
  JSON.stringify([{ id: "removed", source: "saved" }]),
])(
  "retorna à lista filtrada quando a origem está inválida ou indisponível (%s)",
  async (trail) => {
    render(
      <StrategyDetail
        id="SMA_CROSS@1"
        source="catalog"
        navigate={vi.fn()}
        returnTo="/strategies?type=recipe"
        trail={trail}
      />,
    );
    await screen.findByRole("heading", { level: 1, name: "SMA" });
    expect(
      screen.getByRole("link", { name: "Voltar à lista de estratégias" }),
    ).toHaveAttribute("href", "#/strategies?type=recipe");
  },
);
