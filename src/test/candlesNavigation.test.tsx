import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import App from "../App";
import { http, HttpResponse } from "msw";
import { apiBase } from "../api";
import { dataset } from "../mocks/fixtures";
import { datasetName, utc } from "../utils";
import { server } from "./setup";

it("abre a lista de candles e navega para o cadastro e de volta sem formulários na lista", async () => {
  location.hash = "/candles";
  render(<App />);
  await screen.findByRole("table", { name: "Conjuntos de candles carregados" });
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Símbolo *")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Novos candles" }));
  await screen.findByRole("heading", { name: "Novos candles" });
  expect(location.hash).toBe("#/candles/new");
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  expect(
    screen.getByRole("tab", { name: "Buscar na Binance" }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    within(
      screen.getByRole("navigation", { name: "Navegação principal" }),
    ).getByRole("link", { name: "Candles" }),
  ).toHaveClass("active");
  await userEvent.click(screen.getByRole("tab", { name: "Enviar JSON" }));
  await screen.findByLabelText(/Arquivo JSON/);
  await userEvent.click(
    screen.getByRole("link", { name: "Voltar para Candles" }),
  );
  await screen.findByRole("table");
  expect(location.hash).toBe("#/candles");
});

it("permite abrir o cadastro pela URL e ver os candles após a importação", async () => {
  location.hash = "/candles/new";
  render(<App />);
  await screen.findByLabelText("Símbolo *");
  await userEvent.click(screen.getByRole("tab", { name: "Enviar JSON" }));
  const rows = [
    [
      1787097600000,
      "1",
      "2",
      "1",
      "2",
      "1",
      1787097899999,
      "2",
      1,
      "1",
      "2",
      "0",
    ],
  ];
  await userEvent.upload(
    screen.getByLabelText(/Arquivo JSON/),
    new File([JSON.stringify(rows)], "nova-fonte.json", {
      type: "application/json",
    }),
  );
  fireEvent.submit(
    screen.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  await screen.findByText("Importação concluída");
  expect(screen.getByRole("button", { name: "Criar sessão" })).toBeEnabled();
  await userEvent.click(
    screen.getByRole("link", { name: "Ver candles carregados" }),
  );
  await screen.findByRole("button", { name: "nova-fonte.json" });
  expect(location.hash).toBe("#/candles");
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
});

it("volta à lista sem criar dados quando o cadastro é cancelado", async () => {
  location.hash = "/candles/new";
  render(<App />);
  await screen.findByLabelText("Símbolo *");
  await userEvent.click(
    screen.getByRole("link", { name: "Voltar para Candles" }),
  );
  await waitFor(() => expect(location.hash).toBe("#/candles"));
  await screen.findByRole("table");
});

it("exibe o retorno à lista ao abrir Nova sessão pelo botão da lista de Sessões", async () => {
  location.hash = "/sessions";
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Nova sessão" }),
  );
  const back = await screen.findByRole("link", {
    name: "Voltar para Sessões",
  });
  expect(back).toHaveAttribute("href", "#/sessions");
  await userEvent.click(back);
  await screen.findByRole("heading", { name: "Sessões" });
});

it("oculta o retorno ao criar sessão após cadastrar candles e mantém a origem na URL", async () => {
  location.hash = "/candles/new";
  const view = render(<App />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Buscar candles" }),
  );
  await screen.findByText("Dados disponíveis");
  await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
  await screen.findByRole("heading", { name: "Nova sessão" });
  expect(location.hash).toContain("&from=candles-new");
  expect(
    screen.queryByRole("link", { name: "Voltar para Sessões" }),
  ).not.toBeInTheDocument();
  const selected = (
    (await screen.findByLabelText("Conjunto de candles")) as HTMLSelectElement
  ).value;
  expect(selected).not.toBe("");
  view.unmount();
  render(<App />);
  await screen.findByLabelText("Conjunto de candles");
  expect(screen.getByLabelText("Conjunto de candles")).toHaveValue(selected);
  expect(
    screen.queryByRole("link", { name: "Voltar para Sessões" }),
  ).not.toBeInTheDocument();
});

