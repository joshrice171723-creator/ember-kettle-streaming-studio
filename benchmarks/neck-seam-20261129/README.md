# Head and neck seam investigation

## Scope

The baseline is revision `637a380890c6fbe7e0058d8be356016f354b8bcd`.
These are camera-off, held-pose renders at 1280 by 720 pixels.
The pose angles are model inputs, not measured head angles.
The samples include both directions at 15, 30, 32, 33, 34, 35, 36, 38, 45, and 90 degrees.
The samples also include a tilted pose and a speaking pose in each direction.

The user marked most turns from 30 to 38 degrees as unacceptable.
The user also marked both tilted poses and both speaking poses as unacceptable.
The current render reproduces the split face and distorted head-to-neck connection.
The unmarked poses are not an acceptance result.

## Measurements

The replay samples six points at the head and body overlap for each direction.
The points come from the profile artwork at canvas rows 560 and 580.
The replay measures two distances in output pixels:

1. `seam`: the quarter head mesh to the quarter body mesh.
2. `nativeSeam`: the quarter head mesh to the front neck underpaint mesh.

These points are matching grid positions, not labelled anatomical landmarks.
They do not measure an actual jaw gap or prove image quality.
The replay evaluates the quarter head even when it is hidden.
The quarter head is hidden at 15 degrees and almost hidden at 30 degrees.
Those values cannot establish a visible defect at those angles.
The `baseline.json` file includes every sampled point and pose.
Earlier candidate files call the quarter-body measurement an approximation of the front body.
That approximation does not establish the position of the visible front neck.

| Requested turn | Quarter head to quarter body, mean px | Quarter head to front underpaint, mean px |
| ---: | ---: | ---: |
| -15° | 21.48 | 39.63 |
| -30° | 11.75 | 47.35 |
| -45° | 6.64 | 8.55 |
| +15° | 21.91 | 39.41 |
| +30° | 12.09 | 46.06 |
| +45° | 6.58 | 8.41 |

At -33 degrees, the means were 7.96 and 34.71 pixels, respectively.
At +33 degrees, they were 8.26 and 33.59 pixels, respectively.
The two distances describe different mesh pairs.
They must not be added or treated as a direct jaw-to-collar gap.

The front and quarter body registration grids also differ in the overlap.
At canvas row 530, quarter-minus-front column positions are `[-44, -19, -5, 0, -3, -25, -13]` pixels.
At canvas row 620, they are `[-34, -20, -14, 0, 21, -7, -47]` pixels.
Grid differences alone do not establish incorrect alignment.
The front and quarter paintings need shared, manually checked landmarks to establish that.

## Candidate settings

The test changes only frozen copies of the source files.
The production renderer and OBS source remain unchanged.

| Candidate | Change | Result |
| --- | --- | --- |
| Neck cap | Raise `.26` to `.50` or `.75`; keep the original falloff. | All 25 rendered poses were pixel-identical to the baseline. |
| Wider falloff | Use cap `.50` and falloff `pivotY - 50` to `pivotY + 145`. | All 25 rendered poses were pixel-identical to the baseline. |
| Earlier falloff | Use cap `.50` or `.75` and falloff `pivotY - 120` to `pivotY + 30`. | The tilted-pose proxy decreased. |
| Earlier falloff and registration | Combine the `.50` early falloff with 75% registration. | The jaw mesh compressed during the tilted pose. |
| Neck registration | Move the profile neck toward the quarter body by up to 75%. | The proxy distance fell, but the lower face compressed. |
| Front underpaint | Reduce the front neck pull by 50% or 100% during the quarter turn. | The front-underpaint proxy fell, but the split face remained. |
| Face crossfade | Crossfade between the paintings at `.30–.70` or `.42–.58` of the transition. | The face showed overlapping eyes and features. |
| Face alignment | Align the profile eye and mouth regions to the front painting. | Some neutral feature offsets fell; tilted features became less aligned. |

The original neck cap starts below most of the visible jaw overlap.
That explains why increasing the cap had little effect in these poses.
The baseline, both cap tests, and wider-falloff contact sheets shared one SHA-256 hash:
`584658a4788ceb49d742a63b65ee552634b50841344c657df1123fd0ece0bde0`.
The stronger combined neck candidate reduced the smallest measured triangle area to 8.9% of its rest area.
The baseline minimum was 60.8% in the same mesh check.
Both candidates had zero inverted sampled triangles, but zero inversions did not ensure acceptable shape.
The existing geometry threshold also passed the compressed candidate.
These measurements are in `geometry-strong.json` and `geometry-registration.json`.

At -33 degrees, the 100% underpaint candidate reduced the front-underpaint proxy from 34.71 to 19.41 pixels.
At +33 degrees, it reduced the same proxy from 33.59 to 19.11 pixels.
Those changes did not resolve the marked face defects.
The samples do not prove that the modified underpaint is anatomically correct.
No candidate was promoted to the production renderer.

## Interpretation

The front and quarter views are separate paintings with separate moving meshes.
Their facial features do not line up throughout the transition.
The current moving boundary can therefore cut through unmatched eyes, nose, mouth, or jaw detail.
Neck offsets can add to the problem, but the neck cap alone cannot repair the face transition.
These observations support a registration and artwork problem.
They do not establish the cause of every defect in the user's recording.

The next correction needs matched landmarks for the eyes, nose, mouth, jaw, and neck in both views.
It also needs consistent art and mesh deformation through the intermediate turns.
Check both tilted and speaking poses before accepting a correction.
Then replay the recorded motion and measure live camera latency separately.

## Reproduce

Use Windows, the installed project dependencies, and the local Cubism Core used by the project.
Start the isolated preview server in one PowerShell window:

```powershell
$env:EMBER_PREVIEW_PORT = '17868'
node live2d-work/preview/serve.mjs
```

Use a clean copy of the baseline revision for the next commands.
Run them in a second PowerShell window:

```powershell
$env:EMBER_BASELINE_FOLDER = Join-Path (Get-Location) 'live2d-work'
$env:EMBER_SEAM_OUTPUT = Join-Path $env:TEMP 'ember-neck-replay-new'
$env:EMBER_SEAM_GROUP = 'landmarks'
node benchmarks/neck-seam-replay.cjs
```

The output folder must not exist before the run.
Use `neck`, `adjusted`, `face`, `aligned`, or `underpaint` for the candidate groups.
An unset or `neck` group selects the original cap tests.
The replay checks that its measurement hooks preserve all 25 baseline images.
It compares image hashes with the extra measurement render enabled and disabled.
It also checks for page errors, WebGL errors, and six valid samples per signed pose.

Run the profile mesh check separately:

```powershell
node benchmarks/neck-geometry.mjs (Join-Path $env:EMBER_BASELINE_FOLDER 'preview/profiles.mjs') (Join-Path $env:TEMP 'ember-neck-geometry-new.json')
```

The geometry check measures painted mouth and chin triangles.
It does not test visual quality, tracking speed, or live OBS output.

## Validation on this computer

- `node --check benchmarks/neck-seam-replay.cjs`: passed.
- `node --test live2d-work/preview/motion.test.mjs`: 16 passed, including two Cubism Core tests.
- The baseline replay checked 25 poses and the measurement-render controls.
- The replay used headless Chromium with SwiftShader, not the OBS GPU path.
- No live camera, audio, streaming, or human acceptance test was performed in this investigation.
