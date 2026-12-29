# Press It All for Unity

Install the extracted `integrations/unity/package.json` through **Window → Package Manager → + → Add package from disk**. Import the **Soda can stroke** sample from the package's Samples tab to get a ready-to-use `timeline.json`.

1. Place your moving die at its open position in the scene. Add **Press Timeline Player** to a GameObject and assign the die's Transform and the timeline asset.
2. Set **Gap Axis** to the opening direction in the die parent's coordinate system. The default axis is up, and by default one Unity local unit equals one metre.
3. Enter Play Mode to run the recorded stroke. For interactive playback, turn off **Play On Start** and call `Play()`, `Pause()`, `Seek(seconds)` or `ResetStroke()` from your controls.

The component exposes interpolated `Current` time, gap, force and work and raises `FrameChanged` when it applies a sample. Use this data to drive a HUD, sound, deformation or other effects in your own project. The adapter animates the die's local position using your scene geometry. The browser package provides the original materials, deformation and synthesized audio.

To use a different setup, export its `timeline.json`, add it to your Assets folder and assign it in the Inspector. When testing this directory straight from the source checkout, generate the sample first with `python3 tools/package_engines.py` and install from the resulting ZIP.
