"""Check saved frame-grade output integrity without changing the baseline."""
import csv
import json
import math
from collections import Counter
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent / 'recorded-baseline-2026-11-28'
with (root/'grades.csv').open(newline='',encoding='utf-8') as f:
    frames=list(csv.DictReader(f))
with (root/'transitions.csv').open(newline='',encoding='utf-8') as f:
    edges=list(csv.DictReader(f))
summary=json.loads((root/'frame-grade-summary.json').read_text(encoding='utf-8'))
labels=json.loads((root/'frame-annotations-v1.json').read_text(encoding='utf-8'))
assert len(frames)==619 and len(edges)==617
assert summary['source_sha256']==labels['source_sha256']
for tag,count in [('A',272),('B',347)]:
    records=[r for r in frames if r['clip']==tag]
    pairs=[r for r in edges if r['clip']==tag]
    assert [int(r['frame']) for r in records]==list(range(count))
    assert [(int(r['from_frame']),int(r['to_frame'])) for r in pairs]==[(n,n+1) for n in range(count-1)]
    counts=Counter(r['grade'] for r in records)
    assert all(counts[grade]==values['frames'] for grade,values in summary['clips'][tag]['grades'].items())
    for i,r in enumerate(records):
        assert float(r['end_s'])>float(r['pts_s'])
        if i+1<count:
            assert float(r['end_s'])==float(records[i+1]['pts_s'])
    assert sum(int(r['candidate_35pct']) for r in pairs)==summary['clips'][tag]['candidate_edges']
    assert [int(r['to_frame']) for r in pairs if int(r['confirmed_pose_pop'])]==labels['confirmed_pop_destination_frames'][tag]
assert math.isclose(sum(float(r['end_s'])-float(r['pts_s']) for r in frames),summary['combined']['duration_s'],abs_tol=1e-9)
with Image.open(root/'frame-grade-proof.jpg') as proof:
    assert proof.size==(1280,1280)
print('Validated 619 frame rows, 617 adjacent pairs, durations, labels, and proof size.')
print('Visual judgments and detector recall remain unverified by this file check.')
