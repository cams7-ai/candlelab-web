// Rebuild the self-contained Mockoon fixture from the report's original Binance data.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const source = path.resolve(root, "../candlelab-docs/relatorio_127_indicadores_tradingview/data/BTCUSDT-USD-M-open-interest.json");
const original = fs.readFileSync(source);
const rows = JSON.parse(original).map((row) => ({
  observed_at_ms: Date.parse(row.create_time.replace(" ", "T") + "Z"),
  quantity: row.sum_open_interest,
  value_usdt: row.sum_open_interest_value,
})).sort((a, b) => a.observed_at_ms - b.observed_at_ms);
if (rows.some((r, i) => !Number.isSafeInteger(r.observed_at_ms) || (i && rows[i - 1].observed_at_ms >= r.observed_at_ms))) {
  throw new Error("Invalid or duplicate historical timestamps");
}
const file = path.join(root, "docs/mockoon/open-interest.json");
const env = JSON.parse(fs.readFileSync(file));
const route = env.routes.find((r) => r.endpoint === "v1/open-interest");
let historical = route.responses.find((r) => r.label === "Histórico Binance da ficha 074 (replay)");
if (!historical) {
  const synthetic = route.responses.find((r) => r.default);
  synthetic.default = false;
  synthetic.rules = [{ target: "query", modifier: "scenario", value: "synthetic", operator: "equals", invert: false }];
  historical = structuredClone(synthetic);
  historical.uuid = "389b9889-a717-418a-b135-64c1a88cb074";
  route.responses.push(historical);
}
historical.default = true;
historical.rules = [];
historical.label = "Histórico Binance da ficha 074 (replay)";
// Accumulate a JSON separator in the #each data frame; no trailing comma for empty/subset responses.
historical.body = `{{setVar 'separator' ''}}[\n{{#if (eq (queryParam 'symbol' 'BTCUSDT') 'BTCUSDT')}}{{#each (dataRaw 'oi-report-074')}}{{#if (gte observed_at_ms (queryParam 'start_time_ms' '0'))}}{{#if (lte observed_at_ms (queryParam 'end_time_ms' '8640000000000000'))}}{{getVar 'separator'}}{{{stringify this}}}{{setVar 'separator' ','}}{{/if}}{{/if}}{{/each}}{{/if}}\n]`;
historical.headers = historical.headers.filter((h) => h.key !== "X-CandleLab-Fixture");
historical.headers.push({ key: "X-CandleLab-Fixture", value: "BINANCE_USDM_REPORT_074_REPLAY" });
route.documentation = "Padrão: replay BTCUSDT do histórico Binance da ficha 074, filtrado por start_time_ms/end_time_ms, sem interpolar nem deslocar datas. Cenários artificiais: synthetic, constant, gaps, empty, invalid, error. O transporte permanece MOCK.";
const bucket = {
  uuid: "e4c619c0-5516-4bcd-80ef-f00f5b185074", id: "oi-report-074",
  name: "Binance USD-M BTCUSDT — ficha 074",
  documentation: `Fonte: relatorio_127_indicadores_tradingview/data/BTCUSDT-USD-M-open-interest.json; SHA-256: ${crypto.createHash("sha256").update(original).digest("hex")}. Datas UTC e strings decimais originais preservadas.`,
  value: JSON.stringify(rows),
};
env.data = env.data.filter((b) => b.id !== bucket.id).concat(bucket);
fs.writeFileSync(file, JSON.stringify(env, null, 2) + "\n");
console.log(`Replay atualizado: ${rows.length} observações, ${new Date(rows[0].observed_at_ms).toISOString()} a ${new Date(rows.at(-1).observed_at_ms).toISOString()}.`);
