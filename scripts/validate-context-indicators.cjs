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
      ["MA_CROSS@1", ["fast", "slow"]],
      ["MA_RIBBON@2", ["short", "medium", "long"]],
      ["ROLLING_REGRESSION_CHANNEL@1", ["upper", "lower"]],
      ["WILLIAMS_FRACTAL@1", ["low"]],
      ["RELATIVE_VOLUME_TIME@1", []],
      ["UTC_SESSIONS@1", ["active_b"]],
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
      .getByLabel("indicador_6 · Dias anteriores por horário", { exact: true })
      .fill("2");
    await page
      .getByLabel("indicador_6 · Modo de volume", { exact: true })
      .selectOption("cumulative");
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
    assert.equal(selection.length, 7);
    assert.equal(selection[0].parameters.period, 2);
    assert.deepEqual(selection[1].outputs, ["crossing"]);
    assert.deepEqual(selection[4].outputs, ["high", "pivot_time_ms"]);
    assert.deepEqual(selection[5].parameters, { days: 2, mode: "cumulative" });
    assert.deepEqual(selection[6].outputs, ["active_a"]);
    assert.deepEqual(run.series_metadata.indicador_2__crossing.bounds, [-1, 1]);
    assert.equal(run.series_metadata.indicador_3__longest.pane, "price");
    assert.equal(run.series_metadata.indicador_4__mean.pane, "price");
    assert.equal(
      run.series_metadata.indicador_5__pivot_time_ms.unit,
      "timestamp_ms",
    );
    assert.equal(run.series_metadata.indicador_6__value.unit, "ratio");
    assert.deepEqual(run.series_metadata.indicador_7__active_a.bounds, [0, 1]);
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
    let previous = null;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      const values = points.items[i].values;
      if (i < 20) assert.equal(values.indicador_2__crossing, null);
      else {
        const cents = raw
          .slice(i - 20, i + 1)
          .map((c) => Math.round(Number(c[4]) * 100));
        const fast = cents.slice(-9).reduce((a, v) => a + v, 0);
        const slow = cents.reduce((a, v) => a + v, 0);
        const difference = fast * 21 - slow * 9;
        const cross =
          previous === null
            ? 0
            : difference > 0 && previous <= 0
              ? 1
              : difference < 0 && previous >= 0
                ? -1
                : 0;
        assert.equal(Number(values.indicador_2__crossing), cross);
        previous = difference;
      }
      if (i < 39) assert.equal(values.indicador_3__longest, null);
      if (i < 119) assert.equal(values.indicador_4__mean, null);
      if (i < 4) assert.equal(values.indicador_5__high, null);
      if (values.indicador_5__high !== null) {
        assert.equal(Number(values.indicador_5__pivot_time_ms), raw[i - 2][0]);
        assert.equal(
          Number(values.indicador_5__high),
          Math.max(...raw.slice(i - 4, i + 1).map((r) => Number(r[2]))),
        );
      }
      const hour = (c[0] % 86400000) / 3600000;
      assert.equal(
        Number(values.indicador_7__active_a),
        hour >= 7 && hour < 15 ? 1 : 0,
      );
      if (i < 288) assert.equal(values.indicador_6__value, null);
    }
    const firstVolume = Number(raw[288][5]);
    assert(
      Math.abs(
        Number(points.items[288].values.indicador_6__value) -
          firstVolume / Number(raw[0][5]),
      ) < 1e-8,
    );
    const last = raw.length - 1;
    const slot = last % 288;
    const current = raw
      .slice(last - slot, last + 1)
      .reduce((a, c) => a + Number(c[5]), 0);
    const histories = [];
    for (
      let start = (Math.floor(last / 288) - 1) * 288;
      start >= 0 && histories.length < 2;
      start -= 288
    )
      histories.push(
        raw
          .slice(start, start + slot + 1)
          .reduce((a, c) => a + Number(c[5]), 0),
      );
    const rel =
      current / (histories.reduce((a, v) => a + v, 0) / histories.length);
    assert(
      Math.abs(Number(points.items[last].values.indicador_6__value) - rel) <
        1e-8,
    );
    const closes = raw.slice(-120).map((c) => Number(c[4]));
    const mean = closes.reduce((a, v) => a + v, 0) / 120;
    const xmean = 59.5;
    const covariance = closes.reduce(
      (a, v, i) => a + (i - xmean) * (v - mean),
      0,
    );
    const xvariance = closes.reduce((a, _, i) => a + (i - xmean) ** 2, 0);
    assert(
      Math.abs(
        Number(points.items[last].values.indicador_4__mean) -
          (mean + (covariance / xvariance) * xmean),
      ) < 1e-8,
    );
    const ribbon = raw.slice(-40).reduce((a, c) => a + Number(c[4]), 0) / 40;
    assert(
      Math.abs(
        Number(points.items[last].values.indicador_3__longest) - ribbon,
      ) < 1e-8,
    );
    assert(points.items.some((p) => p.values.indicador_5__high !== null));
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
        assert.equal(lines[0].split(",").length, 10);
        assert(lines[0].includes('"indicador_7__active_a"'));
        assert(!lines[0].includes('"indicador_3__short"'));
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
