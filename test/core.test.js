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

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab-"));

function gradientGray(w, h) {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data[y * w + x] = x / (w - 1);
  return { data, width: w, height: h };
}

test("bayer matrix is a permutation of 0..n²-1", () => {
  for (const n of [2, 4, 8]) {
    const m = core.bayerMatrix(n).flat().sort((a, b) => a - b);
    assert.deepStrictEqual(m, Array.from({ length: n * n }, (_, i) => i));
  }
});

test("error diffusion preserves mean brightness", () => {
  const g = gradientGray(64, 64);
  for (const alg of ["floyd-steinberg", "jjn", "stucki", "sierra"]) {
    const d = core.ditherGray(g, { alg, levels: 2 });
    const mean = d.data.reduce((a, b) => a + b, 0) / d.data.length;
    assert.ok(Math.abs(mean - 0.5) < 0.03, alg + " mean " + mean);
  }
});

test("dither output only contains the quantized levels", () => {
  const d = core.ditherGray(gradientGray(32, 32), { alg: "bayer4", levels: 4 });
  const seen = new Set(d.data);
  for (const v of seen) assert.ok([0, 1 / 3, 2 / 3, 1].some((l) => Math.abs(l - v) < 1e-6), "level " + v);
});

test("ditherRGB emits only palette colors", () => {
  const img = core.demoImage(60, 60);
  const out = core.ditherRGB(img, { palette: "gb" });
  const allowed = new Set(core.resolvePalette("gb").map((c) => c.join(",")));
  for (let i = 0; i < out.data.length; i += 4)
    assert.ok(allowed.has(out.data[i] + "," + out.data[i + 1] + "," + out.data[i + 2]));
});

test("braille encode → decode → encode round-trips exactly", () => {
  const img = core.demoImage(160, 160);
  const art = codec.renderBraille(img, { width: 36 });
  const bits = codec.decodeBraille(art);
  const again = codec.renderBraille(codec.imageFromGray(bits), { width: 36, alg: "none" });
  assert.strictEqual(again, art);
});

test("ascii ramp decode approximates the source", () => {
  const g = gradientGray(40, 20);
  const art = codec.renderAscii(codec.imageFromGray(g), { width: 40, alg: "none" });
  const dec = codec.decodeRamp(art);
  // Compare a middle row: quantization error only (classic ramp = 10 levels).
  const w = dec.width;
  let maxErr = 0;
  for (let x = 0; x < w; x++)
    maxErr = Math.max(maxErr, Math.abs(dec.data[5 * w + x] - x / (w - 1)));
  assert.ok(maxErr <= 0.06, "max err " + maxErr);
});

test("ANSI art decodes back to a close color image", () => {
  const img = core.demoImage(80, 80);
  const art = codec.renderAnsi(img, { width: 40 });
  const dec = codec.decodeAnsi(art);
  assert.strictEqual(dec.width, 40);
  assert.strictEqual(dec.height, 40);
  const ref = core.resampleRGBA(img, 40, 40);
  let sum = 0, n = 0;
  for (let i = 0; i < ref.data.length; i += 4) {
    sum += Math.abs(ref.data[i] - dec.data[i]) + Math.abs(ref.data[i + 1] - dec.data[i + 1]) + Math.abs(ref.data[i + 2] - dec.data[i + 2]);
    n += 3;
  }
  assert.ok(sum / n < 4, "mean channel error " + (sum / n).toFixed(2));
});

test("detectKind tells the three families apart", () => {
  const img = core.demoImage(64, 64);
  assert.strictEqual(codec.detectKind(codec.render(img, { mode: "braille", width: 20 })), "braille");
  assert.strictEqual(codec.detectKind(codec.render(img, { mode: "ascii", width: 20 })), "ramp");
  assert.strictEqual(codec.detectKind(codec.render(img, { mode: "ansi", width: 20 })), "ansi");
});

test("PNG encode → decode is lossless", () => {
  const img = core.demoImage(50, 37);
  const back = io.decodePNG(io.encodePNG(img));
  assert.strictEqual(back.width, 50);
  assert.strictEqual(back.height, 37);
  assert.deepStrictEqual(Array.from(back.data), Array.from(img.data));
});

