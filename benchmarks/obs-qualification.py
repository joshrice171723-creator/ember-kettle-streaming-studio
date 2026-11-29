"""Prepare, run, and inspect an isolated OBS recording. Never starts streaming."""

import argparse
import configparser
import csv
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import re
from threading import Event, Thread
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from math import sin, pi
import ctypes


def command(arguments, **kwargs):
    return subprocess.run(arguments, check=True, **kwargs)


def decoded_output(arguments):
    """Bound decode work to one CPU thread and the first 30 seconds."""
    return subprocess.check_output([arguments[0], '-threads', '1', '-filter_threads', '1', *arguments[1:]])


def prepare(root, avatar, browser_width=640, browser_height=720, browser_scale=1, encoder=None):
    installation = Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'obs-studio'
    binary = root / 'bin/64bit'
    binary.mkdir(parents=True, exist_ok=True)
    shutil.copytree(installation / 'bin/64bit', binary, dirs_exist_ok=True)
    for name in ['data', 'obs-plugins']:
        destination = root / name
        if not destination.exists():
            command(['powershell.exe', '-NoProfile', '-Command',
                     "New-Item -ItemType Junction -Path '" + str(destination) +
                     "' -Target '" + str(installation / name) + "' | Out-Null"])
    (root / 'portable_mode.txt').touch()
    config = root / 'config/obs-studio'
    profile = config / 'basic/profiles/EmberQualification'
    profile.mkdir(parents=True, exist_ok=True)
    original = Path(os.environ['APPDATA']) / 'obs-studio/basic/profiles/WoW_Forge'
    ini = configparser.ConfigParser(interpolation=None, strict=False)
    ini.optionxform = str
    ini.read(original / 'basic.ini', encoding='utf-8-sig')
    ini['General']['Name'] = 'EmberQualification'
    ini['AdvOut'].update({'RecFilePath': str(root), 'RecFormat2': 'mkv', 'RecTracks': '1',
                          'RecSplitFile': 'false', 'RecRB': 'false'})
    if encoder:
        ini['AdvOut']['Encoder'] = encoder
    ini['Output']['FilenameFormatting'] = 'qualification-%CCYY-%MM-%DD-%hh-%mm-%ss'
    with (profile / 'basic.ini').open('w', encoding='utf-8') as output:
        ini.write(output, space_around_delimiters=False)
    shutil.copy2(original / 'streamEncoder.json', profile / 'streamEncoder.json')
    if encoder == 'obs_qsv11_v2':
        (profile / 'streamEncoder.json').write_text(json.dumps({
            'rate_control': 'CBR', 'bitrate': 3500, 'keyint_sec': 2, 'profile': 'high'}))
    (config / 'global.ini').write_text(
        '[Basic]\nProfile=EmberQualification\nProfileDir=EmberQualification\n'
        'SceneCollection=Qualification\nSceneCollectionFile=Qualification\n'
        '[General]\nEnableAutoUpdates=false\n', encoding='utf-8')
    # OBS 32 reads the first-run state and selected profile from user.ini.
    (config / 'user.ini').write_text(
        '[General]\nFirstRun=true\nConfirmOnExit=false\n'
        '[Basic]\nProfile=EmberQualification\nProfileDir=EmberQualification\n'
        'SceneCollection=Qualification\nSceneCollectionFile=Qualification\n'
        '[BasicWindow]\nWarnBeforeStoppingRecord=false\n', encoding='utf-8')
    scripts = config / 'basic/scenes'
    scripts.mkdir(parents=True, exist_ok=True)
    script = root / 'obs-qualification.lua'
    shutil.copy2(Path(__file__).with_suffix('.lua'), script)
    (scripts / 'Qualification.json').write_text(json.dumps({
        'name': 'Qualification', 'sources': [], 'scene_order': [],
        'modules': {'scripts-tool': [{'path': str(script).replace('\\', '/'),
                                     'settings': {'directory': str(root).replace('\\', '/'),
                                                  'avatar_url': avatar,
                                                  'browser_width': browser_width,
                                                  'browser_height': browser_height,
                                                  'browser_scale': browser_scale}}]}}), encoding='utf-8')
    ffmpeg = shutil.which('ffmpeg')
    clip = root / 'sync-reference.mp4'
    if not clip.exists():
        command([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                 '-f', 'lavfi', '-i',
                 "color=black:s=640x720:r=60:d=12,drawbox=color=white:t=fill:enable='between(mod(t,3),1,1.1)'",
                 '-f', 'lavfi', '-i',
                 'aevalsrc=if(between(mod(t\\,3)\\,1\\,1.1)\\,0.6*sin(2*PI*1000*t)\\,0):s=48000:d=12',
                 '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-c:a', 'aac', str(clip)])
    (root / 'qualification-settings.json').write_text(json.dumps({
        'avatar_url': avatar, 'encoder': json.loads((profile / 'streamEncoder.json').read_text()),
        'encoder_id': ini['AdvOut']['Encoder'],
        'browser_logical_size': [browser_width, browser_height],
        'browser_scene_scale': browser_scale,
        'visible_footprint': [browser_width * browser_scale, browser_height * browser_scale],
        'resolution': [1280, 720], 'fps': 60,
        'scope': 'Local synthetic OBS recording. Record other active applications and tracker state with the run.'
    }, indent=2), encoding='utf-8')


