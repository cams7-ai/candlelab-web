import { selectRunStrategy } from "./helpers/selectRunStrategy";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { apiBase, type RunRequest } from "../api";
import { NewRun } from "../components/NewRun";
import { SecondarySignalParameters } from "../components/SecondarySignalParameters";
import { SessionDetail } from "../components/SessionDetail";
import { dataset, runs, session, strategies } from "../mocks/fixtures";
import { server } from "./setup";
import { matchesRunConfiguration } from "../runConfiguration";
import { defaultSecondaryFilters } from "../secondarySignals";

vi.mock("../components/Chart", () => ({
  Chart: (props: {
    run?: { id: string };
    signals: boolean;
    signalsOnSecondary?: boolean;
    fills: boolean;
    operationsEnabled?: boolean;
    onOperationsEnabledChange?: (enabled: boolean) => void;
  }) => (
    <div
      data-testid="main-chart"
      data-run-id={props.run?.id}
      data-signals={
        props.operationsEnabled && props.signals && !props.signalsOnSecondary
      }
      data-fills={props.operationsEnabled && props.fills}
    >
      <label>
        <input
          type="checkbox"
          checked={props.operationsEnabled}
          onChange={(event) =>
            props.onOperationsEnabledChange?.(event.target.checked)
          }
        />
        Indicadores de compra/venda
      </label>
    </div>
  ),
}));
vi.mock("../components/SecondaryChart", () => ({
  default: (props: {
    datasetId: string;
    interval: string;
    showSignals: boolean;
    showFills: boolean;
  }) => (
    <div
      data-testid="secondary-chart"
      data-source={props.datasetId}
      data-interval={props.interval}
      data-signals={props.showSignals}
      data-fills={props.showFills}
    />
  ),
}));

const main = { ...dataset, interval: "1h" };
const source = {
  ...dataset,
  id: "source-5m",
  interval: "5m",
  name: "Fonte 5m",
};
const sourceMinute = {
  ...source,
  id: "source-1m",
  interval: "1m",
  name: "Fonte 1m",
};
const config = {
  ...defaultSecondaryFilters,
  dataset_id: source.id,
  interval: "5m" as const,
};

it("envia a fonte, o intervalo e os filtros por processamento sem alterar o modo padrão", async () => {
  let sent: Record<string, unknown> | undefined;
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({ ...session, visual_dataset_id: sourceMinute.id }),
    ),
    http.get(apiBase + `/datasets/${dataset.id}`, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + `/datasets/${dataset.id}/visual-sources`, () =>
      HttpResponse.json({ items: [sourceMinute, source], next_cursor: null }),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.post(apiBase + `/sessions/${session.id}/runs`, async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(
        { ...runs[0], id: "secondary-created" },
        { status: 202 },
      );
    }),
  );
  const navigate = vi.fn();
  render(<NewRun id={session.id} navigate={navigate} />);
  const enabled = await screen.findByRole("checkbox", {
    name: "Processar sinais nos candles secundários",
  });
  expect(enabled).not.toBeChecked();
  await waitFor(() => expect(enabled).toBeEnabled());
  await userEvent.click(enabled);
  await userEvent.selectOptions(
    screen.getByLabelText("Fonte dos sinais secundários"),
    source.id,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(sent).toBeDefined());
  expect(sent!.secondary_signals).toEqual(config);
  expect(navigate).toHaveBeenCalledWith(
    `/sessions/${session.id}?run=secondary-created`,
  );
});

