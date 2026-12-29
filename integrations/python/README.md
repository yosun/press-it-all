# Python archive reader

Export a setup's press motion, load and work with Python 3.11 or later. Run this from the repository root or the extracted engine kit. The bundled soda can works offline with the standard library.

```sh
python3 integrations/python/press_it_all.py can-52 --output .cache/can-52
```

The command writes `timeline.json` for the [Godot](../godot/) and [Unity](../unity/) examples. Use a separate output folder per setup. Repeating an export replaces the corresponding files.

For other setups, use local chunks or read an existing web release ZIP directly. The reader always checks each compressed chunk's size and SHA-256 against the repository's matching `assets/manifest.json`. It makes no network requests. By default, it looks in `assets/data` and then `.cache/data`. An explicit source takes precedence.

```sh
python3 integrations/python/press_it_all.py coins-52 --data-dir dist/data --output .cache/coins-52
python3 integrations/python/press_it_all.py coil-48 --package press-it-all-web.zip --output .cache/coil-48
```

## Timeline format

The UTF-8 JSON object has `format` set to `press-it-all.timeline`, `version` set to `1`, a string `key` and an array of `frames`. Each frame has four numeric fields.

| Field | Meaning |
| --- | --- |
| `time_seconds` | Elapsed time on the recorded stroke clock, starting at zero |
| `gap_mm` | Platen separation in millimetres |
| `force_n` | Recorded force in newtons |
| `work_j` | Cumulative work in joules |

Time increases strictly. Interpolate between neighboring timestamps and clamp playback to the first and last rows. Frame spacing may vary. The timeline drives a schematic press or telemetry display. Each object's surface deformation needs its own renderer and data interpretation. These simulation values have no engineering validation.

## Numeric tables

Install NumPy in a virtual environment for full table decoding. Skip this step for timeline-only exports.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy
.venv/bin/python integrations/python/press_it_all.py can-52 --tables --output .cache/can-52
```

The optional export adds `setup.json` and `tables.bin` for the primary setup archive. The JSON object has `format` set to `press-it-all.tables`, `version` set to `1`, the setup `key`, the original `meta` object and a `tables` directory keyed by field name.

Each entry gives its byte `offset` from the start of `tables.bin`, element count `length`, row-major `shape`, `dtype` and optional `scale`. Array starts are four-byte aligned. All values are little-endian. Types are unsigned integers (`u1`, `u2`, `u4`), signed integers (`i2`, `i4`) or floating point (`f4`). The digit specifies bytes per element. The first array is `clock`, with four float32 values per frame in the order above. The reader has already reversed compression, prediction and row deltas. Multiply a quantized table by its scale, broadcasting across its last axis, to recover scaled values.

Use the Python API to access individual archives, including separate companion and sound banks. Both functions accept an optional second argument naming a data directory or ZIP file.

```python
from integrations.python.press_it_all import read_timeline, read_tables

frames = read_timeline('can-52')['frames']
meta, arrays, scales = read_tables('can-52')
first_shell = arrays['shell'][0] * scales['shell']
_, sound, _ = read_tables('snd-can-52')
print(len(frames), first_shell.shape, sound['piece'].shape)
```

Consult the [browser loader](https://github.com/yosun/press-it-all/blob/main/orbit/src/source.js) for companion names and [object renderers](https://github.com/yosun/press-it-all/tree/main/orbit/src/subjects/) for geometry conventions. The `studio` packet contains environment images and is outside the table format.

In a source checkout, run `python3 tests/python_adapter.py` to check timeline export. With NumPy installed, the same suite verifies the decoded starter tables against the browser's bytes.