test("PNM P6 encode → decode is lossless", () => {
  const img = core.demoImage(20, 20);
  const back = io.decodeBuffer(Buffer.from(require("../src/imageio.js").encodePPM(img)));
  for (let i = 0; i < img.data.length; i += 4) {
    assert.strictEqual(back.data[i], img.data[i]);
    assert.strictEqual(back.data[i + 3], 255);
  }
});

test("BMP decode handles a hand-built 24-bit file", () => {
  // 2x2: red, green / blue, white — bottom-up rows, 4-byte-aligned stride.
  const px = Buffer.from([
    0, 0, 255, 0, 255, 0, 0, 0, // bottom row: blue, white? no — BGR: (255,0,0)=blue? careful below
  ]);
  void px;
  const w = 2, h = 2, stride = 8;
  const buf = Buffer.alloc(54 + stride * h);
  buf.write("BM", 0, "latin1");
  buf.writeUInt32LE(54 + stride * h, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28);
  // bottom row first: blue(BGR 255,0,0), white
  buf.set([255, 0, 0, 255, 255, 255], 54);
  // top row: red(BGR 0,0,255), green
  buf.set([0, 0, 255, 0, 255, 0], 54 + stride);
  const img = io.decodeBuffer(buf);
  const p = (x, y) => Array.from(img.data.slice((y * 2 + x) * 4, (y * 2 + x) * 4 + 3));
  assert.deepStrictEqual(p(0, 0), [255, 0, 0]); // top-left red
  assert.deepStrictEqual(p(1, 0), [0, 255, 0]); // top-right green
  assert.deepStrictEqual(p(0, 1), [0, 0, 255]); // bottom-left blue
  assert.deepStrictEqual(p(1, 1), [255, 255, 255]);
});

test("banner renders every printable glyph without throwing", () => {
  const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 .,!?-:/#@";
  const art = codec.renderBanner(all);
  assert.ok(art.split("\n").length === 7);
  assert.ok(art.includes("█"));
  for (const style of ["half", "braille"])
    assert.ok(codec.renderBanner("HI", { style }).length > 0);
});

test("edge mode draws oriented strokes", () => {
  const art = codec.renderEdge(core.demoImage(200, 200), { width: 60 });
  for (const ch of ["-", "|", "/", "\\"]) assert.ok(art.includes(ch), "missing " + ch);
});

