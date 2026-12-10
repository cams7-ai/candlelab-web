const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const reportRoot = fs.existsSync(path.join(root, "relatorio_127_indicadores_tradingview")) ? root : path.resolve(root, "../candlelab-docs");
const report = path.join(reportRoot, "relatorio_127_indicadores_tradingview");
const base = (process.env.MOCKOON_OI_BASE_URL || "http://127.0.0.1:3002").replace(/\/$/, "");
(async () => {
  const endpoint = base + "/futures/data/openInterestHist";
  const rows = [];
  let start = 0;
  while (true) {
    const response = await fetch(endpoint + `?symbol=BTCUSDT&period=1h&startTime=${start}&limit=37`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-CandleLab-Data-Kind"), "historical_replay");
    const page = await response.json();
    assert.ok(page.length <= 37);
    if (!page.length) break;
    page.forEach((r, i) => {
      assert.equal(r.symbol, "BTCUSDT");
      assert.ok(r.timestamp >= start);
      if (i) assert.ok(r.timestamp > page[i-1].timestamp);
      assert.equal(typeof r.sumOpenInterest, "string");
    });
    rows.push(...page);
    start = page.at(-1).timestamp + 1;
  }
  assert.equal(rows.length, 256);
  const candles = JSON.parse(fs.readFileSync(path.join(report, "data/BTCUSDT-1h-janela-recente-klines.json")));
  const example = JSON.parse(fs.readFileSync(path.join(report, "data/074-open-interest-exemplo.json")));
  const quantities = Object.values(example.series)[0];
  candles.forEach((c,i) => {
    const values = rows.filter((r) => r.timestamp >= c[0] && r.timestamp <= c[6]);
    assert.equal(values.length, 1);
    assert.equal(Number(values[0].sumOpenInterest), quantities[i], `quantity bar ${i}`);
    assert.equal(Number(values[0].sumOpenInterestValue), example.details.open_interest_value_usdt[example.global_indices_in_calculation[i]], `USDT bar ${i}`);
  });
  const stamp = rows[10].timestamp;
  const bounded = await (await fetch(endpoint + `?symbol=BTCUSDT&period=1h&startTime=${stamp}&endTime=${stamp}`)).json();
  assert.deepEqual(bounded, [rows[10]]);
  assert.deepEqual(await (await fetch(endpoint + "?symbol=BTCUSDT&period=1h&endTime=1")).json(), []);
  for (const query of ["symbol=ETHUSDT&period=1h", "symbol=BTCUSDT&period=5m"]) {
    assert.equal((await fetch(endpoint + "?" + query)).status, 400);
  }
  console.log("Replay Binance: paginação, limites inclusivos, lacunas, contrato e 240/240 barras (quantidade e USDT) aprovados.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
