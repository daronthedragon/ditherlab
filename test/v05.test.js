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
const sym = require("../src/symbols.js");
const tune = require("../src/tune.js");
const { decodeJPEG, applyOrientation } = require("../src/jpeg.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab5-"));
const hasFfmpeg = io.hasFfmpeg();
const ffDecode = (p) => io.decodePNM(spawnSync("ffmpeg", ["-v", "error", "-i", p, "-f", "image2pipe", "-vcodec", "ppm", "-"], { maxBuffer: 1 << 30 }).stdout);
const psnr = (a, b) => { let se = 0, n = 0; for (let i = 0; i < a.data.length; i += 4) for (let c = 0; c < 3; c++) { const d = a.data[i + c] - b.data[i + c]; se += d * d; n++; } return 10 * Math.log10((255 * 255) / (se / n || 1e-9)); };

// A baseline JPEG written by ffmpeg from our own demo scene — self-contained when ffmpeg exists.
function makeJpeg(name, extra) {
  const ppm = path.join(tmp, name + ".ppm"), jpg = path.join(tmp, name + ".jpg");
  fs.writeFileSync(ppm, io.encodePPM(core.demoImage(120, 90)));
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", ppm].concat(extra || []).concat([jpg]));
  return r.status === 0 ? jpg : null;
}

test("JPEG: header sanity and rejection of non-JPEG", () => {
  assert.throws(() => decodeJPEG(Buffer.from([0x89, 0x50, 0x4e, 0x47])), /not a JPEG/);
});

test("JPEG decoder matches ffmpeg on baseline 4:4:4 / 4:2:0 / grayscale", { skip: !hasFfmpeg && "ffmpeg not on PATH" }, () => {
  const cases = [["j444", ["-pix_fmt", "yuvj444p", "-q:v", "3"]], ["j420", ["-pix_fmt", "yuvj420p", "-q:v", "4"]], ["jgray", ["-pix_fmt", "gray", "-q:v", "3"]]];
  for (const [name, extra] of cases) {
    const jpg = makeJpeg(name, extra);
    assert.ok(jpg, "ffmpeg wrote " + name);
    const mine = decodeJPEG(fs.readFileSync(jpg)), ref = ffDecode(jpg);
    assert.strictEqual(mine.width, ref.width); assert.strictEqual(mine.height, ref.height);
    const db = psnr(mine, ref);
    assert.ok(db > 34, name + " PSNR " + db.toFixed(1));
  }
});

test("JPEG decoder handles restart intervals (PIL) or 4:2:2 (ffmpeg) and loads through imageio", { skip: !hasFfmpeg && "ffmpeg not on PATH" }, () => {
  // Restart markers need an encoder that emits them: PIL if present, else fall back to a 4:2:2 ffmpeg file.
  let jpg = path.join(tmp, "jrst.jpg");
  const src = path.join(tmp, "jrst-src.png"); fs.writeFileSync(src, io.encodePNG(core.demoImage(120, 90)));
  const fwd = (q) => q.split("\\").join("/");
  const py = spawnSync("python", ["-c", "from PIL import Image; Image.open(r'" + fwd(src) + "').save(r'" + fwd(jpg) + "', 'JPEG', quality=80, subsampling=2, restart_marker_blocks=2)"], { encoding: "utf8" });
  if (py.status !== 0 || !fs.existsSync(jpg)) jpg = makeJpeg("j422", ["-pix_fmt", "yuvj422p", "-q:v", "4"]);
  assert.ok(jpg);
  const mine = decodeJPEG(fs.readFileSync(jpg));
  assert.ok(psnr(mine, ffDecode(jpg)) > 34);
  // imageio picks the built-in decoder first (no ffmpeg involved): same result as the direct call
  const viaIo = io.loadImage(jpg);
  assert.deepStrictEqual(Array.from(viaIo.data.subarray(0, 400)), Array.from(mine.data.subarray(0, 400)));
});

test("EXIF orientation transforms", () => {
  const img = { width: 3, height: 2, data: new Uint8ClampedArray(3 * 2 * 4) };
  for (let i = 0; i < 6; i++) img.data[i * 4] = i; // pixel index in R
  const r6 = applyOrientation(img, 6); // rotate 90° CW → 2 wide, 3 tall; top-left should be old bottom-left (index 3)
  assert.deepStrictEqual([r6.width, r6.height], [2, 3]);
  assert.strictEqual(r6.data[0], 3);
  const r2 = applyOrientation(img, 2); // mirror
  assert.strictEqual(r2.data[0], 2);
  assert.strictEqual(applyOrientation(img, 1), img);
});

