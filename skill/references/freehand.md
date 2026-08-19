# Freehand technique — when the tool is not the answer

Diagrams, logos with exact letterforms, box-drawing layouts, tiny icons, and
anything that must be edited as text later are drawn by hand. These are the
mechanics that make hand-drawn pieces hold up. Read `ascii-fundamentals.md`
first for the cell aspect, density, and stroke vocabulary.

## 1. Work on a grid, in three passes

1. **Bounding boxes.** Block out every element as a rectangle of the right
   proportion (remember: 2 columns per row for square). Write the widths
   down. Misproportion is the error that survives every other fix.
2. **Contours.** Replace box edges with the stroke vocabulary. Corners: `.`
   and `'` for soft, `+` `/` `\` for hard, `( )` for round sides.
3. **Detail and tone last.** Eyes, labels, hatching. Stop early — text art
   reads best when it is 70% empty.

Check each pass in a monospace view. If a line wraps or a column slips, fix
it before adding anything.

## 2. Block letters without a font file

Letters are 5 columns × 7 rows in the classic form (`ditherlab text` uses
exactly this font; `ditherlab text "ABC" --style block` shows the shapes to
copy). Construction rules when you need a style the tool doesn't have:

- Vertical stems 1 column (`|` or `█`), horizontals 1 row (`-`/`_`/`█`).
- Curves (`C O S G`) are a straight stem plus `/` `\` corners, or `( )`.
- Keep a 1-column gap between letters, 1-row gap between lines.
- Double-width (`██`) letters need 2:1 cells to look square: each glyph
  pixel becomes `██` (2 chars wide, 1 row tall). The tool does this.
- Shadow: offset the glyph by (+1, +1) in `░` or `▒` (`--style shadow`).
- Outline: draw the filled letter, then keep only pixels with an empty
  neighbor.

Banner checklist: every line the same length; no tabs; fits 80 columns (a
5×7 font with 2-char pixels is 12 columns per letter — 6 letters per line).

## 3. Boxes, frames, tables

```
┌─ title ─────┐   ╔═══════════╗   ╭───────────╮   +-----------+
│ single      │   ║ double    ║   │ round     │   | ascii     |
└─────────────┘   ╚═══════════╝   ╰───────────╯   +-----------+
```

Joins: `├ ┤ ┬ ┴ ┼` (single), `╠ ╣ ╦ ╩ ╬` (double). Mixed single/double
joins exist (`╞ ╡ ╤ ╧ ╪`) but avoid them — fonts render them inconsistently.
`ditherlab … --frame round --title X` frames any art; for tables align
columns with spaces, never tabs, and right-align numbers.

## 4. Tiny icons (≤ 5 rows)

Small art is about silhouette. A few that reliably read:

```
 cat          dog          house        rocket       cup
 /\_/\        /^ ^\        /\            /\          (   )
( o.o )      / 0 0 \      /  \          /||\         |~~~|
 > ^ <       V\ Y /V     /____\        /_||_\        |___|
             / - \       | [] |         /||\
             |    \      |____|          ''
```

Notice: eyes are single glyphs, ears are `/\`, bodies are symmetric about a
column, and nothing is wider than 8 columns.

## 5. Diagrams

- Flow left→right or top→bottom; never both in one diagram.
- Arrows: `-->` `<--` `==>` `|` `v` `^`; box-drawing `─▶` when Unicode is ok.
- Align boxes to a column grid (e.g. every 14 columns) so connectors are
  straight; a bent connector is `┐` then `│` then `└──`.
- Label inside boxes; keep the label 2 chars shorter than the box.
- One idea per diagram. Eight boxes is a lot.

## 6. Common failures and the fix

| symptom | cause | fix |
| :-- | :-- | :-- |
| everything looks tall and thin | forgot the cell aspect | make shapes 2× wider |
| lines "step" or look jagged | mixed `/` with `|` for one slope | pick one slope per edge; `/` ≈ 60°, `_/` ≈ 45° |
| art shifts between lines | tabs or proportional font | spaces only; view in monospace |
| shading looks like noise | ramp order not followed | shade in ramp order, ≥3 steps |
| light seems to come from everywhere | no single light direction | pick upper-left and commit |
| a face / logo reads wrong | wrong proportions | render a reference with `ditherlab shape` or `edge` and trace its proportions |
| box borders misalign | full-width/emoji glyphs inside | ASCII or box-drawing only inside frames |

## 7. Exemplars and the scene DSL

`ditherlab gallery` lists 30 small pieces with notes (tags: animal object
symbol ui 3d tiny small). Read the note, copy the proportions, change the
subject. For anything that is really a picture, describe it as geometry
instead of typing it:

```
size 100 80
bg 0.05
circle 82 16 9 fill=1 shade=sphere        # sun
rect 22 38 50 26 fill=0.75                # walls
poly 18,38 47,14 76,38 fill=0.55          # roof
rect 43 48 9 16 fill=0.15                 # door
```

`ditherlab draw house.txt --mode ascii -w 60` turns that into art in any
mode; `--example house|rocket|face|cup|planet` are full worked scenes.
Units are 0–100 on both axes; shapes render in painter's order; `shade=`
gives a circle sphere lighting or a rect cylinder lighting.

## 8. The honest shortcut

If a subject can be photographed, drawn as geometry, or rendered in 3D, it
should be: make pixels, then `ditherlab`. Use `shape` or `edge` mode output
as a tracing reference even when the final piece is hand-edited — the
proportions and the terminator will be right, and you only add style.
