# Temporary motion limits

The user reported rapid head jumps and requested less head and body movement.
The user also reported that the dense profile mesh test looked worse.

The OBS avatar now uses the standard profile mesh with 7,837 vertices.
The tracking settings use 85% smoothing and a 65-degree head-turn range.
The front-rig turn and pitch limits are 15 degrees.
The chair-turn range is 65 degrees, and head-to-body follow is 10% per axis.
The body movement setting is 25%.
It scales the rendered body angles and shoulder lifts after turn coupling.
It does not scale head, eye, or mouth parameters.

The user's previous tracking settings are saved locally in
`%LOCALAPPDATA%/WoW Broadcast/Live2D/tracking-before-temporary-limit.json`.
To restore them, import the local `tracking-restore-import.json` file in the studio.
The new body movement control defaults to 100% for existing installations.
It can be adjusted in the Tracking section of the studio.

The user reported that the head looked steadier after the first settings change.
That feedback preceded the new body movement control.
The camera later reported face and shoulder detection after the server restarted.
OBS reported the standard mesh and the updated viewer version.
The motion and mesh test suites passed all 20 tests on this computer.
These checks do not establish long-term tracking quality or game performance.
