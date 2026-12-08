// Requires dedicated API/worker at 18004 and connected frontend at 15175.
if (process.env.CANDLELAB_VISUAL_TEST !== "1")
  throw new Error("Use banco exclusivo e CANDLELAB_VISUAL_TEST=1.");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const fs = require("node:fs/promises"),
  path = require("node:path"),
  zlib = require("node:zlib"),
  assert = require("node:assert/strict");
(async () => {
  const output = process.env.CANDLELAB_VISUAL_OUTPUT;
  assert(output, "Configure CANDLELAB_VISUAL_OUTPUT");
  await fs.mkdir(output, { recursive: true });
  const ref = JSON.parse(
    zlib.gunzipSync(
      await fs.readFile(
        path.resolve(
          __dirname,
          "../../candlelab-api/tests/fixtures/report_correlation_reference.json.gz",
        ),
      ),
    ),
  );
  const candlesFile = path.join(output, "candles.json"),
    comparisonFile = path.join(output, "comparison.json");
  await fs.writeFile(candlesFile, JSON.stringify(ref.candles));
  await fs.writeFile(comparisonFile, JSON.stringify(ref.comparison));
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  let page;
  const errors = [];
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
      .setInputFiles(candlesFile);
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
      .fill("Validação 0.4.0 — Pearson BTC/ETH");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Novo processamento", exact: true })
      .click();
    await page.getByRole("radio", { name: /Análise de indicadores/ }).check();
    const selectIndicator = async (id) => {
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
      await dialog
        .getByRole("radio", { name: new RegExp(` · ${id}$`) })
        .click();
      await dialog
        .getByRole("button", { name: "Usar indicador", exact: true })
        .click();
    };
    await selectIndicator("SMA@1");
    await page
      .getByRole("button", { name: "Adicionar indicador", exact: true })
      .click();
    await page.getByLabel(/indicador_1 ·/).fill("2");
    await selectIndicator("CORRELATION@2");
    await page
      .getByRole("button", { name: "Adicionar indicador", exact: true })
      .click();
    await page
      .getByLabel("Importar indicador_2 · Fechamentos de comparação (JSON)", {
        exact: true,
      })
      .setInputFiles(comparisonFile);
    await page.waitForFunction(
      (expected) =>
        document.querySelector(
          'textarea[aria-label="indicador_2 · Fechamentos de comparação (JSON)"]',
        )?.value === expected,
      JSON.stringify(ref.comparison),
    );
    await page
      .getByRole("button", { name: "Iniciar processamento", exact: true })
      .click();
    await page
      .getByText("Concluído", { exact: true })
      .first()
      .waitFor({ timeout: 45000 });
    const runId = new URL(
      page.url().split("#")[1],
      "http://local",
    ).searchParams.get("run");
    const getRun = async () =>
      (
        await page.request.get(`http://127.0.0.1:18004/api/v1/runs/${runId}`)
      ).json();
    const run = await getRun();
    assert.equal(run.summary, null);
    assert.equal(run.kind, "analysis");
    const selections = JSON.parse(run.parameters.indicators_json).indicators;
    assert.deepEqual(
      selections.map((s) => s.indicator_id),
      ["SMA@1", "CORRELATION@2"],
    );
    assert.equal(selections[1].parameters.mode, "returns");
    assert.equal(
      JSON.parse(selections[1].parameters.comparison_json).length,
      1230,
    );
    assert.deepEqual(run.series_metadata.indicador_2__value.bounds, [-1, 1]);
    assert.equal(run.series_metadata.indicador_2__value.unit, "correlation");
    const points = [];
    let cursor;
    do {
      const url = new URL(
        `http://127.0.0.1:18004/api/v1/runs/${runId}/series?kind=indicators&limit=200`,
      );
      if (cursor) url.searchParams.set("cursor", cursor);
      const data = await (await page.request.get(url.href)).json();
      points.push(...data.items);
      cursor = data.next_cursor;
    } while (cursor);
    assert.equal(points.length, 1230);
    for (let i = 0; i < points.length; i++) {
      const value = points[i].values.indicador_2__value,
        expected = ref.expected[i];
      if (expected === null) assert.equal(value, null);
      else
        assert(Math.abs(Number(value) - expected) < 1e-10, `Pearson bar ${i}`);
      const sma = points[i].values.indicador_1__value;
      if (!i) assert.equal(sma, null);
      else
        assert(
          Math.abs(
            Number(sma) -
              (Number(ref.candles[i][4]) + Number(ref.candles[i - 1][4])) / 2,
          ) < 1e-8,
        );
    }
    await page.reload();
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page
      .getByText(/Comparação: 1230 observações no snapshot/)
      .first()
      .waitFor();
    assert.equal(
      await page.getByRole("heading", { name: /Resumo financeiro/ }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("checkbox", { name: "Sinais", exact: true }).count(),
      0,
    );
    await page.waitForFunction(
      () => document.querySelectorAll(".chart canvas").length > 1,
    );
    await page
      .getByRole("checkbox", {
        name: "Mostrar caixas diárias UTC",
        exact: true,
      })
      .check();
    await page
      .getByRole("checkbox", {
        name: "Mostrar Barras de Bollinger com pavios largos",
        exact: true,
      })
      .check();
    await page
      .getByRole("checkbox", {
        name: "Mostrar média dos fechamentos visíveis",
        exact: true,
      })
      .check();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await page
        .getByRole("button", { name: "Últimos 60", exact: true })
        .click();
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
      await page
        .locator(".chart-panel")
        .screenshot({ path: path.join(output, `correlation-${width}.png`) });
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
        url.searchParams.set("limit", "200");
        await route.continue({ url: url.href });
      } else await route.continue();
    });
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
      if (format === "CSV") {
        assert.equal(content.trimEnd().split("\r\n").length, 1231);
        assert(content.includes('"indicador_2__value"'));
      } else {
        const exported = JSON.parse(content);
        assert.deepEqual(exported.points, points);
        assert.deepEqual(exported.run, run);
        assert.equal(
          JSON.parse(
            JSON.parse(exported.run.parameters.indicators_json).indicators[1]
              .parameters.comparison_json,
          ).length,
          1230,
        );
      }
    }
    assert.equal(exportPages, 14);
    assert.deepEqual(await getRun(), run);
    assert.deepEqual(errors, []);
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        {
          version: "0.4.0",
          reference: 33,
          browser: await browser.version(),
          runId,
          points: 1230,
          annex_comparisons: 1200,
          warmup_null: 30,
          final_value: points.at(-1).values.indicador_2__value,
          annex_final: ref.expected.at(-1),
          metadata: run.series_metadata,
          control_sma_unchanged: true,
          snapshot_unchanged: true,
          snapshot_in_json_export: true,
          export_pages: exportPages,
          viewports: [1440, 390],
          errors,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASSED Pearson BTC/ETH, 1200 annex values, UI import and CSV/JSON; output:",
      output,
    );
  } catch (e) {
    if (page)
      await page
        .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
        .catch(() => {});
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
