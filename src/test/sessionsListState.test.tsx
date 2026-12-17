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

it("restaura busca, ordenação e paginação ao voltar pelo breadcrumb do detalhe", async () => {
  mockSessions();
  render(<App />);
  await screen.findByRole("table");
  await userEvent.type(screen.getByLabelText("Buscar sessão"), "Registro");
  const header = screen.getByRole("columnheader", { name: "Sessão" });
  await userEvent.click(within(header).getByRole("button"));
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
