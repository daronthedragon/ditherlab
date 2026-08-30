/* ditherlab — wire ANY coding agent to the tool, not just one.
 *
 * Three integration surfaces, one source of truth:
 *   1. An instructions document (generated here) installed where each agent reads it:
 *      AGENTS.md (Codex/Jules/Amp/opencode/…), .cursor/rules/*.mdc, .windsurf/rules/,
 *      .clinerules/, .roo/rules/, .github/copilot-instructions.md, GEMINI.md, .rules (Zed),
 *      and the full skill (SKILL.md + references) for Claude Code.
 *   2. MCP config for every MCP client (Cursor, Windsurf, Cline, Roo, VS Code/Copilot,
 *      Zed, Gemini CLI, Codex, Claude) — printed or merged into project config files.
 *   3. The CLI itself, which is agent-agnostic by nature.
 *
 * Shared files (AGENTS.md, GEMINI.md, copilot-instructions.md, .rules) are edited only
 * inside a marked section, so installs are idempotent and user content is preserved.
 * Node-only (fs); not loaded by the browser. */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = path.join(__dirname, "..");
const MARK_START = "<!-- ditherlab:start — managed by `ditherlab agents install`; edits inside are overwritten -->";
const MARK_END = "<!-- ditherlab:end -->";

function home(opts) { return (opts && opts.home) || process.env.DITHERLAB_AGENTS_HOME || os.homedir(); }
function clonePath() { return ROOT; }
function binPath() { return path.join(ROOT, "bin", "ditherlab.js"); }
function mcpPath() { return path.join(ROOT, "src", "mcp.js"); }
const posix = (p) => p.split(path.sep).join("/");

// ------------------------------------------------------------------ the document
const DESCRIPTION = "Generate real ASCII/braille/ANSI art, Mermaid-to-text flowcharts, box-drawing tables/trees, FIGlet banners, and 3D text renders with the ditherlab CLI; decode pasted art; lint hand-drawn art. Use for any text art, diagram-as-text, banner, dithering, retro/pixel look, or terminal graphics task.";

function doc(opts) {
  opts = opts || {};
  const bin = opts.linked !== false ? "ditherlab" : "node " + JSON.stringify(posix(binPath()));
  const clone = posix(clonePath());
  return `# ditherlab — text art, diagrams, and banners are tool output, not typing

ditherlab turns images, geometry, video, and 3D scenes into ASCII / braille / ANSI /
symbol-matched art (and decodes art back to pixels), renders Mermaid flowcharts as
box-drawing text, and makes FIGlet banners, tables, and trees. Hand-typed art fails
predictably (guessed densities, ignored 1:2 cell aspect, misaligned junctions) — run
the tool and paste its output verbatim. Command: \`${bin}\` (\`--help\` lists everything).

## When → command

| Task | Command |
| :-- | :-- |
| Image / logo / screenshot → art | \`ditherlab auto photo.jpg --mode braille -w 70\` (searches settings, prints art + the command) or \`ditherlab symbols\\|braille\\|ascii\\|ansi photo.jpg -w 80\` |
| Flowchart / sequence / state / timeline / mindmap | \`ditherlab diagram d.mmd\` — Mermaid auto-detected (graph TD, sequenceDiagram, stateDiagram-v2, timeline, mindmap; subgraph containers) or \`a -> b: label\` lines; \`--style rounded\\|double\\|heavy\\|ascii\\|shadow\\|sketch\`, \`--color\` |
| Bar / column / spark chart | \`ditherlab chart data.csv\` (block-eighth precision; \`--dir TB\` columns, \`--spark\`, \`--sorted\`) |
| Table | \`ditherlab table data.csv\` (markdown/CSV/TSV/JSON in; numbers right-align; \`--style markdown\` for GitHub) |
| Tree / outline | \`ditherlab tree outline.txt\` (indented text, JSON, or a directory) |
| Banner / header / logo text | \`ditherlab figlet "ship it" -f slant\` (15 real FIGlet fonts, \`--list\`) or \`ditherlab text "HI" --font mono\` |
| Boxed note | \`ditherlab box "text" --title note --style rounded\` |
| Subject with no image ("draw a house") | \`ditherlab draw --example house\` or write the 2D scene DSL — never type from imagination |
| 3D / spinning / extruded text | \`ditherlab 3d torus --rx 0.9 -w 70\`; \`--text "GO"\`; \`--spin -o spin.gif\` |
| Video / GIF → animation | \`ditherlab play clip.mp4 -w 80 -o out.gif\` (or \`.cast\`) |
| Identify pasted art | \`ditherlab decode art.txt -o out.png --scale 4\` (CP437 \`.ans/.nfo\` read transparently) |
| Real pixels in a capable terminal | \`ditherlab term\` then \`ditherlab show photo.jpg\` (kitty / iTerm2 / sixel, safe fallback) |
| Check hand-drawn art before pasting | \`ditherlab lint art.txt\` (\`--fix --pad --junctions\` repairs; \`--unicode\`/\`--ascii\` convert line styles) |

## Rules

- Show the command with its output; paste output verbatim, never retouch characters.
- Anything hand-drawn is labeled hand-drawn and passes \`ditherlab lint\` (exit 0) first.
- Judge results: \`ditherlab score art.txt image.png\` → 0..1; below 0.75 rerun with \`auto\`, a wider width, or \`symbols\`/\`braille\`.
- ANSI escapes only for terminals; files/markdown get \`ascii\`/\`braille\` or exported \`.svg/.html/.png\` (\`-o\`).
- Styles by name: \`ditherlab themes\`; apply with \`--theme <name>\`; a look the user approves is saved with \`ditherlab theme save\`.

## More

Deep references (read when relevant): \`${clone}/skill/references/\` — ascii-fundamentals,
3d-and-shading, freehand, themes, terminal-graphics, diagrams. Exemplars: \`ditherlab gallery\`.
MCP server (20 tools, stdio): \`node ${clone}/src/mcp.js\` — \`ditherlab agents mcp <client>\`
prints ready-made config for cursor, windsurf, cline, roo, vscode, zed, gemini, codex, claude.
`;
}

