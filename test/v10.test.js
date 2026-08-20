"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const agents = require("../src/agents.js");

const CLI = path.join(__dirname, "..", "bin", "ditherlab.js");
const run = (args, env) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 120000, env: Object.assign({}, process.env, env || {}) });
const mkTmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ditherlab10-"));

test("agents: the generic document names every major command, the clone, and stays compact", () => {
  const d = agents.doc();
  for (const cmd of ["ditherlab auto", "ditherlab diagram", "ditherlab table", "ditherlab tree", "ditherlab figlet", "ditherlab box", "ditherlab draw", "ditherlab 3d", "ditherlab play", "ditherlab decode", "ditherlab show", "ditherlab lint", "ditherlab score", "ditherlab themes"]) assert.ok(d.includes(cmd), cmd);
  assert.ok(d.includes(agents.clonePath().split(path.sep).join("/")), "points at the clone for references");
  assert.ok(d.split("\n").length <= 90, "compact enough to sit in always-loaded rules files: " + d.split("\n").length + " lines");
  const unlinked = agents.doc({ linked: false });
  assert.ok(unlinked.includes("node ") && unlinked.includes("bin/ditherlab.js"), "unlinked variant calls node directly");
});

test("agents: install/remove for every target — owned files, marked sections (idempotent, user content preserved), Claude skill", () => {
  const dir = mkTmp();
  fs.writeFileSync(path.join(dir, "AGENTS.md"), "# Mine\n\nKeep me.\n");
  const results = agents.install("all", { dir });
  assert.strictEqual(results.length, agents.TARGET_IDS.length);
  // owned files exist with the doc inside
  for (const [id, rel] of [["cursor", ".cursor/rules/ditherlab.mdc"], ["windsurf", ".windsurf/rules/ditherlab.md"], ["cline", ".clinerules/ditherlab.md"], ["roo", ".roo/rules/ditherlab.md"]]) {
    const f = path.join(dir, ...rel.split("/"));
    assert.ok(fs.existsSync(f), id);
    assert.ok(fs.readFileSync(f, "utf8").includes("ditherlab diagram"), id + " carries the doc");
  }
  assert.ok(fs.readFileSync(path.join(dir, ".cursor", "rules", "ditherlab.mdc"), "utf8").startsWith("---\ndescription: "), "cursor .mdc has MDC frontmatter");
  // marked sections: AGENTS.md kept the user's content, gained exactly one section
  const am = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
  assert.ok(am.startsWith("# Mine") && am.includes("Keep me.") && am.split(agents.MARK_START).length === 2);
  for (const rel of ["GEMINI.md", ".rules", ".github/copilot-instructions.md"]) assert.ok(fs.readFileSync(path.join(dir, ...rel.split("/")), "utf8").includes(agents.MARK_START), rel);
  // claude skill: SKILL.md + references + data + footer
  const skill = path.join(dir, ".claude", "skills", "ascii-art");
  assert.ok(fs.readFileSync(path.join(skill, "SKILL.md"), "utf8").includes("## Local install on this machine"));
  assert.ok(fs.readdirSync(path.join(skill, "references")).length >= 6);
  assert.ok(fs.existsSync(path.join(skill, "themes.json")) && fs.existsSync(path.join(skill, "gallery.json")));
  // idempotent: run again, still one marker pair, action says updated
  const again = agents.install("all", { dir });
  assert.strictEqual(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8").split(agents.MARK_START).length, 2);
  assert.ok(again.find((r) => r.id === "agentsmd").action.includes("updated"));
  // status sees them
  const st = agents.status({ dir });
  for (const row of st) assert.strictEqual(row.project, "installed", row.id);
  // remove: marked files keep user content, owned files disappear, skill dir removed
  agents.remove("all", { dir });
  assert.strictEqual(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8").trim(), "# Mine\n\nKeep me.".trim());
  assert.ok(!fs.existsSync(path.join(dir, ".cursor", "rules", "ditherlab.mdc")));
  assert.ok(!fs.existsSync(path.join(dir, "GEMINI.md")), "our created shared file is deleted when only our section remains");
  assert.ok(!fs.existsSync(skill));
  // a foreign skill of the same name is left alone
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, "SKILL.md"), "---\nname: ascii-art\n---\nsomeone else's");
  assert.ok(agents.remove("claude", { dir }).action.includes("left alone"));
});

