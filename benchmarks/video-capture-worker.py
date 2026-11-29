"""Run the installed capture pipeline against paced local footage."""

import json
import os
from pathlib import Path
import sys
from threading import Event
from time import perf_counter

import cv2

sys.path.insert(0, os.environ['EMBER_REPLAY_PREVIEW'])
import capture

stop = Event()
microphone = Event()
native_capture = cv2.VideoCapture
metadata_path = Path(os.environ['EMBER_REPLAY_METADATA'])
frame_state = None


class ObservedFrames(capture.LatestFrame):
    def __init__(self):
        super().__init__()
        global frame_state
        frame_state = self


capture.LatestFrame = ObservedFrames


class ReplayCamera:
    def __init__(self):
        import numpy as np
        video_path = Path(os.environ['EMBER_REPLAY_VIDEO'])
        cache = video_path.with_name(video_path.stem + '-bgr24.raw')
        header = cache.with_suffix('.json')
        metadata_path.write_text(json.dumps({'stage': 'preparing-frames'}))
        self.video = None
        if cache.is_file() and header.is_file():
            info = json.loads(header.read_text())
            self.fps = info['fps']
            pixels = info['width'] * info['height'] * 3
            self.count = cache.stat().st_size // pixels
            if self.count * pixels != cache.stat().st_size:
                raise RuntimeError('Replay cache has an incomplete frame.')
            self.frames = np.fromfile(cache, dtype=np.uint8).reshape(
                self.count, info['height'], info['width'], 3)
        else:
            self.video = native_capture(str(video_path), cv2.CAP_FFMPEG,
                [cv2.CAP_PROP_N_THREADS, 1])
            self.fps = self.video.get(cv2.CAP_PROP_FPS)
            self.count = int(self.video.get(cv2.CAP_PROP_FRAME_COUNT))
            self.frames = []
            while True:
                ok, frame = self.video.read()
                if not ok:
                    break
                self.frames.append(frame)
            self.video.release()
            if len(self.frames) != self.count:
                raise RuntimeError('Could not decode the complete replay before timing.')
        metadata_path.write_text(json.dumps({'stage': 'prepared', 'frames': self.count, 'fps': self.fps}))
        self.index = -1
        self.started = None
        self.emitted = 0
        self.skipped = 0
        self.epoch_ms = 0
        self.finished = None

    def completion(self, drained=False):
        now = perf_counter()
        data = {'fps': self.fps, 'frames': self.count,
                'duration_seconds': self.count / self.fps, 'emitted': self.emitted,
                'skipped': self.skipped, 'elapsed_seconds': self.finished - self.started,
                'complete': True, 'start_epoch_ms': self.epoch_ms, 'drained': drained}
        if frame_state is not None:
            data['worker_timing'] = {name: window.snapshot(now) for name, window in {
                'camera': frame_state.capture_timing, 'face': frame_state.face_timing,
                'face_found': frame_state.face_found, 'flow': frame_state.flow_timing,
                'shoulders': frame_state.shoulder_timing}.items()}
        metadata_path.write_text(json.dumps(data))

    def isOpened(self):
        return len(self.frames) > 0

    def set(self, *args):
        return False

    def read(self):
        if self.started is None:
            self.started = perf_counter()
            self.epoch_ms = round(__import__('time').time() * 1000)
            metadata_path.write_text(json.dumps({'fps': self.fps, 'frames': self.count,
                'duration_seconds': self.count / self.fps, 'start_epoch_ms': self.epoch_ms}))
        if self.index >= self.count - 1:
            self.finished = perf_counter()
            self.completion()
            stop.wait(.75)
            self.completion(drained=True)
            stop.wait()
            return False, None
        deadline = self.started + (self.index + 1) / self.fps
        if stop.wait(max(0, deadline - perf_counter())):
            return False, None
        target = max(self.index + 1, int((perf_counter() - self.started) * self.fps))
        target = min(target, self.count - 1)
        frame = self.frames[target]
        self.index = target
        if frame is None:
            metadata_path.write_text(json.dumps({'fps': self.fps, 'frames': self.count,
                'duration_seconds': self.count / self.fps, 'emitted': self.emitted,
                'skipped': self.skipped, 'elapsed_seconds': perf_counter() - self.started,
                'complete': True, 'start_epoch_ms': self.epoch_ms}))
            stop.wait()
            return False, None
        self.skipped = max(0, self.index + 1 - self.emitted - 1)
        self.emitted += 1
        return True, frame

    def release(self):
        # A reconnect must resume the same camera timeline, including skipped frames.
        pass


replay = ReplayCamera()
cv2.VideoCapture = lambda device, *args: replay if device == 0 else native_capture(device, *args)


def no_microphone(stop, enabled, emit, *args):
    emit('microphone', state='off')
    stop.wait()


capture.read_microphone = no_microphone
try:
    capture.capture(stop, microphone)
except (ImportError, OSError, ValueError, RuntimeError) as error:
    capture.emit('error', message=str(error))
    raise
finally:
    if replay.video is not None:
        replay.video.release()
