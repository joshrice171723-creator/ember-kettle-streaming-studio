# Ember Kettle avatar checks

This scorecard follows the 24 steps for the installed Windows OBS avatar. Each result names its input and measurement.
The 95th percentile, or p95, describes the time that 95% of samples meet. Counts and frame rates are measured independently.

| Step | Check | Evidence and result |
| --- | --- | --- |
| 1 | Preserve the working setup | The dated local backup contains the previous preview, model, editor projects, settings, and distribution ZIP. |
| 2 | Repeat identical input | The rig replay sends the same timed controls to both versions. The image replay holds breathing and hair motion constant for pose comparisons. |
| 3 | Compare an official Cubism model | Ember and Hiyori both responded in all 13 geometry scenarios. Each uses its own parameter ranges. |
| 4 | Measure each stage | The capture worker timestamps image reads, landmark inference, optical flow, and shoulder inference. The OBS viewer measures delivery and frame submission. |
| 5 | Check camera formats and tracking cost | Five capture configurations delivered about 15 distinct images per second. The exposure control rejected manual changes. |
| 6 | Reach 30 fresh updates per second | The camera missed this target. In a quieter 16-frame test, full landmark inference took 47.2 ms median and 79.6 ms p95. The target was 50 ms p95. |
| 7 | Preserve closures during voice | With fresh visual evidence of closed lips, audio assistance now preserves closure. The microphone still opens the mouth during camera loss. |
| 8 | Test normal speech and quiet openings | On one public clip, the closed-window peak fell from 0.322 to 0.091. A subtle opening reached at least 0.398. All four labelled blinks registered movement, and three reached full closure. The same clip informed tuning. |
| 9 | Draw distinct speech shapes | The web rig uses the original painted lips, mouth interior, teeth, and tongue. A matched wide and round vowel pair moved 841 frontal vertices. |
| 10 | Register the views | Corresponding head and body features now move between front, three-quarter, and profile artwork. The viewer composites each completed surface before revealing the next. |
| 11 | Keep the head seated | The collar now acts on the skin below the jaw. Eight probes found 218 inverted lower-face triangles before the jaw repair and zero after. Minimum mouth-to-chin length rose from 16% to 92% of its resting length. |
| 12 | Retain secondary motion | Regression checks exercise eyelids, gaze, brows, shoulders, breathing, hair, and the necklace. The pendant rotates around its chain attachment. |
| 13 | Count repeated events | Generated input produced 20/20 mouth closures, 40/40 independent blinks, and zero false openings in 600 silent frames. The earlier version missed all 20 closures. |
| 14 | Inspect extreme held poses | All six distinct marked inputs were rendered at gameplay size and close range. In the left/down three-quarter view, chin length increased from 13.0 to 54.2 px. Its resting length is 59.2 px. |
| 15 | Measure motion to monitor | The single-worker video replay measured 22 ms median and 54 ms p95 from software camera read to frame submission. An external high-speed reference is needed to test the physical targets of 80 ms median and 120 ms p95. |
| 16 | Measure recorded audio offset | The local recording check compares flashes with matching beeps. The target spans 40 ms audio lead to 60 ms audio lag. The full-size x264 recording had two usable pairs. Audio led by 92 ms and 133 ms. |
| 17 | Compare two ten-minute WoW runs | This requires comparable gameplay with the avatar enabled and disabled. The game was closed during this pass. Game FPS and 1% lows remain unmeasured. |
| 18 | Run tests and update the installation | All 15 targeted tests passed. The TypeScript compiler checked the JavaScript tracking, registration, and output-sizing modules with `--noEmit`. The usual **Forge live** scene now shares the tracked OBS source with **Camera Test** and **WoW + Ember Kettle**. |
| 19 | Check output pacing | The final Forge live launch averaged 52.1 FPS over 31.3 seconds. None of 20 camera polls detected a face. Earlier checks averaged 29.3 FPS in Camera Test and 24.5 FPS in the WoW layout. These runs had different loads. |
| 20 | Measure jitter and reversal | At 15 Hz, held yaw error changed from 0.37° to 0.36° RMS. Reversal settling improved from 183 ms to 117 ms. Slow-turn error changed from 0.51° to 0.53°. |
| 21 | Measure recovery from tracking loss | A generated 650 ms loss produced a largest step of 1.44°. The avatar returned within 1° after 67 ms at 15 Hz. Calibration now accepts slowly delivered fresh samples and resets after a genuine two-second gap. |
| 22 | Check intermediate turns | At +32°, the closed, round, and wide mouth poses each show a single face. The largest image change between sampled 0.2° turns fell by 90.3%. For 2° turns, the reduction was 46.1%. |
| 23 | Reduce rendering work | OBS confirmed 800 × 920 drawing pixels in Camera Test and 400 × 460 in the gameplay layout. This reduces drawing pixels by 75%. The two live runs had different system loads. |
| 24 | Compare at viewing size | The paired renders include the 256 × 294 gameplay overlay and a close view. The eight-second movie contains all 480 paired inputs at 60 FPS. |

