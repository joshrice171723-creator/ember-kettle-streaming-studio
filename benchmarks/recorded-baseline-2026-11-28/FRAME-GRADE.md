# Recorded frame grades

This baseline covers two recordings of Ember Kettle, also called Boromar.
The supplied recordings show the avatar. They do not show the performer.

`grades.csv` has one row for every decoded frame. `transitions.csv` has one row for each adjacent pair within a clip.
There is no transition between clips. Frame indices start at zero.

`frame-annotations-v1.json` holds the visual decisions and the source SHA-256 hashes.
`frame-grade-summary.json` reports frame counts, display-time percentages, and consecutive episodes.
`frame-grade-proof.jpg` shows representative cuff, pocket, and face defects.
The proof uses JPEG crops from the recordings. It does not show a later repair.

The highest issue severity sets the frame grade. A frame with several issues counts once in the grade totals.
Issue totals can overlap. The final frame duration ends at the probed video stream end.

The head contact sheets covered every decoded frame. Candidate body crops were reviewed for duplicated cuffs and pocket squares.
The visual pass cannot guarantee that it found every defect. Treat the confirmed counts as lower bounds.
`no_confirmed_issue` means this pass did not confirm a listed defect. It does not mean the frame is clean.
The limited eye labels are uncertain because intended gaze is not visible.
Speech, blink fidelity, and tracking accuracy cannot be established from these recordings alone.

The automatic screening uses JPEG crops at native preview dimensions. A cuff candidate has three blue connected components.
The blue test uses B-R >= 12, B-G >= 10, and B >= 45 in local rows 440–591.
Each component must contain at least 50 pixels. Review confirms whether a candidate is an extra cuff.
A pocket candidate has two bright, compact components in local rows 260–444.
The bright test uses minimum channel > 147, channel spread < 42, and at least 150 pixels per component.
Lapel highlights and the pointer can trigger this test. Review distinguishes them from duplicated pockets.
The masks can miss overlapping or very small defects. They do not assign final grades.

Each transition has head and torso change fractions. These are screening measurements, not error counts.
The head uses local rows 20–244; the torso uses rows 350–591.
The denominator is the union of pixels with any channel at least 20 in the pair.
The numerator has a maximum channel difference of at least 24 in that union.
The candidate flag marks a head or torso fraction at least 0.35.
The pointer, facial motion, or ordinary pose changes can trigger a candidate.
The three confirmed pose-pop edges show a rapid front/profile alternation around B frames 221–224.
This describes the visible output; it does not establish what the performer did.
Other transitions remain unadjudicated. A 100 ms presentation hold is a separate timing measure.

To regenerate the CSV files and summary from the saved decisions and measurements:

```powershell
& "$env:LOCALAPPDATA\WoW Broadcast\Tracking\.venv\Scripts\python.exe" benchmarks\frame-grade.py
```

The script verifies both source recording hashes before it writes results.
The saved PTS files and `screening-metrics.csv` preserve the inputs to the calculation.
`benchmarks/frame-grade-scan.py` documents the image screening and sheet construction.
It requires the extracted JPEG crops and PTS files in the temporary review directory.
The script rebuilds the proof sheet when the four source crops are still present.
