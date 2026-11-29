"""Check installed facial landmarks against independent public PTS annotations."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from time import perf_counter


def read_points(path):
    text = path.read_text()
    body = text.split("{", 1)[1].split("}", 1)[0]
    return [[float(x) - 1, float(y) - 1] for x, y in
            re.findall(r"([-\d.]+)\s+([-\d.]+)", body)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path(os.environ["TEMP"]) / "ember-pro-bench/labelled")
    parser.add_argument("--output", type=Path, default=Path(__file__).with_suffix(".json"))
    parser.add_argument("--video", action="store_true", help="Add the analyst-labelled OpenFace sequence check.")
    args = parser.parse_args()
    import cv2
    import mediapipe as mp
    import numpy as np
    cv2.setNumThreads(1)
    preview = Path(__file__).resolve().parents[1] / "live2d-work/preview"
    sys.path.insert(0, str(preview))
    from capture import face_controls

    model = Path(os.environ["LOCALAPPDATA"]) / "WoW Broadcast/Tracking/face_landmarker.task"
    vision = mp.tasks.vision
    options = vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
        num_faces=1, output_face_blendshapes=True,
        output_facial_transformation_matrixes=True)
    # iBUG 68 / MediaPipe correspondences, in each scheme's original ordering.
    pairs = [(36, 33), (39, 133), (42, 362), (45, 263), (48, 61),
             (51, 0), (54, 291), (57, 17), (62, 13), (66, 14)]
    cases = []
    with vision.FaceLandmarker.create_from_options(options) as detector:
        for name in ["breakingbad.jpg", "einstein.jpg", "takeo.ppm"]:
            image_path = args.data / name
            annotated = np.asarray(read_points(image_path.with_suffix(".pts")))
            if len(annotated) != 68:
                raise ValueError(f"Expected 68 points for {name}, got {len(annotated)}")
            bgr = cv2.imread(str(image_path))
            height, width = bgr.shape[:2]
            scale = 352 / width
            rgb = cv2.cvtColor(cv2.resize(bgr, (352, round(height * scale))), cv2.COLOR_BGR2RGB)
            started = perf_counter()
            result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
            duration_ms = (perf_counter() - started) * 1000
            entry = {"name": name, "sha256": hashlib.sha256(image_path.read_bytes()).hexdigest(),
                     "annotation_sha256": hashlib.sha256(image_path.with_suffix(".pts").read_bytes()).hexdigest(),
                     "face_found": bool(result.face_landmarks), "analysis_ms": round(duration_ms, 3)}
            if result.face_landmarks:
                measured = np.array([[p.x * width, p.y * height] for p in result.face_landmarks[0]])
                distance = float(np.linalg.norm(annotated[36] - annotated[45]))
                errors = [float(np.linalg.norm(annotated[a] - measured[b]) / distance) for a, b in pairs]
                controls = face_controls(result, width, height)
                entry.update({"normalization_outer_eye_corner_pixels": distance,
                              "ten_point_nme": float(np.mean(errors)),
                              "point_errors": errors,
                              "annotated_inner_lip_gap": float(np.linalg.norm(annotated[62] - annotated[66]) / distance),
                              "measured_inner_lip_gap": controls["lipGap"],
                              "face_controls": controls})
            cases.append(entry)
    report = {"source": "https://github.com/menpo/menpo/tree/master/menpo/data",
              "method": "Three static independent 68-point PTS fixtures; PTS converted from one-based to zero-based coordinates.",
              "correspondences_ibug_mediapipe": pairs,
              "normalization": "Annotation distance between outer eye corners 36 and 45, in original pixels.",
              "coverage": {"images": len(cases), "temporal_frames": 0, "speech_events": 0, "blink_events": 0},
              "limitations": ["These static fixtures cannot validate event recall, speech timing, or head-turn continuity.",
                              "Ten corresponding eye/lip landmarks are measured; this is not a full 68-point benchmark.",
                              "Analysis duration is offline inference under uncontrolled concurrent load; exclude it from performance claims.",
                              "Source sequence acquisition was blocked: Manchester FGNET host timed out; 300-VW requires registration."],
              "capture_source_sha256": hashlib.sha256((preview / "capture.py").read_bytes()).hexdigest(),
              "model_sha256": hashlib.sha256(model.read_bytes()).hexdigest(),
              "cases": cases}
    if args.video:
        report["temporal_check"] = check_video(args.data, vision, mp, cv2, np, model, face_controls, preview)
        report["temporal_check"]["mouth_development_check"] = {
            "calibration_frames": [0, 8], "quiet_window": [30, 60],
            "closure_window": [274, 280], "open_window": [260, 271],
            "subtle_open_window": [170, 190],
            "independent_holdout": False,
            "note": "The same clip informed the mouth repair. These numbers are development validation, not independent generalization evidence."}
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"output": str(args.output), "cases": [
        {k: c[k] for k in ["name", "face_found", "ten_point_nme", "annotated_inner_lip_gap", "measured_inner_lip_gap"] if k in c}
        for c in cases]}))


def check_video(data, vision, mp, cv2, np, model, face_controls, preview):
    """Labels were fixed from full-rate filmstrips before any video inference."""
    import subprocess
    video = data / "default.wmv"
    capture = cv2.VideoCapture(str(video))
    fps = capture.get(cv2.CAP_PROP_FPS)
    options = vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO, num_faces=1,
        output_face_blendshapes=True, output_facial_transformation_matrixes=True)
    packets = []
    index = 0
    try:
        with vision.FaceLandmarker.create_from_options(options) as detector:
            while True:
                ok, image = capture.read()
                if not ok:
                    break
                h, w = image.shape[:2]
                rgb = cv2.cvtColor(cv2.resize(image, (352, round(h * 352 / w))), cv2.COLOR_BGR2RGB)
                result = detector.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), round(index * 1000 / fps))
                packets.append({"frame": index, "face": face_controls(result, w, h) if result.face_landmarks else None})
                index += 1
    finally:
        capture.release()
    # Exercise the actual JS mapper; the first nine frames show a relaxed closed mouth.
    javascript = """
