import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import { expect, it, vi } from "vitest";
import App from "../App";
import { apiBase } from "../api";
import { Sessions } from "../components/Sessions";
import { session } from "../mocks/fixtures";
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
