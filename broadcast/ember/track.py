"""Streams animation controls over loopback. The camera frames stay in this process."""

from contextlib import ExitStack
import ctypes
from ctypes import wintypes
from hmac import compare_digest
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from math import atan2, degrees, hypot
from pathlib import Path
from statistics import median
from threading import Thread
from time import monotonic, sleep
from urllib.parse import urlsplit

import cv2
import mediapipe as mp
import numpy as np


FOLDER = Path(__file__).resolve().parent
REQUEST = FOLDER / "active.txt"
STATUS = FOLDER / "tracking-status.json"
SYSTEM = ctypes.WinDLL("kernel32", use_last_error=True)
SYSTEM.GetTickCount64.restype = ctypes.c_uint64
SYSTEM.CreateMutexW.argtypes = (wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR)
SYSTEM.CreateMutexW.restype = wintypes.HANDLE


def heartbeat():
    try:
        tick, generation, voice, muted = REQUEST.read_text(encoding="ascii").split()
        if 0 <= SYSTEM.GetTickCount64() - int(tick) < 1250:
            return generation, float(voice), muted == "1"
    except (OSError, ValueError):
        pass
    return None


def controls(result):
    matrix = result.facial_transformation_matrixes[0]
    angles = (
        degrees(atan2(-matrix[2, 0], hypot(matrix[0, 0], matrix[1, 0]))),
        degrees(atan2(matrix[2, 1], matrix[2, 2])),
        degrees(atan2(matrix[1, 0], matrix[0, 0])),
    )
    score = {shape.category_name: shape.score for shape in result.face_blendshapes[0]}
    gaze_x = (
        score["eyeLookOutLeft"] + score["eyeLookInRight"] -
        score["eyeLookInLeft"] - score["eyeLookOutRight"]
    ) * .85
    gaze_y = (score["eyeLookUpLeft"] + score["eyeLookUpRight"] -
              score["eyeLookDownLeft"] - score["eyeLookDownRight"]) * .64
    face = {
        "gazeX": -gaze_x, "gazeY": gaze_y,
        "blinkLeft": score["eyeBlinkLeft"], "blinkRight": score["eyeBlinkRight"],
        "browLeft": score["browOuterUpLeft"] + .35 * score["browInnerUp"] - score["browDownLeft"],
        "browRight": score["browOuterUpRight"] + .35 * score["browInnerUp"] - score["browDownRight"],
        "jaw": score["jawOpen"],
        "round": .7 * score["mouthFunnel"] + .5 * score["mouthPucker"],
        "stretch": .65 * (score["mouthStretchLeft"] + score["mouthStretchRight"]),
        "smile": .5 * (score["mouthSmileLeft"] + score["mouthSmileRight"]),
    }
    return angles, face


def body_angles(result):
    points = result.pose_world_landmarks[0]
    left, right = points[11], points[12]
    if min(left.visibility or 0, right.visibility or 0) < .62:
        return None
    dx = max(abs(left.x - right.x), .035)
    orientation = degrees(atan2(left.z - right.z, dx))
    slope = degrees(atan2(left.y - right.y, dx))
    shoulder_height = (left.y + right.y) / 2
    arms = {}
    for index, side, suffix in [(11, 1, "Left"), (12, -1, "Right")]:
        shoulder, elbow, wrist = [points[i] for i in (index, index + 2, index + 4)]
        if min(shoulder.visibility or 0, elbow.visibility or 0) < .60:
            continue
        lower = np.array([elbow.x - shoulder.x, elbow.y - shoulder.y, elbow.z - shoulder.z])
        arms["arm" + suffix] = degrees(atan2(side * lower[0], lower[1])) - 11
        arms["lift" + suffix] = degrees(atan2(-lower[2], hypot(lower[0], lower[1]))) - 17
        if (wrist.visibility or 0) < .60:
            continue
        fore = np.array([wrist.x - elbow.x, wrist.y - elbow.y, wrist.z - elbow.z])
        length = np.linalg.norm(lower) * np.linalg.norm(fore)
        if length > .002:
            bend = degrees(float(np.arccos(np.clip(np.dot(lower, fore) / length, -1, 1))))
            arms["elbow" + suffix] = bend - 25
    return (orientation, slope, shoulder_height), arms


def frame_image(frame, width):
    height = round(frame.shape[0] * width / frame.shape[1])
    resized = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
    return mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(resized, cv2.COLOR_BGR2RGB))


class MotionState:
    # Only the capture loop assigns the samples. HTTP reads immutable snapshots.
    face = (0, None)
    body = (0, None)
    packets = 0

    def packet(self):
        now = monotonic()
        face_time, face = self.face
        body_time, body = self.body
        request = heartbeat()
        return {
            "face": face if request and now - face_time < .45 else None,
            "body": body if request and now - body_time < .60 else None,
            "voice": request[1] if request else 0,
            "muted": request[2] if request else True,
        }