// ------------------------------------------------------------------ file plumbing
function updateMarked(file, body) {
  const section = MARK_START + "\n\n" + body.trim() + "\n\n" + MARK_END;
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { /* new file */ }
  const i = text.indexOf(MARK_START), j = text.indexOf(MARK_END);
  let out;
  if (i >= 0 && j > i) out = text.slice(0, i) + section + text.slice(j + MARK_END.length);
  else out = (text.trim() ? text.replace(/\s*$/, "\n\n") : "") + section + "\n";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
  return { file, action: i >= 0 ? "updated section" : text ? "appended section" : "created" };
}
function removeMarked(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { return { file, action: "not present" }; }
  const i = text.indexOf(MARK_START), j = text.indexOf(MARK_END);
  if (i < 0 || j < i) return { file, action: "no ditherlab section" };
  const out = (text.slice(0, i) + text.slice(j + MARK_END.length)).replace(/\n{3,}/g, "\n\n").replace(/^\s+/, "");
  if (out.trim()) fs.writeFileSync(file, out); else fs.unlinkSync(file);
  return { file, action: out.trim() ? "removed section" : "removed file" };
}
function writeOwned(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const existed = fs.existsSync(file);
  fs.writeFileSync(file, body);
  return { file, action: existed ? "updated" : "created" };
}
function removeOwned(file) {
  if (!fs.existsSync(file)) return { file, action: "not present" };
  fs.unlinkSync(file);
  return { file, action: "removed" };
}

function installClaudeSkill(dir, opts) {
  const dst = path.join(dir, "ascii-art");
  fs.mkdirSync(path.join(dst, "references"), { recursive: true });
  const body = fs.readFileSync(path.join(ROOT, "skill", "SKILL.md"), "utf8").replace(/\s+$/, "");
  const footer = "\n\n## Local install on this machine\n\nThe clone lives at `" + posix(clonePath()) + "`; run `" + ((opts && opts.linked) === false ? "node " + posix(binPath()) : "ditherlab") + "`. MCP: `claude mcp add ditherlab -- node \"" + posix(mcpPath()) + "\"`.\n";
  fs.writeFileSync(path.join(dst, "SKILL.md"), body + footer);
  for (const f of fs.readdirSync(path.join(ROOT, "skill", "references"))) fs.copyFileSync(path.join(ROOT, "skill", "references", f), path.join(dst, "references", f));
  for (const f of ["themes.json", "gallery.json"]) fs.copyFileSync(path.join(ROOT, "skill", f), path.join(dst, f));
  return { file: dst, action: "installed skill (SKILL.md + " + fs.readdirSync(path.join(dst, "references")).length + " references + themes/gallery)" };
}
function removeClaudeSkill(dir) {
  const dst = path.join(dir, "ascii-art");
  if (!fs.existsSync(path.join(dst, "SKILL.md"))) return { file: dst, action: "not present" };
  if (!fs.readFileSync(path.join(dst, "SKILL.md"), "utf8").includes("ditherlab")) return { file: dst, action: "left alone (not a ditherlab skill)" };
  fs.rmSync(dst, { recursive: true, force: true });
  return { file: dst, action: "removed" };
}