it("habilita o processamento secundário em sessão sem fonte visual quando existem fontes no conjunto", async () => {
  let sent: Record<string, unknown> | undefined;
  const loadSources = vi.fn(() =>
    HttpResponse.json({ items: [sourceMinute, source], next_cursor: null }),
  );
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({ ...session, visual_dataset_id: null }),
    ),
    http.get(apiBase + `/datasets/${dataset.id}`, () =>
      HttpResponse.json(main),
    ),
    http.get(apiBase + `/datasets/${dataset.id}/visual-sources`, loadSources),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.post(apiBase + `/sessions/${session.id}/runs`, async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(
        { ...runs[0], id: "primary-created" },
        { status: 202 },
      );
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  const submit = await screen.findByRole("button", {
    name: "Iniciar processamento",
  });
  await waitFor(() => expect(submit).toBeEnabled());
  const toggle = await screen.findByRole("checkbox", {
    name: "Processar sinais nos candles secundários",
  });
  await waitFor(() => expect(toggle).toBeEnabled());
  await userEvent.click(toggle);
  expect(screen.getByLabelText("Fonte dos sinais secundários")).toHaveValue(
    sourceMinute.id,
  );
  expect(loadSources).toHaveBeenCalled();
  await userEvent.click(submit);
  await waitFor(() => expect(sent).toBeDefined());
  expect(sent).toHaveProperty("secondary_signals.dataset_id", sourceMinute.id);
});

it("mantém o processamento secundário desabilitado quando não existem fontes cadastradas", async () => {
  server.use(
    http.get(apiBase + `/datasets/${dataset.id}/visual-sources`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  const toggle = await screen.findByRole("checkbox", {
    name: "Processar sinais nos candles secundários",
  });
  await screen.findByText(
    /Cadastre uma fonte secundária na edição dos candles/,
  );
  expect(toggle).toBeDisabled();
  expect(
    screen.queryByLabelText("Fonte dos sinais secundários"),
  ).not.toBeInTheDocument();
});

it.each(["strategy", "combination", "analysis"])(
  "não exibe gráfico secundário em resultado %s que não habilitou a opção, mesmo com fontes cadastradas",
  async (mode) => {
    const run = {
      ...runs[0],
      policy: {},
      ...(mode === "analysis"
        ? { strategy_id: "INDICATOR_ANALYSIS@1", summary: null }
        : {}),
      ...(mode === "combination"
        ? { combination_id: "saved-combination" }
        : {}),
    };
    server.use(
      http.get(apiBase + `/sessions/${session.id}`, () =>
        HttpResponse.json({ ...session, visual_dataset_id: null }),
      ),
      http.get(apiBase + `/datasets/${dataset.id}/visual-sources`, () =>
        HttpResponse.json({ items: [source, sourceMinute], next_cursor: null }),
      ),
      http.get(apiBase + `/sessions/${session.id}/runs`, () =>
        HttpResponse.json({ items: [run], next_cursor: null }),
      ),
      http.get(apiBase + `/runs/${run.id}`, () => HttpResponse.json(run)),
    );
    render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByTestId("main-chart")).toHaveAttribute(
        "data-run-id",
        run.id,
      ),
    );
    expect(screen.queryByTestId("secondary-chart")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Intervalo do gráfico secundário"),
    ).not.toBeInTheDocument();
  },
);

it("não reutiliza resultados de outro intervalo, filtro ou modo de processamento", () => {
  const strategy = strategies[0];
  const body = {
    strategy_id: strategy.id,
    parameters: strategy.defaults,
    secondary_signals: config,
  };
  const run = {
    ...runs[0],
    session_id: session.id,
    strategy_id: strategy.id,
    parameters: strategy.defaults,
    policy: {
      secondary_signals: JSON.stringify(config),
      secondary_contract: "SECONDARY_SIGNALS@4",
    },
    dataset_snapshot: { id: dataset.id, content_hash: dataset.content_hash },
  };
  const matches = (request: RunRequest) =>
    matchesRunConfiguration(run, request, session, dataset, strategies, []);
  expect(matches(body)).toBe(true);
  expect(
    matches({ ...body, secondary_signals: { ...config, trend_filter: false } }),
  ).toBe(false);
  expect(
    matches({
      ...body,
      secondary_signals: { ...config, warmup_basis: "secondary" },
    }),
  ).toBe(false);
  expect(
    matchesRunConfiguration(
      {
        ...run,
        policy: { ...run.policy, secondary_contract: "SECONDARY_SIGNALS@1" },
      },
      body,
      session,
      dataset,
      strategies,
      [],
    ),
  ).toBe(false);
  expect(
    matches({ strategy_id: body.strategy_id, parameters: body.parameters }),
  ).toBe(false);
  expect(
    matches({ ...body, secondary_signals: { ...config, confirmations: 3 } }),
  ).toBe(false);
  expect(
    matches({
      ...body,
      secondary_signals: {
        ...config,
        dataset_id: sourceMinute.id,
        interval: "1m",
      },
    }),
  ).toBe(false);
});