## Local encoder comparison

Each run used a 1280 × 720, 60 FPS profile and a local flash-and-beep reference. WoW was closed. The installed tracker ran throughout.
The figures below use OBS's final output log. The log includes the time needed to finish writing queued frames.

| Test | Render loss | Encoding loss | Recorded A/V |
| --- | ---: | ---: | --- |
| x264, avatar hidden | 46.1% | 6.0% | Ten pairs. Audio led by 95–198 ms. |
| x264, 256 × 294 avatar | 76.4% | 85.9% | Two pairs. Audio led by 65–170 ms. |
| Intel Quick Sync H.264, 256 × 294 avatar | 22.4% | 97.6% | Zero pairs met the 500 ms matching limit. |

The tested Quick Sync preset used TU4, normal latency, and three B-frames. It reduced render time and increased encoding loss. The installed stream profile keeps x264 and its original 60 FPS setting.
The [matched encoder report](obs-matched-controls.json) contains frame counts, test settings, sampled pixel changes, and audio offsets.

## How to read the checks

Live2D gives diagonal poses their own forms. Its editor lets the rigger correct each corner after generating it. The marked-pose checks exercise combined turns, tilt, and roll. [Live2D diagonal forms](https://docs.live2d.com/en/cubism-editor-manual/synthesize-corners/)

OBS uses GPU time to combine its sources and additional resources to encode each frame. The table reports both losses. Its results apply to these recording settings and workloads. [OBS encoding performance guide](https://obsproject.com/kb/encoding-performance-troubleshooting/)

The timing and motion targets in this report are project acceptance criteria. The replay clock ends when the browser submits a frame. A camera filming both the performer and display would include physical exposure and display delay.

## Evidence

- The [rig replay](rig-replay-results.json) records file hashes, thresholds, counts, and the official comparison model.
- The [face and mouth checks](labelled-face-check.json) include the public video, marked windows, missed detections, and calibration limits.
- The [capture comparison](backend-feasibility-results.json) records inference timing and numerical agreement between detector versions.
- The [motion replay](motion-stability-results.json) records held, reversed, and interrupted turns at 15 Hz and 30 Hz.
- The [jaw geometry test](neck-geometry-results.json) measures triangle orientation and mouth-to-chin length on painted skin in the three-quarter and profile meshes.
- The [close view](turn-marked-closeup.png) and [gameplay-size view](turn-marked-gameplay.png) compare the original and current renderers at the six marked inputs.
- The largest average color change per 0.2° step fell from 18.52 to 1.79 on the 0–255 scale. The remaining peak occurred between 34.2° and 34.4°. Repeated identical poses produced zero change. [Lossless turn measurements](turn-replay-results.json)
- The original rig appears on the left of the movie. The updated rig appears on the right. Both use the same input and simulation time. The 60 FPS file was rendered offline. [Eight-second before-and-after replay](turn-before-after.mp4)
- A close view still shows the shirt edge touching the hair behind the neck in an extreme turn. [Marked poses at close range](turn-marked-closeup.png)
- The final desktop launch opened **Forge live** with one tracked source at 400 × 460. The installed viewer reported revision `c5dec081a3ea`. [Forge live measurements](live-forge-results.json)
- Earlier installed runs detected a face in 15 of 21 Camera Test polls and 12 of 18 WoW-layout polls. WoW was closed. [Camera Test measurements](live-camera-test-results.json) · [WoW layout measurements](live-output-results.json)
- The [single-worker replay](video-output-replay-single-worker.json) accepted all 288 source images and rendered 58.65 frames per second. It displayed about 14.6 distinct camera images per second from a 15 FPS video. With a [second tracker active](video-output-replay-installed-active.json), read-to-submit p95 rose to 166 ms.
- The [local recording](obs-qualification-clean-result.json) measures encoder and rendering loss. Its pixel check confirms that the avatar moved in the recorded output.

The **WoW Stream Studio** desktop shortcut starts the tracker before opening OBS. **Forge live** uses the existing avatar frame beside chat. Its previous setup alternated two images according to microphone activity.

After the Forge live test, OBS returned to **Ember Kettle Camera Test** at 800 × 920. The local camera and microphone both reported ready.

The web viewer supplies the profile transitions and speech shaping in OBS. The standalone Cubism export still has two mouth-opening keys and zero native mouth-form keys.

The distribution ZIP passed an extraction check. All 60 files matched their workspace copies by SHA-256. [Verified Live2D package](../live2d-work/Ember%20Kettle%20Live2D.zip)
