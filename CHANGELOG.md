# Changelog

All notable changes. Versions are tags on `main`; every entry was verified by
`node --test`, the browser QA, and (from 0.7) `tools/packcheck.js` in CI.

## 0.8.0
- **Terminal graphics**: `ditherlab show` draws the real (optionally dithered) image
  in terminals that support it — kitty graphics protocol, iTerm2 inline images,
  sixel (≤256-color palette, encoder verified index-exact by a round-trip decoder).
  `ditherlab term` asks the terminal (kitty query + DA1) what it supports and picks
  the best protocol; `show` falls back to text art in pipes and plain terminals.
- **GIF decoder** (all frames, disposal, transparency, interlace): GIFs load and
  `play` natively — no ffmpeg needed for PNG/JPEG/GIF/BMP/PNM anymore.
- **CP437**: `.ans/.nfo` classic ANSI art is read transparently by `decode`,
  `render`, `score`, `side` (SAUCE trailer stripped).
- Wide-character aware widths (CJK, emoji) in `frame`, `side`; EPIPE-safe output.
- Web UI: copy-as-image (PNG to clipboard), aria labels, focus outlines.
- CI: unit tests on Ubuntu and Windows. Reference: `terminal-graphics.md`. 74 tests.

## 0.7.0
- Robustness sweep (`test/fuzz.test.js`): every mode × degenerate inputs × random
  options must render, decode, rasterize, export. Found and fixed: `decode("")`
  produced a 0-height image; `trimBorders` collapsed a uniform image to 1×1.
- `--colors 16|256` for terminals without truecolor; `--bg`, `--trim`, `--rotate`,
  `--flip`; `ditherlab inspect` / MCP `inspect_image`.
- `tools/qa.js`: browser QA over the DevTools protocol, run in CI on real Chrome;
  `tools/packcheck.js`: pack → install tarball → run binary, in CI; `prepublishOnly`.
- `tools/build-site.js`: showcase.html (every theme/mode/algorithm, real renders)
  and docs.html (README via a dependency-free Markdown renderer), built on deploy.

## 0.6.0
- Tone mapping: `--levels` (auto-levels), `--clahe` (local contrast); `auto` tries levels.
- `src/font8x16.js`: 8×16 atlas from Cascadia Mono (OFL); `text --font mono`
  lowercase banners; `render` / `play -o .gif` rasterize with real glyphs.
- `--rows N`, TTY-width default, `--light` for 3D, `ditherlab tui`, `ditherlab side`,
  MCP prompts, UI copy-README; +7 themes, +7 generated gallery exemplars.

## 0.5.0
- Built-in JPEG decoder (baseline + progressive, EXIF orientation), measured 60+ dB
  vs ffmpeg on 4:4:4.
- `symbols` mode: per-cell matching against ~300 symbol masks with optimal fg/bg
  (chafa approach), busy-glyph penalty, `--mono`; `score` command; `play -o .cast`.

## 0.4.0
- 2D scene DSL (`draw`), 3D CSG scenes and extruded text (`3d --scene/--text`),
  auto-tune (`auto`), gallery of exemplars, exact-font glyph atlases, MCP resources.

## 0.3.0
- Shape (glyph-matching) mode, colored braille/blocks, frames, rasterizer, GIF
  encoder, SDF 3D renderer, `play` (video → terminal/GIF), MCP server, themes
  (apply/teach), skill references, GitHub Pages + CI.

## 0.2.0
- Web UI overhaul (presets, compare, share links, webcam, downloads), blue-noise,
  Riemersma, Stevenson–Arce, Bayer 16, halftone 8, auto palettes, quadrant/sextant
  modes, color-ascii, edge overlay, HTML/SVG export.

## 0.1.0
- Initial release: dithering core (7 kernels, Bayer, halftone), ASCII/braille/
  half-block/ANSI/edge encoders, decoders (art → image), PNG/BMP/PNM I/O with
  ffmpeg fallback, CLI, static web UI, agent skill with eval.
