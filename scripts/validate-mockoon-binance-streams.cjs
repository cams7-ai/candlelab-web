// Node.js 22+. Start docs/mockoon/binance-spot-streams.json before running.
const assert = require("node:assert/strict");
const base = (
  process.env.MOCKOON_SPOT_BASE_URL || "http://127.0.0.1:3004"
).replace(/\/$/, "");
const sockets = [];
function capture(name, count = 4) {
  const url = new URL(`/ws/btcusdt@${name}`, base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(url);
  sockets.push(ws);
  const rows = [];
  let resolveReady, rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  let resolveDone, rejectDone;
  const done = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  // Observe early failures before the main validation awaits either promise.
  ready.catch(() => {});
  done.catch(() => {});
  const timeout = setTimeout(() => {
    const error = new Error(`Timeout recebendo ${name}`);
    rejectReady(error);
    rejectDone(error);
    ws.close();
  }, 10000);
  ws.addEventListener("open", () => resolveReady());
  ws.addEventListener("error", () => {
    clearTimeout(timeout);
    const error = new Error(`Falha ao conectar ${url}`);
    rejectReady(error);
    rejectDone(error);
  });
  ws.addEventListener("message", (event) => {
    try {
      rows.push(JSON.parse(event.data));
      if (rows.length >= count) {
        clearTimeout(timeout);
        resolveDone(rows);
      }
    } catch (error) {
      clearTimeout(timeout);
      rejectDone(error);
    }
  });
  return {
    ready,
    done,
    rows,
    cancel: () => {
      clearTimeout(timeout);
      ws.close();
    },
  };
}
const integer = (value) => assert.ok(Number.isSafeInteger(value) && value >= 0);
const decimal = (value) => assert.match(value, /^\d+(?:\.\d+)?$/);
(async () => {
  const info = await fetch(base + "/v1/mock-info");
  assert.equal(info.status, 200);
  assert.equal((await info.json()).synthetic, true);
  const book = capture("bookTicker"),
    depth = capture("depth"),
    trades = capture("aggTrade");
  try {
    await Promise.all([book.ready, depth.ready, trades.ready]);
    const response = await fetch(
      base + "/api/v3/depth?symbol=BTCUSDT&limit=100",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-CandleLab-Synthetic"), "true");
    const snapshot = await response.json();
    integer(snapshot.lastUpdateId);
    const [books, depths, fills] = await Promise.all([
      book.done,
      depth.done,
      trades.done,
    ]);
    for (const [i, row] of books.entries()) {
      assert.equal(row.s, "BTCUSDT");
      integer(row.u);
      for (const key of ["b", "B", "a", "A"]) decimal(row[key]);
      assert.ok(Number(row.b) <= Number(row.a));
      if (i) {
        assert.equal(row.u, books[i - 1].u + 1);
        assert.notEqual(row.B, books[i - 1].B);
      }
    }
    // Apply absolute quantities after the snapshot, as a local-book consumer would.
    let last = snapshot.lastUpdateId;
    const bids = new Map(snapshot.bids),
      asks = new Map(snapshot.asks);
    let applied = 0;
    for (const row of depths) {
      assert.equal(row.e, "depthUpdate");
      assert.equal(row.s, "BTCUSDT");
      for (const key of ["E", "U", "u"]) integer(row[key]);
      if (row.u <= last) continue;
      assert.equal(row.U, last + 1);
      for (const [levels, book] of [
        [row.b, bids],
        [row.a, asks],
      ]) {
        for (const [price, quantity] of levels) {
          decimal(price);
          decimal(quantity);
          if (Number(quantity) === 0) book.delete(price);
          else book.set(price, quantity);
        }
      }
      last = row.u;
      applied++;
    }
    assert.ok(applied > 0, "Não houve atualização após o snapshot");
    assert.ok(bids.size && asks.size);
    for (const [i, row] of fills.entries()) {
      assert.equal(row.e, "aggTrade");
      assert.equal(row.s, "BTCUSDT");
      for (const key of ["E", "T", "a", "f", "l"]) integer(row[key]);
      assert.equal(row.E, row.T);
      assert.equal(row.f, row.a);
      assert.equal(row.l, row.a);
      decimal(row.p);
      decimal(row.q);
      assert.equal(typeof row.m, "boolean");
      assert.equal(typeof row.M, "boolean");
      assert.equal(row.p, row.m ? books[0].b : books[0].a);
      if (i) {
        assert.equal(row.a, fills[i - 1].a + 1);
        assert.notEqual(row.m, fills[i - 1].m);
      }
    }
    const buy = fills
      .slice(0, 4)
      .filter((row) => !row.m)
      .reduce((sum, row) => sum + Number(row.q), 0);
    const sell = fills
      .slice(0, 4)
      .filter((row) => row.m)
      .reduce((sum, row) => sum + Number(row.q), 0);
    assert.ok(Math.abs((buy - sell) / (buy + sell) - 0.2) < 1e-12);
    assert.equal(
      (await fetch(base + "/api/v3/depth?symbol=ETHUSDT")).status,
      400,
    );
    if (process.env.MOCKOON_SPOT_REST_CHECKS === "1") {
      const get = async (path) => {
        const response = await fetch(base + path);
        assert.equal(
          response.status,
          200,
          `${path}: ${await response.clone().text()}`,
        );
        assert.equal(response.headers.get("X-CandleLab-Synthetic"), "true");
        return response.json();
      };
      const original = require("../src/mocks/scalpingTutorial.json");
      assert.deepEqual(await get("/v1/scalping"), original);
      const before = await get("/api/v3/depth?symbol=BTCUSDT");
      const ticker = await get("/api/v3/ticker/bookTicker?symbol=BTCUSDT");
      const after = await get("/api/v3/depth?symbol=BTCUSDT");
      assert.deepEqual(
        Object.keys(ticker).sort(),
        ["symbol", "bidPrice", "bidQty", "askPrice", "askQty"].sort(),
      );
      assert.equal(ticker.symbol, "BTCUSDT");
      for (const key of ["bidPrice", "askPrice", "bidQty", "askQty"])
        decimal(ticker[key]);
      assert.equal(ticker.bidPrice, before.bids[0][0]);
      assert.equal(ticker.askPrice, before.asks[0][0]);
      if (before.lastUpdateId === after.lastUpdateId) {
        assert.equal(ticker.bidQty, before.bids[0][1]);
        assert.equal(ticker.askQty, before.asks[0][1]);
      }
      const history = await get("/api/v3/aggTrades?symbol=BTCUSDT");
      for (const event of fills.slice(0, 4)) {
        const { e, E, s, ...rest } = event;
        assert.deepEqual(
          history.find((row) => row.a === rest.a),
          rest,
        );
      }
      const selected = fills.slice(1, 3).map(({ e, E, s, ...row }) => row);
      assert.deepEqual(
        await get(
          `/api/v3/aggTrades?symbol=BTCUSDT&fromId=${selected[0].a}&limit=2`,
        ),
        selected,
      );
      assert.deepEqual(
        await get(
          `/api/v3/aggTrades?symbol=BTCUSDT&startTime=${selected[0].T}&endTime=${selected[1].T}`,
        ),
        selected,
      );
      assert.equal(
        (await get("/api/v3/aggTrades?symbol=BTCUSDT&limit=1")).length,
        1,
      );
      assert.deepEqual(
        await get("/api/v3/aggTrades?symbol=BTCUSDT&fromId=9999999999"),
        [],
      );
      for (const path of [
        "/api/v3/ticker/bookTicker?symbol=ETHUSDT",
        "/api/v3/aggTrades?symbol=ETHUSDT",
        "/api/v3/aggTrades?symbol=BTCUSDT&limit=0",
        "/api/v3/aggTrades?symbol=BTCUSDT&limit=1001",
        "/api/v3/aggTrades?symbol=BTCUSDT&fromId=abc",
        "/api/v3/depth?symbol=BTCUSDT&limit=0",
      ])
        assert.equal((await fetch(base + path)).status, 400, path);
      console.log(
        "Mockoon integrado: bookTicker/depth consistentes, aggTrades igual ao stream, filtros inclusivos, paginação e tutorial preservado.",
      );
    }
    console.log(
      "Mockoon WebSocket: bookTicker, depth, aggTrade, sequência de IDs, tipos JSON, snapshot e fluxo sintético validados.",
    );
  } finally {
    book.cancel();
    depth.cancel();
    trades.cancel();
  }
})().catch((error) => {
  console.error(error);
  sockets.forEach((ws) => ws.close());
  process.exitCode = 1;
});