def analyze(root):
    import numpy as np
    completed = root / 'obs-complete.txt'
    files = [Path(completed.read_text().strip())] if completed.exists() else sorted(root.glob('qualification-*.mkv'), key=lambda f: f.stat().st_mtime)
    if not files:
        raise RuntimeError('No qualification recording found.')
    clip = files[-1]
    ffmpeg = shutil.which('ffmpeg')
    ffprobe = shutil.which('ffprobe')
    info = json.loads(subprocess.check_output([ffprobe, '-v', 'error', '-show_streams', '-of', 'json', str(clip)]))
    video = next(s for s in info['streams'] if s['codec_type'] == 'video')
    audio = next(s for s in info['streams'] if s['codec_type'] == 'audio')
    pixels = decoded_output([ffmpeg, '-v', 'error', '-i', str(clip), '-t', '30', '-vf',
                                      'crop=640:720:0:0,scale=1:1,format=gray', '-an', '-f', 'rawvideo', '-'])
    samples = np.frombuffer(decoded_output([ffmpeg, '-v', 'error', '-i', str(clip), '-t', '30',
                            '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']), dtype=np.float32)
    light = np.frombuffer(pixels, dtype=np.uint8) > 150
    video_edges = np.flatnonzero(light[1:] & ~light[:-1]) + 1
    block = 240
    samples = samples[:samples.size // block * block].reshape(-1, block)
    audible = np.sqrt(np.mean(samples ** 2, axis=1)) > .1
    audio_edges = np.flatnonzero(audible[1:] & ~audible[:-1]) + 1
    vtime = video_edges / 60 + float(video.get('start_time', 0))
    atime = audio_edges * .005 + float(audio.get('start_time', 0))
    offsets = [(float(a - v) * 1000) for v in vtime for a in [atime[np.argmin(abs(atime - v))]] if abs(a - v) < .5]
    stats = root / 'obs-frame-stats.csv'
    rows = list(csv.DictReader(stats.open())) if stats.exists() else []
    last = rows[-1] if rows else {}
    render = int(last['lagged_frames']) / max(1, int(last['total_frames'])) * 100 if rows else None
    encode = int(last['skipped_encode_frames']) / max(1, int(last['encoded_frames']) + int(last['skipped_encode_frames'])) * 100 if rows else None
    result = {'recording': str(clip), 'duration_ms': int(last['elapsed_ms']) if rows else None,
              'render_miss_percent': render, 'encoder_skip_percent': encode,
              'render_ms_median': float(np.median([float(r['average_render_ms']) for r in rows])) if rows else None,
              'render_ms_p95': float(np.percentile([float(r['average_render_ms']) for r in rows], 95)) if rows else None,
              'sync_pairs': len(offsets), 'audio_minus_picture_ms': offsets,
              'sync_pass': bool(offsets) and all(-40 <= n <= 60 for n in offsets),
              'timing_resolution_ms': {'video': 1000 / 60, 'audio': 5},
              'limits': ['Synthetic flash/beep measures recorded A/V alignment.',
                         'Physical face-to-monitor delay requires an external camera.',
                         'No WoW gameplay load was measured.',
                         'OBS render timings are rolling averages sampled every 100 ms.']}
    reference = root / 'sync-reference.mp4'
    reference_info = json.loads(subprocess.check_output([ffprobe, '-v', 'error', '-show_streams', '-of', 'json', str(reference)]))
    rv = next(s for s in reference_info['streams'] if s['codec_type'] == 'video')
    ra = next(s for s in reference_info['streams'] if s['codec_type'] == 'audio')
    rp = np.frombuffer(decoded_output([ffmpeg, '-v', 'error', '-i', str(reference),
          '-vf', 'scale=1:1,format=gray', '-an', '-f', 'rawvideo', '-']), dtype=np.uint8) > 150
    rs = np.frombuffer(decoded_output([ffmpeg, '-v', 'error', '-i', str(reference),
          '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']), dtype=np.float32)
    rs = rs[:rs.size // block * block].reshape(-1, block)
    rb = np.sqrt(np.mean(rs ** 2, axis=1)) > .1
    re_v = (np.flatnonzero(rp[1:] & ~rp[:-1]) + 1) / 60 + float(rv.get('start_time', 0))
    re_a = (np.flatnonzero(rb[1:] & ~rb[:-1]) + 1) * .005 + float(ra.get('start_time', 0))
    source_offset = float(np.median([(re_a[np.argmin(abs(re_a - v))] - v) * 1000 for v in re_v]))
    result['source_audio_minus_picture_ms'] = source_offset
    result['corrected_audio_minus_picture_ms'] = [n - source_offset for n in offsets]
    result['sync_pass'] = bool(offsets) and all(-40 <= n - source_offset <= 60 for n in offsets)
    result['stats_available'] = bool(rows)
    result['decoded_first_seconds'] = 30
    if rows:
        result['counter_window'] = {'first': rows[0], 'last': rows[-1],
            'increments': {key: float(rows[-1][key]) - float(rows[0][key])
                           for key in ['total_frames', 'lagged_frames', 'encoded_frames', 'skipped_encode_frames']}}
        counts = result['counter_window']['increments']
        result['render_miss_percent'] = counts['lagged_frames'] / max(1, counts['total_frames']) * 100
        result['encoder_skip_percent'] = counts['skipped_encode_frames'] / max(1, counts['encoded_frames'] + counts['skipped_encode_frames']) * 100
    logs = sorted((root / 'config/obs-studio/logs').glob('*.txt'), key=lambda f: f.stat().st_mtime)
    if logs:
        text = logs[-1].read_text(encoding='utf-8-sig', errors='replace')
        result['obs_final_log'] = {'path': str(logs[-1]), 'lines': [line for line in text.splitlines()
            if any(term in line for term in ['Total frames output:', 'Total drawn frames:',
                'lagged frames due to rendering', 'skipped frames due to encoding'])]}
        result['available_video_encoders'] = sorted(set(re.findall(r'\b(obs_qsv\w+|obs_x264|ffmpeg_svt_av1|ffmpeg_aom_av1)\s+\(', text)))
        rendering = re.findall(r'lagged frames due to rendering lag/stalls:.*?\(([\d.]+)%\)', text)
        encoding = re.findall(r'skipped frames due to encoding lag:.*?\(([\d.]+)%\)', text)
        result['native_final_render_miss_percent'] = float(rendering[-1]) if rendering else None
        result['native_final_encode_skip_percent'] = float(encoding[-1]) if encoding else None
    (root / 'obs-qualification-result.json').write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))


