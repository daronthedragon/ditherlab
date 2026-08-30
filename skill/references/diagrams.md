# Diagrams: flowcharts, sequence, state, timeline, mindmap, charts — and tables, trees, boxes, banners, lint

Structured text is where hand-typing fails most often: one misaligned arrow
and the chart lies. ditherlab lays charts out, routes edges with real
junctions, measures wide characters, and checks the result. Describe the
structure; let the tool draw it.

## 1. One command, five kinds: `ditherlab diagram`

The input's Mermaid header picks the renderer automatically: `graph`/`flowchart`
(or bare `a -> b` lines), `sequenceDiagram`, `stateDiagram-v2`, `timeline`,
`mindmap`. `gantt` is refused with a clear message. Styles everywhere:
`single rounded double heavy ascii` plus two unique ones — `shadow` (▒ drop
shadows, painted only into empty cells) and `sketch` (seeded hand-drawn ASCII
wobble) — and `--color` gives every node its own ANSI color (terminals only;
stripping the escapes reproduces the plain render exactly).

### Flowcharts

```
graph TD                      %% TB (default) | LR | BT | RL
  A[Start] --> B{Logged in?}  %% [] rect  () round  {} decision  ([ ]) stadium  (( )) circle
  B -->|yes| C[Dashboard]     %% |label|  or  B -- yes --> C
  B -->|no| D[Login form]
  D --> E[Submit] --> B       %% chains; loops are fine (drawn beside the main port)
  C --> F((Done))
  A -.-> F                    %% -.-> dotted   ==> thick   <--> both heads   --- no head
  G[Fetch] & H[Parse] --> I   %% & fan-out / fan-in
```

Plain form (same result): `start -> check: go`, `check -> done`, `a <-> b`,
`a => b` (thick), `a -- b` (no head), `id: Label text` to name a node.

```
ditherlab diagram flow.mmd                        # file, "-" for stdin, or the text itself in quotes
ditherlab diagram flow.mmd --style rounded        # single (default) rounded double heavy ascii
ditherlab diagram flow.mmd --dir LR               # override the direction in the file
ditherlab diagram flow.mmd -o flow.png            # a picture of it (box glyphs are drawn procedurally, crisp)
ditherlab diagram flow.mmd --style ascii          # +-| and v ^ < > only — safe in any font, any medium
```

How it draws (so you can predict and steer it):

- **Layers** by longest path from sources (TB: rows, LR: columns). Cycles are
  broken for layout; the loop edge is drawn beside the node's main port with
  the arrowhead on the true target.
- **Order within a layer** by barycenter sweeps to reduce crossings, then
  nodes are centered over their neighbours.
- **Edges** leave the bottom (TB) or right (LR) centre, run along a track in
  the gap between layers, and enter the target's top/left centre; edges that
  share a target merge (`┴`/`┬`), fan-outs split (`┴`), crossings are `┼`.
  Labels sit beside the segment after the turn (TB) or above the stub (LR).
- **Long edges** pass through intermediate layers as straight lines.

Steering: swap `TB`/`LR` when the chart is too wide or too tall (LR for
pipelines, TB for decisions); use short labels (`<br>` breaks a label into
lines); split > 12-node graphs into two charts. Self-loops (`A --> A`) are
accepted but not drawn — say so if it matters.

`subgraph id [Title] … end` draws labeled dashed containers around members —
a layer-compaction pass keeps each group contiguous so containers stay
disjoint. Use them for architecture diagrams (API layer / storage / clients).

### Sequence diagrams

```
sequenceDiagram
  autonumber                    %% 1. 2. 3. on messages
  participant U as User
  actor S as Server             %% ☺ marker
  U->>S: POST /login            %% ->> solid ▶, --> dashed, -> open, -x lost ✕, -) async »
  activate S                    %% ┃ activation bar (or +/- suffix on the arrow)
  S-->>U: 200 + token
  deactivate S
  U->>U: store token            %% self message loops beside the lifeline
  Note over U,S: session starts %% also: Note left of / right of
  loop poll                     %% loop/opt/alt+else/par+and frames, labeled
    U-)S: GET /events
  end
```

Column spacing adapts to the longest label between each pair of lifelines.

### State diagrams

`stateDiagram-v2` with `[*] --> A` (● start), `A --> [*]` (◉ end),
`A --> B: label`, `state "long name" as s1`. Rendered through the flowchart
engine, so loops and labels behave identically.

### Timelines and mindmaps

