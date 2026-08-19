"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const zlib = require("zlib");
const { spawnSync } = require("child_process");

const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const io = require("../src/imageio.js");
const Figlet = require("../src/figlet.js");
Figlet.registerAll(require("../src/figfonts.js"));
const Diagram = require("../src/diagram.js");
const Lint = require("../src/lint.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab9-"));
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, input });
const norm = (s) => String(s).replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").replace(/\n+$/, "").replace(/^\n+/, "");

test("figlet: 15 bundled fonts match figlet/pyfiglet output (75 golden renders), wrapping and centering included", () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "figlet.json"), "utf8"));
  let n = 0;
  for (const f of Object.keys(fx)) {
    if (f.startsWith("_")) continue;
    for (const [s, ref] of Object.entries(fx[f])) { assert.strictEqual(norm(Figlet.render(s, Figlet.font(f), { trim: false, keepTrailing: true })), norm(ref), f + " / " + s); n++; }
  }
  assert.strictEqual(n, 75);
  assert.strictEqual(norm(Figlet.render("The quick brown fox jumps over the lazy dog", Figlet.font("standard"), { width: 40, trim: false, keepTrailing: true })), norm(fx._wrap["standard@40"]), "word wrap at 40 like figlet -w 40");
  assert.strictEqual(norm(Figlet.render("mid", Figlet.font("small"), { width: 60, justify: "center", trim: false, keepTrailing: true })), norm(fx._center["small@60"]), "centering like figlet -c");
  assert.strictEqual(Figlet.names().length, 15);
  // the classic
  assert.strictEqual(Figlet.render("Hello", Figlet.font("standard")), " _   _      _ _\n| | | | ___| | | ___\n| |_| |/ _ \\ | |/ _ \\\n|  _  |  __/ | | (_) |\n|_| |_|\\___|_|_|\\___/");
});

test("figlet: parser handles code-tagged glyphs, hardblanks, endmark-drawn glyphs, layout fallbacks, RTL, zipped fonts", () => {
  // a tiny hand-written font: height 2, hardblank $, old layout 0 (kerning), one code-tagged glyph (0xE9 é)
  const mini = ["flf2a$ 2 2 6 0 1", "tiny test font",
    ...Array.from({ length: 95 }, (_, i) => { const ch = String.fromCharCode(32 + i); return ch === " " ? "$@\n$@@" : ch + ch + "@\n" + ch + "_@@"; }),
    ...Array.from({ length: 7 }, () => "??@\n??@@"),
    "0xE9  e-acute", "e'@\ne'@@"].join("\n");
  const f = Figlet.parse(mini, "mini");
  assert.strictEqual(f.height, 2); assert.strictEqual(f.smushMode, Figlet.SM.KERN); assert.strictEqual(f.chars.get(0xe9)[0], "e'");
  assert.strictEqual(Figlet.render("a b", f), "aa bb\na_ b_");                    // hardblank → space, kerning keeps a gap
  assert.strictEqual(Figlet.render("aé", f), "aae'\na_e'");                       // code-tagged glyph
  assert.strictEqual(Figlet.render("a世b", f), "aabb\na_b_");                 // unknown glyph skipped
  // endmark-drawn glyph survives (term font draws '@' as '@@@')
  assert.strictEqual(Figlet.render("@", Figlet.font("term")), "@");
  // old layout with the hardblank bit set still derives rules 1-5 only (figlet/pyfiglet behaviour)
  const g = Figlet.parse("flf2a$ 1 1 3 32 0\n" + Array.from({ length: 102 }, () => "x@@").join("\n"), "old");
  assert.strictEqual(g.smushMode, Figlet.SM.SMUSH);
  // full layout present → used verbatim
  const h = Figlet.parse("flf2a$ 1 1 3 -1 0 0 191\n" + Array.from({ length: 102 }, () => "x@@").join("\n"), "full");
  assert.strictEqual(h.smushMode, 191);
  // right-to-left: glyphs are prepended
  const rtl = Figlet.parse("flf2a$ 1 1 3 -1 0 1\n" + Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i) + "@@").join("\n") + "\n" + Array.from({ length: 7 }, () => "?@@").join("\n"), "rtl");
  assert.strictEqual(Figlet.render("abc", rtl), "cba");
  // zipped font (the figlet convention): a zip whose first entry is the .flf
  const flf = Buffer.from(Figlet.serialize(Figlet.font("mini"), []));
  const deflated = zlib.deflateRawSync(flf);
  const name = Buffer.from("mini.flf");
  const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(deflated.length, 18); head.writeUInt32LE(flf.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
  const zipped = Buffer.concat([head, name, deflated]);
  const fz = Figlet.fromBytes(zipped, "mini.zip");
  assert.strictEqual(Figlet.render("Hi", fz), Figlet.render("Hi", Figlet.font("mini")));
  assert.throws(() => Figlet.parse("not a font"), /not a FIGfont/);
  assert.throws(() => Figlet.font("nope"), /unknown FIGlet font/);
});

