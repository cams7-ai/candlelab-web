import {
  render,
  screen,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import App from "../App";
import { apiBase } from "../api";
import { dataset } from "../mocks/fixtures";
import { datasetName } from "../utils";
import { server } from "./setup";

const auxiliary = {
  ...dataset,
  id: "editable-auxiliary",
  name: "Fonte secundária 1m",
  interval: "1m",
  candle_count: dataset.candle_count * 5,
  last_open_time_ms: dataset.last_open_time_ms + 240000,
};
const root = apiBase + `/datasets/${dataset.id}/visual-sources`;
function editor(
  options: {
    linked?: boolean;
    used?: boolean;
    primarySession?: boolean;
    race?: boolean;
    reused?: boolean;
  } = {},
) {
  let linked = options.linked ?? true;
  let reject = options.race ?? false;
  const calls: string[] = [];
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({
        items: [dataset, ...(linked ? [auxiliary] : [])],
        next_cursor: null,
      }),
    ),
    http.get(root, () =>
      HttpResponse.json({
        items: linked ? [auxiliary] : [],
        next_cursor: null,
      }),
    ),
    http.get(root + `/${auxiliary.id}/usage`, () =>
      HttpResponse.json({
        reused: options.reused ?? false,
        unlink_only: options.reused ?? false,
        runs: options.used
          ? [
              {
                id: "processing",
                session_id: "visual-session",
                status: "completed",
              },
            ]
          : [],
        primary_sessions: options.primarySession
          ? [{ id: "primary-session", name: "Sessão principal" }]
          : [],
      }),
    ),
    http.post(apiBase + "/datasets/binance", async ({ request }) => {
      const body = (await request.json()) as { interval: string };
      calls.push(`acquire:${body.interval}`);
      return HttpResponse.json(auxiliary);
    }),
    http.post(root, async ({ request }) => {
      const body = (await request.json()) as { dataset_id: string };
      calls.push(`link:${body.dataset_id}`);
      linked = true;
      return HttpResponse.json(auxiliary);
    }),
    http.delete(root + `/${auxiliary.id}`, () => {
      calls.push("delete");
      if (reject)
        return HttpResponse.json(
          {
            error: {
              code: "DATASET_IN_USE",
              message: "Processamento criado durante a exclusão.",
              details: [],
            },
          },
          { status: 409 },
        );
      linked = false;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return {
    calls,
    allowDelete: () => {
      reject = false;
    },
  };
}

it("abre a edição pelo ícone da listagem e mantém o principal", async () => {
  editor();
  location.hash = "/candles";
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Editar conjunto ${datasetName(dataset)}`,
    }),
  );
  expect(location.hash).toBe(`#/candles/${dataset.id}/edit`);
  await screen.findByRole("heading", { name: "Editar candles" });
  expect(
    await screen.findByRole("region", { name: auxiliary.name }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Conjunto selecionado" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("link", { name: "Voltar para Candles" }),
  );
  await screen.findByRole("table");
});

it("cadastra e vincula uma fonte secundária com a cobertura completa do principal", async () => {
  const { calls } = editor({ linked: false });
  location.hash = `/candles/${dataset.id}/edit`;
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Cadastrar candles secundários",
    }),
  );
  await screen.findByRole("button", { name: "Buscar candles" });
  expect(screen.getByLabelText("Símbolo *")).toBeDisabled();
  expect(screen.getByLabelText("Intervalo *")).toHaveValue("1m");
  expect(
    Date.parse(
      (screen.getByLabelText("Fim (UTC)") as HTMLInputElement).value + "Z",
    ),
  ).toBe(dataset.last_open_time_ms + 240000);
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  await screen.findByText(
    "Candles secundários cadastrados e vinculados ao principal.",
  );
  expect(calls).toEqual(["acquire:1m", `link:${auxiliary.id}`]);
  expect(
    await screen.findByRole("region", { name: auxiliary.name }),
  ).toBeInTheDocument();
});

