# Ember Kettle repair plan and evidence

## Recorded baseline

The two recordings contain 39.54 seconds of video. Each shows the avatar in OBS.
The original recordings contain no synchronized view of the performer.

| Clip | Frames | Bad | Poor | Recorded FPS | p95 frame interval | Holds ≥100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A, 22:13:22 | 272 | 19 | 57 | 15.70 | 86.93 ms | 5 |
| B, 22:15:12 | 347 | 42 | 65 | 15.62 | 100.55 ms | 18 |
| Both | 619 | 61 | 122 | | | 23 |

Bad or poor frames account for 29.56% of the frames and 28.51% of screen time.
Another 31 frames have an uncertain eye appearance.
The review found none of the graded defects in 405 frames. Smaller defects can escape these checks.
The [grade definitions and evidence](FRAME-GRADE.md) explain the counting limits.

Three of 617 adjacent transitions show a rapid profile reversal. All three occur in clip B.
The image-change screen flagged 130 transitions. A large change can also occur during a clean turn.
The 23 long holds account for 2.809 seconds of screen time.
The [gallery](index.html) shows three distinct original pictures per started second, including both partial seconds.
The [frame table](grades.csv) and [transition table](transitions.csv) retain the frame numbers.
An [independent verification](gallery-and-pose-verification.md) checked every sampled pixel against the original videos.

## Defects and likely causes

Frame numbers start at zero. Several defects can affect the same frame.

| Confirmed feature | A frames | B frames |
| --- | ---: | ---: |
| Extra cuff | 13 | 40 |
| Extra pocket square | 0 | 4 |
| Split face | 6 | 2 |
| Exposed skin strip | 73 | 95 |

| What the recording shows | What the evidence establishes | Repair or measurement |
| --- | --- | --- |
| Extra blue cuff during torso rotation, including A198 and B17 | Two painted body views can expose different sleeve positions. The extra cuff is visible in the recording. | Inspect each body layer independently. Register corresponding edges. Inspect both turns and opposing head angles. |
| Two white pocket squares, including B242 | An isolated body sweep reproduces the defect. Painted landmarks occupy different positions during the blend. | Register the pocket on both views. Require one square while turning in either direction. |
| Split nose or facial contour at B266–267 | An intermediate head pose reproduces separated contours. Static end views alone miss the defect. | Check opacity and landmark alignment across intermediate turns. Test pitch, roll, blink, and open mouth together. |
| Small skin-colored strip between the ponytail and collar | Only the front shirt reproduces the strip in the isolated body test. Its upper edge contains near-opaque skin pixels. | Correct the exposed shirt edge. Check side views, neutral, and the open collar before release. |
| Pale, nearly pupil-free eyes, including B139 | A controlled upward gaze reproduces loss of visible iris area. Recorded gaze intent is unknown. | Reduce excessive vertical iris travel. Check the iris, pupil, and highlight together. Compare closed lids pixel by pixel. |
| Shoulder outline cuts inward, including B51 | The recording shows an abrupt outline. A recorded frame contains no source mesh or pose values. | Compare both body silhouettes at the same yaw. Inspect the jacket hem at opposing head and body angles. |
| Rapid front/profile alternation at B221–224 | Three changes occur at 14.154, 14.237, and 14.299 seconds. The recordings contain no tracking parameters. | Test timestamp ordering and dropouts. Capture raw pose and displayed pose together for further attribution. |
| Held mouth shape during part of clip B | The rendered mouth changes little during some intervals. Quiet audio and missing performer images limit interpretation. | Use independently labelled lip closures and speech onset. Recheck visual closure, quiet speech, and audio fallback. |
| Hair, neck, and coat can look flat during strong turns | A 2D transition exposes differences between independently painted views. Cursor overlap affects some samples. | Inspect original pixels at fixed poses. Check hair roots, collar edge, jaw overlap, and necklace attachment. |
| Visible motion advances in large time steps | The supplied recordings average under 16 distinct frames per second. The longest holds are 200.0 and 155.6 ms. | Measure camera input, inference, browser submission, OBS render loss, and encoded output separately. |

## Numbered work

Steps 1–24 preserve the [original work plan and earlier measurements](../scorecard.md).
Use that scorecard for the revision and limitations of each earlier test.
Steps 25 onward apply the two original recordings to this repair.

