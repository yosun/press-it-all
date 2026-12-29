# Press It All (Press Lab)

**Press It All** is a browser-based hydraulic press simulator with **20 objects and 41 setups**. Hold to press, release to pause, orbit the scene in 360°, and slow the action to ⅛ speed with synthesized spatial audio.

This fork of [saturndec/press-it-all](https://github.com/saturndec/press-it-all) contains the audit fixes and an engine kit for the web, Unity and Godot. The hosted fork includes the first can and streams other setups from the original public data host. The full offline download includes all 41 setups.

**[Play the fork](https://yosun.github.io/press-it-all/)** · **[Downloads](https://github.com/yosun/press-it-all/releases/latest)** · **[Engine kit](docs/engine-kit.md)** · **[Audit report](docs/audit.md)** · **[Upstream demo](https://pressitall.pages.dev/)**

[![Press It All — hydraulic press and soda can](orbit/src/game/cover.jpg)](https://yosun.github.io/press-it-all/)


https://github.com/user-attachments/assets/d3edbf70-22d8-4063-9ab7-de0227696082


## How it works

- **Offline simulation.** Custom C++ and Python models compute deformation, contact and force over time. Some scenes use Rapier for rigid debris. Each setup has a precomputed primary deformation path.
- **Browser rendering.** Three.js renders the scene in WebGL 2 as you move the camera. JavaScript and nine C++ WebAssembly modules handle geometry, material effects, heat transfer and audio processing. Fragments and rebound can keep moving when you pause the press.
- **Audio.** All game sounds are synthesized from scratch. Modal analysis shapes the sound of impacts, and Web Audio mixes the material and hydraulic tracks as you rotate the camera.

## Run this fork

With Node.js 22 or later installed, clone the fork and start the development server.

```sh
git clone https://github.com/yosun/press-it-all.git
cd press-it-all
npm ci
npm run dev
```

Open [localhost:4173](http://127.0.0.1:4173/) in a WebGL 2 browser. The first soda can is bundled, and the local server fetches other setups and their slow-motion audio as needed. To play all 41 setups offline, [build and package the fork](orbit/PLAYER.md#build-and-package-the-complete-game).

## What changed in the fork

- **Playback recovery.** Start with the bundled can when a bookmarked setup is unavailable. Retry a failed switch or return to the previous setup without leaving the press stuck during its automatic lift.
- **Controls and accessibility.** Orbit, pan and zoom with a keyboard. Use single activation to start and pause with assistive technology. Dialogs restore focus and the quiz slider keeps focus as you adjust it.
- **Rendering and audio.** Spring setups release their GPU environment textures when you leave. Startup uses binary lighting data directly, and changing playback speed cancels obsolete audio work.
- **Data and releases.** The player checks downloaded chunks against the manifest over HTTPS or localhost. The local cache repairs damaged copies, and the packager validates the new build before replacing an existing ZIP.
- **Verification.** The audit exercised all 41 setups in Chromium, verified 177 chunks and 123 slow-motion audio tracks, and rebuilt all nine WebAssembly modules byte for byte. GitHub Actions checks the bundled starter, archive writer and coin bake on changes to the fork.

See the [audit findings, evidence and remaining limits](docs/audit.md) or the [changes from the upstream baseline](https://github.com/yosun/press-it-all/commit/850200df5daa5893677244aa7e06f816e6b4f5bd).

## Guides

| Goal | Guide |
| --- | --- |
| Play, use keyboard controls, build or host the game | [Player guide](orbit/PLAYER.md) |
| Embed the original player or drive a native press | [Engine kit](docs/engine-kit.md) |
| Run tests or trace how the player works | [Engine and verification guide](ENGINE.md) |
| Regenerate both coin setups and their sound | [Coin authoring walkthrough](docs/authoring.md) |
| Review the audit and its results | [Audit report](docs/audit.md) |

## Credits & License

- Original game by [saturndec](https://github.com/saturndec). The upstream README credits GPT-6.3 Astra in Codex Persistent Mode and estimates about 58 active hours and 2.6 billion tokens processed across both generations of Crush It All, including cached input.
- The [MIT License](LICENSE) covers the original code, artwork, simulation data and synthesized audio.
- See [third-party notices and credits](THIRD_PARTY_NOTICES.txt) for libraries, textures and source datasets.
- This is a visual, interactive game. The simulated forces and material responses have no engineering validation.