it.each(["3m", "30m"])(
  "seleciona %s como secundário de 1h e cobre o último candle principal",
  async (interval) => {
    editor({ linked: false });
    const main = {
      ...dataset,
      interval: "1h",
      candle_count: 2,
      last_open_time_ms: dataset.first_open_time_ms + 3600000,
    };
    server.use(
      http.get(apiBase + `/datasets/${dataset.id}`, () =>
        HttpResponse.json(main),
      ),
    );
    location.hash = `/candles/${dataset.id}/edit`;
    render(<App />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Cadastrar candles secundários",
      }),
    );
    const selector = await screen.findByLabelText(
      "Intervalo do gráfico secundário",
    );
    expect(
      within(selector)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["1m", "3m", "5m", "15m", "30m"]);
    await userEvent.selectOptions(selector, interval);
    const sourceInterval = await screen.findByLabelText("Intervalo *");
    expect(sourceInterval).toHaveValue(interval);
    expect(sourceInterval).toBeDisabled();
    const sourceMs = interval === "3m" ? 180000 : 1800000;
    expect(
      Date.parse(
        (screen.getByLabelText("Fim (UTC)") as HTMLInputElement).value + "Z",
      ),
    ).toBe(main.last_open_time_ms + 3600000 - sourceMs);
  },
);

it.each(["used", "primarySession"] as const)(
  "bloqueia a exclusão quando houver uso: %s",
  async (reason) => {
    editor({ [reason]: true });
    location.hash = `/candles/${dataset.id}/edit`;
    render(<App />);
    expect(
      await screen.findByRole("button", {
        name: `Excluir secundário ${auxiliary.name}`,
      }),
    ).toBeDisabled();
  },
);

