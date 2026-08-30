#!/usr/bin/env node
/*
 * Builds the static site pages from real renders and the README:
 *   web/showcase.html — every theme and every mode applied to the demo scene
 *                       (and a photo if one is passed), as rendered by the tool
 *   web/docs.html     — README.md converted with a tiny no-dependency Markdown renderer
 * Run: node tools/build-site.js [photo.jpg]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const io = require("../src/imageio.js");
const themes = require("../src/themes.js");
const ROOT = path.join(__dirname, "..");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ansiHtml = (t) => t.split("\n").map((line) => codec.parseAnsiLine(line).map((r) => { const st = (r.fg ? "color:rgb(" + r.fg.join(",") + ");" : "") + (r.bg ? "background:rgb(" + r.bg.join(",") + ");" : ""); return st ? '<span style="' + st + '">' + esc(r.text) + "</span>" : esc(r.text); }).join("")).join("\n");
const CSS = `:root{--bg:#0b0d11;--panel:#141821;--line:#242a37;--text:#d9dee8;--dim:#8791a3;--accent:#7ee0b4}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 Inter,"Segoe UI",system-ui,sans-serif}header{padding:18px 24px;border-bottom:1px solid var(--line);display:flex;gap:16px;align-items:baseline}header h1{margin:0;font:600 18px ui-monospace,"Cascadia Mono",Consolas,monospace}header h1 span{color:var(--accent)}header a{color:var(--dim)}main{max-width:1200px;margin:0 auto;padding:20px 24px}h2{margin:28px 0 10px;font-size:16px;color:var(--accent);letter-spacing:.5px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:14px}.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}.card pre{margin:0;padding:10px;background:#000;color:#ececec;font:6px/1 ui-monospace,"Cascadia Mono",Consolas,monospace;white-space:pre;overflow:hidden}.card pre.blocky{line-height:.95}.card pre.paper{background:#f4f1ea;color:#1a1a1a}.card .cap{padding:8px 12px;font-size:12px;color:var(--dim)}.card .cap b{color:var(--text);font-family:ui-monospace,Consolas,monospace}.card .cap code{color:var(--accent);font-size:11px}article{max-width:860px}article pre{background:#000;border:1px solid var(--line);border-radius:8px;padding:12px;overflow:auto;font:12px/1.25 ui-monospace,"Cascadia Mono",Consolas,monospace}article code{font-family:ui-monospace,Consolas,monospace;color:var(--accent);font-size:13px}article img{max-width:100%;border-radius:8px}article table{border-collapse:collapse;width:100%}article td,article th{border:1px solid var(--line);padding:6px 8px;vertical-align:top;font-size:13px}article a{color:var(--accent)}article h1{font-size:26px}article h2{font-size:20px;margin-top:36px}article h3{font-size:16px}`;

function showcase(photoPath) {
  const demo = core.demoImage(320, 320);
  const photo = photoPath && fs.existsSync(photoPath) ? io.loadImage(photoPath) : null;
  const cards = [];
  const card = (title, cmd, art, cls, note) => cards.push('<div class="card"><pre class="' + (cls || "") + '">' + (/\x1b\[/.test(art) ? ansiHtml(art) : esc(art)) + '</pre><div class="cap"><b>' + esc(title) + "</b> · <code>" + esc(cmd) + "</code>" + (note ? "<br>" + esc(note) : "") + "</div></div>");
  const blocky = (m) => ["ansi", "half", "quadrant", "sextant", "symbols"].includes(m) ? "blocky" : "";
  let html = "<h2>Every theme (" + themes.all().length + "), demo scene</h2><div class=\"grid\">";
  for (const t of themes.all()) {
    const o = Object.assign({ width: 60 }, t.settings); o.width = Math.min(o.width || 60, 60);
    let art; try { art = codec.render(demo, o); } catch (e) { art = "error: " + e.message; }
    card(t.name, "ditherlab " + (o.mode || "ascii") + " --demo --theme " + t.name + " -w 60", art, blocky(o.mode) + (o.paper ? " paper" : ""), t.description);
  }
  html += cards.splice(0).join("") + "</div>";
  html += "<h2>Every mode, demo scene</h2><div class=\"grid\">";
  for (const m of codec.MODES) { let art; try { art = codec.render(demo, { mode: m, width: 60 }); } catch (e) { art = "error: " + e.message; } card(m, "ditherlab " + m + " --demo -w 60", art, blocky(m), codec.MODE_INFO[m]); }
  html += cards.splice(0).join("") + "</div>";
  html += "<h2>Every algorithm, braille, demo scene</h2><div class=\"grid\">";
  for (const a of core.ALGORITHMS) { const art = codec.render(demo, { mode: "braille", width: 60, alg: a }); card(a, "ditherlab braille --demo -w 60 -a " + a, art, ""); }
  html += cards.splice(0).join("") + "</div>";
  if (photo) {
    html += "<h2>A photo, key modes</h2><div class=\"grid\">";
    for (const [m, extra] of [["symbols", {}], ["ansi", {}], ["braille", { contrast: 0.15 }], ["shape", {}], ["ascii", { alg: "atkinson" }], ["edge", {}]]) { const art = codec.render(photo, Object.assign({ mode: m, width: 60 }, extra)); card(m, "ditherlab " + m + " photo.jpg -w 60", art, blocky(m)); }
    html += cards.splice(0).join("") + "</div>";
  }
  html += "<h2>3D and scenes</h2><div class=\"grid\">";
  card("3d torus", "ditherlab 3d torus --rx 0.9 --ry 0.6 -w 60 --mode braille", codec.render(core.render3d({ shape: "torus", rx: 0.9, ry: 0.6, width: 200, height: 200 }), { mode: "braille", width: 60, contrast: 0.1 }));
  card("3d text", 'ditherlab 3d --text "GO" --ry 0.5 -w 60 --mode shape', codec.render(core.render3d({ objects: [{ shape: "text", field: require("../src/scene.js").textField("GO"), depth: 0.45 }], ry: 0.5, rx: 0.2, width: 240, height: 150 }), { mode: "shape", width: 60 }));
  const scene = require("../src/scene.js");
  for (const ex of Object.keys(scene.EXAMPLES)) card("scene " + ex, "ditherlab draw --example " + ex + " --mode braille -w 60", codec.render(scene.draw(scene.EXAMPLES[ex]), { mode: "braille", width: 60 }));
  html += cards.splice(0).join("") + "</div>";
  // v0.9: structured text — flowcharts from Mermaid, tables, trees, boxes, FIGlet fonts
  const Diagram = require("../src/diagram.js"), Figlet = require("../src/figlet.js"), TextViz = require("../src/textviz.js");
  Figlet.registerAll(require("../src/figfonts.js"));
  html += "<h2>Diagrams, tables, trees, boxes (structured text)</h2><div class=\"grid\">";
  const flow = "graph TD\n  A[Start] --> B{Logged in?}\n  B -->|yes| C[Dashboard]\n  B -->|no| D[Login form]\n  D --> E[Submit]\n  E --> B\n  C --> F((Done))";
  card("flowchart (Mermaid in)", "ditherlab diagram flow.mmd", Diagram.render(flow), "", "layered layout, orthogonal edges, loops");
  card("flowchart, rounded, LR", "ditherlab diagram flow.mmd --style rounded --dir LR", Diagram.render(flow, { style: "rounded", direction: "LR" }));
  card("flowchart, ascii", "ditherlab diagram flow.mmd --style ascii", Diagram.render(flow, { style: "ascii" }), "", "+-| only: safe in any font");
  card("pipeline (a -> b lines)", 'ditherlab diagram "edit -> test: run; test -> ship; ship -> edit: feedback" --dir LR --style double', Diagram.render("edit -> test: run\ntest -> ship\nship -> edit: feedback", { direction: "LR", style: "double" }));
  card("table (markdown in)", "ditherlab table t.md --style rounded", Diagram.table("| Mode | px/char | Color |\n|---|---:|:-:|\n| braille | 8 | no |\n| symbols | 32 | fg+bg |\n| ansi | 2 | yes |", { style: "rounded" }));
  card("tree (indented in)", "ditherlab tree files.txt", Diagram.tree("ditherlab\n  src\n    core.js\n    diagram.js\n  web\n    app.js\n  skill\n    SKILL.md"));
  card("box", 'ditherlab box "…" --title note --style heavy --align center', Diagram.box("Text in a box.\nWidths are wide-char aware: 日本語", { title: "note", style: "heavy", align: "center" }));
  card("sequence diagram", "ditherlab diagram seq.mmd", TextViz.renderSeq("sequenceDiagram\n autonumber\n participant U as User\n participant S as Server\n U->>S: POST /login\n activate S\n S-->>U: 200 + token\n deactivate S\n Note over U,S: session starts"));
  card("state diagram", "ditherlab diagram states.mmd", Diagram.render("stateDiagram-v2\n [*] --> Idle\n Idle --> Running: start\n Running --> Idle: stop\n Running --> [*]"));
  card("subgraph containers", "ditherlab diagram arch.mmd", Diagram.render("graph LR\n subgraph API [API layer]\n  A[Gateway] --> B[Auth]\n end\n subgraph Data [Storage]\n  C[(DB)]\n  E[Cache]\n end\n B --> C\n A --> E"));
  card("shadow style", "ditherlab diagram flow.txt --style shadow", Diagram.render("a -> b: go\nb -> c", { style: "shadow" }));
  card("sketch style", "ditherlab diagram flow.txt --style sketch", Diagram.render("a -> b: go\nb -> c\nc -> a", { style: "sketch" }));
  card("timeline", "ditherlab timeline history.txt", TextViz.renderTimeline("timeline\n title ditherlab\n v0.1 : dithering core\n v0.9 : figlet : diagrams\n v0.11 : motion engine\n v0.12 : sequence, charts"));
  card("mindmap", "ditherlab mindmap map.txt", TextViz.renderMindmap("mindmap\n root((ditherlab))\n  Art\n   braille\n   symbols\n  Diagrams\n   flowchart\n   sequence\n  Motion\n   cameras\n  Agents"));
  card("bar chart", "ditherlab chart data.csv", TextViz.chart("lang,share\nJS,62\nPython,51\nRust,13\nGo,11", { width: 44 }));
  card("column chart", "ditherlab chart data.csv --dir TB", TextViz.chart("a,4\nb,9\nc,2\nd,7\ne,5", { dir: "TB", height: 6 }));
  const Gen = require("../src/gen.js");
  card("flow mode", "ditherlab flow photo.jpg -w 60", codec.render(demo, { mode: "flow", width: 60 }));
  card("hatch mode", "ditherlab hatch photo.jpg -w 60", codec.render(demo, { mode: "hatch", width: 60 }));
  card("stipple mode", "ditherlab stipple photo.jpg -w 60", codec.render(demo, { mode: "stipple", width: 60 }));
  card("gen attractor", "ditherlab gen attractor --seed 42 -w 60", codec.render(Gen.run("attractor", { seed: 42 }).image, { mode: "braille", width: 60 }));
  card("gen plant", "ditherlab gen plant -w 60", codec.render(Gen.run("plant", { seed: 7 }).image, { mode: "braille", width: 60 }));
  card("gen maze --solve", "ditherlab gen maze --cols 12 --rows 6 --solve", Gen.run("maze", { cols: 12, rows: 6, seed: 5, solve: true }).text);
  card("gen truchet arcs", "ditherlab gen truchet --tiles arcs", Gen.run("truchet", { width: 40, rows: 8, tiles: "arcs", seed: 3 }).text);
  card("gen automaton rule 90", "ditherlab gen automaton --rule 90 --mode half", codec.render(Gen.run("automaton", { rule: 90, px: 120 }).image, { mode: "half", width: 60 }));
  html += cards.splice(0).join("") + "</div>";
  html += "<h2>FIGlet fonts (" + Figlet.names().length + " bundled, full smushing)</h2><div class=\"grid\">";
  for (const n of Figlet.names()) card(n, 'ditherlab figlet "Hello" -f ' + n, Figlet.render("Hello", Figlet.font(n)));
  html += cards.splice(0).join("") + "</div>";
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ditherlab showcase</title><style>${CSS}</style></head><body><header><h1>dither<span>lab</span> showcase</h1><a href="./">app</a><a href="docs.html">docs</a><a href="https://github.com/daronthedragon/ditherlab">github</a><span style="color:var(--dim);font-size:12px">every block below is real output of the command in its caption, regenerated by tools/build-site.js</span></header><main>${html}</main></body></html>`;
  fs.writeFileSync(path.join(ROOT, "web", "showcase.html"), page);
  return page.length;
}

// Minimal Markdown → HTML for the README subset: headings, paragraphs, fenced code, lists, tables, links, images, inline code/bold/italic, raw HTML blocks passed through.
function md(src) {
  const lines = src.replace(/\r/g, "").split("\n");
  const out = [];
  let i = 0;
  const inline = (t) => esc(t)
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|\W)\*([^*]+)\*(?=\W|$)/g, "$1<i>$2</i>");
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push("<pre>" + esc(buf.join("\n")) + "</pre>"); continue; }
    if (/^\s*<(p|div|details|summary|sub|img|table|\/)/i.test(l)) { const buf = []; while (i < lines.length && lines[i].trim() !== "") buf.push(lines[i++]); out.push(buf.join("\n").replace(/`([^`]+)`/g, "<code>$1</code>")); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) { out.push("<h" + h[1].length + ">" + inline(h[2]) + "</h" + h[1].length + ">"); i++; continue; }
    if (/^\|/.test(l)) { const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]); const cells = (r) => r.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, "|"))); let t = "<table><tr>" + cells(rows[0]).map((c) => "<th>" + c + "</th>").join("") + "</tr>"; for (const r of rows.slice(2)) t += "<tr>" + cells(r).map((c) => "<td>" + c + "</td>").join("") + "</tr>"; out.push(t + "</table>"); continue; }
    if (/^\s*[-*]\s+/.test(l)) { const items = []; while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { let item = lines[i].replace(/^\s*[-*]\s+/, ""); i++; while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i])) item += " " + lines[i++].trim(); items.push("<li>" + inline(item) + "</li>"); } out.push("<ul>" + items.join("") + "</ul>"); continue; }
    if (/^---+$/.test(l.trim())) { out.push("<hr>"); i++; continue; }
    if (l.trim() === "") { i++; continue; }
    const buf = []; while (i < lines.length && lines[i].trim() !== "" && !/^(#{1,6}\s|```|\||\s*[-*]\s|\s*<)/.test(lines[i])) buf.push(lines[i++]);
    out.push("<p>" + inline(buf.join(" ")) + "</p>");
  }
  return out.join("\n");
}

function docs() {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8").replace(/\]\(assets\//g, "](../assets/").replace(/src="assets\//g, 'src="../assets/');
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ditherlab docs</title><style>${CSS}</style></head><body><header><h1>dither<span>lab</span> docs</h1><a href="./">app</a><a href="showcase.html">showcase</a><a href="https://github.com/daronthedragon/ditherlab">github</a></header><main><article>${md(readme)}</article></main></body></html>`;
  fs.writeFileSync(path.join(ROOT, "web", "docs.html"), page);
  return page.length;
}

const photo = process.argv[2];
console.log("showcase.html:", showcase(photo), "bytes");
console.log("docs.html:", docs(), "bytes");
