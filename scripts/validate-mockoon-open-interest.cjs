// Start docs/mockoon/open-interest.json before running this read-only check.
const assert = require("node:assert/strict");
const base = (process.env.MOCKOON_OI_BASE_URL || "http://127.0.0.1:3002").replace(/\/$/, "");
(async () => {
  const endpoint = base + "/v1/open-interest";
  const start = 1781049600000;
  for (const interval of [60000, 300000, 3600000]) {
    const query = `?symbol=ETHUSDT&start_time_ms=${start}&end_time_ms=${start + 5 * interval}&interval_ms=${interval}&count=6`;
    const response = await fetch(endpoint + query);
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
  console.log("Mockoon OI: seis cenários e intervalos de 1m, 5m e 1h aprovados.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
