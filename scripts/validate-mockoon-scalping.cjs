// Node.js 22+. Start the REST/WebSocket environment docs/mockoon/scalping.json.
process.env.MOCKOON_SPOT_BASE_URL ||= "http://127.0.0.1:3003";
process.env.MOCKOON_SPOT_REST_CHECKS = "1";
require("./validate-mockoon-binance-streams.cjs");
