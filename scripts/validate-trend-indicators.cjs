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
  const fixture =
    process.env.CANDLELAB_VISUAL_FIXTURE ||
    path.resolve(
      __dirname,
      "../../candlelab-api/tests/fixtures/candles-btcusdt-spot-5m_2026-08-19T0000Z_a_2026-08-22T0000Z.json",
    );
  const output =
    process.env.CANDLELAB_VISUAL_OUTPUT ||
    (await fs.mkdtemp(path.join(os.tmpdir(), "candlelab-analysis-visual-")));
  await fs.mkdir(output, { recursive: true });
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
      .fill("Validação 0.4.0 — análise independente");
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
    const choices = [
      ["CHANDELIER_EXIT@1", ["short_stop"]],
      ["BBTREND@1", []],
      ["SPECIAL_K@1", ["signal"]],
      ["WILLIAMS_ALLIGATOR@1", ["jaw", "teeth"]],
      [
        "PIVOTS_STANDARD@2",
        ["r1", "r2", "r3", "r4", "r5", "s1", "s2", "s3", "s4", "s5"],
      ],
    ];
    for (const [index, [id, omitted]] of choices.entries()) {
      await selectIndicator(id);
      await page
        .getByRole("button", { name: "Adicionar indicador", exact: true })
        .click();
      for (const field of omitted)
        await page
          .getByRole("checkbox", {
            name: `Saída ${field} de indicador_${index + 2}`,
            exact: true,
          })
          .uncheck();
    }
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
    assert.equal(run.policy.execution_policy, "NO_ORDERS@1");
    const selection = JSON.parse(run.parameters.indicators_json).indicators;
    assert.equal(selection.length, 6);
    assert.equal(selection[0].parameters.period, 2);
    assert.equal(selection[1].indicator_id, "CHANDELIER_EXIT@1");
    assert.equal(selection[1].parameters.lookback, 22);
    assert.deepEqual(selection[1].outputs, ["long_stop"]);
    assert.deepEqual(selection[3].outputs, ["value"]);
    assert.deepEqual(selection[4].outputs, ["lips"]);
    assert.deepEqual(selection[5].outputs, ["pivot"]);
    assert.equal(run.series_metadata.indicador_3__value.style, "histogram");
    assert.equal(run.series_metadata.indicador_3__value.unit, "index");
    assert.equal(run.series_metadata.indicador_4__value.unit, "index");
    assert.equal(run.series_metadata.indicador_5__lips.pane, "price");
    assert.equal(run.series_metadata.indicador_6__pivot.pane, "price");
    const points = await (
      await page.request.get(
        `http://127.0.0.1:18004/api/v1/runs/${runId}/series?kind=indicators&limit=1000`,
      )
    ).json();
    assert.equal(points.items.length, 865);
    const raw = JSON.parse(await fs.readFile(fixture, "utf8"));
    const expected = (Number(raw.at(-1)[4]) + Number(raw.at(-2)[4])) / 2;
    assert(
      Math.abs(
        Number(points.items.at(-1).values.indicador_1__value) - expected,
      ) < 1e-8,
    );
    for (const kind of ["events", "equity"]) {
      const result = await (
        await page.request.get(
          `http://127.0.0.1:18004/api/v1/runs/${runId}/series?kind=${kind}`,
        )
      ).json();
      assert.deepEqual(result.items, []);
    }
    assert(
      points.items
        .slice(0, 21)
        .every((p) => p.values.indicador_2__long_stop === null),
    );
    assert(points.items[21].values.indicador_2__long_stop !== null);
    assert(
      points.items
        .slice(0, 724)
        .every((p) => p.values.indicador_4__value === null),
    );
    assert(points.items[724].values.indicador_4__value !== null);
    assert(
      points.items
        .slice(0, 7)
        .every((p) => p.values.indicador_5__lips === null),
    );
    const lips =
      raw
        .slice(0, 5)
        .reduce((a, c) => a + (Number(c[2]) + Number(c[3])) / 2, 0) / 5;
    assert(
      Math.abs(Number(points.items[7].values.indicador_5__lips) - lips) < 1e-8,
    );
    assert.equal(raw[0][0] % 86400000, 0);
    assert(
      points.items
        .slice(0, 288)
        .every((p) => p.values.indicador_6__pivot === null),
    );
    const pivot =
      (Math.max(...raw.slice(0, 288).map((c) => Number(c[2]))) +
        Math.min(...raw.slice(0, 288).map((c) => Number(c[3]))) +
        Number(raw[287][4])) /
      3;
    assert(
      Math.abs(Number(points.items[288].values.indicador_6__pivot) - pivot) <
        1e-8,
    );
    assert(
      points.items
        .slice(288, 576)
        .every(
          (p) =>
            p.values.indicador_6__pivot ===
            points.items[288].values.indicador_6__pivot,
        ),
    );
    await page.reload();
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page.waitForFunction(
      () => document.querySelectorAll(".chart canvas").length >= 6,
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
      await page.locator(".chart-panel").scrollIntoViewIfNeeded();
      await page.locator(".chart-panel").screenshot({
        path: path.join(output, `analysis-${viewport.width}.png`),
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    let exportPages = 0;
    // Keep real HTTP/database responses, but force small pages to verify downloads.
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
      if (format === "JSON") {
        const exported = JSON.parse(content);
        assert.equal(exported.points.length, 865);
        assert.equal(exported.contract_version, "INDICATOR_SERIES_EXPORT@1");
        assert.equal(exported.run.id, runId);
        assert.deepEqual(exported.points, points.items);
        assert.deepEqual(exported.run.parameters, run.parameters);
      } else {
        const lines = content
          .replace(/^\uFEFF/, "")
          .trimEnd()
          .split("\r\n");
        assert.equal(lines.length, 866);
        assert.equal(lines[0].split(",").length, 8);
        assert(lines[0].includes('"indicador_6__pivot"'));
        assert(!lines[0].includes('"indicador_2__short_stop"'));
        assert(
          lines
            .at(-1)
            .includes(`"${points.items.at(-1).values.indicador_1__value}"`),
        );
      }
      await page
        .getByRole("row")
        .filter({ hasText: runId })
        .getByRole("button", { name: "Exportar PDF", exact: true })
        .waitFor({ state: "visible" });
    }
    assert.equal(exportPages, 10);
    const download = page.waitForEvent("download");
    await page
      .getByRole("row")
      .filter({ hasText: runId })
      .getByRole("button", { name: "Exportar PDF", exact: true })
      .click();
    await (await download).saveAs(path.join(output, "analysis-parameters.pdf"));
    assert.deepEqual(errors, []);
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        {
          version: "0.4.0",
          browser: await browser.version(),
          runId,
          kind: run.kind,
          policy: run.policy,
          parameters: run.parameters,
          points: points.items.length,
          selected_columns: Object.keys(run.series_metadata),
          export_pages: exportPages,
          exports: ["CSV", "JSON"],
          events: 0,
          equity: 0,
          summary: run.summary,
          viewports: [1440, 390],
          errors,
        },
        null,
        2,
      ),
    );
    console.log("PASSED independent analysis; output:", output);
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