it("confirma a exclusão e preserva os dados após cancelamento ou rejeição do servidor", async () => {
  const control = editor({ race: true });
  location.hash = `/candles/${dataset.id}/edit`;
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Excluir secundário ${auxiliary.name}`,
    }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Cancelar",
    }),
  );
  expect(control.calls).toEqual([]);
  await userEvent.click(
    screen.getByRole("button", {
      name: `Excluir secundário ${auxiliary.name}`,
    }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir candles secundários",
    }),
  );
  await screen.findByText("Processamento criado durante a exclusão.");
  expect(
    screen.getByRole("region", { name: auxiliary.name }),
  ).toBeInTheDocument();
  control.allowDelete();
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir candles secundários",
    }),
  );
  await screen.findByText("Conjunto secundário e seus candles excluídos.");
  await screen.findByText("Nenhum conjunto secundário vinculado.");
  expect(control.calls).toEqual(["delete", "delete"]);
});

it("mostra falhas no vínculo sem anunciar cadastro concluído", async () => {
  editor({ linked: false });
  server.use(
    http.post(root, () =>
      HttpResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Cobertura auxiliar incompleta.",
            details: [],
          },
        },
        { status: 422 },
      ),
    ),
  );
  location.hash = `/candles/${dataset.id}/edit`;
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Cadastrar candles secundários",
    }),
  );
  fireEvent.submit(
    (await screen.findByRole("button", { name: "Buscar candles" })).closest(
      "form",
    )!,
  );
  await screen.findByText("Cobertura auxiliar incompleta.");
  expect(
    screen.queryByText(
      "Candles secundários cadastrados e vinculados ao principal.",
    ),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buscar candles" })).toBeEnabled();
});

it("oculta intervalos cadastrados, bloqueia o cadastro quando todos estão preenchidos e libera o intervalo excluído", async () => {
  const main = { ...dataset, interval: "1h" };
  let sources = [
    { ...auxiliary, id: "existing-5m", name: "Fonte 5m", interval: "5m" },
    { ...auxiliary, id: "existing-15m", name: "Fonte 15m", interval: "15m" },
  ];
  server.use(
    http.get(apiBase + `/datasets/${dataset.id}`, () =>
      HttpResponse.json(main),
    ),
    http.get(root, () =>
      HttpResponse.json({ items: sources, next_cursor: null }),
    ),
    http.get(root + "/:auxiliary/usage", () =>
      HttpResponse.json({ runs: [], primary_sessions: [] }),
    ),
    http.delete(root + "/:auxiliary", ({ params }) => {
      sources = sources.filter((source) => source.id !== params.auxiliary);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  location.hash = `/candles/${dataset.id}/edit`;
  const view = render(<App />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Cadastrar candles secundários",
    }),
  );
  const select = screen.getByLabelText("Intervalo do gráfico secundário");
  expect(
    within(select)
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["1m", "3m", "30m"]);
  view.unmount();
  sources.push({ ...auxiliary, id: "existing-1m", name: "Fonte 1m" });
  sources.push({
    ...auxiliary,
    id: "existing-3m",
    name: "Fonte 3m",
    interval: "3m",
  });
  sources.push({
    ...auxiliary,
    id: "existing-30m",
    name: "Fonte 30m",
    interval: "30m",
  });
  render(<App />);
  expect(
    await screen.findByRole("button", {
      name: "Cadastrar candles secundários",
    }),
  ).toBeDisabled();
  expect(
    within(
      screen.getByRole("region", { name: "Gerenciar candles secundários" }),
    )
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual([
    "BTC/USDT · 1m",
    "BTC/USDT · 3m",
    "BTC/USDT · 5m",
    "BTC/USDT · 15m",
    "BTC/USDT · 30m",
  ]);
  expect(
    screen.getByText(
      "Todos os intervalos secundários compatíveis já estão cadastrados.",
    ),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Excluir secundário Fonte 1m" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Excluir candles secundários",
    }),
  );
  await screen.findByText("Conjunto secundário e seus candles excluídos.");
  const add = await screen.findByRole("button", {
    name: "Cadastrar candles secundários",
  });
  expect(
    screen.queryByLabelText("Intervalo do gráfico secundário"),
  ).not.toBeInTheDocument();
  await userEvent.click(add);
  const restoredInterval = await screen.findByLabelText(
    "Intervalo do gráfico secundário",
  );
  expect(restoredInterval).toHaveValue("1m");
  expect(
    within(screen.getByLabelText("Intervalo do gráfico secundário"))
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["1m"]);
});

it("permite remover apenas o vínculo de uma fonte reutilizada com processamentos e indica a origem", async () => {
  const control = editor({ used: true, reused: true });
  location.hash = `/candles/${dataset.id}/edit`;
  render(<App />);
  const remove = await screen.findByRole("button", {
    name: `Excluir secundário ${auxiliary.name}`,
  });
  expect(remove).toBeEnabled();
  const marker = screen.getByRole("img", {
    name: /Cadastrado anteriormente e reutilizado/,
  });
  expect(marker).toHaveAttribute(
    "title",
    expect.stringContaining("Apenas o vínculo será removido"),
  );
  await userEvent.click(remove);
  const dialog = within(screen.getByRole("alertdialog"));
  expect(
    dialog.getByText(
      /seus candles, sessões e processamentos serão preservados/,
    ),
  ).toBeInTheDocument();
  await userEvent.click(
    dialog.getByRole("button", { name: "Remover vínculo" }),
  );
  await screen.findByText(
    "Vínculo secundário removido. O conjunto e seus candles foram preservados.",
  );
  expect(control.calls).toEqual(["delete"]);
  const add = await screen.findByRole("button", {
    name: "Cadastrar candles secundários",
  });
  expect(
    screen.queryByLabelText("Intervalo do gráfico secundário"),
  ).not.toBeInTheDocument();
  await userEvent.click(add);
  expect(
    await screen.findByLabelText("Intervalo do gráfico secundário"),
  ).toHaveValue("1m");
});
