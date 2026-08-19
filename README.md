<div align="center">

# ditherlab

**Dithering & ASCII art, both directions: image → braille / ASCII / ANSI / dithered PNG, and art → image again. Local web UI, CLI, and an agent skill. Zero dependencies.**

[![Zero dependencies](https://img.shields.io/badge/runtime%20deps-0-blueviolet)](package.json)
[![Node](https://img.shields.io/badge/Node-%E2%89%A518-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-23%20passing-brightgreen)](#development)
[![License](https://img.shields.io/badge/license-MIT-black)](LICENSE)

</div>

---

<p align="center">
  <img src="assets/demo.svg" width="563"
       alt="Terminal session: ditherlab ascii --demo -w 64 -a atkinson renders the built-in test scene — a lit sphere over a vertical gradient with a checkerboard corner — as 64-column Atkinson-dithered ASCII ramp art">
</p>

<sub>A real captured run of `ditherlab ascii --demo -w 64 -a atkinson`, rendered to SVG with [runshot](https://github.com/daronthedragon/runshot). The built-in test scene is a lit sphere, a vertical gradient, and a checkerboard, so every example in this README reproduces on your machine with no input image.</sub>

<details>
<summary>Same output as text, plus the braille version</summary>

```
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
########################*******#################################
###################****+*++++++===++############################
################**********+++++====---+#########################
#############***********+**++++++===---:-*######################
**#**#**#***************+++++++=====---:::=**#**#**#**#**#**#**#
**************************+++++=====----::.-********************
**********************+++++++======----:::..-*******************
*********++**********+++++++++====----::::...=******************
**+**+**++**+****++++++++++======-----:::..:.:**+**+**+**+**+**+
+++++++++++++++++++++++++=======----::::......++++++++++++++++++
++++++++=+++++++++++++=======------::::..:..:.=+++++++++++++++++
++++++++===+++++++++========-----:::::........++++++++++++++++++
++++++++=================------:::::...:..:..-++++++++++++++++++
=========-=========-==-------::::::.........:===================
==========---------------:::::::....:..::..:====================
===========-:--------:::::::::............:=====+++====++====+++
============-::::::::::::.......:..:.:..:=%#*---###=--*##*--=###
-=--=--=-------:..............:.......:=@*:.-@@@.:.#@@=..=@@#.:.
------------------:..:...:..:....::::---=+***===***+==+**+==+***
----------------------::::::::::--------.=@@#.:.@@@-.:*@@*:.-@@@
---------------------------------------=@*..-@@@...#@@=.:=@@#...
-:--:--:--:--:--:-::-::-:-::-::--::-::--*+==+***=+=***+==+***=+=
:::::::::::::::::::::::::::::::::::::::::=@@#..:@@@-..*@@*..-@@@
:::::::::::::::::::::::::::::::::::::::-#*--=%##---###+--+##*---
:::::::::::::::::::::::::::::::::::::::-#*--=###---*#%+--+#%#---
::::::::::::::::::::::::::::::::::::::::.=@@#.:.@@@-:.*@@*..-@@@
.......................................:*+==+***===***+==+**+===
.......................................-@*:.-@@@.:.#@@=:.=@@#.:.
```

`ditherlab braille --demo -w 40` — same scene, 2×4 dots per character:

```
⣿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿⢿⣿
⣿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⢿⣽⣻⣟
⣷⣻⣻⡯⣟⣯⣿⢽⡯⣿⢽⡯⣿⢽⡯⡿⡽⢯⢿⢽⡯⣿⢽⡯⣿⢽⡯⣿⢽⡯⣿⢽⡯⣿⢽⡯⣟⣾⣻⣽
⡷⡯⣗⡿⣽⡺⣞⣿⢽⣫⢯⢏⣗⢽⢜⡮⡺⡱⡱⡱⡩⡑⡻⠽⣫⢿⢽⡽⣽⢽⣫⣯⢯⡯⣟⣽⢽⣺⣳⣻
⡯⡯⣗⡯⣗⡯⣗⣯⢯⡺⣝⢵⡳⣫⢞⢮⢫⢎⡇⡇⡇⡣⡊⡪⢈⠻⢽⣺⡽⡽⡮⣗⣯⡯⣗⢿⢽⢮⢷⢽
⡽⣝⡮⡯⣳⣫⢗⡵⣳⢽⢕⡯⣞⢵⡫⣺⡱⡣⣣⢣⢣⠣⡊⡢⢑⢈⠘⠮⡯⣫⡯⣺⡺⡮⡯⣫⢯⡫⡯⣳
⢏⣞⢞⡽⡜⣞⢵⢝⡮⣳⡫⡞⡞⣕⢏⡮⡪⡣⡣⡣⢣⢑⢅⠪⢐⠐⡈⠨⠽⣜⢞⡵⣫⢗⡽⣕⢯⡺⣫⢞
⡕⣗⢝⡮⡫⡎⣞⢵⢝⡼⡪⡏⣞⢕⢧⢣⢫⢪⢪⢊⢎⠢⡑⠌⡂⠔⠀⠂⠩⡺⣱⡫⣺⢕⢽⢜⣕⢯⢺⢕
⡇⣗⢝⡜⣝⢜⢜⡕⡧⡫⡺⡱⡣⡳⡱⡱⡱⡱⢡⢊⠆⠕⡈⡂⠔⠈⠠⠁⠌⡵⢕⡝⣜⢕⢗⢕⡇⣏⢞⢕
⡕⡵⡱⡹⡸⡸⡸⡸⡸⡱⡹⡸⡸⡸⡸⡘⡌⡪⡐⢅⠪⡐⢐⠐⢈⠠⠁⠄⢂⢏⡕⡵⡱⡹⣸⢱⢱⢕⢝⢜
⢪⢪⢪⢪⢪⢊⠎⡎⢎⠎⡎⡪⢊⢎⠔⡱⠨⠂⡪⠠⠂⠂⠂⡐⠀⡐⢀⠂⢔⢕⢕⢕⢕⢕⢕⢕⢕⢕⢕⢕
⡣⡣⡣⡣⡣⡣⡑⡘⢌⢪⠨⡊⢔⠡⡊⠌⡊⠌⠄⠡⠈⠄⠁⡀⠂⡐⠀⡰⡱⢱⠱⡱⡱⡱⡱⡱⡱⡱⢱⢑
⡪⡰⡑⡜⢔⢅⢣⢊⠄⢂⢑⠨⢐⠨⠠⠁⠂⠡⠈⠐⢈⠀⡁⢀⠂⠄⣵⣼⠘⠈⣮⣶⠑⠈⣶⣵⠘⡈⣮⣮
⢰⠡⡊⡪⡰⠡⡪⢐⠕⢄⠂⡈⠄⠠⠁⠨⠀⡁⢈⠐⠀⡐⠀⡂⢔⣿⠠⠠⣿⣿⠄⠂⣿⣿⠐⠠⣿⣿⠐⠀
⡐⡱⠨⡂⡊⡪⢨⢐⢑⠅⡪⢐⠌⡐⡈⢄⠐⡀⡂⡨⢀⠢⡑⢌⢂⠂⣿⣿⠀⡂⣿⣿⠨⢀⣿⣿⢀⠂⣿⣿
⡐⢌⢂⢊⠔⡡⠡⠂⢕⠨⠂⢅⢊⠔⠡⡂⠕⡐⠌⡂⢕⠨⠂⢅⠪⣿⠐⠈⣿⣿⠐⠈⣿⣿⢀⠂⣿⣿⢀⠂
⡂⠅⠔⡐⠌⡐⡡⠡⡂⠅⠅⢂⠢⠡⡁⡂⠕⠨⡐⠌⠄⡊⠌⡂⢅⠐⣿⣿⠂⠐⣿⣿⠐⡀⣿⣿⠀⡂⣿⣿
⠂⠅⠂⡂⠅⠄⠂⡁⡂⠅⢅⠡⠈⡂⠔⠈⢌⠠⠂⢑⠨⠠⠁⠔⠨⣿⠂⠐⣿⣿⡐⠈⣿⣿⠐⠈⣿⣿⠐⠀
⡈⠄⠡⠀⠅⡈⢂⠐⡀⢂⠂⠌⠐⠠⠁⠡⢀⠂⠅⠐⡈⠄⠡⠈⠄⠂⣿⣿⡐⠠⣿⣿⠀⡂⣿⣿⢂⠐⣿⣿
⠀⠌⠀⠅⠠⠐⢀⠐⢀⠐⢀⠡⠈⠠⠁⠄⠂⠄⡁⠐⡀⠡⠈⠐⠨⣿⢀⠂⣿⣿⠠⠐⣿⣿⢀⠂⣿⣿⢀⠂
```

</details>

## Why

Hand-typed ASCII art gets character densities and the 1:2 character cell wrong, and every image-to-ASCII site wants an upload. ditherlab runs entirely on your machine — a static web page and a dependency-free CLI around one shared core — and it works in **both directions**: it also decodes ASCII, braille, and ANSI art back into images, so you can inspect, verify, or restyle art you found in the wild.

It's also an [agent skill](#the-agent-skill): drop `skill/` into your agent's skill directory and it stops hand-drawing wonky art and starts generating the real thing.

## Quick start

No install, no build, no dependencies. Node 18+ for the CLI.

```bash
git clone https://github.com/daronthedragon/ditherlab.git
```

**Web UI** — open `web/index.html` in a browser, or serve it:

```bash
node ditherlab/bin/serve.js
```

Drag, paste (Ctrl+V), or point a webcam at it; pick a preset or dial in the mode, dither, tone and palette; copy the art, the equivalent CLI line, or a share link. Tabs for text art, dithered PNG export, decoding pasted art (with an undither slider), and banners.

<p align="center">
  <img src="assets/web-ui.png" width="900"
       alt="ditherlab web UI: sidebar with source, presets, output, dither and tone panels; main stage showing the demo scene as PICO-8 palette truecolor half-block art, with the equivalent CLI command in the status bar">
</p>

<sub>The web UI rendering the demo scene through the PICO-8 preset. Real screenshot, .</sub>

**CLI** — run directly or put it on PATH with `npm link`:

```bash
node ditherlab/bin/ditherlab.js braille photo.jpg -w 70
```

PNG, BMP, PGM/PPM decode with zero dependencies; JPEG/WebP/GIF/anything-else work automatically if `ffmpeg` is on PATH.

## Commands

| Command | Does |
| :-- | :-- |
| `ditherlab ascii <img>` | character-ramp art (`--charset classic\|dense\|blocks\|minimal\|binary\|bars` or a literal ramp) |
| `ditherlab braille <img>` | 2×4 braille dots — highest detail per character |
| `ditherlab blocks <img>` | `░▒▓█` shade blocks |
| `ditherlab half <img>` | mono `▀▄█` half-blocks, 2 pixels per character |
| `ditherlab quadrant <img>` | `▘▝▖▗▚▞` quadrant blocks, 2×2 pixels per character |
| `ditherlab sextant <img>` | 2×3 sextant blocks (Unicode 13, needs a modern font) |
| `ditherlab ansi <img>` | truecolor ANSI half-blocks for terminals (`-p gb` to quantize) |
| `ditherlab color <img>` | ramp characters with a truecolor foreground per cell |
| `ditherlab edge <img>` | Sobel edge sketch with `-\|/\` strokes |
| `ditherlab dither <img> -o out.png` | dithered image file (`-p bw gray4 gray16 gb cga amber green` or `"#hex,#hex"`) |
| `ditherlab decode <art.txt> -o out.png` | ASCII / braille / quadrant / sextant / ANSI art → image (auto-detects; stdin works) |
| `ditherlab undither <img> -o out.png` | blur a dithered image back into the tones that produced it (`--radius`) |
| `ditherlab text "MSG"` | 5×7 banner (`--style block\|half\|braille`, `--scale N`) |
| `ditherlab demo [mode]` | render the built-in test scene, no image needed |
| `ditherlab info` | list modes, algorithms, charsets, palettes |
| `ditherlab serve [port]` | open the local web UI |

Common flags: `-w` width in chars, `-a` algorithm, `--strength` (dither amount), `--edges` (stroke overlay on ramp modes), `--invert`, `--paper` (light background), `--brightness/--contrast/--gamma/--sharpen/--blur`, `--threshold`, `--seed`, `-o` output file — text modes write `.txt .ans .html .svg` by extension.

**Algorithms:** floyd-steinberg (default), atkinson, jjn, stucki, burkes, sierra, sierra-lite, stevenson-arce, riemersma (Hilbert curve), bayer2/4/8/16, halftone, halftone8, bluenoise (64×64 void-and-cluster, generated at runtime), random, none.

**Palettes:** bw gray4 gray16 gb cga ega pico8 c64 zx rgb8 amber green sepia blueprint, `auto:N` (median cut from the image), or any `"#hex,#hex,…"` list.

## Color in the terminal

<p align="center">
  <img src="assets/ansi-demo.svg" width="563"
       alt="Terminal window showing a Windows Spotlight wallpaper rendered as Game Boy green half-block ANSI art by ditherlab">
</p>

<sub>`ditherlab ansi photo.jpg -w 64 -p gb` — truecolor `▀` half-blocks (two pixels per character), here quantized to the Game Boy palette. The image is a real captured run, rendered to SVG with [runshot](https://github.com/daronthedragon/runshot). Raw escapes: [examples/sphere.ans](examples/sphere.ans).</sub>

## The other direction: decoding

`decode` turns art back into pixels. Braille decodes losslessly (each character carries 8 exact bits); ramp art decodes by character density with automatic charset detection; ANSI art decodes to full color, including 256-color and 16-color escapes from files in the wild.

```bash
ditherlab braille --demo -w 40 -o art.txt
ditherlab decode art.txt -o back.png --scale 4
```

Round-tripping is tested: encode → decode → encode reproduces the identical braille art.

## Edge mode

```
                ---------------\
             --------------------\\
           /////            /---\\\\\
         ////             ||||| --\\\\\
        //               ||||||||| -\\\\
       //                //|||||||||-\\\\
       /               ////////||||||\\|\
      //\            /////////////||| |||\
```

<sub>From `ditherlab edge --demo -w 56` (blank margin rows trimmed) — Sobel orientation mapped to stroke characters. Full output in [examples/sphere-edge.txt](examples/sphere-edge.txt).</sub>

## Banners

```
██████        ██████    ██████████  ██      ██
██    ██        ██          ██      ██      ██
██      ██      ██          ██      ██      ██
██      ██      ██          ██      ██████████
██      ██      ██          ██      ██      ██
██    ██        ██          ██      ██      ██
██████        ██████        ██      ██      ██
```

<sub>`ditherlab text "DITH"` — 5×7 bitmap font, A–Z 0–9 punctuation, three output styles. Full-name banner in [examples/banner.txt](examples/banner.txt).</sub>

## The agent skill

`skill/SKILL.md` teaches a coding agent (Claude Code or anything that reads
skills) to *generate* art with this tool instead of hand-typing guesses, to
pick sane widths per medium, and to decode pasted art before opining about
it. Install by copying:

```bash
cp -r ditherlab/skill ~/.claude/skills/ascii-art
```

The skill ships with an eval (`skill/eval.json`, runnable with
[skillsmith](https://github.com/daronthedragon/skillsmith)) that measures the
behaviour delta with and without it. The eval's prompts never name the tool —
they measure whether the skill makes an agent *discover* and use it — so
`ditherlab` must be on PATH (`npm link`) before running the eval.

## Development

```bash
npm test
```

23 tests, `node:test`, no dev dependencies either: dither math (kernel energy
conservation, Bayer and blue-noise matrix properties, Hilbert coverage,
palette purity, auto-palette bounds), exact braille / quadrant / sextant and
PNG round-trips, ANSI encode/decode fidelity, HTML/SVG export, hand-built BMP
fixtures, CLI end-to-end including stdin decoding. `web/qa.html` drives every
control of the UI in a real browser and prints a JSON report.

Layout: `src/core.js` (grayscale + dither engine + palettes) and
`src/artcodec.js` (encoders/decoders/font) are pure and shared verbatim by the
browser and Node. `src/imageio.js` is the Node-only file I/O (PNG codec
written from the spec, BMP, PNM, ffmpeg fallback). `bin/ditherlab.js` is the
CLI, `web/` is the UI, no build step anywhere.

## License

MIT