it("oculta secundários da listagem e sinaliza o vínculo na linha principal", async () => {
  const secondary = {
    ...dataset,
    id: "secondary-list",
    name: "Candles secundários BTC",
    interval: "1m",
    candle_count: 2500,
  };
  const independent = {
    ...dataset,
    id: "independent",
    name: "Conjunto independente",
  };
  server.use(
    http.get(apiBase + "/datasets", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.has("cursor")
          ? { items: [secondary], next_cursor: null }
          : { items: [dataset, independent], next_cursor: "secondary-page" },
      ),
    ),
    http.get(apiBase + "/datasets/:id/visual-sources", ({ params }) =>
      HttpResponse.json({
        items: params.id === dataset.id ? [secondary] : [],
        next_cursor: null,
      }),
    ),
  );
  location.hash = "/candles";
  render(<App />);
  const table = within(await screen.findByRole("table"));
  expect(table.getAllByRole("row")).toHaveLength(3);
  expect(
    table.queryByRole("button", { name: secondary.name }),
  ).not.toBeInTheDocument();
  const mainRow = within(
    table.getByRole("button", { name: datasetName(dataset) }).closest("tr")!,
  );
  expect(
    mainRow.getByRole("img", { name: "Possui candles secundários" }),
  ).toHaveAttribute("title", "Possui candles secundários");
  const independentRow = within(
    table.getByRole("button", { name: independent.name }).closest("tr")!,
  );
  expect(
    independentRow.queryByRole("img", { name: "Possui candles secundários" }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    table.getByRole("button", {
      name: `Ver detalhes do conjunto ${datasetName(dataset)}`,
    }),
  );
  const secondaryDetails = within(
    table.getByRole("region", { name: "Candles secundários vinculados" }),
  );
  expect(secondaryDetails.getByText(secondary.name)).toBeInTheDocument();
  expect(secondaryDetails.getByText("BTC/USDT · 1m")).toBeInTheDocument();
  expect(secondaryDetails.getByText("2.500 candles")).toBeInTheDocument();
  expect(secondaryDetails.getByText(secondary.source)).toBeInTheDocument();
  expect(
    secondaryDetails.getByText(utc(secondary.first_open_time_ms)),
  ).toBeInTheDocument();
  expect(
    secondaryDetails.getByText(utc(secondary.last_open_time_ms)),
  ).toBeInTheDocument();
  await userEvent.click(
    table.getByRole("button", {
      name: `Ver detalhes do conjunto ${independent.name}`,
    }),
  );
  const independentDetails = within(
    table.getByText(independent.id).closest("td")!,
  );
  expect(
    table.queryByRole("region", { name: "Candles secundários vinculados" }),
  ).not.toBeInTheDocument();
  expect(
    table.getByRole("button", {
      name: `Ver detalhes do conjunto ${datasetName(dataset)}`,
    }),
  ).toHaveAttribute("aria-expanded", "false");
  expect(
    independentDetails.queryByRole("heading", { name: "Candles secundários" }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    table.getByRole("button", { name: datasetName(dataset) }),
  );
  const card = within(
    screen
      .getByRole("heading", { name: "Conjunto selecionado" })
      .closest("aside")!,
  );
  expect(await card.findByText(secondary.name)).toBeInTheDocument();
  expect(card.getByText("2.500 candles")).toBeInTheDocument();
  await userEvent.click(table.getByRole("button", { name: independent.name }));
  expect(
    await card.findByText("Nenhum conjunto secundário vinculado."),
  ).toBeInTheDocument();
  await userEvent.type(screen.getByRole("searchbox"), secondary.name);
  expect(
    screen.getByText("Nenhum conjunto encontrado para os filtros informados."),
  ).toBeInTheDocument();
});
