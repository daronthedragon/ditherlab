/*
 * ditherlab term — real images inside the terminal, and capability detection.
 *   sixel(img)  → DCS sixel stream (palette ≤ 256, dithered by the caller)
 *   kitty(png)  → kitty graphics protocol (chunked base64 PNG)
 *   iterm(png)  → iTerm2 inline image (OSC 1337)
 *   detect()    → { truecolor, kitty, iterm, sixel, unicode, columns, program }
 *   decodeSixel(str) → { width, height, indices, palette } (for tests/round-trips)
 * Node-only (env/tty), zero deps.
 */
"use strict";

// ---------------------------------------------------------------- sixel

// img: RGBA whose pixels already come from a ≤256-color palette (core.ditherRGB
// returns .indices and .palette — pass that result straight in).
function sixel(q, opts) {
  opts = opts || {};
  const { width: w, height: h, indices, palette } = q;
  if (!indices || !palette) throw new Error("sixel needs a palettized image (ditherRGB result with indices + palette)");
  if (palette.length > 256) throw new Error("sixel palette must be ≤ 256 colors");
  let out = "\x1bP0;1;0q" + '"1;1;' + w + ";" + h;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i];
    out += "#" + i + ";2;" + Math.round((c[0] * 100) / 255) + ";" + Math.round((c[1] * 100) / 255) + ";" + Math.round((c[2] * 100) / 255);
  }
  const row = new Uint8Array(w);
  for (let y0 = 0; y0 < h; y0 += 6) {
    const used = new Set();
    for (let y = y0; y < Math.min(h, y0 + 6); y++) for (let x = 0; x < w; x++) used.add(indices[y * w + x]);
    let first = true;
    for (const ci of used) {
      row.fill(0);
      for (let y = y0; y < Math.min(h, y0 + 6); y++) for (let x = 0; x < w; x++) if (indices[y * w + x] === ci) row[x] |= 1 << (y - y0);
      // skip colors that are entirely absent... (they are in `used`, so at least one bit is set)
      out += (first ? "" : "$") + "#" + ci;
      first = false;
      let x = 0;
      while (x < w) {
        const v = row[x]; let n = 1;
        while (x + n < w && row[x + n] === v) n++;
        const ch = String.fromCharCode(63 + v);
        out += n >= 3 ? "!" + n + ch : ch.repeat(n);
        x += n;
      }
    }
    out += "-";
  }
  return out + "\x1b\\";
}

// Decoder for verification: handles the subset the encoder emits (plus plain
// repeated chars and absent raster attributes).
function decodeSixel(str) {
  const m = /\x1bP[^q]*q([\s\S]*?)\x1b\\/.exec(str);
  if (!m) throw new Error("not a sixel stream");
  let s = m[1], i = 0, w = 0, h = 0;
  const ra = /^"(\d+);(\d+);(\d+);(\d+)/.exec(s);
  if (ra) { w = +ra[3]; h = +ra[4]; i = ra[0].length; }
  const palette = [];
  const cells = new Map(); // y*w+x → color
  let color = 0, x = 0, band = 0, maxX = 0, maxY = 0;
  const put = (bits, n) => {
    for (let k = 0; k < n; k++) {
      for (let b = 0; b < 6; b++) if (bits & (1 << b)) { const y = band * 6 + b; cells.set(y + ":" + x, color); if (y + 1 > maxY) maxY = y + 1; }
      x++; if (x > maxX) maxX = x;
    }
  };
  while (i < s.length) {
    const c = s[i];
    if (c === "#") {
      const mm = /^#(\d+)(?:;(\d+);(\d+);(\d+);(\d+))?/.exec(s.slice(i));
      if (mm[2] !== undefined) palette[+mm[1]] = [Math.round((+mm[3] * 255) / 100), Math.round((+mm[4] * 255) / 100), Math.round((+mm[5] * 255) / 100)];
      else color = +mm[1];
      i += mm[0].length;
    } else if (c === "!") {
      const mm = /^!(\d+)(.)/.exec(s.slice(i)); put(mm[2].charCodeAt(0) - 63, +mm[1]); i += mm[0].length;
    } else if (c === "$") { x = 0; i++; }
    else if (c === "-") { band++; x = 0; i++; }
    else if (c === "\n" || c === "\r") i++;
    else { const code = c.charCodeAt(0); if (code >= 63 && code <= 126) put(code - 63, 1); i++; }
  }
  if (!w) { w = maxX; h = maxY; }
  const indices = new Uint8Array(w * h);
  for (const [k, v] of cells) { const [y, xx] = k.split(":").map(Number); if (xx < w && y < h) indices[y * w + xx] = v; }
  return { width: w, height: h, indices, palette };
}

// ---------------------------------------------------------------- kitty / iTerm2

