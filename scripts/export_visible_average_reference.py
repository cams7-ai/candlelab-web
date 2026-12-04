"""Freeze real candles and the retrospective 240-close mean from annex 117."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--report-root", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
source = args.report_root / "data/BTCUSDT-1h-calculo.json.gz"
annex = next((args.report_root / "calculos").glob("117-*-completo.json.gz"))
all_rows = json.loads(gzip.decompress(source.read_bytes()))
report = json.loads(gzip.decompress(annex.read_bytes()))
rows = all_rows[-1200:]
assert len(rows) == 1200 and report["open_time_ms"][-1200:] == [r[0] for r in rows]
assert all(
    r[6] == r[0] + 3599999 and (not i or r[0] == rows[i - 1][0] + 3600000)
    for i, r in enumerate(rows)
)
values = [v for v in next(iter(report["series"].values())) if v is not None]
assert len(values) == 240 and all(v == values[0] for v in values)
result = dict(
    report_id=117,
    reference_type="ANNEX_RETROSPECTIVE_LAST_240_CLOSE_MEAN",
    sources=[
        dict(
            file=str(p.relative_to(args.report_root)),
            sha256=hashlib.sha256(p.read_bytes()).hexdigest(),
        )
        for p in (source, annex)
    ],
    candles=rows,
    visible_bars=240,
    mean=values[0],
    first=rows[-240][0],
    last=rows[-1][0],
)
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(
    json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
)
