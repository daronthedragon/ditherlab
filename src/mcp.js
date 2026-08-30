#!/usr/bin/env node
/*
 * ditherlab MCP server — Model Context Protocol over stdio (JSON-RPC 2.0,
 * newline-delimited). Exposes the lab to any MCP-aware agent with no deps.
 *   claude mcp add ditherlab -- node /path/to/ditherlab/src/mcp.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("./core.js");
const codec = require("./artcodec.js");
const io = require("./imageio.js");
const themes = require("./themes.js");
const scene = require("./scene.js");
const tune = require("./tune.js");
const Figlet = require("./figlet.js");
Figlet.registerAll(require("./figfonts.js"));
const Diagram = require("./diagram.js");
const Lint = require("./lint.js");
const Fx = require("./fx.js");
const TextViz = require("./textviz.js");
const Gen = require("./gen.js");
const Gif = require("./gif.js");
const GALLERY = path.join(__dirname, "..", "skill", "gallery.json");
const REFS = path.join(__dirname, "..", "skill", "references");
const VERSION = require("../package.json").version;

const RENDER_PROPS = {
  image_path: { type: "string", description: "Path to an image (PNG/BMP/PGM/PPM natively; JPEG/WebP/GIF via ffmpeg)." },
  demo: { type: "boolean", description: "Use the built-in test scene instead of an image." },
  mode: { type: "string", enum: codec.MODES, description: "Output family. braille = most detail, shape = stroke-following sketch, ansi = truecolor half-blocks." },
  theme: { type: "string", description: "Theme name to start from (see list_themes); explicit fields override it." },
  width: { type: "integer", description: "Width in characters (default 80)." },
  alg: { type: "string", enum: core.ALGORITHMS, description: "Dither algorithm." },
  charset: { type: "string", description: "Ramp name (classic dense blocks minimal binary bars digits hearts) or literal ramp, least→most ink." },
  palette: { type: "string", description: "Palette name, auto:N, or '#hex,#hex' — for ansi/color modes." },
  strength: { type: "number", description: "Dither strength 0..1." },
  threshold: { type: "number", description: "B/W cutoff 0..1 (2-level dithers, edge sensitivity)." },
  contrast: { type: "number" }, brightness: { type: "number" }, gamma: { type: "number" },
  sharpen: { type: "number" }, blur: { type: "number" },
  edges: { type: "boolean", description: "Overlay edge strokes on ramp modes." },
  color: { type: "boolean", description: "Truecolor per cell for braille/half/quadrant/sextant." },
  symbols: { type: "string", description: "symbols mode: which sets to match against — blocks,geometric,braille (default), plus lines, sextant, ascii, or 'all'." },
  mono: { type: "boolean", description: "symbols mode without color (text only)." },
  invert: { type: "boolean" }, paper: { type: "boolean", description: "Light-background convention." },
  frame: { type: "string", enum: Object.keys(codec.FRAMES), description: "Box-drawing frame around the art." },
  levels: { type: "boolean", description: "Auto-levels (stretch 1st..99th percentile) before dithering — helps hazy or murky photos." },
  localContrast: { type: "number", description: "Local contrast (CLAHE-lite) 0..1." },
  rows: { type: "integer", description: "Cap the height in rows; width is reduced to fit." },
  font: { type: "string", enum: ["bitmap", "mono"], description: "Glyph source for banners/rasterizing/shape: bitmap 5x7 (default for banners) or mono 8x16 (real lowercase letters)." },
  colors: { type: "string", enum: ["true", "256", "16"], description: "Color depth of ANSI output; 256 or 16 for terminals/log viewers without truecolor." },
  bg: { type: "string", description: "Composite transparent pixels over this #hex before rendering." },
  trim: { type: "boolean", description: "Crop uniform borders first." },
  title: { type: "string", description: "Title in the frame's top border." },
};

const TOOLS = [
  {
    name: "render_text_art",
    description: "Turn an image (or the demo scene) into text art: ASCII ramp, shape-matched sketch, braille, blocks, truecolor ANSI, edge sketch. Returns the art as text. Prefer this over hand-typing art.",
    inputSchema: { type: "object", properties: RENDER_PROPS },
  },
  {
    name: "render_3d",
    description: "Ray-march a 3D primitive (sphere, torus, box, cylinder, capsule, octahedron, scene) with lighting and turn it into text art. Rotation in radians.",
    inputSchema: {
      type: "object",
      properties: Object.assign({
        shape: { type: "string", enum: core.SHAPES, description: "Primitive to render (default torus)." },
        text: { type: "string", description: "Extrude this text (5x7 banner font) as 3D letters instead of a primitive." },
        scene: { type: "string", description: "Multi-object spec, one per line or ;-separated: '<shape> x= y= z= rx= ry= rz= s= op=union|subtract|intersect|smooth' — e.g. 'sphere s=1.1; box op=subtract s=0.8 ry=0.6'." },
        depth: { type: "number", description: "Extrusion depth for text (default 0.45)." },
        rx: { type: "number" }, ry: { type: "number" }, rz: { type: "number" },
        zoom: { type: "number" }, shininess: { type: "number" },
        light: { type: "array", items: { type: "number" }, description: "Light direction [x,y,z]." },
      }, RENDER_PROPS),
    },
  },
  {
    name: "banner",
    description: "Render a short text as a big 5×7 bitmap-font banner (block, shadow, half, braille, quadrant styles), optionally framed.",
    inputSchema: {
      type: "object", required: ["text"],
      properties: {
        text: { type: "string" }, style: { type: "string", enum: codec.BANNER_STYLES }, font: { type: "string", enum: ["bitmap", "mono"], description: "mono = real lowercase letters (8x16)." },
        scale: { type: "integer" }, char: { type: "string", description: "Ink character for block/shadow." },
        frame: { type: "string", enum: Object.keys(codec.FRAMES) }, title: { type: "string" },
      },
    },
  },
  {
    name: "animate_art",
    description: "Cinematic motion over an image or the demo scene: camera moves (ken-burns, crash-zoom, dolly-in, pull-back, pan, tilt, handheld, vertigo, or 't:x,y,zoom' keyframes), reveals (typewriter, scan, dissolve, matrix), effect layers (glitch, rain, snow, stars, fireworks), or a one-word preset. Writes an animated GIF (out_path .gif), an asciinema .cast, or returns the frames as form-feed-separated text. Every frame is real dithered output.",
    inputSchema: { type: "object", properties: {
      image_path: { type: "string", description: "Source image; omit for the built-in demo scene." },
      gen: { type: "string", enum: ["attractor", "plasma", "automaton", "rose"], description: "Animate a generative piece instead of an image (params morph / clouds drift / automata grow / roses spin)." },
      preset: { type: "string", enum: Object.keys(Fx.PRESETS) },
      camera: { type: "string", description: "Camera name or keyframe path '0:0.5,0.5,1; 1:0.6,0.4,2.4'." },
      reveal: { type: "string", enum: Fx.REVEAL_NAMES },
      fx: { type: "string", description: "Comma list: glitch, rain, snow, stars, fireworks." },
      mode: { type: "string" }, width: { type: "integer" }, frames: { type: "integer" }, fps: { type: "integer" },
      crt: { type: "boolean", description: "CRT post (scanlines + glow) on GIF output." },
      out_path: { type: "string", description: ".gif or .cast or .txt; omit to get the text frames inline." },
    } },
  },
  {
    name: "figlet",
    description: "Classic FIGlet banner (real .flf fonts with full smushing: standard, slant, small, big, banner, shadow, script, mini, block, lean, digital, bubble, term…). Use for README/CLI headers and logos in plain ASCII.",
    inputSchema: { type: "object", required: ["text"], properties: { text: { type: "string" }, font: { type: "string", description: "Font name (see list) or a path to an .flf/.tlf file." }, width: { type: "integer", description: "Wrap width in columns (0 = none)." }, justify: { type: "string", enum: ["left", "center", "right"] }, list: { type: "boolean", description: "Return the font list instead of rendering." }, frame: { type: "string", enum: Object.keys(codec.FRAMES) }, title: { type: "string" } } },
  },
  {
    name: "diagram",
    description: "Diagrams → text art, auto-detected from Mermaid: flowcharts (graph TD/LR; A[Start] --> B{Decide?}; shapes; -.-> ==> <-->; & fan-out; subgraph…end drawn as labeled containers) or plain 'a -> b: label' lines; sequence diagrams (sequenceDiagram; A->>B: msg; -->>; -x; -); notes; loop/alt/opt/par; activate; autonumber); state diagrams (stateDiagram-v2, [*]); timeline; mindmap (mirrored horizontal tree). Layered layout, correct box-drawing junctions. Use instead of hand-drawing any of these.",
    inputSchema: { type: "object", required: ["source"], properties: { source: { type: "string" }, style: { type: "string", enum: ["single", "rounded", "double", "heavy", "ascii", "shadow", "sketch"], description: "ascii = +-| only (safest everywhere); shadow = ▒ drop shadows; sketch = hand-drawn look." }, direction: { type: "string", enum: ["TB", "LR", "BT", "RL"], description: "Flowcharts: overrides the graph's own direction." }, color: { type: "boolean", description: "ANSI per-node colors (terminals only)." } } },
  },
  {
    name: "generate_art",
    description: "Generative art from nothing — seeded and reproducible: truchet (10 PRINT tile fields, arc/block/pipe tilesets), maze (perfect maze, box-drawing, optional solved path), attractor (de Jong strange attractor — stunning in braille), plant (L-system tree), plasma (value-noise clouds), automaton (elementary CA, rule 0–255), rose (rhodonea / Lissajous curves). Image kinds render through any mode (braille default). Use when asked for 'something cool', screensaver art, posters, or abstract/unique pieces.",
    inputSchema: { type: "object", required: ["kind"], properties: {
      kind: { type: "string", enum: ["truchet", "maze", "attractor", "plant", "plasma", "automaton", "rose"] },
      seed: { type: "integer", description: "Same seed → same piece." },
      mode: { type: "string", description: "Render mode for image kinds (braille, ascii, blocks, half, flow, hatch, stipple…)." },
      width: { type: "integer" }, rows: { type: "integer" },
      tiles: { type: "string", enum: ["classic", "arcs", "blocks", "pipes", "ascii"], description: "truchet tileset." },
      solve: { type: "boolean", description: "maze: draw the solution path." },
      params: { type: "string", description: "attractor: a,b,c,d numbers." },
      rule: { type: "integer", description: "automaton: 0–255 (30, 90, 110…)." },
      depth: { type: "integer", description: "plant: 3–6." },
      n: { type: "integer", description: "rose petals numerator." }, d: { type: "integer", description: "rose denominator." },
    } },
  },
  {
    name: "chart",
    description: "Bar chart as text from CSV / markdown table / JSON: horizontal bars with sub-cell block precision (▏▎▍▌▋▊▉█), column charts (dir=TB), or a one-line sparkline. Labels and numeric column are found automatically.",
    inputSchema: { type: "object", required: ["data"], properties: { data: { type: "string" }, dir: { type: "string", enum: ["LR", "TB"] }, spark: { type: "boolean" }, sorted: { type: "boolean" }, width: { type: "integer" }, height: { type: "integer" } } },
  },
  {
    name: "table",
    description: "Box-drawing table from markdown, CSV/TSV, or JSON (array of arrays / objects). Numbers right-align automatically; wide (CJK/emoji) characters are measured correctly; cells can wrap.",
    inputSchema: { type: "object", required: ["data"], properties: { data: { type: "string", description: "Markdown table, CSV/TSV text, or JSON." }, style: { type: "string", enum: ["single", "rounded", "double", "heavy", "ascii", "markdown", "minimal"] }, header: { type: "boolean" }, align: { type: "string", description: "auto | left | right | center" }, max_width: { type: "integer", description: "Wrap cells wider than this." }, title: { type: "string" } } },
  },
  {
    name: "tree",
    description: "├── tree from indented text (2-space or tab indentation, optional bullets), JSON, or a directory path.",
    inputSchema: { type: "object", required: ["data"], properties: { data: { type: "string", description: "Indented text, JSON, or a directory path." }, style: { type: "string", enum: ["single", "rounded", "heavy", "double", "ascii"] }, root: { type: "string", description: "Root label." }, depth: { type: "integer", description: "Directory depth limit (default 4)." } } },
  },
  {
    name: "box",
    description: "Put text in a box: styles single/rounded/double/heavy/ascii, shapes rect/round/stadium/diamond, optional title in the border, padding, alignment. Widths are wide-char aware.",
    inputSchema: { type: "object", required: ["text"], properties: { text: { type: "string" }, style: { type: "string", enum: ["single", "rounded", "double", "heavy", "ascii"] }, shape: { type: "string", enum: ["rect", "round", "stadium", "diamond"] }, title: { type: "string" }, padding: { type: "integer" }, align: { type: "string", enum: ["left", "center", "right"] }, width: { type: "integer", description: "Minimum inner width." } } },
  },
  {
    name: "lint_art",
    description: "Check hand-written or generated text art before shipping it: tabs, trailing space, BOM/CRLF, zero-width and double-width characters, ragged framed rows, box-drawing junctions that do not connect, dangling corners. fix=true returns a repaired version (safe normalizations; pad/junctions optional); convert='ascii'|'unicode' translates line art between +-| and box-drawing characters.",
    inputSchema: { type: "object", required: ["art"], properties: { art: { type: "string" }, fix: { type: "boolean" }, pad: { type: "boolean", description: "With fix: pad rows to equal width." }, junctions: { type: "boolean", description: "With fix: recompute box-drawing junction characters from their neighbours." }, convert: { type: "string", enum: ["ascii", "unicode"] }, max_width: { type: "integer" } } },
  },
  {
    name: "decode_art",
    description: "Decode ASCII / braille / quadrant / sextant / ANSI art back into an image. Writes a PNG if out_path is given, else returns the image inline. Use it to SEE what pasted art depicts before describing it.",
    inputSchema: {
      type: "object", required: ["art"],
      properties: {
        art: { type: "string" }, kind: { type: "string", enum: ["ramp", "braille", "quadrant", "sextant", "ansi"] },
        scale: { type: "integer", description: "Integer upscale (default 4)." }, out_path: { type: "string" },
        paper: { type: "boolean" }, charset: { type: "string" },
      },
    },
  },
  {
    name: "render_art_image",
    description: "Rasterize text art (what it LOOKS like, with glyphs) into a PNG — for sharing art as an image. Writes out_path or returns the image inline.",
    inputSchema: { type: "object", required: ["art"], properties: { art: { type: "string" }, scale: { type: "integer" }, out_path: { type: "string" }, paper: { type: "boolean" } } },
  },
  {
    name: "dither_image",
    description: "Dither / palette-quantize an image file to a new PNG (bw, gray levels, Game Boy, PICO-8, auto:N, custom hex palettes; 18 algorithms).",
    inputSchema: {
      type: "object", required: ["image_path", "out_path"],
      properties: {
        image_path: { type: "string" }, out_path: { type: "string" }, palette: { type: "string" },
        alg: { type: "string", enum: core.ALGORITHMS }, width: { type: "integer", description: "Output pixel width." },
        strength: { type: "number" }, scale: { type: "integer", description: "Nearest-neighbor upscale of the result." },
      },
    },
  },
  {
    name: "draw_scene",
    description: "Draw a 2D scene from primitives (geometry first, then it becomes art in any mode). DSL, one per line: 'size W H', 'bg <tone>', 'rect x y w h fill= stroke= width= rotate= shade=', 'circle cx cy r', 'ellipse cx cy rx ry', 'line x1 y1 x2 y2 width=', 'poly x,y x,y …', 'text x y \"TXT\" size= align='. Tones are 0..1 gray or #hex; shade=sphere|cylinder|linear:<deg>. Units 0..100. Use this for 'draw a house/rocket/face' instead of typing characters.",
    inputSchema: { type: "object", required: ["scene"], properties: Object.assign({ scene: { type: "string" }, example: { type: "string", enum: Object.keys(scene.EXAMPLES), description: "Use a built-in example instead of scene." } }, RENDER_PROPS) },
  },
  {
    name: "auto_tune",
    description: "Search dither/tone settings for an image and mode, scoring each by how much source structure survives (luminance + edge correlation after decoding the art). Returns the best art, the settings, and the CLI command; optionally saves them as a theme. Use before hand-tuning.",
    inputSchema: {
      type: "object",
      properties: {
        image_path: { type: "string" }, demo: { type: "boolean" }, mode: { type: "string", enum: codec.MODES }, width: { type: "integer" },
        budget: { type: "integer", description: "Max candidates (default: the whole grid, ~30–110)." },
        save_theme: { type: "string", description: "Save the winner under this theme name." }, use_when: { type: "string" },
        paper: { type: "boolean" }, invert: { type: "boolean" }, charset: { type: "string" }, palette: { type: "string" },
      },
    },
  },
  {
    name: "score_art",
    description: "Judge text art against the image it is supposed to depict: 0..1 structural score (luminance + edge correlation after decoding/rasterizing the art). Use it to check your own attempt — including hand-drawn art against a reference image — before showing it.",
    inputSchema: { type: "object", required: ["art"], properties: { art: { type: "string" }, image_path: { type: "string" }, demo: { type: "boolean" }, kind: { type: "string" } } },
  },
  {
    name: "inspect_image",
    description: "Measure an image before rendering: size, aspect, luminance stats, colorfulness, transparency, edge density, dominant colors, suggested mode/flags, and the width that fits 24/40 rows. Cheap; call it first when unsure how to render.",
    inputSchema: { type: "object", properties: { image_path: { type: "string" }, demo: { type: "boolean" } } },
  },
  {
    name: "gallery",
    description: "Hand-authored exemplar art (cat, dog, house, rocket, heart, frames, arrows, dividers, shaded sphere, isometric cube, …) with notes on proportion and stroke. Look at these before drawing something small by hand.",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "Piece name or a tag (animal, object, symbol, ui, 3d, tiny, small). Omit to list." } } },
  },
  {
    name: "list_themes",
    description: "List available themes (shipped + user-learned) with their settings and freehand drawing guidance. Read this before hand-drawing art in a requested style.",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "Show one theme in full." } } },
  },
  {
    name: "save_theme",
    description: "Teach ditherlab a new theme (or override one): a name, description, when to use it, CLI settings, and freehand guidance. Persists to ~/.ditherlab/themes.json so it is available in every future session.",
    inputSchema: {
      type: "object", required: ["name", "settings"],
      properties: {
        name: { type: "string", description: "kebab-case" }, description: { type: "string" }, use_when: { type: "string" },
        settings: { type: "object", description: "Render options, same keys as render_text_art (mode, width, alg, palette, ...)." },
        freehand: { type: "object", description: "{ ramp, strokes, rules: [] } — how to draw this look by hand." },
        example_command: { type: "string" },
      },
    },
  },
  {
    name: "info",
    description: "List modes, algorithms, charsets, palettes, shapes, banner styles, and the glyph density table.",
    inputSchema: { type: "object", properties: {} },
  },
];

// ---------------------------------------------------------------- helpers

const text = (s) => ({ type: "text", text: s });
const imageContent = (img) => ({ type: "image", data: io.encodePNG(img).toString("base64"), mimeType: "image/png" });

function loadInput(a) {
  let img;
  if (a.demo || !a.image_path) img = core.demoImage(320, 320);
  else { if (!fs.existsSync(a.image_path)) throw new Error("no such file: " + a.image_path); img = io.loadImage(a.image_path); }
  if (a.bg) img = core.compositeBg(img, a.bg);
  if (a.trim) img = core.trimBorders(img);
  return img;
}

function finish(art, a) {
  if (a.frame) art = codec.frame(art, { style: a.frame, title: a.title });
  if (a.colors && a.colors !== "true") art = codec.limitColors(art, a.colors);
  return art;
}

function upscale(img, k) {
  k = Math.max(1, Math.round(k || 1));
  return k === 1 ? img : core.resampleRGBA(img, img.width * k, img.height * k);
}

function call(name, a) {
  a = a || {};
  switch (name) {
    case "render_text_art": {
      const opts = themes.resolveOptions(a, a.theme);
      const img = loadInput(a);
      let art = codec.render(img, opts);
      if (a.rows) { // shrink width until it fits
        let w = opts.width || 80, rows = art.split("\n").length;
        for (let i = 0; i < 6 && rows > a.rows && w > 8; i++) { w = Math.max(8, Math.floor((w * a.rows) / rows) - (i ? 1 : 0)); art = codec.render(img, Object.assign({}, opts, { width: w })); rows = art.split("\n").length; }
      }
      return [text(finish(art, a))];
    }
    case "render_3d": {
      const opts = themes.resolveOptions(a, a.theme);
      let objects = null;
      if (a.text) objects = [{ shape: "text", field: scene.textField(String(a.text)), depth: a.depth || 0.45 }];
      else if (a.scene) { objects = scene.parse3d(a.scene); for (const o of objects) if (o.shape === "text") o.field = scene.textField(String(o.text)); }
      const img = core.render3d({ shape: a.shape, objects, rx: a.rx, ry: a.ry, rz: a.rz, zoom: a.zoom, shininess: a.shininess, light: a.light, width: 240, height: 240 });
      if (!opts.mode) opts.mode = "braille";
      return [text(finish(codec.render(img, opts), a))];
    }
    case "banner": {
      const art = codec.renderBanner(a.text, { style: a.style, scale: a.scale, char: a.char, font: a.font });
      return [text(finish(art, a))];
    }
    case "animate_art": {
      const src = a.image_path ? io.loadImage(a.image_path) : core.demoImage(360, 360);
      const genKind = a.gen;
      const preset = a.preset ? Fx.PRESETS[a.preset] : {};
      const fopts = Object.assign({}, preset, { frames: a.frames || 24 });
      if (a.camera) fopts.camera = a.camera;
      if (a.reveal) fopts.reveal = a.reveal;
      if (a.fx) fopts.fx = a.fx;
      if (!fopts.camera && !fopts.reveal && !fopts.fx) fopts.camera = "ken-burns";
      const ropts = { mode: a.mode || "braille", width: a.width || 64 };
      const arts = genKind
        ? Fx.frames(Object.assign({}, fopts, { camera: fopts.camera === "ken-burns" && !a.camera ? null : fopts.camera }), (tf, t) => codec.render(tf(Gen.run(genKind, { seed: a.seed, t, iterations: 120000 }).image), ropts))
        : Fx.frames(fopts, (tf) => codec.render(tf(src), ropts));
      const fps = a.fps || 12;
      if (a.out_path && a.out_path.endsWith(".gif")) {
        let imgs = arts.map((art) => codec.rasterize(art, { scale: 2, font: "mono" }));
        if (a.crt) imgs = imgs.map((f) => Fx.crt(f));
        fs.writeFileSync(a.out_path, Gif.fromImages(imgs, { delay: Math.round(100 / fps), loop: 0 }));
        return [text("wrote " + a.out_path + " (" + arts.length + " frames @ " + fps + " fps, " + imgs[0].width + "x" + imgs[0].height + ")")];
      }
      if (a.out_path && a.out_path.endsWith(".cast")) {
        const first = arts[0].split("\n");
        const lines = [JSON.stringify({ version: 2, width: Math.max(...first.map((l) => [...l].length)), height: first.length, title: "ditherlab animate_art" }), JSON.stringify([0, "o", "\u001b[?25l\u001b[2J"])];
        arts.forEach((f, i) => lines.push(JSON.stringify([+(i / fps).toFixed(3), "o", "\u001b[H" + f.replace(/\n/g, "\r\n") + "\r\n"])));
        fs.writeFileSync(a.out_path, lines.join("\n") + "\n");
        return [text("wrote " + a.out_path + " (asciinema v2, " + arts.length + " frames)")];
      }
      if (a.out_path) { fs.writeFileSync(a.out_path, arts.join("\n\f\n") + "\n"); return [text("wrote " + a.out_path + " (" + arts.length + " text frames)")]; }
      return [text(arts.join("\n\f\n"))];
    }
    case "figlet": {
      if (a.list) return [text(Figlet.names().map((n) => n + " (" + Figlet.font(n).height + " rows)").join("\n"))];
      let font;
      if (a.font && !Figlet.has(a.font) && fs.existsSync(a.font)) font = Figlet.fromBytes(fs.readFileSync(a.font), path.basename(a.font));
      else font = Figlet.font(a.font || "standard");
      return [text(finish(Figlet.render(a.text, font, { width: a.width || 0, justify: a.justify || "left" }), a))];
    }
    case "diagram": {
      const kind = TextViz.detect(a.source);
      if (kind === "sequence") return [text(TextViz.renderSeq(a.source, { style: a.style }))];
      if (kind === "timeline") return [text(TextViz.renderTimeline(a.source, { style: a.style }))];
      if (kind === "mindmap") return [text(TextViz.renderMindmap(a.source, { style: a.style }))];
      if (kind && kind.startsWith("unsupported")) throw new Error(kind.split(":")[1] + " is not supported yet");
      return [text(Diagram.render(a.source, { style: a.style || "single", direction: a.direction, color: !!a.color }))];
    }
    case "chart": return [text(TextViz.chart(a.data, { dir: a.dir, spark: !!a.spark, sorted: !!a.sorted, width: a.width, height: a.height }))];
    case "generate_art": {
      const r = Gen.run(a.kind, { seed: a.seed, width: a.width, rows: a.rows, tiles: a.tiles, solve: !!a.solve, params: a.params, rule: a.rule, depth: a.depth, n: a.n, d: a.d });
      if (r.text) return [text(r.text + (r.meta ? "\n" + JSON.stringify(r.meta) : ""))];
      const art = codec.render(r.image, { mode: a.mode || "braille", width: a.width || 64 });
      return [text(art + (r.meta ? "\n" + JSON.stringify(r.meta) : ""))];
    }
    case "table": return [text(Diagram.table(a.data, { style: a.style || "single", header: a.header, align: a.align, maxWidth: a.max_width, title: a.title }))];
    case "tree": {
      let input = a.data;
      if (typeof input === "string" && fs.existsSync(input) && fs.statSync(input).isDirectory()) {
        const maxDepth = a.depth || 4, skip = new Set(["node_modules", ".git", "dist", "build", "__pycache__"]);
        const walk = (dir, depth) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !skip.has(d.name) && !d.name.startsWith(".")).sort((x, y) => (y.isDirectory() - x.isDirectory()) || x.name.localeCompare(y.name))
          .map((d) => ({ name: d.name + (d.isDirectory() ? "/" : ""), children: d.isDirectory() && depth < maxDepth ? walk(path.join(dir, d.name), depth + 1) : [] }));
        input = { name: a.root || path.basename(path.resolve(a.data)) + "/", children: walk(a.data, 1) };
      }
      return [text(Diagram.tree(input, { style: a.style || "single", root: a.root }))];
    }
    case "box": return [text(Diagram.box(a.text, { style: a.style || "single", shape: a.shape, title: a.title, padding: a.padding, align: a.align, width: a.width }))];
    case "lint_art": {
      if (a.convert === "ascii") return [text(Lint.toAscii(a.art))];
      if (a.convert === "unicode") return [text(Lint.toUnicode(a.art))];
      const report = Lint.lint(a.art, { maxWidth: a.max_width });
      if (a.fix) { const f = Lint.fix(a.art, { pad: !!a.pad, junctions: !!a.junctions }); return [text(f.text), text("applied: " + (f.applied.join("; ") || "nothing") + "\n" + Lint.format(Lint.lint(f.text), "after"))]; }
      return [text(Lint.format(report, "art") + "\n" + JSON.stringify({ rows: report.rows, cols: report.cols, counts: report.counts, fits: report.fits }))];
    }
    case "decode_art": {
      const r = codec.decode(a.art, { kind: a.kind, paper: a.paper, charset: a.charset });
      const img = upscale(r.image, a.scale == null ? 4 : a.scale);
      if (a.out_path) { io.saveImage(a.out_path, img); return [text("decoded " + r.kind + " art → " + a.out_path + " (" + img.width + "×" + img.height + ")")]; }
      return [text("decoded " + r.kind + " art (" + r.image.width + "×" + r.image.height + " px)"), imageContent(img)];
    }
    case "render_art_image": {
      const img = codec.rasterize(a.art, { scale: a.scale || 2, paper: a.paper, font: a.font || "mono" });
      if (a.out_path) { io.saveImage(a.out_path, img); return [text("wrote " + a.out_path + " (" + img.width + "×" + img.height + ")")]; }
      return [text("rasterized " + img.width + "×" + img.height + " px"), imageContent(img)];
    }
    case "dither_image": {
      let img = io.loadImage(a.image_path);
      if (a.width) img = core.resampleRGBA(img, a.width, Math.round((img.height / img.width) * a.width));
      const out = core.ditherRGB(img, { palette: a.palette || "bw", alg: a.alg || "floyd-steinberg", strength: a.strength });
      io.saveImage(a.out_path, upscale(out, a.scale));
      return [text("wrote " + a.out_path + " (" + out.width + "×" + out.height + ", " + out.palette.length + " colors)")];
    }
    case "draw_scene": {
      const src = a.example ? scene.EXAMPLES[a.example] : a.scene;
      if (!src) throw new Error("scene or example required");
      const img = scene.draw(src, { px: 4 });
      const opts = themes.resolveOptions(a, a.theme);
      if (!opts.mode) opts.mode = "ascii";
      return [text(finish(codec.render(img, opts), a))];
    }
    case "auto_tune": {
      const img = loadInput(a);
      const mode = a.mode || "braille";
      const base = {}; for (const k of ["charset", "palette", "paper", "invert"]) if (a[k] !== undefined) base[k] = a[k];
      const r = tune.tune(img, { mode, width: a.width || 80, budget: a.budget, base });
      if (!r.best) throw new Error("no candidate rendered");
      const o = r.best.opts;
      const flags = ["-w", o.width, "-a", o.alg, "--contrast", o.contrast, "--sharpen", o.sharpen, "--threshold", o.threshold, o.strength !== 1 ? "--strength " + o.strength : "", o.charset ? "-c " + o.charset : ""].filter((x) => x !== "").join(" ");
      if (a.save_theme) {
        const settings = { mode, width: o.width, alg: o.alg, contrast: o.contrast, sharpen: o.sharpen, threshold: o.threshold };
        if (o.strength !== 1) settings.strength = o.strength; if (o.charset) settings.charset = o.charset;
        themes.save({ name: a.save_theme, description: "auto-tuned (score " + r.best.score.toFixed(3) + ")", use_when: a.use_when || "", settings, example_command: "ditherlab " + mode + " <image> " + flags });
      }
      const art = codec.render(img, Object.assign({}, o, { width: a.width || 80 }));
      return [text("best score " + r.best.score.toFixed(3) + " of " + r.tried + " tried — ditherlab " + mode + " <image> " + flags + (a.save_theme ? " (saved as theme '" + a.save_theme + "')" : "") + "\n\n" + art)];
    }
    case "score_art": {
      const img = loadInput(a);
      const r = tune.score(a.art, img, { kind: a.kind });
      return [text("score " + r.score.toFixed(3) + " (luminance " + r.lum.toFixed(3) + ", edges " + r.edge.toFixed(3) + ", grid " + r.width + "×" + r.height + ")")];
    }
    case "inspect_image": {
      return [text(JSON.stringify(core.inspect(loadInput(a)), null, 1))];
    }
    case "gallery": {
      const gal = JSON.parse(fs.readFileSync(GALLERY, "utf8")).pieces;
      if (!a.name) return [text(Object.keys(gal).map((k) => k.padEnd(16) + (gal[k].tags || []).join(",").padEnd(22) + (gal[k].notes || "")).join("\n"))];
      const names = gal[a.name] ? [a.name] : Object.keys(gal).filter((k) => (gal[k].tags || []).includes(a.name));
      if (!names.length) throw new Error("no piece or tag named " + a.name);
      return [text(names.map((k) => "# " + k + (gal[k].notes ? " — " + gal[k].notes : "") + "\n" + gal[k].art).join("\n"))];
    }
    case "list_themes": {
      const list = a.name ? [themes.get(a.name)] : themes.all();
      return [text(list.map(themes.describe).join("\n\n"))];
    }
    case "save_theme": {
      const file = themes.save({ name: a.name, description: a.description, use_when: a.use_when, settings: a.settings, freehand: a.freehand, example_command: a.example_command });
      return [text("saved theme '" + a.name + "' → " + file)];
    }
    case "info": {
      const dens = codec.glyphTable().slice().sort((x, y) => x.ink - y.ink).map((g) => g.ch + ":" + g.ink).join(" ");
      return [text([
        "modes: " + codec.MODES.map((m) => m + " (" + codec.MODE_INFO[m] + ")").join("; "),
        "algorithms: " + core.ALGORITHMS.join(" "),
        "charsets: " + Object.keys(codec.CHARSETS).map((k) => k + "=" + JSON.stringify(codec.CHARSETS[k])).join(" "),
        "palettes: " + Object.keys(core.PALETTES).join(" ") + " auto:N #hex,#hex",
        "3d shapes: " + core.SHAPES.join(" "),
        "banner styles: " + codec.BANNER_STYLES.join(" "),
        "frames: " + Object.keys(codec.FRAMES).join(" "),
        "glyph ink (5x7 font, least→most): " + dens,
      ].join("\n"))];
    }
    default:
      throw new Error("unknown tool: " + name);
  }
}

// ---------------------------------------------------------------- transport

function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }
function reply(id, result) { send({ jsonrpc: "2.0", id, result }); }
function fail(id, code, message) { send({ jsonrpc: "2.0", id, error: { code, message } }); }

function handle(req) {
  const { id, method, params } = req;
  if (method === "initialize") {
    return reply(id, {
      protocolVersion: (params && params.protocolVersion) || "2024-11-05",
      capabilities: { tools: {}, resources: {}, prompts: {} },
      serverInfo: { name: "ditherlab", version: VERSION },
      instructions: "Generate real ASCII/braille/ANSI art instead of hand-typing it. list_themes for style guidance; render_text_art for images; auto_tune when unsure of settings; score_art to check an attempt; draw_scene to build a subject from geometry; use mode 'symbols' for the highest-fidelity terminal output; render_3d (primitives, CSG scenes, extruded text) for 3D; banner/figlet for text headers; animate_art for cinematic motion (camera moves, reveals, glitch/particles) as GIF/cast; diagram for flowcharts/sequence/state/timeline/mindmaps (Mermaid in, box-drawing out; subgraph containers; shadow/sketch/color styles), chart for bar/column/spark charts, generate_art for seeded generative pieces (attractors, mazes, L-system plants, truchet, plasma, automata, rose curves) and modes flow/hatch/stipple for structure-following strokes, engraving, and stippling, table/tree/box for structured text, lint_art before shipping anything hand-drawn; gallery for small hand-drawn exemplars; decode_art to see what pasted art depicts; resources ditherlab://references/* hold the technique notes.",
    });
  }
  if (method === "notifications/initialized" || (method && method.startsWith("notifications/"))) return;
  if (method === "ping") return reply(id, {});
  if (method === "tools/list") return reply(id, { tools: TOOLS });
  if (method === "tools/call") {
    try {
      return reply(id, { content: call(params.name, params.arguments), isError: false });
    } catch (e) {
      return reply(id, { content: [text("error: " + e.message)], isError: true });
    }
  }
  if (method === "resources/list") {
    const refs = fs.existsSync(REFS) ? fs.readdirSync(REFS).filter((f) => f.endsWith(".md")) : [];
    return reply(id, { resources: [
      ...refs.map((f) => ({ uri: "ditherlab://references/" + f.replace(/\.md$/, ""), name: f.replace(/\.md$/, ""), mimeType: "text/markdown", description: "ASCII/3D art reference: " + f })),
      { uri: "ditherlab://themes", name: "themes", mimeType: "application/json", description: "All themes (shipped + learned)" },
      { uri: "ditherlab://gallery", name: "gallery", mimeType: "application/json", description: "Exemplar pieces with notes" },
      { uri: "ditherlab://skill", name: "SKILL.md", mimeType: "text/markdown", description: "The agent skill procedure" },
      { uri: "ditherlab://figlet-fonts", name: "figlet-fonts", mimeType: "text/plain", description: "Every bundled FIGlet font rendered as a sample" },
    ] });
  }
  if (method === "resources/read") {
    const uri = params && params.uri || "";
    let txt = null, mime = "text/plain";
    if (uri.startsWith("ditherlab://references/")) { const f = path.join(REFS, uri.slice("ditherlab://references/".length) + ".md"); if (fs.existsSync(f)) { txt = fs.readFileSync(f, "utf8"); mime = "text/markdown"; } }
    else if (uri === "ditherlab://themes") { txt = JSON.stringify({ themes: themes.all() }, null, 2); mime = "application/json"; }
    else if (uri === "ditherlab://gallery") { txt = fs.readFileSync(GALLERY, "utf8"); mime = "application/json"; }
    else if (uri === "ditherlab://skill") { txt = fs.readFileSync(path.join(__dirname, "..", "skill", "SKILL.md"), "utf8"); mime = "text/markdown"; }
    else if (uri === "ditherlab://figlet-fonts") { txt = Figlet.names().map((n) => "== " + n + "\n" + Figlet.sample(n, "Abc 123")).join("\n\n"); }
    if (txt == null) return fail(id, -32602, "unknown resource: " + uri);
    return reply(id, { contents: [{ uri, mimeType: mime, text: txt }] });
  }
  if (method === "prompts/list") return reply(id, { prompts: [
    { name: "ascii-art", description: "Make text art of something, in a named style, for a destination (README, terminal, chat).", arguments: [{ name: "subject", description: "what to draw, or an image path", required: true }, { name: "style", description: "theme name or a look, e.g. sketch, retro-gb, newspaper", required: false }, { name: "destination", description: "readme | terminal | chat | plain", required: false }] },
    { name: "decode-art", description: "Explain what a piece of pasted ASCII/braille/ANSI art depicts, by decoding it.", arguments: [{ name: "art", required: true }] },
  ] });
  if (method === "prompts/get") {
    const name = params && params.name, args = (params && params.arguments) || {};
    if (name === "ascii-art") return reply(id, { description: "ditherlab art workflow", messages: [{ role: "user", content: { type: "text", text: "Make text art of: " + (args.subject || "(subject)") + (args.style ? " in the style '" + args.style + "'" : "") + (args.destination ? " for " + args.destination : "") + ".\nProcedure: 1) list_themes and pick the theme that matches the style/destination. 2) If the subject is an image path, render_text_art with that theme (auto_tune if unsure); if it is a described subject, draw_scene (geometry) or render_3d; for short words, banner. 3) score_art the result against the source when there is one; below 0.75 retry with symbols/braille or a wider width. 4) Show the art verbatim with the command that made it." } }] });
    if (name === "decode-art") return reply(id, { description: "decode pasted art", messages: [{ role: "user", content: { type: "text", text: "Decode this art with decode_art and describe what it depicts (shapes, subject, style), then suggest how to re-render it better if it looks poor:\n\n" + (args.art || "") } }] });
    return fail(id, -32602, "unknown prompt: " + name);
  }
  if (id !== undefined) fail(id, -32601, "method not found: " + method);
}

function serve() {
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let req;
      try { req = JSON.parse(line); } catch (e) { fail(null, -32700, "parse error"); continue; }
      try { handle(req); } catch (e) { fail(req.id == null ? null : req.id, -32603, e.message); }
    }
  });
  process.stdin.on("end", () => process.exit(0));
}

if (require.main === module) serve();
module.exports = { TOOLS, call, handle, serve };
