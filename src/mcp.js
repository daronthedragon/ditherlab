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
  invert: { type: "boolean" }, paper: { type: "boolean", description: "Light-background convention." },
  frame: { type: "string", enum: Object.keys(codec.FRAMES), description: "Box-drawing frame around the art." },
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
        text: { type: "string" }, style: { type: "string", enum: codec.BANNER_STYLES },
        scale: { type: "integer" }, char: { type: "string", description: "Ink character for block/shadow." },
        frame: { type: "string", enum: Object.keys(codec.FRAMES) }, title: { type: "string" },
      },
    },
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
  if (a.demo || !a.image_path) return core.demoImage(320, 320);
  if (!fs.existsSync(a.image_path)) throw new Error("no such file: " + a.image_path);
  return io.loadImage(a.image_path);
}

function finish(art, a) {
  if (a.frame) art = codec.frame(art, { style: a.frame, title: a.title });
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
      const art = finish(codec.render(loadInput(a), opts), a);
      return [text(art)];
    }
    case "render_3d": {
      const opts = themes.resolveOptions(a, a.theme);
      const img = core.render3d({ shape: a.shape, rx: a.rx, ry: a.ry, rz: a.rz, zoom: a.zoom, shininess: a.shininess, light: a.light, width: 240, height: 240 });
      if (!opts.mode) opts.mode = "braille";
      return [text(finish(codec.render(img, opts), a))];
    }
    case "banner": {
      const art = codec.renderBanner(a.text, { style: a.style, scale: a.scale, char: a.char });
      return [text(finish(art, a))];
    }
    case "decode_art": {
      const r = codec.decode(a.art, { kind: a.kind, paper: a.paper, charset: a.charset });
      const img = upscale(r.image, a.scale == null ? 4 : a.scale);
      if (a.out_path) { io.saveImage(a.out_path, img); return [text("decoded " + r.kind + " art → " + a.out_path + " (" + img.width + "×" + img.height + ")")]; }
      return [text("decoded " + r.kind + " art (" + r.image.width + "×" + r.image.height + " px)"), imageContent(img)];
    }
    case "render_art_image": {
      const img = codec.rasterize(a.art, { scale: a.scale || 2, paper: a.paper });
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
      capabilities: { tools: {} },
      serverInfo: { name: "ditherlab", version: VERSION },
      instructions: "Generate real ASCII/braille/ANSI art instead of hand-typing it. Start with list_themes for style guidance, render_text_art for images, render_3d for 3D pieces, banner for text, decode_art to see what pasted art depicts.",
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
  if (method === "resources/list") return reply(id, { resources: [] });
  if (method === "prompts/list") return reply(id, { prompts: [] });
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
