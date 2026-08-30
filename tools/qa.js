#!/usr/bin/env node
/*
 * Browser QA runner: starts the static server, launches headless Chrome/Edge
 * with remote debugging, drives web/qa.html over the DevTools protocol (Node's
 * built-in WebSocket — no dependencies), and fails if the report shows errors.
 *   node tools/qa.js            (CI uses this; exits non-zero on failure)
 * Override the browser with CHROME=/path/to/chrome.
 */
"use strict";
const { spawn, execSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = path.join(__dirname, "..");
const PORT = 8748 + Math.floor(Math.random() * 200);
const DBG = 9222 + Math.floor(Math.random() * 200);

function findBrowser() {
  if (process.env.CHROME && fs.existsSync(process.env.CHROME)) return process.env.CHROME;
  const cands = process.platform === "win32" ? [
    "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ] : process.platform === "darwin" ? [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ] : ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"];
  for (const c of cands) {
    if (c.includes("/") && fs.existsSync(c)) return c;
    if (!c.includes("/")) { try { execSync((process.platform === "win32" ? "where " : "which ") + c, { stdio: "ignore" }); return c; } catch (e) { /* next */ } }
  }
  return null;
}

function serve() {
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" }); res.end(data); });
    }).listen(PORT, "127.0.0.1", () => resolve(srv));
  });
}

function getJson(url) {
  return new Promise((resolve, reject) => http.get(url, (res) => { let b = ""; res.on("data", (d) => (b += d)); res.on("end", () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } }); }).on("error", reject));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = findBrowser();
  if (!browser) { console.log("qa: no Chrome/Edge found — skipping (set CHROME=/path to run)"); process.exit(0); }
  if (typeof WebSocket === "undefined") { console.log("qa: Node " + process.version + " has no global WebSocket — skipping"); process.exit(0); }
  const srv = await serve();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dl-qa-"));
  const proc = spawn(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--user-data-dir=" + profile, "--remote-debugging-port=" + DBG, "--window-size=1400,1000", "about:blank"], { stdio: "ignore" });
  let ws = null, exitCode = 1;
  try {
    let targets = null;
    let procDead = null; proc.on("exit", (code) => { procDead = code == null ? "signal" : code; });
    for (let i = 0; i < 150 && !targets; i++) { if (procDead != null) break; try { targets = await getJson("http://127.0.0.1:" + DBG + "/json"); } catch (e) { await sleep(200); } }
    if (!targets) throw new Error(procDead != null ? "browser exited with " + procDead + " before the devtools endpoint came up" : "devtools endpoint never came up in 30s");
    const page = targets.find((t) => t.type === "page") || targets[0];
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0; const pending = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const evalJs = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + " " + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description)); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send("Page.enable"); await send("Runtime.enable");
    await send("Page.navigate", { url: "http://127.0.0.1:" + PORT + "/web/qa.html" });
    // wait for the app inside the iframe to boot, then run the synchronous harness
    let booted = false;
    for (let i = 0; i < 100 && !booted; i++) { booted = await evalJs("(function(){try{const w=document.getElementById('f').contentWindow;return !!(w&&w.__ditherlab&&w.document.getElementById('art').textContent.length>100);}catch(e){return false;}})()"); if (!booted) await sleep(200); }
    if (!booted) throw new Error("app did not boot in the iframe");
    // let the themes.json fetch settle so preset chips are deterministic
    await evalJs("document.getElementById('f').contentWindow.__ditherlab.themesReady()");
    const report = await evalJs("(function(){runQA();return document.getElementById('report').textContent;})()");
    const r = JSON.parse(report);
    const bad = [];
    if (r.fatal) bad.push("fatal: " + r.fatal);
    if (r.errors && r.errors.length) bad.push("errors: " + JSON.stringify(r.errors));
    for (const k of ["modes", "algs", "presets"]) for (const [n, v] of Object.entries(r[k] || {})) if (v !== "ok") bad.push(k + "." + n + " = " + v);
    const expectTrue = ["initialIsBraille", "statusCli", "svgExport", "htmlExport", "customCharsetOnly", "shapeOk", "framed", "sceneRocketOk", "text3dOk", "exactShapeOk", "symbolsMonoOk", "toneArtOk", "paletteRowVisibleOnImageTab", "diagramFlowOk", "diagramAsciiOnly", "diagramTableOk", "diagramTreeOk", "lintReportOk", "directorArtOk", "paletteOk"];
    for (const k of expectTrue) if (r[k] !== true) bad.push(k + " = " + JSON.stringify(r[k]));
    const summary = { modes: Object.keys(r.modes || {}).length, algs: Object.keys(r.algs || {}).length, presets: Object.keys(r.presets || {}).length, compareCards: r.compareCards, themeCards: r.themeCards, atlasGlyphs: r.atlasGlyphs, tuneBest: r.tuneBest, figletRows: r.figletRows, diagramUse: r.diagramUseName, directorFrames: r.directorFrames, errors: r.errors };
    console.log("qa report:", JSON.stringify(summary));
    if (bad.length) { console.log("qa FAILED:\n  " + bad.join("\n  ")); exitCode = 1; } else { console.log("qa PASSED (" + browser.split(/[\\/]/).pop() + ")"); exitCode = 0; }
  } catch (e) {
    console.log("qa ERROR: " + e.message); exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) { /* ignore */ }
    try { proc.kill(); } catch (e) { /* ignore */ }
    srv.close();
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ } process.exit(exitCode); }, 300);
  }
}
main();