1. Preserve the model, renderer, settings, and distribution ZIP. The frozen pre-repair runtime is available on the studio PC.
2. Use identical controls and simulation times for each before-and-after render.
3. Compare Ember and a known Cubism model using their supported parameters.
4. Measure camera read, tracking, motion delivery, frame submission, and encoded output separately.
5. Record delivered camera formats and distinct input frames. Identify the camera exposure limits.
6. Target 30 fresh camera updates per second. The earlier camera checks achieved about 15.
7. Keep fresh visual lip closures during speech. Use microphone assistance when the camera loses the mouth.
8. Score quiet openings, closed lips, and blinks against independently labelled video.
9. Check closed, wide, round, and open mouth shapes at front and turned angles.
10. Register the front, quarter, and side views using corresponding face and clothing landmarks.
11. Keep the jaw above the collar. Check mouth-to-chin distance and inverted skin triangles.
12. Test shoulders, blinking, gaze, breathing, hair, and pendant movement independently.
13. Repeat a known mouth and blink sequence. Count misses, false openings, and independent eyelid closures.
14. Render each user-marked turn with identical controls at close range and gameplay size.
15. Measure software delay separately. Physical motion-to-display delay needs an external timing reference.
16. Measure recorded flash and beep alignment. Stream end times alone cannot measure lip sync.
17. Compare two matched ten-minute WoW runs with the avatar enabled and disabled. Gameplay measurement remains pending.
18. Run the targeted regression tests. Verify the installed source and package against the tested files.
19. Record output frame intervals and count stalls. Include scene, duration, resolution, and tracking state.
20. Measure held-pose jitter, slow turns, and reversal settling at 15 Hz and 30 Hz.
21. Interrupt tracking. Check the maximum jump, reacquisition time, and calibration behavior.
22. Sweep intermediate head and torso angles. Inspect isolated contours and adjacent frames.
23. Measure the drawing resolution for the close view and gameplay scene.
24. Inspect the rendered result at the actual overlay size and in close-up.
25. **Complete.** Decode all 619 original frames. Extract three distinct pictures per started second.
26. **Complete.** Verify all 123 PNGs against independently decoded original pixels. Check every gallery link.
27. **Complete.** Grade frames and transitions separately. Record uncertain cases, display time, and defect episodes.
28. **Complete.** Reproduce intermediate body and face defects with the camera off. Record the controls.
29. **Partial.** The pocket and cuff repairs passed. A split nose or lip outline remains visible during some intermediate turns.
30. **Complete for tested poses.** The iris stays visible during upward gaze. The shirt repair removes the protruding neck strip.
31. **Investigated.** Stale-input tests passed. The original videos do not supply the signals needed to explain the three reversals.
32. **Verified for the first test build.** All 16 JavaScript tests passed. The Python capture test passed. Six JavaScript modules passed TypeScript checks.
33. **Verified for the first test build.** OBS loaded viewer `96df9a245233`. Its camera and microphone reported ready.

## Calibration and acceptance

The installed starting values are 45° head range, 45° chair range, smoothing 0.45, and lip gain 1.0.
The microphone gate is −48 dB. Mirror and microphone are enabled. Independent blinks are enabled.
The default torso ratios are 30% on each axis. Front head limits are 24° on X and Y.
The default turn center compensation is 0 px. These values describe the baseline.

Use the [acceptance table](PROTOCOL.md) for structural, timing, and audio gates.
Any improvement from a controlled pose applies only to that test.
Measuring a new real-world defect rate requires a new recording with the repaired avatar.

## Release decisions

1. Register the quarter and side pocket landmarks separately for each turn direction.
   At −70° body yaw, the matched test went from two pocket squares to one.
2. Start the incoming quarter body at the current front shoulder tilt.
   Blend into its painted roll as the quarter view gains weight.
   The two opposing poses went from 290 and 177 detached cuff pixels to zero.
   Peak body image change per degree fell from 5.962 to 5.040 left and 6.053 to 5.914 right.
   The sampled chest gained zero transparent pixels. [Body measurements](../recorded-turn-repair-20261128-final-comparison.json)
3. Limit vertical iris, pupil, and highlight movement together.
   At +25° pitch and full upward gaze, the two fixed eye regions went from 31/29 to 47/44 amber pixels.
   The fully closed-eye images matched. [Eye and shirt evidence](../face-neck-repair-20261128/REPORT.md)
