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
    require("node:zlib")
      .gunzipSync(
        await fs.readFile(
          path.resolve(
            __dirname,
            "../../candlelab-api/tests/fixtures/report_calendar_reference.json.gz",
          ),
        ),
      )
      .toString(),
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
      .fill("Validação 0.4.0 - tabela sazonal");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Novo processamento", exact: true })
      .click();
    await page.getByRole("radio", { name: /Análise de indicadores/ }).check();
    const select = page.getByLabel("Indicador", { exact: true });
    await select.selectOption("SEASONALITY_CALENDAR@1");
    await page
      .getByRole("button", { name: "Adicionar indicador", exact: true })
      .click();
    await select.selectOption("SEASONALITY_MONTH@1");
    await page
      .getByRole("button", { name: "Adicionar indicador", exact: true })
      .click();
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
      ["SEASONALITY_CALENDAR@1", "SEASONALITY_MONTH@1"],
    );
    assert.equal(Object.keys(run.series_metadata).length, 41);
    assert.equal(
      run.series_metadata.indicador_1__m01_sample_count.unit,
      "count",
    );
    assert.equal(
      run.series_metadata.indicador_1__m01_mean_return_pct.unit,
      "percent",
    );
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
    const table = page.getByRole("table", {
      name: /indicador_1 · Estatísticas por mês/,
    });
    await table.waitFor();
    assert.equal(await table.getByRole("row").count(), 13);
    for (const expected of reference.calendar_cases) {
      const row = table.getByRole("row").nth(expected.month);
      const cells = await row.getByRole("cell").allTextContents();
      for (const [i, metric] of [
        "mean_return_pct",
        "stddev_sample_pct",
        "sample_count",
      ].entries()) {
        if (expected[metric] === null) assert.equal(cells[i], "Indisponível");
        else
          assert(
            Math.abs(Number(cells[i].replace(",", ".")) - expected[metric]) <
              1e-8,
          );
      }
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
      await page.getByRole("button", { name: "Ver tudo", exact: true }).click();
      await page.locator(".seasonality-panel").scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await page.locator(".seasonality-panel").screenshot({
        path: path.join(output, `calendar-table-${viewport.width}.png`),
      });
      if (viewport.width === 390) {
        const region = page.getByRole("region", {
          name: "Tabela mensal de indicador_1",
          exact: true,
        });
        await region.focus();
        assert(await region.evaluate((el) => document.activeElement === el));
        await region.evaluate((el) => {
          el.scrollLeft = el.scrollWidth - el.clientWidth;
        });
        assert(await region.evaluate((el) => el.scrollLeft > 0));
        await page.locator(".seasonality-panel").screenshot({
          path: path.join(output, "calendar-table-390-right.png"),
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    let exportPages = 0;
    await page.route("**/api/v1/runs/*/series?**", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.searchParams.get("kind") === "indicators" &&
        url.searchParams.get("limit") === "1000"
      ) {
        exportPages++;
        url.searchParams.set("limit", "500");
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
        for (const expected of reference.calendar_cases) {
          for (const metric of [
            "mean_return_pct",
            "stddev_sample_pct",
            "sample_count",
          ]) {
            const key = `indicador_1__m${String(expected.month).padStart(2, "0")}_${metric}`;
            if (expected[metric] === null) assert.equal(finalValues[key], null);
            else
              assert(
                Math.abs(Number(finalValues[key]) - expected[metric]) < 1e-8,
              );
          }
        }
        for (const point of exported.points)
          for (const metric of [
            "mean_return_pct",
            "stddev_sample_pct",
            "sample_count",
          ])
            assert.equal(
              point.values[`indicador_1__m01_${metric}`],
              point.values[`indicador_2__${metric}`],
            );
      }
    }
    assert.equal(exportPages, 2 * Math.ceil(reference.candles.length / 500));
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
          exports: ["CSV", "JSON"],
          export_pages: exportPages,
          viewports: [1440, 390],
          errors,
        },
        null,
        2,
      ),
    );
    console.log("PASSED twelve-month seasonality table; output:", output);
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
