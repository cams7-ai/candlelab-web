// Requires an isolated test API/worker and demo/connected Vite servers.
// Playwright is an external validation tool, not a production dependency.
if (process.env.CANDLELAB_VISUAL_TEST !== "1")
  throw new Error(
    "Use CANDLELAB_VISUAL_TEST=1 somente com API/worker e banco exclusivos de teste.",
  );
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const root =
  process.env.CANDLELAB_VISUAL_OUTPUT ||
  require("node:fs").mkdtempSync(
    path.join(require("node:os").tmpdir(), "candlelab-visual-"),
  );
require("node:fs").mkdirSync(path.join(root, "screenshots"), {
  recursive: true,
});
const shots = path.join(root, "screenshots");
const fixture =
  process.env.CANDLELAB_VISUAL_FIXTURE ||
  path.resolve(
    __dirname,
    "../../candlelab-api/tests/fixtures/candles-btcusdt-spot-5m_2026-08-19T0000Z_a_2026-08-22T0000Z.json",
  );
const results = [];
const errors = [];
let page, browser;
async function step(name, fn) {
  console.log("CHECK", name);
  const details = await fn();
  results.push({ name, passed: true, ...details });
}
async function frames() {
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}
async function shot(name) {
  await frames();
  await page.screenshot({
    path: path.join(shots, name + ".png"),
    fullPage: !name.includes("volume"),
  });
}
async function noOverflow() {
  const size = await page.evaluate(() => ({
    viewport: innerWidth,
    width: document.documentElement.scrollWidth,
  }));
  assert(size.width <= size.viewport + 1, JSON.stringify(size));
  return size;
}
async function chartReady() {
  await page.getByText("Concluído", { exact: true }).first().waitFor();
  await page
    .getByText("Selecione um processamento.", { exact: true })
    .waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => document.querySelectorAll(".chart canvas").length >= 4,
  );
  await frames();
}
async function paneSizes() {
  return await page.locator(".chart canvas").evaluateAll((cs) =>
    [
      ...new Map(
        cs
          .filter((c) => c.getBoundingClientRect().width > 150)
          .map((c) => {
            const r = c.getBoundingClientRect();
            return [r.y, { y: r.y, height: r.height, width: r.width }];
          }),
      ).values(),
    ].filter((r) => r.height > 29 && r.width > 150),
  );
}
async function checkPanes(min = 75) {
  const panes = await paneSizes();
  assert(panes.length >= 2, JSON.stringify(panes));
  assert(
    panes.every((p) => p.height >= min),
    JSON.stringify(panes),
  );
  return { panes };
}
async function selectStrategy(id) {
  await page
    .getByRole("button", { name: "Selecionar estratégia", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Selecionar estratégia",
    exact: true,
  });
  await dialog.getByRole("searchbox").fill(id);
  await dialog.getByRole("radio").check();
  await dialog
    .getByRole("button", { name: "Usar estratégia", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
}
(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: "pt-BR",
      acceptDownloads: true,
    });
    page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (response) => {
      if (response.status() >= 400)
        errors.push(`${response.status()} ${response.url()}`);
    });
    await step(
      "demo: desktop, preço/RSI/patrimônio e canvas real",
      async () => {
        await page.goto("http://127.0.0.1:15174/#/sessions/demo-session");
        await chartReady();
        await shot("demo-desktop");
        await noOverflow();
        return await checkPanes();
      },
    );
    await step("demo: seletor e troca pelo teclado", async () => {
      const summary = page.locator(".run-selector summary");
      await summary.focus();
      await page.keyboard.press("Enter");
      await page
        .getByRole("textbox", { name: "Buscar estratégia", exact: true })
        .fill("EMA");
      await shot("demo-selector-desktop");
      await page.keyboard.press("Tab");
      assert((await page.locator(":focus").innerText()).includes("EMA"));
      await page.keyboard.press("Enter");
      await page
        .locator(".run-selector summary")
        .filter({ hasText: "EMA_CROSS@1" })
        .waitFor();
      await chartReady();
      await shot("demo-ema");
      await summary.focus();
      await page.keyboard.press("Enter");
      await page
        .getByRole("textbox", { name: "Buscar estratégia", exact: true })
        .fill("SMA");
      await page.locator(".selector-menu button").first().click();
      await chartReady();
    });
    await step(
      "demo: zoom, navegação no canvas e marcadores sem recriar gráfico",
      async () => {
        await page.evaluate(
          () =>
            (window.__checkedCanvas = document.querySelector(".chart canvas")),
        );
        const chart = page.locator(".chart");
        const a = await chart.screenshot();
        await page.getByRole("button", { name: "Zoom +", exact: true }).click();
        await frames();
        const b = await chart.screenshot();
        assert(!a.equals(b), "Zoom + não alterou o canvas");
        await page.getByRole("button", { name: "Zoom -", exact: true }).click();
        await page
          .getByRole("checkbox", { name: "Sinais", exact: true })
          .uncheck();
        await page
          .getByRole("checkbox", { name: "Execuções", exact: true })
          .uncheck();
        await frames();
        const c = await chart.screenshot();
        assert(!a.equals(c), "Marcadores não foram ocultados");
        assert(
          await page.evaluate(
            () =>
              window.__checkedCanvas ===
              document.querySelector(".chart canvas"),
          ),
        );
        await page
          .getByRole("checkbox", { name: "Sinais", exact: true })
          .check();
        await page
          .getByRole("checkbox", { name: "Execuções", exact: true })
          .check();
        const box = await chart.boundingBox();
        await page.mouse.move(box.x + box.width * 0.6, box.y + 100);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.35, box.y + 100, {
          steps: 10,
        });
        await page.mouse.up();
        await page
          .getByRole("button", { name: "Ver tudo", exact: true })
          .click();
        await shot("demo-zoom-markers");
      },
    );
    await step("demo: celular 390px, painéis legíveis e seletor", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await frames();
      await noOverflow();
      const detail = await checkPanes();
      await shot("demo-mobile");
      await page.locator(".run-selector summary").click();
      await shot("demo-selector-mobile");
      await page.locator(".selector-menu button").first().click();
      return detail;
    });
    await step(
      "demo: aquisição Binance/JSON em celular e teclado",
      async () => {
        await page.goto("http://127.0.0.1:15174/#/candles");
        await page.getByRole("button", { name: "Novos candles", exact: true }).click();
        await page
          .getByRole("tab", { name: "Buscar na Binance", exact: true })
          .click();
        await page.getByLabel("Início (UTC)", { exact: true }).waitFor();
        await noOverflow();
        await shot("demo-binance-mobile");
        await page
          .getByRole("tab", { name: "Enviar JSON", exact: true })
          .focus();
        await page.keyboard.press("Enter");
        await page.getByLabel("Arquivo JSON *", { exact: false }).waitFor();
        await noOverflow();
        await shot("demo-json-mobile");
      },
    );
    await step("demo: seletor de estratégia corrigida em celular", async () => {
      await page.goto(
        "http://127.0.0.1:15174/#/sessions/demo-session/runs/new",
      );
      await page
        .getByRole("button", { name: "Selecionar estratégia", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Selecionar estratégia",
        exact: true,
      });
      await dialog.getByRole("searchbox").fill("RSI_BOLLINGER@2");
      await dialog.getByRole("radio").check();
      await noOverflow();
      await shot("demo-strategy-picker-mobile");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert(
        await page
          .getByRole("button", { name: "Selecionar estratégia", exact: true })
          .evaluate((e) => e === document.activeElement),
      );
    });
    await step(
      "conectado: importação dos 865 candles pela interface",
      async () => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto("http://127.0.0.1:15175/#/candles");
        await page.getByRole("button", { name: "Novos candles", exact: true }).click();
        await page
          .getByRole("tab", { name: "Buscar na Binance", exact: true })
          .click();
        await page.getByLabel("Início (UTC)", { exact: true }).waitFor();
        await shot("connected-binance-desktop");
        await page
          .getByRole("tab", { name: "Enviar JSON", exact: true })
          .click();
        await page
          .getByLabel("Arquivo JSON *", { exact: false })
          .setInputFiles(fixture);
        await page
          .getByLabel("Intervalo *", { exact: false })
          .selectOption("5m");
        await page
          .getByRole("button", { name: "Importar candles", exact: true })
          .click();
        await page.getByText("Importação concluída", { exact: true }).waitFor();
        assert((await page.locator("body").innerText()).includes("865"));
        await shot("connected-import-865");
      },
    );
    await step(
      "conectado: sessão e processamento RSI_BOLLINGER@2 pelo worker",
      async () => {
        await page
          .getByRole("button", { name: "Criar sessão", exact: true })
          .click();
        await page
          .getByLabel("Nome da sessão", { exact: true })
          .fill("Validação visual 0.4.0 — anexo local");
        await page
          .getByRole("button", { name: "Criar sessão", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Novo processamento", exact: true })
          .waitFor();
        await page
          .getByRole("button", { name: "Novo processamento", exact: true })
          .click();
        await selectStrategy("RSI_BOLLINGER@2");
        await shot("connected-new-run-v2");
        await page
          .getByRole("button", { name: "Iniciar processamento", exact: true })
          .click();
        await chartReady();
        await page
          .locator(".run-selector summary")
          .filter({ hasText: "RSI_BOLLINGER@2" })
          .waitFor();
        await shot("connected-v2-desktop");
        await noOverflow();
        return await checkPanes();
      },
    );
    const detailURL = page.url();
    await step(
      "conectado: recarga preserva versão/metadados e canvas",
      async () => {
        await page.reload();
        await chartReady();
        await page
          .locator(".run-selector summary")
          .filter({ hasText: "RSI_BOLLINGER@2" })
          .waitFor();
        await checkPanes();
      },
    );
    await step(
      "conectado: Momentum, volume em histograma e quatro painéis",
      async () => {
        await page
          .getByRole("button", { name: "Novo processamento", exact: true })
          .click();
        await selectStrategy("MOMENTUM@1");
        await page
          .getByRole("button", { name: "Iniciar processamento", exact: true })
          .click();
        await chartReady();
        await page
          .locator(".run-selector summary")
          .filter({ hasText: "MOMENTUM@1" })
          .waitFor();
        await shot("connected-volume-desktop");
        const detail = await checkPanes(60);
        assert(detail.panes.length >= 4);
        return detail;
      },
    );
    await step("conectado: troca de processamento, seletor e PDF", async () => {
      await page.locator(".run-selector summary").click();
      await shot("connected-selector-desktop");
      await page
        .locator(".selector-menu button")
        .filter({ hasText: "RSI_BOLLINGER@2" })
        .click();
      await chartReady();
      await checkPanes();
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Exportar PDF", exact: true })
        .first()
        .click();
      const file = await download;
      await file.saveAs(path.join(root, "report.pdf"));
      assert((await fs.stat(path.join(root, "report.pdf"))).size > 1000);
    });
    await step(
      "conectado: celular, zoom e seletor com backend real",
      async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        await frames();
        await noOverflow();
        const detail = await checkPanes();
        await page.getByRole("button", { name: "Zoom +", exact: true }).click();
        await page.getByRole("button", { name: "Zoom -", exact: true }).click();
        await page
          .getByRole("button", { name: "Ver tudo", exact: true })
          .click();
        await shot("connected-v2-mobile");
        await page.locator(".run-selector summary").click();
        await shot("connected-selector-mobile");
        await page
          .locator(".selector-menu button")
          .filter({ hasText: "MOMENTUM@1" })
          .click();
        await chartReady();
        await checkPanes(50);
        await noOverflow();
        await shot("connected-volume-mobile");
        return detail;
      },
    );
    assert.deepEqual(errors, [], "Erros JavaScript no navegador");
    await fs.writeFile(
      path.join(root, "results.json"),
      JSON.stringify(
        { browser: await browser.version(), results, errors, detailURL },
        null,
        2,
      ),
    );
    console.log(
      "PASSED",
      results.length,
      "checks; browser errors:",
      errors.length,
    );
  } catch (e) {
    if (page) {
      await page
        .screenshot({ path: path.join(shots, "failure.png"), fullPage: true })
        .catch(() => {});
      console.log(
        await page
          .locator("body")
          .innerText()
          .catch(() => ""),
      );
    }
    console.error(e);
    await fs.writeFile(
      path.join(root, "failure.json"),
      JSON.stringify({ results, errors, error: String(e) }, null, 2),
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
