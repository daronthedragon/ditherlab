"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const scene = require("../src/scene.js");
const tune = require("../src/tune.js");
const mcp = require("../src/mcp.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab4-"));

test("scene DSL parses every primitive and renders the examples", () => {
  const sc = scene.parse2d("size 50 40\nbg 0.2\nrect 1 2 3 4 fill=#f00 stroke=1 width=2 rotate=10\ncircle 5 5 2\nellipse 5 5 2 3\nline 0 0 10 10 width=1\npoly 0,0 10,0 5,8 fill=0.5\ntext 10 10 \"HI\" size=6 align=center\n# comment");
  assert.deepStrictEqual([sc.width, sc.height], [50, 40]);
  assert.deepStrictEqual(sc.bg, [51, 51, 51]);
  assert.deepStrictEqual(sc.items.map((i) => i.type), ["rect", "ellipse", "ellipse", "line", "poly", "text"]);
  assert.deepStrictEqual(sc.items[0].fill, [255, 0, 0]);
  for (const name of Object.keys(scene.EXAMPLES)) {
    const img = scene.draw(scene.EXAMPLES[name], { px: 2 });
    assert.ok(img.width > 0 && img.height > 0, name);
    // something was drawn: not all background
    let lit = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] > 40) lit++;
    assert.ok(lit > 50, name + " is not empty");
  }
  assert.throws(() => scene.parse2d("triangle 1 2 3"), /unknown primitive/);
});

test("scene geometry: a circle lands where it is asked, shading darkens the far side", () => {
  const img = scene.draw("size 100 100\nbg 0\ncircle 30 30 10 fill=1 shade=sphere", { px: 2, ss: 1 });
  const at = (ux, uy) => img.data[((uy * 2) * img.width + ux * 2) * 4];
  assert.ok(at(30, 30) > 100, "centre lit");
  assert.ok(at(60, 60) === 0, "outside is background");
  assert.ok(at(24, 24) > at(36, 36), "upper-left brighter than lower-right (light from upper-left)");
});

test("3D scenes: CSG subtract carves a hole; extruded text renders; objects compose", () => {
  const solid = core.toGray(core.render3d({ objects: [{ shape: "sphere" }], width: 64, height: 64 }));
  const carved = core.toGray(core.render3d({ objects: [{ shape: "sphere" }, { shape: "box", op: "subtract", sx: 0.5, sy: 0.5, sz: 3 }], width: 64, height: 64 }));
  assert.ok(solid.data[32 * 64 + 32] > 0.2, "solid sphere centre lit");
  assert.ok(carved.data[32 * 64 + 32] < solid.data[32 * 64 + 32] * 0.6, "carved centre darker (hole through)");
  const objs = scene.parse3d("text \"HI\" depth=0.4; torus x=2 s=0.3 op=union");
  assert.strictEqual(objs.length, 2);
  assert.strictEqual(objs[0].shape, "text");
  objs[0].field = scene.textField("HI");
  const img = core.render3d({ objects: objs, width: 96, height: 48, ry: 0.3 });
  const g = core.toGray(img);
  assert.ok(g.data.reduce((a, b) => a + b, 0) / g.data.length > 0.03, "text scene is lit");
  assert.throws(() => scene.parse3d("   "), /empty/);
});

test("distance field: negative inside ink, positive outside, grows with distance", () => {
  const bmp = { width: 7, height: 7, data: new Float32Array(49) };
  bmp.data[3 * 7 + 3] = 1; // single centre pixel
  const df = scene.distanceField(bmp);
  assert.ok(df.data[3 * 7 + 3] < 0, "inside negative");
  assert.ok(df.data[3 * 7 + 4] > df.data[3 * 7 + 3], "next to it larger");
  assert.ok(df.data[0] > df.data[3 * 7 + 5], "far corner larger still");
});

test("tuner: ranks an honest render above a wrecked one; search returns a command-able best", () => {
  const img = core.demoImage(160, 160);
  const good = codec.render(img, { mode: "braille", width: 40, contrast: 0.1 });
  const bad = codec.render(img, { mode: "braille", width: 40, contrast: -0.9, brightness: 0.45 });
  assert.ok(tune.score(good, img).score > tune.score(bad, img).score + 0.3);
  const r = tune.tune(img, { mode: "braille", width: 32, budget: 10 });
  assert.strictEqual(r.tried, 10);
  assert.ok(r.best.score >= r.top[2].score);
  assert.ok(core.ALGORITHMS.includes(r.best.opts.alg));
  // ramp modes are judged visually (rasterized), so dithering helps and scores stay < 1
  const rs = tune.score(codec.render(img, { mode: "ascii", width: 40, alg: "none" }), img).score;
  assert.ok(rs < 0.95 && rs > 0.1, "ascii score " + rs);
});

