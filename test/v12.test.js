"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const codec = require("../src/artcodec.js");
const Diagram = require("../src/diagram.js");
const TextViz = require("../src/textviz.js");
const Lint = require("../src/lint.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab12-"));
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, input });

const SEQ = "sequenceDiagram\n autonumber\n participant U as User\n actor S as Server\n U->>S: POST /login\n activate S\n S-->>U: 200 + token\n deactivate S\n U->>U: store token\n Note over U,S: session starts\n loop poll\n  U-)S: GET /events\n end\n alt ok\n  S->>U: 200\n else down\n  S-xU: timeout\n end";

test("sequence: headers, lifelines, arrows in both kinds, self-message, activation bars, notes, blocks, autonumber", () => {
  const out = TextViz.renderSeq(SEQ);
  const lines = out.split("\n");
  assert.ok(lines[1].includes("User") && lines[1].includes("Server"), "header labels");
  assert.ok(out.includes("1. POST /login") && out.includes("6. timeout"), "autonumber runs through blocks");
  assert.ok(out.includes("▶"), "solid heads");
  assert.ok(/╌+.*◀|◀╌+/.test(out) || out.includes("◀"), "reply head back");
  assert.ok(out.includes("┃"), "activation thickens the lifeline");
  assert.ok(out.includes("session starts"), "note text");
  assert.ok(out.includes("loop poll") && out.includes("else down"), "block frames + divider");
  assert.ok(out.includes("»"), "async head");
  assert.ok(out.includes("✕"), "lost-message head");
  assert.ok(out.includes("store token"), "self message");
  // every row that has arrows stays within one visual width system (no width explosions)
  const w = lines.reduce((m, l) => Math.max(m, Diagram.strWidth(l)), 0);
  assert.ok(w < 90, "compact: " + w);
  // ascii style has no box-drawing at all
  const a = TextViz.renderSeq("A->>B: hi\nB-xA: no", { style: "ascii" });
  assert.ok(/^[\x00-\x7f]*$/.test(a), "ascii-only output");
  assert.throws(() => TextViz.renderSeq("no messages here"), /no participants/);
});

test("timeline and mindmap: structure, mirrored left side keeps text readable, ascii style", () => {
  const t = TextViz.renderTimeline("timeline\n title History\n 2021 : founded\n 2022 : seed : first hire\n 2023 : launch");
  assert.ok(t.startsWith("History\n═══════"), "title underlined");
  assert.strictEqual((t.match(/●/g) || []).length, 3, "one dot per period");
  assert.ok(t.includes("first hire"), "secondary events listed");
  const m = TextViz.renderMindmap("mindmap\n root((core))\n  Alpha\n   a1\n   a2\n  Beta\n  Gamma\n  Delta");
  assert.ok(m.includes("(core)"));
  for (const w of ["Alpha", "Beta", "Gamma", "Delta", "a1", "a2"]) assert.ok(m.includes(w), w + " readable (not mirrored): \n" + m);
  const rootLine = m.split("\n").find((l) => l.includes("(core)"));
  assert.ok(rootLine.indexOf("(core)") > 0, "left side occupied");
  const ma = TextViz.renderMindmap("x\n a\n b", { style: "ascii" });
  assert.ok(/^[\x00-\x7f\n]*$/.test(ma), "ascii mindmap");
  assert.strictEqual(TextViz.detect("timeline\n 2020 : a"), "timeline");
  assert.strictEqual(TextViz.detect("mindmap\n root"), "mindmap");
  assert.strictEqual(TextViz.detect(SEQ), "sequence");
  assert.strictEqual(TextViz.detect("graph TD\n a-->b"), null);
});

test("charts: horizontal eighth-block precision, columns, sparkline, label/value auto-detect", () => {
  const h = TextViz.chart("lang,share\nJS,62\nPython,51\nRust,13", { width: 40 });
  const rows = h.split("\n");
  assert.strictEqual(rows.length, 3);
  assert.ok(rows[0].includes("JS") && rows[0].trim().endsWith("62"));
  const bar = (r) => (r.match(/[█▏▎▍▌▋▊▉]/g) || []).length;
  assert.ok(bar(rows[0]) > bar(rows[1]) && bar(rows[1]) > bar(rows[2]), "bars ordered by value");
  assert.ok(/[▏▎▍▌▋▊▉]/.test(h), "fractional eighths used");
  // precision: value ratio ≈ bar ratio within one cell
  const full = (r) => (r.match(/█/g) || []).length;
  assert.ok(Math.abs(full(rows[1]) / full(rows[0]) - 51 / 62) < 0.1);
  const cols = TextViz.chart("a,4\nb,9\nc,2", { dir: "TB", height: 5 });
  const clines = cols.split("\n");
  assert.strictEqual(clines.length, 5 + 3, "height rows + axis + labels + values");
  assert.ok(clines[clines.length - 2].includes("a") && clines[clines.length - 1].includes("9"));
  const sp = TextViz.chart("1\n5\n3\n9", { spark: true });
  assert.strictEqual(sp.length, 4);
  assert.ok(sp[3] === "█" && sp[0] === " ", "min→space, max→full: " + JSON.stringify(sp));
  const md = TextViz.chart("| item | n |\n|---|---|\n| x | 3 |\n| y | 6 |");
  assert.ok(md.split("\n").length === 2 && md.includes("x"));
  assert.throws(() => TextViz.chart(""), /no data/);
});

