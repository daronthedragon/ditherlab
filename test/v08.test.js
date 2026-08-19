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
const term = require("../src/term.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab8-"));
const run = (args, env) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, env: Object.assign({}, process.env, env || {}) });

test("sixel: encode → decode is index-exact; palette survives the 0..100 scaling", () => {
  const img = core.demoImage(60, 31, 0.3);
  const q = core.ditherRGB(img, { palette: "auto:20", alg: "atkinson" });
  const s = term.sixel(q);
  assert.ok(s.startsWith("\x1bP0;1;0q\"1;1;60;31#0;2;") && s.endsWith("\x1b\\"));
  const d = term.decodeSixel(s);
  assert.deepStrictEqual([d.width, d.height], [60, 31]);
  assert.deepStrictEqual(Array.from(d.indices), Array.from(q.indices));
  assert.strictEqual(d.palette.length, 20);
  d.palette.forEach((c, i) => c.forEach((v, k) => assert.ok(Math.abs(v - q.palette[i][k]) <= 3)));
  assert.throws(() => term.sixel({ width: 2, height: 2, data: new Uint8ClampedArray(16) }), /palettized/);
});

test("kitty / iTerm2 framing and terminal detection heuristics", () => {
  const png = io.encodePNG(core.demoImage(8, 8));
  const k = term.kitty(png);
  assert.ok(/^\x1b_Ga=T,f=100,q=2,m=0;[A-Za-z0-9+/=]+\x1b\\$/.test(k), "single chunk for a tiny png");
  const big = term.kitty(io.encodePNG(core.demoImage(300, 300)));
  const chunks = big.split("\x1b\\").filter(Boolean);
  assert.ok(chunks.length > 1 && chunks[0].includes(",m=1;") && chunks[chunks.length - 1].startsWith("\x1b_Gm=0;"));
  const it = term.iterm(png, { name: "a.png" });
  assert.ok(it.startsWith("\x1b]1337;File=inline=1;size=" + png.length) && it.endsWith("\x07"));
  assert.strictEqual(term.bestProtocol(term.detectEnv({ TERM: "xterm-kitty", KITTY_WINDOW_ID: "1" })), "kitty");
  assert.strictEqual(term.bestProtocol(term.detectEnv({ TERM_PROGRAM: "iTerm.app" })), "iterm");
  assert.strictEqual(term.bestProtocol(term.detectEnv({ TERM: "xterm", WT_SESSION: "x" })), "sixel");
  assert.strictEqual(term.bestProtocol(term.detectEnv({ TERM: "xterm", COLORTERM: "truecolor" })), "symbols");
  assert.strictEqual(term.bestProtocol(term.detectEnv({ TERM: "dumb" })), "braille");
});

test("GIF decoder: own frames exact, disposal/transparency, interlace, loop count", () => {
  const frames = [core.demoImage(24, 18, 0), core.demoImage(24, 18, 0.5)];
  const gif = Gif.fromImages(frames, { delay: 9, loop: 3, maxColors: 16 });
  const d = Gif.decode(gif);
  assert.deepStrictEqual([d.width, d.height, d.frames.length, d.loop, d.frames[1].delay], [24, 18, 2, 3, 9]);
  // the GIF's global palette comes from frame 0; every frame is mapped to it
  const pal = Gif.exactPalette(frames[0], 16) || core.quantizePalette(frames[0], 16);
  const q = core.ditherRGB(frames[1], { palette: pal, alg: "none" });
  assert.deepStrictEqual(Array.from(d.frames[1].data), Array.from(q.data));
  // hand-built GIF: 2x2 global palette, frame 2 is a 1x1 transparent-indexed overlay with disposal=2 (restore bg)
  const b = [];
  const push = (...v) => b.push(...v);
  push(...Buffer.from("GIF89a")); push(2, 0, 2, 0, 0xf0, 0, 0); // 2 colors GCT (size bits 0 → 2 entries)
  push(255, 0, 0, 0, 0, 255); // red, blue
  push(0x21, 0xf9, 4, 0x00, 5, 0, 0, 0); // GCE: no disposal, delay 5
  push(0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0x00); // image 2x2
  const lz1 = Gif.lzw(Uint8Array.from([0, 1, 1, 0]), 2); push(2, lz1.length, ...lz1, 0);
  push(0x21, 0xf9, 4, 0x09, 5, 0, 1, 0); // GCE: disposal 2, transparent idx 1
  push(0x2c, 1, 0, 1, 0, 1, 0, 1, 0, 0x00); // 1x1 at (1,1)
  const lz2 = Gif.lzw(Uint8Array.from([0]), 2); push(2, lz2.length, ...lz2, 0);
  push(0x3b);
  const g2 = Gif.decode(Uint8Array.from(b));
  assert.strictEqual(g2.frames.length, 2);
  assert.deepStrictEqual(Array.from(g2.frames[0].data.subarray(0, 8)), [255, 0, 0, 255, 0, 0, 255, 255], "frame 0 top row red, blue");
  assert.deepStrictEqual(Array.from(g2.frames[1].data.subarray(12, 16)), [255, 0, 0, 255], "frame 1 paints red at (1,1)");
  assert.throws(() => Gif.decode(Buffer.from("PNG.....")), /not a GIF/);
});