4. Remove the exposed skin strip from the shirt atlas and both editable PSDs.
   The patch changes 4,623 atlas alpha pixels and 4,401 target pixels in each PSD.
   At +28° pitch, the profile test regions went from 100 to 18 and 85 to 14 skin-colored pixels.
   Both matched images lose the protrusion. Data outside the target artwork and the original PSD layer order were preserved.
5. Keep the existing head transition for this release.
   A widened face transition increased peak one-degree image change from 6.635 to 7.074 left and 6.516 to 7.017 right.
   The tested alternatives did not reliably clear the split outline across the sweep.
   [Head sweep](../recorded-turn-repair-20261128-head-sweep-comparison.json) · [Fine angle measurements](../recorded-turn-repair-20261128-fine-comparison.json)
6. Keep the measured camera, microphone, and anchoring settings.
   Both versions closed the mouth 20/20 times in the controlled speech test.
   The repaired version detected 40/40 independent blinks and made zero false openings in 600 silent frames.
   [Mouth and blink replay](repaired-rig-replay.json)
7. Include the front atlas and native model files in the viewer revision.
   An artwork update can now trigger a revision change when the front texture changes by itself.
8. Keep the repaired runtime atlas for OBS. The two editable Cubism projects still contain their prior PSD imports.
   Reimport the matching corrected PSD before a future native export. [Cubism reimport instructions](../../live2d-work/README.md)

## Installed OBS test build

The [first test release](https://github.com/joshrice171723-creator/ember-kettle-streaming-studio/releases/tag/obs-test-2026-11-28) includes the verified package and the frozen pre-repair package.
The build verified all 64 extracted files. Its ZIP SHA-256 is `47806c63c63341bbc318fe12518c554262b7ebeac091c9bd225de8bc0e074f64`.

Computer Use refreshed the browser source. The avatar appeared in the maximized Camera Test window.
OBS reported one 800 × 920 avatar source. The first 20.9-second sample averaged 11.48 browser frames/s.
The next 25.9-second sample averaged 13.37. Tracking detected a face in 10 of 16 polls during that sample.
The camera and microphone reported ready. Calibration completed. The tracking settings matched the pre-update values.
These browser measurements fall below the 30 FPS target. Camera input, browser output, OBS output, and game FPS use separate clocks.
[Installation](installed-release.json) · [First sample](installed-camera-test.json) · [Second sample](installed-camera-warm.json)

## Follow-up for the long nose

At intermediate turns, the quarter-view warp pulled the nose tip outward while moving the upper lip inward.
The repair measures this extra horizontal distance separately on each side.
It retracts a small area around the tip during the transition. It releases before the painted quarter view.

| Control | Before | Repaired | Painted quarter view |
| --- | ---: | ---: | ---: |
| −33° yaw, tip ahead of upper lip | 50.59 px | 32.03 px | 33.34 px at −45° |
| +33° yaw, tip ahead of upper lip | 51.35 px | 32.51 px | 33.83 px at +45° |

Neutral, ±45°, and ±90° pictures matched their original pixels. The body crops also matched.
Lip landmarks moved at most 0.36 px at ±33°. Bridge landmarks moved about 0.07 px.
The sampled solid face regions gained zero translucent pixels.
Peak one-degree image change rose from 6.630 to 6.705 left and from 6.497 to 6.744 right.
The nose repair addresses length. A seam or small notch under the tip can still appear near 34°.
[Matched images](../nose-repair-20261129-comparison.png) · [Measurements](../nose-repair-20261129-report.json)

The 16 motion tests and TypeScript checks passed on this build.
All 64 extracted package files matched their sources. The ZIP SHA-256 is `6a6920c0c504de138ed2d71c87d51d5e7e064ffe63152a40f7f39eedabaf54f9`.
After the OBS refresh, one 800 × 920 source reported viewer `d619a610bc72`.
It averaged 11.99 browser frames/s over 20.84 seconds. None of the 13 camera polls detected a face during that interval.
The camera and microphone were ready. Physical tracking and game frame rate need separate live measurements.
[Installed source](../nose-repair-20261129-install.json) · [OBS sample](../nose-repair-20261129-obs.json) · [Verified release](https://github.com/joshrice171723-creator/ember-kettle-streaming-studio/releases/tag/obs-test-2026-11-29)
