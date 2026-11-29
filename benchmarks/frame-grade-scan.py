"""Create visual review sheets and candidate measurements for the recording baseline.

The input directory contains JPEG avatar crops and PTS JSON files.  The final
grades use human annotations; these masks only select pictures for review.
"""
import csv
import json
import math
import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(os.environ['TEMP']) / 'ember-recordings-20261128-v1'
OUT = ROOT / 'grade-review'
OUT.mkdir(exist_ok=True)
cv2.setNumThreads(1)


def components(mask, area):
    count, _, stats, _ = cv2.connectedComponentsWithStats(mask.astype('uint8'), 8)
    return [list(map(int, row)) for row in stats[1:count] if row[4] >= area]


def sheet(tag, indices, name, view, columns=5, width=240, rows=8):
    if not indices:
        return
    x1, y1, x2, y2 = view
    height = round(width * (y2-y1) / (x2-x1))
    batch = columns * rows
    for first in range(0, len(indices), batch):
        part = indices[first:first+batch]
        board = Image.new('RGB', (columns*width, math.ceil(len(part)/columns)*(height+24)), '#202124')
        draw = ImageDraw.Draw(board)
        for pos, i in enumerate(part):
            im = Image.open(ROOT/tag/f'{i:04}.jpg').crop(view)
            im = im.resize((width, height), Image.Resampling.LANCZOS)
            x, y = pos%columns*width, pos//columns*(height+24)
            board.paste(im, (x,y))
            draw.text((x+5,y+height+3),f'{tag} {i}',fill='white')
        board.save(OUT/f'{tag}-{name}-{first:03}.jpg', quality=94)


def main():
    allrows = []
    for tag in 'AB':
        pts = json.loads((ROOT/f'{tag}pts.json').read_text())
        previous = None
        cuff_candidates, pocket_candidates, jump_candidates = [], [], []
        for i, t in enumerate(pts):
            image = cv2.imread(str(ROOT/tag/f'{i:04}.jpg'))
            if image is None:
                raise ValueError(f'Missing {tag} frame {i}')
            b,g,r = cv2.split(image[440:])
            cuff_mask = cv2.bitwise_and(cv2.inRange(cv2.subtract(b,r),12,255),
                        cv2.bitwise_and(cv2.inRange(cv2.subtract(b,g),10,255),cv2.inRange(b,45,255)))
            cuffs = components(cuff_mask, 50)
            # A candidate is intentionally broad; bright lapels/cursors can pass.
            b,g,r = cv2.split(image[260:445])
            lo = cv2.min(b,cv2.min(g,r))
            hi = cv2.max(b,cv2.max(g,r))
            pocket_mask = cv2.bitwise_and(cv2.inRange(lo,148,255),cv2.inRange(cv2.subtract(hi,lo),0,41))
            pockets = components(pocket_mask, 150)
            pocket_shapes = [c for c in pockets if c[2]>=13 and c[3]>=5 and .5<=c[2]/c[3]<=5]
            if len(cuffs)>=3:
                cuff_candidates.append(i)
            if len(pocket_shapes)>=2:
                pocket_candidates.append(i)
            head_change=torso_change=0.0
            if previous is not None:
                for key, band in [('head',(20,245)),('torso',(350,592))]:
                    y1,y2=band
                    cur = image[y1:y2]; prev = previous[y1:y2]
                    maximum = lambda img: cv2.max(img[:,:,0],cv2.max(img[:,:,1],img[:,:,2]))
                    active = cv2.bitwise_or(cv2.inRange(maximum(cur),20,255),cv2.inRange(maximum(prev),20,255))
                    changed = cv2.inRange(maximum(cv2.absdiff(cur,prev)),24,255)
                    frac = cv2.countNonZero(cv2.bitwise_and(changed,active))/max(1,cv2.countNonZero(active))
                    if key=='head': head_change=frac
                    else: torso_change=frac
                if max(head_change,torso_change)>=.35:
                    jump_candidates.append(i)
            allrows.append(dict(clip=tag,frame=i,pts_s=t,cuff_components=len(cuffs),
                                pocket_shapes=len(pocket_shapes),head_change=round(head_change,6),
                                torso_change=round(torso_change,6)))
            previous=image
        sheet(tag,list(range(len(pts))),'heads',(80,0,560,300),5,240,8)
        sheet(tag,cuff_candidates,'cuff-candidates',(50,250,590,592),4,270,6)
        sheet(tag,pocket_candidates,'pocket-candidates',(50,200,590,592),4,270,6)
        sheet(tag,jump_candidates,'jump-candidates',(0,0,640,592),5,220,6)
        print(tag,'frames',len(pts),'cuffs',cuff_candidates,'pockets',pocket_candidates,'jump destinations',jump_candidates,flush=True)
    with (OUT/'candidates.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=allrows[0]);writer.writeheader();writer.writerows(allrows)


if __name__=='__main__':
    main()
