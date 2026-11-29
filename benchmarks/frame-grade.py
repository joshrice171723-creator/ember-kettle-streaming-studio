"""Rebuild recorded frame grades from versioned, source-bound visual annotations.

Run frame-grade-scan.py first to create crop-based candidate measurements. The
annotations are judgment calls, not automated ground truth. The script scores
the images already presented by the recordings; it does not use a webcam.
"""
import csv
import hashlib
import json
import math
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'recorded-baseline-2026-11-28'
CROPS = Path(os.environ['TEMP']) / 'ember-recordings-20261128-v1'
SOURCES = {'A': Path.home() / 'Videos/20261128_221322.mp4',
           'B': Path.home() / 'Videos/20261128_221512.mp4'}
ENDS = {'A': 17.329967, 'B': 22.213967}
ANNOTATIONS = OUT / 'frame-annotations-v1.json'


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda: f.read(1024 * 1024), b''):
            h.update(b)
    return h.hexdigest()


def write_csv(path, rows):
    with path.open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)


def ranges(rows, flag):
    groups = []
    for r in rows:
        if not flag(r):
            continue
        if groups and groups[-1]['clip'] == r['clip'] and groups[-1]['last_frame'] == r['frame'] - 1:
            g = groups[-1]
            g['last_frame'] = r['frame']
            g['end_s'] = r['end_s']
            g['frames'] += 1
        else:
            groups.append(dict(clip=r['clip'],first_frame=r['frame'],last_frame=r['frame'],
                               start_s=r['pts_s'],end_s=r['end_s'],frames=1))
    for g in groups:
        g['duration_s'] = round(g['end_s'] - g['start_s'],6)
    return groups


