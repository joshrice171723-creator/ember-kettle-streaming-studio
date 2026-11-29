# Boromar avatar options

Research date: 2026-11-28

## Recommendation

Use the existing Live2D work for the first polished broadcast avatar.
Keep a custom 3D avatar as a later project.
This is the best current bet for visual fidelity and low user effort.
It is not yet a promise of fast completion.
The quality and completeness of the existing rig remain unverified.

Boromar is Ember Kettle.
His agreed features are brown hair in a ponytail, a beard, and amber eyes.
His outfit includes a burgundy waistcoat and a silver chain with an orange pendant.
The existing painted views already define that appearance.
The 3D route requires someone to recreate it as a model.

The requested Burnt Peanut-style face inset is possible in principle.
It uses real camera features, which gives a different look from painted eyes and lips.
It also introduces a significant Snap platform question for an OBS broadcast.
We have not established that Snap permits the proposed use.

## What exists today

- Five painted views provide the front, left and right 45-degree, and left and right 90-degree references.
- The front references include expressions.
- Layered PSD files and editable Cubism project files exist under `live2d-work/build`.
- Runtime `.moc3` and `.model3.json` files also exist under `live2d-work/runtime/Ember Kettle`.
- A file's presence does not prove that tracking, deformations, expressions, or export quality work.
- The OBS renderer loads the exported Cubism model for the front view.
  PixiJS combines its head and body with the painted side views during turns.
- No Boromar 3D character mesh has been identified in the project.
- OBS Studio 32.2.1 is present.
- Registry and common-directory checks did not find Lens Studio or Streamer.bot.
  Streamer.bot can also run from a portable folder, so this is not proof of absence everywhere.
- Blender 5.2 is installed at `C:/Program Files/Blender Foundation/Blender 5.2/blender.exe`.
  Windows file metadata identifies the executable as Blender 5.2.
  No Blender launch, Boromar project, or 3D render was tested.

The local handoff README describes an earlier state.
The files listed above supersede its statement that no layered work exists.
Neither the existing runtime files nor that README establish a finished avatar.

## Route comparison

| Question | Existing Live2D | New 3D model and Lens |
| --- | --- | --- |
| Match Boromar | Starts from the actual painted character. | A modeler must recreate the face, hair, beard, clothes, and pendant. |
| Face | Painted eyes and mouth can track through an appropriate rig. | Face Inset can use the operator's actual eyes and mouth. Matching amber eyes requires additional design and testing. |
| Turning | Convincing limited turns depend on the rig and drawn coverage. The five references do not automatically create a 360-degree rig. | A completed 3D model can be viewed around its geometry. Face tracking will not necessarily follow a full 360-degree physical turn. |
| Clothes and props | Start with fitted 2D layers or pinned items. Side views and occlusion need hand work. | Build and fit separate meshes. Hats and head accessories can follow a head binding; clothing and staff need their own fitting and motion design. |
| Magic | Use modest animated overlays or attached items first. Exact hand and staff occlusion needs extra work. | Particles can be placed in 3D, subject to host support and the PC's measured capacity. |
| First broadcast | Existing artwork and exports reduce the unknown work. Rig quality remains unknown. | Requires character modeling, texturing, fitting, Lens setup, a supported host, and platform clearance. |
| User effort | Visual review, camera calibration, and acceptance checks remain necessary. | The same reviews are needed, plus possible Snap account ownership and platform decisions. |