def animate_avatar(url, stop):
    address = urlsplit(url)
    origin = address.scheme + '://' + address.netloc
    # The production port has the user's tracking session.
    if address.hostname != '127.0.0.1' or address.port != 17868:
        return
    started = time.perf_counter()
    while not stop.is_set():
        t = time.perf_counter() - started
        pose = {'ParamAngleX': 68 * sin(t * .8), 'ParamAngleY': 20 * sin(t * 1.1),
                'ParamAngleZ': 15 * sin(t * .65), 'ParamBodyAngleX': 4 * sin(t * .5),
                'ParamMouthOpenY': max(0, sin(t * 2 * pi * 3)) * .6,
                'ParamEyeLOpen': 0 if t % 3 < .12 else 1,
                'ParamEyeROpen': 0 if t % 3 < .12 else 1}
        request = Request(origin + '/motion', data=json.dumps(pose).encode(),
                          headers={'Origin': origin, 'Content-Type': 'application/json'})
        try:
            with urlopen(request, timeout=1) as response:
                response.read()
        except OSError:
            pass
        stop.wait(1 / 30)


def sample_performance(url, stop, rows):
    address = urlsplit(url)
    origin = address.scheme + '://' + address.netloc
    start = time.monotonic()
    while not stop.is_set():
        try:
            with urlopen(origin + '/performance', timeout=2) as response:
                data = json.load(response)
            epoch = time.time() * 1000
            rows.append({'elapsed': round(time.monotonic() - start, 3),
                         'data': [item for item in data if epoch - item.get('at', 0) < 10000]})
        except (OSError, ValueError) as error:
            rows.append({'elapsed': round(time.monotonic() - start, 3), 'error': str(error)})
        stop.wait(1)