const FLOW = "graph TD\n  A[Start] --> B{Logged in?}\n  B -->|yes| C[Dashboard]\n  B -- no --> D[Login<br>form]\n  D --> E[Submit]\n  E --> B\n  C --> F((Done))\n  A -.-> F\n  G[Fetch] & H[Parse] ==> I([Render]) %% comment\n  I --> F";

test("diagram: Mermaid subset parses nodes, shapes, labels, edge kinds, chains, & groups; plain a -> b sugar", () => {
  const g = Diagram.parse(FLOW);
  assert.strictEqual(g.direction, "TB");
  assert.deepStrictEqual(g.order, ["A", "B", "C", "D", "E", "F", "G", "H", "I"]);
  assert.strictEqual(g.nodes.get("B").shape, "diamond"); assert.strictEqual(g.nodes.get("F").shape, "round"); assert.strictEqual(g.nodes.get("I").shape, "stadium");
  assert.strictEqual(g.nodes.get("D").label, "Login\nform");
  const e = (a, b) => g.edges.find((x) => x.from === a && x.to === b);
  assert.strictEqual(e("B", "C").label, "yes"); assert.strictEqual(e("B", "D").label, "no");
  assert.strictEqual(e("A", "F").variant, "dotted"); assert.strictEqual(e("G", "I").variant, "thick"); assert.ok(e("H", "I"));
  assert.strictEqual(g.edges.length, 10);
  const d = Diagram.parse("dir: LR\nstart -> check: go\ncheck -> done\nfin: The End\ndone <-> fin\na => b\nx -- y");
  assert.strictEqual(d.direction, "LR");
  assert.strictEqual(d.edges[0].label, "go"); assert.strictEqual(d.nodes.get("fin").label, "The End");
  const bi = d.edges.find((x) => x.from === "done"); assert.ok(bi.headStart && bi.headEnd);
  assert.strictEqual(d.edges.find((x) => x.from === "a").variant, "thick");
  assert.strictEqual(d.edges.find((x) => x.from === "x").headEnd, false);
  const m = Diagram.parse("flowchart LR; A[\"quoted label\"] --> B; B --> C & D; click A href; style A fill:#f9f;");
  assert.strictEqual(m.nodes.get("A").label, "quoted label"); assert.strictEqual(m.edges.length, 3);
});

function boxes(lay) { return Array.from(lay.vnodes.values()).filter((v) => v.real).map((v) => { const x = lay.horizontal ? v.u0 : v.v0, y = lay.horizontal ? v.v0 : v.u0; return { id: v.id, x, y, w: v.w, h: v.h }; }); }

