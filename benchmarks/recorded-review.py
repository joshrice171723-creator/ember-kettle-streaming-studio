"""Measure OBS desktop recordings and extract three native frames per video second.

Use the tracker Python environment. This program reads recordings and writes review evidence.
"""
import argparse
import bisect
import csv
import hashlib
import html
import json
import math
import os
import platform
import subprocess
from pathlib import Path
from urllib.parse import quote

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

PROTOCOL = "ember-recorded-motion-v1"
# The black OBS preview is larger. Keep the avatar and exclude the application chrome.
DEFAULT_CROP = (640, 64, 640, 592)
EPSILON = 1e-8
GATES = {
    "desired_output_fps": 60, "minimum_capture_fps_for_motion_scoring": 30,
    "p95_frame_interval_ms_max": 50, "presentation_gaps_at_least_100ms_max": 0,
    "mux_end_difference_ms_max": 50, "visual_foreground_channel_minimum": 20,
    "pixel_change_threshold_0_255": 24, "large_head_change_fraction": .35,
    "large_torso_change_fraction": .35, "near_still_mean_channel_delta_max": .8,
    "near_still_fraction_changed_max": .005,
    "substantial_separate_component_min_px": 80, "internal_dark_hole_min_px": 35,
    "definite_visual_artifact_count_max": 0,
    "physical_motion_to_screen_median_ms_max": 80, "physical_motion_to_screen_p95_ms_max": 120,
    "recorded_audio_lead_ms_max": 40, "recorded_audio_lag_ms_max": 60,
    "labelled_lip_and_blink_event_recall_min": .95,
}


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def run_json(args):
    return json.loads(subprocess.check_output(args))


def write_csv(path, records):
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=records[0])
        writer.writeheader()
        writer.writerows(records)


def probe(path):
    streams = run_json(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)])
    frames = run_json(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
                       "-show_entries", "frame=best_effort_timestamp_time,duration_time", "-of", "json", str(path)])["frames"]
    video = next(s for s in streams["streams"] if s["codec_type"] == "video")
    audio = next((s for s in streams["streams"] if s["codec_type"] == "audio"), None)
    pts = [float(f["best_effort_timestamp_time"]) for f in frames]
    if not pts or any(a >= b for a, b in zip(pts, pts[1:])):
        raise ValueError(f"Missing or non-monotonic video presentation timestamps in {path.name}")
    start = pts[0]
    pts = [p - start for p in pts]
    end = float(video["duration"]) + float(video.get("start_time", start)) - start
    if not pts[-1] < end:
        raise ValueError(f"Invalid final frame duration in {path.name}")
    return streams["format"], video, audio, pts, end


def summarize(values):
    arr = np.array(values, dtype=float)
    if not arr.size:
        return {}
    return {k: round(float(v), 4) for k, v in zip(
        ["min", "median", "p95", "p99", "max"], np.percentile(arr, [0, 50, 95, 99, 100]))}


def audio_levels(path, stream):
    if stream is None:
        return {"present": False}, []
    sample_rate, channels = int(stream["sample_rate"]), int(stream["channels"])
    raw = subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-i", str(path),
                                   "-map", "0:a:0", "-f", "f32le", "pipe:1"])
    data = np.frombuffer(raw, dtype="<f4").reshape(-1, channels).astype("float64")
    usable = min(len(data), round(float(stream["duration"]) * sample_rate))
    data = data[:usable]
    size = max(1, round(.02 * sample_rate))

    def db(value):
        return round(20 * math.log10(max(float(value), 1e-12)), 3)

    levels = []
    for start in range(0, len(data), size):
        block = data[start:start + size]
        levels.append(dict(start_s=round(start / sample_rate, 6),
                           end_s=round((start + len(block)) / sample_rate, 6),
                           rms_dbfs=db(np.sqrt(np.mean(block ** 2))), peak_dbfs=db(np.max(abs(block)))))
    rms_windows = [r["rms_dbfs"] for r in levels]
    return dict(present=True, channels=channels, sample_rate=sample_rate, samples_per_channel=usable,
                decoded_peak_dbfs=db(abs(data).max()), total_rms_dbfs=db(np.sqrt(np.mean(data ** 2))),
                clipped_sample_values=int((abs(data) >= 1).sum()), window_seconds=.02,
                rms_window_quantiles_dbfs=summarize(rms_windows),
                windows_at_least_minus40_dbfs=sum(v >= -40 for v in rms_windows),
                total_windows=len(levels)), levels