test("agents: global installs land under the (overridden) home; targets without a global location say so", () => {
  const home = mkTmp();
  agents.install("agentsmd", { global: true, home });
  agents.install("gemini", { global: true, home });
  agents.install("claude", { global: true, home });
  assert.ok(fs.readFileSync(path.join(home, ".codex", "AGENTS.md"), "utf8").includes("ditherlab diagram"));
  assert.ok(fs.existsSync(path.join(home, ".gemini", "GEMINI.md")));
  assert.ok(fs.existsSync(path.join(home, ".claude", "skills", "ascii-art", "SKILL.md")));
  assert.throws(() => agents.install("cursor", { global: true, home }), /no global location/);
  const st = agents.status({ home, dir: mkTmp() });
  assert.strictEqual(st.find((r) => r.id === "gemini").global, "installed");
  assert.strictEqual(st.find((r) => r.id === "cursor").global, "n/a");
});

test("agents: MCP configs are valid for every client; --write merges without clobbering; unsafe targets refuse", () => {
  for (const c of agents.MCP_CLIENTS) {
    const cfg = agents.mcpConfig(c);
    assert.ok(cfg.config.includes("mcp.js"), c);
    if (cfg.config.trim().startsWith("{")) { const o = JSON.parse(cfg.config); assert.ok(o.mcpServers || o.servers || o.context_servers, c); }
  }
  assert.ok(agents.mcpConfig("codex").config.startsWith("[mcp_servers.ditherlab]"));
  assert.ok(agents.mcpConfig("claude").config.startsWith("claude mcp add ditherlab"));
  assert.throws(() => agents.mcpConfig("nope"), /unknown MCP client/);
  const dir = mkTmp();
  fs.mkdirSync(path.join(dir, ".cursor"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".cursor", "mcp.json"), JSON.stringify({ mcpServers: { other: { command: "foo" } } }));
  agents.mcpWrite("cursor", { dir });
  const merged = JSON.parse(fs.readFileSync(path.join(dir, ".cursor", "mcp.json"), "utf8"));
  assert.ok(merged.mcpServers.other && merged.mcpServers.ditherlab.command === "node");
  agents.mcpWrite("vscode", { dir });
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, ".vscode", "mcp.json"), "utf8")).servers.ditherlab);
  fs.mkdirSync(path.join(dir, ".roo"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".roo", "mcp.json"), "not json{");
  assert.throws(() => agents.mcpWrite("roo", { dir }), /not valid JSON/);
  assert.throws(() => agents.mcpWrite("windsurf", { dir }), /not a project file/);
});

test("agents: CLI — status table, install/remove with --dir and --global (isolated home), mcp print and --write, md", () => {
  const dir = mkTmp(), home = mkTmp();
  const env = { DITHERLAB_AGENTS_HOME: home };
  let r = run(["agents"], env);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const id of agents.TARGET_IDS) assert.ok(r.stdout.includes(id), id);
  r = run(["agents", "install", "all", "--dir", dir], env);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(dir, "AGENTS.md")) && fs.existsSync(path.join(dir, ".cursor", "rules", "ditherlab.mdc")));
  r = run(["agents", "install", "codex", "--global"], env);
  assert.match(r.stderr + r.stdout, /unknown agent: codex/, "codex is covered by agentsmd");
  r = run(["agents", "install", "agentsmd", "--global"], env);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(home, ".codex", "AGENTS.md")), "global goes to the overridden home, not the real one");
  r = run(["agents", "mcp", "cursor", "--write", "--dir", dir], env);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, ".cursor", "mcp.json"), "utf8")).mcpServers.ditherlab);
  r = run(["agents", "mcp", "codex"], env);
  assert.ok(r.stdout.includes("[mcp_servers.ditherlab]"));
  r = run(["agents", "md"], env);
  assert.ok(r.stdout.startsWith("# ditherlab") && r.stdout.includes("ditherlab lint"));
  r = run(["agents", "remove", "all", "--dir", dir], env);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(dir, ".cursor", "rules", "ditherlab.mdc")));
  r = run(["agents", "install", "bogus", "--dir", dir], env);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /unknown agent: bogus/);
});
