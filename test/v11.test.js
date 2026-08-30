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
const Gif = require("../src/gif.js");
const Fx = require("../src/fx.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab11-"));
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000 });

test("fx cameras: crops are inside the frame, zoom shrinks the view monotonically, keyframe paths interpolate, vertigo stretches", () => {
  const img = core.demoImage(200, 160);
  for (const name of Fx.CAMERA_NAMES) {
    const rnd = core.mulberry32(1);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const c = Fx.cameraCrop(img, Fx.CAMERAS[name](t, rnd));
      assert.ok(c.width >= 1 && c.width <= 200 && c.height >= 1 && c.height <= 160, name + "@" + t);
    }
  }
  const zoomAt = (t) => Fx.cameraCrop(img, Fx.CAMERAS["crash-zoom"](t)).width;
  assert.ok(zoomAt(0) === 200 && zoomAt(0.5) < zoomAt(0.25) && zoomAt(1) < zoomAt(0.5), [zoomAt(0), zoomAt(0.25), zoomAt(0.5), zoomAt(1)].join(" "));
  const p = Fx.parsePath("0:0.5,0.5,1; 1:0.6,0.4,2");
  assert.deepStrictEqual(p(0.5), { x: 0.55, y: 0.45, zoom: 1.5 });
  assert.strictEqual(p(0).zoom, 1); assert.strictEqual(p(1).zoom, 2);
  assert.throws(() => Fx.parsePath("nope"), /bad camera key/);
  const v = Fx.cameraCrop(img, Fx.CAMERAS.vertigo(1));
  assert.deepStrictEqual([v.width, v.height], [200, 160], "vertigo resamples back to the full frame");
});

test("fx reveals: t=0 near-empty, t=1 exactly the input art; deterministic; matrix uses rain heads mid-way", () => {
  const art = codec.render(core.demoImage(120, 100), { mode: "ascii", width: 40 });
  const rnd = () => core.mulberry32(5);
  for (const name of Fx.REVEAL_NAMES) {
    const done = Fx.REVEALS[name](art, 1, rnd());
    assert.strictEqual(done, art.split("\n").map((l) => l.replace(/\s+$/, "")).join("\n"), name + " must finish complete");
    const start = Fx.REVEALS[name](art, 0, rnd());
    const ink = (s) => s.replace(/\s/g, "").length;
    assert.ok(ink(start) <= ink(art) * 0.4, name + " starts mostly hidden: " + ink(start) + "/" + ink(art));
    assert.strictEqual(Fx.REVEALS[name](art, 0.5, core.mulberry32(5)), Fx.REVEALS[name](art, 0.5, core.mulberry32(5)), name + " deterministic");
  }
  const mid = Fx.REVEALS.matrix(art, 0.4, core.mulberry32(5));
  assert.ok(/[ｱ-ﾝ0-9]/.test(mid), "matrix shows katakana/digit heads mid-reveal");
});

test("fx layers: ambient particles fill only empty cells, fireworks draw over ink, glitch bursts are bounded and deterministic", () => {
  const art = ("##########\n          \n##########\n          \n##########\n          ").trim();
  for (const kind of ["rain", "snow", "stars"]) {
    const out = Fx.particles(art, 0.5, core.mulberry32(3), kind);
    const a = art.split("\n"), b = out.split("\n");
    for (let y = 0; y < a.length; y++) for (let x = 0; x < a[y].length; x++) if (a[y][x] !== " ") assert.strictEqual(b[y][x], a[y][x], kind + " must not overwrite ink at " + y + ":" + x);
    assert.notStrictEqual(out, art, kind + " adds something");
  }
  const fw = Fx.particles("####################\n".repeat(12).trim(), 0.55, core.mulberry32(3), "fireworks");
  assert.ok(/[·+✦│]/.test(fw), "fireworks visible over solid ink");
  assert.throws(() => Fx.particles(art, 0, core.mulberry32(1), "lava"), /unknown particle/);
  const g1 = Fx.glitch(art, 0.5, core.mulberry32(9), 1);
  const g2 = Fx.glitch(art, 0.5, core.mulberry32(9), 1);
  assert.strictEqual(g1, g2, "glitch deterministic per seed");
  assert.strictEqual(g1.split("\n").length, art.split("\n").length, "glitch keeps the row count");
});

test("fx frames: driver composes camera+reveal+fx, respects frame count and seed; unknown names throw", () => {
  const img = core.demoImage(160, 160);
  const render = (tf) => codec.render(tf(img), { mode: "ascii", width: 32 });
  const arts = Fx.frames({ camera: "dolly-in", reveal: "scan", fx: "stars", frames: 8, seed: 2 }, render);
  assert.strictEqual(arts.length, 8);
  assert.notStrictEqual(arts[0], arts[7]);
  const again = Fx.frames({ camera: "dolly-in", reveal: "scan", fx: "stars", frames: 8, seed: 2 }, render);
  assert.deepStrictEqual(arts, again, "same seed → same animation");
  assert.throws(() => Fx.frames({ fx: "lava" }, render), /unknown fx/);
  assert.throws(() => Fx.frames({ reveal: "explode" }, render), /unknown reveal/);
  assert.throws(() => Fx.frames({ camera: "warp" }, render), /bad camera key/);
});