import {faceToPose,medianFace,trackingDefaults} from './tracking.mjs';
let text='';for await(const chunk of process.stdin)text+=chunk;
const data=JSON.parse(text),center=medianFace(data.slice(0,9).map(x=>x.face).filter(Boolean));
console.log(JSON.stringify(data.map(x=>({...x,pose:x.face?faceToPose(x.face,center,trackingDefaults):null}))));
"""
    completed = subprocess.run(["node", "--input-type=module", "-e", javascript], cwd=preview,
                               input=json.dumps(packets), text=True, capture_output=True, check=True)
    measured = json.loads(completed.stdout)
    blink_windows = [(18, 21), (112, 115), (249, 252), (281, 284)]
    events = []
    for start, end in blink_windows:
        values = [min(row["pose"]["ParamEyeLOpen"], row["pose"]["ParamEyeROpen"])
                  for row in measured[start:end + 1] if row["pose"]]
        minimum = min(values) if values else None
        events.append({"frame_window": [start, end], "minimum_eye_open": minimum,
                       "registered_motion": minimum is not None and minimum < .65,
                       "full_avatar_closure": minimum is not None and minimum < .15})
    closed = [row for row in measured if row["frame"] in range(274, 281) and row["pose"]]
    open_rows = [row for row in measured if row["frame"] in range(260, 272) and row["pose"]]
    return {"source": "https://github.com/TadasBaltrusaitis/OpenFace/blob/master/samples/default.wmv",
            "video_sha256": hashlib.sha256(video.read_bytes()).hexdigest(),
            "mapper_source_sha256": hashlib.sha256((preview / "tracking.mjs").read_bytes()).hexdigest(),
            "frames": len(measured), "fps": fps, "face_found_frames": sum(bool(x["face"]) for x in measured),
            "label_method": "Analyst visual labels from numbered full-rate source frames, fixed before tracker inference.",
            "blink_events": events,
            "lip_closure": {"open_window": [260, 271], "closed_window": [274, 280],
                            "maximum_open": max((row["pose"]["ParamMouthOpenY"] for row in open_rows), default=None),
                            "maximum_in_closed_window": max((row["pose"]["ParamMouthOpenY"] for row in closed), default=None),
                            "closure_registered": bool(closed) and max(row["pose"]["ParamMouthOpenY"] for row in closed) < .1},
            "limitations": ["One subject, four visually selected eyelid-closing events, and one lip-closing event.",
                             "Two eyelid events are visibly shallow; event motion and full avatar closure are reported separately.",
                             "15 FPS source limits event timing resolution to 66.7 ms.",
                             "Source has no phoneme or independent timestamp labels. This is not a 20-event speech acceptance test.",
                             "Offline analysis excludes camera capture, network delivery, rendering, audio assistance and display latency."],
            "per_frame_controls": [{"frame": row["frame"], "face": row["face"], "pose": row["pose"]} for row in measured]}


if __name__ == "__main__":
    main()
