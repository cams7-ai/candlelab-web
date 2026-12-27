import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { RunInputDetails } from "../components/RunInputDetails";
import { dataset, runs, session, strategies } from "../mocks/fixtures";
import { defaultExecution } from "../execution";
import { defaultSecondaryFilters } from "../secondarySignals";
import { auxiliaryMarker, auxiliaryRun } from "./fixtures/auxiliaryRun";
import {
  strategyDefinitions,
  strategyReferences,
} from "../strategyDefinitions";

it.each([true, false, undefined])(
  "mostra somente o valor ou o estado desativado dos filtros secundários (%s)",
  (enabled) => {
    const run = {
      ...runs[0],
      policy: {
        secondary_dataset_id: "secondary-source",
        secondary_interval: "5m",
        secondary_signals: JSON.stringify({
          ...defaultSecondaryFilters,
          dataset_id: "secondary-source",
          interval: "5m",
          trend_filter: enabled,
          confirmation_filter: enabled,
          body_filter: enabled,
          cooldown_filter: enabled,
          cooldown_bars: 0,
        }),
      },
    };
    render(
      <RunInputDetails
        run={run}
        session={session}
        dataset={dataset}
        strategies={strategies}
      />,
    );
    const filters = within(
      screen.getByRole("region", {
        name: "Candles secundários e filtros de entrada",
      }),
    );
    for (const [flag, label, value] of [
      [
        "Filtro de tendência do principal",
        "Período do contexto (candles principais)",
        "20",
      ],
      ["Filtro de confirmação", "Candles de confirmação", "2"],
      ["Filtro de corpo mínimo", "Corpo mínimo / amplitude", "0,25"],
      ["Pausa entre entradas", "Candles de pausa", "0"],
    ]) {
      const shown = enabled === false ? flag : label;
      const hidden = enabled === false ? label : flag;
      expect(filters.getByText(shown).nextElementSibling).toHaveTextContent(
        enabled === false ? "Desativado" : value,
      );
      expect(filters.queryByText(hidden)).not.toBeInTheDocument();
    }
  },
);

it("mostra os parâmetros da combinação e do contrato comum sem expor o conteúdo do arquivo auxiliar", async () => {
  const run = {
    ...auxiliaryRun("nested"),
    policy: {
      execution_profile: JSON.stringify({
        ...defaultExecution,
        allocation_pct: "80",
        intrabar_dataset_id: "fonte-intrabar",
      }),
    },
  };
  const original = structuredClone(run);
  const definitions = await strategyDefinitions(
    strategies,
    strategyReferences(run),
    new AbortController().signal,
  );
  render(
    <RunInputDetails
      run={run}
      session={session}
      dataset={dataset}
      strategies={definitions}
    />,
  );
  const inputs = screen.getByRole("region", { name: "Parâmetros de entrada" });
  expect(inputs).toHaveTextContent("Regra de compra");
  expect(inputs).toHaveTextContent("ranking-importado.json");
  expect(inputs).toHaveTextContent("1 observação importada");
  expect(inputs).not.toHaveTextContent(auxiliaryMarker);
  const execution = screen.getByRole("region", {
    name: "Contrato comum de execução",
  });
  expect(
    within(execution).getByText("Orçamento por entrada (%)").nextElementSibling,
  ).toHaveTextContent("80");
  expect(execution).toHaveTextContent("Liquidar posição");
  expect(execution).not.toHaveTextContent("fonte-intrabar");
  await userEvent.click(
    screen.getByText("Identificadores", { selector: "summary" }),
  );
  expect(
    screen.getByText("Fonte intrabar").nextElementSibling,
  ).toHaveTextContent("fonte-intrabar");
  expect(run).toEqual(original);
});

it("prioriza o contexto e copia identificadores completos sem arredondar o capital", async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  const run = {
    ...runs[0],
    policy: {
      secondary_dataset_id: "hash-secundario-completo",
      secondary_interval: "5m",
    },
  };
  render(
    <RunInputDetails
      run={run}
      session={{ ...session, initial_cash: "10000.123456789012345678" }}
      dataset={dataset}
      strategies={strategies}
    />,
  );
  const context = screen.getByRole("region", {
    name: "Contexto do processamento",
  });
  expect(context).toHaveTextContent("BTC/USDT");
  expect(context).toHaveTextContent("10.000,123456789012345678 USDT");
  expect(context).not.toHaveTextContent(run.id);
  expect(
    within(context)
      .getByText("Período (UTC)")
      .nextElementSibling?.querySelectorAll("time"),
  ).toHaveLength(2);
  const secondary = screen.getByRole("region", {
    name: "Candles secundários e filtros de entrada",
  });
  expect(
    within(secondary).getByText("Intervalo dos sinais").nextElementSibling,
  ).toHaveTextContent(/^5m$/);
  expect(secondary).not.toHaveTextContent("hash-secundario-completo");
  expect(
    screen.getByRole("button", {
      name: "Copiar identificador do processamento",
    }),
  ).not.toBeVisible();
  await user.click(
    screen.getByText("Identificadores", { selector: "summary" }),
  );
  await user.click(
    screen.getByRole("button", {
      name: "Copiar identificador dos candles secundários",
    }),
  );
  expect(writeText).toHaveBeenLastCalledWith("hash-secundario-completo");
  expect(screen.getByRole("status")).toHaveTextContent("Copiado.");
  writeText.mockRejectedValueOnce(new Error("blocked"));
  await user.click(
    screen.getByRole("button", {
      name: "Copiar identificador do processamento",
    }),
  );
  expect(
    screen.getByText("Não foi possível copiar. Selecione e copie o texto."),
  ).toBeInTheDocument();
  expect(screen.getByText(run.id, { selector: "code" })).toBeVisible();
  writeText.mockRestore();
});

it("exibe parâmetros e saídas de cada indicador de uma análise", async () => {
  const run = {
    ...runs[0],
    kind: "analysis" as const,
    strategy_id: "INDICATOR_ANALYSIS@1",
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "media",
            indicator_id: "SMA@1",
            parameters: { period: 17 },
            outputs: ["value"],
          },
        ],
      }),
    },
  };
  render(
    <RunInputDetails
      run={run}
      session={session}
      dataset={dataset}
      strategies={strategies}
    />,
  );
  const indicator = screen.getByRole("region", { name: "Parâmetros de media" });
  expect(await within(indicator).findByText("17")).toBeInTheDocument();
  expect(indicator).toHaveTextContent("Séries exibidas");
  expect(
    screen.queryByRole("region", { name: "Contrato comum de execução" }),
  ).not.toBeInTheDocument();
});
