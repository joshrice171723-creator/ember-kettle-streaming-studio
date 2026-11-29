# Head, neck, shoulder, and body benchmark

## Purpose

This benchmark records a baseline and a comparison for the avatar rig.
The baseline uses project revision `7fe7997162fdbefb4c85b77b2dc48533ef59f91d`.
The comparison uses the tracked shoulder, profile shoulder, and swivel changes in this commit.
The images contain no webcam frames.

The 300 poses are held model inputs, not 300 animation frames.
The rig interpolates continuously between its inputs.
More test poses expose defects; they do not add rig controls or guarantee fluid motion.

## Pose set

The set combines 15 body turns with 20 head and expression poses.
Body model turns range from -90 to +90 degrees.
Head poses include the marked -38 to +38 degree transition.
They also include up, down, diagonal tilt, speech, and raised-shoulder poses.
The avatar limits some opposing turns during rendering.
These angles are model inputs, not measured movements from the user's camera.

The `before` and `after` folders each contain five pose sheets and a JSON report.
Each sheet contains 60 poses.
For example, `b90_h33` requests a 90-degree body turn and a 33-degree head turn.
The report records requested inputs and the applied front-model pose.
The later report also reconstructs the profile pose before the front-model angle clamp.

| Requested body turns | Before | After |
| --- | --- | --- |
| -90°, -75°, -60° | [Sheet 1](before/poses-1.png) | [Sheet 1](after/poses-1.png) |
| -45°, -30°, -15° | [Sheet 2](before/poses-2.png) | [Sheet 2](after/poses-2.png) |
| -7°, 0°, +7° | [Sheet 3](before/poses-3.png) | [Sheet 3](after/poses-3.png) |
| +15°, +30°, +45° | [Sheet 4](before/poses-4.png) | [Sheet 4](after/poses-4.png) |
| +60°, +75°, +90° | [Sheet 5](before/poses-5.png) | [Sheet 5](after/poses-5.png) |

## Results

| Check | Baseline | Comparison | Scope |
| --- | ---: | ---: | --- |
| Held poses rendered | 300 | 300 | Camera-off model poses |
| Images changed | — | 58 of 300 | A pixel difference is not a quality score. |
| Forward head and 90-degree body turn | 90.00° relative yaw | 80.80° relative yaw | The body retains an 83.74° model turn. |
| Largest relative yaw in the six swivel sweeps | 90.00° | 81.91° | Synthetic angle constraint, not camera tracking. |
| Side-body shoulder probe, both shoulders raised | 11.05 art px | 15.60 art px | A grid point, not an anatomical landmark. |
| Shoulder rest jitter RMS | 0.1000 | 0.0668 | Synthetic samples at 150 ms intervals. |

The shoulder probe moved 41.2% farther in that synthetic test.
The shoulder filter reduced the sample jitter RMS by 33.2%.
The filter reached 0.753 of a 0.800 deliberate lift on the next sample.
These results do not prove performance with a real camera.

The shoulder mesh test covered 28 side-view cases.
It found no newly inverted painted triangles.
The smallest sampled triangle-area ratio changed from 0.726 to 0.643.
This test cannot establish visual quality or the quality of the front Cubism mesh.
In `shoulder-comparison.png`, the columns show gains of 17, 24, and 28.

The older 25-pose sheet remained pixel-identical after these changes.
Those poses do not exercise the changed swivel limit or shoulder samples.
The marked face split therefore remains unresolved.
The 300-pose sheets also contain visibly distorted head and neck poses.
No automatic quality score or human acceptance is claimed.

## Mesh-density experiment

A profile mesh experiment increased the vertex count from 7,837 to 27,620.
This is 3.52 times as many vertices, not 3.52 times as many rig controls.
The CPU-only pose-update median increased from 2.44 to 8.58 ms per pose.
This test used stub drawing and does not measure OBS or GPU performance.
The inspected poses still showed the face seam.
The dense mesh was not installed.
See `mesh-comparison.png`, `mesh-density.json`, and `mesh-density-geometry.json`.
The mesh comparison shows the baseline on the left and the denser mesh on the right.

A profile-roll alignment experiment did not improve both tilt directions.
A face-mask experiment introduced a visible bar across the forehead.
Neither experiment was installed.

An idealized feature-matching experiment aligned the two eye centers in the marked positive tilted pose.
Their sampled offsets fell from 14.77 and 20.47 pixels to 0.14 and 0.10 pixels.
The split face remained visible in `feature-match-poses.png`.
The samples are mesh bounding-box centers, not verified anatomical landmarks.
The experiment used per-pose renderer data and was not installed.
The CPU geometry tool cannot evaluate its browser-only measurement hook.

## Motion checks

The synthetic swivel sweep moves to full side view and back at 60 updates per second.
Its largest head-angle step after the change was 0.196 degrees.
Its largest body-angle step was 0.75 degrees.
These values check the angle curve, not rendered fluidity.

The separate head-filter stability replay used synthetic 15 Hz and 30 Hz inputs.
Its before and after results matched.
The actual camera rate and OBS frame rate were not benchmarked by these tests.

## Verification

- The 18 motion tests passed, including both local Cubism Core tests.
- The camera optical-flow test passed.
- TypeScript `--noEmit` checked the changed JavaScript modules with the installed Node types.
- Both 300-pose runs used headless Chromium and SwiftShader.
- The comparison checked 20 measurement hooks against matching uninstrumented images.
- The four rendered modules in the comparison match the recorded source hashes.
- The comparison run preceded a camera-only source cleanup.
- The final camera module passed the motion tests and type check.
- OBS reloaded viewer version `5bf38f73375c` and displayed the avatar.
- The camera was ready, but no face was detected at the recorded check.
- The OBS source reported a 16.6 ms median and 30.3 ms 95th-percentile frame gap.
- That OBS sample covers about three seconds and is not a performance comparison.
- No live movement or human acceptance test is represented by these results.

## Reproduce

Use the installed project dependencies and local Cubism Core.
Start a separate, camera-off preview server:

```powershell
$env:EMBER_PREVIEW_PORT = '17868'
node live2d-work/preview/serve.mjs
```

Run the benchmark from a second PowerShell window:

```powershell
$env:EMBER_BASELINE_FOLDER = Join-Path (Get-Location) 'live2d-work'
$env:EMBER_SEAM_OUTPUT = Join-Path $env:TEMP 'ember-pose-300-new'
$env:EMBER_SEAM_GROUP = 'landmarks'
$env:EMBER_SEAM_POSES = '300'
node benchmarks/neck-seam-replay.cjs
```

The output folder must not already exist.
Use a clean baseline checkout when repeating a before-and-after comparison.
Use `EMBER_SEAM_POSES='shoulder'` with `EMBER_SEAM_GROUP='shoulder'` for the gain experiment.
The `swivel-continuity.mjs`, `shoulder-filter-replay.mjs`, `shoulder-geometry.mjs`, and `mesh-density.mjs` scripts produce the other measurements.
