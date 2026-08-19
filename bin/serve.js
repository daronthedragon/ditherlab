#!/usr/bin/env node
/* Tiny static server for the ditherlab web UI (no deps).
 * The UI also works by double-clicking web/index.html; this exists for
 * browsers with strict file:// policies and for LAN use. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || process.argv[2] || 8747);
const OPEN = process.env.DITHERLAB_NO_OPEN ? false : true;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") { res.writeHead(302, { location: "/web/" }); res.end(); return; }
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || file.includes("node_modules")) {
    res.writeHead(403); res.end("no"); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT, () => {
  const url = "http://localhost:" + PORT + "/web/";
  console.log("ditherlab UI → " + url);
  if (OPEN) {
    const { spawn } = require("child_process");
    const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
    try { spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).unref(); } catch (e) { /* headless: fine */ }
  }
});
