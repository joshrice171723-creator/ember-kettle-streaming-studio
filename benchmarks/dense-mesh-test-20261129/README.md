# Dense profile mesh test

The user requested this temporary OBS test.
The standard profile mesh remains the default.
The test mode uses 27,620 profile vertices instead of 7,837.
It changes the side-view profile meshes, not the front Cubism mesh.
The current shoulder gain and tracking changes remain in place.

The OBS source reported `meshMode: dense` and `profileVertices: 27620`.
See `runtime-check.json` for the observed viewer version and frame timing.
The camera was starting when that check ran.
A later status check reported a ready camera with no face detected.
This does not prove live motion quality or tracking accuracy.

The isolated browser test loaded both modes with the expected vertex counts.
All 19 motion and mesh tests passed.
The changed tracking and profile modules passed the scoped TypeScript check.
The prior CPU-only mesh comparison remains in `../pose-300-20261129/mesh-density.json`.
It is not an OBS performance measurement.

## Run or end the test

The mesh mode belongs to the avatar server process.
Start a fresh server with `EMBER_PROFILE_MESH=dense` to run the test.
Start a fresh server without that variable to restore the standard mesh.
The output source reloads when the mode changes.
The control page keeps the standard mesh during the test.
Do not stop an active recording or stream to switch modes.