def close_portable_window(process):
    """Request normal closure only for the helper PID created by this runner."""
    user = ctypes.windll.user32
    callback_type = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

    def close(hwnd, _):
        owner = ctypes.c_ulong()
        user.GetWindowThreadProcessId(ctypes.c_void_p(hwnd), ctypes.byref(owner))
        if owner.value == process.pid:
            title = ctypes.create_unicode_buffer(512)
            user.GetWindowTextW(ctypes.c_void_p(hwnd), title, 512)
            if title.value.startswith('OBS '):
                user.PostMessageW(ctypes.c_void_p(hwnd), 0x0010, 0, 0)
        return True

    user.EnumWindows(callback_type(close), 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'run', 'analyze', 'monitor'])
    parser.add_argument('--directory', type=Path, default=Path(os.environ['TEMP']) / 'ember-pro-obs')
    parser.add_argument('--avatar-url', default='http://127.0.0.1:17868/?output')
    parser.add_argument('--browser-width', type=int, default=640)
    parser.add_argument('--browser-height', type=int, default=720)
    parser.add_argument('--browser-scale', type=float, default=1)
    parser.add_argument('--encoder', choices=['obs_x264', 'obs_qsv11_v2'])
    args = parser.parse_args()
    root = args.directory.resolve()
    if args.action == 'prepare':
        prepare(root, args.avatar_url, args.browser_width, args.browser_height, args.browser_scale, args.encoder)
        print(root)
    elif args.action == 'monitor':
        stop = Event()
        animation = Thread(target=animate_avatar, args=(args.avatar_url, stop), daemon=True)
        animation.start()
        rows = []
        started = time.monotonic()
        try:
            while time.monotonic() - started < 100:
                try:
                    with urlopen('http://127.0.0.1:17868/performance', timeout=2) as response:
                        rows.append({'elapsed': round(time.monotonic() - started, 3), 'data': json.load(response)})
                except OSError as error:
                    rows.append({'elapsed': round(time.monotonic() - started, 3), 'error': str(error)})
                if (root / 'obs-complete.txt').exists() or (root / 'obs-failed.txt').exists():
                    break
                stop.wait(1)
        finally:
            stop.set()
            animation.join(timeout=2)
            (root / 'performance-samples.json').write_text(json.dumps(rows, indent=2))
        if (root / 'obs-failed.txt').exists():
            raise RuntimeError((root / 'obs-failed.txt').read_text())
        if not (root / 'obs-complete.txt').exists():
            raise RuntimeError('The monitored OBS test did not finish within 100 seconds.')
        analyze(root)
    elif args.action == 'run':
        executable = root / 'bin/64bit/obs64.exe'
        shutil.copy2(Path(__file__).with_suffix('.lua'), root / 'obs-qualification.lua')
        for name in ['obs-complete.txt', 'obs-failed.txt', 'obs-frame-stats.csv']:
            (root / name).unlink(missing_ok=True)
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = 0
        animate_stop = Event()
        animation = Thread(target=animate_avatar, args=(args.avatar_url, animate_stop), daemon=True)
        animation.start()
        telemetry = []
        sampler = Thread(target=sample_performance, args=(args.avatar_url, animate_stop, telemetry), daemon=True)
        sampler.start()
        process = subprocess.Popen([str(executable), '--portable', '--multi', '--disable-updater',
                                    '--profile', 'EmberQualification', '--collection', 'Qualification'],
                                   cwd=executable.parent, startupinfo=startup)
        print('Isolated OBS PID', process.pid, flush=True)
        complete_seen = None
        failure_seen = None
        deadline = time.monotonic() + 240
        try:
            while process.poll() is None:
                if (root / 'obs-failed.txt').exists() and not (root / 'obs-complete.txt').exists():
                    if failure_seen is None:
                        failure_seen = time.monotonic()
                        close_portable_window(process)
                    if time.monotonic() - failure_seen > 25:
                        process.terminate()
                        process.wait(timeout=10)
                        break
                if (root / 'obs-complete.txt').exists():
                    if complete_seen is None:
                        complete_seen = time.monotonic()
                        close_portable_window(process)
                    if time.monotonic() - complete_seen > 25:
                        # This PID belongs to the portable helper. Its recording already stopped.
                        recording = Path((root / 'obs-complete.txt').read_text().strip())
                        logs = sorted((root / 'config/obs-studio/logs').glob('*.txt'), key=lambda f: f.stat().st_mtime)
                        log = logs[-1].read_text(encoding='utf-8-sig', errors='replace') if logs else ''
                        if '==== Recording Stop' not in log or 'Video stopped,' not in log:
                            raise RuntimeError('Recording completed, but the portable log has not confirmed video shutdown.')
                        command([shutil.which('ffprobe'), '-v', 'error', '-show_entries', 'format=duration',
                                 '-of', 'default=nw=1:nk=1', str(recording)], stdout=subprocess.DEVNULL, timeout=10)
                        process.terminate()
                        process.wait(timeout=10)
                        (root / 'helper-shutdown.json').write_text(json.dumps({
                            'pid': process.pid, 'reason': 'Completed recording; portable shutdown exceeded 25 seconds.'}))
                        break
                if time.monotonic() > deadline:
                    process.kill()
                    process.wait(timeout=10)
                    raise RuntimeError('The isolated OBS test exceeded 240 seconds. Inspect its logs.')
                time.sleep(.5)
        finally:
            animate_stop.set()
            animation.join(timeout=2)
            sampler.join(timeout=3)
            (root / 'performance-samples.json').write_text(json.dumps(telemetry, indent=2))
        if (root / 'obs-failed.txt').exists() and not (root / 'obs-complete.txt').exists():
            raise RuntimeError((root / 'obs-failed.txt').read_text())
        if not (root / 'obs-complete.txt').exists():
            raise RuntimeError('OBS did not finish. Inspect its isolated logs.')
        analyze(root)
    else:
        analyze(root)


if __name__ == '__main__':
    main()
