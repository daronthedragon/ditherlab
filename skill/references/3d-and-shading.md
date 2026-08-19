# 3D in text: projection, shading, and the compute-first method

Hand-drawing a convincing 3D object in characters is hard because two things
must be right at once: the **projection** (where edges go) and the
**shading** (how tone follows the surface). The reliable method is to compute
both and encode the pixels — `ditherlab 3d` does it for primitives, and a
ten-line script does it for anything else. Draw by hand only for diagrams.

## 1. Compute first: `ditherlab 3d`

```
ditherlab 3d torus --rx 0.9 --ry 0.6 -w 70 --mode braille
ditherlab 3d box --rx 0.6 --ry 0.8 -w 60 --mode shape        # stroke-matched sketch
ditherlab 3d sphere -w 50 --mode ascii --frame round --title sphere
ditherlab 3d octahedron --spin --frames 24 -w 50 -o spin.gif   # animated
ditherlab 3d torus --spin --loop                               # live in the terminal
```

Shapes: sphere, torus, box, cylinder, capsule, octahedron, scene (torus +
sphere). `--rx/--ry/--rz` rotate (radians), `--zoom` frames it, `--shininess`
tightens the highlight. The renderer is an SDF ray-marcher with Blinn-Phong
shading and a rim light; the light sits upper-left-front by default.

Then pick the output family like any other image: `braille` for detail,
`shape` for a pen sketch, `ansi` for color, `ascii --theme readme` for a
README.

### Scenes, CSG, and extruded text

```
ditherlab 3d --text "HI" --ry 0.4 -w 60 --mode braille          # extruded 5x7 letters
ditherlab 3d --extrude logo.png --depth 0.3 --rx 0.3              # any bitmap, thresholded
ditherlab 3d --scene "sphere s=1.1; box op=subtract s=0.8 rx=0.4 ry=0.6; torus op=union y=-1.4 s=0.5"
```

Scene objects are one per line or `;`-separated: `<shape> x= y= z= rx= ry=
rz= s= (or sx= sy= sz=) op=union|subtract|intersect|smooth k= color=#hex`.
`text "…" depth=` and `bitmap name` are shapes too. Global `--rx --ry --rz`
rotate the whole scene (so `--spin` spins compositions), soft shadows are on
by default. `subtract` carves (a sphere minus a box gives a dented ball),
`smooth k=0.3` blends (metaball look), `intersect` keeps the overlap.

## 2. Anything else: script the pixels, then encode

A PGM is a text file any language can write. Shade by the surface normal,
write gray values, encode:

```python
# sphere.pgm — Lambert-shaded sphere, 160×160, light from upper-left-front
import math
W = H = 160; R = 70; L = (-0.5, -0.6, 0.62)          # light dir (x right, y down, z toward viewer)
ll = math.sqrt(sum(c*c for c in L)); L = tuple(c/ll for c in L)
rows = []
for y in range(H):
    row = []
    for x in range(W):
        dx, dy = x - W/2, y - H/2
        d2 = dx*dx + dy*dy
        if d2 > R*R: row.append(0); continue
        z = math.sqrt(R*R - d2)
        n = (dx/R, dy/R, z/R)
        lit = max(0.05, n[0]*L[0] + n[1]*L[1] + n[2]*L[2])
        row.append(int(255 * lit))
    rows.append(" ".join(map(str, row)))
open("sphere.pgm", "w").write(f"P2\n{W} {H}\n255\n" + "\n".join(rows) + "\n")
```

```
ditherlab braille sphere.pgm -w 60
```

The same pattern covers: heightfields (terrain), extruded text (render the
banner bitmap as a height map, shade the slope), revolved profiles (vases),
and anything parametric. Normals → Lambert `max(0, n·L)` → gray is 90% of
"3D".

## 3. Projection rules for hand-drawn diagrams

When the goal is a diagram (a cube labeled with axes, an isometric room), draw
by hand but obey the projection.

**Isometric (the text-art default).** The cell aspect makes this easy:
a 30° isometric edge is `/` or `\` advancing **one column per row**; the
vertical axis is `|`. A unit cube:

```
      _______
     /      /|
    /______/ |
    |      | |
    |      | /
    |______|/
```

Widths: the top face of a cube of edge `n` rows is `2n` columns wide (cell
aspect). Depth lines go up-right with `/`, front edges down with `|`,
horizontal with `_` (bottom of cell) or `-` (middle).

**One-point perspective.** Pick a vanishing point; edges converge to it with
slopes you can only approximate in chars (`/`, `\`, `-`, `_`). Keep the
horizon line explicit; far objects smaller and lighter.

**Foreshortening check.** A circle turned away becomes an ellipse: shrink
the axis along the view direction, keep the other. A wheel seen at 3/4 view
is `( )` with a narrow width, not `O`.

## 4. Shading a 3D form by hand

Work in this order — it's the same order the renderer uses:

1. **Silhouette** with strokes (`/ \ | - ( )`), correct proportions (cell
   aspect!).
2. **Light direction** — mark it mentally; upper-left is the convention.
3. **Terminator** — the line where light turns to shadow. On a sphere it's
   a great circle; on a cylinder a vertical line; on a box an edge.
4. **Core shadow** just past the terminator is the darkest band; **reflected
   light** makes the far edge slightly lighter again (`@@##%%==--::..:` then
   a touch of `:` at the rim).
5. **Highlight** — a small spot near the light, leave it empty/lightest.
6. **Cast shadow** on the ground plane: an ellipse opposite the light,
   darkest near contact.

Tone ramp for forms (light-on-dark): `' . : - = + * # % @'` — a sphere's
horizontal band through its center reads like
`@%#*+=-:.  .:-=+*#%@` mirrored around the highlight.

Depth cues that work in text: nearer = denser + higher contrast; farther =
lighter + fewer strokes; overlap (occlusion) beats everything — draw the
front object fully and stop the back object's lines at its edge.

## 5. Material cheat sheet

| material | look | how |
| :-- | :-- | :-- |
| matte | smooth ramp, no highlight | Lambert only, `--shininess 0` / shade with `. : - = + #` |
| plastic | small bright highlight | add a specular dot: `@` or ` ` (blank on dark bg) near the light |
| metal | high contrast, sharp terminator, reflections as bands | two ramps: bright band `@@%%` against dark `  ..` |
| glass | outline + sparse highlights, background shows through | strokes only, `/ \` highlights, no fill |
| wireframe | edges only, hidden lines removed (or dotted) | `edge` mode, or strokes; dotted `. . .` for hidden edges |

## 6. Animation

Motion sells 3D more than shading does. `--spin` rotates around two axes at
different rates (the donut effect); `play` renders video/GIF frames; the web
UI records the preview to an animated GIF. For terminals: home the cursor
(`\x1b[H`) and redraw each frame — the CLI does this in `play`.