```
timeline                        mindmap
  title History                   root((center))
  2021 : founded                    Branch A
  2022 : seed : hire                  leaf
  2023 : launch                     Branch B
```

Timeline: a ● spine with events beside it. Mindmap: a mirrored horizontal
tree — branches alternate sides around the root; the left side is laid out
leftward (text is never string-reversed). `ditherlab seq|timeline|mindmap`
also exist as direct subcommands.

### Charts: `ditherlab chart`

```
ditherlab chart data.csv              # horizontal bars, exact eighth-block ends ▏▎▍▌▋▊▉█
ditherlab chart data.csv --dir TB     # columns (▁▂▃▄▅▆▇█), --height n
ditherlab chart data.csv --spark      # one-line sparkline
ditherlab chart data.csv --sorted     # biggest bar first
```

CSV / markdown table / JSON in; the label column and the numeric column are
found automatically. Bars are precise: a 51-vs-62 pair differs by the true
ratio to within one character cell — never eyeball bar lengths by hand.

Never hand-route arrows for more than three boxes, and never type a bar
chart: the tool's junctions and proportions are correct by construction;
hand-drawn ones rarely are (`ditherlab lint` will show you).

## 2. Tables: `ditherlab table`

Input: a markdown table (alignment row honoured: `---:` right, `:-:`
center), CSV/TSV (quotes respected), or JSON (array of arrays or of objects).

```
ditherlab table data.csv                         # single
ditherlab table t.md --style rounded|double|heavy|ascii
ditherlab table data.json --style markdown       # GitHub-ready, aligned
ditherlab table data.csv --style minimal         # no borders, just a rule under the header
ditherlab table data.csv --max-width 24 --title "Q3"   # wrap long cells; title row
```

Numbers right-align automatically; CJK/emoji are measured as two columns so
borders stay straight. `--no-header` when the first row is data.

## 3. Trees: `ditherlab tree`

```
ditherlab tree outline.txt        # indented text (2 spaces or tabs; "- " bullets ok)
ditherlab tree ./src --depth 3    # a directory (node_modules/.git skipped)
ditherlab tree data.json          # objects → branches, scalars → "key: value"
ditherlab tree outline.txt --style ascii|rounded|heavy
```

## 4. Boxes: `ditherlab box`

```
ditherlab box "Deploy checklist\n- tests\n- changelog" --title note --style double --align left
ditherlab box "pill" --shape stadium      # rect | round | stadium | diamond
```

## 5. Banners: `ditherlab figlet`

Real FIGlet fonts with the full smushing rules (output matches figlet):

```
ditherlab figlet "ship it" -f slant       # standard (default) slant small big banner shadow
ditherlab figlet --list                   # script mini block lean digital bubble term smslant smscript
ditherlab figlet "title" -f /path/font.flf --width 80 --center
```

Pick `small`/`smslant` for READMEs (4–5 rows), `standard`/`slant` for CLI
headers, `banner`/`block` for MOTDs. `ditherlab text "X" --font mono` is the
pixel-font alternative (lowercase, shadows, braille).

## 6. Lint before you paste: `ditherlab lint`

```
ditherlab lint art.txt            # report; exit 1 on errors
ditherlab lint art.txt --fix      # BOM, CRLF, tabs → spaces, trailing space, NBSP, zero-width
ditherlab lint art.txt --fix --pad --junctions   # + equal widths, + recompute ┌┐├┤┬┴┼ from neighbours
ditherlab lint art.txt --unicode  # +-| v ^ < > . '  →  box-drawing and arrows
ditherlab lint art.txt --ascii    # the other way (for plain-text media)
ditherlab lint art.txt --strict   # warnings count as errors
```

What it catches: tabs (unpredictable width), trailing whitespace, BOM and
CRLF, zero-width characters, combining marks, double-width characters (the
usual cause of "it lined up in my editor but not in the terminal"), framed
art whose rows differ in width, box-drawing characters whose arms point at
nothing (`┐` with nothing below) or at a character that does not connect
back (`─┌`), mixed line weights. A line touching a border from the side
(`──│`, `│` under `─`) is fine and not reported.

## 7. Choosing the style

| Destination | Style |
| :-- | :-- |
| GitHub README, docs sites, chat | `single` or `rounded` (box-drawing renders everywhere modern) |
| Plain text, email, old terminals, unknown fonts | `ascii` |
| Emphasis, headers, MOTD | `double` or `heavy` |
| Tables GitHub should render as tables | `markdown` |
