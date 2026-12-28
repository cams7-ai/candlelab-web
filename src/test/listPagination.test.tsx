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
import { Acquisition } from "../components/Acquisition";
import { Strategies } from "../components/Strategies";
import { Sessions } from "../components/Sessions";
import { dataset, session, strategies } from "../mocks/fixtures";
import { server } from "./setup";

it.each(["Candles", "Estratégias"])(
  "busca a sequência completa apenas no nome em %s",
  async (label) => {
    const base = label === "Candles" ? dataset : strategies[0];
    const items = [
      { ...base, id: "item-07", name: "Versão - 03 - Mean Reversion" },
      { ...base, id: "scalping", name: "Versão -  07 - Scalping" },
      { ...base, id: "reordered", name: "07 - Versão - Outra" },
      { ...base, id: "versao - 07", name: "Outra" },
    ].map((item) => ({
      ...item,
      ...(label === "Candles"
        ? { secondary_source_ids: [], is_secondary: false }
        : {}),
      rules: "versao - 07",
      source: "versao - 07",
    }));
    server.use(
      http.get(
        apiBase + (label === "Candles" ? "/datasets" : "/strategies"),
        () => HttpResponse.json({ items, next_cursor: null }),
      ),
    );
    if (label === "Candles") render(<Acquisition navigate={vi.fn()} />);
    else render(<Strategies />);
    const table = within(await screen.findByRole("table"));
    const search = screen.getByRole("searchbox", {
      name:
        label === "Candles"
          ? "Buscar conjuntos de candles"
          : "Buscar estratégias",
    });
    await userEvent.type(search, "  VERSAO - 07  ");
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(table.getByText("Versão - 07 - Scalping")).toBeVisible();
    await userEvent.clear(search);
    expect(table.getAllByRole("row")).toHaveLength(5);
  },
);

it.each(["Candles carregados", "Catálogo", "Sessões"])(
  "pagina %s e reinicia a página ao buscar ou alterar o tamanho",
  async (label) => {
    const items = Array.from({ length: 61 }, (_, index) => ({
      ...(label === "Candles carregados"
        ? dataset
        : label === "Catálogo"
          ? strategies[0]
          : session),
      ...(label === "Candles carregados"
        ? { secondary_source_ids: [], is_secondary: false }
        : {}),
      id: `item-${index}`,
      name: `Registro ${String(index).padStart(2, "0")}`,
    }));
    const endpoint =
      label === "Candles carregados"
        ? "/datasets"
        : label === "Catálogo"
          ? "/strategies"
          : "/sessions";
    if (label === "Catálogo") items.reverse();
    server.use(
      http.get(apiBase + endpoint, () =>
        HttpResponse.json({ items, next_cursor: null }),
      ),
      http.get(apiBase + "/sessions/:id/runs", () =>
        HttpResponse.json({ items: [], next_cursor: null }),
      ),
    );
    if (label === "Candles carregados") {
      render(<Acquisition navigate={vi.fn()} />);
    } else if (label === "Catálogo") render(<Strategies />);
    else render(<Sessions navigate={vi.fn()} />);
    const table = within(await screen.findByRole("table"));
    expect(table.getAllByRole("row")).toHaveLength(51);
    if (label === "Catálogo") {
      expect(
        table.getByRole("columnheader", { name: "Estratégia" }),
      ).toHaveAttribute("aria-sort", "ascending");
      expect(table.getAllByRole("row")[1]).toHaveTextContent("Registro 00");
    }
    const nav = within(
      screen.getByRole("navigation", { name: `Paginação: ${label}` }),
    );
    expect(nav.getByRole("button", { name: "Anterior" })).toBeDisabled();
    await userEvent.click(nav.getByRole("button", { name: "Próxima" }));
    expect(table.getAllByRole("row")).toHaveLength(12);
    expect(table.getByText("Registro 60")).toBeInTheDocument();
    const sortColumn =
      label === "Candles carregados"
        ? "Nome"
        : label === "Catálogo"
          ? "Estratégia"
          : "Sessão";
    const header = table.getByRole("columnheader", { name: sortColumn });
    if (label === "Catálogo" || label === "Sessões") {
      await userEvent.click(within(header).getByRole("button"));
      expect(header).toHaveAttribute("aria-sort", "descending");
      expect(table.getAllByRole("row")[1]).toHaveTextContent("Registro 60");
    }
    await userEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByLabelText(`Página: ${label}`)).toHaveValue(1);
    expect(table.getAllByRole("row")[1]).toHaveTextContent("Registro 00");
    await userEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(table.getAllByRole("row")[1]).toHaveTextContent("Registro 60");
    await userEvent.click(nav.getByRole("button", { name: "Última" }));
    expect(table.getAllByRole("row").at(-1)).toHaveTextContent("Registro 00");
    await userEvent.click(nav.getByRole("button", { name: "Primeira" }));
    await userEvent.click(within(header).getByRole("button"));
    await userEvent.click(nav.getByRole("button", { name: "Última" }));
    expect(nav.getByRole("button", { name: "Próxima" })).toBeDisabled();
    await userEvent.selectOptions(
      screen.getByLabelText(`Linhas por página: ${label}`),
      "25",
    );
    expect(table.getAllByRole("row")).toHaveLength(26);
    expect(screen.getByLabelText(`Página: ${label}`)).toHaveValue(1);
    fireEvent.change(screen.getByLabelText(`Página: ${label}`), {
      target: { value: "3" },
    });
    expect(table.getByText("Registro 60")).toBeInTheDocument();
    const search = screen.getByLabelText(
      label === "Candles carregados"
        ? "Buscar conjuntos de candles"
        : label === "Catálogo"
          ? "Buscar estratégias"
          : "Buscar sessão",
    );
    await userEvent.type(search, "Registro 60");
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByLabelText(`Página: ${label}`)).toHaveValue(1);
    await userEvent.clear(search);
    expect(table.getAllByRole("row")).toHaveLength(26);
    await userEvent.selectOptions(
      screen.getByLabelText(`Linhas por página: ${label}`),
      "100",
    );
    expect(table.getAllByRole("row")).toHaveLength(62);
  },
);

