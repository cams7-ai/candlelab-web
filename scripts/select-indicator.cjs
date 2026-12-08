module.exports = async function selectIndicator(page, id) {
  await page
    .getByRole("button", { name: "Selecionar indicador", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Selecionar indicador",
    exact: true,
  });
  await dialog
    .getByRole("searchbox", { name: "Buscar indicadores", exact: true })
    .fill(id);
  await dialog.getByRole("radio", { name: new RegExp(` · ${id}$`) }).click();
  await dialog
    .getByRole("button", { name: "Usar indicador", exact: true })
    .click();
};
