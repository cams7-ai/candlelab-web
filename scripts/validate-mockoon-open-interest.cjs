// Start docs/mockoon/open-interest.json before running this read-only check.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = (process.env.MOCKOON_OI_BASE_URL || "http://127.0.0.1:3002").replace(/\/$/, "");
(async () => {
  const endpoint = base + "/v1/open-interest";
  const start = 1781049600000;
  for (const interval of [60000, 300000, 3600000]) {
    const query = `?symbol=ETHUSDT&start_time_ms=${start}&end_time_ms=${start + 5 * interval}&interval_ms=${interval}&count=6`;
    const response = await fetch(endpoint + query + "&scenario=synthetic");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-CandleLab-Synthetic"), "true");
    const rows = await response.json();
    assert.equal(rows.length, 6);
    rows.forEach((row, i) => {
      assert.equal(row.observed_at_ms, start + i * interval);
      assert.equal(typeof row.quantity, "string");
      assert.equal(typeof row.value_usdt, "string");
    });
    assert.ok(BigInt(rows[1].quantity) > BigInt(rows[0].quantity));
    assert.ok(BigInt(rows[4].quantity) < BigInt(rows[3].quantity));
    const constant = await (await fetch(endpoint + query + "&scenario=constant")).json();
    assert.equal(constant.length, 6);
    assert.equal(new Set(constant.map((r) => r.quantity)).size, 1);
    const gaps = await (await fetch(endpoint + query + "&scenario=gaps")).json();
    assert.deepEqual(gaps.map((row) => row.observed_at_ms), [start, start + 2 * interval]);
    const invalid = await (await fetch(endpoint + query + "&scenario=invalid")).json();
    assert.equal(invalid[0].quantity, "-1");
  }
  assert.deepEqual(await (await fetch(endpoint + "?scenario=empty")).json(), []);
  assert.equal((await fetch(endpoint + "?scenario=error")).status, 503);
  const env = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../docs/mockoon/open-interest.json")));
  const expected = JSON.parse(env.data.find((b) => b.id === "oi-report-074").value);
  const response = await fetch(endpoint + "?symbol=BTCUSDT");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-CandleLab-Fixture"), "BINANCE_USDM_REPORT_074_REPLAY");
  const historical = await response.json();
  assert.deepEqual(historical, expected);
  assert.equal(historical.length, 2896);
  // Range filtering preserves real observation times and includes both endpoints.
  const startTime = historical[10].observed_at_ms;
  const endTime = historical[20].observed_at_ms;
  assert.deepEqual(await (await fetch(endpoint + `?symbol=BTCUSDT&start_time_ms=${startTime}&end_time_ms=${endTime}&count=1&interval_ms=60000`)).json(), historical.slice(10, 21));
  for (const query of ["symbol=ETHUSDT", "end_time_ms=1781136000000", "start_time_ms=1800000000000", "start_time_ms=1800000000000&end_time_ms=1"]) {
    assert.deepEqual(await (await fetch(endpoint + "?" + query)).json(), []);
  }
  // Independently compare hourly closing quantities against the report's 240 plotted bars.
  const reportRoot = path.resolve(__dirname, "../../candlelab-docs/relatorio_127_indicadores_tradingview");
  const reportFile = path.join(reportRoot, "data/074-open-interest-exemplo.json");
  if (fs.existsSync(reportFile)) {
    const report = JSON.parse(fs.readFileSync(reportFile));
    const candles = JSON.parse(fs.readFileSync(path.join(reportRoot, "data/BTCUSDT-1h-janela-recente-klines.json")));
    const values = Object.values(report.series)[0];
    assert.equal(values.length, 240);
    candles.forEach((candle, i) => {
      const rows = historical.filter((r) => r.observed_at_ms >= candle[0] && r.observed_at_ms <= candle[6]);
      assert.equal(rows.length ? Number(rows.at(-1).quantity) : null, values[i], `report quantity bar ${i}`);
      assert.equal(rows.length ? Number(rows.at(-1).value_usdt) : null, report.details.open_interest_value_usdt[report.global_indices_in_calculation[i]], `report USDT bar ${i}`);
    });
    console.log("Ficha 074: 240/240 quantidades e valores em USDT idênticos ao relatório.");
  }
  console.log("Mockoon OI: replay de 2896 observações, filtros e sete cenários aprovados.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
