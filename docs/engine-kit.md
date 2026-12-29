# Press It All engine kit

Embed the browser player in a web project or use recorded stroke data to drive your own models and effects in a native engine. The kit includes the web adapter, a Unity package, a Godot 4 project and a Python exporter. Its sample is the recorded `can-52` stroke.

| Target | Start here |
| --- | --- |
| Browser or WebGL engine | Open the [live embed example](https://yosun.github.io/press-it-all/integrations/web/) and see `integrations/web/README.md`. Host the full web ZIP on your own server if your integration must work offline. |
| Unity | In Package Manager choose **Add package from disk** and select `integrations/unity/package.json`, then import **Soda can stroke** from **Samples**. See `integrations/unity/README.md`. |
| Godot 4 | Import `integrations/godot/project.godot` and run the sample. Its `timeline.json` is ready to use. See `integrations/godot/README.md`. |
| Other engines and tools | Read the timeline as JSON. Use the optional table export if you need baked geometry and material tracks. See `integrations/python/README.md`. |

## Use another setup

Download the [engine kit and complete web archive](https://github.com/yosun/press-it-all/releases/latest) from the same release. Extract the engine kit. With Python 3.10 or later, run the exporter from its root. The web ZIP can remain compressed.

```sh
python3 integrations/python/press_it_all.py coins-52 --package /path/to/press-it-all-web.zip --output coin-stroke
```

For the included can, omit `--package` and use `can-52`. You can also use `--data-dir /path/to/data` with an extracted web archive. The reader validates chunk sizes and SHA-256 digests from the kit manifest. Use matching archive and kit versions to get the expected data.

## Timeline format

`timeline.json` contains the format identifier `press-it-all.timeline`, version `1`, the setup `key` and a `frames` array. Time begins at zero and increases strictly. Use linear interpolation between frames and clamp to the first and last samples.

| Field | Unit | Use |
| --- | --- | --- |
| `time_seconds` | Seconds | Seek or drive the animation clock |
| `gap_mm` | Millimetres | Offset the die by the difference from the opening gap |
| `force_n` | Newtons | Display or react to press load |
| `work_j` | Joules | Sample cumulative work |

Subtract the first gap from the current gap before converting units. Multiply by 0.001 for metres or 0.1 for centimetres. Apply the signed distance along the opening axis in your scene. These are recorded simulation values.

For native rendering, `--tables` additionally writes `setup.json` and `tables.bin`. It needs NumPy and preserves the setup's decoded table layout and quantization. Your engine supplies its own shaders, geometry mapping and audio playback. Use the web embed for the full original visual and audio experience.

## Build and verify

From the [source repository](https://github.com/yosun/press-it-all), run `python3 tools/package_engines.py` to build `press-it-all-engine-kit.zip`. After downloading both ZIPs and `SHA256SUMS`, run `shasum -a 256 -c SHA256SUMS` from their directory. See the license and third-party notices included in the kit.