// ------------------------------------------------------------------ targets
/* Each target: id, name, where (project-relative path or function(home)), kind:
   "marked" (shared file, marked section) | "owned" (whole file is ours) | "skill" (Claude dir),
   scope: "project" | "global" | "both" (default project when both), wrap(body) for formats. */
const TARGETS = [
  { id: "agentsmd", name: "AGENTS.md (Codex, Jules, Amp, opencode, Cursor, …)", kind: "marked", project: "AGENTS.md", global: (h) => path.join(h, ".codex", "AGENTS.md") },
  { id: "claude", name: "Claude Code skill", kind: "skill", project: path.join(".claude", "skills"), global: (h) => path.join(h, ".claude", "skills") },
  { id: "cursor", name: "Cursor rules (.mdc)", kind: "owned", project: path.join(".cursor", "rules", "ditherlab.mdc"), wrap: (b) => "---\ndescription: " + DESCRIPTION + "\nalwaysApply: false\n---\n\n" + b },
  { id: "windsurf", name: "Windsurf rules", kind: "owned", project: path.join(".windsurf", "rules", "ditherlab.md") },
  { id: "cline", name: "Cline rules", kind: "owned", project: path.join(".clinerules", "ditherlab.md") },
  { id: "roo", name: "Roo Code rules", kind: "owned", project: path.join(".roo", "rules", "ditherlab.md") },
  { id: "copilot", name: "GitHub Copilot instructions", kind: "marked", project: path.join(".github", "copilot-instructions.md") },
  { id: "gemini", name: "Gemini CLI (GEMINI.md)", kind: "marked", project: "GEMINI.md", global: (h) => path.join(h, ".gemini", "GEMINI.md") },
  { id: "zed", name: "Zed (.rules)", kind: "marked", project: ".rules" },
];
const TARGET_IDS = TARGETS.map((t) => t.id);

function resolveTargetFile(t, opts) {
  const useGlobal = opts.global === true;
  if (useGlobal && !t.global && t.kind !== "skill") throw new Error(t.id + " has no global location — install into the project instead (default, or --dir <path>)");
  if (t.kind === "skill") return useGlobal ? path.join(t.global(home(opts))) : path.join(opts.dir || process.cwd(), t.project);
  return useGlobal ? t.global(home(opts)) : path.join(opts.dir || process.cwd(), t.project);
}

function install(id, opts) {
  opts = opts || {};
  if (id === "all") return TARGET_IDS.map((t) => install(t, opts));
  const t = TARGETS.find((x) => x.id === id);
  if (!t) throw new Error("unknown agent: " + id + " (have: " + TARGET_IDS.join(", ") + ", all)");
  const body = doc(opts);
  const file = resolveTargetFile(t, opts);
  if (t.kind === "skill") return Object.assign({ id }, installClaudeSkill(file, opts));
  if (t.kind === "marked") return Object.assign({ id }, updateMarked(file, body));
  return Object.assign({ id }, writeOwned(file, (t.wrap ? t.wrap(body) : body)));
}
function remove(id, opts) {
  opts = opts || {};
  if (id === "all") return TARGET_IDS.map((t) => remove(t, opts));
  const t = TARGETS.find((x) => x.id === id);
  if (!t) throw new Error("unknown agent: " + id);
  const file = resolveTargetFile(t, opts);
  if (t.kind === "skill") return Object.assign({ id }, removeClaudeSkill(file));
  if (t.kind === "marked") return Object.assign({ id }, removeMarked(file));
  return Object.assign({ id }, removeOwned(file));
}
function status(opts) {
  opts = opts || {};
  const rows = [];
  for (const t of TARGETS) {
    const proj = resolveTargetFile(t, Object.assign({}, opts, { global: false }));
    const projFile = t.kind === "skill" ? path.join(proj, "ascii-art", "SKILL.md") : proj;
    const projState = fs.existsSync(projFile) ? (t.kind === "marked" ? (fs.readFileSync(projFile, "utf8").includes(MARK_START) ? "installed" : "file exists, no section") : "installed") : "—";
    let globState = "";
    if (t.global || t.kind === "skill") {
      const glob = resolveTargetFile(t, Object.assign({}, opts, { global: true }));
      const globFile = t.kind === "skill" ? path.join(glob, "ascii-art", "SKILL.md") : glob;
      globState = fs.existsSync(globFile) ? (t.kind === "marked" ? (fs.readFileSync(globFile, "utf8").includes(MARK_START) ? "installed" : "file exists, no section") : "installed") : "—";
    } else globState = "n/a";
    rows.push({ id: t.id, name: t.name, project: projState, global: globState });
  }
  return rows;
}

