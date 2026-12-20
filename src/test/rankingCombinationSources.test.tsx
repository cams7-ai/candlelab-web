import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, expect, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { api, apiBase } from "../api";
import { Combinations } from "../components/Combinations";
import { NewRun } from "../components/NewRun";
import { candles, dataset, session, runs } from "../mocks/fixtures";
import type { CombinationDefinition } from "../types";
import { server } from "./setup";

vi.mock("../components/Chart", () => ({ Chart: () => <div /> }));
const raw = JSON.stringify(
  candles.map((c) => ({
    open_time_ms: c.open_time_ms,
    universe: {
      BTCUSDT: { roc: "5.123456789012", liquidity: "2000000" },
      ETHUSDT: { roc: "2", liquidity: "1000000" },
    },
  })),
);
const definition = (snapshot = raw): CombinationDefinition => ({
  name: "SMA com seleção",
  kind: "custom",
  strategy_id: null,
  parameters: {},
  buy_rule: "all",
  sell_rule: "any",
  members: [
    {
      strategy_id: "SMA_CROSS@1",
      parameters: { short_window: 2, long_window: 3 },
    },
    {
      strategy_id: "RANKING_CONFIRMATION@2",
      parameters: { auxiliary_json: snapshot },
    },
  ],
});
async function openSource() {
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Carregar fonte/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: /Carregar fonte/ }));
}
async function importSource(snapshot = raw) {
  await openSource();
  await userEvent.click(screen.getByRole("button", { name: "Enviar JSON" }));
  const file = new File([snapshot], "universo.json", {
    type: "application/json",
  });
  Object.defineProperty(file, "text", { value: async () => snapshot });
  await userEvent.upload(
    screen.getByLabelText("Arquivo de observações JSON"),
    file,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Selecionar fonte" }),
  );
}

it("importa fonte compartilhada, salva o membro @2 e reutiliza a biblioteca ao reabrir", async () => {
  const saved = await api.saveCombination(definition());
  const view = render(<Combinations navigate={vi.fn()} editId={saved.id} />);
  await screen.findByDisplayValue("SMA com seleção");
  expect(
    screen.queryByLabelText("Dados auxiliares JSON"),
  ).not.toBeInTheDocument();
  await screen.findByRole("option", { name: /demo-btc/ });
  await userEvent.selectOptions(
    screen.getByLabelText("Candles de referência do ranking"),
    dataset.id,
  );
  await importSource();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar combinação" }),
  );
  await screen.findByText("Combinação “SMA com seleção” salva.");
  const updated = (await api.combinations()).find((c) => c.id === saved.id)!;
  expect(updated.members[1].parameters.auxiliary_json).toBe(raw);
  expect(updated.members[1].auxiliary_filename).toBe("universo.json");
  expect(updated.members[1].strategy_id).toBe("RANKING_CONFIRMATION@2");
  view.unmount();
  render(<Combinations navigate={vi.fn()} editId={saved.id} />);
  await screen.findByDisplayValue("SMA com seleção");
  expect(screen.getByText(/Fonte salva: universo.json/)).toBeVisible();
  await screen.findByRole("option", { name: /demo-btc/ });
  await userEvent.selectOptions(
    screen.getByLabelText("Candles de referência do ranking"),
    dataset.id,
  );
  const option = await screen.findByRole("option", { name: /universo.json ·/ });
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Fonte de BTCUSDT" }),
    (option as HTMLOptionElement).value,
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Salvar combinação" }),
    ).toBeEnabled(),
  );
  expect(
    screen.getByText(/observações selecionadas · universo.json/),
  ).toBeVisible();
});

