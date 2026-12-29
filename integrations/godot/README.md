# Godot timeline viewer

This Godot 4 sample plays the exported press timeline as a schematic 2D animation. The numerical values are interpolated between recorded frames. The drawing is normalized to the recorded gap range and does not reproduce the original object's deformation, material or sound.

Place the generated `timeline.json` beside `project.godot`, then open this directory in Godot and run the project. Use Play, Pause, Reset and the slider to explore the stroke. A message explains if the file is missing or malformed.

The input is JSON with `format` set to `press-it-all.timeline`, `version` set to `1`, a setup `key`, and `frames` containing numeric `time_seconds`, `gap_mm`, `force_n` and `work_j` values. Times must be finite and strictly increasing from zero. At least two frames are required. The release kit includes the can timeline.

Godot itself is not bundled. From a terminal with Godot 4 installed, use `godot --path integrations/godot --editor` to open the sample.
