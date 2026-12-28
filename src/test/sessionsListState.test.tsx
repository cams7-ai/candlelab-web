import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import { expect, it, vi } from "vitest";
import App from "../App";
import { apiBase } from "../api";
import { Sessions } from "../components/Sessions";
import { session, dataset } from "../mocks/fixtures";
import { server } from "./setup";

vi.mock("../components/Chart", () => ({ Chart: () => <div /> }));

function mockSessions() {
  const items = Array.from({ length: 61 }, (_, index) => ({
    ...session,
    id: `session-${index}`,
    name: `Registro ${String(index).padStart(2, "0")}`,
  }));
  server.use(
    http.get(apiBase + "/sessions", async () => {
      await delay(30);
      return HttpResponse.json({ items, next_cursor: null });
    }),
    http.get(apiBase + "/sessions/:id", ({ params }) =>
      HttpResponse.json(items.find((item) => item.id === params.id)),
    ),
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  return items;
}

it("inicia em ordem crescente e expande os detalhes da sessão sem navegar", async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  const items = mockSessions();
  items.reverse();
  const navigate = vi.fn();
  render(<Sessions navigate={navigate} />);
  const table = await screen.findByRole("table");
  expect(screen.getByRole("columnheader", { name: "Sessão" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Registro 00");
  const toggle = screen.getByRole("button", {
    name: "Ver detalhes da sessão Registro 00",
  });
  expect(toggle).toHaveAttribute("title", "Ver detalhes");
  await userEvent.click(toggle);
  const row = toggle.closest("tr")!;
  expect(row).toHaveClass("list-row-expanded");
  const details = document.getElementById(
    toggle.getAttribute("aria-controls")!,
  )!;
  expect(details).toHaveAttribute("colspan", "7");
  expect(details.parentElement?.previousElementSibling).toBe(row);
  const region = within(details).getByRole("region", {
    name: "Detalhes de Registro 00",
  });
  expect(region).toHaveTextContent("BTC/USDT");
  expect(region).toHaveTextContent(dataset.content_hash);
  expect(
    within(region).getByText("Processamentos vinculados").nextElementSibling,
  ).toHaveTextContent(/^0$/);
  expect(
    within(region).getByText("Identificador da sessão").nextElementSibling,
  ).toHaveTextContent("session-0");
  const identifierToggle = within(region).getByText("Identificadores", {
    selector: "summary",
  });
  expect(identifierToggle.closest("details")).not.toHaveAttribute("open");
  expect(
    within(region).getByText("session-0", { selector: "code" }),
  ).not.toBeVisible();
  expect(
    within(region).getByText(dataset.content_hash, { selector: "code" }),
  ).not.toBeVisible();
  await user.click(identifierToggle);
  expect(identifierToggle.closest("details")).toHaveAttribute("open");
  expect(
    within(region).getByText("session-0", { selector: "code" }),
  ).toBeVisible();
  await user.click(
    within(region).getByRole("button", {
      name: "Copiar identificador da sessão",
    }),
  );
  expect(writeText).toHaveBeenLastCalledWith("session-0");
  await user.click(
    within(region).getByRole("button", { name: "Copiar hash do conteúdo" }),
  );
  expect(writeText).toHaveBeenLastCalledWith(dataset.content_hash);
  expect(within(region).getAllByRole("status")).toHaveLength(2);
  await user.click(identifierToggle);
  expect(
    within(region).getByText(dataset.content_hash, { selector: "code" }),
  ).not.toBeVisible();
  expect(within(row).getByRole("button", { name: "Excluir" })).toBeEnabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Ver detalhes da sessão Registro 01" }),
  );
  expect(row).not.toHaveClass("list-row-expanded");
  expect(document.getElementById(details.id)).toBeNull();
  const other = screen.getByRole("region", { name: "Detalhes de Registro 01" });
  expect(other).toHaveTextContent("session-1");
  await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(
    screen.queryByRole("region", { name: "Detalhes de Registro 01" }),
  ).toBeNull();
  expect(navigate).not.toHaveBeenCalled();
  writeText.mockRestore();
});

it("mantém os detalhes acessíveis quando os candles da sessão não estão disponíveis", async () => {
  mockSessions();
  server.use(
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  render(<Sessions navigate={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("button", {
      name: "Ver detalhes da sessão Registro 00",
    }),
  );
  const region = screen.getByRole("region", {
    name: "Detalhes de Registro 00",
  });
  expect(region).toHaveTextContent("Dados dos candles indisponíveis");
  expect(
    within(region).getByText("Identificador dos candles").nextElementSibling,
  ).toHaveTextContent(session.dataset_id);
  await userEvent.click(
    within(region).getByText("Identificadores", { selector: "summary" }),
  );
  expect(
    within(region).getByRole("button", {
      name: "Copiar identificador dos candles",
    }),
  ).toBeVisible();
  expect(within(region).queryByText("Hash do conteúdo")).toBeNull();
});

it("restaura busca, ordenação e paginação ao voltar pelo breadcrumb do detalhe", async () => {
  mockSessions();
  render(<App />);
  await screen.findByRole("table");
  await userEvent.type(screen.getByLabelText("Buscar sessão"), "Registro");
  const header = screen.getByRole("columnheader", { name: "Sessão" });
  await userEvent.click(within(header).getByRole("button"));
  await userEvent.selectOptions(
    screen.getByLabelText("Linhas por página: Sessões"),
    "25",
  );
  await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await userEvent.click(screen.getByRole("link", { name: "Registro 35" }));
  await userEvent.click(
    await screen.findByRole("link", { name: "Sessões › Detalhe da sessão" }),
  );
  const table = await screen.findByRole("table");
  expect(screen.getByLabelText("Buscar sessão")).toHaveValue("Registro");
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(2);
  expect(screen.getByLabelText("Linhas por página: Sessões")).toHaveValue("25");
  expect(screen.getByRole("columnheader", { name: "Sessão" })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Registro 35");
  await userEvent.click(screen.getByRole("button", { name: "Sessão" }));
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(1);
});

it("limita a página restaurada quando a lista diminui durante a navegação", async () => {
  const items = mockSessions();
  const view = render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  fireEvent.change(screen.getByLabelText("Página: Sessões"), {
    target: { value: "2" },
  });
  view.unmount();
  server.use(
    http.get(apiBase + "/sessions", () =>
      HttpResponse.json({ items: items.slice(0, 10), next_cursor: null }),
    ),
  );
  render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(1);
  expect(screen.getByRole("link", { name: "Registro 00" })).toBeVisible();
});

it("combina busca sem acentos com par, intervalo e presença de processamentos", async () => {
  const eth = {
    ...dataset,
    id: "eth-hour",
    symbol: "ETHUSDT",
    base_asset: "ETH",
    interval: "1h",
  };
  const btcHour = { ...dataset, id: "btc-hour", interval: "1h" };
  const items = [
    {
      ...session,
      id: "trend",
      name: "Sessão tendência",
      dataset_id: dataset.id,
    },
    { ...session, id: "eth", name: "Sessão ETH", dataset_id: eth.id },
    { ...session, id: "empty", name: "Sem operações", dataset_id: dataset.id },
    {
      ...session,
      id: "hour",
      name: "Sessão BTC horária",
      dataset_id: btcHour.id,
    },
  ];
  server.use(
    http.get(apiBase + "/sessions", () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({ items: [dataset, eth, btcHour], next_cursor: null }),
    ),
    http.get(apiBase + "/sessions/:id/runs", ({ params }) =>
      HttpResponse.json({
        items: params.id === "empty" ? [] : [{ id: "run" }],
        next_cursor: null,
      }),
    ),
  );
  render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  await userEvent.type(
    screen.getByLabelText("Buscar sessão"),
    "sessao tendencia",
  );
  expect(screen.getByRole("link", { name: "Sessão tendência" })).toBeVisible();
  expect(
    screen.queryByRole("link", { name: "Sessão ETH" }),
  ).not.toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText("Buscar sessão"));
  await userEvent.selectOptions(
    screen.getByLabelText("Par de negociação"),
    "BTCUSDT",
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Intervalo dos candles"),
    "5m",
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Processamentos vinculados"),
    "without",
  );
  expect(screen.getByRole("link", { name: "Sem operações" })).toBeVisible();
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  expect(screen.getByText("1–1 de 1 sessões · 4 no total")).toBeVisible();
  await userEvent.selectOptions(
    screen.getByLabelText("Processamentos vinculados"),
    "with",
  );
  expect(screen.getByRole("link", { name: "Sessão tendência" })).toBeVisible();
  await userEvent.type(screen.getByLabelText("Buscar sessão"), "inexistente");
  expect(
    screen.getByText("Nenhuma sessão encontrada para os filtros informados."),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(5);
  expect(screen.getByLabelText("Par de negociação")).toHaveValue("");
  expect(screen.getByLabelText("Processamentos vinculados")).toHaveValue("all");
  await userEvent.type(screen.getByLabelText("Buscar sessão"), "sessao eth");
  expect(screen.getByRole("link", { name: "Sessão ETH" })).toBeVisible();
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
});

it("exige a sequência completa no nome sem combinar termos com IDs ou candles", async () => {
  const items = [
    { ...session, id: "session-07", name: "v3 - 03 - Mean Reversion" },
    { ...session, id: "scalping", name: "v3 -  07 - Scalping" },
    { ...session, id: "reordered", name: "07 - v3 - Outra sessão" },
    { ...session, id: "v3 - 07", name: "Outra sessão" },
  ];
  server.use(
    http.get(apiBase + "/sessions", () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
    http.get(apiBase + "/datasets", () =>
      HttpResponse.json({
        items: [{ ...dataset, name: "v3 - 07" }],
        next_cursor: null,
      }),
    ),
    http.get(apiBase + "/sessions/:id/runs", () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
  );
  render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  await userEvent.type(screen.getByLabelText("Buscar sessão"), "  V3 - 07  ");
  expect(
    screen.getByRole("link", { name: "v3 - 07 - Scalping" }),
  ).toBeVisible();
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  await userEvent.clear(screen.getByLabelText("Buscar sessão"));
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(5);
});

it("restaura filtros e página e volta à primeira página quando um filtro muda", async () => {
  mockSessions();
  const view = render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  await userEvent.selectOptions(
    screen.getByLabelText("Intervalo dos candles"),
    "5m",
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Processamentos vinculados"),
    "without",
  );
  await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(2);
  view.unmount();
  render(<Sessions navigate={vi.fn()} />);
  await screen.findByRole("table");
  expect(screen.getByLabelText("Intervalo dos candles")).toHaveValue("5m");
  expect(screen.getByLabelText("Processamentos vinculados")).toHaveValue(
    "without",
  );
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(2);
  await userEvent.selectOptions(
    screen.getByLabelText("Par de negociação"),
    "BTCUSDT",
  );
  expect(screen.getByLabelText("Página: Sessões")).toHaveValue(1);
});
