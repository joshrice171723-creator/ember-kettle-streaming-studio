# Ember Kettle Live2D Studio

## Use the installed preview

1. Run `Start Ember Kettle.cmd` from the original `live2d-work` folder.
2. Face the camera. Keep both shoulders in view and relax your face.
3. Select **Calibrate neutral pose**. Hold your position until tracking starts.
4. In OBS, select **Ember Kettle Camera Test**.
5. Turn just your head. Then swivel your chair while you look toward the camera.
6. Look up and down during a turn. Speak at your normal volume.
7. Select **WoW + Ember Kettle** for gameplay.
8. Select **Stop camera** when you finish.

The **WoW Stream Studio** desktop shortcut starts the local tracker and opens **Forge live** in OBS. This scene includes Ember and chat.
If OBS already runs, the launcher keeps the selected scene. Select **Forge live** to use the chat layout.

The default calibration maps about 45 degrees of head or chair movement to a full profile.
Use **Tracking** to adjust the two turn ranges independently.
Use **Head & Neck Anchoring** to tune how much the shoulders follow each head axis.
The front rig turn limit controls the Cubism front view. Full profile turns use their own artwork.
Use **Turn center compensation** to shift the head over the collar during a turn.
The webcam measures lip opening and shape. **Microphone assist** supports opening during speech and takes over during tracking loss.
When the camera sees closed lips, Ember closes his mouth even while the microphone detects sound.
The assist uses the Windows default microphone. Use the meter to set **Lip sync gain** and **Microphone noise gate**.
Camera and microphone processing stay on this computer. The controls show camera, landmark, and image-motion update rates separately.

Use **Expressions** to change the four shortcuts. The default shortcuts use Alt + Shift + F7 through F10.
Use **Framing and OBS output** to set a close-up, bust, or half-body shot.
Use **Model and settings** to import a model folder or reload the current model.
Select **Use Ember rig** to return to the installed profile views.
Use **Export settings** to back up framing, calibration settings, and shortcuts.

## Boromar 360 Studio

In OBS, open the **chibi** collection and select **Boromar 360 Studio**.
The browser source **Boromar 360** loads the full 3D model and receives the existing camera calibration.
Open [the local model viewer](http://127.0.0.1:17848/) to rotate or zoom the model.
The illustrated avatar uses the separate **Boromar 3D Studio** scene.

### Boromar Layer Studio

Select **Boromar Layer Studio** in the **chibi** collection to use the 100-layer front rig.
Its transparent browser source loads `http://127.0.0.1:17848/layers/?output` and uses the existing camera calibration.
The rig tracks the head, torso, arms, gaze, eyelids, eyebrows, and mouth.
After editing the aligned PNGs, run `python tools/build-layer-rig.py "<layer export folder>"` from this directory.
The builder reads `layers.json` and the `PNG` folder. Refresh the browser source after rebuilding.

| Path from this folder | Purpose |
| --- | --- |
| `preview/figure360/Boromar.glb` | Portable model with embedded textures, arm joints, and facial shapes. |
| `preview/figure360/pose.mjs` | Maps camera input to the head, body, arms, eyes, and mouth. |
| `preview/figure360/server.mjs` | Serves the model on port 17848 and relays tracking from port 17838. |
| `tools/figure360/build.py` | Rebuilds the model with Python, NumPy, Pillow, and OpenCV. |

## Model files

| File or folder | Use |
| --- | --- |
| `build/Ember Kettle.cmo3` | Edit the rig in Live2D Cubism 5.3. |
| `build/Ember Kettle - Side Profiles.cmo3` | Edit the original rig and eight imported profile ArtMeshes. |
| `build/Ember Kettle - side profile layers.psd` | Edit the separate head and body layers for the four new views. |
| `build/Ember Kettle - Cubism source.psd` | Edit the 35 artwork layers. |
| `build/Ember Kettle - Cubism import.psd` | Import the artwork with the layer order used by Cubism 5.3.00. |
| `runtime/Ember Kettle` | Import the Cubism 4.2 export into VTube Studio. Keep its files together. |
| `art` | View the front artwork and four side and three-quarter views. |
| `tools/build-turns.cjs` | Register the profile layers and build their textures and PSD. |
| `tools/build-mouth.cjs` | Build the profile speech texture from the painted expressions. |
| `tools/build-art.cjs` | Build the front artwork PSD files. |
| `tools/repair-shirt-atlas.cjs` | Remove the shirt skin band from the recorded rig atlas. |

The OBS Browser Source uses `http://127.0.0.1:17838/?output`.
The alternate URL `http://127.0.0.1:17838/?stream=1&chroma` uses a green background.
The launcher starts the local server, opens the controls, and starts the camera.
The OBS viewer uses the exported Cubism model for the front view. It rigs the additional views at runtime.
The Cubism copy contains the profile ArtMeshes for editing. The OBS viewer supplies their tracking and transitions.
The viewer shapes the lips, jaw, and eyes. It also connects the upper neck to the collar during turns.
The current profile textures and editable profile PSD include the painted neck repair. Reimport the PSD for further Cubism authoring.
Use the Parts palette in the Cubism copy to isolate the meshes for each view.
The WoW Forge profile requests 60 FPS at 1280 × 720. Camera updates and rendered frames have separate rates.
The viewer adjusts its drawing resolution to the avatar size in the selected OBS scene.

## Update the shirt in Cubism

The runtime atlas and both Cubism PSD files have the shirt skin band removed.
The `.cmo3` projects were not updated and can still contain the earlier shirt artwork.
Before a new export, reimport the corrected PSD into each project you edit.

1. Open a copy of `build/Ember Kettle.cmo3` in Cubism.
2. Find the source PSD linked to `Shirt_and_Waistcoat` in the Project palette.
3. Drag `build/Ember Kettle - Cubism import.psd` into the model view.
4. Select the open model in **Model Settings**.
5. In **Re-import Settings**, select the existing front PSD that contains the shirt.
6. Check that `Shirt_and_Waistcoat` uses the corrected layer in the Project palette.
7. Inspect the texture atlas and both profile turns before exporting the model.
8. Repeat the process for a copy of `build/Ember Kettle - Side Profiles.cmo3`.

The side-profile project has separate profile artwork. Do not replace that source with the front PSD.
See [Live2D's PSD reimport instructions](https://docs.live2d.com/en/cubism-editor-manual/psd-re-import/).
This reimport has not been tested in Cubism for these projects.

## Verification and remaining work

- Run `node --test preview/motion.test.mjs` from `live2d-work` to check tracking, profile weights, expressions, and the front rig.
- From the original workspace, run `node benchmarks/rig-replay.mjs` to compare mouth closures, blinks, and rig motion.
- Open `http://127.0.0.1:17838/performance` to inspect recent frame times while the OBS avatar source is visible.
- The model loader supports exports compatible with the installed Cubism Core. Export in Cubism 4.2 format for the installed viewer.
- Test real head motion, chair motion, and speech together in OBS before your first stream.
- VTube Studio requires a separate check of the standalone Cubism export.

## References

- [Live2D face motion and deformers](https://docs.live2d.com/en/cubism-editor-manual/face-auto-edit/)
- [Live2D standard parameters](https://docs.live2d.com/en/cubism-editor-manual/standard-parameter-list/)
- [VTube Studio model loading and setup](https://github.com/DenchiSoft/VTubeStudio/wiki/Loading-your-own-Models)
- [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)
