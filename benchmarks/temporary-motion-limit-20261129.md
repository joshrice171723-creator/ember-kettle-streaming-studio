# Temporary motion limits

The user reported rapid head jumps and requested less head and body movement.
The user also reported that the dense profile mesh test looked worse.

The OBS avatar now uses the standard profile mesh with 7,837 vertices.
The tracking settings use 85% smoothing and a 65-degree head-turn range.
The front-rig turn and pitch limits are 15 degrees.
The chair-turn range is 65 degrees, and head-to-body follow is off.
The body movement setting is 0%.
It stops the rendered body angles, shoulder lifts, idle breathing, and pendant swing.
The head movement setting is 10%.
It limits the rendered yaw to 9 degrees and pitch and roll to 3 degrees.
Eye and mouth parameters are not scaled.

The user's previous tracking settings are saved locally in
`%LOCALAPPDATA%/WoW Broadcast/Live2D/tracking-before-temporary-limit.json`.
To restore them, import the local `tracking-restore-import.json` file in the studio.
The new head and body movement controls default to 100% for existing installations.
They can be adjusted in the Tracking section of the studio.

The user reported that the head looked steadier after the first settings change.
The user later reported neck distortion and requested less head and body movement.
The user then reported that the neck looked better with the forward-facing limit.
The [pose comparison](forward-limit-20261129.png) shows three camera-free test poses.
With extreme requested inputs, the displayed yaw was within 8.91 degrees.
The displayed pitch and roll were within 3 degrees; the front head remained fully visible.
These are synthetic inputs, not measurements of a person's motion.
OBS reported the standard mesh and the updated viewer version after the restart.
The motion and mesh test suites passed all 23 tests on this computer.
These checks do not establish long-term tracking quality or game performance.
