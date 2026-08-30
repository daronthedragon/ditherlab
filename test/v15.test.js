"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const tune = require("../src/tune.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab15-"));
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000 });

test("toSvgAnim: one <g> and one keyframe per frame, duration = frames/fps, ANSI colors become fills, valid XML shape", () => {
  const frames = ["AB\nCD", "EF\nGH", "\x1b[38;2;255;0;0mRED\x1b[0m"];
  const svg = codec.toSvgAnim(frames, { fps: 5 });
  assert.strictEqual((svg.match(/<g id="f\d+"/g) || []).length, 3);
  assert.strictEqual((svg.match(/@keyframes k\d+/g) || []).length, 3);
  assert.ok(svg.includes("animation:k0 0.600s steps(1) infinite"), "3 frames / 5 fps = 0.6s");
  assert.ok(svg.includes('fill="#ff0000"') && svg.includes(">RED</tspan>"), "ANSI fg becomes a fill");
  assert.strictEqual((svg.match(/<svg /g) || []).length, 1);
  assert.strictEqual((svg.match(/<\/svg>/g) || []).length, 1);
  assert.ok((svg.match(/<g /g) || []).length === (svg.match(/<\/g>/g) || []).length, "balanced groups");
  assert.ok(!svg.includes("<script"), "no JS");
});

test("CLI: fx and play write looping animated SVGs; frame count and fps survive", () => {
  const out = path.join(tmp, "a.svg");
  let r = run(["fx", "--gen", "rose", "--frames", "6", "-w", "30", "--fps", "12", "-o", out]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stderr, /animated SVG, 6 frames @ 12 fps/);
  const svg = fs.readFileSync(out, "utf8");
  assert.strictEqual((svg.match(/<g id="f\d+"/g) || []).length, 6);
  assert.ok(svg.includes("0.500s"), "6/12 = 0.5s loop");
  const out2 = path.join(tmp, "b.svg");
  r = run(["play", "--demo", "--frames", "4", "-w", "28", "-o", out2]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual((fs.readFileSync(out2, "utf8").match(/<g id="f\d+"/g) || []).length, 4);
});

test("auto-tune covers flow/hatch/stipple: candidate grids exist, tuner returns a scored best for each", () => {
  for (const mode of ["flow", "hatch", "stipple"]) {
    const cands = tune.candidates(mode, {});
    assert.ok(cands.length >= 8 && cands.every((c) => c.mode === mode), mode + " grid: " + cands.length);
    const r = tune.tune(core.demoImage(140, 140), { mode, width: 40, budget: 6 });
    assert.ok(r.best && r.best.score > 0 && r.best.score <= 1, mode + " best score: " + (r.best && r.best.score));
    assert.ok(r.tried >= 5, mode + " tried " + r.tried);
  }
});