it("reabre a fonte gravada no processamento em vez da seleção visual atual da sessão", async () => {
  const run = {
    ...runs[0],
    dataset_snapshot: { ...runs[0].dataset_snapshot, interval: "1h" },
    policy: {
      ...runs[0].policy,
      secondary_dataset_id: source.id,
      secondary_interval: "5m",
      secondary_signals: JSON.stringify(config),
    },
  };
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({ ...session, visual_dataset_id: sourceMinute.id }),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: [run], next_cursor: null }),
    ),
    http.get(apiBase + `/runs/${run.id}`, () => HttpResponse.json(run)),
  );
  const view = render(
    <SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />,
  );
  const chart = await screen.findByTestId(
    "secondary-chart",
    {},
    { timeout: 5000 },
  );
  expect(chart).toHaveAttribute("data-source", source.id);
  expect(chart).toHaveAttribute("data-interval", "5m");
  await waitFor(() => {
    expect(screen.getAllByText("Secundário · 5m").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Principal · 1h").length).toBeGreaterThan(0);
  });
  expect(
    screen.queryByRole("checkbox", {
      name: "Separar sinais no gráfico secundário",
    }),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByTestId("main-chart")).toHaveAttribute(
      "data-signals",
      "false",
    ),
  );
  expect(screen.getByTestId("main-chart")).toHaveAttribute(
    "data-fills",
    "true",
  );
  expect(chart).toHaveAttribute("data-signals", "true");
  expect(chart).toHaveAttribute("data-fills", "true");
  expect(
    screen.queryByRole("button", {
      name: /(?:Recolher|Expandir) gráfico secundário/,
    }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Indicadores de compra/venda" }),
  );
  await waitFor(() => {
    expect(chart).toHaveAttribute("data-signals", "false");
    expect(chart).toHaveAttribute("data-fills", "false");
    expect(screen.getByTestId("main-chart")).toHaveAttribute(
      "data-fills",
      "false",
    );
  });
  view.unmount();
  render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
  const restoredChart = await screen.findByTestId("secondary-chart");
  await screen.findByTestId("main-chart");
  expect(
    screen.getByRole("checkbox", { name: "Indicadores de compra/venda" }),
  ).not.toBeChecked();
  expect(restoredChart).toHaveAttribute("data-signals", "false");
  expect(restoredChart).toHaveAttribute("data-fills", "false");
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Indicadores de compra/venda" }),
  );
  await waitFor(() => {
    expect(restoredChart).toHaveAttribute("data-signals", "true");
    expect(restoredChart).toHaveAttribute("data-fills", "true");
    expect(screen.getByTestId("main-chart")).toHaveAttribute(
      "data-fills",
      "true",
    );
  });
});