function kitty(pngBuffer, opts) {
  opts = opts || {};
  const b64 = Buffer.from(pngBuffer).toString("base64");
  const chunks = [];
  for (let i = 0; i < b64.length; i += 4096) chunks.push(b64.slice(i, i + 4096));
  let out = "";
  chunks.forEach((c, idx) => {
    const more = idx < chunks.length - 1 ? 1 : 0;
    const head = idx === 0 ? "a=T,f=100,q=2" + (opts.cols ? ",c=" + opts.cols : "") + (opts.rows ? ",r=" + opts.rows : "") + ",m=" + more : "m=" + more;
    out += "\x1b_G" + head + ";" + c + "\x1b\\";
  });
  return out;
}

function iterm(pngBuffer, opts) {
  opts = opts || {};
  const b64 = Buffer.from(pngBuffer).toString("base64");
  const args = ["inline=1", "size=" + pngBuffer.length, "preserveAspectRatio=1"];
  if (opts.cols) args.push("width=" + opts.cols);
  if (opts.rows) args.push("height=" + opts.rows);
  if (opts.name) args.push("name=" + Buffer.from(opts.name).toString("base64"));
  return "\x1b]1337;File=" + args.join(";") + ":" + b64 + "\x07";
}

// ---------------------------------------------------------------- detection

// Static heuristics from the environment (no terminal round trip).
function detectEnv(env) {
  env = env || process.env;
  const term = (env.TERM || "").toLowerCase(), prog = (env.TERM_PROGRAM || "").toLowerCase();
  const colorterm = (env.COLORTERM || "").toLowerCase();
  const wt = !!env.WT_SESSION, kittyEnv = !!env.KITTY_WINDOW_ID || term.includes("kitty") || prog === "wezterm" || prog === "ghostty" || !!env.GHOSTTY_RESOURCES_DIR;
  const itermEnv = prog === "iterm.app" || prog === "wezterm" || !!env.ITERM_SESSION_ID;
  const truecolor = colorterm === "truecolor" || colorterm === "24bit" || wt || kittyEnv || itermEnv || prog === "vscode" || prog === "hyper" || term.includes("direct") || term.includes("256color") && !!env.TMUX === false && (wt || prog !== "");
  const sixelLikely = term.includes("sixel") || term.includes("mlterm") || term.includes("foot") || prog === "wezterm" || prog === "mintty" || wt;
  const unicode = !/^(dumb|linux)$/.test(term) && !(process.platform === "win32" && !wt && !term && !prog && !env.WSL_DISTRO_NAME);
  return {
    program: env.TERM_PROGRAM || (wt ? "Windows Terminal" : env.KITTY_WINDOW_ID ? "kitty" : term || "unknown"),
    truecolor: !!truecolor, kitty: kittyEnv, iterm: itermEnv, sixel: sixelLikely ? "likely" : false, unicode,
    columns: process.stdout.columns || null, rows: process.stdout.rows || null, tmux: !!env.TMUX,
  };
}

// Ask the terminal directly (DA1 → sixel attr 4; kitty graphics query). Only
// when stdin/stdout are TTYs; resolves quickly either way.
function detect(opts) {
  opts = opts || {};
  const base = detectEnv(opts.env);
  const inp = process.stdin, out = process.stdout;
  if (!inp.isTTY || !out.isTTY || opts.noQuery) return Promise.resolve(base);
  return new Promise((resolve) => {
    let buf = "", done = false;
    const finish = () => {
      if (done) return; done = true;
      try { inp.setRawMode(false); inp.pause(); inp.removeListener("data", onData); } catch (e) { /* ignore */ }
      const da = /\x1b\[\?([\d;]+)c/.exec(buf);
      if (da) { const attrs = da[1].split(";").map(Number); base.sixel = attrs.includes(4); base.da1 = attrs; }
      if (/\x1b_Gi=31;OK\x1b\\/.test(buf)) base.kitty = true;
      else if (/\x1b_Gi=31;/.test(buf)) base.kitty = false;
      resolve(base);
    };
    const onData = (d) => { buf += d.toString("utf8"); if (/\x1b\[\?[\d;]+c/.test(buf) && (/\x1b_Gi=31;/.test(buf) || !base.kitty)) finish(); };
    try { inp.setRawMode(true); inp.resume(); inp.on("data", onData); } catch (e) { return resolve(base); }
    // kitty query (1x1 transparent png, a=q → reply, never displays) then DA1
    const png1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    out.write("\x1b_Gi=31,a=q,f=100,s=1,v=1;" + png1.toString("base64") + "\x1b\\\x1b[c");
    setTimeout(finish, opts.timeout || 250);
  });
}

// Pick the best protocol for this terminal (or a text fallback).
function bestProtocol(caps) {
  if (caps.kitty === true) return "kitty";
  if (caps.iterm) return "iterm";
  if (caps.sixel === true || caps.sixel === "likely") return "sixel";
  return caps.truecolor ? "symbols" : "braille";
}

module.exports = { sixel, decodeSixel, kitty, iterm, detectEnv, detect, bestProtocol };