def start_relay(state, config):
    expected = "/motion/" + config["token"]

    class Relay(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def deliver(self, preflight):
            origin = self.headers.get("Origin")
            path = urlsplit(self.path).path
            if not compare_digest(path.encode("ascii", "replace"), expected.encode("ascii")) or origin not in (None, "null", "http://absolute"):
                self.send_error(404)
                return
            content = b"" if preflight else json.dumps(state.packet(), separators=(",", ":")).encode("utf-8")
            if not preflight:
                state.packets += 1
            self.send_response(204 if preflight else 200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", origin or "null")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()
            if content:
                try:
                    self.wfile.write(content)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def do_GET(self):
            self.deliver(False)

        def do_OPTIONS(self):
            self.deliver(True)

    server = HTTPServer(("127.0.0.1", config["port"]), Relay)
    Thread(target=server.serve_forever, daemon=True).start()
    return server


def open_camera():
    camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)
    if camera.isOpened():
        camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        camera.set(cv2.CAP_PROP_FPS, 30)
    return camera


def update_status(camera, state, frames, started):
    face_time, face = state.face
    body_time, body = state.body
    now = monotonic()
    data = {"camera": camera, "face": bool(face and now - face_time < .45),
            "body": bool(body and now - body_time < .60),
            "face_fps": round(frames / max(now - started, .01), 1),
            "packets": state.packets}
    temp = STATUS.with_suffix(".tmp")
    try:
        temp.write_text(json.dumps(data), encoding="utf-8")
        temp.replace(STATUS)
    except PermissionError:
        pass


def capture(state):
    cv2.setNumThreads(1)
    vision = mp.tasks.vision
    camera = None
    face_model = body_model = None
    last_active = last_pose = last_status = monotonic()
    calibration = None
    neutral_face = neutral_body = None
    face_samples, body_samples = [], []
    frames = 0
    started = monotonic()
    with ExitStack() as stack:
        try:
            while True:
                now = monotonic()
                request = heartbeat()
                if request is None:
                    if camera is not None:
                        camera.release()
                        camera = None
                        state.face = state.body = (0, None)
                        calibration = None
                        update_status(False, state, frames, started)
                    if now - last_active >= 9:
                        break
                    sleep(.075)
                    continue
                last_active = now
                if calibration != request[0]:
                    calibration = request[0]
                    neutral_face = neutral_body = None
                    face_samples.clear()
                    body_samples.clear()
                if camera is None:
                    camera = open_camera()
                ok, frame = camera.read()
                if not ok:
                    camera.release()
                    camera = None
                    update_status(False, state, frames, started)
                    sleep(.55)
                    continue
                if face_model is None:
                    face_model = stack.enter_context(vision.FaceLandmarker.create_from_options(
                        vision.FaceLandmarkerOptions(
                            base_options=mp.tasks.BaseOptions(model_asset_path=str(FOLDER / "face_landmarker.task")),
                            running_mode=vision.RunningMode.VIDEO,
                            output_face_blendshapes=True,
                            output_facial_transformation_matrixes=True,
                        )
                    ))
                    body_model = stack.enter_context(vision.PoseLandmarker.create_from_options(
                        vision.PoseLandmarkerOptions(
                            base_options=mp.tasks.BaseOptions(model_asset_path=str(FOLDER / "pose_landmarker_lite.task")),
                            running_mode=vision.RunningMode.VIDEO,
                        )
                    ))
                    frames = 0
                    started = monotonic()
                tick = SYSTEM.GetTickCount64()
                face = face_model.detect_for_video(frame_image(frame, 440), tick)
                frames += 1
                if face.face_landmarks:
                    angles, expression = controls(face)
                    if neutral_face is None:
                        face_samples.append(angles)
                        if len(face_samples) >= 7:
                            neutral_face = tuple(map(median, zip(*face_samples)))
                    yaw, pitch, roll = (a - b for a, b in zip(angles, neutral_face or angles))
                    expression.update(yaw=-yaw, pitch=pitch, roll=-roll)
                    state.face = (monotonic(), expression)
                if now - last_pose >= .23:
                    last_pose = now
                    body = body_model.detect_for_video(frame_image(frame, 320), tick)
                    estimate = body_angles(body) if body.pose_world_landmarks else None
                    if estimate:
                        angles, arms = estimate
                        if neutral_body is None:
                            body_samples.append(angles)
                            if len(body_samples) >= 5:
                                neutral_body = tuple(map(median, zip(*body_samples)))
                        yaw, roll, height = (a - b for a, b in zip(angles, neutral_body or angles))
                        arms.update(twist=-yaw, lean=-roll, shrug=-height * 8)
                        state.body = (monotonic(), arms)
                if now - last_status >= 1.0:
                    update_status(True, state, frames, started)
                    last_status = now
                sleep(max(0, .047 - (monotonic() - now)))
        finally:
            if camera is not None:
                camera.release()
            state.face = state.body = (0, None)
            update_status(False, state, frames, started)


def run():
    mutex = SYSTEM.CreateMutexW(None, False, "Local\\EmberKettle3D")
    if not mutex or ctypes.get_last_error() == 183:
        return
    SYSTEM.GetCurrentProcess.restype = wintypes.HANDLE
    SYSTEM.SetPriorityClass.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    SYSTEM.SetPriorityClass(SYSTEM.GetCurrentProcess(), 0x4000)  # Below normal
    config = json.loads((FOLDER / "rig.json").read_text(encoding="utf-8"))
    state = MotionState()
    relay = start_relay(state, config)
    try:
        capture(state)
    except Exception as error:
        (FOLDER / "tracker-error.txt").write_text(type(error).__name__ + ": " + str(error), encoding="utf-8")
        raise
    finally:
        relay.shutdown()
        relay.server_close()


if __name__ == "__main__":
    run()
