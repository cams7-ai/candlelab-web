import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

export async function selectIndicator(id: string) {
  await userEvent.click(
    await screen.findByRole("button", { name: "Selecionar indicador" }),
  );
  const dialog = within(
    screen.getByRole("dialog", { name: "Selecionar indicador" }),
  );
  await userEvent.type(
    dialog.getByRole("searchbox", { name: "Buscar indicadores" }),
    id,
  );
  await userEvent.click(
    dialog.getByRole("radio", { name: (name) => name.endsWith(` · ${id}`) }),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Usar indicador" }));
}