def proof(pts):
    examples = [('A',198,'Extra sleeve and cuff'),('B',17,'Extra sleeve and cuff'),
                ('B',223,'Duplicated pocket square'),('B',267,'Split face and chin')]
    board = Image.new('RGB',(1280,1280),'#191a1e')
    draw = ImageDraw.Draw(board)
    font_path = Path(os.environ.get('WINDIR','C:/Windows')) / 'Fonts/segoeui.ttf'
    font = ImageFont.truetype(str(font_path),24) if font_path.exists() else ImageFont.load_default()
    for k,(tag,idx,title) in enumerate(examples):
        x,y=(k%2)*640,(k//2)*640
        with Image.open(CROPS/tag/f'{idx:04}.jpg') as source:
            if idx == 267:
                view=source.crop((120,0,520,370)).resize((640,592),Image.Resampling.LANCZOS)
            else:
                view=source.copy()
            board.paste(view,(x,y+40))
        draw.text((x+12,y+7),f'{tag} frame {idx} | {pts[tag][idx]:.3f} s | {title}',fill='white',font=font)
    board.save(OUT/'frame-grade-proof.jpg',quality=95)


def main():
    annotations = json.loads(ANNOTATIONS.read_text(encoding='utf-8'))
    hashes = {tag:sha(path) for tag,path in SOURCES.items()}
    if hashes != annotations['source_sha256']:
        raise ValueError('Recording hashes do not match the visual annotations.')
    pts = {tag:json.loads((OUT/f'{tag}-pts.json').read_text()) for tag in 'AB'}
    measurements = {}
    with (OUT/'screening-metrics.csv').open(newline='',encoding='utf-8') as f:
        for row in csv.DictReader(f):
            measurements[(row['clip'],int(row['frame']))] = row
    assert [len(pts[x]) for x in 'AB'] == [272,347]
    assert len(measurements) == 619
    grades, edges = [], []
    issue_defs = annotations['issues']
    for tag in 'AB':
        for i,t in enumerate(pts[tag]):
            end = pts[tag][i+1] if i+1<len(pts[tag]) else ENDS[tag]
            issues = [name for name,info in issue_defs.items()
                      if any(a<=i<=b for a,b in info['ranges'].get(tag,[]))]
            severities = {issue_defs[name]['severity'] for name in issues}
            grade = next((v for v in ['bad','poor','uncertain'] if v in severities),'no_confirmed_issue')
            m = measurements[(tag,i)]
            grades.append(dict(clip=tag,frame=i,pts_s=t,end_s=end,hold_ms=round((end-t)*1000,3),
                               grade=grade,issues=';'.join(issues),
                               cuff_components=m['cuff_components'],pocket_shapes=m['pocket_shapes']))
            if i:
                head,torso = float(m['head_change']),float(m['torso_change'])
                confirmed = i in annotations['confirmed_pop_destination_frames'].get(tag,[])
                edges.append(dict(clip=tag,from_frame=i-1,to_frame=i,from_pts_s=pts[tag][i-1],to_pts_s=t,
                                  previous_frame_hold_ms=round((t-pts[tag][i-1])*1000,3),
                                  head_changed_fraction=head,torso_changed_fraction=torso,
                                  candidate_35pct=int(max(head,torso)>=.35),
                                  confirmed_pose_pop=int(confirmed),
                                  visual_class='confirmed_pose_pop' if confirmed else 'not_adjudicated'))
    write_csv(OUT/'grades.csv',grades)
    write_csv(OUT/'transitions.csv',edges)
    summary = dict(protocol='ember-frame-grade-v1',source_sha256=hashes,
                   source_end_s=ENDS,grade_definitions=annotations['grade_definitions'],
                   limitations=annotations['limitations'],clips={})
    for tag in 'AB':
        frames = [r for r in grades if r['clip']==tag]
        transitions = [r for r in edges if r['clip']==tag]
        duration = ENDS[tag]
        counts = {}
        for grade in ['bad','poor','uncertain','no_confirmed_issue']:
            selected=[r for r in frames if r['grade']==grade]
            seconds=sum(r['end_s']-r['pts_s'] for r in selected)
            counts[grade]=dict(frames=len(selected),frame_percent=round(100*len(selected)/len(frames),3),
                               displayed_seconds=round(seconds,6),time_percent=round(100*seconds/duration,3),
                               episodes=ranges(frames,lambda r:r['grade']==grade))
        issue_stats={}
        for name in issue_defs:
            selected=[r for r in frames if name in r['issues'].split(';')]
            issue_stats[name]=dict(frames=len(selected),displayed_seconds=round(sum(r['end_s']-r['pts_s'] for r in selected),6),
                                   episodes=ranges(frames,lambda r:name in r['issues'].split(';')))
        summary['clips'][tag]=dict(frames=len(frames),duration_s=duration,grades=counts,issues=issue_stats,
             transitions=len(transitions),candidate_edges=sum(r['candidate_35pct'] for r in transitions),
             confirmed_pop_edges=[{'from_frame':r['from_frame'],'to_frame':r['to_frame'],'at_s':r['to_pts_s']}
                                  for r in transitions if r['confirmed_pose_pop']],
             holds_ge_100ms=sum(r['hold_ms']>=99.9999 for r in frames))
    assert len(grades)==619 and len(edges)==617
    assert all(sum(v['frames'] for v in x['grades'].values())==x['frames'] for x in summary['clips'].values())
    total_duration=sum(ENDS.values())
    combined={}
    for grade in ['bad','poor','uncertain','no_confirmed_issue']:
        selected=[r for r in grades if r['grade']==grade]
        seconds=sum(r['end_s']-r['pts_s'] for r in selected)
        combined[grade]=dict(frames=len(selected),frame_percent=round(100*len(selected)/len(grades),3),
                             displayed_seconds=round(seconds,6),time_percent=round(100*seconds/total_duration,3))
    summary['combined']=dict(frames=len(grades),duration_s=round(total_duration,6),grades=combined,
                             transitions=len(edges),candidate_edges=sum(r['candidate_35pct'] for r in edges),
                             confirmed_pop_edges=sum(r['confirmed_pose_pop'] for r in edges))
    (OUT/'frame-grade-summary.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
    if all((CROPS/tag/f'{idx:04}.jpg').exists() for tag,idx in [('A',198),('B',17),('B',223),('B',267)]):
        proof(pts)
    for tag,clip in summary['clips'].items():
        print(tag, {k:v['frames'] for k,v in clip['grades'].items()},
              'candidate transitions',clip['candidate_edges'],'confirmed',len(clip['confirmed_pop_edges']),flush=True)


if __name__=='__main__':
    main()
