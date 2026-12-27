import sys, json
from pathlib import Path
from decimal import Decimal as D

sys.path.insert(0, str(Path(__file__).resolve().parents[2].parent / "candlelab-api"))
from candlelab.compare_secondary import _candles
from candlelab.domain.engine import simulate
from candlelab.domain.secondary_signals import simulate_secondary, CONTRACT

root = Path(__file__).resolve().parent
report = json.loads((root / "results.json").read_text())
cash = D(report["session"]["initial_cash"])
fee = D(report["session"]["fee_rate"])
step = D(report["reference_run"]["policy"]["quantity_step"])
main = _candles(root / "primary-candles.json")
lower = _candles(root / "secondary-candles.json")
best = max(report["results"], key=lambda r: D(r["windows"]["full"]["final_equity"]))
p = best["parameters"]
c = best["secondary_signals"]


def run(params, config, fee_rate=fee):
    return simulate_secondary(
        main,
        report["reference_run"]["strategy_id"],
        params,
        cash,
        fee_rate,
        step,
        secondary_candles=lower,
        secondary_config=config,
        secondary_contract=CONTRACT,
        base_runner=simulate,
    )


res = run(p, c)
assert res["summary"] == best["windows"]["full"]
(root / "best-replay.json").write_text(
    json.dumps(
        {"summary": res["summary"], "events": res["events"], "ledger": res["ledger"]},
        indent=2,
    )
)
sensitivity = []
for field, values, section in [
    ("cooldown_bars", [9, 15], "secondary"),
    ("min_body_ratio", ["0.20", "0.30"], "secondary"),
    ("confirmations", [2], "secondary"),
    ("daily_loss_pct", ["0.4", "0.6"], "parameters"),
]:
    for value in values:
        pp = dict(p)
        cc = dict(c)
        (pp if section == "parameters" else cc)[field] = value
        s = run(pp, cc)["summary"]
        sensitivity.append({"field": field, "value": value, "summary": s})
for multiplier in ["1.5", "2"]:
    pp = dict(p, slippage_bps=str(D(p["slippage_bps"]) * D(multiplier)))
    s = run(pp, c, fee * D(multiplier))["summary"]
    sensitivity.append(
        {"field": "fee_and_slippage_multiplier", "value": multiplier, "summary": s}
    )
report["best_id"] = best["id"]
report["sensitivity"] = sensitivity
(root / "results.json").write_text(json.dumps(report, indent=2))
for x in sensitivity:
    print(
        x["field"],
        x["value"],
        "pnl",
        D(x["summary"]["final_equity"]) - cash,
        "drawdown",
        round(D(x["summary"]["max_drawdown_pct"]), 4),
    )
print("First events", json.dumps(res["events"][:3]))