it.each([undefined, "queued", "running", "failed", "completed"] as const)(
  "não exibe o secundário antes de um resultado secundário concluído: %s",
  async (status) => {
    const run = status
      ? {
          ...runs[0],
          status,
          policy:
            status === "completed"
              ? runs[0].policy
              : {
                  ...runs[0].policy,
                  secondary_dataset_id: source.id,
                  secondary_interval: "5m",
                },
        }
      : undefined;
    server.use(
      http.get(apiBase + `/sessions/${session.id}`, () =>
        HttpResponse.json({ ...session, visual_dataset_id: source.id }),
      ),
      http.get(apiBase + `/sessions/${session.id}/runs`, () =>
        HttpResponse.json({ items: run ? [run] : [], next_cursor: null }),
      ),
      ...(run
        ? [http.get(apiBase + `/runs/${run.id}`, () => HttpResponse.json(run))]
        : []),
    );
    render(
      <SessionDetail
        id={session.id}
        runId={run?.id ?? null}
        navigate={vi.fn()}
      />,
    );
    await screen.findByRole("button", { name: "Novo processamento" });
    if (run?.status === "completed") {
      await waitFor(() =>
        expect(screen.getByTestId("main-chart")).toHaveAttribute(
          "data-run-id",
          run.id,
        ),
      );
    } else if (run) {
      await screen.findByText(new RegExp(run.id), { selector: ".run-status" });
    }
    expect(screen.queryByTestId("secondary-chart")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /gráfico secundário/ }),
    ).not.toBeInTheDocument();
  },
);

it("abre o intervalo preservado quando o mesmo processamento passa de running para completed", async () => {
  let complete = false;
  const run = {
    ...runs[0],
    policy: {
      ...runs[0].policy,
      secondary_dataset_id: source.id,
      secondary_interval: "5m",
    },
  };
  server.use(
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({
        items: [{ ...run, status: "running" }],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + `/runs/${run.id}`, () =>
      HttpResponse.json({ ...run, status: complete ? "completed" : "running" }),
    ),
  );
  render(<SessionDetail id={session.id} runId={run.id} navigate={vi.fn()} />);
  await screen.findByText("Em andamento", { selector: ".run-status .status" });
  expect(screen.queryByTestId("secondary-chart")).not.toBeInTheDocument();
  complete = true;
  const chart = await screen.findByTestId(
    "secondary-chart",
    {},
    { timeout: 5000 },
  );
  expect(chart).toHaveAttribute("data-interval", "5m");
  expect(chart).toHaveAttribute("data-source", source.id);
});

it("segue o intervalo do resultado selecionado e oculta o secundário ao escolher um resultado principal", async () => {
  const lower = {
    ...runs[0],
    id: "completed-5m",
    policy: {
      ...runs[0].policy,
      secondary_dataset_id: source.id,
      secondary_interval: "5m",
    },
  };
  const other = {
    ...lower,
    id: "completed-15m",
    policy: {
      ...lower.policy,
      secondary_dataset_id: "source-15m",
      secondary_interval: "15m",
    },
  };
  const primary = { ...runs[0], id: "completed-primary" };
  const saved = [lower, other, primary];
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({ ...session, visual_dataset_id: sourceMinute.id }),
    ),
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({ items: saved, next_cursor: null }),
    ),
    http.get(apiBase + "/runs/:id", ({ params }) =>
      HttpResponse.json(saved.find((run) => run.id === params.id)),
    ),
  );
  const view = render(
    <SessionDetail id={session.id} runId={lower.id} navigate={vi.fn()} />,
  );
  expect(await screen.findByTestId("secondary-chart")).toHaveAttribute(
    "data-interval",
    "5m",
  );
  view.rerender(
    <SessionDetail id={session.id} runId={other.id} navigate={vi.fn()} />,
  );
  await waitFor(() =>
    expect(screen.getByTestId("secondary-chart")).toHaveAttribute(
      "data-interval",
      "15m",
    ),
  );
  view.rerender(
    <SessionDetail id={session.id} runId={primary.id} navigate={vi.fn()} />,
  );
  expect(screen.queryByTestId("secondary-chart")).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByTestId("main-chart")).toHaveAttribute(
      "data-run-id",
      primary.id,
    ),
  );
  expect(screen.getByTestId("main-chart")).toHaveAttribute(
    "data-signals",
    "true",
  );
  expect(screen.getByTestId("main-chart")).toHaveAttribute(
    "data-fills",
    "true",
  );
  expect(screen.queryByTestId("secondary-chart")).not.toBeInTheDocument();
});

