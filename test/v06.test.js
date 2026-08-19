"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const io = require("../src/imageio.js");
const FONT16 = require("../src/font8x16.js");
const mcp = require("../src/mcp.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab6-"));
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, input });

function gradientGray(w, h, lo, hi) {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = lo + (hi - lo) * (x / (w - 1));
  return { data, width: w, height: h };
}

test("auto-levels stretches a compressed range and leaves flat images alone", () => {
  const g = gradientGray(64, 8, 0.3, 0.5);
  const s = core.autoLevels(g);
  let mn = 1, mx = 0; for (const v of s.data) { if (v < mn) mn = v; if (v > mx) mx = v; }
  assert.ok(mn < 0.02 && mx > 0.98, "stretched to " + mn.toFixed(2) + ".." + mx.toFixed(2));
  const flat = { data: new Float32Array(64).fill(0.5), width: 8, height: 8 };
  assert.strictEqual(core.autoLevels(flat), flat);
});

test("local contrast raises detail in a dark region without clipping", () => {
  // dark half with faint texture, bright half plain
  const w = 64, h = 32, data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = x < 32 ? 0.1 + 0.02 * ((x + y) % 2) : 0.9;
  const g = { data, width: w, height: h };
  const lc = core.localContrast(g, 1);
  let spreadBefore = 0, spreadAfter = 0;
  for (let y = 0; y < h; y++) for (let x = 1; x < 32; x++) { spreadBefore += Math.abs(data[y * w + x] - data[y * w + x - 1]); spreadAfter += Math.abs(lc.data[y * w + x] - lc.data[y * w + x - 1]); }
  assert.ok(spreadAfter > spreadBefore * 1.8, "texture amplified " + (spreadAfter / spreadBefore).toFixed(1) + "x"); // clip limit 3 restrains a two-tone patch
  const strong = core.localContrast(g, 1, 8, 40);
  let spreadStrong = 0; for (let y = 0; y < h; y++) for (let x = 1; x < 32; x++) spreadStrong += Math.abs(strong.data[y * w + x] - strong.data[y * w + x - 1]);
  assert.ok(spreadStrong > spreadAfter, "a higher clip limit amplifies more");
  for (const v of lc.data) assert.ok(v >= 0 && v <= 1);
  assert.strictEqual(core.localContrast(g, 0), g);
});

test("8x16 atlas: 95 glyphs, lowercase banners, mono rasterization", () => {
  assert.strictEqual(Object.keys(FONT16.glyphs).length, 95);
  assert.deepStrictEqual(FONT16.cell, [8, 16]);
  const t = codec.atlasTable(FONT16);
  const g = t.glyphs.find((x) => x.ch === "g"), sp = t.glyphs.find((x) => x.ch === " ");
  assert.ok(g.ink > 20 && sp.ink === 0);
  assert.ok(g.on.some((i) => (i / 8 | 0) >= 12), "g has a descender below the baseline row");
  const bmp = codec.textBitmap("hello", { font: "mono" });
  assert.deepStrictEqual([bmp.width, bmp.height], [40, 16]);
  const banner = codec.renderBanner("hi", { font: "mono", style: "half" });
  assert.strictEqual(banner.split("\n").length, 8);
  const ras = codec.rasterize("ab", { font: "mono", scale: 1 });
  assert.deepStrictEqual([ras.width, ras.height], [16, 16]);
  const bit = codec.rasterize("ab", { font: "bitmap", scale: 1 });
  assert.deepStrictEqual([bit.width, bit.height], [12, 12]);
});

test("CLI: --rows caps height, --levels/--clahe accepted, text --font mono is lowercase-aware, side joins", () => {
  let r = run(["demo", "braille", "-w", "120", "--rows", "9"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.trim().split("\n").length <= 9);
  r = run(["demo", "ascii", "-w", "40", "--levels", "--clahe", "0.4"]);
  assert.strictEqual(r.status, 0, r.stderr);
  r = run(["text", "hi", "--font", "mono", "--style", "half"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim().split("\n").length <= 8, true);
  const a = path.join(tmp, "a.txt"), b = path.join(tmp, "b.txt");
  fs.writeFileSync(a, "xx\nxx\n"); fs.writeFileSync(b, "yyy\n");
  r = run(["side", a, b, "--gap", "1", "--titles", "A|B"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = r.stdout.split("\n");
  assert.strictEqual(lines[0], "A  B  ");
  assert.strictEqual(lines[1], "xx yyy");
  assert.strictEqual(lines[2], "xx    ");
  // tui refuses without a tty, politely
  r = run(["tui", "--demo"]);
  assert.strictEqual(r.status, 1);
  assert.ok(/interactive terminal/.test(r.stderr));
  // auto's second stage may add --levels; either way the command must be runnable
  r = run(["auto", "--demo", "--mode", "ascii", "-w", "30", "--budget", "8", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  const cmd = j.best.command.replace(/^ditherlab /, "").split(" ");
  assert.strictEqual(run(cmd).status, 0);
});

test("MCP: prompts, rows, font params", () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try {
    mcp.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    mcp.handle({ jsonrpc: "2.0", id: 2, method: "prompts/list" });
    mcp.handle({ jsonrpc: "2.0", id: 3, method: "prompts/get", params: { name: "ascii-art", arguments: { subject: "a cat" } } });
    mcp.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "render_text_art", arguments: { demo: true, mode: "braille", width: 100, rows: 8, levels: true } } });
    mcp.handle({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "banner", arguments: { text: "ok", font: "mono", style: "half" } } });
  } finally { process.stdout.write = orig; }
  const m = out.map((l) => JSON.parse(l));
  assert.ok(m[0].result.capabilities.prompts);
  assert.deepStrictEqual(m[1].result.prompts.map((p) => p.name), ["ascii-art", "decode-art"]);
  assert.ok(m[2].result.messages[0].content.text.includes("a cat"));
  assert.ok(m[3].result.content[0].text.split("\n").length <= 8);
  assert.ok(m[4].result.content[0].text.split("\n").length <= 8);
});

test("gallery and themes grew and stay well-formed", () => {
  const gal = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "skill", "gallery.json"), "utf8")).pieces;
  assert.ok(Object.keys(gal).length >= 36);
  for (const [name, p] of Object.entries(gal)) {
    if (p.tags.includes("generated")) assert.ok(/^generated by: ditherlab /.test(p.notes), name + " names its command");
    for (const line of p.art.split("\n")) assert.ok([...line].length <= 80, name);
  }
  const th = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "skill", "themes.json"), "utf8")).themes;
  assert.ok(th.length >= 18);
  for (const t of th) { assert.ok(/^[a-z0-9-]+$/.test(t.name)); assert.ok(t.settings && t.settings.mode, t.name + " has a mode"); assert.ok(codec.MODES.includes(t.settings.mode), t.name + " mode exists"); }
  // every theme renders
  for (const t of th) assert.ok(codec.render(core.demoImage(64, 64), Object.assign({ width: 20 }, t.settings, { palette: t.settings.palette })).length > 0, t.name + " renders");
});
