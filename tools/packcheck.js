#!/usr/bin/env node
/* Packs the repo with npm, installs the tarball into a temp prefix, and runs
 * the installed binary — proves what a user gets from `npm i -g` works. */
"use strict";
const { execSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const root = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dl-pack-"));
const sh = (cmd, cwd) => execSync(cmd, { cwd: cwd || root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const out = sh("npm pack --json --pack-destination " + JSON.stringify(tmp));
const info = JSON.parse(out)[0];
const files = info.files.map((f) => f.path);
const mustHave = ["bin/ditherlab.js", "src/core.js", "src/artcodec.js", "src/jpeg.js", "src/font8x16.js", "skill/SKILL.md", "skill/themes.json", "skill/gallery.json", "web/index.html", "web/app.js", "LICENSES/OFL-Cascadia.txt"];
const missing = mustHave.filter((f) => !files.includes(f));
if (missing.length) { console.log("packcheck FAILED: missing from tarball: " + missing.join(", ")); process.exit(1); }
const leaked = files.filter((f) => /^(test|tools|assets|examples|\.github)\//.test(f) || f.endsWith("qa.html"));
if (leaked.length) { console.log("packcheck FAILED: should not ship: " + leaked.join(", ")); process.exit(1); }
const tarball = path.join(tmp, info.filename);
const prefix = path.join(tmp, "prefix");
fs.mkdirSync(prefix, { recursive: true });
sh("npm install -g --prefix " + JSON.stringify(prefix) + " " + JSON.stringify(tarball));
const bin = process.platform === "win32" ? path.join(prefix, "ditherlab.cmd") : path.join(prefix, "bin", "ditherlab");
const art = sh(JSON.stringify(bin) + " demo ascii -w 20");
if (art.split("\n").length < 5) { console.log("packcheck FAILED: installed binary produced no art"); process.exit(1); }
console.log("packcheck PASSED: " + info.filename + " (" + files.length + " files, " + (info.size / 1024).toFixed(0) + " KB packed) installs and runs");
fs.rmSync(tmp, { recursive: true, force: true });