it("distingue os relógios novos e mantém a descrição histórica do intervalo de execução", () => {
  const policy = {
    secondary_contract: "SECONDARY_SIGNALS@2",
    secondary_interval: "5m",
    secondary_execution_interval: "1h",
    secondary_dataset_id: "source",
    secondary_signals: JSON.stringify(config),
  };
  const view = render(
    <SecondarySignalParameters run={{ ...runs[0], policy }} />,
  );
  expect(
    screen.getByText("Intervalo dos sinais").nextElementSibling,
  ).toHaveTextContent("5m");
  expect(
    screen.getByText("Intervalo das execuções").nextElementSibling,
  ).toHaveTextContent("1h · Próxima abertura principal");
  view.rerender(
    <SecondarySignalParameters
      run={{
        ...runs[0],
        policy: {
          ...policy,
          secondary_contract: "SECONDARY_SIGNALS@1",
        },
      }}
    />,
  );
  expect(
    screen.getByText("Intervalo das execuções").nextElementSibling,
  ).toHaveTextContent("5m · Contrato histórico: execução no secundário");
});

it("alinha o aquecimento em tempo e envia somente a desativação de filtro escolhida", async () => {
  let sent: RunRequest | undefined;
  server.use(
    http.get(apiBase + `/sessions/${session.id}`, () =>
      HttpResponse.json({ ...session, visual_dataset_id: source.id }),
    ),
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
      return HttpResponse.json({ ...runs[0], id: "aligned" }, { status: 202 });
    }),
  );
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await selectRunStrategy("TV_BAR_UP_DOWN@1");
  const enable = await screen.findByRole("checkbox", {
    name: "Processar sinais nos candles secundários",
  });
  await waitFor(() => expect(enable).toBeEnabled());
  await userEvent.click(enable);
  expect(
    screen.getByRole("checkbox", {
      name: "Alinhar aquecimento ao período principal",
    }),
  ).toBeChecked();
  expect(
    screen.getByText(/240 candles de 1h equivalem a 2880 candles de 5m/),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "Aplicar tendência do principal" }),
  );
  expect(
    screen.getByLabelText("Média de contexto (candles principais)"),
  ).toBeDisabled();
  expect(
    screen.getByLabelText("Fechamentos consecutivos de alta"),
  ).toBeEnabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Iniciar processamento" }),
  );
  await waitFor(() => expect(sent).toBeDefined());
  expect(sent!.secondary_signals).toMatchObject({
    warmup_basis: "primary",
    trend_filter: false,
    confirmation_filter: true,
    body_filter: true,
    cooldown_filter: true,
  });
  expect("parameters" in sent! && sent.parameters?.warmup_bars).toBe(240);
});

