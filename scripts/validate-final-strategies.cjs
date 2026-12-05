// Requires a dedicated API/worker at 18004 and connected frontend at 15175.
// Never use the application's main database for this workflow.
if (process.env.CANDLELAB_VISUAL_TEST !== "1")
  throw new Error("Use CANDLELAB_VISUAL_TEST=1 com banco exclusivo de teste.");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const fixture =
  process.env.CANDLELAB_VISUAL_FIXTURE ||
  path.resolve(
    __dirname,
    "../../candlelab-api/tests/fixtures/candles-btcusdt-spot-5m_2026-08-19T0000Z_a_2026-08-22T0000Z.json",
  );
(async () => {
  const output =
    process.env.CANDLELAB_VISUAL_OUTPUT ||
    (await fs.mkdtemp(path.join(os.tmpdir(), "candlelab-report-visual-")));
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  const errors = [];
  const results = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: "pt-BR",
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    });
    await page.goto("http://127.0.0.1:15175/#/candles/new");
    await page.getByRole("tab", { name: "Enviar JSON", exact: true }).click();
    await page
      .getByLabel("Arquivo JSON *", { exact: false })
      .setInputFiles(fixture);
    await page.getByLabel("Intervalo *", { exact: false }).selectOption("5m");
    await page
      .getByRole("button", { name: "Importar candles", exact: true })
      .click();
    await page.getByText("Importação concluída", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByLabel("Nome da sessão", { exact: true })
      .fill("Validação 0.4.0 — risco e estratégias finais");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Novo processamento", exact: true })
      .waitFor();
    const detailURL = page.url();
    for (const id of ["TV_BAR_UP_DOWN@1", "TV_GREEDY@1", "TV_ADX_BREAKOUT@1", "TV_TECHNICAL_RATINGS@1"]) {
      await page
        .getByRole("button", { name: "Novo processamento", exact: true })
        .click();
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
      await page
        .getByRole("button", { name: "Iniciar processamento", exact: true })
        .click();
      await page
        .getByText("Concluído", { exact: true })
        .first()
        .waitFor({ timeout: 30000 });
      await page
        .locator(".run-selector summary")
        .filter({ hasText: id })
        .waitFor();
      const url = page.url();
      const runId = new URL(url.split("#")[1], "http://local").searchParams.get(
        "run",
      );
      const response = await page.request.get(
        "http://127.0.0.1:18004/api/v1/runs/" + runId,
      );
      assert.equal(response.status(), 200);
      const run = await response.json();
      assert.equal(run.strategy_id, id);
      assert.equal(run.parameters.warmup_bars, 240);
      const risk = id !== "TV_ADX_BREAKOUT@1";
      assert.equal(run.policy.engine_version, risk ? "CANDLELAB_ENGINE@4" : "CANDLELAB_ENGINE@1");
      if (risk) {
        assert.equal(run.policy.execution_policy, "REPORT_MARKET_RISK@1");
        assert.equal(run.policy.slippage, "0.0005");
        assert.equal(run.policy.end_policy, "keep_open");
      }
      assert(run.series_metadata[id === "TV_ADX_BREAKOUT@1" ? "box_upper" : id === "TV_BAR_UP_DOWN@1" ? "daily_peak" : "protective_stop"]);
      const points = await (
        await page.request.get(
          `http://127.0.0.1:18004/api/v1/runs/${runId}/series?kind=indicators&limit=1000`,
        )
      ).json();
      assert.equal(points.items.length, 865);
      const eventsResponse = await page.request.get(
        `http://127.0.0.1:18004/api/v1/runs/${runId}/series?kind=events&limit=1000`,
      );
      const events = (await eventsResponse.json()).items;
      const stopFill = events.find((e) => e.kind === "fill");
      assert(stopFill, "Expected at least one fill");
      if (risk) assert(["REPORT_MARKET_RISK@1", "PROTECTIVE_STOP@1", "TAKE_PROFIT@1"].includes(stopFill.order_type));
      await page.reload();
      await page.getByText("Concluído", { exact: true }).first().waitFor();
      await page.waitForFunction(
        () => document.querySelectorAll(".chart canvas").length >= 6,
      );
      await page.evaluate(() => document.fonts.ready);
      if (risk) {
        const noteCell = page.getByRole("cell").filter({hasText: /Ordem a mercado com controle de risco/}).first();
        await noteCell.scrollIntoViewIfNeeded();
        await noteCell.screenshot({path:path.join(output,id.split("@")[0]+"-history.png")});
      }
      for (const viewport of [
        { width: 1440, height: 1000 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await page.getByRole("button", { name: "Zoom +", exact: true }).click();
        await page
          .getByRole("button", { name: "Ver tudo", exact: true })
          .click();
        await page.locator(".chart-panel").scrollIntoViewIfNeeded();
        await page.locator(".chart-panel").screenshot({
          path: path.join(
            output,
            id.split("@")[0] + "-" + viewport.width + ".png",
          ),
        });
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      if (id === "TV_TECHNICAL_RATINGS@1") {
        const download = page.waitForEvent("download");
        await page
          .getByRole("row")
          .filter({ hasText: id })
          .getByRole("button", { name: "Exportar PDF", exact: true })
          .click();
        await (await download).saveAs(path.join(output, "technical-ratings.pdf"));
      }
      results.push({
        id,
        runId,
        points: points.items.length,
        metadata: run.series_metadata,
        stop_fill: stopFill,
        execution_policy: run.policy.execution_policy,
        buy_fills: run.summary.buy_fills,
        sell_fills: run.summary.sell_fills,
        viewports: [1440, 390],
      });
      console.log("PASSED", id);
    }
    await page.goto(detailURL);
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page.locator(".run-selector summary").focus();
    await page.keyboard.press("Enter");
    await page
      .getByRole("textbox", { name: "Buscar estratégia", exact: true })
      .fill("TV_GREEDY");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page
      .locator(".run-selector summary")
      .filter({ hasText: "TV_GREEDY@1" })
      .waitFor();
    assert.deepEqual(errors, []);
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        { version: "0.4.0", browser: await browser.version(), results, errors },
        null,
        2,
      ),
    );
    console.log("Completed; output:", output);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
