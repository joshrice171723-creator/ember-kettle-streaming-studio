# Ember Kettle streaming studio

Ember Kettle and Boromar are two names for the same character. This repository contains the avatar, its OBS tools, and motion benchmarks.

## Run the installed studio

On the configured Windows computer, run [Start Ember Kettle.cmd](live2d-work/Start%20Ember%20Kettle.cmd).
Follow the [studio instructions](live2d-work/README.md) for calibration, framing, camera controls, and OBS scenes.
The OBS browser source reads `http://127.0.0.1:17838/?output`.

For a fresh checkout on this PC, run `npm ci --prefix live2d-work/preview`.
The launcher uses the local Cubism Core, Python tracking environment, and MediaPipe models under `%LOCALAPPDATA%\WoW Broadcast`.
The editable source and artwork live in Git. [GitHub Releases](https://github.com/joshrice171723-creator/ember-kettle-streaming-studio/releases) carries the downloadable studio package.
Run `python live2d-work/tools/package-avatar.py` with Python 3.11 or later to rebuild and check the ZIP.

## Project files

| Folder | Contents |
| --- | --- |
| [live2d-work](live2d-work/) | Editable Cubism and PSD files, painted views, runtime model, tracker, renderer, and launcher |
| [live2d-handoff](live2d-handoff/) | Original design reference and brief |
| [broadcast](broadcast/) | OBS scene, overlay, and installation tools |
| [merch-art](merch-art/) | Ember artwork and merchandise mockups |
| [benchmarks](benchmarks/) | Motion checks, timing data, and visual evidence |

## Recorded benchmark

The [photo gallery](benchmarks/recorded-baseline-2026-11-28/index.html) contains 123 original frames.
The [two original recordings](benchmarks/recorded-baseline-2026-11-28/sources/) provide the source for a fresh benchmark.
Download the repository and open the HTML file locally to use the gallery.
The [frame grades](benchmarks/recorded-baseline-2026-11-28/FRAME-GRADE.md) cover 619 frames and 617 transitions.
The [protocol](benchmarks/recorded-baseline-2026-11-28/PROTOCOL.md) defines each measurement and its acceptance target.
The [repair plan](benchmarks/recorded-baseline-2026-11-28/REPAIR-PLAN.md) tracks each defect, its evidence, and the planned fix.
The [head tracking benchmark](benchmarks/tracking-tuning.md) compares the updated filter and the CPU cost of shoulder tracking.

The [architecture comparison](benchmarks/recorded-baseline-2026-11-28/BOROMAR-OPTIONS.md) covers the Burnt Peanut approach, host limitations, and PC requirements.
Live2D remains the active implementation.