it.each(["official", "mock"])(
  "consulta %s com os candles da sessão e salva sem iniciar processamento",
  async (mode) => {
    const saved = await api.saveCombination(definition());
    let body: unknown;
    server.use(
      http.post(
        apiBase +
          "/external-sources/momentum-ranking/" +
          (mode === "official" ? "binance" : "mockoon"),
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({
            id: "shared-ranking",
            indicator_id: "MOMENTUM_RANKING@2",
            symbol: "BTCUSDT",
            currency: "USDT",
            name: "Universo compartilhado",
            source: "test",
            snapshot_json: raw,
            observation_count: candles.length,
            synthetic: mode === "mock",
          });
        },
      ),
    );
    const navigate = vi.fn();
    render(
      <Combinations
        navigate={navigate}
        editId={saved.id}
        returnTo={`/sessions/${session.id}/runs/new`}
      />,
    );
    await screen.findByDisplayValue("SMA com seleção");
    if (mode === "official") {
      await userEvent.click(screen.getByText("Configurar consulta oficial"));
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /Carregar fonte/ }),
        ).toBeEnabled(),
      );
      fireEvent.change(screen.getByLabelText("Período do ROC da fonte"), {
        target: { value: "7" },
      });
      fireEvent.change(screen.getByLabelText("Período da liquidez da fonte"), {
        target: { value: "12" },
      });
    }
    await openSource();
    expect(
      screen.queryByLabelText("Candles de referência do ranking"),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText(
        "Fonte da consulta de Momentum + Ranking de moedas",
      ),
      mode,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Consultar e carregar fonte" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(body).toEqual(
      mode === "official"
        ? { dataset_id: dataset.id, roc_period: 7, liquidity_period: 12 }
        : { dataset_id: dataset.id },
    );
    expect(navigate).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Salvar combinação" }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(
      (await api.combinations()).find((c) => c.id === saved.id)?.members[1]
        .auxiliary_filename,
    ).toBe("Universo compartilhado");
  },
);

it("rejeita JSON sem cobertura e preserva o snapshot salvo", async () => {
  const saved = await api.saveCombination(definition());
  render(
    <Combinations
      navigate={vi.fn()}
      editId={saved.id}
      returnTo={`/sessions/${session.id}/runs/new`}
    />,
  );
  await screen.findByDisplayValue("SMA com seleção");
  await importSource(JSON.stringify(JSON.parse(raw).slice(1)));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "exatamente uma observação",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Fechar carregamento de observações" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Salvar combinação" }),
  );
  await screen.findByText("Combinação “SMA com seleção” salva.");
  expect(
    (await api.combinations()).find((c) => c.id === saved.id)?.members[1]
      .parameters.auxiliary_json,
  ).toBe(raw);
});

it("atualiza ranking em grupo interno somente para a execução e exige cobertura da sessão", async () => {
  const inner = definition(JSON.stringify(JSON.parse(raw).slice(1)));
  const grouped: CombinationDefinition = {
    ...definition(),
    name: "Grupo com ranking",
    members: [
      { strategy_id: "", parameters: {}, combination: inner },
      {
        strategy_id: "EMA_CROSS@1",
        parameters: { short_window: 2, long_window: 3 },
      },
    ],
  };
  const saved = await api.saveCombination(grouped);
  let sent: { parameters: { definition_json: string } } | undefined;
  server.use(
    http.post(apiBase + "/sessions/:id/runs", async ({ request }) => {
      sent = (await request.json()) as typeof sent;
      return HttpResponse.json(runs[0], { status: 202 });
    }),
  );
  const navigate = vi.fn();
  render(
    <NewRun id={session.id} combinationId={saved.id} navigate={navigate} />,
  );
  const start = await screen.findByRole("button", {
    name: "Iniciar processamento",
  });
  expect(start).toBeDisabled();
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Editar parâmetros para esta execução",
    }),
  );
  await importSource();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(start).toBeEnabled();
  await userEvent.click(start);
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  const snapshot = JSON.parse(
    sent!.parameters.definition_json,
  ) as CombinationDefinition;
  expect(
    snapshot.members[0].combination?.members[1].parameters.auxiliary_json,
  ).toBe(raw);
  expect(snapshot.members[0].combination?.members[1].auxiliary_filename).toBe(
    "universo.json",
  );
  expect(
    (await api.combinations()).find((c) => c.id === saved.id)?.members[0]
      .combination?.members[1].parameters.auxiliary_json,
  ).toBe(inner.members[1].parameters.auxiliary_json);
});