test("glyph atlas: table from hex, shape and rasterize honor the cell", () => {
  const atlas = { cell: [8, 16], glyphs: { " ": "0".repeat(32), "#": "ff".repeat(16), "/": Array.from({ length: 16 }, (_, y) => (0x80 >> Math.min(7, y >> 1)).toString(16).padStart(2, "0")).join("") } };
  const t = codec.atlasTable(atlas);
  assert.strictEqual(t.cw, 8);
  assert.strictEqual(t.glyphs.find((g) => g.ch === "#").ink, 128);
  assert.strictEqual(t.glyphs.find((g) => g.ch === "/").ink, 16);
  const art = codec.render(core.demoImage(64, 64), { mode: "shape", width: 10, atlas, charset: " #/" });
  assert.ok(/^[ #\/\n]+$/.test(art), "only atlas glyphs used");
  const ras = codec.rasterize("#", { atlas, scale: 1 });
  assert.deepStrictEqual([ras.width, ras.height], [8, 16]);
});

test("gallery: every piece is non-empty, ≤ 80 columns, and honest about width", () => {
  const gal = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "skill", "gallery.json"), "utf8")).pieces;
  assert.ok(Object.keys(gal).length >= 28);
  for (const [name, p] of Object.entries(gal)) {
    assert.ok(p.art.trim().length > 0, name);
    for (const line of p.art.split("\n")) assert.ok([...line].length <= 80, name + " line too wide");
    assert.ok(Array.isArray(p.tags) && p.tags.length, name + " tags");
  }
});

test("MCP v0.4: draw_scene, auto_tune, gallery, resources", () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try {
    mcp.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "draw_scene", arguments: { example: "house", mode: "ascii", width: 30 } } });
    mcp.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "auto_tune", arguments: { demo: true, mode: "braille", width: 24, budget: 6 } } });
    mcp.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "gallery", arguments: { name: "tiny" } } });
    mcp.handle({ jsonrpc: "2.0", id: 4, method: "resources/list" });
    mcp.handle({ jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri: "ditherlab://references/freehand" } });
    mcp.handle({ jsonrpc: "2.0", id: 6, method: "resources/read", params: { uri: "ditherlab://nope" } });
  } finally { process.stdout.write = orig; }
  const m = out.map((l) => JSON.parse(l));
  assert.ok(m[0].result.content[0].text.split("\n").length >= 10 && !m[0].result.isError);
  assert.ok(/best score 0\.\d+ of 6 tried/.test(m[1].result.content[0].text));
  assert.ok(m[2].result.content[0].text.includes("# cat"));
  assert.ok(m[3].result.resources.some((r) => r.uri === "ditherlab://references/ascii-fundamentals"));
  assert.ok(m[4].result.contents[0].text.startsWith("# Freehand"));
  assert.strictEqual(m[5].error.code, -32602);
});

test("CLI v0.4: draw, 3d --text/--scene, auto --json, gallery, font install", () => {
  const run = (args, env) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, env: Object.assign({}, process.env, env || {}) });
  let r = run(["draw", "--example", "cup", "--mode", "braille", "-w", "24"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.codePointAt(0) >= 0x2800);
  r = run(["3d", "--text", "OK", "-w", "30", "--mode", "ascii"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.length > 200);
  r = run(["3d", "--scene", "sphere s=1.1; box op=subtract s=0.7", "-w", "24"]);
  assert.strictEqual(r.status, 0, r.stderr);
  r = run(["auto", "--demo", "--mode", "braille", "-w", "24", "--budget", "6", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.ok(j.best.score > 0 && j.best.command.startsWith("ditherlab braille") && j.tried === 6);
  r = run(["gallery", "house"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("/______\\"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dl-home4-"));
  const atlasFile = path.join(tmp, "atlas.json");
  fs.writeFileSync(atlasFile, JSON.stringify({ cell: [8, 16], glyphs: { " ": "0".repeat(32), "#": "ff".repeat(16) } }));
  r = run(["font", atlasFile], { DITHERLAB_HOME: home });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(home, "font.json")));
  r = run(["demo", "shape", "-w", "20", "-c", " #"], { DITHERLAB_HOME: home });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/^[ #\n]+$/.test(r.stdout), "shape used the installed atlas glyphs");
});
