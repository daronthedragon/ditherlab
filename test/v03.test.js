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
const mcp = require("../src/mcp.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab3-"));

// Minimal GIF LZW decoder to verify the encoder's bitstream.
function lzwDecode(bytes, minCodeSize, expectLen) {
  const CLEAR = 1 << minCodeSize, EOI = CLEAR + 1;
  let codeSize, dict, prev, acc = 0, nbits = 0, pos = 0;
  const out = [];
  const reset = () => { dict = []; for (let i = 0; i < CLEAR; i++) dict.push([i]); dict.push(null, null); codeSize = minCodeSize + 1; prev = null; };
  reset();
  while (out.length < expectLen) {
    while (nbits < codeSize && pos < bytes.length) { acc |= bytes[pos++] << nbits; nbits += 8; }
    const code = acc & ((1 << codeSize) - 1); acc >>>= codeSize; nbits -= codeSize;
    if (code === CLEAR) { reset(); continue; }
    if (code === EOI) break;
    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = prev.concat([prev[0]]);
    else throw new Error("bad code " + code);
    for (const v of entry) out.push(v);
    if (prev) dict.push(prev.concat([entry[0]]));
    prev = entry;
    if (dict.length === (1 << codeSize) && codeSize < 12) codeSize++;
  }
  return out;
}

test("GIF LZW round-trips through a reference decoder, incl. the 4096 reset", () => {
  const n = 5000, idx = new Uint8Array(n);
  for (let i = 0; i < n; i++) idx[i] = (i * 7 + ((i / 13) | 0)) % 5;
  assert.deepStrictEqual(lzwDecode(Gif.lzw(idx, 3), 3, n), Array.from(idx));
  const big = new Uint8Array(20000);
  for (let i = 0; i < big.length; i++) big[i] = i % 97 < 50 ? 1 : (i * 31) % 4;
  assert.deepStrictEqual(lzwDecode(Gif.lzw(big, 2), 2, big.length), Array.from(big));
});

test("GIF container: header, loop extension, two frames, trailer", () => {
  const gif = Gif.fromImages([core.demoImage(24, 24), core.demoImage(24, 24, 0.5)], { delay: 8, maxColors: 16 });
  assert.strictEqual(String.fromCharCode(...gif.subarray(0, 6)), "GIF89a");
  assert.strictEqual(gif[6] | (gif[7] << 8), 24);
  assert.ok(Buffer.from(gif).includes(Buffer.from("NETSCAPE2.0")));
  assert.strictEqual(gif[gif.length - 1], 0x3b);
  let descriptors = 0;
  for (let i = 0; i < gif.length - 10; i++)
    if (gif[i] === 0x2c && gif[i + 1] === 0 && gif[i + 2] === 0 && gif[i + 3] === 0 && gif[i + 4] === 0 && gif[i + 5] === 24 && gif[i + 6] === 0) descriptors++;
  assert.strictEqual(descriptors, 2);
});

test("3D renderer: torus has a hole, sphere is lit, every shape renders", () => {
  const g = core.toGray(core.render3d({ shape: "torus", width: 80, height: 80, rx: Math.PI / 2 })); // ring facing the camera
  assert.ok(g.data[40 * 80 + 40] < 0.05, "torus centre is background");
  assert.ok(g.data[12 * 80 + 40] > 0.1, "torus ring is lit");
  assert.ok(g.data.reduce((a, b) => a + b, 0) / g.data.length > 0.05, "torus is lit");
  const s = core.toGray(core.render3d({ shape: "sphere", width: 80, height: 80 }));
  assert.ok(s.data[40 * 80 + 40] > 0.02 && s.data[2 * 80 + 2] < 0.01);
  for (const shape of core.SHAPES) assert.strictEqual(core.render3d({ shape, width: 24, height: 24 }).data.length, 24 * 24 * 4);
});

