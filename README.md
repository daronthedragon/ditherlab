<div align="center">

# ditherlab

**Dithering & ASCII art, both directions: image, video, webcam, or 3D scene → braille / ASCII / ANSI / animated GIF, and art → image again. Local web UI, CLI, MCP server, and an agent skill with themes it can teach itself. Zero dependencies.**

[![Zero dependencies](https://img.shields.io/badge/runtime%20deps-0-blueviolet)](package.json)
[![Node](https://img.shields.io/badge/Node-%E2%89%A518-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-31%20passing-brightgreen)](#development)
[![Live](https://img.shields.io/badge/web%20UI-live-7ee0b4)](https://daronthedragon.github.io/ditherlab/web/)
[![MCP](https://img.shields.io/badge/MCP-server-8a7bff)](#agents-cli-mcp-skill-themes)
[![License](https://img.shields.io/badge/license-MIT-black)](LICENSE)

</div>

---

<p align="center">
  <img src="assets/torus-spin.gif" width="360"
       alt="Animated GIF: a ray-marched torus spinning, rendered as shaded braille dots by ditherlab">
</p>

<sub>`ditherlab 3d torus --spin --rx 1.1 --ry 0.4 -w 60 -o torus.gif` — a signed-distance torus ray-marched, Blinn-Phong shaded, Floyd–Steinberg dithered into braille, encoded to GIF by the tool's own encoder. 36 frames, 229 KB, no dependencies involved anywhere in that sentence.</sub>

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

It's also an agent toolkit: a [skill](#agents-cli-mcp-skill-themes) with measured references on ASCII/3D technique, an MCP server, and **themes** — named looks with tool settings *and* hand-drawing rules — that the agent applies with `--theme` and extends with `theme save`, so taste accumulates across sessions instead of being re-guessed.

## Quick start

No install, no build, no dependencies. Node 18+ for the CLI.

```bash
git clone https://github.com/daronthedragon/ditherlab.git
```

**Web UI** — use it live at **https://daronthedragon.github.io/ditherlab/web/**, open `web/index.html` in a browser, or serve it (installable as a PWA, works offline):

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
| `ditherlab shape <img>` | **glyph-shape matching** — each cell picks the glyph whose bitmap fits the pixels, so strokes follow edges (the "ASCII shader" look) |
| `ditherlab braille <img>` | 2×4 braille dots — highest detail per character |
| `ditherlab blocks <img>` | `░▒▓█` shade blocks |
| `ditherlab half <img>` | mono `▀▄█` half-blocks, 2 pixels per character |
| `ditherlab quadrant <img>` | `▘▝▖▗▚▞` quadrant blocks, 2×2 pixels per character |
| `ditherlab sextant <img>` | 2×3 sextant blocks (Unicode 13, needs a modern font) |
| `ditherlab ansi <img>` | truecolor ANSI half-blocks for terminals (`-p gb` to quantize) |
| `ditherlab 3d [shape]` | ray-marched sphere / torus / box / cylinder / capsule / octahedron / scene → any mode; `--rx --ry --rz --zoom`, `--spin` |
| `ditherlab play <video\|gif>` | animate in the terminal, or `-o out.gif` / `out.txt` (ffmpeg); `--demo` animates the test scene |
| `ditherlab color <img>` | ramp characters with a truecolor foreground per cell |
| `ditherlab edge <img>` | Sobel edge sketch with `-\|/\` strokes |
| `ditherlab dither <img> -o out.png` | dithered image file (`-p bw gray4 gray16 gb cga amber green` or `"#hex,#hex"`) |
| `ditherlab decode <art.txt> -o out.png` | ASCII / braille / quadrant / sextant / ANSI art → image (auto-detects; stdin works) |
| `ditherlab render <art.txt> -o art.png` | a *picture of the art* (glyphs rasterized); `.gif` for form-feed-separated flipbooks |
| `ditherlab undither <img> -o out.png` | blur a dithered image back into the tones that produced it (`--radius`) |
| `ditherlab text "MSG"` | 5×7 banner (`--style block\|half\|braille`, `--scale N`) |
| `ditherlab demo [mode]` | render the built-in test scene, no image needed |
| `ditherlab info` | list modes, algorithms, charsets, palettes |
| `ditherlab serve [port]` | open the local web UI |
| `ditherlab themes` · `theme show\|save\|remove` | list, inspect, teach, forget themes (see below) |
| `ditherlab mcp` | run as an MCP server over stdio |

Common flags: `-w` width in chars, `-a` algorithm, `--theme <name>`, `--strength`, `--color` (truecolor cells for braille/half/quadrant/sextant), `--edges`, `--frame single|double|round|heavy|ascii --title …`, `--invert`, `--paper`, `--brightness/--contrast/--gamma/--sharpen/--blur`, `--threshold`, `--seed`, `--json`, `-o` — text modes write `.txt .ans .html .svg .png` by extension.

**Algorithms:** floyd-steinberg (default), atkinson, jjn, stucki, burkes, sierra, sierra-lite, stevenson-arce, riemersma (Hilbert curve), bayer2/4/8/16, halftone, halftone8, bluenoise (64×64 void-and-cluster, generated at runtime), random, none.

**Palettes:** bw gray4 gray16 gb cga ega pico8 c64 zx rgb8 amber green sepia blueprint, `auto:N` (median cut from the image), or any `"#hex,#hex,…"` list.

## Color in the terminal

<p align="center">
  <img src="assets/ansi-demo.svg" width="563"
       alt="Terminal window showing a Windows Spotlight wallpaper rendered as Game Boy green half-block ANSI art by ditherlab">
</p>

<sub>`ditherlab ansi photo.jpg -w 64 -p gb` — truecolor `▀` half-blocks (two pixels per character), here quantized to the Game Boy palette. The image is a real captured run, rendered to SVG with [runshot](https://github.com/daronthedragon/runshot). Raw escapes: [examples/sphere.ans](examples/sphere.ans).</sub>

## Shape mode: strokes that follow the image

```
                       ____
                __4######@00###66._
             __###############@050$+_.
           _###0#################0#0#&#0+_
          =$##$00$5##########0#@#$#8#$#&.
         #0#$00#0*#2@$@@$##$@0#0$#&$#004#0#$_
        @80%?8@4/('<&)''\\%"%37038#@$94@@07%0#3,
        50("> /       ?\> ^"^'"#""<$0@@0@@0/\]"^\
        $7+,                  '\&\-7@@/\\//22</> "
        #<                        )))3^^&^,^^9<^ \'
        ^                           ''(^( ^(/ !!
                                        '<?//) \
         <                                   \
          ^
                      _^@@&,_
                     />#%#$####=66@4>
                  /)!<#&########0###*
                  / !^*$#######0#052%>\
                     "(4$@000##500@0[<\>
                         "### The other direction: decoding7$907#[( \
                            " "?/'^'
```

<sub>`ditherlab 3d torus --rx 0.9 --ry 0.6 -w 56 --mode shape` — every 6×8 cell picks the glyph whose bitmap best matches its pixels (least squares against the 5×7 font), blended with a dithered tone target. Contours become `( ) / \\ < > ^ '` and tone becomes `$ @ # 0`, without anyone choosing characters.</sub>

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

## Agents: CLI, MCP, skill, themes

Three ways in, one core:

- **CLI** — everything above; `--json` returns `{text, cols, rows, mode, command}`.
- **MCP server** — `claude mcp add ditherlab -- node /path/to/ditherlab/src/mcp.js` (or any MCP client). Tools: `render_text_art`, `render_3d`, `banner`, `decode_art` (returns the image inline), `render_art_image`, `dither_image`, `list_themes`, `save_theme`, `info`. Zero-dependency JSON-RPC over stdio.
- **Skill** — `skill/SKILL.md` + `skill/references/` teach an agent *when* to use the tool, *how* to pick mode/width per medium, how to compute 3D and geometry into pixels before encoding, and how to hand-draw with measured technique when a diagram is the right answer:
  - `references/ascii-fundamentals.md` — the 1:2 cell, measured glyph densities, stroke vocabulary, Unicode families, medium limits
  - `references/3d-and-shading.md` — `ditherlab 3d`, the ten-line PGM compute-first method, isometric/perspective, shading order, materials
  - `references/freehand.md` — grid passes, block letters, frames, tiny icons, diagrams, a failure table
  - `references/themes.md` — the theme schema and the self-teaching loop

  Install: `cp -r ditherlab/skill ~/.claude/skills/ascii-art`.

**Themes** are how you configure the agent's approach and how it learns. A theme bundles tool settings with freehand guidance (ramp, strokes, rules) and a `use_when`:

```
ditherlab themes                                   # readme terminal sketch retro-gb pico8 newsprint blueprint 1bit-mac amber 3d-wire
ditherlab shape face.jpg --theme sketch            # apply; explicit flags still win
ditherlab theme save moody-portrait --mode shape -w 100 --strength 0.3 --contrast 0.25 \
  --desc "High-contrast pen portrait" --use-when "faces on dark backgrounds" \
  --rule "keep the lit side nearly empty|never fill hair solid"
```

Shipped themes live in `skill/themes.json`; learned ones in `~/.ditherlab/themes.json` (override by name); `~/.ditherlab/config.json` sets defaults under everything. Resolution: defaults → theme → flags. The web UI's preset chips and Themes tab read the same file.

The skill ships with an eval (`skill/eval.json`, runnable with [skillsmith](https://github.com/daronthedragon/skillsmith)); `ditherlab` must be on PATH (`npm link`) since the prompts never name the tool.

## Development

```bash
npm test
```

31 tests, `node:test`, no dev dependencies either: dither math (kernel energy
conservation, Bayer and blue-noise matrix properties, Hilbert coverage,
palette purity, auto-palette bounds), exact braille / quadrant / sextant and
PNG round-trips, ANSI encode/decode fidelity, HTML/SVG export, GIF LZW verified
against a reference decoder, 3D renderer geometry, shape-mode behaviour, theme
resolution, the MCP handler, hand-built BMP fixtures, CLI end-to-end.
`web/qa.html` drives every control of the UI in a real browser and prints a
JSON report. CI runs the suite on every push; Pages deploys the UI.

Layout: `src/core.js` (tone pipeline, 18 dither algorithms, palettes, filters,
SDF 3D renderer), `src/artcodec.js` (encoders, decoders, shape matcher,
rasterizer, exporters), `src/gif.js` (GIF89a encoder) are pure and shared
verbatim by the browser and Node. `src/imageio.js` is Node-only file I/O (PNG
codec from the spec, BMP, PNM, ffmpeg fallback + frame streaming),
`src/themes.js` the theme store, `src/mcp.js` the MCP server. `bin/ditherlab.js`
is the CLI, `web/` the UI (with a render worker and a PWA shell). No build
step anywhere.

## License

MIT
