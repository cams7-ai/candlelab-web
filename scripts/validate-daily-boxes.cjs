// Requires dedicated API/worker at 18004 and connected frontend at 15175.
if (process.env.CANDLELAB_VISUAL_TEST !== "1")
  throw new Error("Use CANDLELAB_VISUAL_TEST=1 com banco exclusivo de teste.");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
(async () => {
  const output =
    process.env.CANDLELAB_VISUAL_OUTPUT ||
    (await fs.mkdtemp(path.join(os.tmpdir(), "candlelab-analysis-visual-")));
  await fs.mkdir(output, { recursive: true });
  const reference = JSON.parse(
    await fs.readFile(
      path.resolve(
        __dirname,
        "../src/test/fixtures/visible_average_reference.json",
      ),
      "utf8",
    ),
  );
  const dailyReference = JSON.parse(
    await fs.readFile(
      path.resolve(
        __dirname,
        "../src/test/fixtures/daily_boxes_reference.json",
      ),
      "utf8",
    ),
  );
  const barsReference = JSON.parse(
    await fs.readFile(
      path.resolve(
        __dirname,
        "../src/test/fixtures/bollinger_bars_reference.json",
      ),
      "utf8",
    ),
  );
  assert.deepEqual(
    reference.candles.slice(-60).map((row) => ({
      open_time_ms: row[0],
      open: row[1],
      high: row[2],
      low: row[3],
      close: row[4],
    })),
    barsReference.bars,
  );
  const fixture = path.join(output, "candles-hourly.json");
  await fs.writeFile(fixture, JSON.stringify(reference.candles));
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  const errors = [];
  let page;
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: "pt-BR",
    });
    await context.addInitScript(() => {
      window.__dailyRects = [];
      const original = CanvasRenderingContext2D.prototype.strokeRect;
      CanvasRenderingContext2D.prototype.strokeRect = function (...args) {
        if (["#a893df", "#d9a058"].includes(this.strokeStyle))
          window.__dailyRects.push({ args, style: this.strokeStyle });
        return original.apply(this, args);
      };
    });
    page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    });
    await page.goto("http://127.0.0.1:15175/#/candles/new");
    await page.getByRole("tab", { name: "Enviar JSON", exact: true }).click();
    await page
      .getByLabel("Arquivo JSON *", { exact: false })
      .setInputFiles(fixture);
    await page.getByLabel("Intervalo *", { exact: false }).selectOption("1h");
    await page
      .getByRole("button", { name: "Importar candles", exact: true })
      .click();
    await page.getByText("Importação concluída", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByLabel("Nome da sessão", { exact: true })
      .fill("Validação 0.4.0 - Caixas UTC");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Novo processamento", exact: true })
      .click();
    await page.getByRole("radio", { name: /Análise de indicadores/ }).check();
    const select = page.getByLabel("Indicador", { exact: true });
    await select.selectOption("SMA@1");
    await page
      .getByRole("button", { name: "Adicionar indicador", exact: true })
      .click();
    await page.getByLabel(/indicador_1 ·/).fill("2");
    await page
      .getByRole("button", { name: "Iniciar processamento", exact: true })
      .click();
    await page
      .getByText("Concluído", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    const runId = new URL(
      page.url().split("#")[1],
      "http://local",
    ).searchParams.get("run");
    const run = await (
      await page.request.get(`http://127.0.0.1:18004/api/v1/runs/${runId}`)
    ).json();
    assert.equal(run.kind, "analysis");
    assert.equal(run.summary, null);
    const selected = JSON.parse(run.parameters.indicators_json).indicators;
    assert.deepEqual(
      selected.map((s) => s.indicator_id),
      ["SMA@1"],
    );
    assert.equal(Object.keys(run.series_metadata).length, 1);
    await page.reload();
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page.waitForFunction(
      () => document.querySelectorAll(".chart canvas").length >= 1,
    );
    assert.equal(
      await page.getByRole("heading", { name: /Resumo financeiro/ }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("checkbox", { name: /Sinais/ }).count(),
      0,
    );
    await page.getByText("Não se aplica", { exact: true }).waitFor();
    const toggle = page.getByRole("checkbox", {
      name: "Mostrar média dos fechamentos visíveis",
      exact: true,
    });
    const summary = page.getByLabel("Resumo da média visível", { exact: true });
    const summaries = [];
    async function verifySummary(label) {
      const model = await summary.evaluate((el) => ({ ...el.dataset }));
      const rows = reference.candles.filter(
        (r) => r[0] >= Number(model.first) && r[0] <= Number(model.last),
      );
      assert.equal(Number(model.count), rows.length);
      assert(rows.length > 0);
      const expected =
        rows.reduce((sum, r) => sum + Number(r[4]), 0) / rows.length;
      assert(Math.abs(Number(model.mean) - expected) < 1e-8);
      summaries.push({ label, ...model, expected });
      return model;
    }
    await toggle.check();
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector('output[aria-label="Resumo da média visível"]')
            ?.dataset.count,
        ) > 0,
    );
    await verifySummary("initial");
    await page
      .getByRole("button", { name: "Últimos 240", exact: true })
      .click();
    await page.waitForFunction(
      (first) =>
        document.querySelector('output[aria-label="Resumo da média visível"]')
          ?.dataset.first === String(first),
      reference.first,
    );
    const preset = await verifySummary("annex-240");
    assert.equal(Number(preset.count), 240);
    assert(Math.abs(Number(preset.mean) - reference.mean) < 1e-8);
    await page.getByRole("button", { name: "Zoom +", exact: true }).click();
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector('output[aria-label="Resumo da média visível"]')
            ?.dataset.count,
        ) < 240,
    );
    await verifySummary("zoom");
    await page
      .getByRole("button", { name: "Últimos 240", exact: true })
      .click();
    await page.waitForFunction(
      (first) =>
        document.querySelector('output[aria-label="Resumo da média visível"]')
          ?.dataset.first === String(first),
      reference.first,
    );
    const box = await page.locator(".chart").boundingBox();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.25, {
      steps: 8,
    });
    await page.mouse.up();
    await page.waitForFunction(
      (first) =>
        Number(
          document.querySelector('output[aria-label="Resumo da média visível"]')
            ?.dataset.first,
        ) !== first,
      reference.first,
    );
    await verifySummary("pan");
    await page.getByRole("button", { name: "Ver tudo", exact: true }).click();
    await page.waitForFunction(
      (count) =>
        Number(
          document.querySelector('output[aria-label="Resumo da média visível"]')
            ?.dataset.count,
        ) === count,
      reference.candles.length,
    );
    await verifySummary("all");
    await toggle.uncheck();
    await summary.waitFor({ state: "detached" });
    await toggle.focus();
    await page.keyboard.press("Space");
    await summary.waitFor();
    const wide = page.getByRole("checkbox", {
      name: "Mostrar Barras de Bollinger com pavios largos",
      exact: true,
    });
    const canvas = await page.locator(".chart canvas").first().elementHandle();
    const daily = page.getByRole("checkbox", {
      name: "Mostrar caixas diárias UTC",
      exact: true,
    });
    await daily.check();
    const dailySummary = page.getByLabel("Resumo das caixas diárias UTC", {
      exact: true,
    });
    await dailySummary.waitFor();
    const dailyData = await dailySummary.evaluate((el) => ({ ...el.dataset }));
    const lastDay = dailyReference.boxes.at(-1);
    assert.equal(Number(dailyData.total), dailyReference.boxes.length);
    assert.equal(
      Number(dailyData.partial),
      dailyReference.boxes.filter((b) => !b.complete).length,
    );
    for (const key of ["open", "high", "low", "close", "day", "complete"])
      assert.equal(
        dailyData["last" + key[0].toUpperCase() + key.slice(1)],
        ["open", "high", "low", "close"].includes(key)
          ? String(lastDay[key])
              .replace(/(\.\d*?)0+$/, "$1")
              .replace(/\.$/, "")
          : String(lastDay[key]),
      );
    await daily.uncheck();
    await dailySummary.waitFor({ state: "detached" });
    await daily.check();
    assert(await canvas.evaluate((el) => el.isConnected));
    await wide.check();
    await page.getByRole("button", { name: "Últimos 60", exact: true }).click();
    await page.waitForFunction(
      (first) =>
        document.querySelector('output[aria-label="Resumo da média visível"]')
          ?.dataset.first === String(first),
      barsReference.first,
    );
    assert.equal(Number((await verifySummary("wide-60")).count), 60);
    assert(await canvas.evaluate((el) => el.isConnected));
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page
        .getByRole("button", { name: "Últimos 60", exact: true })
        .click();
      await page.waitForFunction(
        (first) =>
          document.querySelector('output[aria-label="Resumo da média visível"]')
            ?.dataset.first === String(first),
        barsReference.first,
      );
      await verifySummary(`wide-${viewport.width}`);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.mouse.move(0, 0);
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      await page.locator(".chart-panel").screenshot({
        path: path.join(output, `daily-boxes-${viewport.width}.png`),
      });
      await wide.uncheck();
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      await verifySummary(`native-${viewport.width}`);
      await page.locator(".chart-panel").screenshot({
        path: path.join(output, `daily-boxes-native-${viewport.width}.png`),
      });
      await wide.check();
    }
    const renderedBoxes = await page.evaluate(() => window.__dailyRects);
    assert(renderedBoxes.some((r) => r.style === "#d9a058" && r.args[2] > 10));
    assert(
      renderedBoxes.some(
        (r) => r.style === "#a893df" && r.args[2] > 10 && r.args[0] > 0,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    const after = await (
      await page.request.get(`http://127.0.0.1:18004/api/v1/runs/${runId}`)
    ).json();
    assert.deepEqual(after, run);
    let exportPages = 0;
    await page.route("**/api/v1/runs/*/series?**", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.searchParams.get("kind") === "indicators" &&
        url.searchParams.get("limit") === "1000"
      ) {
        exportPages++;
        url.searchParams.set("limit", "200");
        await route.continue({ url: url.href });
      } else await route.continue();
    });
    let finalValues;
    for (const format of ["CSV", "JSON"]) {
      const received = page.waitForEvent("download");
      await page
        .getByRole("row")
        .filter({ hasText: runId })
        .getByRole("button", { name: `Exportar ${format}`, exact: true })
        .click();
      const file = path.join(output, `series.${format.toLowerCase()}`);
      await (await received).saveAs(file);
      const content = await fs.readFile(file, "utf8");
      if (format === "CSV")
        assert.equal(
          content.trimEnd().split("\r\n").length,
          reference.candles.length + 1,
        );
      else {
        const exported = JSON.parse(content);
        assert.equal(exported.points.length, reference.candles.length);
        finalValues = exported.points.at(-1).values;
        for (const point of exported.points)
          assert.deepEqual(Object.keys(point.values), ["indicador_1__value"]);
        assert.deepEqual(exported.run.series_metadata, run.series_metadata);
        const last = reference.candles.at(-1),
          previous = reference.candles.at(-2);
        assert(
          Math.abs(
            Number(finalValues.indicador_1__value) -
              (Number(last[4]) + Number(previous[4])) / 2,
          ) < 1e-8,
        );
      }
    }
    assert.equal(exportPages, 2 * Math.ceil(reference.candles.length / 200));
    const created = await page.request.post(
      `http://127.0.0.1:18004/api/v1/sessions/${run.session_id}/runs`,
      { data: { strategy_id: "TV_CONSECUTIVE_UP_DOWN@1", parameters: {} } },
    );
    assert.equal(created.status(), 202);
    const backtestId = (await created.json()).id;
    let backtest;
    for (let i = 0; i < 100; i++) {
      backtest = await (
        await page.request.get(
          `http://127.0.0.1:18004/api/v1/runs/${backtestId}`,
        )
      ).json();
      if (backtest.status === "completed" || backtest.status === "failed")
        break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(backtest.status, "completed", JSON.stringify(backtest.error));
    assert(Number(backtest.summary.buy_fills) > 0);
    await page.goto(
      `http://127.0.0.1:15175/#/sessions/${run.session_id}?run=${backtestId}`,
    );
    await page.getByRole("checkbox", { name: "Sinais", exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "Sinais", exact: true }).check();
    await page
      .getByRole("checkbox", { name: "Execuções", exact: true })
      .check();
    await page
      .getByRole("checkbox", {
        name: "Mostrar Barras de Bollinger com pavios largos",
        exact: true,
      })
      .check();
    await page
      .getByRole("checkbox", {
        name: "Mostrar caixas diárias UTC",
        exact: true,
      })
      .check();
    await page
      .getByLabel("Resumo das caixas diárias UTC", { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Últimos 60", exact: true }).click();
    await page.mouse.move(0, 0);
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await page
      .locator(".chart-panel")
      .screenshot({ path: path.join(output, "daily-boxes-backtest.png") });
    const backtestAfter = await (
      await page.request.get(`http://127.0.0.1:18004/api/v1/runs/${backtestId}`)
    ).json();
    assert.deepEqual(backtestAfter, backtest);
    assert.deepEqual(errors, []);
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        {
          version: "0.4.0",
          browser: await browser.version(),
          runId,
          points: reference.candles.length,
          selected,
          metadata: run.series_metadata,
          finalValues,
          summaries,
          annex_mean: reference.mean,
          bars_reference: 21,
          daily_reference: 66,
          daily_rectangles_have_nonzero_width: true,
          daily_summary: dailyData,
          daily_annex_matches: dailyReference.matched_annex_days,
          daily_boxes_exported: false,
          backtestId,
          backtest_summary: backtest.summary,
          backtest_snapshot_unchanged: true,
          original_canvas_preserved: true,
          processing_snapshot_unchanged: true,
          visible_mean_exported: false,
          exports: ["CSV", "JSON"],
          export_pages: exportPages,
          viewports: [1440, 390],
          errors,
        },
        null,
        2,
      ),
    );
    console.log(
      "PASSED UTC daily boxes and native interoperability; output:",
      output,
    );
  } catch (error) {
    if (page)
      await page.screenshot({
        path: path.join(output, "failure.png"),
        fullPage: true,
      });
    throw error;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
