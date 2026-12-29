**[Play in the browser](https://yosun.github.io/press-it-all/) · [Engine kit guide](https://github.com/yosun/press-it-all/blob/main/docs/engine-kit.md) · [Audit report](https://github.com/yosun/press-it-all/blob/main/docs/audit.md)**

Press It All brings 20 objects and 41 hydraulic press setups to the browser. Hold to press, let go to pause, and drag to look around. Try the steel spring, the stack of coins or the three different soda cans.

### Use in an existing engine

Download **press-it-all-engine-kit.zip** for the web embed, Unity package, Godot sample and Python data exporter. The kit includes one recorded stroke. Point the exporter at the full web ZIP to extract other setups.

### Play offline

Download **press-it-all-web.zip** (about 1 GB), extract it, and open a terminal inside the extracted folder. With Python 3 installed, run

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Visit [localhost](http://127.0.0.1:4173/) in a browser with WebGL 2. The game loads all scenes from this folder. A static web host also works. Opening the HTML directly from disk will block the binary requests in most browsers.

### Modify the game

The **Source code** archives include the player, editable materials, C++ kernels, sound synthesis code and the first can setup. Run `npm ci` and `npm run dev` with Node.js 22 or later. Original code and original game assets are released under MIT. See the included third-party notices for other components.

Keep `SHA256SUMS` next to both ZIPs and run `shasum -a 256 -c SHA256SUMS` to verify the downloads.