test("shape mode follows edges and honors a restricted charset", () => {
  const art = codec.render(core.demoImage(240, 240), { mode: "shape", width: 48 });
  assert.ok(/[()\/\\<>^]/.test(art), "has stroke glyphs");
  assert.ok(!/[A-Z]/.test(art), "no letters by default");
  const restricted = codec.render(core.demoImage(120, 120), { mode: "shape", width: 30, charset: " .*#" });
  assert.ok(/^[ .*#\n]+$/.test(restricted), "only the allowed glyphs");
});

test("colored braille, frame, and rasterize", () => {
  const art = codec.render(core.demoImage(100, 100), { mode: "braille", width: 20, color: true });
  assert.ok(/\x1b\[38;2;/.test(art) && codec.detectKind(art) === "ansi");
  const framed = codec.frame("ab\ncd", { style: "round", title: "t" });
  const rows = framed.split("\n");
  assert.strictEqual(rows.length, 4);
  assert.ok(rows[0].startsWith("╭") && rows[0].includes(" t ") && rows[3].startsWith("╰"));
  assert.strictEqual([...rows[1]].length, [...rows[0]].length);
  const img = codec.rasterize("█ \n ⣿", { scale: 1 });
  assert.strictEqual(img.width, 12);
  assert.strictEqual(img.height, 24);
  assert.strictEqual(img.data[0], 232);          // top-left lit (█)
  assert.strictEqual(img.data[6 * 4], 0);         // top-right empty
});

test("themes resolve config < theme < explicit; save/remove round-trip", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dl-home-"));
  const prev = process.env.DITHERLAB_HOME;
  process.env.DITHERLAB_HOME = home;
  delete require.cache[require.resolve("../src/themes.js")];
  const th = require("../src/themes.js");
  try {
    assert.ok(th.all().length >= 10);
    const r = th.resolveOptions({ width: 33 }, "retro-gb");
    assert.deepStrictEqual([r.mode, r.palette, r.width], ["ansi", "gb", 33]);
    fs.writeFileSync(path.join(home, "config.json"), JSON.stringify({ defaults: { width: 72, mode: "ascii" } }));
    assert.strictEqual(th.resolveOptions({}, undefined).width, 72);
    th.save({ name: "t-test", description: "x", settings: { mode: "shape", width: 50 } });
    assert.strictEqual(th.get("t-test").source, "user");
    assert.strictEqual(th.resolveOptions({}, "t-test").width, 50);
    th.remove("t-test");
    assert.throws(() => th.get("t-test"));
  } finally {
    if (prev === undefined) delete process.env.DITHERLAB_HOME; else process.env.DITHERLAB_HOME = prev;
    delete require.cache[require.resolve("../src/themes.js")];
  }
});

test("MCP handler: initialize, tools/list, tools/call, errors", () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try {
    mcp.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    mcp.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    mcp.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "banner", arguments: { text: "OK", frame: "ascii" } } });
    mcp.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope", arguments: {} } });
    mcp.handle({ jsonrpc: "2.0", id: 5, method: "bogus" });
  } finally { process.stdout.write = orig; }
  const msgs = out.map((l) => JSON.parse(l));
  assert.strictEqual(msgs[0].result.serverInfo.name, "ditherlab");
  assert.ok(msgs[1].result.tools.length >= 9);
  assert.ok(msgs[2].result.content[0].text.startsWith("+"));
  assert.strictEqual(msgs[3].result.isError, true);
  assert.strictEqual(msgs[4].error.code, -32601);
});

test("CLI: 3d, play --demo → gif, render → png, --theme, --json, --frame", () => {
  const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 90000 });
  let r = run(["3d", "box", "--rx", "0.6", "-w", "30", "--mode", "shape", "--frame", "round", "--title", "b"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith("╭") && r.stdout.includes(" b "));
  const gif = path.join(tmp, "spin.gif");
  r = run(["play", "--demo", "--frames", "4", "-w", "24", "-o", gif]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(fs.readFileSync(gif).toString("latin1", 0, 6), "GIF89a");
  const artFile = path.join(tmp, "art.txt"), png = path.join(tmp, "art.png");
  fs.writeFileSync(artFile, "##\n..\n");
  r = run(["render", artFile, "-o", png, "--scale", "1"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(io.loadImage(png).width, 16); // 2 chars × 8 px (mono 8x16 atlas is the render default)
  r = run(["render", artFile, "-o", png, "--scale", "1", "--font", "bitmap"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(io.loadImage(png).width, 12); // --font bitmap keeps the 6x12 cell
  r = run(["demo", "ascii", "--theme", "readme", "--json"]);
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.cols, 72);
  assert.strictEqual(j.mode, "ascii");
  r = run(["themes"]);
  assert.ok(r.stdout.includes("sketch (shipped)"));
});
