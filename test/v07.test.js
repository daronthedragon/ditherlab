"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const mcp = require("../src/mcp.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab7-"));
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000 });

test("image ops: compositeBg, trimBorders, cropImage, orient", () => {
  const w = 10, h = 6, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y < 4; y++) for (let x = 3; x < 7; x++) { const p = (y * w + x) * 4; d[p] = 200; d[p + 3] = 255; }
  const img = { data: d, width: w, height: h };
  const t = core.trimBorders(img);
  assert.deepStrictEqual([t.width, t.height], [4, 2]);
  assert.strictEqual(core.trimBorders(t), t, "already trimmed returns same object");
  const c = core.compositeBg(img, "#0000ff");
  assert.deepStrictEqual(Array.from(c.data.subarray(0, 4)), [0, 0, 255, 255]);
  assert.strictEqual(c.data[(2 * w + 3) * 4], 200);
  const r = core.orient(img, 90);
  assert.deepStrictEqual([r.width, r.height], [h, w]);
  const back = core.orient(core.orient(img, 180), 180);
  assert.deepStrictEqual(Array.from(back.data), Array.from(img.data));
  const f = core.orient(img, 0, true);
  assert.strictEqual(f.data[(2 * w + (w - 1 - 3)) * 4], 200, "flip mirrors x");
  const cr = core.cropImage(img, -5, -5, 100, 100);
  assert.deepStrictEqual([cr.width, cr.height], [w, h]);
});

test("inspect reports sane facts and suggestions", () => {
  const info = core.inspect(core.demoImage(120, 90));
  assert.deepStrictEqual([info.width, info.height], [120, 90]);
  assert.ok(info.luminance.mean > 0.2 && info.luminance.mean < 0.9);
  assert.strictEqual(info.histogram16.length, 16);
  assert.ok(Math.abs(info.histogram16.reduce((a, b) => a + b, 0) - 1) < 0.02);
  assert.strictEqual(info.dominant.length, 6);
  assert.ok(info.dominant.every((c) => /^#[0-9a-f]{6}$/.test(c)));
  assert.ok(info.widthFor.rows24 > 0 && info.suggest.length > 0);
  const flat = { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(128) };
  const fi = core.inspect(flat);
  assert.ok(fi.suggest.some((s) => /levels|contrast/.test(s)), "flat image gets a tone suggestion");
});

test("limitColors rewrites truecolor to 256 / 16 and leaves others alone", () => {
  const art = codec.render(core.demoImage(40, 40), { mode: "ansi", width: 10 });
  const c256 = codec.limitColors(art, 256), c16 = codec.limitColors(art, 16);
  assert.ok(!/38;2;/.test(c256) && /38;5;\d+m/.test(c256));
  assert.ok(!/38;2;/.test(c16) && /\x1b\[(3[0-7]|9[0-7]|4[0-7]|10[0-7])(;|m)/.test(c16));
  assert.strictEqual(codec.limitColors(art, "true"), art);
  assert.strictEqual(codec.stripAnsi(c16), codec.stripAnsi(art), "glyphs untouched");
  // gray maps to the gray ramp, saturated to the cube
  assert.ok(/38;5;23[2-9]|38;5;24\d|38;5;25[0-5]|38;5;16m|38;5;231m/.test(codec.limitColors("\x1b[38;2;128;128;128mx", 256)));
  assert.ok(/38;5;196m/.test(codec.limitColors("\x1b[38;2;255;0;0mx", 256)));
});

test("decode never yields a 0-size image", () => {
  for (const j of ["", "\n", "\x1b[0m", "   "]) { const r = codec.decode(j); assert.ok(r.image.width >= 1 && r.image.height >= 1, JSON.stringify(j)); }
});

test("CLI: inspect, --colors, --bg/--trim/--rotate/--flip", () => {
  let r = run(["inspect", "--demo", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.width, 320);
  r = run(["symbols", "--demo", "-w", "12", "--colors", "256"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/38;5;/.test(r.stdout) && !/38;2;/.test(r.stdout));
  // a png with transparent padding → --trim shrinks the art, --bg changes the tone
  const io = require("../src/imageio.js");
  const w = 60, h = 40, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 15; y < 25; y++) for (let x = 20; x < 40; x++) { const p = (y * w + x) * 4; d[p] = d[p + 1] = d[p + 2] = 255; d[p + 3] = 255; }
  const png = path.join(tmp, "logo.png"); io.saveImage(png, { data: d, width: w, height: h });
  const plain = run(["ascii", png, "-w", "20", "-a", "none"]).stdout, trimmed = run(["ascii", png, "-w", "20", "-a", "none", "--trim"]).stdout;
  assert.ok(trimmed.split("\n").length < plain.split("\n").length, "trim reduces rows");
  const onWhite = run(["ascii", png, "-w", "20", "-a", "none", "--bg", "#ffffff"]).stdout;
  assert.notStrictEqual(onWhite, plain);
  assert.strictEqual(run(["ascii", png, "-w", "20", "--rotate", "90"]).status, 0);
  assert.strictEqual(run(["ascii", png, "-w", "20", "--flip"]).status, 0);
});

test("MCP: inspect_image tool and colors param", () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try {
    mcp.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "inspect_image", arguments: { demo: true } } });
    mcp.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "render_text_art", arguments: { demo: true, mode: "ansi", width: 10, colors: "16" } } });
    mcp.handle({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  } finally { process.stdout.write = orig; }
  const m = out.map((l) => JSON.parse(l));
  assert.ok(JSON.parse(m[0].result.content[0].text).width === 320);
  assert.ok(!/38;2;/.test(m[1].result.content[0].text));
  assert.ok(m[2].result.tools.some((t) => t.name === "inspect_image"));
});

test("tools: build-site produces pages, packcheck script exists, qa script is syntactically valid", () => {
  const tools = path.join(__dirname, "..", "tools");
  for (const f of ["build-site.js", "qa.js", "packcheck.js", "make-atlas.html"]) assert.ok(fs.existsSync(path.join(tools, f)), f);
  for (const f of ["build-site.js", "qa.js", "packcheck.js"]) new Function(fs.readFileSync(path.join(tools, f), "utf8").replace(/^#!.*\n/, "").replace(/require\([^)]*\)/g, "(0)"));
  const r = spawnSync(process.execPath, [path.join(tools, "build-site.js")], { encoding: "utf8", timeout: 120000 });
  assert.strictEqual(r.status, 0, r.stderr);
  const show = fs.readFileSync(path.join(__dirname, "..", "web", "showcase.html"), "utf8");
  assert.ok(show.includes("Every theme") && show.includes("terminal-hd") && show.includes("ditherlab braille --demo -w 60 -a bluenoise"));
  const docs = fs.readFileSync(path.join(__dirname, "..", "web", "docs.html"), "utf8");
  assert.ok(docs.includes("<h1>ditherlab</h1>") && docs.includes("<table>") && docs.includes("<pre>"));
});
