import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { NewSession } from "../components/Sessions";
import { apiBase } from "../api";
import { dataset, session } from "../mocks/fixtures";
import { server } from "./setup";

it("cria a sessão sem exigir ou salvar uma fonte visual secundária", async () => {
  let sent: Record<string, unknown> | undefined;
  const loadSources = vi.fn(() =>
    HttpResponse.json({ items: [], next_cursor: null }),
  );
  server.use(
    http.get(apiBase + "/datasets/:id/visual-sources", loadSources),
    http.post(apiBase + "/sessions", async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(session, { status: 201 });
    }),
  );
  const navigate = vi.fn();
  render(<NewSession datasetId={dataset.id} navigate={navigate} />);
  await screen.findByLabelText("Nome da sessão");
  expect(
    screen.queryByLabelText("Fonte do gráfico secundário (opcional)"),
  ).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Nome da sessão"), "Minha sessão");
  await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
  await waitFor(() => expect(sent).toBeDefined());
  expect(sent).toMatchObject({ name: "Minha sessão", dataset_id: dataset.id });
  expect(sent).not.toHaveProperty("visual_dataset_id");
  expect(loadSources).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledWith(`/sessions/${session.id}`);
});
