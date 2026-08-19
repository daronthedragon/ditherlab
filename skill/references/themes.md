# Themes — configure the approach, and teach it

A theme is a named bundle of **tool settings** and **freehand guidance** that
describes one look. Themes are how the user configures what the agent does
by default, and how the agent accumulates taste across sessions.

## Where themes live

| file | what | who writes it |
| :-- | :-- | :-- |
| `skill/themes.json` | shipped themes | the repo |
| `~/.ditherlab/themes.json` | learned themes (override shipped ones by name) | `ditherlab theme save`, `save_theme` (MCP), or by hand |
| `~/.ditherlab/config.json` | `{"defaults": {…}}` applied under every render | the user |

Resolution order for any render: **config defaults → theme settings →
explicit flags**. `DITHERLAB_HOME` relocates the user directory.

## Schema

```json
{
  "name": "kebab-case",
  "description": "one line: what it looks like",
  "use_when": "the situations that should trigger it",
  "settings": { "mode": "shape", "width": 90, "strength": 0.35, "contrast": 0.2, "sharpen": 0.8 },
  "freehand": {
    "ramp": " .,:;-=+*#%@",
    "strokes": "/ \\ | - ( ) < > for contours; ' . : for shading near edges",
    "rules": ["silhouette first", "never fill a region with one glyph"]
  },
  "example_command": "ditherlab shape face.jpg --theme sketch"
}
```

`settings` keys are exactly the CLI flags without dashes (`mode width alg
strength charset palette threshold contrast brightness gamma sharpen blur
edges color space paper invert aspect frame`). `freehand` is for the cases
where the agent draws by hand (diagrams, logos): it is the style sheet.

Shipped themes (18): readme, terminal, terminal-hd, photo-hd, sketch, retro-gb,
pico8, newsprint, blueprint, 1bit-mac, amber, 3d-wire, nfo, matrix, cyberpunk,
vaporwave, noir, print. `ditherlab themes` prints each with its freehand rules.

## Using themes

```
ditherlab themes                          # list with guidance
ditherlab theme show sketch               # full JSON
ditherlab braille photo.jpg --theme terminal
ditherlab shape face.jpg --theme sketch -w 120   # explicit flag wins over the theme
```

MCP: `list_themes`, then pass `"theme": "sketch"` to `render_text_art` /
`render_3d`. Web UI: Presets chips and the Themes tab are the same data
(`skill/themes.json`, fetched when served over http).

## Teaching a theme (the self-improvement loop)

When a look is found that works — the user liked it, or it solved a hard
source — save it so it exists next session:

```
ditherlab theme save moody-portrait --mode shape -w 100 --strength 0.3 --contrast 0.25 --sharpen 1 \
  --desc "High-contrast pen portrait, strokes follow the face" \
  --use-when "portraits and faces, dark backgrounds" \
  --ramp " .:-=+*#%@" --strokes "/ \\ ( ) for jaw and hair; ' . : around eyes" \
  --rule "keep the highlight side of the face nearly empty|never fill hair solid"
```

Rules are `|`-separated. The theme is then in `ditherlab themes`, available
to `--theme`, and listed by the MCP `list_themes` tool. To make it part of
the project, copy the JSON object from `~/.ditherlab/themes.json` into
`skill/themes.json` and commit.

Good themes are **specific**: a width, a mode, a reason. "nice" is not a
theme. A theme whose settings equal another theme's should be deleted
(`ditherlab theme remove name`).

## When the user asks for a style by name

"make it look like an NFO file", "90s BBS", "blueprint", "newspaper",
"Game Boy", "Mac Classic", "pen sketch":

1. `ditherlab themes` — if a theme matches, use it.
2. If not, compose one from the references: pick mode + algorithm from
   `ascii-fundamentals.md` §5/§2 and the material/shading notes in
   `3d-and-shading.md`, render, show the user.
3. When they approve, `theme save` it with a `use_when` that names the
   phrase they used. Next time it triggers on the first try.

## Configuring defaults for a project

A repo that wants all art at 72 columns in plain ASCII:

```json
// ~/.ditherlab/config.json   (or DITHERLAB_HOME=./.ditherlab for per-repo)
{ "defaults": { "width": 72, "mode": "ascii", "charset": "classic", "alg": "atkinson" } }
```

Every render — CLI, MCP, themes — starts from those unless a theme or a flag
says otherwise.