def sample_plan(tag, pts, end):
    plan = []
    for second in range(math.ceil(end - EPSILON)):
        span = min(1, end - second)
        for slot in range(3):
            target = second + span * (2 * slot + 1) / 6
            index = bisect.bisect_right(pts, target + EPSILON) - 1
            if index < 0:
                raise ValueError("No first frame for sample")
            name = f"{tag}/{second:02d}-{slot+1}_f{index:04d}.png"
            plan.append(dict(clip=tag, second=second, photo=slot + 1, target_s=round(target, 6),
                             frame=index, pts_s=pts[index], onscreen_until_s=pts[index+1] if index+1 < len(pts) else end,
                             image=name))
    return plan


def component_metrics(mask):
    keep = (mask.astype(np.uint8) * 255)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(keep, connectivity=8)
    if count <= 1:
        return 0, 0, 0, 0, 0, 0, 0
    order = np.argsort(stats[1:, cv2.CC_STAT_AREA])[::-1] + 1
    extra = stats[order[1:], cv2.CC_STAT_AREA]
    main = np.uint8(labels == order[0])
    contours, hierarchy = cv2.findContours(main, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    holes = [] if hierarchy is None else [cv2.contourArea(c) for c, h in zip(contours, hierarchy[0]) if h[3] >= 0]
    x, y, w, h, area = map(int, stats[order[0]])
    return (int((extra >= GATES["substantial_separate_component_min_px"]).sum()),
            int(extra.max(initial=0)), sum(a >= GATES["internal_dark_hole_min_px"] for a in holes),
            round(max(holes, default=0), 1), w, h, area)


def differences(previous, current, prev_mask, mask, bands):
    delta = cv2.absdiff(previous, current)
    active = cv2.bitwise_or(prev_mask, mask)
    blue, green, red = cv2.split(delta)
    maximum = cv2.max(blue, cv2.max(green, red))
    changed = cv2.bitwise_and(active, cv2.inRange(maximum, GATES["pixel_change_threshold_0_255"], 255))
    output = {}
    for key, (y1, y2) in bands.items():
        count = cv2.countNonZero(active[y1:y2])
        mean = cv2.mean(delta[y1:y2], mask=active[y1:y2])[:3]
        output[key] = (round(sum(mean) / 3, 4),
                       round(cv2.countNonZero(changed[y1:y2]) / count, 6) if count else 0.0)
    return output


def intervals(rows, predicate):
    groups = []
    for r in rows:
        if predicate(r):
            if groups and groups[-1]["last_frame"] == r["frame"]-1:
                g = groups[-1]
                g["last_frame"] = r["frame"]
                g["end_s"] = r["next_pts_s"]
            else:
                groups.append(dict(first_frame=r["frame"], last_frame=r["frame"], start_s=r["pts_s"], end_s=r["next_pts_s"]))
    for g in groups:
        g["duration_ms"] = round((g["end_s"] - g["start_s"]) * 1000, 3)
    return groups


def sheet(out, tag, plan, crop):
    x, y, w, h = crop
    font_path = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/segoeui.ttf"
    font = ImageFont.truetype(str(font_path), 16) if font_path.exists() else ImageFont.load_default()
    result = []
    for first in range(0, len(plan), 15):
        group = plan[first:first+15]
        panel_w, panel_h = 305, 299
        canvas = Image.new("RGB", (panel_w*3, panel_h*math.ceil(len(group)/3)), "#22252b")
        draw = ImageDraw.Draw(canvas)
        for pos, item in enumerate(group):
            with Image.open(out / item["image"]) as src:
                view = src.crop((x, y, x+w, y+h))
                view.thumbnail((panel_w-8, panel_h-32), Image.Resampling.LANCZOS)
                cx, cy = pos % 3 * panel_w, pos // 3 * panel_h
                canvas.paste(view, (cx+(panel_w-view.width)//2, cy))
            draw.text((cx+9, cy+panel_h-28),
                      f"{tag}  {item['target_s']:.3f} s   frame {item['frame']}", font=font, fill="white")
        name = f"{tag}/sheet-{group[0]['second']:02d}-{group[-1]['second']:02d}.jpg"
        canvas.save(out/name, quality=93)
        result.append(name)
    return result


def analyze(path, tag, out, crop):
    fmt, vs, aus, pts, end = probe(path)
    x, y, w, h = crop
    if x < 0 or y < 0 or w <= 0 or h <= 0 or x+w > vs["width"] or y+h > vs["height"]:
        raise ValueError(f"Review crop is outside {path.name}")
    (out / tag).mkdir(parents=True, exist_ok=True)
    plan = sample_plan(tag, pts, end)
    assigned = {}
    for sample in plan:
        assigned.setdefault(sample["frame"], []).append(sample)
    bands = {"subject": (0,h), "head": (round(.0338*h), round(.4122*h)),
             "collar": (round(.3514*h), round(.5912*h)), "torso": (round(.5912*h),h)}
    cap = cv2.VideoCapture(str(path), cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 2])
    if not cap.isOpened():
        raise RuntimeError(f"Could not open {path}")
    rows, previous, prev_mask = [], None, None
    try:
        for i, timestamp in enumerate(pts):
            success, image = cap.read()
            if not success:
                raise RuntimeError(f"Missing image at frame {i}")
            until = pts[i+1] if i+1 < len(pts) else end
            for item in assigned.get(i, []):
                dest = out/item["image"]
                if dest.is_file() and np.array_equal(cv2.imread(str(dest)), image):
                    continue
                if not cv2.imwrite(str(dest), image, [cv2.IMWRITE_PNG_COMPRESSION, 2]):
                    raise RuntimeError(f"Could not save {item['image']}")
            roi = image[y:y+h, x:x+w]
            smooth = cv2.GaussianBlur(roi, (3,3), 0)
            blue, green, red = cv2.split(smooth)
            mask = cv2.inRange(cv2.max(blue, cv2.max(green, red)), GATES["visual_foreground_channel_minimum"], 255)
            islands, max_island, holes, max_hole, width, height, area = component_metrics(mask != 0)
            r = dict(clip=tag, frame=i, pts_s=timestamp, next_pts_s=until,
                     hold_ms=round((until-timestamp)*1000, 3), subject_width_px=width, subject_height_px=height,
                     main_component_px=area, other_components_ge80px=islands, largest_other_component_px=max_island,
                     internal_holes_ge35px=holes, largest_internal_hole_px=max_hole)
            by_band = differences(previous, smooth, prev_mask, mask, bands) if previous is not None else {}
            for key in bands:
                r[f"{key}_mean_delta"], r[f"{key}_changed_fraction"] = by_band.get(key, (None, None))
            rows.append(r)
            previous, prev_mask = smooth, mask
        if cap.read()[0]:
            raise RuntimeError("Decoder returned more pictures than the timestamp table")
    finally:
        cap.release()
    write_csv(out/f"{tag}-frames.csv", rows)
    aud, levels = audio_levels(path, aus)
    if levels:
        write_csv(out/f"{tag}-audio-20ms.csv", levels)
    holds = [r["hold_ms"] for r in rows]
    large = {}
    for key in ("head", "torso"):
        large[key] = intervals(rows, lambda r: r[f"{key}_changed_fraction"] is not None and
                               r[f"{key}_changed_fraction"] >= GATES[f"large_{key}_change_fraction"])
    near_still = intervals(rows, lambda r: r["subject_mean_delta"] is not None and
                           r["subject_mean_delta"] <= GATES["near_still_mean_channel_delta_max"] and
                           r["subject_changed_fraction"] <= GATES["near_still_fraction_changed_max"])
    end_diff = (float(aus["start_time"]) + float(aus["duration"]) -
                float(vs["start_time"]) - float(vs["duration"])) * 1000 if aus else None
    result = dict(source=str(path.resolve()), sha256=file_hash(path), bytes=path.stat().st_size,
                  size=[vs["width"],vs["height"]], video_codec=vs["codec_name"],
                  nominal_rate=vs["r_frame_rate"], average_rate_ffprobe=vs["avg_frame_rate"],
                  frames=len(rows), video_duration_s=round(end,6), file_duration_s=float(fmt["duration"]),
                  audio_minus_video_end_ms=None if end_diff is None else round(end_diff,3),
                  effective_fps=round(len(rows)/end,4), interval_ms=summarize(holds),
                  long_hold_counts={str(n):sum(v+1e-4 >= n for v in holds) for n in (50,100,150,200,250)},
                  long_holds=[{"frame":r["frame"],"start_s":r["pts_s"],"end_s":r["next_pts_s"],"ms":r["hold_ms"]}
                              for r in rows if r["hold_ms"] >= 100-.0001],
                  fraction_time_in_holds_ge100ms=round(sum(v for v in holds if v>=100-.0001)/(end*1000),6),
                  near_still_sequences=near_still, large_change_candidates=large, bands_local_y=bands,
                  largest_changes={k:sorted(rows[1:],key=lambda a:a[k+"_changed_fraction"],reverse=True)[0]["frame"]
                                   for k in bands}, audio=aud, sample_count=len(plan),
                  distinct_sample_frames=len(set(s["frame"] for s in plan)), contact_sheets=sheet(out,tag,plan,crop))
    return result, plan


def make_index(out, results, samples, crop, annotations):
    def e(value):
        return html.escape(str(value), quote=True)
    sections = []
    for tag, clip in results.items():
        heading = f"Clip {tag} · {Path(clip['source']).name}"
        sections.append(f'<section id="{tag}"><h2>{e(heading)}</h2>')
        records = [s for s in samples if s["clip"] == tag]
        for sec in sorted(set(s["second"] for s in records)):
            notes = annotations.get(tag, {}).get(str(sec), "")
            sections.append(f'<article id="{tag}-{sec}"><h3>{e(tag)} · {sec:02d} seconds</h3>')
            if notes:
                sections.append(f'<p>{e(notes)}</p>')
            sections.append('<div class="group">')
            for s in (s for s in records if s["second"] == sec):
                link = quote(s["image"])
                x,y,w,h=crop
                size=clip["size"]
                css=(f"aspect-ratio:{w}/{h};background-size:{100*size[0]/w:.4f}% {100*size[1]/h:.4f}%;"
                     f"background-position:{100*x/(size[0]-w) if size[0]!=w else 0:.6f}% {100*y/(size[1]-h) if size[1]!=h else 0:.6f}%;")
                sections.append(f'<figure><a href="{link}" aria-label="Open full frame {s["frame"]}"><span class="preview" '
                                f'style="{css}background-image:url(&quot;{link}&quot;)"></span></a>'
                                f'<figcaption>{s["target_s"]:.3f} s · frame {s["frame"]}<br><small>'
                                f'Displayed {s["pts_s"]:.3f}–{s["onscreen_until_s"]:.3f} s</small></figcaption></figure>')
            sections.append('</div></article>')
        sections.append('</section>')
    source = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ember Kettle recorded motion baseline</title><style>
:root{color-scheme:dark;font:16px system-ui,sans-serif;background:#16171a;color:#f3f1ee}body{max-width:1100px;margin:0 auto;padding:1rem}
a{color:#aaceff}article{border-top:1px solid #515157;padding:.5rem 0 1.2rem}h1,h2,h3,p{max-width:85ch}
.group{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem}figure{margin:0;background:#25262a}
.preview{display:block;background-repeat:no-repeat}figcaption{padding:.45rem}small{color:#c3c4cd}nav{display:flex;gap:1rem}
@media(max-width:570px){.group{grid-template-columns:1fr}}
</style><h1>Ember Kettle recorded motion baseline</h1><nav><a href="#A">Clip A</a><a href="#B">Clip B</a></nav>
<p>Each row covers one second. Select a picture to open its full-resolution recording frame.
The time below each picture identifies the target instant and the original frame interval.</p>"""
    (out/"index.html").write_text(source+"".join(sections)+"</html>",encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--a",type=Path,required=True)
    parser.add_argument("--b",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--crop",type=int,nargs=4,default=DEFAULT_CROP,metavar=("X","Y","W","H"))
    parser.add_argument("--notes",type=Path,help="Optional analyst annotations tied to both source hashes")
    parser.add_argument("--index-only",action="store_true",help="Rebuild the local gallery from verified existing measurements")
    args=parser.parse_args()
    cv2.setNumThreads(1)
    out=args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    paths={"A":args.a,"B":args.b}
    hashes={tag:file_hash(p) for tag,p in paths.items()}
    report_path=out/"results.json"
    if report_path.exists():
        saved=json.loads(report_path.read_text(encoding="utf-8"))
        if saved["protocol"]!=PROTOCOL or any(saved["clips"][tag]["sha256"]!=hashes[tag] for tag in paths) or list(args.crop)!=saved["crop_xywh"]:
            raise ValueError("This output contains a different baseline. Specify a separate output directory.")
    annotations={}
    if args.notes:
        notes=json.loads(args.notes.read_text(encoding="utf-8"))
        if notes["source_sha256"]!=hashes:
            raise ValueError("Analyst notes belong to different recordings")
        annotations=notes["seconds"]
    if args.index_only:
        payload=json.loads(report_path.read_text(encoding="utf-8"))
        results,samples=payload["clips"],payload["samples"]
    else:
        results,samples={},[]
        for tag,p in paths.items():
            results[tag],plan=analyze(p,tag,out,args.crop)
            samples.extend(plan)
            print(f"{tag}: {results[tag]['frames']} decoded frames; {len(plan)} full-resolution pictures.",flush=True)
        write_csv(out/"samples.csv",samples)
        payload=dict(protocol=PROTOCOL,script_sha256=file_hash(Path(__file__)),criteria=GATES,crop_xywh=list(args.crop),
                     environment={"python":platform.python_version(),"opencv":cv2.__version__,"numpy":np.__version__,
                                  "ffmpeg":subprocess.check_output(["ffmpeg","-version"],text=True).splitlines()[0]},
                     clips=results,samples=samples)
        report_path.write_text(json.dumps(payload,indent=2)+"\n",encoding="utf-8")
    make_index(out,results,samples,args.crop,annotations)


if __name__=="__main__":
    main()

