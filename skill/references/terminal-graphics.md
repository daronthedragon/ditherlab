# Terminal graphics: when to send pixels instead of characters

Many terminals can display real images. When the user's terminal is one of
them, a dithered *image* is a better deliverable than any text art — and
ditherlab produces it with the same pipeline. When it is not, fall back to
`symbols` / `braille`. Never guess: ask the terminal.

## 1. Ask first

```
ditherlab term            # truecolor / kitty / iterm / sixel / unicode + best protocol
ditherlab term --json     # for scripts
```

`term` queries the terminal directly (kitty graphics query + DA1 for sixel)
when stdin/stdout are TTYs, and falls back to environment heuristics
(`TERM_PROGRAM`, `KITTY_WINDOW_ID`, `WT_SESSION`, `COLORTERM`). Inside tmux,
graphics need passthrough (`allow-passthrough on`) — prefer text art there.

| terminal | protocol | notes |
| :-- | :-- | :-- |
| kitty, WezTerm, Ghostty, Konsole ≥ 22 | `kitty` | chunked PNG; crisp, fast |
| iTerm2, WezTerm | `iterm` | OSC 1337 inline PNG |
| xterm (+sixel), mlterm, foot, WezTerm, mintty, Windows Terminal ≥ 1.22, VS Code terminal (sixel enabled) | `sixel` | palettized ≤ 256 colors — dithering matters |
| anything truecolor | `symbols` | text, 2 colors per cell |
| plain / CI logs / README | `braille`, `ascii` | text |

## 2. Show the image

```
ditherlab show photo.jpg                       # auto-detect, fit the terminal width
ditherlab show photo.jpg --protocol sixel -w 100 -p gb -a bayer4   # dithered first, then sent as pixels
ditherlab show logo.png --bg #fff --rows 20
```

`show` resizes to the terminal (8×16 px per cell assumed), optionally
dithers (`-p`, `-a`, `--colors N` → auto palette of N), encodes for the
protocol, and prints. In a pipe or an unsupported terminal it prints text art
instead, so it is always safe to call. `ditherlab sixel|kitty|iterm <img>`
force a protocol.

## 3. What the agent does

1. `ditherlab term` once per session (or trust `--protocol auto`).
2. If `best` is kitty/iterm/sixel and the user is looking at a terminal: `ditherlab show`
   for photos and screenshots; text art only when they asked for text art, or when the
   destination is a file/README/chat.
3. For sixel, dither deliberately: `-p auto:64 -a floyd-steinberg` gives clean gradients;
   `-p gb` / `-p pico8` give the retro look; 256 colors is the ceiling.
4. Recordings (`play -o out.cast`) and GIFs stay text-based — they must play anywhere.

## 4. Reading classic ANSI art

`.ans` / `.nfo` files from the BBS era are CP437 bytes, not UTF-8. `decode`,
`render`, `score`, and `side` read them transparently (SAUCE metadata is
stripped at the 0x1A marker) and report `(read as CP437)`. Box-drawing and
shade blocks map to their Unicode equivalents, so they display correctly in
modern terminals.
