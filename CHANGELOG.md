# Changelog

All notable changes. Versions are tags on `main`; every entry was verified by
`node --test`, the browser QA, and (from 0.7) `tools/packcheck.js` in CI.

## 0.15.0
- **Animated SVG export**: `fx` and `play` accept `-o out.svg` — every frame
  becomes a <g> shown by a CSS steps() keyframe, one visible at a time,
  looping, no JS. Crisp text instead of GIF pixels, small files, and it
  plays inside GitHub READMEs (verified frame-advance in a real browser).
  ANSI colors carry through as SVG fills.
- **auto-tune knows the structural modes**: flow (seed × density × local
  contrast), hatch (edge threshold × contrast), stipple (contrast × gamma)
  candidate grids — `ditherlab auto photo.jpg --mode flow` now searches
  meaningful knobs instead of dither algorithms. 116 tests.

## 0.14.0
- `--color` for the structural modes: flow strokes, hatch marks, and stipple
  dots pick up the source image's truecolor per cell (additive by test —
  stripAnsi(colored) === plain for all three).
- **Animated generative art**: `fx --gen attractor|plasma|automaton|rose` —
  attractor parameters morph on seeded phases over the loop, plasma clouds
  drift, automata grow row by row (monotone ink by test), roses spin; MCP
  `animate_art` takes the same `gen` argument. 113 tests.

## 0.13.0
- **Three structural render modes** that don't look like an image converter:
  `flow` (streamlines traced along the smoothed structure tensor; coherence
  and gradient-energy gates keep flat regions empty; orientation verified by
  test — vertical stripes must render as │), `hatch` (seven-band pen-and-ink
  engraving with contour override gated to genuinely exceptional gradients),
  `stipple` (blue-noise dots · • ● — sparse band tested clump-free). All
  seeded, tone-pipeline aware, available everywhere (auto, fx, themes, web).
- **`ditherlab gen`** — generative art from nothing, deterministic per seed:
  de Jong attractors (collapsed orbits auto-rejected via an orbit-spread
  probe), L-system plants, perfect mazes (spanning-tree property asserted;
  lint-clean walls; `--solve`), 10 PRINT truchet fields (5 tilesets),
  value-noise plasma, elementary automata (rule 90 verified as Pascal mod 2),
  rhodonea/Lissajous curves. Image kinds render through any mode.
- MCP: `generate_art` tool (23 tools). Skill: references/generative.md.
  110 tests.

## 0.12.0
- **Five diagram kinds, auto-detected** (`diagram`): sequence diagrams
  (lifelines, solid/dashed/async/lost arrows, self-messages, activation bars,
  notes, loop/alt/opt/par frames, autonumber), state diagrams (`[*]` → ●/◉,
  edge labels), timelines, mindmaps (true mirrored horizontal tree — left side
  built leftward, text never reversed), plus the flowchart engine.
- **Flowchart upgrades**: `subgraph … end` drawn as labeled dashed containers,
  kept disjoint by a layer-compaction pass; staggered edge-label placement so
  two-way pairs keep both labels and both arrowheads (canvas now budgets label
  room); state sugar; all lint-clean.
- **Unique looks**: `--style shadow` (▒ drop shadows, only into empty cells —
  stripped output stays byte-identical), `--style sketch` (seeded hand-drawn
  ASCII wobble), `--color` (golden-angle ANSI per node, additive by test).
- **`chart`**: horizontal bars with exact eighth-block ends (▏▎▍▌▋▊▉█),
  `--dir TB` columns, `--spark` sparklines, `--sorted`; labels and the
  numeric column found automatically in CSV/markdown/JSON.
- MCP: `chart` tool + `diagram` auto-detects the new kinds (22 tools); web
  Diagram tab gains sequence/state/timeline/mindmap/chart; showcase sections;
  `seq`/`timeline`/`mindmap` subcommands. 103 tests.

