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

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab14-"));
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000 });

test("structural modes --color: truecolor escapes present, stripped output identical to the plain render", () => {
  const img = core.demoImage(240, 240);
  for (const mode of ["flow", "hatch", "stipple"]) {
    const plain = codec.render(img, { mode, width: 48, seed: 3 });
    const colored = codec.render(img, { mode, width: 48, seed: 3, color: true });
    assert.ok(/\x1b\[38;2;\d+;\d+;\d+m/.test(colored), mode + " emits truecolor");
    assert.strictEqual(codec.stripAnsi(colored), plain, mode + " color is purely additive");
    assert.ok(!/\x1b/.test(plain), mode + " no escapes by default");
  }
});

test("gen time support: attractor morphs, plasma drifts, automaton grows monotonically, rose rotates — all deterministic", () => {
  const at0 = Gen.run("attractor", { seed: 5, px: 100, t: 0, iterations: 60000 });
  const at5 = Gen.run("attractor", { seed: 5, px: 100, t: 0.5, iterations: 60000 });
  assert.notDeepStrictEqual(Array.from(at0.image.data.slice(0, 2000)), Array.from(at5.image.data.slice(0, 2000)), "attractor t changes the form");
  assert.deepStrictEqual(Array.from(Gen.run("attractor", { seed: 5, px: 100, t: 0.5, iterations: 60000 }).image.data.slice(0, 2000)), Array.from(at5.image.data.slice(0, 2000)), "same t same frame");
  const pl0 = Gen.run("plasma", { seed: 2, px: 80, t: 0 }), pl1 = Gen.run("plasma", { seed: 2, px: 80, t: 0.6 });
  assert.notDeepStrictEqual(Array.from(pl0.image.data.slice(0, 1000)), Array.from(pl1.image.data.slice(0, 1000)), "plasma drifts");
  const ink = (r) => { let n = 0; for (let i = 0; i < r.image.data.length; i += 4) if (r.image.data[i] > 128) n++; return n; };
  const g1 = ink(Gen.run("automaton", { px: 80, t: 0.3 })), g2 = ink(Gen.run("automaton", { px: 80, t: 0.7 })), g3 = ink(Gen.run("automaton", { px: 80, t: 1 }));
  assert.ok(g1 < g2 && g2 < g3, "automaton grows: " + [g1, g2, g3]);
  assert.strictEqual(ink(Gen.run("automaton", { px: 80 })), g3, "no t = fully grown");
  const r0 = Gen.run("rose", { px: 90, t: 0 }), r1 = Gen.run("rose", { px: 90, t: 0.25 });
  assert.notDeepStrictEqual(Array.from(r0.image.data.slice(0, 4000)), Array.from(r1.image.data.slice(0, 4000)), "rose rotates");
});

test("CLI fx --gen + MCP animate_art gen: frames differ over time, gif written, bad kind refused", async () => {
  const out = path.join(tmp, "m.txt");
  let r = run(["fx", "--gen", "attractor", "--frames", "5", "-w", "36", "--seed", "4", "-o", out]);
  assert.strictEqual(r.status, 0, r.stderr);
  const frames = fs.readFileSync(out, "utf8").split("\f");
  assert.strictEqual(frames.length, 5);
  assert.notStrictEqual(frames[0].trim(), frames[2].trim(), "morphing frames differ");
  const gif = path.join(tmp, "m.gif");
  r = run(["fx", "--gen", "rose", "--frames", "4", "-w", "30", "-o", gif]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(require("../src/gif.js").decode(fs.readFileSync(gif)).frames.length, 4);
  r = run(["fx", "--gen", "maze"]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /fx --gen supports/);
  const { spawn } = require("child_process");
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "mcp.js")]);
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; });
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "animate_art", arguments: { gen: "automaton", frames: 4, width: 30, mode: "half" } } }) + "\n");
  await new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (buf.includes("\n") || Date.now() - t0 > 20000) { clearInterval(iv); res(); } }, 50); });
  p.kill();
  const msg = JSON.parse(buf.trim().split("\n")[0]);
  const parts = msg.result.content[0].text.split("\f");
  assert.strictEqual(parts.length, 4);
  assert.ok(parts[0].replace(/\s/g, "").length < parts[3].replace(/\s/g, "").length, "automaton grows across MCP frames");
});
