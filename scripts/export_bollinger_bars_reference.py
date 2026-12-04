"""Freeze OHLC and display conventions from annex 021, without application imports."""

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
annex = next((args.report_root / "calculos").glob("021-*-completo.json.gz"))
rows = json.loads(gzip.decompress(source.read_bytes()))[-1200:]
report = json.loads(gzip.decompress(annex.read_bytes()))
assert report["parameters"]["specific"] == dict(wide_wicks=True, display_bars=60)
assert len(rows) == 1200 and report["open_time_ms"][-1200:] == [r[0] for r in rows]
assert all(
    r[6] == r[0] + 3599999 and (not i or r[0] == rows[i - 1][0] + 3600000)
    for i, r in enumerate(rows)
)
result = dict(
    report_id=21,
    reference_type="ANNEX_OHLC_PRESENTATION_WIDE_WICKS_LAST_60",
    sources=[
        dict(
            file=str(p.relative_to(args.report_root)),
            sha256=hashlib.sha256(p.read_bytes()).hexdigest(),
        )
        for p in (source, annex)
    ],
    candles_fixture="visible_average_reference.json",
    bars=[
        dict(open_time_ms=r[0], open=r[1], high=r[2], low=r[3], close=r[4])
        for r in rows[-60:]
    ],
    visible_bars=60,
    first=rows[-60][0],
    last=rows[-1][0],
)
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(
    json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
)
