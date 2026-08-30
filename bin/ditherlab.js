#!/usr/bin/env node
/* ditherlab CLI — image → ASCII/braille/ANSI art, dithered images, banners,
 * 3D renders, video playback, and back (decode art to images). Zero deps. */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const io = require("../src/imageio.js");
const themes = require("../src/themes.js");
const Gif = require("../src/gif.js");
const scene = require("../src/scene.js");
const tune = require("../src/tune.js");
const term = require("../src/term.js");
const Figlet = require("../src/figlet.js");
Figlet.registerAll(require("../src/figfonts.js"));
const Diagram = require("../src/diagram.js");
const Lint = require("../src/lint.js");
const Fx = require("../src/fx.js");
const TextViz = require("../src/textviz.js");
const Gen = require("../src/gen.js");

const HELP = `ditherlab — dithering & ASCII art, both directions

Usage:
  ditherlab <mode> <image> [options]     text art. modes: ${codec.MODES.join(" ")}
  ditherlab 3d [shape] [options]         ray-marched primitive → text art. shapes: ${core.SHAPES.join(" ")}
                                         --text "HI" extrudes letters; --extrude logo.png extrudes an image;
                                         --scene "sphere s=1.1; box op=subtract" composes (CSG, transforms)
  ditherlab draw <scene.txt|-> [options] 2D scene DSL (rect circle ellipse line poly text) → any mode
                                         --example house|rocket|face|cup|planet   (ditherlab draw --help-dsl)
  ditherlab auto <image> [options]       search dither settings for the best structural match; --save-theme <name>
  ditherlab score <art.txt> <image>      how much of the image's structure the art preserves (0..1) — judge your own attempt
  ditherlab play <video|gif> [options]   animate in the terminal, or -o out.gif / out.cast (asciinema) / out.txt (GIF native; video needs ffmpeg)
  ditherlab show <image> [options]       the real (dithered) image inside the terminal: kitty / iTerm2 / sixel, auto-detected;
                                         --protocol kitty|iterm|sixel|auto  -p/--alg dither it first  -w width in cells
  ditherlab term                         what this terminal supports (truecolor, kitty, iTerm2, sixel, unicode) — asks it directly
  ditherlab dither <image> -o out.png    dithered / palette-quantized image file
  ditherlab decode [art.txt] -o out.png  art → source pixels (auto-detects; stdin if no file)
  ditherlab render [art.txt] -o out.png  art → picture of the art (glyphs rasterized; .gif for flipbooks)
  ditherlab undither <image> -o out.png  blur a dithered image back into tones
  ditherlab text "MESSAGE" [options]     banner text (5x7 bitmap; --font mono for real lowercase letters; --font slant = FIGlet)
  ditherlab figlet "MESSAGE" [-f font]   FIGlet banner: ${Figlet.names().join(' ')} or --font path.flf; --list; --width n --center
  ditherlab diagram <file|text|->        flowchart / sequence / state / timeline / mindmap from Mermaid, auto-detected:
                                         graph TD, sequenceDiagram (A->>B: msg, notes, loop/alt, activate),
                                         stateDiagram-v2 ([*] start/end), timeline, mindmap — or "a -> b: label" lines
                                         --style single|rounded|double|heavy|ascii|shadow|sketch  --dir TB|LR|BT|RL
                                         --color (ANSI per-node colors)   subgraph … end draws labeled containers
                                         -o out.png renders it; seq/mindmap/timeline also have their own subcommands
  ditherlab gen <kind> [options]         generative art from nothing (seeded, reproducible): truchet, maze,
                                         attractor, plant, plasma, automaton, rose — --list explains each;
                                         image kinds render through any --mode (braille default); --seed n
  ditherlab chart <file|text|->          bar chart from CSV/markdown/JSON: horizontal bars (block eighths, precise),
                                         --dir TB columns, --spark one-liner, --sorted, --color, --height n
  ditherlab table <file|text|->          box-drawing table from markdown | CSV/TSV | JSON; --style … | markdown | minimal
  ditherlab tree <dir|file|text|->       ├── tree from indented text, JSON, or a directory (--depth n)
  ditherlab box "text"                   text in a box: --style --title --padding --align --shape rect|round|stadium|diamond
  ditherlab lint <file|->                check text art: tabs, trailing space, BOM, wide/zero-width chars, ragged frames,
                                         box-drawing junctions that do not connect; --fix [--pad --junctions] rewrites,
                                         --ascii / --unicode convert line art between +-| and box-drawing; --strict
  ditherlab tui <image>                  interactive explorer in the terminal (keys change mode/width/alg/tone/theme)
  ditherlab side <a.txt> <b.txt> [...]   join art files side by side (before/after, comparisons)
  ditherlab themes | theme <cmd>         list / show / save / remove themes (see below)
  ditherlab gallery [name|tag]           hand-authored exemplars (cat, rocket, house, frames, …); --render -o x.png
  ditherlab font <atlas.json>            install a glyph atlas (exported from the web UI) for exact-font shape/render
  ditherlab demo [mode]                  render the built-in test scene, no image needed
  ditherlab info                         list modes, algorithms, charsets, palettes, glyph densities
  ditherlab serve [port]                 open the local web UI
  ditherlab mcp                          run as an MCP server over stdio (works with any MCP client)
  ditherlab fx [image] [options]         cinematic motion: camera moves over the art + effects, animated
                                         -o out.svg = looping ANIMATED SVG (crisp text, tiny, works in READMEs, no JS)
                                         --preset ${Object.keys(Fx.PRESETS).join(" ")}
                                         --camera ${Fx.CAMERA_NAMES.join("|")} or "0:0.5,0.5,1; 1:0.6,0.4,2.4" keyframes
                                         --reveal typewriter|scan|dissolve|matrix   --fx glitch,rain,snow,stars,fireworks
                                         --art file.txt animates existing art; --demo; 3d: --shape torus --spin-3d
                                         --gen attractor|plasma|automaton|rose animates a generative piece
                                         (attractor params morph, clouds drift, automata grow, roses spin)
                                         -o out.gif|.cast|.txt (or play in the terminal); --crt on .gif/.png exports
  ditherlab agents                       wire ANY agent to this tool: status table, or
    agents install <name|all>            write the instructions where that agent reads them —
                                         agentsmd (AGENTS.md: Codex/Jules/Amp/opencode/…), claude (full skill),
                                         cursor, windsurf, cline, roo, copilot, gemini, zed
                                         [--global] for the per-user location, [--dir <path>] for another project
    agents remove <name|all>             undo an install (shared files lose only the marked section)
    agents mcp [client] [--write]        MCP config for cursor|windsurf|cline|roo|vscode|zed|gemini|codex|claude|json;
                                         --write merges into the project file where that is safe
    agents md                            print the generic instructions document (pipe it anywhere)

Options:
  -w, --width <n>     output width in characters (dither: pixels). default 80 (braille 60)
  -a, --alg <name>    dither algorithm (see: ditherlab info)
      --theme <name>  start from a theme's settings (explicit flags win). see: ditherlab themes
      --strength <0..1>  dither amount (shape mode: tone blend)
  -c, --charset <x>   ramp: classic dense blocks minimal binary bars digits hearts, or a literal
                      string least→most ink e.g. " .*#" (shape mode: restrict candidate glyphs)
  -o, --out <file>    text modes: .txt .ans .html .svg; images: .png .ppm .pgm; play: .gif .txt .ans
  -p, --palette <x>   bw gray4 gray16 gb cga ega pico8 c64 zx rgb8 amber green sepia blueprint,
                      auto:N (median cut + k-means from the image), or "#000,#fff,..."
      --gray-levels <n>  gray levels for dither command
      --color         truecolor foreground per cell for braille / half / quadrant / sextant
      --symbols <s>   symbols mode: sets blocks,geometric,braille (default) + lines,sextant,ascii or "all"
      --mono          symbols mode without color (text only)
      --edges         overlay - / | \\ edge strokes on ascii / color modes
      --frame <style> box around the art: single double round heavy ascii   --title <text>
      --paper         light-background convention (dense chars = dark pixels)
      --invert        invert brightness
      --brightness <-1..1>  --contrast <-1..1>  --gamma <n>  --sharpen <0..2>  --blur <sigma>
      --threshold <0..1>    b/w cutoff (2-level dithers, edge sensitivity)
      --seed <n>      seed for the random algorithm     --no-serpentine  left-to-right only
      --aspect <n>    character cell width/height ratio (default 0.5)
      --space         braille: plain space for empty cells
      --json          print {text, cols, rows, mode, command} instead of raw text
      --kind <k>      decode: force ramp | braille | quadrant | sextant | ansi
      --scale <n>     decode/render/text: integer upscale; svg/html: font px
      --radius <n>    undither: blur sigma (default 1.5)
      --style <s>     text: ${codec.BANNER_STYLES.join(" | ")}
      --char <c>      text: ink character for block/shadow (default █)
      --rx --ry --rz  3d: rotation in radians   --zoom <n>   --spin  (play: animate)   --shininess <n>
      --text <s>      3d: extrude banner text   --extrude <img>  3d: extrude a bitmap   --scene <spec>  --depth <n>
      --light x,y,z   3d: light direction (default -0.5,0.7,-0.6 = upper-left-front)
      --px <n>        draw: pixels per scene unit (default 4)
      --budget <n>    auto: max candidates (default all ~100)   --save-theme <name>  --use-when "…"
      --atlas <file>  use a glyph atlas for shape/render (default ~/.ditherlab/font.json if present)
      --font <f>      bitmap (5x7, default for text) | mono (shipped 8x16, lowercase) — text/render/shape/play
      --rows <n>      cap the height: width is reduced until the art fits in n rows
      --colors <n>    16 | 256 | true — downgrade truecolor escapes for older terminals / CI logs
      --bg <hex>      composite transparent pixels over a color   --trim  crop uniform borders
      --rotate <deg>  90 | 180 | 270 (clockwise)   --flip  mirror horizontally
  ditherlab inspect <image>              facts for deciding: tones, colorfulness, edges, transparency, suggested mode/width
      --levels        auto-levels (stretch 1st..99th percentile) before dithering
      --linear        dither in linear light (gamma-correct tones; mid-gray ≈ 21% ink, not 50%)
      --oklab         palette matching in OKLab (perceptual) + linear-light error diffusion
      --clahe <0..1>  local contrast (CLAHE-lite) amount
      --fps <n>       play: frames per second (default 10)   --frames <n>  cap   --loop  repeat
      --demo          built-in test scene instead of an image file (play --demo animates it)
  -h, --help          this help

Themes (configure how art gets made; agents can teach themselves new ones):
  ditherlab themes                       list all (shipped + ~/.ditherlab/themes.json)
  ditherlab theme show <name>            settings + freehand drawing guidance
  ditherlab theme save <name> [flags] --desc "..." [--use-when "..."]   save current flags as a theme
  ditherlab theme remove <name>
  Config defaults: ~/.ditherlab/config.json  {"defaults": {"width": 72, "mode": "ascii"}}
`;

