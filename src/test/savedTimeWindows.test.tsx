import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { api, apiBase } from "../api";
import { SavedTimeWindows } from "../components/SavedTimeWindows";
import { candles, session } from "../mocks/fixtures";
import { server } from "./setup";

const range = {
  start_time_ms: candles[1].open_time_ms,
  end_time_ms: candles[3].open_time_ms,
};

it("salva na sessão, recupera após reabrir, utiliza somente ao solicitar e exclui após confirmar", async () => {
  const onUse = vi.fn();
  const props = { sessionId: session.id, getRange: () => range, onUse };
  let view = render(<SavedTimeWindows {...props} />);
  expect(
    await screen.findByText("Nenhuma janela salva nesta sessão."),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Nome da janela"), {
    target: { value: " Abertura " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar janela" }));
  expect(
    await screen.findByText("Janela salva nesta sessão."),
  ).toBeInTheDocument();
  expect(await api.timeWindows(session.id)).toEqual([
    expect.objectContaining({
      ...range,
      name: "Abertura",
      session_id: session.id,
    }),
  ]);
  view.unmount();
  view = render(<SavedTimeWindows {...props} />);
  const select = await screen.findByLabelText("Janelas salvas");
  expect(onUse).not.toHaveBeenCalled();
  const saved = (await api.timeWindows(session.id))[0];
  fireEvent.change(select, { target: { value: saved.id } });
  expect(onUse).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "Utilizar janela salva" }),
  );
  expect(onUse).toHaveBeenCalledWith(expect.objectContaining(range));
  fireEvent.click(screen.getByRole("button", { name: "Excluir janela salva" }));
  let dialog = screen.getByRole("alertdialog", {
    name: "Excluir janela de tempo?",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(await api.timeWindows(session.id)).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Excluir janela salva" }));
  dialog = screen.getByRole("alertdialog", {
    name: "Excluir janela de tempo?",
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Excluir janela" }),
  );
  expect(
    await screen.findByText("Nenhuma janela salva nesta sessão."),
  ).toBeInTheDocument();
  expect(await api.timeWindows(session.id)).toEqual([]);
});

it("mantém as janelas isoladas por sessão", async () => {
  const saved = await api.saveTimeWindow(session.id, {
    ...range,
    name: "Só nesta sessão",
  });
  const other = await api.createSession({
    name: "Outra sessão",
    dataset_id: session.dataset_id,
    initial_cash: session.initial_cash,
    fee_rate: session.fee_rate,
  });
  expect(await api.timeWindows(other.id)).toEqual([]);
  await expect(api.deleteTimeWindow(other.id, saved.id)).rejects.toMatchObject({
    status: 404,
  });
  expect(await api.timeWindows(session.id)).toHaveLength(1);
});

it("não envia intervalos inválidos e preserva os campos após falha ao salvar", async () => {
  let valid = false;
  const save = vi
    .spyOn(api, "saveTimeWindow")
    .mockRejectedValue(new Error("Falha ao salvar"));
  render(
    <SavedTimeWindows
      sessionId={session.id}
      getRange={() => (valid ? range : undefined)}
      onUse={vi.fn()}
    />,
  );
  await screen.findByText("Nenhuma janela salva nesta sessão.");
  fireEvent.change(screen.getByLabelText("Nome da janela"), {
    target: { value: "Minha janela" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar janela" }));
  expect(save).not.toHaveBeenCalled();
  valid = true;
  fireEvent.click(screen.getByRole("button", { name: "Salvar janela" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Falha ao salvar");
  expect(screen.getByLabelText("Nome da janela")).toHaveValue("Minha janela");
  expect(await api.timeWindows(session.id)).toEqual([]);
});

it("mostra falha de carregamento e recupera a lista ao tentar novamente", async () => {
  server.use(
    http.get(apiBase + "/sessions/:id/time-windows", () =>
      HttpResponse.json(
        {
          error: { code: "OFFLINE", message: "Falha ao carregar", details: [] },
        },
        { status: 503 },
      ),
    ),
  );
  render(
    <SavedTimeWindows
      sessionId={session.id}
      getRange={() => range}
      onUse={vi.fn()}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Falha ao carregar",
  );
  server.resetHandlers();
  fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
  expect(
    await screen.findByText("Nenhuma janela salva nesta sessão."),
  ).toBeInTheDocument();
});

it("preserva o cadastro após falha ao excluir e permite repetir", async () => {
  const saved = await api.saveTimeWindow(session.id, {
    ...range,
    name: "Preservar",
  });
  const remove = vi
    .spyOn(api, "deleteTimeWindow")
    .mockRejectedValueOnce(new Error("Falha ao excluir"));
  render(
    <SavedTimeWindows
      sessionId={session.id}
      getRange={() => range}
      onUse={vi.fn()}
    />,
  );
  fireEvent.change(await screen.findByLabelText("Janelas salvas"), {
    target: { value: saved.id },
  });
  fireEvent.click(screen.getByRole("button", { name: "Excluir janela salva" }));
  const dialog = screen.getByRole("alertdialog");
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Excluir janela" }),
  );
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Falha ao excluir",
  );
  expect(await api.timeWindows(session.id)).toHaveLength(1);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Excluir janela" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
  );
  expect(remove).toHaveBeenCalledTimes(2);
  expect(await api.timeWindows(session.id)).toEqual([]);
});

it("bloqueia o mesmo intervalo com outro nome antes de enviar e seleciona o cadastro existente", async () => {
  const saved = await api.saveTimeWindow(session.id, {
    ...range,
    name: "Existente",
  });
  const save = vi.spyOn(api, "saveTimeWindow");
  render(
    <SavedTimeWindows
      sessionId={session.id}
      getRange={() => range}
      onUse={vi.fn()}
    />,
  );
  await screen.findByLabelText("Janelas salvas");
  fireEvent.change(screen.getByLabelText("Nome da janela"), {
    target: { value: "Outro nome" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar janela" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Já existe uma janela com este intervalo nesta sessão.",
  );
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Janelas salvas")).toHaveValue(saved.id);
  expect(screen.getByLabelText("Nome da janela")).toHaveValue("Outro nome");
  expect(await api.timeWindows(session.id)).toHaveLength(1);
});

it("trata conflito de outra aba e recarrega a lista preservando o formulário", async () => {
  render(
    <SavedTimeWindows
      sessionId={session.id}
      getRange={() => range}
      onUse={vi.fn()}
    />,
  );
  await screen.findByText("Nenhuma janela salva nesta sessão.");
  // The list was loaded before another tab saved the same interval.
  const saved = await api.saveTimeWindow(session.id, {
    ...range,
    name: "Outra aba",
  });
  fireEvent.change(screen.getByLabelText("Nome da janela"), {
    target: { value: "Meu nome" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar janela" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Já existe uma janela com este intervalo nesta sessão.",
  );
  expect(
    await screen.findByRole("option", { name: saved.name }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Nome da janela")).toHaveValue("Meu nome");
  expect(await api.timeWindows(session.id)).toHaveLength(1);
});

it("permite limites diferentes, rejeita repetição na API e libera o intervalo após excluir", async () => {
  const original = await api.saveTimeWindow(session.id, {
    ...range,
    name: "Original",
  });
  await expect(
    api.saveTimeWindow(session.id, { ...range, name: "Duplicada" }),
  ).rejects.toMatchObject({
    status: 409,
    body: { error: { code: "TIME_WINDOW_EXISTS" } },
  });
  await api.saveTimeWindow(session.id, {
    ...range,
    name: "Sobreposta",
    end_time_ms: candles[4].open_time_ms,
  });
  expect(await api.timeWindows(session.id)).toHaveLength(2);
  await api.deleteTimeWindow(session.id, original.id);
  await expect(
    api.saveTimeWindow(session.id, { ...range, name: "Recriada" }),
  ).resolves.toMatchObject(range);
});
