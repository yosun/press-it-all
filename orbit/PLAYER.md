# Playing and hosting Press It All

[Run this fork](../README.md#run-this-fork) · [Upstream demo](https://pressitall.pages.dev/) · [Upstream downloads](https://github.com/saturndec/press-it-all/releases/latest) · [Engine guide](../ENGINE.md)

Hold the press until the first crease appears in the soda can, release, then drag to inspect both sides. Try the same setup at ⅛ speed in Settings. At the material limit the press automatically lifts. Tap again to move to the next setup.

## Controls

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Lower the press | Hold the scene or press button | Hold Space or Enter |
| Pause and continue | Release, then hold again | Release and hold again |
| Orbit | Drag | W, A, S, D |
| Zoom | Scroll or pinch | + or − |
| Pan | Right-drag or drag with two fingers | Shift + W, A, S, D |
| Change object | Open the collection | G |
| Change setup | Select the object name | V |
| Recenter or view from above | Use the camera controls | R or T |
| Mute, hide controls or go fullscreen | Use the toolbar and settings | M, I or F |

With switch controls or a screen reader, activate the scene or press button once to start and again to pause. When the die lifts, activate it once more to advance. Escape returns from the sound quiz to the collection or from Help to Settings.

The game selects English, Spanish or Japanese from your browser language and defaults to English. The open-source build stores preferences and progress in local storage and includes no gameplay analytics.

If a setup fails to download, choose **Retry** or **Back to game**. If the first setup is unavailable, **Play with the soda can** opens the included setup. Both options keep earned stars.

## Play the downloaded game

Use a recent browser with WebGL 2, WebAssembly SIMD, Web Audio and gzip `DecompressionStream`. Extract the `press-it-all-web.zip` you [built from this fork](#build-and-package-the-complete-game) or downloaded from the upstream release. Open a terminal in the folder containing `index.html` and run

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Visit [127.0.0.1:4173](http://127.0.0.1:4173/). On Windows, `py -3` can replace `python3`. Use an HTTP server because browsers restrict requests for scene data opened directly with `file://`.

## Develop and self-host

With Node.js 22 or later and npm installed, run

```sh
git clone https://github.com/yosun/press-it-all.git
cd press-it-all
npm ci
npm run dev
```

Open [localhost:4173](http://127.0.0.1:4173/). The first can, workshop, sound and selection cards are included. The [local server](../tools/dev.mjs) fetches missing data from the upstream game's asset host as needed. It verifies the size and SHA-256 digest of each chunk and replaces damaged files in `.cache/data/` after a successful download. It leaves bundled files and offline mirrors untouched. Restart after changing the source.

### Build and package the complete game

From the repository root after `npm ci`, build the game and verify its archives.

```sh
npm run build
npm run check:archives
```

The first full build downloads about 1 GB. To use the data from an extracted upstream release, point `PRESS_ASSET_DIR` at its `data/` directory. For example, on macOS or Linux use `PRESS_ASSET_DIR=/path/to/data npm run build`. With that variable set, the build verifies bundled files and the mirror and reports missing chunks without downloading them. You can also use `npm run assets` to prefetch data into the default cache.

Preview the full build with `npm run serve` at [localhost:4173](http://127.0.0.1:4173/). To make a downloadable package, build into a fresh `dist/` directory before running the packaging and checksum commands.

```sh
python3 tools/release.py
shasum -a 256 -c SHA256SUMS
```

On Linux, `sha256sum -c SHA256SUMS` also checks the resulting `press-it-all-web.zip`. The ZIP contains the complete game, including all assets, for [local play](#play-the-downloaded-game).

### Host the static build

Publish the contents of `dist/` to a static host. Serve `.bin` files as `application/octet-stream` and keep their bytes intact. The game decompresses their internal gzip layer. Use HTTPS or localhost for the browser's SHA-256 checks. Plain HTTP still checks length and gzip integrity. If you set a Content Security Policy, allow `blob:` for the studio images and the slow-motion audio worker.