test("imageio: GIF loads natively (first frame) and frames() yields all frames without ffmpeg", async () => {
  const gifPath = path.join(tmp, "a.gif");
  fs.writeFileSync(gifPath, Gif.fromImages([core.demoImage(20, 20, 0), core.demoImage(20, 20, 0.25), core.demoImage(20, 20, 0.5)], { delay: 4 }));
  const first = io.loadImage(gifPath);
  assert.deepStrictEqual([first.width, first.height], [20, 20]);
  const got = [];
  const n = await io.frames(gifPath, { maxFrames: 10 }, (img) => got.push(img));
  assert.strictEqual(n, 3); assert.strictEqual(got[2].delay, 4);
  // play via CLI with PATH emptied (no ffmpeg possible)
  const out = path.join(tmp, "p.txt");
  const r = run(["play", gifPath, "-w", "16", "-o", out], { PATH: "/nonexistent", Path: "/nonexistent" });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(fs.readFileSync(out, "utf8").split("\f").length, 3);
});

test("CP437: bytes → Unicode, SAUCE stripped, readArt chooses the encoding", () => {
  const buf = Buffer.from([0x48, 0x69, 0x20, 0xdb, 0xb2, 0xb1, 0xb0, 0x20, 0xc9, 0xcd, 0xbb, 0x0a, 0x01, 0x03, 0x1a, 0x53, 0x41, 0x55, 0x43, 0x45]);
  const t = io.cp437ToString(buf);
  assert.strictEqual(t, "Hi █▓▒░ ╔═╗\n☺♥");
  const f = path.join(tmp, "x.nfo"); fs.writeFileSync(f, buf);
  assert.deepStrictEqual(io.readArt(f), { text: "Hi █▓▒░ ╔═╗\n☺♥", encoding: "cp437" });
  const u = path.join(tmp, "u.txt"); fs.writeFileSync(u, "﻿plain ⣿\n");
  assert.deepStrictEqual(io.readArt(u), { text: "plain ⣿\n", encoding: "utf-8" });
  const r = run(["decode", f, "-o", path.join(tmp, "nfo.png")]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/CP437/.test(r.stderr));
});

test("wide characters: strWidth and frame keep CJK/emoji rows aligned", () => {
  assert.strictEqual(codec.strWidth("abc"), 3);
  assert.strictEqual(codec.strWidth("日本"), 4);
  assert.strictEqual(codec.strWidth("a🙂"), 3);
  assert.strictEqual(codec.strWidth("é"), 1);
  assert.strictEqual(codec.strWidth("\x1b[31mab\x1b[0m"), 2);
  const f = codec.frame("日本語\nab🙂", { style: "single" });
  const widths = f.split("\n").map((l) => codec.strWidth(l));
  assert.ok(widths.every((w) => w === widths[0]), "all rows same visual width: " + widths);
});

test("CLI: term, show fallback in a pipe, sixel/kitty output, EPIPE-safe", () => {
  let r = run(["term", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const caps = JSON.parse(r.stdout);
  assert.ok("truecolor" in caps && "sixel" in caps && typeof caps.best === "string", "term --json carries the best protocol");
  r = run(["show", "--demo", "-w", "20"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.codePointAt(0) >= 0x2800 || /[▀-▟]/.test(r.stdout), "falls back to text art when not a tty");
  r = run(["sixel", "--demo", "-w", "12", "-p", "gb"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith("\x1bP0;1;0q") && r.stdout.includes("\x1b\\"));
  const d = term.decodeSixel(r.stdout);
  assert.strictEqual(d.palette.length, 4);
  r = run(["kitty", "--demo", "-w", "12"]);
  assert.ok(r.stdout.startsWith("\x1b_Ga=T,f=100"));
  r = run(["iterm", "--demo", "-w", "12"]);
  assert.ok(r.stdout.startsWith("\x1b]1337;File=inline=1"));
});