test("CLI: demo, text, dither, decode round-trip", () => {
  const run = (args, input) =>
    spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", input });

  let r = run(["demo", "ascii", "-w", "40"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.split("\n")[0].length, 40);

  r = run(["text", "OK"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("██"));

  const png = path.join(tmp, "d.png");
  r = run(["dither", "--demo", "-w", "64", "-p", "gray4", "-o", png]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(png));
  const img = io.loadImage(png);
  assert.strictEqual(img.width, 64);

  const txt = path.join(tmp, "a.txt");
  r = run(["braille", "--demo", "-w", "30", "-o", txt]);
  assert.strictEqual(r.status, 0, r.stderr);
  const out = path.join(tmp, "dec.png");
  r = run(["decode", txt, "-o", out]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(io.loadImage(out).width === 60); // 30 braille cols = 60 px

  // stdin decode
  r = run(["decode", "-o", path.join(tmp, "dec2.png")], fs.readFileSync(txt, "utf8"));
  assert.strictEqual(r.status, 0, r.stderr);

  // unknown command fails loudly
  r = run(["nope"]);
  assert.strictEqual(r.status, 1);
});

// ---------------------------------------------------------------- v0.2 additions

test("blue-noise matrix is a 64×64 permutation and dithers to the right mean", () => {
  const m = core.blueNoiseMatrix();
  assert.strictEqual(m.length, 64);
  assert.strictEqual(new Set(m.flat()).size, 4096);
  const d = core.ditherGray(gradientGray(64, 64), { alg: "bluenoise" });
  const mean = d.data.reduce((a, b) => a + b, 0) / d.data.length;
  assert.ok(Math.abs(mean - 0.5) < 0.03, "mean " + mean);
});

test("riemersma, stevenson-arce, halftone8, bayer16 preserve mean brightness", () => {
  const g = gradientGray(64, 64);
  for (const alg of ["riemersma", "stevenson-arce", "halftone8", "bayer16"]) {
    const d = core.ditherGray(g, { alg });
    const mean = d.data.reduce((a, b) => a + b, 0) / d.data.length;
    assert.ok(Math.abs(mean - 0.5) < 0.03, alg + " mean " + mean);
  }
});

test("hilbert curve visits every cell exactly once", () => {
  const seen = new Set();
  for (let d = 0; d < 256; d++) { const [x, y] = core.hilbertD2XY(16, d); seen.add(x + "," + y); }
  assert.strictEqual(seen.size, 256);
});

test("dither strength 0 equals plain threshold", () => {
  const g = gradientGray(32, 32);
  const a = core.ditherGray(g, { alg: "floyd-steinberg", strength: 0 });
  const b = core.ditherGray(g, { alg: "none" });
  assert.deepStrictEqual(Array.from(a.data), Array.from(b.data));
});

test("auto palette: median cut returns N in-gamut colors and ditherRGB uses them", () => {
  const img = core.demoImage(80, 80);
  const pal = core.resolvePalette("auto:6", img);
  assert.strictEqual(pal.length, 6);
  for (const c of pal) for (const v of c) assert.ok(v >= 0 && v <= 255);
  const out = core.ditherRGB(img, { palette: "auto:6", alg: "riemersma" });
  assert.strictEqual(out.palette.length, 6);
});

test("quadrant and sextant art round-trip exactly with an exact grid", () => {
  const img = core.demoImage(160, 160);
  for (const [mode, dec] of [["quadrant", codec.decodeQuadrant], ["sextant", codec.decodeSextant]]) {
    const art = codec.render(img, { mode, width: 30 });
    const again = codec.render(codec.imageFromGray(dec(art)), { mode, width: 30, alg: "none", exact: true });
    assert.strictEqual(again, art, mode);
    assert.strictEqual(codec.detectKind(art), mode);
  }
});

test("color mode emits truecolor escapes; HTML and SVG exports carry the colors", () => {
  const art = codec.render(core.demoImage(60, 60), { mode: "color", width: 24 });
  assert.ok(/\x1b\[38;2;\d+;\d+;\d+m/.test(art));
  const html = codec.toHtml(art);
  assert.ok(html.startsWith("<pre") && /<span style="color:#[0-9a-f]{6};">/.test(html));
  const svg = codec.toSvg(art);
  assert.ok(svg.startsWith("<svg") && /<tspan [^>]*fill="#[0-9a-f]{6}"/.test(svg));
  // plain art → svg has no per-run fills, one <text> per line
  const plain = codec.toSvg("ab\ncd");
  assert.strictEqual((plain.match(/<text /g) || []).length, 2);
});

test("edge overlay and banner styles", () => {
  const art = codec.renderAscii(core.demoImage(120, 120), { width: 40, edges: true });
  assert.ok(/[-|\/]/.test(art));
  assert.ok(codec.renderBanner("GO", { style: "shadow" }).includes("░"));
  assert.ok(codec.renderBanner("GO", { style: "quadrant" }).length > 0);
});

test("CLI: new modes, svg/html export, undither, auto palette", () => {
  const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
  let r = run(["quadrant", "--demo", "-w", "30"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/[▘▝▖▗▀▄█]/.test(r.stdout));
  const svg = path.join(tmp, "a.svg");
  r = run(["color", "--demo", "-w", "20", "-o", svg]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(svg, "utf8").startsWith("<svg"));
  const png = path.join(tmp, "auto.png");
  r = run(["dither", "--demo", "-w", "40", "-p", "auto:4", "-a", "bluenoise", "-o", png]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes("4 colors"));
  r = run(["undither", png, "-o", path.join(tmp, "un.png"), "--radius", "1"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(tmp, "un.png")));
});
