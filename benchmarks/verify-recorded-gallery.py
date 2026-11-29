"""Independently verify gallery PNGs, sample timing, and local image links."""
import bisect
import csv
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path, PureWindowsPath
from tempfile import gettempdir
from urllib.parse import unquote

import cv2
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parent/'recorded-baseline-2026-11-28'
CHECK_PIXELS='--metadata-only' not in sys.argv
OUTPUT=Path(gettempdir())/('ember-gallery-independent-check.json' if CHECK_PIXELS else 'ember-gallery-metadata-check.json')
cv2.setNumThreads(1)


def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):
            h.update(block)
    return h.hexdigest()


class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hrefs=[]
        self.backgrounds=[]
        self.ids=[]

    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a: self.ids.append(a['id'])
        if tag=='a' and a.get('href'): self.hrefs.append(unquote(a['href']))
        if tag=='span' and 'background-image' in a.get('style',''):
            m=re.search(r'background-image:url\(["\']?([^"\')]+)',a['style'])
            if m:self.backgrounds.append(unquote(m.group(1)))


def main():
    errors=[]
    saved=json.loads((ROOT/'results.json').read_text(encoding='utf-8'))
    with (ROOT/'samples.csv').open(newline='',encoding='utf-8') as f:
        rows=list(csv.DictReader(f))
    links=Links()
    links.feed((ROOT/'index.html').read_text(encoding='utf-8'))
    paths=[r['image'] for r in rows]
    if len(rows)!=123 or len(set(paths))!=123: errors.append('Expected 123 unique sample records.')
    for rel in paths:
        image_path=ROOT/rel
        with image_path.open('rb') as stream:
            header=stream.read(26)
        if len(header)<26 or header[:8]!=b'\x89PNG\r\n\x1a\n' or header[24:26]!=b'\x08\x02':
            errors.append(f'Unexpected PNG bit depth or color type: {rel}')
        with Image.open(image_path) as image:
            if image.mode!='RGB' or image.size!=(1920,1080) or 'transparency' in image.info:
                errors.append(f'Unexpected PNG dimensions, channels, or transparency: {rel}')
    if Counter(h for h in links.hrefs if h.endswith('.png'))!=Counter(paths):
        errors.append('Gallery PNG links differ from sample records.')
    if Counter(links.backgrounds)!=Counter(paths):errors.append('Preview backgrounds differ from sample records.')
    for h in links.hrefs:
        if h.startswith('#'):
            if h[1:] not in links.ids:errors.append(f'Missing local anchor: {h}')
        elif not (ROOT/h).is_file():errors.append(f'Missing local link: {h}')
    results={}
    for tag in 'AB':
        meta=saved['clips'][tag]
        source=ROOT/'sources'/PureWindowsPath(meta['source']).name
        if not source.is_file():
            source=Path(meta['source'])
        digest=sha(source)
        if digest!=meta['sha256']:errors.append(f'{tag} source hash does not match baseline.')
        probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
             '-show_entries','stream=duration,start_time:frame=best_effort_timestamp_time',
             '-show_frames','-of','json',str(source)]))
        stamps=[float(f['best_effort_timestamp_time']) for f in probe['frames']]
        first=stamps[0]
        pts=[p-first for p in stamps]
        saved_pts=json.loads((ROOT/f'{tag}-pts.json').read_text(encoding='utf-8'))
        if len(saved_pts)!=len(pts) or any(abs(a-b)>1e-6 for a,b in zip(saved_pts,pts)):
            errors.append(f'{tag} saved PTS table differs from ffprobe.')
        vs=probe['streams'][0]
        end=float(vs['start_time'])+float(vs['duration'])-first
        planned=[r for r in rows if r['clip']==tag]
        expected_secs=math.ceil(end-1e-8)
        counts=Counter((int(r['second']),int(r['photo'])) for r in planned)
        if counts!=Counter((sec,photo) for sec in range(expected_secs) for photo in (1,2,3)):
            errors.append(f'{tag} does not have exactly three samples in every started second.')
        selected=defaultdict(list)
        for r in planned:
            sec,photo,index=int(r['second']),int(r['photo']),int(r['frame'])
            target=sec+min(1,end-sec)*(2*photo-1)/6
            expected=bisect.bisect_right(pts,target+1e-8)-1
            until=pts[index+1] if index+1<len(pts) else end
            if (index!=expected or abs(float(r['target_s'])-target)>0.00000051 or
                abs(float(r['pts_s'])-pts[index])>1e-6 or abs(float(r['onscreen_until_s'])-until)>1e-6):
                errors.append(f'{tag} sample timing mismatch: {r["image"]}')
            selected[index].append(r)
        matched=None
        if CHECK_PIXELS:
            cap=cv2.VideoCapture(str(source),cv2.CAP_FFMPEG,[cv2.CAP_PROP_N_THREADS,2])
            if not cap.isOpened():raise RuntimeError(f'Cannot decode {source}')
            matched=0
            try:
                for i in range(len(pts)):
                    ok,frame=cap.read()
                    if not ok:
                        errors.append(f'{tag} decoder stopped at frame {i}.')
                        break
                    for r in selected.get(i,[]):
                        path=ROOT/r['image']
                        image=cv2.imread(str(path),cv2.IMREAD_UNCHANGED)
                        if image is None or image.shape!=(1080,1920,3) or not np.array_equal(image,frame):
                            errors.append(f'{tag} pixel mismatch: {r["image"]}')
                        else:matched+=1
                if cap.read()[0]: errors.append(f'{tag} decoder returned more frames than PTS records.')
            finally:
                cap.release()
        results[tag]=dict(source_sha256=digest,probed_video_frames=len(pts),started_seconds=expected_secs,
                          expected_samples=len(planned),pixel_identical_pngs=matched,duration_s=end)
        print(tag,results[tag],flush=True)
    report=dict(status='PASS' if not errors else 'FAIL',pixel_check_run=CHECK_PIXELS,clips=results,total_samples=len(rows),
                checked_png_links=len([h for h in links.hrefs if h.endswith('.png')]),
                checked_backgrounds=len(links.backgrounds),errors=errors)
    OUTPUT.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report,indent=2),flush=True)
    if errors:raise SystemExit(1)


if __name__=='__main__':main()