## 0.11.0
- **`ditherlab fx` — cinematic motion engine** (`src/fx.js`): camera moves as
  real time-varying crops (ken-burns, crash-zoom, dolly-in, pull-back, pan,
  tilt, handheld, vertigo, keyframe paths), reveals (typewriter, scan,
  dissolve, matrix — tested to finish byte-identical to the plain render),
  particle layers (rain/snow/stars in empty cells, fireworks over the ink),
  seeded glitch bursts, one-word presets (boot, finale, …); `--crt` phosphor
  post (scanlines + glow + vignette) on GIF exports; `--art` animates
  existing art, `--shape --spin-3d` orbits real 3D; deterministic per seed.
- **Director tab** in the web UI: the same engine with preset chips, a
  timeline scrubber, live playback, CRT toggle, and exports — GIF, WebM
  (browser MediaRecorder, still zero-dep), asciinema `.cast` to clipboard.
- UI/UX pass: command palette (Ctrl+K — tabs, modes, algorithms, actions),
  themed selection/caret/scrollbars, tabular numerals, a single authored
  tab-arrival motion honoring prefers-reduced-motion, CRT stage overlay.
- MCP: `animate_art` tool (21 tools). Skill: references/motion.md. 96 tests.

## 0.10.0
- **Any agent, not one vendor**: `ditherlab agents` wires the tool into whatever
  agent you use. `agents install <name|all>` writes a generated instructions
  document where each agent reads it — `AGENTS.md` (Codex, Jules, Amp, opencode,
  Cursor, … — the agents.md convention), `.cursor/rules/ditherlab.mdc`,
  `.windsurf/rules/`, `.clinerules/`, `.roo/rules/`,
  `.github/copilot-instructions.md`, `GEMINI.md`, `.rules` (Zed), and the full
  skill (SKILL.md + references + themes/gallery) for Claude Code; `--global`
  for per-user locations (`~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`,
  `~/.claude/skills/`). Shared files are edited only inside a marked section:
  idempotent installs, clean `agents remove`, user content untouched.
- `agents mcp <client>` prints ready-made MCP config for cursor, windsurf,
  cline, roo, vscode, zed, gemini, codex (TOML), claude (the add command), or
  generic JSON; `--write` safely merges into project files (`.cursor/mcp.json`,
  `.vscode/mcp.json`, `.roo/mcp.json`) without clobbering other servers, and
  refuses non-JSON or non-project targets with the exact block to paste.
- `agents md` prints the document; `agents` alone shows an install status table.
  89 tests.

## 0.9.0
- **FIGlet engine** (`figlet`, `text --font slant`): full .flf parser (code-tagged
  glyphs, zipped fonts, RTL) and renderer with all smushing rule classes, kerning,
  word wrap, centering — verified glyph-for-glyph against figlet/pyfiglet on 90
  golden renders; 15 classic fonts bundled (BSD, LICENSES/FIGLET.txt).
- **Diagram engine** (`diagram`): Mermaid flowchart subset (shapes, labels,
  dotted/thick, fan-in/out, loops) or `a -> b: label` lines → layered layout,
  barycenter ordering, orthogonal edges on tracks with correct box-drawing
  junctions and arrowheads; TB/LR/BT/RL; single/rounded/double/heavy/ascii.
  Tested invariant: every render lints with zero connectivity warnings.
- `table` (markdown/CSV/TSV/JSON; auto right-aligned numbers, wide-char-safe,
  cell wrapping, markdown/minimal styles), `tree` (text/JSON/directories),
  `box` (titles, shapes).
- **Art linter** (`lint`, MCP `lint_art`): tabs, BOM/CRLF, zero-width and
  double-width chars, ragged frames, junctions that do not connect, dangling
  corners — with exact suggested characters; `--fix` (idempotent) + `--pad`
  + `--junctions`; `--ascii` ⇄ `--unicode` conversion.
- **Perceptual color**: `--linear` dithers in linear light (mid-gray → ~21% ink,
  its true luminance; exact in ordered dithers via fractional thresholds),
  `--oklab` matches palette colors in OKLab.
- Rasterizer draws box-drawing/arrows/diagonals procedurally — diagram PNGs are
  crisp at any cell size. Web UI: Diagram tab (flow/table/tree/box/lint with
  fix + ⇄ ascii), FIGlet fonts in Banner. MCP: 6 new tools + figlet-fonts
  resource. Skill: references/diagrams.md. 84 tests.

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