function fail(msg) {
  process.stderr.write("ditherlab: " + msg + "\n");
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { _: [] };
  const alias = { w: "width", a: "alg", c: "charset", o: "out", p: "palette", h: "help", f: "font" };
  const flags = new Set(["paper", "invert", "no-serpentine", "demo", "help", "edges", "space", "color", "json", "spin", "loop", "render", "help-dsl", "mono", "no-shadows", "levels", "trim", "flip", "linear", "oklab", "list", "center", "right", "fix", "pad", "junctions", "strict", "ascii", "unicode", "no-header", "rules", "no-title", "global", "write", "all", "crt", "spin-3d", "spark", "sorted", "solve", "soup", "lissajous"]);
  const numeric = new Set(["width", "brightness", "contrast", "gamma", "threshold", "seed", "aspect", "scale", "strength", "sharpen", "blur", "radius", "rx", "ry", "rz", "zoom", "shininess", "fps", "frames", "depth", "px", "budget", "rows", "clahe", "gray-levels", "rotate", "tabs", "max-width", "padding", "margin", "intensity", "height", "cols", "iterations", "rule", "n", "d", "morph"]);
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    if (a === "--") { opts._.push(...argv.slice(i + 1)); break; }
    if (a.startsWith("--")) a = a.slice(2);
    else if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) a = alias[a.slice(1)] || a.slice(1);
    else { opts._.push(a); continue; }
    if (alias[a]) a = alias[a];
    if (flags.has(a)) { opts[a] = true; continue; }
    const v = argv[++i];
    if (v === undefined) fail("--" + a + " needs a value");
    opts[a] = numeric.has(a) ? Number(v) : v;
    if (numeric.has(a) && Number.isNaN(opts[a])) fail("--" + a + " needs a number, got " + v);
  }
  return opts;
}

