# Gallery and pose verification

## Gallery

The gallery passed an independent pass over both original recordings.
All 123 PNGs match their newly decoded 1920 × 1080 video frames pixel for pixel.
Clip A has 54 matching images. Clip B has 69 matching images.
The check used a fresh OpenCV/FFmpeg decode and PNG read.
All images use 8-bit RGB without a transparency chunk.

The source SHA-256 values match `results.json`.
`ffprobe` confirmed all 619 saved video timestamps and the stream durations.
The sample rows select the frame displayed at each target time.
Each started second has three sample rows, including each final partial second.
All 123 image links and all 123 preview background paths resolve locally.
The local section links also resolve. This is a file and HTML check, not a browser interaction test.

Re-run the full check from the workspace root:

```powershell
& "$env:LOCALAPPDATA\WoW Broadcast\Tracking\.venv\Scripts\python.exe" benchmarks\verify-recorded-gallery.py
```

`--metadata-only` skips the video-to-PNG pixel comparison.
The existing frame grades and annotations were not changed.

## B frames 221–224

The output alternates front, profile, front, and profile from 14.100000 to 14.298833 seconds.
The recording does not show the performer or record the corresponding input and render telemetry.
The output proves the alternation; it does not identify its cause.

The working `camera.mjs`, `capture.py`, and `tracking.mjs` match the frozen pre-repair copies byte for byte.
This comparison does not establish which code was running during the recording.
The source rejects duplicate, older, excessively late, and excessively future full-face timestamps.
Its optical-flow events change mouth and eye features, not head or body angles.
One shoulder worker processes monotonically numbered camera frames and emits its results serially.
Face and shoulder processing use separate workers, and snapshots combine their latest available results.

Shoulder output stays at full weight through 440 ms of age.
It then fades smoothly to zero at 890 ms.
The 450 ms shoulder status flag does not switch the filtered output off.
The focused camera test passed. It checks calibration and rejection of stale or invalid face timestamps.

No input-ordering defect was reproduced for these frames. No behavior change was made.
To isolate the cause, a future reproduction needs synchronized source timestamps, input values, output angles, and render times.
The shoulder event currently reports processing age, rather than an explicit capture timestamp.
Per-frame profile blend values would also help distinguish input changes from rendering changes.
