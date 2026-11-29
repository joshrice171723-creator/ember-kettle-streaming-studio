# Head tracking tuning

This change uses a speed-adaptive filter for yaw, pitch, and roll.
At the default smoothing setting of 0.45, the resting cutoff drops from 7.50 Hz to 1.35 Hz.
The head speed coefficient rises from 0.08 to 0.40 so the filter responds faster during clear movement.
Small angles still produce movement. Setting smoothing to zero bypasses the adaptive filter.

## Matched yaw replay

The replay compares the production filter with Git revision `5e235dc`.
It combines stillness, 1.25° movements, two turns, and a 650 ms interruption.
The same four noise phases and capture timestamps feed both versions.
The 60 Hz display simulation measures software response.

| Input rate | Idle yaw error before | Idle yaw error after | Reversal error before | Reversal error after |
| --- | ---: | ---: | ---: | ---: |
| 5 Hz | 0.343° | 0.325° | 19.631° | 19.627° |
| 10 Hz | 0.374° | 0.296° | 10.519° | 10.516° |
| 15 Hz | 0.386° | 0.244° | 6.636° | 6.600° |
| 30 Hz | 0.331° | 0.107° | 3.406° | 3.224° |
| Irregular | 0.362° | 0.290° | 12.907° | 12.889° |

Errors are root mean square averages across the four phases.
At 15 Hz, mean settling time after the reversal rose from 116.7 ms to 120.8 ms.
Reacquisition time matched at every input rate. [Full filter results](head-filter-results.json)

Reducing the prediction limit from 4° to 2.5° increased fast-turn error in the screening replay.
At 30 Hz, that limit alone raised reversal error from 3.41° to 4.86°.

Run this check from the repository root.

```powershell
node benchmarks/head-filter-replay.mjs 5e235dc benchmarks/head-filter-results.json
```

## Shoulder workload replay

The existing capture worker replayed 11 seconds of the OpenFace sample at 15 FPS.
The measurement used the last nine seconds. It used the installed MediaPipe 0.10.32 CPU models.
The replay used a warmed video buffer and kept the physical camera free.
Face result age starts when the capture thread reads the frame.

| Capture setting | Face results/s | Face result age p95 | Shoulder results/s |
| --- | ---: | ---: | ---: |
| First baseline | 7.33 | 238 ms | 3.22 |
| Shoulder detector disabled | 9.11 | 198 ms | 0 |
| Slower shoulder updates | 6.67 | 304 ms | 2.78 |
| Face input width 288 instead of 352 | 7.33 | 245 ms | 3.22 |
| Repeat baseline | 5.78 | 286 ms | 2.78 |

The slower schedule tried 200 and 360 ms intervals. The baseline uses 150 and 300 ms.
Disabling the shoulder detector helped face delivery at the cost of independent shoulder tracking.
The two baselines show variation in PC load. Neither capture adjustment earned a production change.
[Capture timing and input hash](tracking-capture-workload-results.json) · [OpenFace sample](https://github.com/TadasBaltrusaitis/OpenFace/blob/master/samples/default.wmv)

These tests measure tracker response and software timing. Live webcam accuracy, OBS output, and WoW performance require their own checks.