test("symbol library: predicates cover sets, masks are sane, parseSets works", () => {
  const lib = sym.library(null, 4, 8);
  assert.ok(lib.length > 250, "default library size " + lib.length);
  const full = lib.find((s) => s.ch === "█"), space = lib.find((s) => s.ch === " "), top = lib.find((s) => s.ch === "▀");
  assert.strictEqual(full.ink, 32); assert.strictEqual(space.ink, 0); assert.strictEqual(top.ink, 16);
  assert.ok(top.on.every((i) => i < 16), "▀ is the top half");
  assert.deepStrictEqual(sym.parseSets("all"), Object.keys(sym.SETS));
  assert.deepStrictEqual(sym.parseSets("blocks,ascii"), ["blocks", "ascii"]);
  assert.throws(() => sym.library(["nope"], 4, 8), /unknown symbol set/);
  const m = sym.maskFor("◢", 4, 8); // lower-right triangle: bottom-right on, top-left off
  assert.strictEqual(m[7 * 4 + 3], 1); assert.strictEqual(m[0], 0);
});

test("symbols mode: mono uses many glyph families, color emits fg+bg and decodes back close", () => {
  const img = core.demoImage(200, 200);
  const mono = codec.render(img, { mode: "symbols", width: 40, mono: true });
  const used = new Set([...mono].filter((c) => c !== " " && c !== "\n"));
  assert.ok(used.size > 10, "glyph variety " + used.size);
  assert.ok([...used].some((c) => c.codePointAt(0) >= 0x2580 && c.codePointAt(0) <= 0x259f), "has block elements");
  const col = codec.render(img, { mode: "symbols", width: 40 });
  assert.ok(/\x1b\[38;2;/.test(col) && /\x1b\[48;2;/.test(col));
  assert.strictEqual(codec.detectKind(col), "ansi");
  const sc = tune.score(col, img).score;
  assert.ok(sc > 0.9, "symbols score " + sc);
  // decodeAnsi takes the symbol-aware path (4x8 per cell) for non-half-block art
  const dec = codec.decodeAnsi(col);
  assert.strictEqual(dec.width, 40 * 4);
  // restricted set + palette
  const gb = codec.render(img, { mode: "symbols", width: 20, symbols: "blocks", palette: "gb" });
  assert.ok(/\x1b\[38;2;15;56;15m|\x1b\[38;2;155;188;15m|\x1b\[48;2;/.test(gb));
});

test("rasterizer draws library glyphs (triangles) instead of density fallback", () => {
  const img = codec.rasterize("◢", { scale: 1 }); // 6x12 cell
  const px = (x, y) => img.data[(y * 6 + x) * 4];
  assert.ok(px(5, 11) > 200 && px(0, 0) < 20, "lower-right lit, upper-left dark");
});

test("CLI: symbols mode, --mono, score, play → .cast", () => {
  const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000 });
  let r = run(["symbols", "--demo", "-w", "30", "--mono"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!/\x1b\[/.test(r.stdout) && r.stdout.length > 200);
  r = run(["symbols", "--demo", "-w", "30", "--symbols", "blocks"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/\x1b\[48;2;/.test(r.stdout));
  const art = path.join(tmp, "s.txt");
  fs.writeFileSync(art, run(["braille", "--demo", "-w", "40"]).stdout);
  r = run(["score", art, "--demo", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.ok(j.score > 0.9 && j.grid === "80x80");
  const cast = path.join(tmp, "a.cast");
  r = run(["play", "--demo", "--frames", "3", "-w", "20", "--mode", "symbols", "--mono", "-o", cast]);
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = fs.readFileSync(cast, "utf8").trim().split("\n");
  const head = JSON.parse(lines[0]);
  assert.strictEqual(head.version, 2); assert.strictEqual(head.width, 20);
  assert.strictEqual(lines.length, 1 + 1 + 3 + 1);
  assert.strictEqual(JSON.parse(lines[2])[1], "o");
});
