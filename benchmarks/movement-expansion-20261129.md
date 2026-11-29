# Avatar movement expansion benchmark

## Change

The live tracking settings now use 45% head movement and 45% body movement.
The front head yaw and pitch limits now use 18 degrees.
Smoothing stays at 0.85. Body-follow ratios stay at zero.
The previous settings are backed up in `%LOCALAPPDATA%/WoW Broadcast/Live2D/tracking-before-motion-boost-20261129.json`.

## Synthetic 300-pose replay

Command: `node benchmarks/movement-scale-replay.mjs`.
The replay applies the production turn coupling, movement scales, and soft clamps to the existing 300 held poses.

| Measure | Before | After |
| --- | ---: | ---: |
| Mean absolute profile yaw | 7.389° | 11.084° |
| 95th percentile profile yaw | 13.500° | 20.250° |
| Maximum front yaw | 12.042° | 17.046° |
| Maximum front pitch | 4.500° | 6.750° |
| Mean absolute body yaw | 1.308 | 1.962 |
| Maximum body yaw | 3.000 | 4.500 |

Head and body outputs increased by 50% in this synthetic set.
The front rig stayed inside the new 18-degree limits.
This replay measures parameter movement, not image quality or webcam accuracy.

Detailed results are in [movement-scale-replay-results.json](movement-scale-replay-results.json).

## Live pipeline timings

The baseline uses one three-second window before the settings change.
The after values are medians from four rolling three-second windows.
The OBS scene and Warcraft III were open for the after measurements.
This is not a controlled before-and-after hardware load test.

| Measure | Before | After |
| --- | ---: | ---: |
| Face tracking rate | 15.0/s | 15.8/s median |
| Face inference p50 / p95 | 48.2 / 71.8 ms | 49.5 / 82.1 ms median |
| Face result age p95 | 97.8 ms | 109.5 ms median |
| Shoulder result rate | 6.7/s | 6.7/s |
| Shoulder inference p50 / p95 | 59.2 / 113.4 ms | 57.9 / 111.7 ms median |
| OBS frame gap p50 / p95 | 16.6 / 20.0 ms | 16.8 / 20.0 ms median |
| Face read to OBS submit p95 | 83 ms | 75.5 ms median |

OBS held near 60 FPS. Face and shoulder tracking remained active.
The tracker still delivers about 15 face results per second.
The settings change does not increase tracker speed.

## Verification

`node benchmarks/movement-scale-replay.mjs` passed on 300 poses.
`node --test live2d-work/preview/motion.test.mjs` passed all 22 tests.

The active OBS collection is `Warcraft 3 Hero Wars`.
The active scene is `Hero Wars Raid Desk + Ember`.
The game capture targets `Warcraft III.exe`.

No controlled webcam movement clip was recorded for this comparison.
