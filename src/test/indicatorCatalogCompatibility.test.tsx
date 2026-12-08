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
import { IndicatorSelection } from "../components/IndicatorSelection";
import {
  indicatorCatalog,
  indicatorCompatibilityDefinitions,
} from "../mocks/reportCatalog";
import { selectIndicator } from "./helpers/selectIndicator";
import { server } from "./setup";

const definitions = [...indicatorCatalog, ...indicatorCompatibilityDefinitions];

it("preserva a seleção histórica quando a descrição do alias falha e permite retentar", async () => {
  let unavailable = true;
  server.use(
    http.get(apiBase + "/indicators/" + encodeURIComponent("EMA@1"), () =>
      unavailable
        ? HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Descrição temporariamente indisponível",
                details: [],
              },
            },
            { status: 503 },
          )
        : HttpResponse.json(
            indicatorCompatibilityDefinitions.find(
              (item) => item.id === "EMA@1",
            ),
          ),
    ),
  );
  const onChange = vi.fn();
  render(
    <IndicatorSelection
      value={[
        {
          key: "legacy",
          indicator_id: "EMA@1",
          parameters: { period: 3 },
          outputs: ["value"],
        },
      ]}
      onChange={onChange}
      disabled={false}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Descrição temporariamente indisponível",
  );
  expect(onChange).not.toHaveBeenCalled();
  unavailable = false;
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  expect(
    await screen.findByLabelText("legacy · Período", { exact: true }),
  ).toHaveValue("3");
  expect(onChange).not.toHaveBeenCalled();
});

it("oferece uma opção por família e preserva estudos de timeframes distintos", async () => {
  render(<IndicatorSelection value={[]} onChange={vi.fn()} disabled={false} />);
  const trigger = await screen.findByRole("button", {
    name: "Selecionar indicador",
  });
  await waitFor(() => expect(trigger).toBeEnabled());
  await userEvent.click(trigger);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getAllByRole("radio")).toHaveLength(indicatorCatalog.length);
  for (const id of [
    "RETURN_CORRELATION@1",
    "MA_RIBBON@1",
    "ANCHORED_VWAP@1",
    "ANCHORED_VWAP@2",
    "PIVOTS_STANDARD@1",
    "DAILY_TWAP@1",
    "EMA@1",
    "EMA@2",
    "MACD@1",
    "MACD@2",
    "DONCHIAN@1",
    "DONCHIAN@2",
    "TECHNICAL_RATINGS_MA@1",
    "TECHNICAL_RATINGS@2",
    "VWAP@1",
    "VWAP_PERIODIC@1",
  ]) {
    expect(
      dialog.queryByRole("radio", {
        name: (name) => name.endsWith(` · ${id}`),
      }),
    ).not.toBeInTheDocument();
  }
  for (const id of [
    "CORRELATION@2",
    "MA_RIBBON@2",
    "PIVOTS_STANDARD@2",
    "TWAP@2",
    "EMA@3",
    "MACD@3",
    "DONCHIAN@3",
    "ANCHORED_VWAP@3",
    "TECHNICAL_RATINGS@3",
    "TECHNICAL_RATINGS_MTF@1",
  ]) {
    expect(
      dialog.getByRole("radio", { name: (name) => name.endsWith(` · ${id}`) }),
    ).toBeInTheDocument();
  }
});

it("mantém a seleção legada e seus parâmetros ao editar uma análise existente", async () => {
  const onChange = vi.fn();
  const legacy = {
    key: "corr",
    indicator_id: "RETURN_CORRELATION@1",
    parameters: {
      period: 30,
      returns_lag: 1,
      comparison_symbol: "ETHUSDT",
      comparison_json: "[]",
    },
  };
  render(
    <IndicatorSelection
      value={[legacy]}
      onChange={onChange}
      disabled={false}
    />,
  );
  const period = await screen.findByLabelText("corr · Período", {
    exact: true,
  });
  expect(period).toHaveValue("30");
  expect(
    screen.queryByRole("combobox", { name: "corr · Mode" }),
  ).not.toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(period, { target: { value: "15" } });
  expect(onChange).toHaveBeenCalledExactlyOnceWith([
    { ...legacy, parameters: { ...legacy.parameters, period: "15" } },
  ]);
  expect(legacy.parameters.period).toBe(30);
});