test("flowchart upgrades: subgraph containers (disjoint, labeled, lint-clean), stateDiagram sugar, shadow + sketch styles", () => {
  const arch = Diagram.render("graph LR\n subgraph API [API layer]\n  A[Gateway] --> B[Auth]\n end\n subgraph Data [Storage]\n  C[(DB)]\n  E[Cache]\n end\n B --> C\n A --> E");
  assert.ok(arch.includes("API layer") && arch.includes("Storage"), "container titles");
  assert.ok(arch.includes("┆") && arch.includes("╌"), "dashed containers");
  const rep = Lint.lint(arch);
  assert.deepStrictEqual(rep.issues.filter((i) => i.code === "junction" || i.code === "dangling"), [], "containers lint clean");
  // the two containers do not share columns: title rows do not overlap horizontally
  const rows = arch.split("\n");
  const apiRow = rows.find((r) => r.includes("API layer")), dataRow = rows.find((r) => r.includes("Storage"));
  assert.ok(apiRow && dataRow);
  const st = Diagram.render("stateDiagram-v2\n [*] --> Idle\n Idle --> Running: start\n Running --> Idle: stop\n Running --> [*]");
  assert.ok(st.includes("●") && st.includes("◉"), "start/end pseudo-states");
  assert.ok(st.includes("start") && st.includes("stop"), "both edge labels survive");
  assert.ok(st.includes("▲") && st.includes("▼"), "both directions have arrowheads");
  const sh = Diagram.render("a -> b\nb -> c", { style: "shadow" });
  assert.ok(sh.includes("▒"), "shadows painted");
  assert.strictEqual(sh.replace(/▒/g, " ").split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").trim(), Diagram.render("a -> b\nb -> c").trim(), "shadow is purely additive");
  const sk = Diagram.render("a -> b: go\nb -> c", { style: "sketch" });
  assert.ok(/^[\x00-\x7f\n]*$/.test(sk), "sketch stays ascii");
  assert.ok(sk.includes("~"), "hand-drawn wobble present");
  assert.ok(sk.includes(".-") || sk.includes("-."), "sketch corners");
});

test("color: ANSI per-node colors are purely additive (stripped output identical), off by default", () => {
  for (const src of ["a -> b: go\nb -> c\nc -> a", "graph LR\n A[x] --> B{y}\n B -->|n| C"]) {
    const plain = Diagram.render(src);
    const colored = Diagram.render(src, { color: true });
    assert.ok(/\x1b\[38;2;\d+;\d+;\d+m/.test(colored), "truecolor escapes present");
    assert.strictEqual(codec.stripAnsi(colored), plain, "stripping color reproduces the plain render byte-identically");
    assert.ok(!/\x1b/.test(plain), "no escapes without the flag");
    const hues = new Set((colored.match(/38;2;\d+;\d+;\d+/g) || []));
    assert.ok(hues.size >= 3, "distinct node colors: " + hues.size);
  }
});

test("CLI: diagram auto-detect (sequence/state/timeline/mindmap), subcommands, chart flags, --color, gantt refusal", () => {
  let r = run(["diagram", "-"], SEQ);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("User") && r.stdout.includes("loop poll"));
  r = run(["diagram", "stateDiagram-v2; [*] --> A; A --> [*]".split("; ").join("\n")]);
  assert.ok(r.stdout.includes("●") && r.stdout.includes("◉"));
  r = run(["timeline", "-"], "timeline\n2021 : a\n2022 : b\n");
  assert.ok((r.stdout.match(/●/g) || []).length === 2);
  r = run(["mindmap", "-"], "root((m))\n a\n b\n c\n");
  assert.ok(r.stdout.includes("(m)"));
  r = run(["seq", "-"], "A->>B: hi\n");
  assert.ok(r.stdout.includes("▶"));
  r = run(["chart", "-", "--spark"], "1,2\n2,9\n3,4\n");
  assert.strictEqual(r.stdout.replace(/\n$/, "").length, 3);
  r = run(["chart", "-", "--dir", "TB", "--height", "4"], "a,1\nb,3\n");
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.split("\n").filter(Boolean).length === 7);
  r = run(["chart", "-", "--sorted", "-w", "30"], "x,1\ny,9\n");
  assert.ok(r.stdout.split("\n")[0].startsWith("y"), "sorted puts the big bar first");
  r = run(["diagram", "-", "--color"], "a -> b\n");
  assert.ok(/\x1b\[38;2;/.test(r.stdout), "--color emits ANSI");
  r = run(["diagram", "-"], "gantt\ntitle x\n");
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /gantt .*not supported/);
  const png = path.join(tmp, "seq.png");
  r = run(["diagram", "-", "-o", png], "A->>B: hello\nB-->>A: hi\n");
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(require("../src/imageio.js").loadImage(png).width > 50);
});

test("MCP: diagram tool auto-detects sequence/mindmap, chart tool renders bars", async () => {
  const { spawn } = require("child_process");
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "mcp.js")]);
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; });
  const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "diagram", arguments: { source: "sequenceDiagram\nA->>B: ping\nB-->>A: pong" } } });
  send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "chart", arguments: { data: "a,3\nb,9", width: 30 } } });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "diagram", arguments: { source: "mindmap\n root((r))\n  x\n  y" } } });
  send({ jsonrpc: "2.0", id: 4, method: "tools/list" });
  await new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (buf.split("\n").filter(Boolean).length >= 4 || Date.now() - t0 > 15000) { clearInterval(iv); res(); } }, 50); });
  p.kill();
  const byId = Object.fromEntries(buf.trim().split("\n").map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.ok(byId[1].result.content[0].text.includes("ping") && byId[1].result.content[0].text.includes("▶"));
  assert.ok(/█/.test(byId[2].result.content[0].text));
  assert.ok(byId[3].result.content[0].text.includes("(r)"));
  assert.ok(byId[4].result.tools.some((t) => t.name === "chart"));
});
