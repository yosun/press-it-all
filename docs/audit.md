# Press It All audit

The audit compared [upstream commit `0222730`](https://github.com/saturndec/press-it-all/commit/0222730d7a5d45782456402f1bf8065ee546bfa5) with [fix commit `850200d`](https://github.com/yosun/press-it-all/commit/850200df5daa5893677244aa7e06f816e6b4f5bd), published to `main` in [`yosun/press-it-all`](https://github.com/yosun/press-it-all). The review covered the player, asset pipeline, build and release tools, and the coin authoring workflow. The fork uses the original scene, audio, texture and WebAssembly data.

## Findings and fixes

| Priority | Finding | Change and evidence |
| --- | --- | --- |
| High | A missing saved or bookmarked scene could trap the player in a retry loop. A failed switch during the automatic lift could leave the press unable to advance. | [Startup and recovery](../orbit/src/game/main.js) offer the bundled can and preserve the interrupted return across retries. [Browser tests](../tests/browser.mjs) truncate a download during startup and again during the return, then verify the selected setup and earned star. |
| High | A damaged cached file prevented subsequent loads and builds. A failed packaging run could overwrite a working ZIP before verification finished. | [Asset fetching](../tools/assets.mjs) replaces damaged cache entries only after verification, stops retrying permanent HTTP errors and waits for in-flight copies on batch failure. [Packaging](../tools/release.py) stages output, names unexpected or missing files and preserves the previous release on validation failure. |
| High | The browser could accept a same-size file that differed from the manifest. Malformed table descriptions could reach array reconstruction. | The [loader](../orbit/src/source.js) verifies SHA-256 where Web Crypto is available. The [shared parser](../orbit/src/codecs.js) checks types, dimensions, alignment, bounds and delta strides in both the player and installation tool. Tests change a gzip header byte without altering the decoded payload. |
| Medium | Each spring visit retained another filtered environment texture. | The [spring renderer](../orbit/src/subjects/coil.js) now owns and disposes the filtered render target. Returning to the can after visiting both springs three times gave texture counts of 33, 35 and 37 before the change, then 31, 31 and 31 afterward on the test machine. The regression check compares counts at the same pose after warm-up. |
| Medium | Startup converted binary studio assets into a 14,298,128-byte base64 JSON document and parsed it again. Every setup also rendered twice during mounting. | The [studio decoder](../orbit/src/codecs.js) passes binary image data directly to the [lighting code](../src/rig/light.js). Tests compare every image with the original bytes. The first draw now runs once, after the stroke clocks are ready. Download sizes are unchanged. |
| Medium | Returning to normal or cached playback speed left obsolete audio jobs running. Worker initialization failures could leave resources allocated. | The [mixer](../orbit/src/sound/desk.js) cancels superseded jobs. The [fallback worker](../orbit/src/sound/dilate.js) releases its URL and terminates on completion, cancellation or failure. |
| Medium | Camera controls required a pointer. Assistive activation could not start a stroke, and the quiz slider lost focus after one keyboard adjustment. | [Controls](../orbit/PLAYER.md#controls) now support keyboard orbit, pan and zoom, plus single-activation press and pause. Nested dialogs restore focus, the quiz slider keeps focus, and settings groups have localized labels. |
| Medium | Optimized Python skipped writer checks. Non-native byte order and unintended precision broadcasting could corrupt an authored table. | The [writer](../orbit/tools/archive.py) emits little-endian data and validates shapes, types, names and clock values with explicit exceptions. [Fixtures](../tests/authoring.py) pass with and without Python optimization. The candy contact solver also compiles without relying on C++20 lambda capture in C++17 mode. |

## Verification

The [verification guide](../ENGINE.md#check-a-change) lists the commands. Tests ran locally on Apple silicon with Node 22, Python 3.11 and headless Chromium using Metal.

| Area | Result |
| --- | --- |
| Dependency and test baseline | The six original Node tests passed. The expanded suite passed 20 Node tests, four Python archive tests and one release test. `npm audit` reported zero known vulnerabilities in the locked dependency tree at review time. |
| Distribution | The offline build verified 177 chunks across 154 archives. All 41 setups passed timing, pause, stop and return checks. The local 227-file ZIP passed checksum and ZIP integrity checks. A fresh checkout with the patch passed the starter tests and Chromium smoke test with an empty asset mirror. |
| Rendering and controls | Chromium loaded every production setup. The development pass checked six poses for each setup, including finite force, camera and travel values and WebGL error state. Input checks covered mouse, emulated touch, keyboard, error recovery, quiz focus, English, Spanish, Japanese and language fallback. |
| Audio | FFmpeg decoded all 123 slow-motion FLAC tracks. Sample counts and five-channel calibration values matched. The starter used its authored sound at all three slow speeds in Chromium. |
| Native and offline tools | All nine modules rebuilt byte for byte with Zig 0.14.1. Clang checked the native sources and built the copper Node add-on. Both coin configurations and their sound banks were regenerated. The before-and-after motion and audio payloads matched. One bank's floating-point summary values differed by less than 10⁻¹², with identical decoded samples. |
| Automation | Both GitHub workflows passed actionlint locally. The [first CI run on the fork](https://github.com/yosun/press-it-all/actions/runs/50547993504) passed the Node and Python tests and baked both coin configurations. The tag-triggered [release workflow](../.github/workflows/release.yml) checks the full archive set before packaging. |

To reproduce the review, check out fix commit `850200d` and follow the [verification commands](../ENGINE.md#check-a-change). Use the [coin walkthrough](authoring.md) to regenerate the example stroke and sound data. The [packaging guide](../orbit/PLAYER.md#build-and-package-the-complete-game) builds the offline game from the fork with the verified scene data.

## Remaining limits

- Chromium device emulation does not establish behavior on physical phones, Safari, Firefox or hardware assistive devices. The most useful follow-up is testing repeated setup changes on a memory-constrained phone.
- A fresh complete build still depends on the public data host or a [local mirror](../orbit/PLAYER.md#develop-and-self-host). SHA-256 in the browser requires HTTPS or localhost. Plain HTTP retains size and gzip checks. A digest only verifies content against the manifest delivered with the player.
- The ZIP and its checksum are replaced separately. A system interruption between those operations can leave a mismatched pair. Verify the checksum before publishing.
- Only the documented coin workflow was regenerated end to end. Other research jobs have platform and intermediate-data dependencies. The checks establish playback consistency and file integrity, without validating the physical model for engineering use.

## Engine kit audit

| Finding | Change and verification |
| --- | --- |
| The player could run in an iframe but offered no interface for host controls. | The [web adapter](../integrations/web/README.md) limits messages to the configured origin and immediate frame, preserves native input ownership and isolates saved progress. Chromium tested startup, pause, resume, completion, reset, setup changes and teardown across two origins and a nested site path. |
| Engines had to reverse the browser archive format to read a stroke. | The [Python exporter](../integrations/python/README.md) verifies the original chunks and produces a versioned timeline or decoded binary tables. All 41 timelines matched the original float32 clocks. Decoded bytes matched the JavaScript reader across 153 table archives. The studio image archive is separate. |
| The recording had no native-engine examples. | The kit ships matching sample timelines for Unity and Godot. Unity 2022.3 verified loading, transform movement, end of playback and reset. Godot 4.5.1 verified loading all 733 sample frames, interpolation, playback and reset. The native examples use the recorded gap and expose force and work so a host can supply its own models and effects. |
| The complete site is about 1 GB, at GitHub Pages' site size limit. | The Pages deployment bundles the starter data and loads other chunks from the upstream host over CORS. The browser checks each chunk against the manifest. The full release ZIP serves all 41 setups from its own directory. |

The [engine kit guide](engine-kit.md) explains how to install the integrations, export data and verify the downloads. Run `node tests/embed-browser.mjs` to reproduce the local cross-origin checks, or pass a deployed player directory URL to test its embed example and a second setup.
