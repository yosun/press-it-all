# Embed Press It All in a website

The WebGL player runs inside an iframe. Your page can use its own controls and receive stroke progress without importing Three.js, decoding archives or sharing a JavaScript context with the game. The [example](index.html) starts paused and includes setup, start, pause and reset controls.

## Try the example locally

If you downloaded the engine kit, extract the ZIP and run `python3 -m http.server 4173 --bind 127.0.0.1` in the extracted directory. Open [the example](http://127.0.0.1:4173/integrations/web/). The kit's example connects to the [hosted game](https://yosun.github.io/press-it-all/) and needs an internet connection.

In a checkout of this fork, run the following commands from the repository root.

```sh
npm ci
npm run build:hosted
python3 -m http.server 4173 --bind 127.0.0.1 --directory .cache/pages
```

Open [the example](http://127.0.0.1:4173/integrations/web/). The hosted build includes the first soda can and fetches other setups and slow-motion recordings from the upstream asset host. For an offline deployment, run `npm run build`, copy `integrations/web/` into `dist/integrations/web/` and serve `dist/`.

The source example resolves the player two directories above its own location. If you copy the example elsewhere, set `src` to the directory URL of a game built from this fork, including its trailing slash. The player can also live on a different origin. Use HTTP on localhost or HTTPS in production. Opening the files directly from disk will block the requests.

## Use only the in-game controls

A normal iframe needs no host script. This example opens the first soda can on a website that serves the game under `/games/press-it-all/`.

```html
<iframe title="Press It All" allowfullscreen
  src="/games/press-it-all/?item=can&amp;take=52"
  style="width:100%;height:65vh;min-height:380px;border:0"></iframe>
```

## Connect your own controls

Copy [press-it-all.js](press-it-all.js) beside your page. It is a standalone ES module. Give the container a height and replace the sample `src` with your player URL.

```html
<div id="press-game" style="height:65vh;min-height:380px"></div>
<button id="start" disabled>Start press</button>
<button id="pause" disabled>Pause</button>
<button id="reset" disabled>Reset</button>
<progress id="stroke" max="1" value="0" aria-label="Press stroke"></progress>
<script type="module">
  import {mountPressItAll} from './press-it-all.js'

  const game = mountPressItAll(document.querySelector('#press-game'), {
    src: '/games/press-it-all/',
    item: 'can',
    take: 52,
    onEvent(event) {
      if (event.type === 'progress') {
        document.querySelector('#stroke').value = event.progress
      }
      if (event.type === 'error') console.error(event.code)
    }
  })
  await game.ready
  for (const [id, action] of [['start', game.press], ['pause', game.release], ['reset', game.reset]]) {
    const button = document.getElementById(id)
    button.disabled = false
    button.onclick = action
  }
</script>
```

### Controller

| Member | Behavior |
| --- | --- |
| `iframe` | The mounted frame. Set its accessible name with the optional `title` option. |
| `ready` | A promise for the first playable setup. It rejects on an initial error, 90 seconds without startup progress or early removal. Watch subsequent events for retries and setup changes. |
| `load(item, take)` | Load a catalog item, for example `game.load('can', 37)` or `game.load('coins')`. Use a numeric take. Omit it to select the first setup. |
| `press()` | Start or resume the downstroke. The press stops at the material limit and lifts automatically. |
| `release()` | Pause a hold started by this controller. It leaves in-game input and the automatic lift alone. |
| `reset()` | Rewind the current setup and recenter the camera without reloading the frame. |
| `destroy()` | Remove the iframe and host listeners. Call this when leaving a view or unmounting a component. Repeated calls are safe. |

The command methods return a boolean indicating whether the host dispatched a message. They return `false` while loading or after removal. Wait for a `ready` event after switching setups. The player rejects incompatible commands while a menu is open, the page is hidden or a native gesture owns the press.

### Events

`onEvent` receives the event type, the item identifier and the numeric take when known. Use `item` and `take` from `ready` to synchronize your own selector when someone changes setups inside the frame.

| Type | Additional fields and timing |
| --- | --- |
| `loading` | `progress` from 0 to 1 estimates setup loading. |
| `ready` | `progress` gives the current stroke position. Recovery can return to a partially crushed object. |
| `progress` | `progress` from 0 to 1 measures elapsed time along the recorded downstroke. `step` is `press`, `pressing`, `resumePress`, `rising` or `next`. Updates follow step or percentage changes. |
| `complete` | The object reached its limit. Emitted once per stroke, including replays. Wait for `step === 'next'` if the die needs to finish lifting first. |
| `rejected` | `command` was refused with `code` equal to `busy` or `unknown-setup`. |
| `error` | `code` is `load-failed`, `graphics-unavailable` or `timeout`. Leave the frame visible for its recovery options. |

### Browser behavior

- Sound requires a gesture inside the game. Host commands never request audio activation or fullscreen. The game keeps its own keyboard, touch and pointer controls.
- The controller adds an exact `parentOrigin` parameter. Each side checks the sender's origin and window. Keep the configured player URL on its final origin and use a trusted build. A sandboxed iframe with an opaque origin cannot use this bridge.
- Controlled embeds keep progress and settings in memory for that frame. A plain iframe uses the game's normal storage behavior when the browser permits it.
- Serve your own host page and player with frame policies that allow the embedding relationship. The game still needs WebGL 2, WebAssembly SIMD and gzip decompression.

## Verify the integration

Run `node --test tests/embed.test.mjs` from the repository root. With Chromium installed through `npx playwright-core install chromium`, run `node tests/embed-browser.mjs` for a local cross-origin test using the bundled can. Pass a deployed player directory URL as the final argument to test its shipped example and a second setup.
