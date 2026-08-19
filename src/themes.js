/*
 * ditherlab themes — named bundles of settings + freehand guidance that
 * agents apply (--theme), extend (theme save), and read as knowledge.
 * Shipped: skill/themes.json. Learned: $DITHERLAB_HOME/themes.json
 * (default ~/.ditherlab). Also loads ~/.ditherlab/config.json defaults.
 * Node-only (file access); the web UI fetches skill/themes.json directly.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const SHIPPED = path.join(__dirname, "..", "skill", "themes.json");
const HOME = process.env.DITHERLAB_HOME || path.join(os.homedir(), ".ditherlab");
const USER_THEMES = path.join(HOME, "themes.json");
const USER_CONFIG = path.join(HOME, "config.json");

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return fallback; }
}

function shipped() { return readJson(SHIPPED, { themes: [] }).themes || []; }
function learned() { return readJson(USER_THEMES, { themes: [] }).themes || []; }
function config() { return readJson(USER_CONFIG, {}); }

// All themes, user-defined ones override shipped ones with the same name.
function all() {
  const map = new Map();
  for (const t of shipped()) map.set(t.name, Object.assign({ source: "shipped" }, t));
  for (const t of learned()) map.set(t.name, Object.assign({ source: "user" }, t));
  return Array.from(map.values());
}

function get(name) {
  const t = all().find((x) => x.name === name);
  if (!t) throw new Error("unknown theme: " + name + " (have: " + all().map((x) => x.name).join(", ") + ")");
  return t;
}

// Write/overwrite a user theme. Only the settings are required.
function save(theme) {
  if (!theme || !theme.name || !/^[a-z0-9][a-z0-9-]*$/.test(theme.name))
    throw new Error("theme needs a kebab-case name");
  fs.mkdirSync(HOME, { recursive: true });
  const doc = readJson(USER_THEMES, { themes: [] });
  doc.themes = (doc.themes || []).filter((t) => t.name !== theme.name);
  doc.themes.push(theme);
  fs.writeFileSync(USER_THEMES, JSON.stringify(doc, null, 2) + "\n", "utf8");
  return USER_THEMES;
}

function remove(name) {
  const doc = readJson(USER_THEMES, { themes: [] });
  const before = (doc.themes || []).length;
  doc.themes = (doc.themes || []).filter((t) => t.name !== name);
  if (doc.themes.length === before) throw new Error("no user theme named " + name + " (shipped themes can't be removed, only overridden)");
  fs.writeFileSync(USER_THEMES, JSON.stringify(doc, null, 2) + "\n", "utf8");
}

// Merge order: config defaults < theme settings < explicit options.
function resolveOptions(explicit, themeName) {
  const cfg = config();
  const base = Object.assign({}, cfg.defaults || {});
  const th = themeName ? get(themeName).settings || {} : {};
  const out = Object.assign({}, base, th);
  for (const k of Object.keys(explicit || {})) if (explicit[k] !== undefined) out[k] = explicit[k];
  return out;
}

// One-paragraph guidance block an agent can paste into its reasoning.
function describe(t) {
  const s = t.settings || {};
  const flags = Object.keys(s).map((k) => (typeof s[k] === "boolean" ? (s[k] ? "--" + k : "") : "--" + k + " " + s[k])).filter(Boolean).join(" ");
  const lines = [t.name + " (" + (t.source || "shipped") + ") — " + (t.description || "")];
  if (t.use_when) lines.push("  use when: " + t.use_when);
  lines.push("  settings: " + flags);
  if (t.freehand) {
    if (t.freehand.ramp) lines.push("  freehand ramp: " + JSON.stringify(t.freehand.ramp));
    if (t.freehand.strokes) lines.push("  strokes: " + t.freehand.strokes);
    for (const r of t.freehand.rules || []) lines.push("  · " + r);
  }
  if (t.example_command) lines.push("  e.g. " + t.example_command);
  return lines.join("\n");
}

module.exports = { HOME, SHIPPED, USER_THEMES, USER_CONFIG, shipped, learned, config, all, get, save, remove, resolveOptions, describe };
