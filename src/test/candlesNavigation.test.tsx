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
    screen.getByRole("button", { name: "Ver candles carregados" }),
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