test("diagram: layout invariants across styles and directions — no box overlaps, every label present, arrowheads, lint-clean junctions", () => {
  const graphs = [FLOW, "a -> b\nb -> c\nc -> a\na -> c", "graph LR\n A[Start] -->|go| B[Work]\n B -->|done| C[End]\n C --> A", "lonely", "x --> y & z --> w", "graph BT\n A --> B --> C\n A --> C"];
  for (const src of graphs) for (const dir of ["TB", "LR", "BT", "RL"]) for (const style of ["single", "rounded", "double", "heavy", "ascii"]) {
    const g = Diagram.parse(src);
    const lay = Diagram.layout(g, { direction: dir });
    const bs = boxes(lay);
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!overlap, "boxes overlap: " + a.id + " / " + b.id + " in " + dir + " " + JSON.stringify(src.slice(0, 20)));
    }
    const out = Diagram.render(g, { style, direction: dir });
    for (const n of g.nodes.values()) for (const line of String(n.label).split("\n")) assert.ok(out.includes(line), "label missing: " + line + " (" + dir + "/" + style + ")");
    const s = Diagram.STYLES[style];
    const heads = (out.match(new RegExp("[" + [s.au, s.ad, s.al, s.ar].map((c) => c.replace(/[\^\[\]\\]/g, "\\$&")).join("") + "]", "g")) || []).length;
    const headed = g.edges.filter((e) => e.from !== e.to && (e.headEnd || e.headStart));
    const targets = new Set(headed.map((e) => (e.headEnd ? e.to : e.from)));
    assert.ok(heads >= Math.min(targets.size, headed.length), "arrowheads " + heads + " < targets " + targets.size + " (" + dir + "/" + style + ")");
    if (style === "ascii") assert.ok(/^[\x00-\x7f]*$/.test(out), "ascii style emitted non-ASCII");
    else {
      const rep = Lint.lint(out);
      const bad = rep.issues.filter((i) => i.code === "junction" || i.code === "dangling");
      assert.deepStrictEqual(bad, [], "renderer produced unconnected junctions in " + dir + "/" + style + "\n" + out);
    }
  }
  // tiny golden
  assert.strictEqual(Diagram.render("a -> b"), "┌───┐\n│ a │\n└───┘\n  ▼\n┌───┐\n│ b │\n└───┘");
  // ascii → unicode conversion reproduces the box-drawing render of the same chart
  const g = Diagram.parse("graph TD\n A[Start] --> B{Decide?}\n B -->|yes| C[Do X]\n B -->|no| D[Do Y]\n C --> E\n D --> E");
  assert.strictEqual(Lint.toUnicode(Diagram.render(g, { style: "ascii" })), Diagram.render(g, { style: "single" }));
  assert.throws(() => Diagram.render(""), /no nodes/);
});

test("table / tree / box: inputs, alignment, wide characters, styles", () => {
  const md = Diagram.table("| Mode | px | Color |\n|---|---:|:-:|\n| braille | 8 | no |\n| 日本語 | 32 | fg+bg |");
  const rows = md.split("\n");
  assert.ok(rows.every((r) => Diagram.strWidth(r) === Diagram.strWidth(rows[0])), "all rows same visual width");
  assert.ok(rows[1].includes("│ Mode    │ px │ Color │") && rows[2].includes("┼"));
  assert.ok(rows[3].includes("│  8 │") && rows[3].includes("│  no   │"), "right/center alignment from the markdown alignment row: " + rows[3]);
  const csv = Diagram.table('name,qty,"note, quoted"\nwidget,3,"a ""b"""\ngadget,12,x', { style: "rounded", title: "Order" });
  assert.ok(csv.startsWith("╭") && csv.includes("│ Order") && csv.includes('│ a "b"'));
  assert.ok(/│\s+3 │/.test(csv) && /│\s+12 │/.test(csv), "numeric column right-aligned");
  const json = Diagram.table([{ a: 1, b: "x" }, { a: 22, b: "yy" }], { style: "ascii" });
  assert.strictEqual(json.split("\n")[0], "+----+----+");
  assert.strictEqual(Diagram.table("a\tb\n1\t2", { style: "markdown" }), "| a | b |\n|--:|--:|\n| 1 | 2 |");
  assert.ok(Diagram.table("a,b\n1,2", { style: "minimal" }).split("\n")[1].startsWith("───"));
  const wrapped = Diagram.table("text\nthe quick brown fox jumps", { maxWidth: 10 });
  assert.ok(wrapped.split("\n").length >= 6 && wrapped.split("\n").every((r) => Diagram.strWidth(r) === Diagram.strWidth(wrapped.split("\n")[0])));
  assert.strictEqual(Diagram.tree("src\n  core.js\n  web\n    app.js\ntest"), ".\n├── src\n│   ├── core.js\n│   └── web\n│       └── app.js\n└── test");
  assert.strictEqual(Diagram.tree({ name: "root", children: [{ name: "a", children: [{ name: "a1", children: [] }] }, { name: "b", children: [] }] }, { style: "ascii" }), "root\n|-- a\n|   `-- a1\n`-- b");
  assert.strictEqual(Diagram.tree('{"pkg":{"name":"ditherlab","scripts":{"test":"node --test"}}}'), "pkg\n├── name: ditherlab\n└── scripts\n    └── test: node --test");
  const box = Diagram.box("hello\n日本語", { title: "t", style: "double", align: "center" });
  const bl = box.split("\n");
  assert.ok(bl[0].startsWith("╔═ t ═") && bl.every((r) => Diagram.strWidth(r) === Diagram.strWidth(bl[0])));
  assert.strictEqual(Diagram.box("pill", { shape: "stadium", style: "ascii" }), ".------.\n( pill )\n'------'");
  assert.ok(Diagram.box("q", { shape: "diamond" }).includes("< q >"));
});

