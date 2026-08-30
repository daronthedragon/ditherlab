<div align="center">

# ditherlab

**Dithering & ASCII art, both directions: image, video, webcam, 2D scene description, 3D scene, Mermaid flowchart, table, tree, or FIGlet banner → braille / ASCII / symbol-matched ANSI / animated GIF / asciinema, and art → image again. Built-in PNG + JPEG + GIF decoding, auto-tuned settings, exact-font glyph matching, a self-scoring loop, and real pixels in terminals that can show them (kitty / iTerm2 / sixel). Local web UI, CLI, MCP server, and an agent skill with themes, exemplars, and references. Zero dependencies — really: photos and GIFs need no ffmpeg.**

[![Zero dependencies](https://img.shields.io/badge/runtime%20deps-0-blueviolet)](package.json)
[![Node](https://img.shields.io/badge/Node-%E2%89%A518-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-116%20passing-brightgreen)](#development)
[![Showcase](https://img.shields.io/badge/showcase-every%20theme%20%26%20mode-ff8fc8)](https://daronthedragon.github.io/ditherlab/web/showcase.html)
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

Drag, paste (Ctrl+V), drop a video, or point a webcam at it; pick a theme chip or dial in the mode, dither, tone and palette; hit **auto ✦** to let it search; copy the art (text or PNG), the equivalent CLI line, or a share link; record the preview to an animated GIF. Tabs: Text art, Compare (every algorithm / mode / palette side by side), Dithered image, Scene (the DSL editor with live preview), 3D (spin, extruded text), Decode (with an undither slider), Banner (bitmap font or any browser font through the pipeline), Themes. The **exact font** toggle matches shapes against your actual display font's glyphs, and download ▾ → glyph atlas exports that font for the CLI.

<p align="center">
  <img src="assets/web-ui.png" width="900"
       alt="ditherlab web UI: sidebar with source, presets, output, dither and tone panels; main stage showing the demo scene as PICO-8 palette truecolor half-block art, with the equivalent CLI command in the status bar">
</p>

<sub>The web UI rendering the demo scene through the PICO-8 preset. Real screenshot, .</sub>

**CLI** — run directly or put it on PATH with `npm link`:

```bash
node ditherlab/bin/ditherlab.js braille photo.jpg -w 70
```

PNG, **JPEG (baseline + progressive, EXIF-rotated)**, **GIF (every frame: disposal, transparency, interlace)**, BMP, PGM/PPM decode with zero dependencies — the JPEG decoder is ~350 lines and measures 60+ dB PSNR against ffmpeg on 4:4:4 files; the GIF decoder reproduces this tool's own encoder output frame-exactly and matches ffmpeg on files from the wild. WebP/TIFF/video use `ffmpeg` if it is on PATH.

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
| `ditherlab symbols <img>` | **per-cell symbol matching**: every 4×8 cell tries ~300 glyphs (blocks, eighths, quadrants, triangles, diamonds, braille…) with its optimal fg+bg pair — the chafa approach; `--symbols blocks,ascii,lines,all`, `--mono` |
| `ditherlab flow\|hatch\|stipple <img>` | **unique structural modes**: `flow` traces streamlines along the structure tensor (strokes wrap around forms, flat areas stay empty), `hatch` is pen-and-ink engraving (7 tone bands, sparse ╱ → ╳ → █, contours follow edges), `stipple` is blue-noise dotting · • ● |
| `ditherlab gen <kind>` | **generative art from nothing**, seeded + reproducible: `attractor` (de Jong chaos — auto-rejects collapsed orbits), `plant` (L-system tree), `maze` (perfect, lint-clean, `--solve`), `truchet` (10 PRINT; arcs/blocks/pipes tilesets), `plasma`, `automaton` (`--rule 0..255`), `rose` (rhodonea / Lissajous); image kinds render through any mode |
| `ditherlab 3d [shape]` | ray-marched sphere / torus / box / cylinder / capsule / octahedron → any mode; `--rx --ry --rz --zoom`, `--spin`; `--text "GO"` extrudes letters, `--extrude logo.png` a bitmap, `--scene "sphere s=1.1; box op=subtract"` composes with CSG |
| `ditherlab draw <scene.txt>` | **2D scene DSL** (`rect circle ellipse line poly text`, fills/strokes/shading, units 0–100) → any mode; `--example house\|rocket\|face\|cup\|planet` |
| `ditherlab auto <img>` | **auto-tune**: search ~100 settings, score each by how much source structure survives the round trip, print the best art + its command; `--save-theme` |
| `ditherlab score <art> <img>` | 0..1 structural score of any art against an image — judge an attempt (yours or the tool's) before shipping it |
| `ditherlab inspect <img>` | facts before rendering: tones, colorfulness, transparency, edge density, dominant colors, suggested flags, width for 24/40 rows |
| `ditherlab gallery [name\|tag]` | 37 exemplars (30 hand-authored, 7 generated with their commands) with proportion/stroke notes (cat, rocket, house, heart, frames, shaded sphere, isometric cube…) |
| `ditherlab font <atlas.json>` | install a glyph atlas exported from the web UI — `shape` and `render` then match that exact font |
| `ditherlab fx <img>` | **cinematic motion**: camera moves (`--camera ken-burns\|crash-zoom\|dolly-in\|pull-back\|pan\|tilt\|handheld\|vertigo` or `"t:x,y,zoom"` keyframes), reveals (`--reveal typewriter\|scan\|dissolve\|matrix`), layers (`--fx glitch,rain,snow,stars,fireworks`), one-word `--preset`s; `-o out.gif\|.cast\|.txt`, `--crt` phosphor post; `--art` animates finished art, `--shape … --spin-3d` orbits real 3D |
| `ditherlab play <video\|gif>` | animate in the terminal, or `-o out.gif` / `out.cast` (asciinema v2) / `out.txt` (GIF natively, video via ffmpeg); `--demo` animates the test scene |
| `ditherlab show <img>` | **real pixels** in terminals that support them — kitty graphics, iTerm2 inline images, or sixel (dithered with `-p`/`-a`/`--colors N` first); falls back to text art in pipes and plain terminals. `sixel` / `kitty` / `iterm` force a protocol |
| `ditherlab term` | what this terminal supports (truecolor, kitty, iTerm2, sixel, unicode) and the best protocol; `--json` |
| `ditherlab color <img>` | ramp characters with a truecolor foreground per cell |
| `ditherlab edge <img>` | Sobel edge sketch with `-\|/\` strokes |
| `ditherlab dither <img> -o out.png` | dithered image file (`-p bw gray4 gray16 gb cga amber green` or `"#hex,#hex"`) |
| `ditherlab decode <art.txt> -o out.png` | ASCII / braille / quadrant / sextant / ANSI art → image (auto-detects; stdin works) |
| `ditherlab render <art.txt> -o art.png` | a *picture of the art* (glyphs rasterized); `.gif` for form-feed-separated flipbooks |
| `ditherlab undither <img> -o out.png` | blur a dithered image back into the tones that produced it (`--radius`) |
| `ditherlab text "MSG"` | banner: 5×7 bitmap by default, `--font mono` for real 8×16 glyphs with lowercase (`--style block\|shadow\|half\|braille\|quadrant`, `--scale N`), `--font slant` for FIGlet |
| `ditherlab figlet "MSG"` | **real FIGlet**: 15 classic fonts bundled (standard, slant, small, big, banner, shadow, script, mini, block, lean, digital, bubble…), full smushing — output matches figlet; `-f any.flf` loads more, `--list`, `--width`, `--center` |
| `ditherlab diagram <src>` | **diagrams → text, auto-detected**: flowcharts (`graph TD`, `subgraph…end` drawn as labeled containers), **sequence diagrams** (`A->>B: msg`, notes, loop/alt, activations, autonumber), **state diagrams** (`[*]`), **timelines**, **mindmaps** — layered layout, correct junctions; `--style rounded\|double\|heavy\|ascii\|shadow\|sketch`, `--color` (ANSI per node), `-o out.png` |
| `ditherlab chart <src>` | bar charts from CSV/markdown/JSON with sub-cell block precision (`▏▎▍▌▋▊▉█`); `--dir TB` columns, `--spark` one-liner, `--sorted` |
| `ditherlab table <src>` | box-drawing table from markdown / CSV / TSV / JSON; numbers right-align, CJK/emoji measured, `--max-width` wraps; `--style markdown\|minimal` too |
| `ditherlab tree <src>` | `├──` tree from indented text, JSON, or a directory (`--depth`) |
| `ditherlab box "text"` | boxed note: `--title --style --align --shape rect\|round\|stadium\|diamond` |
| `ditherlab lint <art>` | **check text art**: tabs, BOM, zero-width and double-width chars, ragged frames, box-drawing junctions that don't connect; `--fix [--pad --junctions]` repairs, `--ascii`/`--unicode` convert line styles, `--strict` |
| `ditherlab tui <img>` | interactive terminal explorer — keys cycle mode, width, algorithm, tone, palette, theme; prints the command on quit |
| `ditherlab side a.txt b.txt` | join arts side by side with optional titles (before/after) |
| `ditherlab demo [mode]` | render the built-in test scene, no image needed |
| `ditherlab info` | list modes, algorithms, charsets, palettes |
| `ditherlab serve [port]` | open the local web UI |
| `ditherlab themes` · `theme show\|save\|remove` | list, inspect, teach, forget themes (see below) |
| `ditherlab mcp` | run as an MCP server over stdio |

Common flags: `-w` width in chars (defaults to the terminal width on a TTY), `--rows N` (cap the height), `--colors 16|256|true` (terminal color depth), `--bg #hex` (composite transparency), `--trim` (crop uniform borders), `--rotate 90|180|270`, `--flip`, `-a` algorithm, `--theme <name>`, `--levels` (auto-levels), `--clahe 0..1` (local contrast), `--font bitmap|mono`, `--strength`, `--color` (truecolor cells for braille/half/quadrant/sextant), `--edges`, `--frame single|double|round|heavy|ascii --title …`, `--invert`, `--paper`, `--brightness/--contrast/--gamma/--sharpen/--blur`, `--threshold`, `--seed`, `--json`, `-o` — text modes write `.txt .ans .html .svg .png` by extension.

**Algorithms:** floyd-steinberg (default), atkinson, jjn, stucki, burkes, sierra, sierra-lite, stevenson-arce, riemersma (Hilbert curve), bayer2/4/8/16, halftone, halftone8, bluenoise (64×64 void-and-cluster, generated at runtime), random, none.

**Palettes:** bw gray4 gray16 gb cga ega pico8 c64 zx rgb8 amber green sepia blueprint, `auto:N` (median cut from the image), or any `"#hex,#hex,…"` list.

## Color in the terminal

<p align="center">
  <img src="assets/ansi-demo.svg" width="563"
       alt="Terminal window showing a Windows Spotlight wallpaper rendered as Game Boy green half-block ANSI art by ditherlab">
</p>

<sub>`ditherlab ansi photo.jpg -w 64 -p gb` — truecolor `▀` half-blocks (two pixels per character), here quantized to the Game Boy palette. The image is a real captured run, rendered to SVG with [runshot](https://github.com/daronthedragon/runshot). Raw escapes: [examples/sphere.ans](examples/sphere.ans).</sub>

## Unique art: structure-following strokes and generative pieces

Every image-to-ASCII converter maps tone to characters. `flow` does something different: it computes the image's structure tensor, seeds strokes where there is form, and traces streamlines along it — so the characters *wrap around* the subject like pen strokes, and flat areas stay honestly empty:

```
                 ─ ───────
             ╱────────────────╲╲
            ╱╱╱╱─────────────╲╲╲╲╲╲
          ╱╱╱╱           ╲─╲╲╲╲╲╲╲╲╲
                             ╲╲╲╲╲╲╲╲╲
                               ╲╲╲╲╲╲╲╲
                                 ╲││╲╲╲
                                  ││││││
                                  ││││││
                                   │││││
                                   │││││
       │╲                         ││││││
       ││╲                       ╱│╱│││
        │╲╲                     ╱╱╱╱╱│╱────╱────╱───
        │╲╲╲╲╲                ╱╱╱╱╱──│──────────│───
         ╲╲╲╲╲╲╲─           ╱╱╱╱│╱ ──│   ─── │─││
          ╲╲╲╲╲╲╲──────────╱╱╱│ │  ─────       │────
              ╲╲───────────╱╱   │ │         │   │───
                                │     ──   ──│  ────
                              ╱─│──  │  │     ──────
                              │││││─────│─   │─  ───
                              │╲││─  ││─│─│  │ ││───
                              │╱││││ │  │ │── ─│
                               ││││ ││  │ │    │ │
```

<sub>`ditherlab flow --demo -w 52` — streamlines follow the sphere's contour; nothing is drawn where there is no structure. Orientation is tested: vertical stripes must yield `│` strokes.</sub>

`hatch` is a seven-band pen-and-ink engraving (bare paper → `.` → spaced `╱` → dense `╱` → `╳` → `▓` → `█`, with contours overriding on strong edges — and only on real edges, not smooth ramps: the override requires the gradient to beat 2.5× the image median). `stipple` places `· • ●` through the blue-noise mask, so dots never clump — the sparse band is tested for zero 2×2 blocks.

And `gen` makes art from nothing, deterministically:

```
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⡠⡐⡐⠠⡀⡀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⢀⣋⠆⡠⠔⡑⠌⠊⡢⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⡀⠠⠀⠄⠠⡒⢐⠜⠀⠀⡀⠀⠂⠠⠑⡐⠀⠀⡀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⣀⢄⢄⢄⠄⡂⡁⡠⠀⡂⡐⡈⡰⡡⠂⡀⠄⠀⡀⠠⠀⢀⠐⠨⠂⠅⠄⠅⠀⠀⠀
⠀⠀⠀⠀⠀⠀⡄⡊⡑⡀⠄⢔⠰⡐⡠⠀⠁⠁⠀⡂⠄⡪⠂⠀⠀⠀⠀⠀⠀⠀⠀⠀⠡⠡⢁⠀⠐⠀⠀⠀
⠀⠀⠀⠀⡠⡏⠄⠂⠔⡐⠅⢔⠨⡀⡈⢢⠨⡀⡅⢄⢀⡃⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⢁⢂⠂⠄⠐⠀⠀
⠀⠀⢀⠜⠨⡐⠨⠠⢐⠡⠁⡁⠡⡃⢕⠠⢑⢎⡪⠁⠕⠘⠨⠁⢃⡑⡐⡐⡐⠄⡀⡀⠀⠀⠐⡈⢂⠠⠈⠀
⠀⠀⢎⢊⠄⡅⠠⢀⠐⡈⠌⠀⡁⠄⢁⠨⠀⡘⠔⡨⠔⠐⡈⢈⢂⢌⢔⠢⡂⠁⡐⢨⠐⡠⠀⢂⢂⢂⠁⠀
⠀⡨⠁⠂⠈⠌⠆⠄⠠⠠⠁⢐⠠⠐⠠⠠⠀⢂⠑⡜⠐⠐⠈⠠⠂⠁⠀⠈⠒⠅⡢⢁⠑⠈⠐⠀⠨⡀⢂⠀
⢀⠆⠀⠂⠀⠀⠈⠈⠌⢀⠁⡀⠠⠁⠀⠀⢀⢐⠌⠂⠄⠠⠨⠈⠀⠀⠀⠀⠀⠀⠀⠐⠐⠐⠠⢁⢀⢀⠢⡂
⢰⠀⠀⠀⡀⠠⢀⠀⡀⡀⠄⡐⠠⠂⠊⡐⠁⠁⠀⠨⢂⠔⢁⠂⠔⠀⢂⠂⠂⠂⠂⠂⠂⡂⠂⠂⠁⠑⡨⠃
⠸⡀⠅⠐⠀⠂⠂⠈⠀⠄⠀⠀⠂⠈⠀⠀⠀⠀⠂⠐⢱⠋⡒⠐⠀⠁⠀⠀⠄⠁⢀⠐⡀⠄⠄⠑⠈⠀⠀⠀
⢱⢁⠄⠀⠂⠄⠀⠂⠀⠀⠀⠀⠀⠀⠀⠀⠀⡀⠀⠈⡔⡈⡀⠄⠄⠔⠐⠁⠀⠁⠁⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠐⢪⠨⠀⡀⠀⠀⠀⠀⠀⢀⠀⡀⡀⡀⠠⢀⡠⡤⢊⠂⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠑⠡⠠⠢⡒⢕⠑⡁⠑⠈⠄⠄⢀⠁⡈⠂⡂⢔⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠁⠈⠈⠐⠒⠐⢂⠂⡂⠕⢨⢢⠂⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠃⠣⠀⠄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
```

<p align="center">
  <img src="assets/attractor-morph.svg" width="520"
       alt="Looping animated SVG of a de Jong strange attractor rendered in braille, its parameters morphing continuously — made by ditherlab fx --gen attractor">
</p>

<sub>`ditherlab gen attractor --seed 42 -w 56` — a de Jong strange attractor; seeds whose orbits collapse are auto-rejected, so every seed gives a real form. Also: `plant`, `maze --solve`, `truchet --tiles arcs`, `plasma`, `automaton --rule 90` (Sierpinski, verified cell-by-cell in tests), `rose --lissajous 3,2`. All three structural modes take `--color` (truecolor per cell; stripping the escapes reproduces the plain render byte-identically), and the generative pieces animate: `ditherlab fx --gen attractor -o morph.gif` morphs the parameters over the loop, `--gen plasma` drifts, `--gen automaton` grows row by row, `--gen rose` spins.</sub>

## Director: cinematic motion, honestly

<p align="center">
  <img src="assets/director-finale.gif" width="560"
       alt="Animated terminal art: the demo scene pulls back while fireworks burst over it — rendered by ditherlab fx, preset finale">
</p>

<sub>`ditherlab fx --demo --preset finale --frames 24 -w 56 -o director-finale.gif` — a pull-back camera with fireworks bursting over the art. Real output.</sub>

`fx` animates with the vocabulary of camera work — crash-zoom, ken-burns, dolly-in, pull-back, vertigo (dolly-zoom stretch), handheld, or explicit `t:x,y,zoom` keyframes — and every frame is a real crop dithered through the ordinary pipeline, so nothing is faked. Reveals (`typewriter`, `scan`, `dissolve`, `matrix` katakana rain that leaves the art behind — tested to finish byte-identical to the plain render), particle layers (rain/snow/stars fill only empty cells; fireworks burst over the ink), and `glitch` in seeded bursts. `--crt` post-processes GIF exports with scanlines, phosphor glow, and a vignette. Everything is deterministic per `--seed`.

The web UI's **Director** tab is the same engine live: preset chips, a timeline scrubber, CRT toggle, and exports to GIF, WebM (browser-native MediaRecorder — still zero dependencies), or an asciinema `.cast` on the clipboard. The CLI adds a fourth: `-o out.svg` writes a looping **animated SVG** — crisp text, small files, plays in GitHub READMEs with no JS (the hero above is one). The UI also gained a command palette (`Ctrl+K`: tabs, modes, algorithms, actions) and themed browser surfaces (selection, caret, scrollbars).

## Terminal graphics: pixels when the terminal can

Text art is a fallback; many terminals display real images. `ditherlab term` asks the terminal (kitty graphics query + DA1 for sixel, then environment heuristics) and `ditherlab show photo.jpg` sends the image the best way it can: **kitty** (kitty, WezTerm, Ghostty, Konsole), **iTerm2** inline images, or **sixel** (xterm, mlterm, foot, mintty, Windows Terminal 1.22+, VS Code). Sixel is palettized, so the dithering pipeline is the point: `ditherlab show photo.jpg --protocol sixel -p auto:64 -a floyd-steinberg` or `-p gb -a bayer4` for the retro look. In a pipe or a plain terminal `show` prints text art instead, so scripts can always call it. The sixel encoder is verified index-exact by a built-in decoder (`term.decodeSixel`); the kitty path chunks a PNG (4 KiB base64 pieces); iTerm2 uses OSC 1337.

Classic ANSI art from the BBS era (`.ans` / `.nfo`) is CP437, not UTF-8: `decode`, `render`, `score` and `side` read it transparently (SAUCE trailer stripped), so `ditherlab render old.ans -o old.png` gives you a faithful picture of a 1994 file. Wide characters (CJK, emoji) are measured correctly in `frame` and `side`.

## Structured text: five diagram kinds, charts, tables, trees, banners

Hand-aligning arrows is where text art goes to die. `diagram` takes the Mermaid you already write and auto-detects the kind: **flowcharts** (longest-path layering, barycenter crossing reduction, orthogonal edges on tracks with real `├ ┬ ┼` junctions, loop-backs beside the port, `subgraph … end` drawn as labeled dashed containers kept disjoint by a layer-compaction pass), **sequence diagrams** (lifelines, solid/dashed/async/lost arrows, self-messages, ┃ activation bars, notes, loop/alt/opt/par frames, autonumber), **state diagrams** (`[*]` → ● / ◉), **timelines**, and **mindmaps** (a mirrored horizontal tree — the left side is built leftward, never string-reversed). `--style ascii` keeps everything to `+-|`; `shadow` adds ▒ drop shadows only into empty cells; `sketch` is a seeded hand-drawn look; `--color` assigns each node a golden-angle ANSI color — tested to strip back byte-identical to the plain render. Junction correctness is tested: every rendered chart must pass the linter with zero connectivity warnings.

```
  ┌───────┐          ┌─────────┐
  │ User  │          │ Server  │
  └───────┘          └─────────┘
      │                   │
      │  1. POST /login   │
      │──────────────────▶│
      │                   │
      │  2. 200 + token   ┃
      │◀╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┃
      │                   ┃
      │┌────────────────┐ │
      ││ session starts │ │
      │└────────────────┘ │
      │                   │
      │                   │
```

<sub>`ditherlab diagram seq.mmd` — a Mermaid sequence diagram: activation bar, dashed reply, a note. Real output.</sub>

```

┌╌ API layer ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐ ┌╌ Storage ╌┐
┆                   ┌──────┐ ┆ ┆ ┌────┐    ┆
┆             ┌────▶│ Auth │─┼─┼▶│ DB │    ┆
┆ ┌─────────┐ │     └──────┘ ┆ ┆ └────┘    ┆
┆ │ Gateway │─┤              ┆ ┆           ┆
┆ └─────────┘ │              ┆ ┆ ┌───────┐ ┆
└╌╌╌╌╌╌╌╌╌╌╌╌╌┴──────────────┴─┼▶│ Cache │ ┆
                               ┆ └───────┘ ┆
                               └╌╌╌╌╌╌╌╌╌╌╌┘
```

<sub>`ditherlab diagram arch.mmd` — `subgraph` containers, drawn disjoint and lint-clean.</sub>

```
 flowchart ─┬ Diagrams ─╮           ╭─ Art ┬─ braille
  sequence ─╯          ├─(ditherlab)─┤     ╰─ symbols
                Agents ─╯           ╰─ Motion ── cameras
```

<sub>`ditherlab mindmap map.txt` — branches alternate sides around the root.</sub>

`chart` turns CSV / markdown / JSON into bars with sub-cell precision — each bar ends in the exact eighth-block (`▏▎▍▌▋▊▉`), so a 51/62 ratio is honest to within one character cell; `--dir TB` gives columns (`▁▂▃▄▅▆▇█`), `--spark` a one-line sparkline:

```
JS     ▕███████████████████████████████████ 62
Python ▕████████████████████████████▊       51
Rust   ▕███████▍                            13
Go     ▕██████▎                             11
```

```
            ╭──────╮
╭──────╮ ╭─▶│ Test │─╮  ╱────────╲
│      │ │  ╰──────╯ │ │          │ yes ╭──────╮
│ Edit │─╯           ╰▶<  Green?  >────▶│ Ship │
│      │◀──────────────│          │     ╰──────╯
╰──────╯ no             ╲────────╱
```

<sub>`ditherlab diagram "graph LR; A[Edit] --> B[Test]; B --> C{Green?}; C -->|yes| D[Ship]; C -->|no| A" --style rounded` — the loop returns beside the Edit box, the labels sit on their stubs.</sub>

`table` reads markdown (alignment row honoured), CSV/TSV (quoted fields), or JSON, right-aligns numbers by itself and measures wide characters so borders stay straight; `tree` turns indentation, JSON, or a real directory into `├──` art; `box` wraps text with titles and shapes; and `figlet` is a complete FIGlet engine — .flf parser, all five smushing rule classes plus universal smushing, kerning, RTL fonts, zipped fonts, word wrap and centering — verified glyph-for-glyph against figlet across 90 golden renders and all 15 bundled fonts (BSD license, `LICENSES/FIGLET.txt`).

```
       ___ __  __              __      __
  ____/ (_) /_/ /_  ___  _____/ /___ _/ /_
 / __  / / __/ __ \/ _ \/ ___/ / __ `/ __ \
/ /_/ / / /_/ / / /  __/ /  / / /_/ / /_/ /
\__,_/_/\__/_/ /_/\___/_/  /_/\__,_/_.___/
```

`lint` is the reviewer: it catches the misaligned frame *before* you paste it — tabs, BOM, zero-width characters, double-width characters (the classic "lined up in my editor, broken in the terminal"), rows that miss the right border, and any box-drawing character whose arms point at nothing or at a glyph that doesn't connect back — each with the exact character to use instead. `--fix` applies the safe repairs and is idempotent.

## Tone: auto-levels and local contrast

Dithering normally happens on sRGB code values — like everything else in terminals — but `--linear` moves the math into linear light: a 50% gray then dithers to ~21% white pixels (its true luminance) instead of 50%, gradients stop drifting bright, and multi-level output still lands on the sRGB-spaced levels the destination expects. `--oklab` goes further for palette work: candidate colors are compared in OKLab, so `-p gb` maps a dark desaturated blue to the dark green, not to whichever channel-distance happens to be smaller, while error diffusion stays in linear RGB. Both are exact in the ordered-dither path too (the threshold acts on the fractional position between the two nearest levels).

Dithering is only as good as the tones it is fed. `--levels` stretches the 1st–99th percentile to full range (hazy skies and murky interiors come alive; measured +0.02 on the structural score for a foggy 4K wallpaper); `--clahe 0.4` is a CLAHE-lite local-contrast pass (tiled histogram equalization with a clip limit, bilinearly blended) for detail hiding in shadows. `auto` tries `--levels` on its winner as a second stage. Both are sliders in the web UI.

## A real font for banners and pictures of art

`src/font8x16.js` is an 8×16 glyph atlas rendered from Cascadia Mono (OFL; notice in `LICENSES/`). `ditherlab text "hello" --font mono --style half` gives real lowercase banners; `render` and `play -o x.gif` rasterize art with it by default, so a "picture of the art" looks like a terminal, and `shape --font mono` matches against true glyph shapes in Node (the web UI already uses your display font).

## Symbols mode: the chafa approach

<p align="center">
  <img src="assets/symbols-demo.svg" width="563"
       alt="Terminal window showing a Windows Spotlight wallpaper rendered by ditherlab symbols mode: per-cell blocks, triangles and braille with individual foreground and background colors">
</p>

<sub>`ditherlab symbols photo.jpg -w 72` — each character cell is compared against ~300 symbol masks at 4×8 subpixels; for every candidate the optimal foreground/background pair is the mean color under/outside the mask, and the cell keeps the least-squares winner (a small penalty keeps busy braille out of flat areas). Diagonal edges become triangles, gradients become eighth-blocks, fine texture becomes braille. Real captured run, rendered with runshot; in a terminal the glyphs sit flush.</sub>

## Shape mode: strokes that follow the image

```
                       ____
                __4###00#@00###66._
             __###############@050$$+_.
           _###0#################0#0#&#0+_
          #00##9#$0#0#0###########@#$#8#$#&.
         ##@#5004&*$0@#0####$#0#0##&$#004#0#$_
        ##$&8^)>>^7\8?00/7777760##$##@0@@07%0#3,
        ###^><^   ''  / ^\/^\?704##9#&#$0@@@@//"\
        8&^\                  \/"'")\7//0\\\!/>^
        5/(                     \ < \^"^"("\-"'/
        *                           >! ''(?\^ ( ''
        ">                             , ?\  >\
         "                              '


                        ^ /  ,) , -<
                    _/>/\<2<>4^\/&</
                   ><<22$0##@6&4@@@66^
                     !>"$#50$##@@508##/
                       "<>"$%$&$$#)3^/\
                             ^^^^"" '
```

<sub>`ditherlab 3d torus --rx 0.9 --ry 0.6 -w 56 --mode shape` — every 6×8 cell picks the glyph whose bitmap best matches its pixels (least squares against the 5×7 font), blended with a dithered tone target. Contours become `( ) / \\ < > ^ '` and tone becomes `$ @ # 0`, without anyone choosing characters.</sub>

### Geometry first: the scene DSL

```
 .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .
.  .. .. .. .. .. .. .. .. .. .. .. .. .. .. .. .. .. .. ..
. .  .  .  .  .  .  .  .  .  .  .  .  .  .  .:=*#*+-. .  . .
  .  .  .  .  .  .  .  .  .  .  .  .  .  . .=%@@%#*+-.  ..
.. .. .. .. .. .. .. .. ...--:.  .. .. ..  :#%###*+=:...  ..
   .  .  .  .  .  .  .  :-++++=:..  .  .  ..=*++==-....  .
. .  .  .  .  .  .  ..:=+++++++++-.. =+=-.  .::::....  ..  .
. . .. .. .. .. .. :-++++++++++++++=:=+==. .  . ..  .  .  ..
 .  .  .  .  .  .:=++++++++++++++++++==+=  ..  .  .  ..  .
 . .  .  .  . .-++++++++++++++++++++++++=:.  . .  ..  .  ..
.  .. . .. .:=++++++++++++++++++++++++++++=-..  ..  .. ..  .
  . .  .  .::+*****************************-:...  .  .  .  .
..  .. .  .  +#############################:   .  ..  .  ..
.  . .  ..  .+###%%*%%#*##*##*##*##%%%%%###:..  ..  . .. .
  ..  .  . ..+#####*#####*-==-=*###%@%%@###:  .  .  .  .  ..
..  .  ..  . +#*#%%*%%###+.....+###%%%%%###:  .. .. ..  . .
 .  ..  . .  +#########*#+:..:.+####*####*#:..  .  .  . .  .
  ..  ..  . .+####*##*###+:..:.+##*####*###: .  .  . ..  . .
.............+##*########+.:..:+#####*####*-................
:-:::-:::-:::-------------:::::-------------::-::-::-:::-:::
:::-:::-:::-::::::::::::::::::::::::::::::::::::::::::-:::-:
-::::::::::::::-::-::-::::-::-::-::::-::-::::-::-::-::::::::
::-::-::-:-::-:::::::::-::::::::::-:::::::-:::::::-::-::-:::
::::::::::::::::-::-::-::::-::--::::-::-::::-:::-:::::::::-:
```

<sub>`ditherlab draw --example house --mode ascii -w 60 -a atkinson` — eleven lines of primitives (`rect`, `poly`, `circle … shade=sphere`, `line`) rendered to pixels with supersampling, then through the normal pipeline. An agent asked to "draw a house" writes geometry, not characters — and gets the 1:2 cell aspect, the light direction, and the dithering for free.</sub>

```
                                    __
                               #######0_
              ____.          ###########-
            _@######<        #######97""####$
            000####&__   _##[           #######
         ]$:       ###   ###            #######
        ###        '"    ###            #######
        #00        _    <###            #######
       #0#$  #0######   ####            #######
       ###'  9#0###0#   ###$            #######
      _##0        00$   ###'           <#######
      ]##$       ]0#[   ###            4#######
       ##[ _     $0@>  <###            ]#######
         #00#@##$0#@    "?9_____       #####3'"
         "####@@@000       0###########^'"^"
          ""9####0'       ?#$#0########
                            #0##0000#""
                                '"""^
```

<sub>`ditherlab 3d --text "GO" --ry 0.5 --rx 0.2 -w 50 --mode shape` — the 5×7 banner letters become a 2D distance field, extruded into an SDF, ray-marched with soft shadows, then shape-matched. `--scene` composes primitives with union / subtract / intersect / smooth-blend and per-object transforms.</sub>

## Auto-tune: let the tool pick the settings

`ditherlab auto photo.jpg --mode braille -w 80` renders every combination of a small grid (algorithm × contrast × sharpen × threshold × …), decodes each result back to pixels — or rasterizes it, for ramp modes, so glyph legibility counts — and scores it by zero-mean normalized cross-correlation of luminance and of edge maps against the source. Contrast-invariant, so it rewards *structure surviving*, not tonal agreement. ~100 candidates take about half a second; the top three come back as ready-to-run commands, and `--save-theme name --use-when "…"` keeps the winner. The web UI's **auto ✦** button and the MCP `auto_tune` tool do the same.

## The other direction: decoding

`decode` turns art back into pixels. Braille decodes losslessly (each character carries 8 exact bits); ramp art decodes by character density with automatic charset detection; ANSI art decodes to full color, including 256-color and 16-color escapes from files in the wild, and CP437 `.ans`/`.nfo` files are read as such.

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

## Agents: any of them

ditherlab is built to be driven by agents — **any** agent, not one vendor's. Three ways in, one core:

- **CLI** — everything above; `--json` returns `{text, cols, rows, mode, command}`.
- **MCP server** — standard MCP over stdio, so every MCP client works: Cursor, Windsurf, Cline, Roo, VS Code / Copilot agent mode, Zed, Gemini CLI, Codex, Claude, …. `ditherlab agents mcp <client>` prints the exact config for each (and `--write` merges it into `.cursor/mcp.json` / `.vscode/mcp.json` / `.roo/mcp.json` safely); `ditherlab agents mcp claude` prints the `claude mcp add` one-liner. 21 tools: `animate_art` (camera moves/reveals/effects → GIF, .cast, or text frames), `render_text_art`, `render_3d` (primitives, CSG scenes, extruded text), `draw_scene`, `auto_tune`, `score_art`, `banner`, `gallery`, `figlet`, `diagram` (Mermaid → text), `table`, `tree`, `box`, `lint_art` (check/fix/convert pasted art), `decode_art` (returns the image inline), `render_art_image`, `dither_image`, `list_themes`, `save_theme`, `info` — and resources `ditherlab://references/*`, `ditherlab://themes`, `ditherlab://gallery`, `ditherlab://skill`. Zero-dependency JSON-RPC over stdio.
- **Instructions, installed where your agent actually reads them** — one command:

  ```
  ditherlab agents                      # status: which agents are wired, project + global
  ditherlab agents install all          # this project: AGENTS.md section, .cursor/rules/*.mdc,
                                        # .windsurf/rules/, .clinerules/, .roo/rules/,
                                        # .github/copilot-instructions.md, GEMINI.md, .rules (Zed),
                                        # .claude/skills/ascii-art/ — pick one instead of "all" any time
  ditherlab agents install agentsmd --global    # ~/.codex/AGENTS.md (Codex); gemini/claude have --global too
  ditherlab agents md                   # print the document itself, pipe it anywhere else
  ```

  Shared files (`AGENTS.md`, `GEMINI.md`, `copilot-instructions.md`, `.rules`) are edited only inside a `<!-- ditherlab:start/end -->` marked section — installs are idempotent, re-runs update in place, `agents remove` gives you your file back untouched. The document is generated from one source (a when→command table, the rules, pointers to the deep references), so every agent reads the same, current instructions. Agents that follow the [AGENTS.md](https://agents.md) convention (Codex, Jules, Amp, opencode, Cursor, …) are covered by the `agentsmd` target alone.

- **Skill (the deep version)** — `skill/SKILL.md` + `skill/references/` teach an agent *when* to use the tool, *how* to pick mode/width per medium, how to compute 3D and geometry into pixels before encoding, and how to hand-draw with measured technique when a diagram is the right answer:
  - `references/ascii-fundamentals.md` — the 1:2 cell, measured glyph densities, stroke vocabulary, Unicode families, medium limits
  - `references/3d-and-shading.md` — `ditherlab 3d`, the ten-line PGM compute-first method, isometric/perspective, shading order, materials
  - `references/freehand.md` — grid passes, block letters, frames, tiny icons, diagrams, a failure table
  - `references/themes.md` — the theme schema and the self-teaching loop
  - `gallery.json` — 37 exemplars with notes, 7 of them generated by the tool with their commands recorded (`ditherlab gallery cat`), `scenes/` — five worked scene files
  - `themes.json` — 18 themes: readme terminal terminal-hd photo-hd sketch retro-gb pico8 newsprint blueprint 1bit-mac amber 3d-wire nfo matrix cyberpunk vaporwave noir print

  Install: `ditherlab agents install claude --global` (or `cp -r ditherlab/skill ~/.claude/skills/ascii-art`).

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

## Showcase and docs

**https://daronthedragon.github.io/ditherlab/web/showcase.html** renders every theme, every mode, every algorithm, 3D pieces and scenes — each block is real output of the command in its caption, regenerated by `tools/build-site.js` on every deploy. **…/web/docs.html** is this README, rendered by a 60-line dependency-free Markdown converter in the same script.

## Development

```bash
npm test
```

116 tests, `node:test`, no dev dependencies either: a robustness sweep (every mode × degenerate sizes × noise/flat/alpha inputs × random options must render, decode, rasterize and export), dither math (kernel energy
conservation, Bayer and blue-noise matrix properties, Hilbert coverage,
palette purity, auto-palette bounds), exact braille / quadrant / sextant and
PNG round-trips, ANSI encode/decode fidelity, HTML/SVG export, GIF LZW verified
against a reference decoder, the JPEG decoder against ffmpeg (PSNR on 4:4:4,
4:2:0, grayscale, restart-interval files) and EXIF transforms, the symbol
library and matcher, auto-levels and local contrast, the 8×16 atlas and mono
banners, 3D renderer geometry and CSG, scene DSL parsing
and placement, distance fields, tuner ordering, glyph atlases, gallery
integrity, shape-mode behaviour, theme resolution, the MCP handler and
resources, hand-built BMP fixtures, the GIF decoder (own frames exact, hand-built disposal/transparency/interlace fixtures), the sixel encoder against its decoder, kitty/iTerm2 framing and terminal detection, CP437 and SAUCE handling, wide-character widths, the FIGlet engine against 90 pyfiglet golden renders (plus parser edge cases: code-tagged glyphs, RTL, zipped fonts, layout fallbacks), diagram layout invariants (no overlapping boxes, every label placed, arrowheads present, zero unconnected junctions across 6 graphs × 4 directions × 5 styles), tables/trees/boxes, the art linter (detects, fixes idempotently, converts), linear-light + OKLab dithering (measured densities), procedural box-drawing rasterization, the agents installer (every target, idempotence, marked-section round-trips, isolated-home globals, MCP config merging), the fx engine (crop bounds and zoom monotonicity per camera, reveals that finish byte-identical, ink-preserving particles, deterministic seeds, CRT scanline/glow measurements), CLI end-to-end. Unit tests run on Ubuntu and Windows in CI.
`web/qa.html` drives every control of the UI in a real browser; `tools/qa.js`
runs it unattended over the DevTools protocol (Node's built-in WebSocket, no
dependencies) against headless Chrome/Edge and fails on any error — CI runs it
on every push alongside the suite and `tools/packcheck.js`, which packs the
package, installs the tarball into a temp prefix and runs the installed binary.
Pages rebuilds the showcase and docs from real renders on deploy.

Layout: `src/core.js` (tone pipeline, 18 dither algorithms, palettes, filters,
SDF 3D renderer), `src/artcodec.js` (encoders, decoders, shape matcher,
rasterizer, exporters), `src/gif.js` (GIF89a encoder + decoder), `src/figlet.js` (FIGfont parser + smushing renderer), `src/figfonts.js` (15 bundled fonts), `src/diagram.js` (flowchart layout + tables/trees/boxes on a junction-aware canvas), `src/lint.js` (art linter, fixer, ASCII⇄Unicode), `src/fx.js` (cameras, reveals, particles, CRT post), `src/symbols.js` (symbol
library + matcher), `src/scene.js` (2D DSL + 3D scene parser + distance
fields), `src/tune.js` (auto-tune scoring and search) are pure and shared
verbatim by the browser and Node; `src/jpeg.js` is the JPEG decoder, `src/term.js` the sixel / kitty / iTerm2 encoders and terminal detection. `src/imageio.js` is Node-only file I/O (PNG
codec from the spec, BMP, PNM, CP437 text, ffmpeg fallback + frame streaming),
`src/themes.js` the theme store, `src/mcp.js` the MCP server. `bin/ditherlab.js`
is the CLI, `web/` the UI (with a render worker and a PWA shell). No build
step anywhere.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT
