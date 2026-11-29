# Live avatar clip baseline

The source is `2026-11-29 03-27-03.mkv` in the user's WoW Broadcast videos folder.
Its SHA-256 is `8b886c4dd7513d328c62b8f016c1fedf09638f411dcc83f7730b91e7af99be27`.
The clip is 26.43 seconds at 1280 by 720, with a 60 fps video stream.
The source video and audio are not included in this repository.

The review sampled the clip at three images per second.
It also sampled 18 images at 60 fps around 12.64 to 12.94 seconds.
The cropped avatar samples are in `transition-60fps.png`.
Read them from left to right, then top to bottom.

Three adjacent 60 fps samples show a detached hair fragment and stretched neck.
The artifact appears during a rapid change from a front pose toward a profile pose.
The sample times are approximate and depend on decoding and frame selection.
The reviewed images show the avatar but do not show the user's face.
They cannot establish the physical head angle or tracking delay.

The clip does not establish whether the front mesh or the transition wipe caused the artifact.
Test both mechanisms before changing the rig.
The earlier neck weight and registration experiments are in `../neck-seam-20261129/`.

## Front up-and-tilt check

The `front-poses` folder contains 15 held-pose renders and their input report.
They cover a front view and 20-degree turns with upward pitch and both tilt directions.
The requested 28-degree pitch is soft-clamped to about 23.84 degrees by the renderer.
The front head opacity was 1 in each of these renders, so no head-view wipe was active.
These held poses did not reproduce the detached hair fragment from the clip.

`front-geometry.json` reports zero inverted triangles across those 15 front-head samples.
It counts all triangles, including transparent or masked ones.
The sampled lower-face length ratios range from 1.00 to 1.06.
The sampled lip and chin points are nearest mesh vertices, not verified anatomical landmarks.
These results do not rule out other poses or a motion-only defect.
They do not prove that the clip's artifact came from the front mesh.

## Transition wipe check

`wipe-before.png` shows 25 held poses without diagnostic marks.
`wipe-line.png` shows the same poses with the head transition line in red.
The line crosses the visible face in several turn and tilt poses.
This supports checking the transition wipe as a cause of the split face.
It does not establish the cause of the recorded hair fragment.
The diagnostic line does not change the production renderer.
`wipe-report.json` records the pose inputs and source file hashes.
Run `benchmarks/neck-seam-replay.cjs` with `EMBER_SEAM_GROUP=wipe` to repeat this check.

`front-geometry.mjs` measures the poses in `front-poses/report.json`.
It requires the locally installed Cubism Core and this project's runtime model.
The input poses are in `../front-up-roll-poses.json`.

The current profile `followYaw` and `followPitch` values drive hair and pendant follow-through.
The profile's primary head angle uses the current pose directly.
Changing the 120 ms follow-through would therefore also change secondary motion.

The shoulder worker already uses a 150 or 300 ms target interval.
Measure face and shoulder behavior before reducing that rate further.
The reported `trackingFps` is an inference-loop rate, not proof that a face was detected.

This clip was recorded before the temporary dense-mesh test was enabled.

## Live body offset reported during the dense test

The user reported that the body appeared angled while they faced the camera.
A later status sample showed face calibration active and shoulder detection inactive.
That sample reported body X, Y, and Z values of about -6.24, -6.04, and +5.61.
No camera image or measured physical pose was captured with that sample.
The sample alone cannot establish why the body was angled.

The camera status marks shoulders inactive after 450 ms without a result.
The pose can retain a fading shoulder contribution for up to 890 ms.
The body-follow calculation can also add a contribution from the head angle.
Test calibration, stale shoulder results, and head-follow behavior separately.
Preserve chair-swivel tracking when correcting the offset.

The user reported that the dense test felt worse.
The test changes profile mesh density; it does not intentionally change tracking parameters.
Compare the standard and dense modes under the same live conditions before assigning a cause.

The user then held a forward-facing pose for a tracking-center reset.
Before the reset, a live sample showed shoulder detection active and body X at -10.00.
After the reset, a live sample showed shoulder detection active and body X at -0.13.
The user reported that the body looked better after the reset.
This supports a calibration offset, but it does not establish why the offset occurred.
It does not prove shoulder tracking will stay stable during a stream.
