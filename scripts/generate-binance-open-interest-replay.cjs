// Self-contained Mockoon endpoint with Binance-compatible field names and pagination.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const report = fs.existsSync(path.join(root, "relatorio_127_indicadores_tradingview"))
  ? root : path.resolve(root, "../candlelab-docs");
const source = path.join(report, "relatorio_127_indicadores_tradingview/data/BTCUSDT-USD-M-open-interest.json");
const original = fs.readFileSync(source);
const decimal = (value) => value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
const byHour = new Map();
for (const row of JSON.parse(original)) {
  const timestamp = Date.parse(row.create_time.replace(" ", "T") + "Z");
  const key = Math.floor(timestamp / 3600000);
  if (!Number.isSafeInteger(timestamp)) throw new Error("Invalid timestamp");
  const next = { symbol: "BTCUSDT", timestamp, sumOpenInterest: decimal(row.sum_open_interest), sumOpenInterestValue: decimal(row.sum_open_interest_value) };
  for (const value of [next.sumOpenInterest, next.sumOpenInterestValue]) {
    if (!/^\d+(?:\.\d{1,12})?$/.test(value)) throw new Error("Unsupported decimal precision");
  }
  if (!byHour.has(key) || byHour.get(key).timestamp < timestamp) byHour.set(key, next);
}
const rows = [...byHour.values()].sort((a,b) => a.timestamp - b.timestamp);
const file = path.join(root, "docs/mockoon/open-interest.json");
const env = JSON.parse(fs.readFileSync(file));
const prototype = env.routes.find((r) => r.endpoint === "v1/open-interest");
const response = structuredClone(prototype.responses.find((r) => r.default));
Object.assign(response, { uuid: "61b38645-d235-484d-ace5-74d228005001", label: "Reprodução histórica 074 — formato Binance", default: true, rules: [], bodyType: "INLINE", disableTemplating: false });
response.headers = [
  { key: "Content-Type", value: "application/json" },
  { key: "X-CandleLab-Fixture", value: "BINANCE_USDM_REPORT_074_REPLAY" },
  { key: "X-CandleLab-Data-Kind", value: "historical_replay" },
];
response.body = `{{setVar 'separator' ''}}{{setVar 'emitted' 0}}[\n{{#each (dataRaw 'oi-binance-report-074')}}{{#if (gte timestamp (queryParam 'startTime' '0'))}}{{#if (lte timestamp (queryParam 'endTime' '8640000000000000'))}}{{#if (lt (getVar 'emitted') (queryParam 'limit' '500'))}}{{#if (lt (getVar 'emitted') 500)}}{{getVar 'separator'}}{{{stringify this}}}{{setVar 'separator' ','}}{{setVar 'emitted' (add (getVar 'emitted') 1)}}{{/if}}{{/if}}{{/if}}{{/if}}{{/each}}\n]`;
const invalid = structuredClone(response);
Object.assign(invalid, { uuid: "61b38645-d235-484d-ace5-74d228005002", label: "Contrato ou intervalo não suportado", default: false, statusCode: 400, body: '{"code":-1130,"msg":"Replay 074 supports only symbol=BTCUSDT and period=1h"}', rules: [
  { target: "query", modifier: "symbol", operator: "equals", value: "BTCUSDT", invert: true },
  { target: "query", modifier: "period", operator: "equals", value: "1h", invert: true },
], rulesOperator: "OR" });
const route = { ...structuredClone(prototype), uuid: "61b38645-d235-484d-ace5-74d228005000", endpoint: "futures/data/openInterestHist", documentation: "Replay 074: BTCUSDT/1h. Última observação real dentro de cada hora, timestamp original preservado. startTime/endTime inclusivos, limit até 500. Não é o serviço online Binance.", responses: [invalid, response] };
env.routes = env.routes.filter((r) => r.endpoint !== route.endpoint).concat(route);
env.rootChildren = env.rootChildren.filter((r) => r.uuid !== route.uuid).concat({ type: "route", uuid: route.uuid });
const bucket = { uuid: "61b38645-d235-484d-ace5-74d228005003", id: "oi-binance-report-074", name: "Binance — reprodução horária da ficha 074", documentation: `Última observação por hora, sem preencher lacunas; strings decimais normalizadas sem arredondar. Fonte: BTCUSDT-USD-M-open-interest.json; SHA-256: ${crypto.createHash("sha256").update(original).digest("hex")}`, value: JSON.stringify(rows) };
env.data = env.data.filter((b) => b.id !== bucket.id).concat(bucket);
fs.writeFileSync(file, JSON.stringify(env, null, 2) + "\n");
console.log(`Binance-compatible replay: ${rows.length} hourly observations.`);
