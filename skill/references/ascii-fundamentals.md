# ASCII art fundamentals

Read this before drawing anything by hand. Everything here is measurable;
`ditherlab info` prints the glyph-density table the numbers come from.

## 1. The cell is not square

A terminal character cell is roughly **1 wide : 2 tall** (aspect 0.5). This
is the single most common error in hand-drawn art.

- A circle needs about **twice as many columns as rows**. A "circle" that is
  10 wide and 10 tall renders as a tall ellipse.
- A 45° diagonal is **two columns per row**, not one. `/` and `\` glyphs are
  drawn at ~63° inside the cell, so a chain of them reads as a ~60° slope.
  For a true 45° line alternate: `_/` or use two chars per row: `//`.
- Isometric: a 30° line is one column per row with `/`, giving the classic
  `/\` diamond of 2:1 pixel isometric — see `3d-and-shading.md`.
- When unsure, render the intended shape with `ditherlab` and copy its
  proportions; the tool applies `--aspect 0.5` for you.

## 2. Density, measured

Ink coverage of glyphs in the bundled 5×7 cell (pixels lit out of 35 —
measured, not guessed; other monospace fonts differ a little but the ordering
holds; `ditherlab info` prints the live table):

```
space:0   ' , . :4   - / \ ^ _ :5   ! " :6   ( ) < > :7   : ; :8   + ? :9
1 = :10   7 * I J L T Y [ ] :11   % C V X :13   2 3 4 F K :14
6 9 & P S U Z :15   D O :16   5 8 $ H N Q W :17   @ A E G M R :18   0 :19   # B :20
```

Practical ramps (least → most ink), light-on-dark (terminal) orientation:

| name | ramp | use |
| :-- | :-- | :-- |
| classic | `' .:-=+*#%@'` | safe everywhere |
| dense (70) | `' .\'`^",:;Il!i><~+_-?][}{1)(\|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$'` | smooth gradients, big art |
| minimal | `' .oO@'` | tiny art, low-res displays |
| blocks | `' ░▒▓█'` | Unicode, even tones |
| bars | `' ▁▂▃▄▅▆▇█'` | vertical gauges, histograms |

On a **light background** reverse the ramp (dense glyphs = dark pixels).
`--paper` does this in the tool. State which convention the art assumes.

## 3. Stroke vocabulary

Contours are drawn with a small alphabet. Learn what each glyph "is":

```
-  _  ‾      horizontal at mid, bottom, top (‾ needs Unicode)
|  ¦         vertical
/  \         diagonals (~60°)
( )          gentle convex curves, left/right sides of rounds
{ }  [ ]     tighter curves / square corners
< >  ^ v     sharp turns, peaks, valleys
' ` , .      tiny ticks: top-left, top-right, bottom-left, bottom-right
" ;  :       two-dot verticals for soft edges
~            wave, soft horizontal
o O 0 ()     rounds, eyes, wheels
```

A circle of radius 4 rows, drawn with strokes only:

```
   _.-""-._
 .'        '.
/            \
|            |
\            /
 '.        .'
   '-.__.-'
```

Note it is 14 columns × 7 rows, and the curvature is carried by `.`, `'`,
`-`, `"` at the poles and `/ \ |` at the sides.

## 4. Shading by hand

Three rules that make shading read correctly:

1. **Light direction first.** Decide where the light is (upper-left is the
   convention) and keep it. Faces toward the light get the light end of the
   ramp; faces away get the dark end; the terminator (where it flips) is the
   most important line in the drawing.
2. **Gradients need ≥3 steps** and should follow the ramp order. Jumping from
   `.` to `@` reads as an edge, not shade.
3. **Texture vs. tone.** A flat region filled with one glyph reads as a
   surface; a region with alternating glyphs (`:.:.:.`) reads as texture.
   Use ordered patterns (`.:.:` / `-=-=`) for smooth tone, random mixes for
   rough material.

Hatching for line-art styles: `////` for mid-tone, `XXXX` or `####` for
dark; keep hatch angle consistent across the drawing.

## 5. Unicode families the tool emits (and how to read them)

- **Braille U+2800–28FF** — 2×4 dots per cell; bit layout (dx,dy) →
  `[[0x01,0x08],[0x02,0x10],[0x04,0x20],[0x40,0x80]]`. Highest mono
  resolution. Use U+2800 (blank braille) for empty cells so columns align.
- **Half blocks** `▀ ▄ █` — 1×2 per cell; with ANSI fg/bg colors each cell
  shows two colored pixels (the `ansi` mode).
- **Quadrants** `▘▝▀▖▌▞▛▗▚▐▜▄▙▟█` — 2×2 per cell; mask bits TL=1 TR=2 BL=4
  BR=8 index that string.
- **Sextants** U+1FB00–1FB3B — 2×3 per cell; Unicode 13, needs a modern
  font (Cascadia, Iosevka, DejaVu, Noto).
- **Shades** `░▒▓` — 25/50/75% tone.
- **Geometric symbols** `◢ ◣ ◤ ◥ ▲ ▼ ◀ ▶ ◆ ●` and eighth blocks `▁▂▃▅▆▇ ▏▎▍▋▊▉` —
  `symbols` mode picks per cell from all of these (plus braille) with an
  optimal foreground/background pair; that is the highest-fidelity terminal
  output this tool makes. `--symbols` chooses the families; `--mono` drops color.
- **Box drawing** `─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼` (single) `═ ║ ╔ ╗ ╚ ╝` (double)
  `╭ ╮ ╰ ╯` (round) `━ ┃ ┏ ┓ ┗ ┛` (heavy) — frames, tables, diagrams.

## 6. Medium constraints (get these right or the art breaks)

| Destination | Max width | Unicode? | Colors? | Notes |
| :-- | :-- | :-- | :-- | :-- |
| README / markdown | 80 (72 safer) | usually | no | put art in a fenced code block; no tabs |
| GitHub issue / PR | 80 | yes | no | same as README |
| Terminal | columns of the terminal (often 80–200) | yes | ANSI ok | trailing reset `\x1b[0m` on every line |
| Chat (Slack/Discord) | ~60–70 | yes | no | use a code block; braille aligns, ASCII may not on mobile |
| Email / plain text | 72 | no | no | ASCII 32–126 only |
| Source-code comment | 76 | rarely | no | mind the comment prefix width |
| Commit message | 72 | no | no | |

Trailing spaces get stripped by many editors — never rely on them for
alignment; pad with the art's own blank glyph instead.

## 7. Composition checklist

- One focal point; crop the source to it (`crop` in the UI, or crop before
  rendering). Backgrounds usually hurt.
- Contrast: if the art looks flat, raise `--contrast 0.2`; if it blows out,
  lower it or `--gamma 1.2`.
- Width is a choice about detail: 40 cols = icon, 80 = poster, 120+ = photo.
- Frame it (`--frame round --title "…"`) only when it will sit in a flow of
  text; standalone art needs no box.
- Always look at the result in the destination font before shipping.
