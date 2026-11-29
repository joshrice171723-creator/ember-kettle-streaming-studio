# Ember Kettle recorded-motion benchmark

## Inputs and outputs

Clip A is `20261128_221322.mp4`. Clip B is `20261128_221512.mp4`. Each shows the OBS Camera Test scene on the recorded desktop. Neither clip shows the performer's face or shoulders.

The source files are read-only inputs. The [measurement file](results.json) contains their paths, SHA-256 values, codec details, dimensions, and durations. The [picture index](index.html) opens all original-size pictures locally. The [sample table](samples.csv) maps each picture to its source frame.

| Input | Video duration | Source frames | Adjacent pairs | Pictures |
| --- | ---: | ---: | ---: | ---: |
| A | 17.330 s | 272 | 271 | 54 |
| B | 22.214 s | 347 | 346 | 69 |
| Total | 39.544 s | 619 | 617 | 123 |

## Sampling and measurement

1. Record the original file hashes and video presentation timestamps. Decode every source frame in presentation order. Assign frame zero to the first image.
2. Divide each clip into video-time seconds. Divide the final partial second into three equal parts as well.
3. Sample the middle of each third. Save the frame displayed at that instant as a lossless 1920 × 1080 PNG. A held image can cover two target times.
4. Keep the requested sample time, actual frame time, and next frame time for each picture. A time-weighted result uses the displayed interval.
5. Review the three pictures for every second. Check the adjacent original frames when a picture shows a possible defect. Inspect all frames for short defects.
6. Measure the avatar inside the original desktop rectangle `x=640, y=64, width=640, height=592`. This excludes OBS buttons and chat. The full-size pictures retain the desktop.
7. Smooth each measurement image with a 3 × 3 Gaussian filter. Mark pixels with any color channel at least 20/255 as foreground.
8. Use the union of the previous and current foreground. Compute the mean absolute channel change and the fraction changing by at least 24/255.
9. Measure head, collar, torso, and full-crop changes. The fixed bands overlap at the collar. They screen for large changes during a turn.
10. Flag an adjacent pair for review when at least 35% of the head or torso foreground changes. A rapid, intact turn can trigger this flag.
11. Find separate foreground components of at least 80 pixels. Count internal dark holes of at least 35 pixels. Compare the original pixels before identifying an artistic defect. Dark painted hair and the pointer can produce candidates.
12. Measure each recorded frame's display interval. Report median, p95, p99, maximum, gaps of at least 100 ms, and time spent in those gaps.
13. Decode the recorded audio at its original sample rate. Measure peak, RMS, clipping, and 20 ms RMS windows across both channels.
14. Use independent frame and transition grades. Count an affected frame once at its worst confirmed grade, even when several features fail.
15. Count a continuous run of the same defect as one episode. Sum its source display intervals. Do not count an edge between the two recordings.

FFprobe supplies the timestamps and stream information. The video header's nominal rate and the number of pictures actually displayed have different meanings. [FFprobe documentation](https://ffmpeg.org/ffprobe.html)

## Acceptance criteria

These are project thresholds. They give future runs a fixed basis for comparison.

| Check | Passing result | Evidence required |
| --- | --- | --- |
| Input integrity | All decoded pictures have increasing timestamps. Each stored picture matches its source. | Original files, hashes, frame table, native-size stills. |
| Recorded cadence | At least 30 source pictures/s for motion review. Target 60 for broadcast delivery. | Per-frame display times. |
| Long frame intervals | p95 at most 50 ms. Zero intervals at or above 100 ms. | Time distribution and every qualifying interval. |
| Structural defects | Zero visibly split faces, extra limbs, duplicate pocket squares, or missing body sections. | Full-size frames and adjacent-frame review. |
| Eye and neck appearance | The iris stays readable during a controlled open-eye gaze. No detached skin strip appears during a turn. | Defined gaze and eye openness, or visible photographic examples with a clear scoring rule. |
| Turn transitions | Zero confirmed artwork breaks or isolated full-profile reversals under continuous controlled movement. | Adjacent pairs plus held inputs and reversals. |
| Mouth and blink | At least 95% recall on independently labelled closures and blinks. Record false openings during silence. | A synchronized performer view or a known control sequence. |
| Software and physical delay | Physical target at most 80 ms median and 120 ms p95. Report software timing independently. | A shared timing reference or an external camera showing the performer and display. |
| Audio sync | Audio leads by at most 40 ms or lags by at most 60 ms. | Matched repeated flash/beep signals or independently labelled speech events. |
| Container end alignment | The video and audio tracks end within 50 ms. | Stream timestamps and durations. This check measures end times only. |
| Changes to the rig | Correct the reproduced defect on matched inputs. Preserve working expression, neutral, turn, and secondary-motion checks. | Frozen before package, candidate hashes, rendered pairs, and targeted regressions. |

## Repeat the capture analysis

Run the following from the streaming workspace on this computer. Use a separate output folder for a different recording pair. Specify `--crop X Y W H` when OBS framing changes.

```powershell
$trackerPython = Join-Path $env:LOCALAPPDATA 'WoW Broadcast/Tracking/.venv/Scripts/python.exe'
$sourceA = 'benchmarks/recorded-baseline-2026-11-28/sources/20261128_221322.mp4'
$sourceB = 'benchmarks/recorded-baseline-2026-11-28/sources/20261128_221512.mp4'
& $trackerPython benchmarks/recorded-review.py --a $sourceA --b $sourceB --out benchmarks/recorded-review-repeat
```

The source recordings contain the displayed result. Replaying the old desktop video cannot exercise new rig code. Use known input poses for the repair comparison. Use paired performer and avatar video for a later human-motion acceptance test.

## Physical reference for a comparable future run

1. Record the performer and avatar in one timeline. Include both shoulders, eyes, chin, and the full OBS avatar boundary.
2. Use the same camera position, crop, lighting, calibration, and framing. Save the settings with the recording.
3. Show a shared flash and audible click at both ends. Use a high-speed external camera for physical motion-to-screen timing.
4. Hold neutral for two seconds. Blink five times, then look left, right, up, and down with the head still.
5. Say “ma, pa, ba, oo, ee” three times at normal volume. Include two seconds of silence before and after.
6. Turn left and right slowly. Repeat faster. Add an upward tilt, a downward tilt, and a roll at each side.
7. Swivel the shoulders while keeping the head toward the camera. Reverse direction once at each extreme.
8. Briefly cover the camera, uncover it, and hold neutral. Record the first correct frame after recovery.
9. Store the unedited recording and synchronized pose timestamps. Run this same benchmark before and after one documented change.

For game performance, capture comparable WoW runs with the same route, graphics settings, and frame limit. The supplied desktop recordings contain no gameplay. OBS documents the separate costs of scene rendering and video encoding. [OBS performance guide](https://obsproject.com/kb/encoding-performance-troubleshooting/)