// A positional that names a file is read; "-" is stdin; anything else is the text itself.
function readTextArg(opts, what) {
  const a = opts._.length ? opts._.join(" ") : "";
  if (!a || a === "-") return readStdin();
  if (opts._.length === 1 && fs.existsSync(opts._[0]) && fs.statSync(opts._[0]).isFile()) return fs.readFileSync(opts._[0], "utf8");
  if (/[\n;>\-\[{(|,\t]/.test(a) || what === "text") return a;
  return a;
}
function figletFont(name) {
  if (!name || name === "bitmap" || name === "mono") return null;
  if (Figlet.has(name)) return Figlet.font(name);
  if (/\.(flf|tlf)$/i.test(name) || fs.existsSync(name)) { if (!fs.existsSync(name)) fail("font file not found: " + name); return Figlet.fromBytes(fs.readFileSync(name), path.basename(name)); }
  return null;
}

function readStdin() {
  try { return fs.readFileSync(0, "utf8"); } catch (e) { fail("no input file given and nothing on stdin"); }
}

const RENDER_KEYS = ["width", "alg", "charset", "strength", "paper", "invert", "edges", "space", "color", "mono", "symbols", "font", "levels", "linear", "oklab",
  "brightness", "contrast", "gamma", "sharpen", "blur", "threshold", "seed", "aspect", "palette", "mode"];

// explicit flags < theme < config defaults, resolved by themes.resolveOptions
let ATLAS = null;
function loadAtlas(opts) {
  const file = opts.atlas || path.join(themes.HOME, "font.json");
  if (ATLAS === null) {
    ATLAS = false;
    try { if (fs.existsSync(file)) { const a = JSON.parse(fs.readFileSync(file, "utf8")); if (a && a.cell && a.glyphs) ATLAS = a; } } catch (e) { ATLAS = false; }
  }
  return ATLAS || undefined;
}
function renderOpts(opts, mode) {
  const explicit = {};
  for (const k of RENDER_KEYS) if (opts[k] !== undefined) explicit[k] = opts[k];
  explicit.atlas = loadAtlas(opts);
  if (opts["no-serpentine"]) explicit.serpentine = false;
  if (mode) explicit.mode = mode;
  if (opts.clahe !== undefined) explicit.localContrast = opts.clahe;
  let out;
  try { out = themes.resolveOptions(explicit, opts.theme); } catch (e) { fail(e.message); }
  // Default width: the terminal's, when drawing straight to a TTY.
  if (out.width == null && !opts.out && process.stdout.isTTY && process.stdout.columns) out.width = Math.max(16, process.stdout.columns - 1);
  if (opts.rows) out.maxRows = opts.rows;
  return out;
}

// Honor maxRows: shrink width until the art fits (cheap geometric solve, then verify).
function renderFit(img, ropts) {
  if (!ropts.maxRows) return codec.render(img, ropts);
  const probe = (w) => codec.render(img, Object.assign({}, ropts, { width: w }));
  let art = probe(ropts.width || 80), rows = art.split("\n").length;
  if (rows <= ropts.maxRows) return art;
  let w = Math.max(8, Math.floor(((ropts.width || 80) * ropts.maxRows) / rows));
  for (let i = 0; i < 6; i++) { art = probe(w); rows = art.split("\n").length; if (rows <= ropts.maxRows) break; w = Math.max(8, w - Math.max(1, Math.ceil(w * 0.06))); }
  return art;
}

function getImage(opts, what) {
  let img;
  if (opts.demo) img = core.demoImage(320, 320);
  else {
    const file = opts._[0];
    if (!file) fail("need an image file for " + what + " (or --demo). See: ditherlab --help");
    if (!fs.existsSync(file)) fail("no such file: " + file);
    img = io.loadImage(file);
  }
  if (opts.bg) img = core.compositeBg(img, opts.bg);
  if (opts.trim) img = core.trimBorders(img);
  if (opts.rotate || opts.flip) img = core.orient(img, opts.rotate || 0, !!opts.flip);
  return img;
}

function decorate(text, opts) {
  if (opts.frame) text = codec.frame(text, { style: opts.frame, title: opts.title });
  return text;
}

// Text output: stdout, or a file whose extension picks the container.
function emit(text, opts, meta) {
  text = decorate(text, opts);
  if (opts.colors && opts.colors !== "true") text = codec.limitColors(text, opts.colors);
  if (opts.json) {
    const lines = text.split("\n");
    process.stdout.write(JSON.stringify(Object.assign({
      text, cols: Math.max(...lines.map((l) => [...codec.stripAnsi(l)].length)), rows: lines.length,
      command: "ditherlab " + process.argv.slice(2).map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" "),
    }, meta || {})) + "\n");
    return;
  }
  if (!opts.out) { process.stdout.write(text + "\n"); return; }
  const ext = path.extname(opts.out).toLowerCase();
  let body = text + "\n";
  if (ext === ".html") body = codec.toHtml(text, { paper: opts.paper, fontSize: opts.scale });
  else if (ext === ".svg") body = codec.toSvg(text, { paper: opts.paper, fontSize: opts.scale });
  else if (ext === ".png") { io.saveImage(opts.out, codec.rasterize(text, { scale: opts.scale || 2, paper: opts.paper, font: opts.font || "mono", atlas: loadAtlas(opts) })); process.stderr.write("wrote " + opts.out + "\n"); return; }
  else if (ext === ".txt") body = codec.stripAnsi(text) + "\n";
  fs.writeFileSync(opts.out, body, "utf8");
  process.stderr.write("wrote " + opts.out + "\n");
}

function upscale(img, scale) {
  const k = Math.max(1, Math.round(scale || 1));
  return k === 1 ? img : core.resampleRGBA(img, img.width * k, img.height * k);
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Animated output: frames of art → terminal, .gif, or .txt flipbook.
async function playFrames(nextFrame, opts, mode) {
  const fps = opts.fps || 10, delay = Math.round(100 / fps);
  const ropts = renderOpts(opts, mode);
  const out = opts.out, ext = out ? path.extname(out).toLowerCase() : "";
  const gifFrames = [], textFrames = [];
  let n = 0, first = true;
  const t0 = Date.now();
  for (;;) {
    const img = await nextFrame(n);
    if (!img) break;
    const art = img.__art !== undefined ? decorate(img.__art, opts) : decorate(codec.render(img, ropts), opts);
    if (ext === ".gif") gifFrames.push(codec.rasterize(art, { scale: opts.scale || 2, paper: opts.paper, font: opts.font || "mono", atlas: loadAtlas(opts) }));
    else if (ext === ".cast") textFrames.push(art);
    else if (ext) textFrames.push(ext === ".txt" ? codec.stripAnsi(art) : art);
    else {
      if (first) { process.stdout.write("\x1b[?25l\x1b[2J"); first = false; }
      process.stdout.write("\x1b[H" + art + "\n");
      const due = t0 + ((n + 1) * 1000) / fps;
      await sleep(Math.max(0, due - Date.now()));
    }
    n++;
    if (opts.frames && n >= opts.frames) break;
  }
  if (!ext) { process.stdout.write("\x1b[?25h"); return n; }
  if (ext === ".gif") {
    if (!gifFrames.length) fail("no frames");
    const frames2 = opts.crt ? gifFrames.map((f) => Fx.crt(f)) : gifFrames;
    const gif = Gif.fromImages(frames2, { delay, loop: 0 });
    fs.writeFileSync(out, gif);
    process.stderr.write("wrote " + out + " (" + gifFrames.length + " frames, " + gifFrames[0].width + "x" + gifFrames[0].height + ", " + (gif.length / 1024).toFixed(0) + " KB)\n");
  } else if (ext === ".cast") {
    // asciinema v2: header line, then [time, "o", data] events; home the cursor per frame.
    const first = codec.stripAnsi(textFrames[0] || "").split("\n");
    const header = { version: 2, width: Math.max(...first.map((l) => [...l].length)), height: first.length, timestamp: Math.floor(Date.now() / 1000), title: "ditherlab " + mode, env: { TERM: "xterm-256color", SHELL: "/bin/sh" } };
    const lines = [JSON.stringify(header)];
    lines.push(JSON.stringify([0, "o", "\u001b[?25l\u001b[2J"]));
    textFrames.forEach((f, i) => lines.push(JSON.stringify([+(i / fps).toFixed(3), "o", "\u001b[H" + f.replace(/\n/g, "\r\n") + "\r\n"])));
    lines.push(JSON.stringify([+(textFrames.length / fps).toFixed(3), "o", "\u001b[?25h"]));
    fs.writeFileSync(out, lines.join("\n") + "\n", "utf8");
    process.stderr.write("wrote " + out + " (asciinema v2, " + textFrames.length + " frames @ " + fps + " fps)\n");
  } else if (ext === ".svg") {
    fs.writeFileSync(out, codec.toSvgAnim(textFrames, { fps, paper: opts.paper, fontSize: opts.scale }), "utf8");
    process.stderr.write("wrote " + out + " (animated SVG, " + textFrames.length + " frames @ " + fps + " fps, loops, no JS)\n");
  } else {
    fs.writeFileSync(out, textFrames.join("\n\x0c\n") + "\n", "utf8");
    process.stderr.write("wrote " + out + " (" + textFrames.length + " frames, form-feed separated)\n");
  }
  return n;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opts = parseArgs(argv.slice(1));
  if (!cmd || cmd === "-h" || cmd === "--help" || opts.help) { process.stdout.write(HELP); return; }

  if (codec.MODES.includes(cmd)) {
    const img = getImage(opts, cmd + " art");
    emit(renderFit(img, renderOpts(opts, cmd)), opts, { mode: cmd });
    return;
  }

  if (cmd === "demo") {
    const mode = opts._[0] || "braille";
    if (!codec.MODES.includes(mode)) fail("demo mode must be one of: " + codec.MODES.join(", "));
    emit(renderFit(core.demoImage(320, 320), renderOpts(opts, mode)), opts, { mode });
    return;
  }

  if (cmd === "3d") {
    const ropts = renderOpts(opts);
    const mode = ropts.mode || "braille";
    let objects = null;
    if (opts.text) objects = [{ shape: "text", field: scene.textField(String(opts.text)), depth: opts.depth || 0.45 }];
    else if (opts.extrude) objects = [{ shape: "bitmap", field: scene.bitmapField(io.loadImage(opts.extrude), opts.threshold), depth: opts.depth || 0.35 }];
    else if (opts.scene) {
      objects = scene.parse3d(fs.existsSync(opts.scene) ? fs.readFileSync(opts.scene, "utf8") : opts.scene);
      for (const o of objects) {
        if (o.shape === "text") o.field = scene.textField(String(o.text));
        if (o.shape === "bitmap") o.field = scene.bitmapField(io.loadImage(o.name), o.threshold);
      }
    }
    const shape = objects ? "scene" : (opts._[0] || "torus");
    if (!objects && !core.SHAPES.includes(shape)) fail("shape must be one of: " + core.SHAPES.join(", ") + " — or use --text / --extrude / --scene");
    const renderScene = (t) => core.render3d({
      shape, objects, rx: (opts.rx || 0) + (opts.spin ? t * 0.9 : 0), ry: (opts.ry || 0) + (opts.spin ? t * 1.7 : 0), rz: opts.rz || 0,
      zoom: opts.zoom, shininess: opts.shininess, width: 240, height: 240, shadows: !opts["no-shadows"],
      light: opts.light ? String(opts.light).split(",").map(Number) : undefined,
    });
    if (opts.spin) {
      const total = opts.frames || 48;
      await playFrames((n) => Promise.resolve(n < total || (!opts.out && opts.loop) ? renderScene((n % total) / total * Math.PI * 2 / 1.7) : null), Object.assign({}, opts, { frames: opts.out || !opts.loop ? total : 0 }), mode);
      return;
    }
    emit(codec.render(renderScene(0), Object.assign(ropts, { mode })), opts, { mode, shape });
    return;
  }

  if (cmd === "draw") {
    if (opts["help-dsl"]) {
      process.stdout.write(fs.readFileSync(path.join(__dirname, "..", "src", "scene.js"), "utf8").split("\n").slice(1, 22).map((l) => l.replace(/^ \* ?/, "")).join("\n") + "\nExamples: " + Object.keys(scene.EXAMPLES).join(" ") + "\n\n" + scene.EXAMPLES.house + "\n");
      return;
    }
    let src;
    if (opts.example) { src = scene.EXAMPLES[opts.example]; if (!src) fail("examples: " + Object.keys(scene.EXAMPLES).join(", ")); }
    else if (opts._[0] && opts._[0] !== "-") src = fs.readFileSync(opts._[0], "utf8");
    else if (opts.demo) src = scene.EXAMPLES.house;
    else src = readStdin();
    const img = scene.draw(src, { px: opts.px || 4 });
    const ropts = renderOpts(opts);
    if (opts.out && /\.(png|ppm|pgm)$/i.test(opts.out) && !ropts.mode) { io.saveImage(opts.out, img); process.stderr.write("wrote " + opts.out + " (" + img.width + "x" + img.height + " scene render)\n"); return; }
    emit(codec.render(img, Object.assign(ropts, { mode: ropts.mode || "ascii" })), opts, { mode: ropts.mode || "ascii" });
    return;
  }

  if (cmd === "auto") {
    const img = getImage(opts, "auto-tuning");
    const ropts = renderOpts(opts);
    const mode = ropts.mode || "braille";
    const base = {}; for (const k of ["charset", "palette", "paper", "invert", "aspect", "color", "edges", "space", "atlas"]) if (ropts[k] !== undefined) base[k] = ropts[k];
    let lastPct = -1;
    const r = tune.tune(img, { mode, width: ropts.width || 80, budget: opts.budget, base, onProgress: opts.json ? null : (i, n) => { const pct = Math.floor((i / n) * 10); if (pct !== lastPct) { lastPct = pct; process.stderr.write("\r" + "tuning " + i + "/" + n); } } });
    if (!opts.json) process.stderr.write("\r" + " ".repeat(30) + "\r");
    if (!r.best) fail("no candidate rendered");
    // Second stage: does auto-levels help the winner?
    {
      const withLevels = Object.assign({}, r.best.opts, { levels: true });
      const sc = tune.score(codec.render(img, withLevels), img);
      if (sc.score > r.best.score + 0.005) { r.best = { opts: withLevels, score: sc.score, lum: sc.lum, edge: sc.edge, art: codec.render(img, withLevels) }; r.top.unshift(r.best); r.top = r.top.slice(0, 3); }
    }
    const describe = (c) => { const o = c.opts; return ["ditherlab", mode, opts.demo ? "--demo" : JSON.stringify(opts._[0]), "-w", o.width, "-a", o.alg, "--contrast", o.contrast, "--sharpen", o.sharpen, "--threshold", o.threshold, o.strength !== 1 ? "--strength " + o.strength : "", o.charset ? "-c " + o.charset : "", o.levels ? "--levels" : ""].filter((x) => x !== "").join(" "); };
    if (opts["save-theme"]) {
      const o = r.best.opts, settings = { mode, width: o.width, alg: o.alg, contrast: o.contrast, sharpen: o.sharpen, threshold: o.threshold };
      if (o.strength !== 1) settings.strength = o.strength; if (o.charset) settings.charset = o.charset; if (o.levels) settings.levels = true;
      themes.save({ name: opts["save-theme"], description: opts.desc || ("auto-tuned on " + (opts.demo ? "the demo scene" : path.basename(opts._[0])) + " (score " + r.best.score.toFixed(3) + ")"), use_when: opts["use-when"] || "", settings, example_command: describe(r.best) });
      process.stderr.write("saved theme '" + opts["save-theme"] + "'\n");
    }
    if (opts.json) { process.stdout.write(JSON.stringify({ best: { score: r.best.score, settings: r.best.opts, command: describe(r.best), text: decorate(r.best.art, opts) }, top: r.top.map((c) => ({ score: c.score, lum: c.lum, edge: c.edge, command: describe(c) })), tried: r.tried }) + "\n"); return; }
    process.stderr.write("tried " + r.tried + " · best " + r.best.score.toFixed(3) + " (lum " + r.best.lum.toFixed(2) + ", edge " + r.best.edge.toFixed(2) + ")\n" + r.top.map((c, i) => "  " + (i + 1) + ". " + c.score.toFixed(3) + "  " + describe(c)).join("\n") + "\n");
    // Re-render at full size with the winning settings.
    emit(codec.render(img, Object.assign({}, r.best.opts, { width: ropts.width || 80 })), opts, { mode, score: r.best.score });
    return;
  }

  if (cmd === "score") {
    const artFile = opts._[0], imgFile = opts._[1];
    if (!artFile || (!imgFile && !opts.demo)) fail("score <art.txt> <image>   (or --demo for the test scene)");
    const art = io.readArt(artFile).text;
    const img = opts.demo ? core.demoImage(320, 320) : io.loadImage(imgFile);
    const r = tune.score(art, img, { kind: opts.kind, invert: opts.invert });
    if (opts.json) { process.stdout.write(JSON.stringify({ score: +r.score.toFixed(4), luminance: +r.lum.toFixed(4), edges: +r.edge.toFixed(4), grid: r.width + "x" + r.height }) + "\n"); return; }
    process.stdout.write("score " + r.score.toFixed(3) + "  (luminance " + r.lum.toFixed(3) + ", edges " + r.edge.toFixed(3) + ", compared on a " + r.width + "×" + r.height + " grid)\n" +
      (r.score > 0.9 ? "excellent — the structure is all there" : r.score > 0.75 ? "good — recognizable; try --contrast 0.2 or a wider width for more" : r.score > 0.5 ? "weak — switch mode (braille/symbols), raise width, or run: ditherlab auto" : "poor — the art does not read as the image; re-render with ditherlab auto") + "\n");
    return;
  }

  if (cmd === "term") {
    const caps = await term.detect({ timeout: 300 });
    if (opts.json) { process.stdout.write(JSON.stringify(Object.assign({}, caps, { best: term.bestProtocol(caps) })) + "\n"); return; }
    process.stdout.write([
      "program    " + caps.program + (caps.tmux ? " (inside tmux — graphics protocols usually need passthrough)" : ""),
      "truecolor  " + caps.truecolor, "kitty      " + caps.kitty, "iterm      " + caps.iterm,
      "sixel      " + (caps.sixel === "likely" ? "likely (env); terminal did not answer DA1" : caps.sixel),
      "unicode    " + caps.unicode, "size       " + (caps.columns || "?") + "×" + (caps.rows || "?"),
      "best       " + term.bestProtocol(caps) + "   → ditherlab show image.jpg",
    ].join("\n") + "\n");
    return;
  }

  if (cmd === "show" || cmd === "sixel" || cmd === "kitty" || cmd === "iterm") {
    const img = getImage(opts, "showing");
    let proto = cmd === "show" ? (opts.protocol || "auto") : cmd;
    if (proto === "auto") proto = term.bestProtocol(await term.detect({ timeout: 300 }));
    // size: cells → pixels (assume ~8×16 px cells); default: fit the terminal width
    const cols = opts.width || Math.max(20, Math.min(160, (process.stdout.columns || 80) - 2));
    const pxW = Math.min(img.width, cols * 8);
    let pic = pxW < img.width ? core.resampleRGBA(img, pxW, Math.round((img.height / img.width) * pxW)) : img;
    if (opts.rows) { const maxH = opts.rows * 16; if (pic.height > maxH) pic = core.resampleRGBA(pic, Math.round((pic.width / pic.height) * maxH), maxH); }
    if (opts.bg) pic = core.compositeBg(pic, opts.bg);
    const dithered = opts.palette || opts.alg || opts.colors ? core.ditherRGB(pic, { palette: opts.palette || (opts.colors ? "auto:" + Math.min(256, Number(opts.colors) || 256) : "auto:256"), alg: opts.alg || "floyd-steinberg", strength: opts.strength }) : null;
    if (proto === "sixel") {
      const q = dithered || core.ditherRGB(pic, { palette: "auto:256", alg: opts.alg || "floyd-steinberg", strength: opts.strength });
      process.stdout.write(term.sixel(q) + "\n"); return;
    }
    if (proto === "kitty" || proto === "iterm") {
      const png = io.encodePNG(dithered || pic);
      process.stdout.write((proto === "kitty" ? term.kitty(png, { cols: opts.cols }) : term.iterm(png, { name: opts._[0] })) + "\n"); return;
    }
    // text fallback
    emit(renderFit(img, renderOpts(opts, proto)), opts, { mode: proto });
    return;
  }

  if (cmd === "inspect") {
    const img = getImage(opts, "inspection");
    const info = core.inspect(img);
    if (opts.json) { process.stdout.write(JSON.stringify(info) + "\n"); return; }
    process.stdout.write([
      info.width + "×" + info.height + " (" + info.megapixels + " MP, aspect " + info.aspect + ")",
      "luminance mean " + info.luminance.mean + " std " + info.luminance.std + " · tones " + info.luminance.p1 + ".." + info.luminance.p99,
      "colorfulness " + info.colorfulness + " · transparency " + info.transparency + " · edge density " + info.edgeDensity,
      "dominant " + info.dominant.join(" "),
      "widths: 24 rows → -w " + info.widthFor.rows24 + " · 40 rows → -w " + info.widthFor.rows40 + " · 80 cols → " + info.widthFor.cols80rows + " rows",
      "suggest: " + info.suggest.join("; "),
    ].join("\n") + "\n");
    return;
  }

  if (cmd === "tui") {
    const img = getImage(opts, "the tui");
    const ropts = renderOpts(opts);
    delete ropts.width; // the tui sizes to the terminal
    try { require("../src/tui.js").run(img, ropts, opts.demo ? "--demo" : opts._[0]); } catch (e) { fail(e.message); }
    return;
  }

  if (cmd === "side") {
    const files = opts._.filter(Boolean);
    if (files.length < 2) fail("side <a.txt> <b.txt> [c.txt …]  (--gap n, --titles \"a|b\")");
    const arts = files.map((f) => io.readArt(f).text.replace(/\r/g, "").replace(/\n+$/, "").split("\n"));
    const gap = " ".repeat(opts.gap == null ? 3 : Number(opts.gap));
    const widths = arts.map((a) => Math.max(...a.map((l) => codec.strWidth(l))));
    const rows = Math.max(...arts.map((a) => a.length));
    const titles = opts.titles ? String(opts.titles).split("|") : null;
    const lines = [];
    if (titles) lines.push(titles.map((t, i) => (t || "").slice(0, widths[i]).padEnd(widths[i])).join(gap));
    for (let r = 0; r < rows; r++) lines.push(arts.map((a, i) => { const l = a[r] || ""; const vis = codec.strWidth(l); return l + " ".repeat(Math.max(0, widths[i] - vis)); }).join(gap));
    emit(lines.join("\n"), opts, { files });
    return;
  }

  if (cmd === "gallery") {
    const gal = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "skill", "gallery.json"), "utf8")).pieces;
    const q = opts._[0];
    if (!q) {
      for (const k of Object.keys(gal)) process.stdout.write(k.padEnd(16) + (gal[k].tags || []).join(",").padEnd(22) + (gal[k].notes || "").slice(0, 70) + "\n");
      process.stdout.write("\nditherlab gallery <name>   ·   ditherlab gallery <tag>   ·   --render -o x.png\n");
      return;
    }
    const names = gal[q] ? [q] : Object.keys(gal).filter((k) => (gal[k].tags || []).includes(q));
    if (!names.length) fail("no piece or tag named " + q);
    const text = names.map((k) => (names.length > 1 ? "# " + k + "\n" : "") + gal[k].art.replace(/\n$/, "")).join("\n\n");
    if (opts.render || (opts.out && /\.png$/i.test(opts.out))) { const dest = opts.out || q + ".png"; io.saveImage(dest, codec.rasterize(text, { scale: opts.scale || 3, font: opts.font || "mono", atlas: loadAtlas(opts) })); process.stderr.write("wrote " + dest + "\n"); return; }
    emit(text + (names.length === 1 && gal[q].notes && !opts.json ? "\n# " + gal[q].notes : ""), opts, { names });
    return;
  }

  if (cmd === "font") {
    const file = opts._[0];
    if (!file) fail("font <atlas.json>  (export one from the web UI: Text art → download ▾ → glyph atlas)");
    const a = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!a.cell || !a.glyphs) fail("not an atlas: needs {cell:[w,h], glyphs:{…}}");
    fs.mkdirSync(themes.HOME, { recursive: true });
    fs.writeFileSync(path.join(themes.HOME, "font.json"), JSON.stringify(a));
    process.stdout.write("installed atlas " + a.cell.join("x") + " with " + Object.keys(a.glyphs).length + " glyphs → " + path.join(themes.HOME, "font.json") + "\n");
    return;
  }

  if (cmd === "play") {
    const ropts = renderOpts(opts);
    const mode = ropts.mode || "braille";
    if (opts.demo) {
      const total = opts.frames || 40;
      let n = 0;
      await playFrames((i) => Promise.resolve(i < total || (!opts.out && opts.loop) ? core.demoImage(240, 240, (i % total) / total) : null), Object.assign({}, opts, { frames: opts.out || !opts.loop ? total : 0 }), mode);
      void n;
      return;
    }
    const file = opts._[0];
    if (!file) fail("need a video/gif file (or --demo)");
    if (!fs.existsSync(file)) fail("no such file: " + file);
    // Pull all frames first (capped), then play with proper timing.
    const frames = [];
    const cap = opts.frames || (opts.out ? 200 : 1e9);
    await io.frames(file, { fps: opts.fps || 10, width: Math.max(160, (ropts.width || 80) * 4), maxFrames: cap }, (img) => frames.push(img));
    if (!frames.length) fail("no frames decoded");
    let i = 0;
    await playFrames(() => Promise.resolve(i < frames.length ? frames[i++] : opts.loop && !opts.out ? frames[(i++) % frames.length] : null), opts, mode);
    return;
  }

  if (cmd === "dither") {
    const img = getImage(opts, "dithering");
    let src = img;
    if (opts.width) src = core.resampleRGBA(img, opts.width, Math.round((img.height / img.width) * opts.width));
    let palette = opts.palette;
    if (!palette && opts["gray-levels"]) {
      const n = Math.max(2, opts["gray-levels"] | 0);
      palette = [];
      for (let i = 0; i < n; i++) {
        const v = Math.round((i * 255) / (n - 1)).toString(16).padStart(2, "0");
        palette.push("#" + v + v + v);
      }
    }
    if (opts.blur > 0) src = core.blurRGBA(src, opts.blur);
    if (opts.brightness || opts.contrast || opts.gamma || opts.invert || opts.sharpen) {
      let g = core.toGray(src);
      if (opts.sharpen > 0) g = core.sharpenGray(g, opts.sharpen, 1);
      g = core.adjustGray(g, { brightness: opts.brightness, contrast: opts.contrast, gamma: opts.gamma, invert: opts.invert });
      src = codec.imageFromGray(g);
    }
    const out = core.ditherRGB(src, {
      alg: opts.alg || "floyd-steinberg", palette: palette || "bw",
      seed: opts.seed, serpentine: !opts["no-serpentine"], strength: opts.strength,
    });
    const dest = opts.out || "dithered.png";
    io.saveImage(dest, upscale(out, opts.scale));
    process.stderr.write("wrote " + dest + " (" + out.width + "x" + out.height + ", " + out.palette.length + " colors)\n");
    return;
  }

  if (cmd === "decode") {
    const srcRead = opts._[0] && opts._[0] !== "-" ? io.readArt(opts._[0]) : { text: readStdin(), encoding: "stdin" };
    const src = srcRead.text;
    const { kind, image } = codec.decode(src, { kind: opts.kind, charset: opts.charset, paper: opts.paper });
    if (srcRead.encoding === "cp437") process.stderr.write("(read as CP437 — classic DOS/ANSI art)\n");
    const dest = opts.out || "decoded.png";
    io.saveImage(dest, upscale(image, opts.scale));
    process.stderr.write("decoded " + kind + " art → " + dest + " (" + image.width + "x" + image.height + ")\n");
    return;
  }

  if (cmd === "render") {
    const src = opts._[0] && opts._[0] !== "-" ? io.readArt(opts._[0]).text : readStdin();
    const dest = opts.out || "art.png";
    const frames = src.split(/\n?\x0c\n?/).filter((f) => f.trim());
    if (path.extname(dest).toLowerCase() === ".gif") {
      const imgs = frames.map((f) => codec.rasterize(f, { scale: opts.scale || 2, paper: opts.paper, font: opts.font || "mono", atlas: loadAtlas(opts) }));
      fs.writeFileSync(dest, Gif.fromImages(imgs, { delay: Math.round(100 / (opts.fps || 10)) }));
      process.stderr.write("wrote " + dest + " (" + imgs.length + " frames)\n");
      return;
    }
    const img = codec.rasterize(frames[0] || src, { scale: opts.scale || 2, paper: opts.paper, font: opts.font || "mono", atlas: loadAtlas(opts) });
    io.saveImage(dest, img);
    process.stderr.write("wrote " + dest + " (" + img.width + "x" + img.height + ")\n");
    return;
  }

  if (cmd === "undither") {
    const img = getImage(opts, "undithering");
    const out = core.blurRGBA(img, opts.radius == null ? 1.5 : opts.radius);
    const dest = opts.out || "undithered.png";
    io.saveImage(dest, opts.width ? core.resampleRGBA(out, opts.width, Math.round((out.height / out.width) * opts.width)) : out);
    process.stderr.write("wrote " + dest + "\n");
    return;
  }

  if (cmd === "figlet" || cmd === "fig") {
    if (opts.list) {
      for (const n of Figlet.names()) { const f = Figlet.font(n); process.stdout.write(n.padEnd(10) + " " + f.height + " rows  " + (f.comment.split("\n")[0] || "").slice(0, 60) + "\n"); }
      return;
    }
    const msg = opts._.join(" ");
    if (!msg) fail('need a message: ditherlab figlet "HELLO" [-f slant] (--list shows fonts)');
    const font = figletFont(opts.font || "standard") || Figlet.font("standard");
    const text = Figlet.render(msg, font, { width: opts.width || (process.stdout.isTTY && !opts.out ? process.stdout.columns : 0) || 0, justify: opts.center ? "center" : opts.right ? "right" : "left" });
    emit(text, opts, { banner: msg, font: font.name });
    return;
  }
  if (cmd === "diagram" || cmd === "flow" || cmd === "flowchart" || cmd === "mermaid" || cmd === "seq" || cmd === "sequence" || cmd === "timeline" || cmd === "mindmap") {
    const src = readTextArg(opts, "diagram");
    const kind = cmd === "seq" || cmd === "sequence" ? "sequence" : cmd === "timeline" || cmd === "mindmap" ? cmd : TextViz.detect(src);
    let out;
    try {
      if (kind && kind.startsWith("unsupported")) fail(kind.split(":")[1] + " diagrams are not supported yet (have: flowchart, sequence, state, timeline, mindmap)");
      if (kind === "sequence") out = TextViz.renderSeq(src, { style: opts.style, color: opts.color });
      else if (kind === "timeline") out = TextViz.renderTimeline(src, { style: opts.style });
      else if (kind === "mindmap") out = TextViz.renderMindmap(src, { style: opts.style });
      else out = Diagram.render(src, { style: opts.style || "single", direction: opts.dir || opts.direction, title: !opts["no-title"], color: opts.color });
    } catch (e) { fail(e.message); }
    emit(out, opts, { kind: kind || "diagram" });
    return;
  }
  if (cmd === "gen" || cmd === "generate") {
    if (opts.list || !opts._[0]) {
      for (const k of Gen.KINDS) process.stdout.write(k.padEnd(10) + " " + Gen.KIND_INFO[k] + "\n");
      if (!opts.list && !opts._[0]) process.stderr.write("\nusage: ditherlab gen <kind> [--seed n] [--mode m] [-w n]\n");
      return;
    }
    let r;
    try {
      r = Gen.run(opts._[0], {
        width: opts.width, rows: opts.rows, cols: opts.cols, seed: opts.seed, style: opts.style, tiles: opts.tiles,
        solve: !!opts.solve, params: opts.params, iterations: opts.iterations, depth: opts.depth,
        rule: opts.rule, soup: !!opts.soup, n: opts.n, d: opts.d, lissajous: opts.lissajous, px: opts.px,
      });
    } catch (e) { fail(e.message); }
    if (r.text) { emit(r.text, opts, { kind: "gen:" + opts._[0], meta: r.meta }); return; }
    const ropts = renderOpts(opts, opts.mode || "braille");
    if (!ropts.width) ropts.width = 64;
    let art = renderFit(r.image, ropts);
    if (r.meta && !opts.json) process.stderr.write("params: " + JSON.stringify(r.meta) + "\n");
    emit(art, opts, Object.assign({ kind: "gen:" + opts._[0] }, r.meta ? { params: r.meta } : {}));
    return;
  }

  if (cmd === "chart") {
    const src = readTextArg(opts, "chart");
    let out;
    try { out = TextViz.chart(src, { dir: opts.dir, spark: !!opts.spark, sorted: !!opts.sorted, width: opts.width, height: opts.height, style: opts.style, color: opts.color }); } catch (e) { fail(e.message); }
    emit(out, opts, { kind: "chart" });
    return;
  }
  if (cmd === "table") {
    const src = readTextArg(opts, "table");
    let out;
    try { out = Diagram.table(src, { style: opts.style || "single", header: opts["no-header"] ? false : undefined, align: opts.align, maxWidth: opts["max-width"], padding: opts.padding, title: opts.title, rules: !!opts.rules }); } catch (e) { fail(e.message); }
    emit(out, opts, { kind: "table" });
    return;
  }
  if (cmd === "tree") {
    const a = opts._[0];
    let input;
    if (a && a !== "-" && fs.existsSync(a) && fs.statSync(a).isDirectory()) {
      const maxDepth = opts.depth || 4, skip = new Set(["node_modules", ".git", ".DS_Store", "dist", "build", "__pycache__"]);
      const walk = (dir, depth) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !skip.has(d.name) && !(d.name.startsWith(".") && !opts.all)).sort((x, y) => (y.isDirectory() - x.isDirectory()) || x.name.localeCompare(y.name))
        .map((d) => ({ name: d.name + (d.isDirectory() ? "/" : ""), children: d.isDirectory() && depth < maxDepth ? walk(path.join(dir, d.name), depth + 1) : [] }));
      input = { name: opts.root || path.basename(path.resolve(a)) + "/", children: walk(a, 1) };
    } else input = readTextArg(opts, "tree");
    let out;
    try { out = Diagram.tree(input, { style: opts.style || "single", root: opts.root }); } catch (e) { fail(e.message); }
    emit(out, opts, { kind: "tree" });
    return;
  }
  if (cmd === "box") {
    const text = opts._.length === 1 && opts._[0] === "-" ? readStdin().replace(/\n$/, "") : opts._.join(" ").replace(/\\n/g, "\n");
    if (!text) fail('need text: ditherlab box "hello" [--title T --style rounded --padding 1 --align center]');
    const pad = opts.padding == null ? 1 : opts.padding;
    emit(Diagram.box(text, { style: opts.style || "single", title: opts.title, padding: opts["padding-v"] != null ? [opts["padding-v"], pad] : pad, align: opts.align, shape: opts.shape, width: opts.width, margin: opts.margin }), opts, { kind: "box" });
    return;
  }
  if (cmd === "lint") {
    const src = readTextArg(opts, "lint");
    const name = opts._.length === 1 && opts._[0] !== "-" && fs.existsSync(opts._[0]) ? opts._[0] : "(stdin)";
    if (opts.ascii || opts.unicode) {
      const out = opts.ascii ? Lint.toAscii(src) : Lint.toUnicode(src);
      if (opts.out) { fs.writeFileSync(opts.out, out.replace(/\n?$/, "\n"), "utf8"); process.stderr.write("wrote " + opts.out + "\n"); } else process.stdout.write(out.replace(/\n?$/, "\n"));
      return;
    }
    if (opts.fix) {
      const f = Lint.fix(src, { pad: !!opts.pad, junctions: !!opts.junctions, tabs: opts.tabs });
      if (opts.out) { fs.writeFileSync(opts.out, f.text, "utf8"); process.stderr.write("wrote " + opts.out + (f.applied.length ? " (" + f.applied.join("; ") + ")" : " (nothing to fix)") + "\n"); }
      else { process.stdout.write(f.text); if (f.applied.length) process.stderr.write("fixed: " + f.applied.join("; ") + "\n"); }
      return;
    }
    const report = Lint.lint(src, { maxWidth: opts["max-width"], tabs: opts.tabs });
    if (opts.json) process.stdout.write(JSON.stringify(report) + "\n");
    else process.stdout.write(Lint.format(report, name) + "\n");
    const bad = report.counts.error + (opts.strict ? report.counts.warning : 0);
    process.exit(bad ? 1 : 0);
  }

  if (cmd === "text") {
    const msg = opts._.join(" ");
    if (!msg) fail('need a message: ditherlab text "HELLO"');
    const ff = figletFont(opts.font);
    if (ff) { emit(Figlet.render(msg, ff, { width: opts.width || 0, justify: opts.center ? "center" : opts.right ? "right" : "left" }), opts, { banner: msg, font: ff.name }); return; }
    emit(codec.renderBanner(msg, { style: opts.style, scale: opts.scale, char: opts.char, aspect: opts.aspect, font: opts.font }), opts, { banner: msg });
    return;
  }

  if (cmd === "themes" || (cmd === "theme" && (!opts._[0] || opts._[0] === "list"))) {
    for (const t of themes.all()) process.stdout.write(themes.describe(t) + "\n\n");
    process.stdout.write("user themes file: " + themes.USER_THEMES + "\nconfig: " + themes.USER_CONFIG + "\n");
    return;
  }
  if (cmd === "theme") {
    const sub = opts._[0], name = opts._[1];
    if (sub === "show") { if (!name) fail("theme show <name>"); process.stdout.write(themes.describe(themes.get(name)) + "\n" + JSON.stringify(themes.get(name), null, 2) + "\n"); return; }
    if (sub === "save") {
      if (!name) fail("theme save <name> [render flags] --desc \"...\" [--use-when \"...\"] [--ramp \"...\"] [--strokes \"...\"] [--rule \"...\"]");
      const settings = {};
      for (const k of RENDER_KEYS) if (opts[k] !== undefined) settings[k] = opts[k];
      if (opts["no-serpentine"]) settings.serpentine = false;
      const freehand = {};
      if (opts.ramp) freehand.ramp = opts.ramp;
      if (opts.strokes) freehand.strokes = opts.strokes;
      if (opts.rule) freehand.rules = String(opts.rule).split("|").map((s) => s.trim()).filter(Boolean);
      const file = themes.save({ name, description: opts.desc || "", use_when: opts["use-when"] || "", settings, freehand: Object.keys(freehand).length ? freehand : undefined, example_command: opts.example });
      process.stdout.write("saved theme '" + name + "' → " + file + "\n" + themes.describe(themes.get(name)) + "\n");
      return;
    }
    if (sub === "remove") { if (!name) fail("theme remove <name>"); themes.remove(name); process.stdout.write("removed " + name + "\n"); return; }
    fail("theme subcommands: list | show <name> | save <name> | remove <name>");
  }

  if (cmd === "info") {
    const lines = [];
    lines.push("modes:");
    for (const m of codec.MODES) lines.push("  " + m.padEnd(9) + codec.MODE_INFO[m]);
    lines.push("algorithms: " + core.ALGORITHMS.join(" "));
    lines.push("charsets:");
    for (const k of Object.keys(codec.CHARSETS)) lines.push("  " + k.padEnd(9) + JSON.stringify(codec.CHARSETS[k]));
    lines.push("palettes:   " + Object.keys(core.PALETTES).join(" ") + "  auto:N  or \"#112233,#aabbcc,...\"");
    lines.push("3d shapes:  " + core.SHAPES.join(" "));
    lines.push("banner:     styles " + codec.BANNER_STYLES.join(" ") + "; 5x7 font, A-Z 0-9 punctuation");
    lines.push("frames:     " + Object.keys(codec.FRAMES).join(" "));
    lines.push("themes:     " + themes.all().map((t) => t.name).join(" "));
    lines.push("scenes:     draw --example " + Object.keys(scene.EXAMPLES).join("|") + "  (ditherlab draw --help-dsl)");
    lines.push("gallery:    " + Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "skill", "gallery.json"), "utf8")).pieces).join(" "));
    lines.push("outputs:    .txt .ans .html .svg .png (text modes)  .png .ppm .pgm (dither/decode/undither)  .gif (play/render)");
    const dens = codec.glyphTable().slice().sort((a, b) => a.ink - b.ink).map((g) => g.ch + ":" + g.ink);
    lines.push("glyph ink (5x7 font, least→most, of 35 px): " + dens.join(" "));
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }

  if (cmd === "fx") {
    const ropts = renderOpts(opts, opts.mode);
    if (!ropts.width) ropts.width = 64;
    const preset = opts.preset ? Fx.PRESETS[opts.preset] : null;
    if (opts.preset && !preset) fail("unknown preset: " + opts.preset + " (have: " + Object.keys(Fx.PRESETS).join(", ") + ")");
    const fopts = Object.assign({}, preset || {}, {
      frames: opts.frames || 36,
      seed: opts.seed,
      intensity: opts.intensity,
    });
    if (opts.camera) fopts.camera = opts.camera;
    if (opts.reveal) fopts.reveal = opts.reveal;
    if (opts.fx) fopts.fx = opts.fx;
    if (!fopts.camera && !fopts.reveal && !fopts.fx) fopts.camera = "ken-burns";
    let renderFrame;
    if (opts.gen) {
      const kind = opts.gen;
      if (["attractor", "plasma", "automaton", "rose"].indexOf(kind) < 0) fail("fx --gen supports attractor|plasma|automaton|rose (static kinds: use plain ditherlab gen)");
      const gopts = { seed: opts.seed, params: opts.params, rule: opts.rule, n: opts.n, d: opts.d, morph: opts.morph, iterations: opts.iterations || 120000 };
      renderFrame = (tf, t) => renderFit(tf(Gen.run(kind, Object.assign({}, gopts, { t })).image), Object.assign({}, ropts, { mode: ropts.mode || "braille" }));
      if (!opts.camera && !opts.preset) fopts.camera = null; // the piece itself moves; no default drift
    } else if (opts.art) {
      const art = io.readArt(opts.art).text.replace(/\s+$/, "");
      renderFrame = () => art;
    } else if (opts.shape || opts["spin-3d"]) {
      renderFrame = (tf, t) => {
        const img = core.render3d({ shape: opts.shape || "torus", rx: (opts.rx || 0.6) + (opts["spin-3d"] ? 0 : 0), ry: (opts.ry || 0) + (opts["spin-3d"] ? t * Math.PI * 2 : 0), zoom: opts.zoom, width: 220, height: 220 });
        return renderFit(tf(img), Object.assign({}, ropts, { mode: ropts.mode || "braille" }));
      };
    } else {
      const src = opts.demo || !opts._[0] ? core.demoImage(360, 360) : io.loadImage(opts._[0]);
      const base = core.orient(src, opts);
      renderFrame = (tf) => renderFit(tf(base), ropts);
    }
    const fps = opts.fps || 12;
    const arts = Fx.frames(fopts, renderFrame);
    let i = 0;
    await playFrames(async () => (i < arts.length ? null : null) || (i < arts.length ? { __art: arts[i++] } : null), Object.assign({}, opts, { fps }), "fx");
    return;
  }

  if (cmd === "agents" || cmd === "agent") {
    const agents = require("../src/agents.js");
    const sub = opts._[0];
    const aOpts = { dir: opts.dir, global: !!opts.global, linked: true };
    const show = (r) => { for (const x of [].concat(r)) process.stdout.write("  " + (x.id || "").padEnd(9) + x.action.padEnd(18) + " " + x.file + "\n"); };
    try {
      if (!sub || sub === "list" || sub === "status") {
        process.stdout.write("agent      project (" + (opts.dir || process.cwd()) + ")   global\n");
        for (const r of agents.status(aOpts)) process.stdout.write("  " + r.id.padEnd(9) + r.project.padEnd(26) + r.global + "   — " + r.name + "\n");
        process.stdout.write("\ninstall: ditherlab agents install <name|all> [--global] [--dir <project>]\nMCP:     ditherlab agents mcp <client> [--write]\n");
        return;
      }
      if (sub === "md" || sub === "doc") { process.stdout.write(agents.doc(aOpts)); return; }
      if (sub === "install") { const id = opts._[1] || (opts.all ? "all" : null); if (!id) fail("agents install <" + agents.TARGET_IDS.join("|") + "|all>"); show(agents.install(id, aOpts)); return; }
      if (sub === "remove" || sub === "uninstall") { const id = opts._[1] || (opts.all ? "all" : null); if (!id) fail("agents remove <name|all>"); show(agents.remove(id, aOpts)); return; }
      if (sub === "mcp") {
        const client = opts._[1] || "json";
        if (opts.write) { const r = agents.mcpWrite(client, aOpts); process.stdout.write(r.action + " → " + r.file + "\n"); return; }
        const c = agents.mcpConfig(client);
        process.stdout.write("# " + c.file + "\n" + c.config + "\n");
        return;
      }
      fail("agents: unknown subcommand " + sub + " (list | install | remove | mcp | md)");
    } catch (e) { fail(e.message); }
    return;
  }

  if (cmd === "serve") { process.argv[2] = opts._[0] || ""; require("./serve.js"); return; }
  if (cmd === "mcp") { require("../src/mcp.js").serve(); return; }

  fail("unknown command: " + cmd + ". See: ditherlab --help");
}

// Downstream closed the pipe (e.g. | head): exit quietly instead of a stack trace.
process.stdout.on("error", (e) => { if (e.code === "EPIPE") process.exit(0); throw e; });
main().catch((e) => fail(e.message));
