"""Compare face inference on one fixed image. Keep the physical camera free."""

import json
import os
import sys
from pathlib import Path
from statistics import median
from threading import Event, Thread
from time import perf_counter
from types import SimpleNamespace

import cv2
import mediapipe as mp

cv2.setNumThreads(1)
installed = Path(os.environ['LOCALAPPDATA']) / 'WoW Broadcast'
source = Path(os.environ['TEMP']) / 'ember-pro-bench/portrait.jpg'
image = cv2.imread(str(source))
image = cv2.resize(image, (352, round(image.shape[0] * 352 / image.shape[1])))
frame = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
vision = mp.tasks.vision
results = []

def summarize(values):
    ordered = sorted(values)
    return {'n': len(values), 'median_ms': round(median(values), 2),
            'p95_ms': round(ordered[min(len(ordered) - 1, int(len(ordered) * .95))], 2)}

for shoulders in [False, True]:
    options = dict(model_asset_path=str(installed / 'Tracking/face_landmarker.task'))
    stop = Event()
    pose_times = []
    def run_pose():
        opts = vision.PoseLandmarkerOptions(base_options=mp.tasks.BaseOptions(
            model_asset_path=str(installed / 'Ember Rig/pose_landmarker_lite.task')),
            running_mode=vision.RunningMode.VIDEO, num_poses=1)
        with vision.PoseLandmarker.create_from_options(opts) as pose:
            tick = 0
            while not stop.is_set():
                start = perf_counter()
                tick += 200
                pose.detect_for_video(frame, tick)
                pose_times.append((perf_counter() - start) * 1000)
                stop.wait(max(0, .19 - (perf_counter() - start)))
    worker = Thread(target=run_pose) if shoulders else None
    opts = vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(**options),
        running_mode=vision.RunningMode.VIDEO, num_faces=1, output_face_blendshapes=True,
        output_facial_transformation_matrixes=True)
    with vision.FaceLandmarker.create_from_options(opts) as face:
        if worker:
            worker.start()
        times, found = [], 0
        for i in range(44):
            start = perf_counter()
            result = face.detect_for_video(frame, (i + 1) * 40)
            if i >= 4:
                times.append((perf_counter() - start) * 1000)
                found += bool(result.face_landmarks)
        stop.set()
        if worker:
            worker.join()
        row = {'mode': 'face_and_shoulders' if shoulders else 'face_only',
               'face': summarize(times), 'detected': found,
               'landmarks': len(result.face_landmarks[0]) if result.face_landmarks else 0,
               'blendshapes': len(result.face_blendshapes[0]) if result.face_blendshapes else 0,
               'shoulder': summarize(pose_times) if pose_times else None}
        results.append(row)
        print(json.dumps(row), flush=True)
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'live2d-work/preview'))
import capture
controls = capture.face_controls(result, image.shape[1], image.shape[0])
packets = []
original_emit = capture.emit
capture.emit = lambda event, **data: packets.append(data) if event == 'face_flow' else None
frames = capture.LatestFrame()
stop = Event()
worker = Thread(target=capture.read_face_flow, args=(stop, frames, cv2, 0))
worker.start()
try:
    for i in range(60):
        dx = (i % 6) * .5
        moved = cv2.warpAffine(image, __import__('numpy').float32([[1, 0, dx], [0, 1, 0]]),
                               (image.shape[1], image.shape[0]), borderMode=cv2.BORDER_REFLECT)
        now = perf_counter()
        landmark = [SimpleNamespace(x=p.x + dx / image.shape[1], y=p.y) for p in result.face_landmarks[0]]
        with frames.condition:
            frames.number += 1
            frames.value = frames.number, now, moved
            if i % 3 == 0:
                frames.flow_anchor = frames.number, now, moved, landmark, controls
            frames.condition.notify_all()
        stop.wait(.04)
finally:
    stop.set()
    worker.join()
    capture.emit = original_emit
flow = {'method': 'Translated fixed portrait, half-pixel image steps, reference reset every three inputs.',
        'packets': len(packets), 'timing': frames.flow_timing.snapshot(perf_counter()),
        'max_aperture_error': max((abs(p['face']['lipGap'] - controls['lipGap']) for p in packets), default=None),
        'max_blink_error': max((abs(p['face'][key] - controls[key]) for p in packets for key in ['blinkLeft', 'blinkRight']), default=None)}
print(json.dumps({'flow': flow}), flush=True)
(Path(__file__).parent / 'capture-offline-results.json').write_text(json.dumps({
    'source': 'Official MediaPipe portrait image', 'camera_used': False,
    'limitation': 'Repeated still image measures throughput. It does not validate motion accuracy or physical latency.',
    'results': results, 'flow': flow}, indent=2))