test("fx crt: scanlines darken every third row, glow bleeds ink into neighbours, size preserved", () => {
  const img = { data: new Uint8ClampedArray(24 * 24 * 4), width: 24, height: 24 };
  for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 200; img.data[i + 3] = 255; }
  const out = Fx.crt(img);
  assert.deepStrictEqual([out.width, out.height], [24, 24]);
  const rowMean = (y) => { let s = 0; for (let x = 0; x < 24; x++) s += out.data[(y * 24 + x) * 4]; return s / 24; };
  assert.ok(rowMean(2) < rowMean(1) * 0.8, "scanline row darker: " + rowMean(2) + " vs " + rowMean(1));
  const dot = { data: new Uint8ClampedArray(9 * 9 * 4), width: 9, height: 9 };
  for (let i = 3; i < dot.data.length; i += 4) dot.data[i] = 255;
  const c = (4 * 9 + 4) * 4; dot.data[c] = dot.data[c + 1] = dot.data[c + 2] = 255;
  const glowed = Fx.crt(dot, { vignette: 0 });
  assert.ok(glowed.data[(4 * 9 + 5) * 4] > 0, "glow bleeds into the neighbour pixel");
});

test("CLI fx: presets/gif/cast/txt/3D/keyframes/CRT and deterministic --seed", () => {
  const gif = path.join(tmp, "a.gif");
  let r = run(["fx", "--demo", "--preset", "crash-zoom", "--frames", "6", "-w", "32", "-o", gif]);
  assert.strictEqual(r.status, 0, r.stderr);
  const d = Gif.decode(fs.readFileSync(gif));
  assert.strictEqual(d.frames.length, 6);
  const cast = path.join(tmp, "a.cast");
  r = run(["fx", "--demo", "--preset", "boot", "--frames", "5", "-w", "30", "-o", cast]);
  assert.strictEqual(r.status, 0, r.stderr);
  const head = JSON.parse(fs.readFileSync(cast, "utf8").split("\n")[0]);
  assert.strictEqual(head.version, 2);
  const t1 = path.join(tmp, "a.txt"), t2 = path.join(tmp, "b.txt");
  r = run(["fx", "--demo", "--reveal", "matrix", "--frames", "5", "-w", "28", "--seed", "9", "-o", t1]);
  assert.strictEqual(r.status, 0, r.stderr);
  run(["fx", "--demo", "--reveal", "matrix", "--frames", "5", "-w", "28", "--seed", "9", "-o", t2]);
  assert.strictEqual(fs.readFileSync(t1, "utf8"), fs.readFileSync(t2, "utf8"), "same seed → identical files");
  assert.strictEqual(fs.readFileSync(t1, "utf8").split("\f").length, 5);
  r = run(["fx", "--shape", "torus", "--spin-3d", "--frames", "4", "-w", "28", "-o", path.join(tmp, "o.txt")]);
  assert.strictEqual(r.status, 0, r.stderr);
  const orbit = fs.readFileSync(path.join(tmp, "o.txt"), "utf8").split("\f");
  assert.strictEqual(orbit.length, 4);
  assert.notStrictEqual(orbit[0].trim(), orbit[2].trim(), "orbit frames differ (the torus turned)");
  r = run(["fx", "--demo", "--camera", "0:0.5,0.5,1; 1:0.7,0.3,2.5", "--frames", "4", "-w", "24", "-o", path.join(tmp, "p.txt")]);
  assert.strictEqual(r.status, 0, r.stderr);
  const crt = path.join(tmp, "crt.gif");
  r = run(["fx", "--demo", "--preset", "ken-burns", "--frames", "4", "-w", "24", "--crt", "-o", crt]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.statSync(crt).size > 1000);
  r = run(["fx", "--demo", "--preset", "nope"]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /unknown preset/);
});

test("MCP animate_art: inline frames, gif file with frame count, unknown fx error", async () => {
  const { spawn } = require("child_process");
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "mcp.js")]);
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; });
  const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
  const gif = path.join(tmp, "m.gif").replace(/\\/g, "/");
  send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "animate_art", arguments: { reveal: "scan", frames: 4, width: 24, mode: "ascii" } } });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "animate_art", arguments: { preset: "crash-zoom", frames: 4, width: 24, out_path: gif } } });
  send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "animate_art", arguments: { fx: "lava" } } });
  await new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (buf.split("\n").filter(Boolean).length >= 4 || Date.now() - t0 > 20000) { clearInterval(iv); res(); } }, 50); });
  p.kill();
  const byId = Object.fromEntries(buf.trim().split("\n").map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.ok(byId[1].result.tools.some((t) => t.name === "animate_art"));
  assert.strictEqual(byId[2].result.content[0].text.split("\f").length, 4);
  assert.match(byId[3].result.content[0].text, /wrote .*m\.gif \(4 frames/);
  assert.strictEqual(Gif.decode(fs.readFileSync(gif)).frames.length, 4);
  assert.strictEqual(byId[4].result.isError, true);
  assert.match(byId[4].result.content[0].text, /unknown fx/);
});