test("lint: detects tabs, BOM, CRLF, wide, zero-width, broken frames, junction/dangling; fix clears and is idempotent; ascii ⇄ unicode", () => {
  const bad = "﻿┌──────┐\t\r\n│ hello  │  \r\n├──────\r\n│ 日本​ │\r\n└─────┘\r\n";
  const r = Lint.lint(bad);
  const codes = new Set(r.issues.map((i) => i.code));
  for (const c of ["bom", "crlf", "tab", "wide", "zero-width", "dangling", "trailing-space"]) assert.ok(codes.has(c), "missing " + c + ": " + [...codes]);
  assert.ok(r.counts.error >= 1 && r.cols >= 8);
  const f = Lint.fix(bad, { pad: true, junctions: true });
  assert.ok(f.applied.length >= 4 && !/\t|\r|﻿|​/.test(f.text));
  const f2 = Lint.fix(f.text, { pad: true, junctions: true });
  assert.strictEqual(f2.text, f.text, "fix is idempotent");
  // a clean frame lints clean; a frame with a mis-joined side is flagged and repaired by --junctions
  assert.strictEqual(Lint.lint("┌──┐\n│ab│\n└──┘").counts.warning + Lint.lint("┌──┐\n│ab│\n└──┘").counts.error, 0);
  const mis = "┌──┐\n│ab│\n│──┤\n│cd│\n└──┘"; // left side should be ├
  const mr = Lint.lint(mis);
  assert.ok(mr.issues.some((i) => i.code === "junction" && i.suggest.includes("├")), JSON.stringify(mr.issues));
  assert.strictEqual(Lint.fix(mis, { junctions: true }).text, "┌──┐\n│ab│\n├──┤\n│cd│\n└──┘\n");
  // perpendicular contact is not an error (line touching a border)
  assert.strictEqual(Lint.lint("──│\n").issues.filter((i) => i.code === "junction").length, 0);
  assert.strictEqual(Lint.lint("│\n─").issues.filter((i) => i.code === "junction").length, 0);
  // conversions
  assert.strictEqual(Lint.toUnicode("+---+\n| a |\n+-+-+\n  v"), "┌───┐\n│ a │\n└─┬─┘\n  ▼");
  assert.strictEqual(Lint.toUnicode(".--.\n|ab|\n'--'"), "╭──╮\n│ab│\n╰──╯");
  assert.strictEqual(Lint.toAscii("╔══╗ ▲ ◀ ░▒▓█ —"), "+==+ ^ < .+%# -".replace("+==+", "+--+"));
  assert.strictEqual(Lint.toAscii("a—b…"), "a-b...");
  // padded block is reported as padded, not as trailing whitespace
  const padded = Lint.lint("ab  \ncd  \n");
  assert.ok(padded.issues.some((i) => i.code === "padded") && !padded.issues.some((i) => i.code === "trailing-space"));
});