it("volta à página anterior ao excluir a única sessão da última página", async () => {
  const items = Array.from({ length: 51 }, (_, index) => ({
    ...session,
    id: `session-${index}`,
    name: `Sessão ${index}`,
  }));
  server.use(
    http.get(apiBase + "/sessions", () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.delete(
      apiBase + "/sessions/:id",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("link", { name: "Sessão 0" });
  await userEvent.click(screen.getByRole("button", { name: "Última" }));
  expect(screen.getByRole("link", { name: "Sessão 50" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
  const dialog = within(await screen.findByRole("alertdialog"));
  const confirm = await dialog.findByRole("button", {
    name: "Excluir sessão",
  });
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
  await screen.findByRole("link", { name: "Sessão 0" });
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(1);
  expect(
    screen.queryByRole("link", { name: "Sessão 50" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Próxima" })).toBeDisabled();
});

it.each(["Período (UTC)", "Caixa inicial"])(
  "ordena %s numericamente em ambas as direções",
  async (column) => {
    const items = [100, 2, 10].map((value) => ({
      ...(column === "Período (UTC)" ? dataset : session),
      id: `numeric-${value}`,
      name: `Valor ${value}`,
      first_open_time_ms: value * 60000,
      initial_cash: String(value),
    }));
    server.use(
      http.get(
        apiBase + (column === "Período (UTC)" ? "/datasets" : "/sessions"),
        () => HttpResponse.json({ items, next_cursor: null }),
      ),
      http.get(apiBase + "/sessions/:id/runs", () =>
        HttpResponse.json({ items: [], next_cursor: null }),
      ),
    );
    if (column === "Período (UTC)") {
      render(<Acquisition navigate={vi.fn()} />);
    } else render(<Sessions navigate={vi.fn()} />);
    const table = within(await screen.findByRole("table"));
    const sort = within(
      table.getByRole("columnheader", { name: column }),
    ).getByRole("button");
    const names = () =>
      table
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent);
    if (column === "Período (UTC)") {
      expect(table.getByRole("columnheader", { name: column })).toHaveAttribute(
        "aria-sort",
        "descending",
      );
      expect(names()).toEqual(["Valor 100", "Valor 10", "Valor 2"]);
    }
    await userEvent.click(sort);
    expect(names()).toEqual(["Valor 2", "Valor 10", "Valor 100"]);
    await userEvent.click(sort);
    expect(names()).toEqual(["Valor 100", "Valor 10", "Valor 2"]);
  },
);
