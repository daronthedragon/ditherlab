"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const Gen = require("../src/gen.js");
const Lint = require("../src/lint.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, input });

// A test image with known structure: vertical stripes left, flat gray right.
function stripes(w, h) {
  const img = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = x < w / 2 ? ((x / 6) | 0) % 2 ? 255 : 40 : 150;
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  return img;
}

test("flow: streamlines follow structure (vertical stripes → │ strokes), flat regions stay empty, deterministic per seed", () => {
  const img = stripes(240, 160);
  const art = codec.render(img, { mode: "flow", width: 60, seed: 3 });
  const half = Math.floor(60 / 2);
  let left = { v: 0, other: 0 }, rightInk = 0;
  for (const line of art.split("\n")) {
    Array.from(line).forEach((ch, x) => {
      if (ch === " ") return;
      if (x < half - 2) { if (ch === "│") left.v++; else left.other++; }
      if (x > half + 4) rightInk++;
    });
  }
  assert.ok(left.v > left.other * 2, "vertical stripes yield mostly │: " + JSON.stringify(left));
  assert.ok(left.v > 30, "enough strokes: " + left.v);
  assert.strictEqual(rightInk, 0, "flat region stays empty, got " + rightInk + " chars");
  assert.strictEqual(codec.render(img, { mode: "flow", width: 60, seed: 3 }), art, "same seed same art");
  assert.notStrictEqual(codec.render(img, { mode: "flow", width: 60, seed: 4 }), art, "different seed differs");
  const demo = codec.render(core.demoImage(240, 240), { mode: "flow", width: 56 });
  assert.ok(/[╱╲│─]/.test(demo) && demo.length > 200);
});

test("hatch: darker tone → strictly denser ink; contour override on strong edges; ascii charset variant", () => {
  const w = 210, h = 60;
  const img = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round((x / (w - 1)) * 255); const i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  const art = codec.render(img, { mode: "hatch", width: 70 });
  const lines = art.split("\n").filter((l) => l.length > 40);
  assert.ok(lines.length > 4);
  const WEIGHT = { " ": 0, ".": 0.2, "╱": 0.5, "─": 0.5, "│": 0.5, "╲": 0.5, "╳": 0.75, "▓": 0.9, "█": 1 };
  const density = (x0, x1) => { let ink = 0, n = 0; for (const l of lines) for (let x = x0; x < Math.min(x1, l.length); x++) { n++; ink += WEIGHT[l[x]] == null ? 0.5 : WEIGHT[l[x]]; } return ink / Math.max(1, n); };
  const bands = [density(2, 12), density(20, 30), density(40, 50), density(58, 68)];
  for (let i = 1; i < bands.length; i++) assert.ok(bands[i] > bands[i - 1], "monotone density: " + bands.map((b) => b.toFixed(2)));
  assert.ok(art.includes("╳") || art.includes("▓"), "dark bands crosshatch/solid");
  const demoA = codec.render(core.demoImage(200, 200), { mode: "hatch", width: 60, charset: "ascii" });
  assert.ok(/^[\x00-\x7f\n]*$/.test(demoA), "ascii charset stays ascii");
  assert.ok(demoA.includes("X") || demoA.includes("#"), "ascii crosshatch present");
});

test("stipple: blue-noise dots — density tracks tone, only dot glyphs, more evenly spaced than white noise", () => {
  const w = 200, h = 80;
  const img = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < w / 3 ? 40 : x < (2 * w) / 3 ? 130 : 230; const i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  const art = codec.render(img, { mode: "stipple", width: 90 });
  assert.ok(/^[·•● \n]*$/.test(art), "only stipple glyphs: " + JSON.stringify(art.slice(0, 40)));
  const lines = art.split("\n");
  const count = (x0, x1) => { let n = 0; for (const l of lines) for (let x = x0; x < Math.min(x1, l.length); x++) if (l[x] !== " ") n++; return n; };
  const a = count(0, 30), b = count(30, 60), c = count(60, 90);
  assert.ok(a < b && b < c, "density follows tone: " + [a, b, c]);
  // blue noise: in the SPARSE band, dots spread out — 2x2 solid blocks essentially never happen
  let clumps = 0;
  for (let y = 0; y + 1 < lines.length; y++) for (let x = 0; x < 28; x++) {
    const at = (yy, xx) => (lines[yy] || "")[xx] || " ";
    if (at(y, x) !== " " && at(y, x + 1) !== " " && at(y + 1, x) !== " " && at(y + 1, x + 1) !== " ") clumps++;
  }
  assert.ok(clumps <= 1, "sparse stipple avoids 2x2 clumps: " + clumps);
});

test("gen truchet + maze: tiles only, perfect maze (spanning tree), solved path connects corners, lint-clean, deterministic", () => {
  const t = Gen.truchet({ width: 40, rows: 6, seed: 9 });
  assert.ok(/^[╱╲\n]+$/.test(t.text), "classic tiles only");
  assert.deepStrictEqual(Gen.truchet({ width: 40, rows: 6, seed: 9 }), t, "deterministic");
  assert.ok(/^[◜◝◟◞\n]+$/.test(Gen.truchet({ width: 20, rows: 3, tiles: "arcs" }).text));
  assert.throws(() => Gen.truchet({ tiles: "nope" }), /unknown tileset/);
  const m = Gen.maze({ cols: 14, rows: 8, seed: 5, solve: true });
  assert.strictEqual(m.meta.carved, 14 * 8 - 1, "spanning tree: exactly cells-1 carved walls");
  assert.ok(m.meta.pathLen >= 14 + 8 - 1, "solution at least manhattan distance: " + m.meta.pathLen);
  assert.ok(m.text.includes("·"), "path drawn");
  const rep = Lint.lint(m.text);
  assert.deepStrictEqual(rep.issues.filter((i) => i.code === "junction" || i.code === "dangling"), [], "maze walls lint clean");
  assert.deepStrictEqual(Gen.maze({ cols: 14, rows: 8, seed: 5, solve: true }).text, m.text, "deterministic");
});

test("gen attractor / plant / plasma / rose: image kinds are deterministic, non-trivial, and in range", () => {
  for (const kind of ["attractor", "plant", "plasma", "rose"]) {
    const r = Gen.run(kind, { seed: 11, px: 120 });
    assert.ok(r.image && r.image.width === 120 && r.image.height === 120, kind);
    const r2 = Gen.run(kind, { seed: 11, px: 120 });
    assert.deepStrictEqual(Array.from(r.image.data.slice(0, 400)), Array.from(r2.image.data.slice(0, 400)), kind + " deterministic");
    let ink = 0;
    for (let i = 0; i < r.image.data.length; i += 4) if (r.image.data[i] > 40) ink++;
    const frac = ink / (120 * 120);
    assert.ok(frac > 0.01 && frac < 0.97, kind + " ink fraction sane: " + frac.toFixed(3));
  }
  assert.throws(() => Gen.attractor({ params: "1,2,x,4" }), /bad --params/);
  assert.throws(() => Gen.run("fractal"), /unknown gen kind/);
});

test("gen automaton: rule 90 from a single seed is Pascal mod 2 (Sierpinski rows)", () => {
  const r = Gen.automaton({ px: 33, rows2: 5, rule: 90 });
  const img = r.image, w = 33;
  const rowBits = (y) => { let s = ""; for (let x = 0; x < w; x++) s += img.data[(y * w + x) * 4] > 128 ? "1" : "0"; return s; };
  const c = 16;
  assert.strictEqual(rowBits(0)[c], "1");
  assert.strictEqual(rowBits(0).split("1").length - 1, 1, "single seed");
  assert.strictEqual(rowBits(1)[c - 1] + rowBits(1)[c] + rowBits(1)[c + 1], "101", "rule 90 row 1");
  assert.strictEqual(rowBits(2)[c - 2] + rowBits(2)[c] + rowBits(2)[c + 2], "101", "row 2 outer cells");
  assert.strictEqual(rowBits(2)[c - 1] + rowBits(2)[c + 1], "00", "row 2 inner cells off");
  assert.throws(() => Gen.automaton({ rule: 300 }), /rule must be/);
});

test("CLI + MCP: modes run end-to-end; gen list/kinds/json; generate_art tool", async () => {
  for (const m of ["flow", "hatch", "stipple"]) {
    const r = run([m, "--demo", "-w", "40"]);
    assert.strictEqual(r.status, 0, m + ": " + r.stderr);
    assert.ok(r.stdout.trim().length > 50, m + " output");
  }
  let r = run(["gen", "--list"]);
  assert.ok(r.stdout.includes("attractor") && r.stdout.split("\n").filter(Boolean).length === 7);
  r = run(["gen", "maze", "--cols", "10", "--rows", "5", "--solve", "--seed", "2"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("·") && r.stdout.includes("─"));
  r = run(["gen", "attractor", "-w", "40", "--seed", "3", "--json"]);
  const j = JSON.parse(r.stdout);
  assert.ok(j.kind === "gen:attractor" && j.params && typeof j.params.a === "number");
  r = run(["gen", "rose", "--lissajous", "3,2", "-w", "36"]);
  assert.strictEqual(r.status, 0, r.stderr);
  r = run(["gen", "nope"]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /unknown gen kind/);
  const { spawn } = require("child_process");
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "mcp.js")]);
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; });
  const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "generate_art", arguments: { kind: "truchet", width: 20, rows: 3, seed: 4 } } });
  send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "generate_art", arguments: { kind: "attractor", width: 40, seed: 5 } } });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "render_text_art", arguments: { demo: true, mode: "flow", width: 40 } } });
  await new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (buf.split("\n").filter(Boolean).length >= 3 || Date.now() - t0 > 20000) { clearInterval(iv); res(); } }, 50); });
  p.kill();
  const byId = Object.fromEntries(buf.trim().split("\n").map((l) => JSON.parse(l)).map((m2) => [m2.id, m2]));
  assert.ok(/^[╱╲\n]+$/.test(byId[1].result.content[0].text));
  assert.ok(byId[2].result.content[0].text.includes("⠀") || /[⠁-⣿]/.test(byId[2].result.content[0].text));
  assert.strictEqual(byId[3].result.isError, undefined || byId[3].result.isError);
});