test("core: linear-light and OKLab dithering — mid-gray lands at its true luminance, levels stay sRGB-spaced, palettes map perceptually", () => {
  const w = 64, h = 64;
  const gray = { data: new Float32Array(w * h).fill(0.5), width: w, height: h };
  const mean = (r) => Array.from(r.data).reduce((s, v) => s + v, 0) / r.data.length;
  for (const alg of ["floyd-steinberg", "bluenoise", "random", "bayer8"]) {
    const a = core.ditherGray(gray, { alg }), b = core.ditherGray(gray, { alg, linear: true });
    assert.ok(Math.abs(mean(a) - 0.5) < 0.03, alg + " srgb mean " + mean(a));
    assert.ok(Math.abs(mean(b) - core.srgbToLinear(0.5)) < 0.035, alg + " linear mean " + mean(b) + " vs " + core.srgbToLinear(0.5));
  }
  const lv = core.ditherGray(gray, { alg: "floyd-steinberg", linear: true, levels: 4 });
  const set = new Set(Array.from(lv.data).map((v) => +v.toFixed(3)));
  for (const v of set) assert.ok([0, 0.333, 0.667, 1].includes(v), "linear multi-level output must use the sRGB-spaced levels, got " + v);
  const img = { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  const white = (space) => { const r = core.ditherRGB(img, { palette: "bw", alg: "floyd-steinberg", space }); let n = 0; for (let i = 0; i < w * h; i++) n += r.indices[i]; return n / (w * h); };
  assert.ok(Math.abs(white("srgb") - 0.5) < 0.03 && Math.abs(white("linear") - 0.216) < 0.03 && Math.abs(white("oklab") - 0.216) < 0.04, [white("srgb"), white("linear"), white("oklab")].join(" "));
  // oklab nearest: a dark desaturated blue is closer to gray than to pure blue perceptually
  const px = { data: new Uint8ClampedArray([40, 40, 70, 255]), width: 1, height: 1 };
  const pick = core.ditherRGB(px, { palette: ["#404040", "#0000ff"], alg: "none", space: "oklab" });
  assert.deepStrictEqual(Array.from(pick.data.subarray(0, 3)), [64, 64, 64]);
  assert.ok(Math.abs(core.linearToSrgb(core.srgbToLinear(0.3)) - 0.3) < 1e-6);
  const lab = core.oklab(1, 1, 1); assert.ok(Math.abs(lab[0] - 1) < 1e-3 && Math.abs(lab[1]) < 1e-3 && Math.abs(lab[2]) < 1e-3);
  // the render pipeline accepts the flags
  const art = codec.render(core.demoImage(64, 64), { mode: "braille", width: 32, linear: true });
  assert.ok(art.length > 100);
  const ansi = codec.render(core.demoImage(64, 64), { mode: "ansi", width: 32, palette: "gb", oklab: true });
  assert.ok(/\x1b\[/.test(ansi));
});

test("rasterizer: box-drawing, arrows and diagonals are drawn procedurally (crisp at any cell size); diagrams render to PNG", () => {
  const CW = 8, CH = 16;
  const mask = new Uint8Array(CW * CH);
  const on = (ch) => { mask.fill(0); assert.ok(codec.boxGlyphMask(ch, CW, CH, mask), ch); let n = 0; for (const v of mask) n += v; return n; };
  const at = (x, y) => mask[y * CW + x];
  on("┼"); assert.ok(at(4, 8) && at(4, 0) && at(4, 15) && at(0, 8) && at(7, 8), "cross reaches all four edges");
  on("─"); assert.ok(at(0, 8) && at(7, 8) && !at(4, 0), "horizontal spans the width only");
  on("│"); assert.ok(at(4, 0) && at(4, 15) && !at(0, 8));
  on("┌"); assert.ok(at(7, 8) && at(4, 15) && !at(0, 8) && !at(4, 0), "corner: right and down arms only");
  assert.ok(on("━") > on("─"), "heavy is thicker than light");
  const G = Math.max(1, Math.round(Math.min(CW, CH) / 5));
  on("═"); assert.ok(at(0, 8 - G) && at(0, 8 + G) && !at(0, 8), "double = two lines with a gap");
  on("╔"); assert.ok(at(7, 8 - G) && at(7, 8 + G) && at(4 - G, 15) && at(4 + G, 15) && !at(0, 8), "double corner: outer + inner lines");
  on("╭"); assert.ok(at(7, 8) && at(4, 15) && !at(4, 8), "rounded corner leaves the centre empty");
  assert.ok(on("▲") > 10 && on("▶") > 10 && on("╱") >= CH && on("╳") >= 2 * CH - 2);
  on("╌"); assert.ok(on("╌") < on("─"), "dashed has gaps");
  mask.fill(0); assert.strictEqual(codec.boxGlyphMask("A", CW, CH, mask), false);
  const img = codec.rasterize(Diagram.render("a -> b", { style: "double" }), { scale: 1, font: "mono" });
  assert.deepStrictEqual([img.width, img.height], [5 * 8, 7 * 16]);
  const png = io.encodePNG(img); const back = io.decodePNG(png);
  assert.strictEqual(back.width, 40);
});

test("CLI: figlet, diagram, table, tree, box, lint (exit codes, --fix, --unicode), text --font <figlet>, --json, PNG out", () => {
  let r = run(["figlet", "Hi", "-f", "small"]); assert.strictEqual(r.status, 0, r.stderr); assert.strictEqual(r.stdout, Figlet.render("Hi", Figlet.font("small")) + "\n");
  r = run(["figlet", "--list"]); assert.ok(r.stdout.includes("standard") && r.stdout.split("\n").filter(Boolean).length === 15);
  r = run(["text", "Hi there", "--font", "slant"]); assert.strictEqual(r.stdout.trim().split("\n").length, 5);
  const flf = path.join(tmp, "my.flf"); fs.writeFileSync(flf, Figlet.serialize(Figlet.font("mini"), []));
  r = run(["figlet", "ok", "-f", flf]); assert.strictEqual(r.status, 0, r.stderr); assert.strictEqual(r.stdout, Figlet.render("ok", Figlet.font("mini")) + "\n");
  const mmd = path.join(tmp, "flow.mmd"); fs.writeFileSync(mmd, FLOW);
  r = run(["diagram", mmd, "--style", "ascii"]); assert.strictEqual(r.status, 0, r.stderr); assert.ok(/^[\x00-\x7f]*$/.test(r.stdout) && r.stdout.includes("Dashboard"));
  r = run(["diagram", "a -> b: go; b -> c", "--dir", "LR", "--json"]); const j = JSON.parse(r.stdout); assert.ok(j.text.includes("▶") && j.kind === "diagram" && j.cols > 10);
  r = run(["diagram", "-"], "x --> y"); assert.ok(r.stdout.includes("│ x │"));
  r = run(["diagram", mmd, "-o", path.join(tmp, "flow.png")]); assert.strictEqual(r.status, 0, r.stderr); assert.ok(io.loadImage(path.join(tmp, "flow.png")).width > 100);
  r = run(["table", "-", "--style", "double"], "name,qty\nwidget,3\n"); assert.ok(r.stdout.startsWith("╔") && /║\s+3 ║/.test(r.stdout));
  r = run(["tree", path.join(__dirname, "..", "src"), "--depth", "1"]); assert.ok(r.stdout.startsWith("src/") && r.stdout.includes("├── diagram.js"));
  r = run(["tree", "-", "--style", "ascii"], "a\n  b\n"); assert.strictEqual(r.stdout, "a\n`-- b\n");
  r = run(["box", "hi", "--title", "t", "--style", "rounded"]); assert.strictEqual(r.stdout, "╭─ t ─╮\n│ hi  │\n╰─────╯\n");
  const art = path.join(tmp, "bad.txt"); fs.writeFileSync(art, "┌──┐\n│ab\t\n└──┘\n");
  r = run(["lint", art]); assert.strictEqual(r.status, 1, "errors → exit 1"); assert.ok(/tab/.test(r.stdout) && /broken-frame/.test(r.stdout));
  r = run(["lint", art, "--json"]); assert.ok(JSON.parse(r.stdout).counts.error >= 1);
  const fixable = path.join(tmp, "fixable.txt"); fs.writeFileSync(fixable, "﻿┌──┐\r\n│ab│\t\r\n└──┘\r\n");
  const fixed = path.join(tmp, "fixed.txt");
  r = run(["lint", fixable, "--fix", "--pad", "-o", fixed]); assert.strictEqual(r.status, 0, r.stderr); assert.ok(/removed BOM/.test(r.stderr) && /tabs/.test(r.stderr));
  r = run(["lint", fixed]); assert.strictEqual(r.status, 0, "fixed art lints clean:\n" + r.stdout);
  r = run(["lint", "-", "--unicode"], "+--+\n|ab|\n+--+\n"); assert.strictEqual(r.stdout, "┌──┐\n│ab│\n└──┘\n");
  r = run(["lint", "-", "--ascii"], "┌──┐\n│ab│\n└──┘\n"); assert.strictEqual(r.stdout, "+--+\n|ab|\n+--+\n");
  r = run(["lint", "-", "--strict"], "ab  \ncd\n"); assert.strictEqual(r.status, 0, "infos alone do not fail --strict");
  r = run(["braille", "--demo", "-w", "20", "--linear"]); assert.strictEqual(r.status, 0, r.stderr);
  r = run(["ansi", "--demo", "-w", "20", "-p", "gb", "--oklab"]); assert.strictEqual(r.status, 0, r.stderr);
});

test("MCP: figlet / diagram / table / tree / box / lint_art tools and the figlet-fonts resource", async () => {
  const { spawn } = require("child_process");
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "mcp.js")]);
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; });
  const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "diagram", arguments: { source: "a -> b", style: "ascii" } } });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "figlet", arguments: { text: "Hi", font: "mini" } } });
  send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "lint_art", arguments: { art: "┌──┐\n│ab\n└──┘", fix: true, pad: true } } });
  send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "table", arguments: { data: "a,b\n1,2", style: "markdown" } } });
  send({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "tree", arguments: { data: "a\n  b" } } });
  send({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "box", arguments: { text: "x", style: "ascii" } } });
  send({ jsonrpc: "2.0", id: 8, method: "resources/read", params: { uri: "ditherlab://figlet-fonts" } });
  await new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (buf.split("\n").filter(Boolean).length >= 8 || Date.now() - t0 > 15000) { clearInterval(iv); res(); } }, 50); });
  p.kill();
  const msgs = buf.trim().split("\n").map((l) => JSON.parse(l));
  const byId = Object.fromEntries(msgs.map((m) => [m.id, m]));
  const names = byId[1].result.tools.map((t) => t.name);
  for (const n of ["figlet", "diagram", "table", "tree", "box", "lint_art"]) assert.ok(names.includes(n), n);
  assert.strictEqual(byId[2].result.content[0].text, "+---+\n| a |\n+---+\n  v\n+---+\n| b |\n+---+");
  assert.strictEqual(byId[3].result.content[0].text, Figlet.render("Hi", Figlet.font("mini")));
  assert.ok(byId[4].result.content[1].text.includes("padded rows to 4"));
  assert.strictEqual(byId[5].result.content[0].text, "| a | b |\n|--:|--:|\n| 1 | 2 |");
  assert.strictEqual(byId[6].result.content[0].text, "a\n└── b");
  assert.strictEqual(byId[7].result.content[0].text, "+---+\n| x |\n+---+");
  assert.ok(byId[8].result.contents[0].text.includes("== standard"));
});