Live2D preserves source illustration while its parameters control movement.
The existing `.moc3` is an application export, not proof of successful motion.
The matching `.model3.json` links runtime assets.
[Live2D explains the model format and export files.](https://docs.live2d.com/en/cubism-editor-manual/export-moc3-motion3-files/)

For 3D, Snap documents [head-bound 3D objects](https://docs.lensstudio.com/develop/capabilities/ar/face/head-attached-3d-objects) and [Face Inset](https://docs.lensstudio.com/develop/capabilities/ar/face/face-inset).
Both pages list Camera Kit Web support for those features.
This does not validate a complete Boromar Lens or a broadcast host.
Face Inset uses features from the camera image.
The resulting eyes and mouth may expose parts of the operator's face.

## Reference videos and limits

[Michael Feyrer Jr.'s tutorial](https://www.youtube.com/watch?v=wWLAkoOfu7w) describes head binding at 06:36 and face insets at 07:31.
It covers web publication at 13:37, clothing fitting at 15:13, and weight painting at 19:02.
It covers nested OBS scenes at 25:44, camera and chroma at 26:41, and Streamer.bot at 29:11.

[BuiltByMoebs' tutorial](https://www.youtube.com/watch?v=KRdfKlO2s1g) covers Lens Studio at 00:44 and scripting at 02:36.
It covers AutoHotkey at 12:42 and Streamer.bot at 14:57.
These tutorials demonstrate ways to reconstruct a similar style.
They do not establish the original creator's private toolchain.
The referenced interview did not provide usable public captions in this research pass.

## The Snap host is a decision gate

Lens Studio creates a Lens. It is not, by itself, a proven broadcast output path.
The older standalone Snap Camera app is [no longer available](https://help.snapchat.com/hc/en-gb/articles/7012304217876-Snap-Camera).
Do not assume an older tutorial's virtual camera still exists.

Two browser paths need separate checks.
One publishes a compatible Lens for use in Snapchat for Web.
The other builds an independent Camera Kit Web host and captures it in OBS.
The tutorial includes a web publication chapter.
Check its specific host and current behavior before applying it here.
The chapter does not prove that either path works for this PC or this Lens.

Snap says [Lenses can be used in Snapchat for Web](https://help.snapchat.com/hc/en-gb/articles/7012304217876-Snap-Camera).
Its older [Lens Studio publishing instructions](https://developers.snap.com/lens-studio/4.55.1/references/guides/publishing/configuring/configuring-project-info) describe enabling web compatibility.
Confirm current publication, account access, discovery, visibility, capture, and control behavior before relying on that route.
We have not tested a published Boromar Lens there.
Do not automatically apply the independent Camera Kit app restriction below to Snapchat for Web itself.
Check the terms for the chosen product and intended stream.

Snap also uses the name [Web Lenses](https://developers.snap.com/web-lenses/home) for a separate beta product.
That product currently cannot use the camera or microphone.
Do not confuse it with a camera-enabled Lens published for Snapchat for Web.

For an independent Camera Kit Web host, [Camera Kit setup](https://docs.lensstudio.com/get-started/camera-kit) requires an organization, app credentials, SDK integration, and a Lens upload.
Snap's [account instructions](https://docs.lensstudio.com/get-started/set-up/setting-up-accounts) say a client should own the organization.
An agent can prepare the integration, but it cannot remove that ownership step.

There is a more important issue than setup time for a custom Camera Kit integration.
Snap's [product imitation guidelines](https://developers.snap.com/snap-kit/app-review/brand-guidelines) say some uses generally require express permission.
Their examples include apps designed primarily to capture Lens media for sharing on other platforms.
An OBS broadcast from that custom host may fall within that example.
That is an inference, not a determination from Snap.
Obtain Snap's answer for the intended streaming use before depending on this path.

Snap says its staging token adds a watermark and has lower rate limits.
Production release requires review, which Snap says typically takes 10–15 business days.
Actual timing and acceptance can vary.
[Snap's release guide](https://developers.snap.com/camera-kit/app-review/release-app) gives those limits.
A Lens Folder draft may speed Lens availability, but it does not remove host approval or usage restrictions.
[Snap's upload guide](https://docs.lensstudio.com/develop/camera-kit/ar-content/upload-lenses) describes the draft option.

## Controls and effects

For the first Live2D setup, use this candidate flow:

`camera -> face tracker -> Boromar Live2D model -> OBS avatar scene -> game scene`

This is a proposed Live2D path.
The current layered PIXI renderer is another available starting point.
Compare its actual appearance and performance before replacing it.

Add a manual key or a permitted stream event only after the basic scene works:

`key or event -> Streamer.bot action -> VTube Studio expression/item hotkey -> OBS composition`

Streamer.bot documents a [VTube Studio hotkey action](https://docs.streamer.bot/api/sub-actions/integrations/vtube-studio/trigger-hotkey).
VTube Studio supports [expressions, item scenes, and keyboard hotkeys](https://github.com/DenchiSoft/VTubeStudio/wiki/VTS-Model-Settings).
Fitted items still require artwork and testing at the model's actual angles.
Start with a waistcoat, one hat, a staff, and one short fire effect.
Add armor, lightning, and smoke after those controls work reliably.
Use restrained 2D overlays first; they are not equivalent to fully occluded 3D particles.
Add event cooldowns and a manual reset to prevent repeated effects from obscuring play.

For the possible 3D route, the conceptual flow is:

`camera -> compatible Lens host -> OBS window capture -> game scene`

`key or event -> Streamer.bot -> tested host control -> Lens outfit or effect`

Streamer.bot supports [keyboard triggers and simulated keystrokes](https://docs.streamer.bot/guide/core/hotkeys).
AutoHotkey is optional if a specific missing keystroke or focus behavior requires it.
No universal Lens hotkey interface has been verified here.
Snap's [Remote API](https://www.developers.snap.com/camera-kit/integrate-sdk/web/guides/remote-api) requires the Lens to initiate requests.
The host can respond immediately or hold a request until data is available.
Do not describe that interface as an unrestricted host push to a Lens.
The input, acknowledgement, reset, and missed-event behavior need an actual integration test.

OBS [Window Capture](https://obsproject.com/kb/window-capture-sources) can select a host window.
The exact host, transparency, chroma, and capture behavior still need testing.
OBS [Virtual Camera](https://obsproject.com/kb/virtual-camera-guide) sends an OBS scene to another webcam-capable app.
It does not replace the Lens host or independently render a Lens.

Snap documents smoke examples and particle controls.
It lists Camera Kit Web support for its particle system as partial.
Feature-level tests are necessary for fire, lightning, smoke, and their materials.
[Snap's particle documentation](https://docs.lensstudio.com/develop/foundation/graphics-materials-and-particles/gpu-particles/overview) describes those limits.

## Cost, time, and user effort

These are planning ranges, not quotes or measured delivery times.
They assume an experienced artist or rigger and available working tools.
No agent has demonstrated that it can complete the artistic work to the required quality.

- Inspect the current Live2D rig and runtime: roughly 30–90 minutes.
- If the rig is mostly complete, a basic tracked proof might take 2–8 working hours.
- If the rig needs major repair or creation, a polished first version may take 20–60 or more hours.
- A custom 3D character, fitted props, face inset, and tested host could take 60–160 or more hours.
- Advanced outfits, close-up polishing, host issues, and revisions can increase either range.
- Camera Kit permission and review add calendar time that work-hour estimates cannot predict.

For Live2D, plan at least one short visual review and one camera-calibration session.
More reviews may be needed to approve the face, movement, and outfit.
The user can delegate preparation, rigging, and test setup.
Visual acceptance and any required account ownership remain user decisions.

Blender is free and open source; its license permits commercial use of artwork.
[Blender's license page](https://www.blender.org/about/license/) explains those terms.
Snap describes [Lens Studio as free](https://developers.snap.com/camera-kit/ar-content/build-lenses).
That does not establish free commercial hosting or approval for this use.
Cubism FREE has feature limits, and a complex project may need PRO.
[Live2D's comparison](https://www.live2d.com/en/cubism/comparison/) explains its limits.
VTube Studio can be tried free, with a webcam watermark.
Its developer says commercial streaming requires a paid version for the relevant license.
[The VTube Studio FAQ](https://github.com/DenchiSoft/VTubeStudio/wiki/FAQ) gives the current conditions.
Artist fees, paid assets, software pricing, and any Snap arrangement remain unquoted.
Confirm rights for any purchased model, texture, sound, or effect.

## PC fit and performance limits

The PC has Windows 11 Home 64-bit, an i7-1165G7, 15.7 GiB RAM, and Intel Iris Xe graphics.
The checked driver reports OpenGL 4.6 and both required Blender OpenGL extensions.
See the local [driver capability record](3d-driver.json).
The system had about 31.7 GiB free storage when checked.
These checks do not measure available graphics memory or rendering speed.

[Blender's requirements](https://www.blender.org/download/requirements/) specify four CPU cores, 8 GB RAM, and OpenGL 4.3 or newer.
They also list 2 GB VRAM and the two checked OpenGL extensions.
This PC passes several visible checks, but the VRAM requirement remains unverified.
[Lens Studio 5.25.1 requirements](https://ar.snap.com/download/v5-25-1) list Windows 11 and 8 GB RAM.
Minimum specifications do not prove that either tool runs smoothly beside OBS and a game.

The original local recordings measured effective rates of about 15.70 and 15.62 frames per second.
They are recordings of the prior setup, not 3D or World of Warcraft benchmarks.
No World of Warcraft benchmark was completed in this research.
The graphics budget for a game, tracking, effects, and encoding is unknown.

## Staged plan and decision gate

1. Inspect the editable Cubism file, exported model, parameters, physics, and atlas.
2. Test the existing export with face tracking and OBS in a local scene.
3. Compare the face, hair, beard, waistcoat, pendant, expressions, and turns against the five views.
4. Repair the smallest set of art and motion issues needed for an acceptable first broadcast.
5. Add one fitted prop and one brief effect. Test the key and reset.
6. Run the performance comparison below. Ask the user to approve the appearance.
7. Continue Live2D if it meets both gates. Reassess 3D if it cannot meet the desired motion or look.
8. Before a Snap-based 3D build, resolve host permission and account requirements with Snap.

The first review must check actual movement, not just a static screenshot.
If the current rig is unfinished, revise the estimate before promising a delivery date.
Use existing artwork as the model sheet for any later 3D build.
Keep the five views visible during modeling and compare rendered angles against them.
Model a complete head and body before fitting armor, hats, or a staff.
Treat full 360-degree presentation and natural body or hand motion as separate requirements.

## Proposed benchmark

These values are trial targets, not established hardware limits or final design commitments.
Run a local recording on AC power after a warm-up period.
Use the same game location, repeatable movement, OBS encoder settings, and recording duration.
Keep the game and OBS settings identical across each comparison.

1. Record the game and OBS without an avatar for at least 10 minutes.
2. Repeat with the Live2D avatar and face tracking enabled.
3. Repeat with one prop and one effect enabled.
4. If a permitted 3D host becomes available, repeat with its equivalent avatar and effect.
5. Save OBS rendering and encoding skips, output FPS, game FPS, frame-time data, and CPU/GPU load.
6. Review a clap or equivalent sync marker and inspect the recording for stutter and visual defects.
7. Repeat after a longer session if temperatures or performance continue to change.

Start with a 720p, 30 FPS output trial and a 640 x 360, 30 FPS camera trial.
For an early 3D test, try one 1K texture, roughly 10,000–30,000 triangles, and at most 30 active particles.
These numbers are candidate test caps, not guarantees.
Adjust them only after measuring actual appearance and load.

Proposed acceptance targets are stable 30 FPS output and under 1% OBS render and encode skips each.
Also target less than 10% reduction in game FPS from its matched baseline.
Check frame-time spikes and audio sync, not average FPS alone.
These targets need the user's acceptance and may be revised after the baseline.
If the game or output fails, reduce effect cost or choose a simpler avatar scene.
Do not interpret the existing 15 FPS recordings as an avatar performance result.
