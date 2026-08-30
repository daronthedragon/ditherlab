# Motion: cinematic camera moves, reveals, and effect layers

Static art is half the medium. `ditherlab fx` animates any source with the
vocabulary of camera work — and because a camera move is just a time-varying
crop sampled *before* dithering, every frame is honest pipeline output.

## 1. One word: presets

```
ditherlab fx photo.jpg --preset crash-zoom -o out.gif
ditherlab fx --demo --preset boot -o boot.cast        # scanline reveal + light glitch
```

Presets: `crash-zoom ken-burns dolly-in pull-back vertigo handheld` (camera),
`matrix typewriter dissolve scan` (reveals), `glitch rainy snowy starfield`
(layers), `finale` (pull-back + fireworks), `boot` (scan + glitch).

## 2. Compose it yourself

```
ditherlab fx photo.jpg --camera dolly-in --fx rain,glitch --frames 48 --fps 12 -o out.gif
ditherlab fx logo.png --reveal typewriter --frames 30 -o reveal.cast
ditherlab fx --demo --camera "0:0.5,0.5,1; 0.6:0.7,0.3,2.6; 1:0.5,0.5,1.4" -o path.gif
ditherlab fx --shape torus --spin-3d --fx stars -o orbit.txt      # true 3D orbit (real geometry)
ditherlab fx --art piece.txt --fx snow -o snowy.gif               # animate finished art
```

- **Cameras** (`--camera`): `ken-burns` (drift + slow zoom), `crash-zoom` (fast
  ease-in punch), `dolly-in`, `pull-back`, `pan`, `tilt`, `handheld` (seeded
  jitter), `vertigo` (dolly-zoom stretch), or `t:x,y,zoom` keyframes
  (x,y = view centre 0–1, zoom ≥ 1; linear between keys).
- **Reveals** (`--reveal`): `typewriter` (cell by cell with a cursor), `scan`
  (line wipe), `dissolve` (seeded per-cell), `matrix` (katakana rain heads that
  leave the art behind). At t=1 the art is complete — reveals never lie.
- **Layers** (`--fx`, comma list): `glitch` (row tears + block corruption, in
  bursts), `rain`, `snow`, `stars` (ambient — drawn only into empty cells),
  `fireworks` (foreground — draws over the art). `--intensity 0..1` scales glitch.
- Deterministic: same `--seed` → same animation, so results are reproducible
  in tests and CI.

## 3. Outputs

`-o out.gif` (rasterized with the mono atlas; `--crt` adds scanlines,
phosphor glow, vignette), `-o out.cast` (asciinema v2 — plays in any
terminal with `asciinema play`, embeddable on GitHub via asciinema.org),
`-o out.txt` (form-feed-separated frames), or no `-o` to play in the
terminal. MCP: the `animate_art` tool takes the same options.

## 4. Taste

- One move per piece. A crash-zoom *and* glitch *and* rain reads as noise;
  `--preset boot` and `finale` show restrained pairings.
- Match duration to the move: reveals want 24–36 frames; camera moves read
  well at 32–48; loops (`rain`, `stars`) can be short (12–16) since they cycle.
- READMEs: GIF ≤ 64 columns wide, ≤ 40 frames, or the file gets heavy.
- The web UI's **Director** tab is the same engine with a scrubber: pick a
  preset chip, scrub the timeline, export GIF/WebM, copy the `.cast`.
