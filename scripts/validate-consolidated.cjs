const selectIndicator = require("./select-indicator.cjs");
if (process.env.CANDLELAB_VISUAL_TEST !== "1")
  throw Error("Use serviços e banco exclusivos de teste.");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const fs = require("node:fs/promises"),
  path = require("node:path"),
  zlib = require("node:zlib"),
  assert = require("node:assert/strict");
(async () => {
  const output = process.env.CANDLELAB_VISUAL_OUTPUT;
  assert(output);
  await fs.mkdir(output, { recursive: true });
  const fixture = async (name) =>
    JSON.parse(
      zlib.gunzipSync(
        await fs.readFile(
          path.resolve(__dirname, "../../candlelab-api/tests/fixtures/" + name),
        ),
      ),
    );
  const ref = await fixture("report_external_reference.json.gz"),
    intrabar = await fixture("report_intrabar_profile_reference.json.gz");
  const rows = ref.candles.slice(-1200),
    offset = ref.candles.length - rows.length;
  const breadth = ref.breadth.slice(-1200),
    raw = JSON.stringify(rows),
    snapshots = {
      breadth: JSON.stringify(breadth),
      oi: JSON.stringify(ref.oi),
    };
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
  });
  let page;
  const errors = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1100 },
      locale: "pt-BR",
    });
    page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    });
    const create = async (url, data) => {
      const response = await page.request.post(
        "http://127.0.0.1:18004/api/v1" + url,
        { data },
      );
      assert(
        [200, 201, 202].includes(response.status()),
        await response.text(),
      );
      return response.json();
    };
    const upload = async (candles, interval) => {
      const response = await page.request.post(
        "http://127.0.0.1:18004/api/v1/datasets",
        {
          multipart: {
            symbol: "BTCUSDT",
            interval,
            file: {
              name: "reference.json",
              mimeType: "application/json",
              buffer: Buffer.from(JSON.stringify(candles)),
            },
          },
        },
      );
      assert([200, 201].includes(response.status()), await response.text());
      return response.json();
    };
    const wait = async (id) => {
      for (let i = 0; i < 200; i++) {
        const run = await (
          await page.request.get("http://127.0.0.1:18004/api/v1/runs/" + id)
        ).json();
        if (run.status === "completed") return run;
        assert.notEqual(run.status, "failed", JSON.stringify(run.error));
        await new Promise((r) => setTimeout(r, 200));
      }
      throw Error("Worker timeout");
    };
    const points = async (id) => {
      let cursor;
      const result = [];
      do {
        const url = new URL(
          `http://127.0.0.1:18004/api/v1/runs/${id}/series?kind=indicators&limit=200`,
        );
        if (cursor) url.searchParams.set("cursor", cursor);
        const value = await (await page.request.get(url.href)).json();
        result.push(...value.items);
        cursor = value.next_cursor;
      } while (cursor);
      return result;
    };
    await page.goto("http://127.0.0.1:15175/#/candles/new");
    await page.getByRole("tab", { name: "Enviar JSON", exact: true }).click();
    await page.getByLabel("Arquivo JSON *", { exact: false }).setInputFiles({
      name: "btc-hourly.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw),
    });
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
      .fill("Entrega consolidada 0.4.0 — fontes reais");
    await page
      .getByRole("button", { name: "Criar sessão", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Novo processamento", exact: true })
      .click();
    await page.getByRole("radio", { name: /Análise de indicadores/ }).check();
    const studies = [
      "SMA@1",
      "BREADTH_LINE@1",
      "BREADTH_RATIO@1",
      "BREADTH_CVI@1",
      "MOON_PHASES@1",
      "OPEN_INTEREST@1",
      "ANALYST_PRICE_TARGET@1",
      "TECHNICAL_RATINGS@3",
    ];
    for (let i = 0; i < studies.length; i++) {
      await selectIndicator(page, studies[i]);
      await page
        .getByRole("button", { name: "Adicionar indicador", exact: true })
        .click();
      if (i === 0) await page.getByLabel(/indicador_1 ·/).fill("2");
      if (i >= 1 && i <= 3)
        await page
          .getByLabel(
            `Importar indicador_${i + 1} · Observações externas (JSON)`,
            { exact: true },
          )
          .setInputFiles({
            name: "breadth.json",
            mimeType: "application/json",
            buffer: Buffer.from(snapshots.breadth),
          });
      if (i === 5)
        await page
          .getByLabel("Importar indicador_6 · Observações externas (JSON)", {
            exact: true,
          })
          .setInputFiles({
            name: "oi.json",
            mimeType: "application/json",
            buffer: Buffer.from(snapshots.oi),
          });
      await page
        .getByRole("button", { name: "Adicionar indicador", exact: true })
        .waitFor({ state: "visible" });
    }
    await page
      .getByRole("button", { name: "Iniciar processamento", exact: true })
      .click();
    await page
      .getByText("Concluído", { exact: true })
      .first()
      .waitFor({ timeout: 60000 });
    const analysisId = new URL(
        page.url().split("#")[1],
        "http://local",
      ).searchParams.get("run"),
      analysis = await wait(analysisId),
      data = await points(analysisId);
    assert.equal(data.length, 1200);
    const annexValue = (id) => Object.values(ref.annex[String(id)].series)[0];
    for (let i = 0; i < data.length; i++) {
      const values = data[i].values;
      for (const [id, key] of [
        [3, "indicador_2__value"],
        [35, "indicador_4__value"],
      ]) {
        const all = annexValue(id);
        assert(
          Math.abs(Number(values[key]) - (all[offset + i] - all[offset])) <
            Math.max(1e-5, Math.abs(all[offset + i] - all[offset]) * 1e-9),
        );
      }
      const ratio = i === 0 ? null : annexValue(4)[offset + i];
      if (ratio === null) assert.equal(values.indicador_3__value, null);
      else assert(Math.abs(Number(values.indicador_3__value) - ratio) < 1e-10);
      assert(
        Math.abs(
          Number(values.indicador_5__illuminated_pct) -
            100 * ref.lunar.illuminated_fraction[offset + i],
        ) < 1e-10,
      );
      const oi = annexValue(74)[offset + i];
      if (oi === null) assert.equal(values.indicador_6__quantity, null);
      else assert(Math.abs(Number(values.indicador_6__quantity) - oi) < 1e-8);
      assert.equal(values.indicador_7__mean, null);
    }
    assert(analysis.diagnostics.includes("NO_VALID_VALUES:indicador_7"));
    assert.notEqual(data.at(-1).values.indicador_8__rating, null);
    let exports = 0;
    await page.route("**/api/v1/runs/*/series?**", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.searchParams.get("kind") === "indicators" &&
        url.searchParams.get("limit") === "1000"
      ) {
        exports++;
        url.searchParams.set("limit", "200");
        await route.continue({ url: url.href });
      } else await route.continue();
    });
    for (const format of ["CSV", "JSON"]) {
      const received = page.waitForEvent("download");
      await page
        .getByRole("row")
        .filter({ hasText: analysisId })
        .getByRole("button", { name: "Exportar " + format, exact: true })
        .click();
      const name = path.join(output, "external-series." + format.toLowerCase());
      await (await received).saveAs(name);
      if (format === "JSON") {
        const file = JSON.parse(await fs.readFile(name, "utf8"));
        assert.deepEqual(file.points, data);
        assert.deepEqual(file.run, analysis);
      }
    }
    assert.equal(exports, 12);
    await page.unroute("**/api/v1/runs/*/series?**");
    const geometry = await create(`/sessions/${analysis.session_id}/analyses`, {
      indicators: [
        { key: "zig", indicator_id: "ZIGZAG_CONFIRMED@1", parameters: {} },
        { key: "cloud", indicator_id: "ICHIMOKU@1", parameters: {} },
        { key: "gaps", indicator_id: "RANGE_GAPS@1", parameters: {} },
        {
          key: "ribbon",
          indicator_id: "MA_RIBBON@2",
          parameters: { average_type: "ema" },
        },
      ],
    });
    await wait(geometry.id);
    await page.goto(
      `http://127.0.0.1:15175/#/sessions/${analysis.session_id}?run=${geometry.id}`,
    );
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page
      .getByRole("checkbox", {
        name: "Desenhos retrospectivos do relatório",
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
      .getByLabel("Período das caixas UTC", { exact: true })
      .selectOption("week");
    await page
      .getByRole("checkbox", {
        name: "Heikin Ashi nas caixas de período",
        exact: true,
      })
      .check();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1100 });
      await page
        .getByRole("button", { name: "Últimos 240", exact: true })
        .count()
        .then(async (n) => {
          if (n)
            await page
              .getByRole("button", { name: "Últimos 240", exact: true })
              .click();
          else
            await page
              .getByRole("button", { name: "Zoom +", exact: false })
              .click();
        });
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
        .screenshot({ path: path.join(output, `consolidated-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
    const pdfDownload = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: "Exportar PDF da visualização",
        exact: true,
      })
      .click();
    await (await pdfDownload).saveAs(path.join(output, "chart-view.pdf"));
    const minuteDataset = await upload(intrabar.candles, "1m"),
      hourDataset = await upload(intrabar.primary, "1h");
    const financialSession = await create("/sessions", {
      dataset_id: hourDataset.id,
      name: "Perfil comum com intrabarras",
      initial_cash: "1000",
      fee_rate: "0.001",
    });
    const profile = await create(`/sessions/${financialSession.id}/runs`, {
      strategy_id: "SMA_CROSS@1",
      parameters: { short_window: 2, long_window: 3 },
      execution: {
        intrabar_dataset_id: minuteDataset.id,
        stop_loss_pct: "1",
        take_profit_pct: "2",
        slippage_bps: "5",
      },
    });
    const completed = await wait(profile.id);
    assert.equal(completed.summary.final_position_qty, "0");
    assert.equal(
      completed.policy.intrabar_content_hash,
      minuteDataset.content_hash,
    );
    const quarterlyResponse = await page.request.post(
      `http://127.0.0.1:18004/api/v1/sessions/${financialSession.id}/quarterly-runs`,
      {
        headers: { "Idempotency-Key": "consolidated-quarter" },
        data: {
          strategy_id: "SMA_CROSS@1",
          parameters: { short_window: 2, long_window: 3 },
          execution: { intrabar_dataset_id: minuteDataset.id },
        },
      },
    );
    assert.equal(
      quarterlyResponse.status(),
      202,
      await quarterlyResponse.text(),
    );
    const quarterly = await quarterlyResponse.json();
    assert.equal(quarterly.items.length, 1);
    const quarterlyRun = await wait(quarterly.items[0].run.id);
    assert.equal(quarterlyRun.summary.final_position_qty, "0");
    const volumes = await create(
      `/sessions/${(await create("/sessions", { dataset_id: minuteDataset.id, name: "Volume OHLC", initial_cash: "1000", fee_rate: "0.001" })).id}/analyses`,
      {
        indicators: [
          {
            key: "delta",
            indicator_id: "VOLUME_DELTA_INTRABAR@1",
            parameters: { aggregate_minutes: 60 },
          },
        ],
      },
    );
    const volumeRun = await wait(volumes.id);
    await page.goto(
      `http://127.0.0.1:15175/#/sessions/${volumeRun.session_id}?run=${volumeRun.id}`,
    );
    await page.getByText("Concluído", { exact: true }).first().waitFor();
    await page
      .locator(".chart-panel")
      .screenshot({ path: path.join(output, "volume-candles.png") });
    assert.deepEqual(errors, []);
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(
        {
          version: "0.4.0",
          browser: await browser.version(),
          annex_comparisons: 1200,
          studies,
          external_diagnostics: analysis.diagnostics,
          export_pages: exports,
          geometry_run: geometry.id,
          viewports: [1440, 390],
          pdf_view_exported: true,
          profile_summary: completed.summary,
          intrabar_snapshot: completed.policy.intrabar_content_hash,
          quarterly_sessions: quarterly.items.length,
          quarterly_liquidated: quarterlyRun.summary.final_position_qty === "0",
          volume_ohlc_run: volumeRun.id,
          errors,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASSED consolidated external sources, geometry, PDF, intrabar execution, quarterly sessions and volume OHLC:",
      output,
    );
  } catch (error) {
    if (page)
      await page
        .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
        .catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
