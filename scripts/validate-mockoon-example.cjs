// Start docs/mockoon/analyst-price-target.json before running this read-only check.
const assert = require("node:assert/strict");
const base = (process.env.MOCKOON_BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
(async () => {
  const endpoint = base + "/v1/analyst-consensus";
  const query = "?symbol=ETHUSDT&currency=USD&published_at_ms=1781049600000&horizon_end_ms=1812585600000";
  const response = await fetch(endpoint + query);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-CandleLab-Synthetic"), "true");
  const rows = await response.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].symbol, "ETHUSDT");
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[0].published_at_ms, 1781049600000);
  assert.equal(rows[0].horizon_end_ms, 1812585600000);
  assert.match(rows[0].provider, /^MOCK/);
  assert.equal((await (await fetch(endpoint + "?scenario=empty")).json()).length, 0);
  const invalid = await (await fetch(endpoint + query + "&scenario=invalid")).json();
  assert.ok(BigInt(invalid[0].low) > BigInt(invalid[0].mean));
  assert.equal((await fetch(endpoint + "?scenario=error")).status, 503);
  console.log("Mockoon: resposta dinâmica, ausência de consenso, dados inválidos e erro HTTP aprovados.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
