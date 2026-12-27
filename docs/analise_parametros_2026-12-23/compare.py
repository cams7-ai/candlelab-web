import sys, json, itertools, urllib.request, urllib.parse, time
from pathlib import Path
from decimal import Decimal as D

sys.path.insert(0, str(Path(__file__).resolve().parents[2].parent / "candlelab-api"))
from candlelab.compare_secondary import _candles
from candlelab.domain.engine import simulate
from candlelab.domain.secondary_signals import simulate_secondary, CONTRACT

out = Path(__file__).resolve().parent
out.mkdir(exist_ok=True)
base = "http://localhost:8000/api/v1"


def get(path):
    with urllib.request.urlopen(base + path, timeout=30) as r:
        return json.load(r)


def candles(did, name):
    rows = []
    cursor = None
    while True:
        q = urllib.parse.urlencode(
            {"limit": 1000, **({"cursor": cursor} if cursor else {})}
        )
        p = get("/datasets/" + did + "/candles?" + q)
        rows += p["items"]
        cursor = p.get("next_cursor")
        if not cursor:
            break
    path = out / (name + ".json")
    path.write_text(json.dumps(rows))
    return _candles(path)


session = get("/sessions/b66953b1a6b24a13bd9bb796860d465a")
page = get("/sessions/" + session["id"] + "/runs?limit=100")
r = next(
    r
    for r in page["items"]
    if r.get("policy", {}).get("secondary_contract") == CONTRACT
)
config = json.loads(r["policy"]["secondary_signals"])
params = r["parameters"]
mainmeta = get("/datasets/" + session["dataset_id"])
lowmeta = get("/datasets/" + config["dataset_id"])
assert mainmeta["content_hash"] == r["dataset_snapshot"]["content_hash"]
assert lowmeta["content_hash"] == r["policy"]["secondary_content_hash"]
main = candles(session["dataset_id"], "primary-candles")
lower = candles(config["dataset_id"], "secondary-candles")
cash = D(session["initial_cash"])
fee = D(session["fee_rate"])
step = D(r["policy"]["quantity_step"])
warmup = params["warmup_bars"]
split = warmup + (len(main) - warmup) * 7 // 10
assert len(main) == 285 and len(lower) == 3420 and warmup == 240
windows = [
    ("full", main, lower, warmup),
    (
        "calibration",
        main[:split],
        [c for c in lower if c.close_time_ms <= main[split - 1].close_time_ms],
        warmup,
    ),
    ("verification", main, lower, split),
]


def run(p, c, window):
    name, m, l, gate = window
    res = simulate_secondary(
        m,
        r["strategy_id"],
        dict(p, warmup_bars=gate),
        cash,
        fee,
        step,
        secondary_candles=l,
        secondary_config=c,
        secondary_contract=CONTRACT,
        base_runner=simulate,
    )
    return res["summary"]


assert run(params, config, windows[0]) == r["summary"], (
    "Current reference failed exact replay"
)
print("Exact saved-run replay passed", flush=True)
results = []
start = time.time()
for idx, (trend, confirm, body, cooldown, loss) in enumerate(
    itertools.product(
        [False, True], [1, 2, 3], ["0", "0.25", "0.5"], [0, 3, 12], ["0.5", "1", "2"]
    )
):
    c = dict(
        config,
        warmup_basis="primary",
        trend_filter=trend,
        confirmation_filter=True,
        confirmations=confirm,
        body_filter=body != "0",
        min_body_ratio=body,
        cooldown_filter=cooldown != 0,
        cooldown_bars=cooldown,
    )
    p = dict(params, daily_loss_pct=loss)
    record = {
        "id": idx,
        "parameters": p,
        "secondary_signals": c,
        "windows": {w[0]: run(p, c, w) for w in windows},
    }
    results.append(record)
    if (idx + 1) % 18 == 0:
        print(
            "Completed",
            idx + 1,
            "/162",
            round(time.time() - start, 1),
            "seconds",
            flush=True,
        )
report = {
    "session": session,
    "reference_run": r,
    "datasets": {"primary": mainmeta, "secondary": lowmeta},
    "grid": {
        "trend": [False, True],
        "confirmations": [1, 2, 3],
        "body": ["0", "0.25", "0.5"],
        "cooldown": [0, 3, 12],
        "daily_loss_pct": ["0.5", "1", "2"],
    },
    "windows": {
        w[0]: {
            "start": w[1][w[3]].open_time_ms,
            "end": w[1][-1].close_time_ms,
            "bars": len(w[1]) - w[3],
        }
        for w in windows
    },
    "results": results,
}
(out / "results.json").write_text(json.dumps(report, indent=2))


def pnl(x, w="full"):
    return D(x["windows"][w]["final_equity"]) - cash


ranked = sorted(results, key=lambda x: pnl(x), reverse=True)
selected = max(
    results,
    key=lambda x: (
        pnl(x, "calibration"),
        -D(x["windows"]["calibration"]["max_drawdown_pct"]),
        -x["id"],
    ),
)
print("FULL_TOP", json.dumps(ranked[:5]), flush=True)
print("CALIBRATION_SELECTED", json.dumps(selected), flush=True)
print(
    "Distinct full summaries",
    len({json.dumps(x["windows"]["full"], sort_keys=True) for x in results}),
    flush=True,
)
print("Report:", out / "results.json", flush=True)
