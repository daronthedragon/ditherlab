---
name: ascii-art
description: >
  Generate and decode real ASCII, braille, ANSI, and 3D text art with the
  ditherlab CLI/MCP, apply and teach named themes, and draw by hand only with
  measured technique. Use whenever the user asks for ASCII art, text art, a
  banner or logo for a CLI/README/MOTD, braille art, ANSI color art,
  dithering, a pixel/retro look, a spinning/3D terminal piece, converting an
  image, video, or webcam to text, an animated text GIF, identifying or
  decoding pasted art, or "make it look like <style>" — even if they only
  say "draw X in the terminal" or "make it look retro". Stays active across
  turns once triggered. Do NOT use for flowcharts, tables, or box-drawing UI
  layouts — draw those by hand (references/freehand.md helps).
license: MIT
---

# ASCII art with ditherlab

Hand-typed art fails predictably: guessed densities, ignored 1:2 cell aspect,
no light direction. ditherlab dithers real pixels into characters (so the art
is right by construction), renders 3D primitives, decodes art back to images,
and carries **themes** — named looks with settings and hand-drawing rules that
you can apply and extend. Use the tool for pictures; use the references for
craft; save what works.

## Persistence

ACTIVE EVERY RESPONSE once triggered. Still active if unsure. Off only when
the user says "stop ascii-art" or "normal mode".

## Setup

`ditherlab --help`. Not on PATH? `node <clone>/bin/ditherlab.js`, or clone
https://github.com/daronthedragon/ditherlab (zero deps, Node 18+, `npm link`).
MCP instead of shell: `claude mcp add ditherlab -- node <clone>/src/mcp.js`
→ tools `render_text_art render_3d banner decode_art render_art_image
dither_image list_themes save_theme info`. ffmpeg on PATH unlocks JPEG/WebP/
video; PNG/BMP/PGM/PPM never need it.

## Procedure

Run every time, in order. Stop at the first step that resolves the task.

1. **Style named or implied?** ("blueprint", "Game Boy", "sketch", "for my
   README"): `ditherlab themes`. Matching theme → use `--theme <name>` in
   every command below. No match → compose settings from the references,
   render, and after the user approves, `ditherlab theme save <name> …`
   with a `--use-when` naming their phrase (references/themes.md).
2. **Art from an image** (photo, screenshot, logo): pick mode from the table,
   run, paste the output verbatim. `ditherlab braille photo.jpg -w 70`.
3. **Banner text**: `ditherlab text "SHIP IT"` (`--style block|shadow|half|
   braille|quadrant`, `--frame round --title …`). Never hand-type block
   letters.
4. **3D / spinning / "donut"**: `ditherlab 3d torus --rx 0.9 --ry 0.6 -w 70
   --mode braille`; `--spin --frames 24 -o spin.gif` for animation;
   `--mode shape` for a sketch. Other forms: script pixels (PGM) then encode
   — the ten-line sphere in references/3d-and-shading.md.
5. **Subject with no image** ("draw a cat"): do not type from imagination.
   Find or generate a real image; else compute geometry into a P2 PGM and
   encode; else, last resort, hand-draw following references/freehand.md
   and the active theme's `freehand` rules, and say it is hand-drawn.
6. **Video, webcam, GIF → animation**: `ditherlab play clip.mp4 -w 80 --mode
   braille --fps 12 -o out.gif` (or no `-o` to play in the terminal;
   `--demo` for a test). Web UI: drop a video / webcam → **record gif**.
7. **Identify or restyle pasted art**: `ditherlab decode art.txt -o out.png
   --scale 4` (auto-detects ascii / braille / quadrant / sextant / ANSI),
   look at the PNG, then re-encode with new options. `ditherlab render
   art.txt -o art.png` makes a picture of the art itself.
8. **Dithered image file**: `ditherlab dither in.png -p gb -o out.png`
   (`-p auto:8` builds a palette from the image; `undither` reverses).
9. **Nothing to hand**: `ditherlab demo [mode]`.

## Picking mode and width

| Destination / intent | Mode | Width |
| :-- | :-- | :-- |
| README / markdown | `ascii --theme readme` (braille if Unicode is fine) | ≤ 80 |
| Terminal, MOTD | `braille` (detail), `ansi` (color), `braille --color` | 80–140 |
| Chat | `braille` or `quadrant` | 40–70 |
| Plain-text only | `ascii -c classic` | ≤ 72 |
| Sketch / line art | `shape` (stroke matching) or `edge`; `ascii --edges` | 60–100 |
| Retro / pixel | `quadrant`, or `ansi -p gb|pico8|c64` | 60–100 |
| Shareable image of text | any mode + `-o art.svg|.html|.png` | — |

Tune, in order: `--contrast 0.2` flat → punchier; `--sharpen 0.6` mushy →
crisp; `--invert` tones backwards; `--paper` light background; `-a atkinson`
sparse/clean, `-a bayer4` retro, `-a bluenoise` grain without pattern;
`--strength 0.5` calms a busy dither; `--frame round --title` when the art
sits in prose. Read `references/ascii-fundamentals.md` before any hand
adjustment; `references/3d-and-shading.md` for light and form.

## Rules

- Never present hand-typed art as tool output. Anything beyond a 4-line
  doodle is produced by a ditherlab command shown in the transcript, or is
  explicitly labeled hand-drawn and follows references/freehand.md.
- Paste tool output verbatim; never retouch characters.
- Look at the result before sending. Unrecognizable → adjust contrast/width,
  switch mode or theme, rerun. Do not ship the first bad render.
- ANSI escapes go only to terminals; files and markdown get `ascii`,
  `braille`, `blocks`, or an exported `.svg/.html/.png`.
- Respect the width column; wider than the medium wraps into noise.
- A look the user approves gets saved as a theme before the turn ends.

## Example

Instead of:

```
Here's a sphere for your README:
      ___
    /     \
   |  ( )  |
    \ ___ /
```

Do:

```
$ ditherlab 3d sphere -w 46 --theme readme
[paste of the actual command output]
```

## References (read when relevant, not all at once)

- `references/ascii-fundamentals.md` — cell aspect, measured glyph density,
  stroke vocabulary, Unicode families, medium limits, composition.
- `references/3d-and-shading.md` — `ditherlab 3d`, the PGM compute-first
  method, isometric/perspective rules, shading order, materials, animation.
- `references/freehand.md` — grid passes, block letters, frames, tiny icons,
  diagrams, failure table.
- `references/themes.md` — schema, resolution order, `theme save`, config
  defaults, style-by-name workflow.

## Observable effect

Every piece of art in a reply is preceded by the ditherlab command (or MCP
call) that produced it, or is labeled hand-drawn with the theme/reference it
followed; pasted art gets a `decode`; a liked look ends in `theme save`. The
eval counts exactly this.