// ------------------------------------------------------------------ MCP configs
const MCP_CLIENTS = ["cursor", "windsurf", "cline", "roo", "vscode", "zed", "gemini", "codex", "claude", "json"];
function mcpConfig(client) {
  const mcp = posix(mcpPath());
  const server = { command: "node", args: [mcp] };
  const jsonBlock = (key) => JSON.stringify({ [key]: { ditherlab: server } }, null, 2);
  switch (client) {
    case "cursor": return { file: ".cursor/mcp.json (project) or ~/.cursor/mcp.json (global)", key: "mcpServers", config: jsonBlock("mcpServers"), writable: ".cursor/mcp.json" };
    case "windsurf": return { file: "~/.codeium/windsurf/mcp_config.json", key: "mcpServers", config: jsonBlock("mcpServers") };
    case "cline": return { file: "Cline settings → MCP Servers → Configure (cline_mcp_settings.json)", key: "mcpServers", config: jsonBlock("mcpServers") };
    case "roo": return { file: ".roo/mcp.json (project) or Roo settings", key: "mcpServers", config: jsonBlock("mcpServers"), writable: ".roo/mcp.json" };
    case "vscode": return { file: ".vscode/mcp.json (Copilot agent mode)", key: "servers", config: jsonBlock("servers"), writable: ".vscode/mcp.json" };
    case "zed": return { file: "Zed settings.json", key: "context_servers", config: JSON.stringify({ context_servers: { ditherlab: { source: "custom", command: "node", args: [mcp] } } }, null, 2) };
    case "gemini": return { file: "~/.gemini/settings.json", key: "mcpServers", config: jsonBlock("mcpServers") };
    case "codex": return { file: "~/.codex/config.toml", key: "mcp_servers", config: '[mcp_servers.ditherlab]\ncommand = "node"\nargs = ["' + mcp + '"]' };
    case "claude": return { file: "(command)", key: "", config: 'claude mcp add ditherlab -- node "' + mcp + '"' };
    case "json": return { file: "(any mcpServers-style client)", key: "mcpServers", config: jsonBlock("mcpServers") };
    default: throw new Error("unknown MCP client: " + client + " (have: " + MCP_CLIENTS.join(", ") + ")");
  }
}
// Merge our server entry into a project-level JSON config file (creates it if absent).
function mcpWrite(client, opts) {
  opts = opts || {};
  const c = mcpConfig(client);
  if (!c.writable) throw new Error(client + " config is not a project file ditherlab can write — add this yourself:\n# " + c.file + "\n" + c.config);
  const file = path.join(opts.dir || process.cwd(), c.writable);
  let obj = {};
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, "utf8");
    try { obj = JSON.parse(text); } catch (e) { throw new Error(file + " is not valid JSON (comments?) — merge by hand:\n" + c.config); }
  }
  obj[c.key] = obj[c.key] || {};
  obj[c.key].ditherlab = { command: "node", args: [posix(mcpPath())] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n");
  return { file, action: "merged mcpServers.ditherlab" };
}

module.exports = { doc, install, remove, status, TARGETS, TARGET_IDS, MCP_CLIENTS, mcpConfig, mcpWrite, MARK_START, MARK_END, DESCRIPTION, clonePath, binPath, mcpPath };
