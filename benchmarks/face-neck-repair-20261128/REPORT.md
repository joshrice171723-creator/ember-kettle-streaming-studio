# Eye and shirt repair evidence

The comparison images show the recorded baseline on the left and the repair on the right.
The camera was off. The renderer used fixed synthetic poses.
The preserved baseline rig is `Rig-before-recorded-baseline-20261128` in the local Live2D folder.
The recorded videos show the symptoms. They do not establish the user's exact gaze or pose.

## Eyes

[Upward gaze with a 25-degree nod](eyes-up-pitch-before-after.png) shows more iris after the repair.
Two fixed eye regions contain 31 and 29 amber-like pixels before the repair.
The same regions contain 47 and 44 after the repair.
These counts use a color threshold. They are not a measure of tracking accuracy.

The front deformer reduces vertical iris, pupil, and highlight travel together.
The real Cubism mesh test checks gaze direction, blinks, and lip geometry.
The closed-eye comparison is unchanged. Three matched lip regions were byte-identical for the eye change.
The focused gaze and head-tracking tests both passed.
The command was `node --test --test-name-pattern 'vertical gaze|head tracking limits' motion.test.mjs`.

## Shirt band

The `Shirt_and_Waistcoat` drawable contained an isolated skin band above the collar.
The band remains when the front neck is hidden. It disappears when the shirt is hidden.
[Right profile](nape-right-before-after.png) and [left profile](nape-left-before-after.png) show the repair.
At +90 degrees turn and +28 degrees pitch, the fixed nape region changed from 100 to 18 skin-like pixels.
At -90 degrees turn and +28 degrees pitch, the equivalent region changed from 85 to 14.
These counts include adjacent hair or neck pixels. The visible protruding bands are absent in these frames.
[Right shoulder](nape-shoulders-right.png) and [left shoulder](nape-shoulders-left.png) show additional fixed poses.

[Atlas pixels](shirt-atlas-before-after.png) and the [editable PSD layer](shirt-psd-before-after.png) show the removed band.
The atlas patch clears 4,623 alpha pixels. It preserves all other decoded RGBA values.
The fixed neutral frame has 39 pixels with a channel difference greater than 2, at the collar edges.
The fixed lip region has a maximum channel difference of 1.

Each editable PSD patch clears 4,401 alpha pixels in `Shirt_and_Waistcoat`.
The PSD checks preserved canvas size, layer order, layer bounds, and non-target RGBA values.
The isolated artwork rebuild produced 35 layers and no band in the target region.
All other rebuilt layers matched the repaired source PSD byte-for-byte after decoding.

## Hashes and repeatability

| File | Before SHA-256 | After SHA-256 |
| --- | --- | --- |
| Runtime atlas | `6e32538caa918146f7c1bda04d9bca5eca34152669a1b63d796f6440d58a8ae6` | `57a9fb14140876ed05700e34ad9f594bdedef11bb523b3d16dd5535409da3570` |
| Cubism source PSD | `dcee97c6f7fd58db0a2f1cd12a4a086dfc624d343222c056d9e8b065a88493b0` | `c94aaced6a7339596fa6b6a14c8ae6084057742821d87335adfebb2f5244f29b` |
| Cubism import PSD | `e1e5d971814baedac9e51f617ecdccda558fe936dbbc98fb4df724ad792afe5e` | `9ff2aa2a5b390cd9309f83509d262b3fd273b7452cd7544bb9c934b2e3afaa6f` |

The `repair-shirt-atlas.cjs` helper verifies the original hash before patching.
A repeat run reported an existing repair and left the repaired atlas hash unchanged.
The `build-art.cjs` generator now subtracts the neck opening from the shirt mask.

## Cubism source limitation

The two `.cmo3` projects were not changed. They may still contain the earlier shirt image.
The workspace has no verified automated Cubism reimport and validation tool.
Before another export, follow the project README's reimport steps on copies of each project.
Identify the existing front source linked to the shirt. Preserve the separate profile source.
The project-specific reimport has not been tested in Cubism.