it("permite usar a correlação antiga quando a API ainda não oferece @2", async () => {
  server.use(
    http.get(apiBase + "/indicators", () =>
      HttpResponse.json({
        items: definitions.filter((item) => item.id !== "CORRELATION@2"),
      }),
    ),
  );
  const onChange = vi.fn();
  render(
    <IndicatorSelection value={[]} onChange={onChange} disabled={false} />,
  );
  await selectIndicator("RETURN_CORRELATION@1");
  await userEvent.click(
    screen.getByRole("button", { name: "Adicionar indicador" }),
  );
  expect(onChange).toHaveBeenCalledExactlyOnceWith([
    {
      key: "indicador_1",
      indicator_id: "RETURN_CORRELATION@1",
      parameters: definitions.find(
        (item) => item.id === "RETURN_CORRELATION@1",
      )!.defaults,
    },
  ]);
});

const additionalPairs = [
  ["MA_RIBBON@1", "MA_RIBBON@2"],
  ["ANCHORED_VWAP@1", "ANCHORED_VWAP@3"],
  ["PIVOTS_STANDARD@1", "PIVOTS_STANDARD@2"],
  ["DAILY_TWAP@1", "TWAP@2"],
  ["EMA@1", "EMA@3"],
  ["EMA@2", "EMA@3"],
  ["MACD@1", "MACD@3"],
  ["MACD@2", "MACD@3"],
  ["DONCHIAN@1", "DONCHIAN@3"],
  ["DONCHIAN@2", "DONCHIAN@3"],
  ["TECHNICAL_RATINGS_MA@1", "TECHNICAL_RATINGS@3"],
  ["TECHNICAL_RATINGS@2", "TECHNICAL_RATINGS@3"],
  ["ANCHORED_VWAP@2", "ANCHORED_VWAP@3"],
  ["VWAP@1", "ANCHORED_VWAP@3"],
  ["VWAP_PERIODIC@1", "ANCHORED_VWAP@3"],
];

it.each(additionalPairs)(
  "adiciona %s pela versão %s sem converter a seleção histórica",
  async (oldId, newId) => {
    const oldDefinition = definitions.find((item) => item.id === oldId)!;
    const newDefinition = indicatorCatalog.find((item) => item.id === newId)!;
    const parameters: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(oldDefinition.defaults)) {
      if (value !== undefined) parameters[key] = value;
    }
    const legacy = {
      key: "historico",
      indicator_id: oldId,
      parameters,
      outputs: [oldDefinition.outputs[0]],
    };
    const onChange = vi.fn();
    render(
      <IndicatorSelection
        value={[legacy]}
        onChange={onChange}
        disabled={false}
      />,
    );
    await screen.findByRole("group", {
      name: `${oldDefinition.name} (historico)`,
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", {
        name: `Saída ${oldDefinition.outputs[0]} de historico`,
      }),
    ).toBeChecked();
    await selectIndicator(newId);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      legacy,
      {
        key: "indicador_1",
        indicator_id: newId,
        parameters: newDefinition.defaults,
      },
    ]);
  },
);

it.each(additionalPairs)(
  "mantém %s selecionável se a API não oferece %s",
  async (oldId, newId) => {
    server.use(
      http.get(apiBase + "/indicators", () =>
        HttpResponse.json({
          items: definitions.filter(
            (item) =>
              item.id !== newId &&
              !(oldId === "ANCHORED_VWAP@1" && item.id === "ANCHORED_VWAP@2"),
          ),
        }),
      ),
    );
    const onChange = vi.fn();
    render(
      <IndicatorSelection value={[]} onChange={onChange} disabled={false} />,
    );
    await selectIndicator(oldId);
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar indicador" }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      {
        key: "indicador_1",
        indicator_id: oldId,
        parameters: definitions.find((item) => item.id === oldId)!.defaults,
      },
    ]);
  },
);
