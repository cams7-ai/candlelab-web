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
        "../../candlelab-api/tests/fixtures/report_geometry_reference.json",
      ),
      "utf8",
    ),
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
      .fill("Validação 0.4.0 - painéis de indicadores");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page.waitForURL((url) =>
      /#\/sessions\/(?!new(?:$|\?))[^/?]+/.test(url.href),
    );
    const sessionId = page.url().split("#")[1].split("/")[2].split("?")[0];
    const created = await page.request.post(
      `http://127.0.0.1:18004/api/v1/sessions/${sessionId}/runs`,
      { data: { strategy_id: "TV_MACD@1", parameters: {} } },
    );
    assert.equal(created.status(), 202);
    const runId = (await created.json()).id;
    let run;
    for (let i = 0; i < 100; i++) {
      run = await (
        await page.request.get(`http://127.0.0.1:18004/api/v1/runs/${runId}`)
      ).json();
      if (run.status === "completed" || run.status === "failed") break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(run.status, "completed", JSON.stringify(run.error));
    assert(run.summary);
    assert.equal(run.strategy_id, "TV_MACD@1");
    await page.goto(
      `http://127.0.0.1:15175/#/sessions/${sessionId}?run=${runId}`,
    );
    await page.reload();
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    let exportPages = 0;
    let pdfCandlePages = 0;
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
    await page.route("**/api/v1/datasets/*/candles?**", async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("limit") === "1000") {
        pdfCandlePages++;
        url.searchParams.set("limit", "200");
        await route.continue({ url: url.href });
      } else await route.continue();
    });
    const download = page.waitForEvent("download");
    await page
      .getByRole("row")
      .filter({ hasText: runId })
      .getByRole("button", { name: "Exportar PDF", exact: true })
      .click();
    await (await download).saveAs(path.join(output, "backtest-panels.pdf"));
    assert.equal(exportPages, 6);
    assert.equal(pdfCandlePages, 6);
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
          points: reference.candles.length,
          selected_columns: Object.keys(run.series_metadata),

          pdf_indicator_pages: exportPages,
          pdf_candle_pages: pdfCandlePages,
          exports: ["PDF"],

          summary: run.summary,
          viewports: [1440],
          errors,
        },
        null,
        2,
      ),
    );
    console.log("PASSED backtest PDF; output:", output);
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
