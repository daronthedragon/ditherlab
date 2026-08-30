# Unique art: structural modes and generative pieces

Three render modes that don't look like any image-to-ASCII converter, and a
generator that makes striking pieces from nothing. Everything is seeded and
reproducible — rerun the command, get the same art.

## 1. Structural modes (any image, `--mode flow|hatch|stipple`)

- **`flow`** — streamlines traced along the image's structure tensor: strokes
  (`─ ╲ │ ╱`) wrap around forms like pen strokes following contours; flat and
  featureless regions stay empty. `--seed n` re-rolls the strokes,
  `--density`, `--flow-len`. The signature look — use it for portraits,
  organic shapes, anything with curvature.
- **`hatch`** — pen-and-ink engraving: seven tone bands from bare paper
  through sparse `.` and spaced `╱`, dense `╱`, crosshatch `╳`, to `▓`/`█`;
  strong edges override with their contour direction. `--charset ascii` for
  `/ X # @`. Use for dramatic light, woodcut/newspaper looks.
- **`stipple`** — blue-noise dot placement (`· • ●`): dots stay evenly spaced
  (never clumped) and density follows tone, like hand stippling. `--charset
  ascii` for `. * @`.

These honor the whole tone pipeline (`--levels --clahe --contrast --invert
--paper`) and drop into everything: `auto` scoring, `fx` animation
(`fx photo.jpg --mode flow --preset ken-burns`), themes, `-o .png/.svg`.

## 2. Generative pieces (`ditherlab gen <kind>`)

No input needed; `--seed n` picks the variation, same seed → same piece.

| Kind | What you get | Knobs |
| :-- | :-- | :-- |
| `attractor` | de Jong strange attractor density plot — wispy chaotic forms, stunning in braille (bad seeds that collapse are auto-rejected) | `--params a,b,c,d`, `--iterations`, `--mode` |
| `plant` | L-system tree drawn by a turtle (X → F+[[X]-X]-F[-FX]+X) | `--depth 3..6` |
| `maze` | perfect maze, box-drawing walls, lint-clean; `--solve` draws `·` path | `--cols --rows --style` |
| `truchet` | 10 PRINT tile field | `--tiles classic\|arcs\|blocks\|pipes\|ascii` |
| `plasma` | value-noise clouds — pair with `--mode blocks` or `ansi -p` palettes | `--px` |
| `automaton` | elementary cellular automaton (rule 30 chaos, 90 Sierpinski, 110) | `--rule 0..255`, `--soup` |
| `rose` | rhodonea r=cos(kθ) petals, or Lissajous | `--n --d`, `--lissajous a,b` |

Image kinds render through any mode: `gen attractor --mode flow` layers the
two systems (structure strokes over chaos). `--json` returns the parameters
so a piece can be reproduced or named.

## 3. Recipes

```
ditherlab gen attractor --seed 42 -w 70                     # a poster in one line
ditherlab gen attractor --seed 42 -w 70 --mode stipple      # same form, stippled
ditherlab gen maze --cols 16 --rows 8 --style heavy         # puzzle for a README
ditherlab gen automaton --rule 110 --soup -w 60 --mode half # texture band
ditherlab flow portrait.jpg -w 80 --clahe 0.3               # engraved portrait
ditherlab hatch statue.png -w 90 --paper                    # ink on paper convention
ditherlab fx --art <(ditherlab gen truchet -w 60) --fx glitch -o loop.gif   # animate a piece
```

Animation and color: `ditherlab fx --gen attractor -o morph.gif` (params
morph over the loop), `--gen plasma` (drift), `--gen automaton` (grows),
`--gen rose` (spins); all three structural modes take `--color`.

When the user asks for "something cool", "abstract art", a poster, a
screensaver, or a texture: `gen` first (attractor and plant are the
showpieces), and offer two seeds. When they give an image and want it to
look hand-made: `flow` (curves), `hatch` (drama), `stipple` (subtle).
