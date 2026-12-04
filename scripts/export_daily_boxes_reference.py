"""Freeze daily OHLC and compare covered days with annex 066, without app imports."""

import argparse
from decimal import Decimal
import gzip
import hashlib
import json
import math
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--report-root", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
source = args.report_root / "data/BTCUSDT-1h-calculo.json.gz"
annex = next((args.report_root / "calculos").glob("066-*-completo.json.gz"))
all_rows = json.loads(gzip.decompress(source.read_bytes()))
rows = all_rows[-1200:]
offset = len(all_rows) - len(rows)
report = json.loads(gzip.decompress(annex.read_bytes()))
assert report["open_time_ms"][-1200:] == [r[0] for r in rows]
assert all(
    r[6] == r[0] + 3599999 and (not i or r[0] == rows[i - 1][0] + 3600000)
    for i, r in enumerate(rows)
)
groups = {}
for i, row in enumerate(rows):
    groups.setdefault(row[0] // 86400000, []).append((i, row))
boxes = []
matched = 0
for day, group in groups.items():
    first, a = group[0]
    last, b = group[-1]
    items = [r for _, r in group]
    box = dict(
        day=day,
        firstIndex=first,
        lastIndex=last,
        first=a[0],
        last=b[6],
        count=len(items),
        open=a[1],
        high=max((r[2] for r in items), key=Decimal),
        low=min((r[3] for r in items), key=Decimal),
        close=b[4],
        complete=a[0] == day * 86400000
        and b[6] == (day + 1) * 86400000 - 1
        and len(items) == 24,
    )
    original = report["details"]["daily"][str(day)]
    if original["first"] == first + offset and original["last"] == last + offset:
        for field in ("high", "low", "close"):
            assert math.isclose(
                float(box[field]), original[field], rel_tol=1e-9, abs_tol=1e-8
            )
        assert box["complete"] == original["complete"]
        matched += 1
    boxes.append(box)
assert matched == len(boxes) - 1
result = dict(
    report_id=66,
    reference_type="UTC_DAY_OHLC_WITH_ANNEX_MATCHES_AND_PARTIAL_PREFIX",
    sources=[
        dict(
            file=str(p.relative_to(args.report_root)),
            sha256=hashlib.sha256(p.read_bytes()).hexdigest(),
        )
        for p in (source, annex)
    ],
    candles_fixture="visible_average_reference.json",
    boxes=boxes,
    matched_annex_days=matched,
)
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(
    json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
)