it("compara os parâmetros secundários gravados em cada processamento sem alterar o resumo financeiro", async () => {
  const saved = {
    ...runs[0],
    dataset_snapshot: { ...runs[0].dataset_snapshot, interval: "1h" },
    policy: {
      secondary_contract: "SECONDARY_SIGNALS@3",
      secondary_dataset_id: source.id,
      secondary_interval: "5m",
      secondary_execution_interval: "1h",
      secondary_warmup_basis: "primary",
      secondary_effective_warmup_bars: "2880",
      secondary_signals: JSON.stringify({
        ...config,
        warmup_basis: "primary",
        trend_filter: false,
        confirmations: 1,
        cooldown_bars: 12,
      }),
    },
  };
  const historical = {
    ...saved,
    id: "historical-secondary",
    policy: { ...saved.policy, secondary_contract: "SECONDARY_SIGNALS@1" },
  };
  server.use(
    http.get(apiBase + `/sessions/${session.id}/runs`, () =>
      HttpResponse.json({
        items: [saved, historical, runs[1]],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + `/runs/${saved.id}`, () => HttpResponse.json(saved)),
  );
  const navigate = vi.fn();
  render(
    <SessionDetail id={session.id} runId={saved.id} navigate={navigate} />,
  );
  const heading = await screen.findByRole("heading", {
    name: "Comparar processamentos",
  });
  const comparison = within(heading.parentElement!);
  const row = comparison.getByText(saved.id).closest("tr")!;
  const cell = row.querySelector(".parameters-cell")!;
  const preview = cell.querySelector(".comparison-parameters-preview")!;
  expect(preview.getAttribute("title")).toContain("Intervalo dos sinais: 5m");
  expect(preview.getAttribute("title")).toContain(
    "Intervalo das execuções: 1h · Próxima abertura principal",
  );
  expect(preview.getAttribute("title")).toContain("2880 candles de 5m");
  expect(preview.getAttribute("title")).toContain(
    "Tendência: desativada · Confirmações: 1 · Pausa: 12 candles · Corpo mínimo: 0,25",
  );
  const toggle = within(row).getByRole("button", {
    name: `Ver detalhes do processamento ${saved.id}`,
  });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(row).toHaveClass("list-row-expanded", "selected");
  const details = document.getElementById(
    toggle.getAttribute("aria-controls")!,
  )!;
  expect(details).toHaveAttribute("colspan", "7");
  expect(details.parentElement?.previousElementSibling).toBe(row);
  const detailRegion = within(details).getByRole("region", {
    name: `Detalhes de ${saved.strategy_id}`,
  });
  expect(detailRegion).toHaveTextContent("Sinais em 5m · Principal em 1h");
  expect(within(detailRegion).getByTitle(saved.id)).toHaveTextContent(
    `ID ${saved.id}`,
  );
  expect(details).toHaveTextContent("2880 candles de 5m");
  const filters = within(details).getByRole("region", {
    name: "Candles secundários e filtros de entrada",
  });
  expect(
    within(filters).queryByText("Filtros de entrada"),
  ).not.toBeInTheDocument();
  expect(
    within(filters).getByText("Corpo mínimo / amplitude").nextElementSibling,
  ).toHaveTextContent("0,25");
  expect(filters).not.toHaveTextContent("Corpo mínimo: 0.25");
  expect(
    within(filters).getByText("Candles de confirmação").nextElementSibling,
  ).toHaveTextContent("1");
  expect(
    within(filters).getByText("Candles de pausa").nextElementSibling,
  ).toHaveTextContent("12");
  expect(
    within(filters).queryByText("Período do contexto (candles principais)"),
  ).not.toBeInTheDocument();
  expect(
    within(filters).getByText("Filtro de tendência do principal")
      .nextElementSibling,
  ).toHaveTextContent("Desativado");
  expect(navigate).not.toHaveBeenCalled();
  const oldRow = comparison.getByText(historical.id).closest("tr")!;
  expect(
    oldRow.querySelector(".comparison-parameters-preview"),
  ).toHaveAttribute(
    "title",
    expect.stringContaining("5m · Contrato histórico: execução no secundário"),
  );
  const primaryRow = comparison.getByText(runs[1].id).closest("tr")!;
  await userEvent.click(
    within(primaryRow).getByRole("button", {
      name: `Ver detalhes do processamento ${runs[1].id}`,
    }),
  );
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(row).toHaveClass("selected");
  expect(row).not.toHaveClass("list-row-expanded");
  expect(primaryRow).toHaveClass("list-row-expanded");
  expect(primaryRow).not.toHaveClass("selected");
  expect(document.getElementById(details.id)).toBeNull();
  expect(
    within(primaryRow).getByRole("button", {
      name: `Ocultar detalhes do processamento ${runs[1].id}`,
    }),
  ).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const primaryToggle = within(primaryRow).getByRole("button", {
    name: `Ver detalhes do processamento ${runs[1].id}`,
  });
  expect(primaryToggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(document.getElementById(details.id)).toBeNull();
  const summaryHeading = screen.getByRole("heading", {
    name: "Resumo financeiro",
  });
  expect(document.querySelector(".detail-grid")).not.toHaveClass(
    "detail-grid-full",
  );
  expect(summaryHeading.parentElement).toHaveTextContent(
    String(saved.summary!.final_equity).replace(".", ","),
  );
});
