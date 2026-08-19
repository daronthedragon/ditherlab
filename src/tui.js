/*
 * ditherlab tui — an interactive terminal explorer. Raw-mode keys change the
 * mode, width, algorithm, tone, palette and theme; the art re-renders in
 * place. Node-only, zero deps (process.stdin.setRawMode).
 */
"use strict";
const fs = require("fs");
const core = require("./core.js");
const codec = require("./artcodec.js");
const themes = require("./themes.js");

function cycle(list, cur, dir) { const i = Math.max(0, list.indexOf(cur)); return list[(i + dir + list.length) % list.length]; }

function run(img, opts, name) {
  const out = process.stdout, inp = process.stdin;
  if (!inp.isTTY || !out.isTTY) throw new Error("tui needs an interactive terminal");
  const S = Object.assign({ mode: "braille", width: Math.max(20, (out.columns || 80) - 2), alg: "floyd-steinberg", contrast: 0, sharpen: 0, brightness: 0, strength: 1, threshold: 0.5, palette: "", charset: "classic", invert: false, paper: false, levels: false, localContrast: 0, symbols: "blocks,geometric,braille", mono: false }, opts || {});
  const PALS = ["", ...Object.keys(core.PALETTES), "auto:8"];
  const THEMES = themes.all().map((t) => t.name);
  let themeIdx = -1, status = "", lastArt = "";
  const render = () => {
    const maxRows = Math.max(4, (out.rows || 24) - 3);
    let o = Object.assign({}, S, { palette: S.palette || undefined, width: S.width, maxRows });
    let art = codec.render(img, o);
    let rows = art.split("\n").length;
    let w = S.width;
    while (rows > maxRows && w > 8) { w = Math.max(8, Math.floor((w * maxRows) / rows) - 1); art = codec.render(img, Object.assign({}, o, { width: w })); rows = art.split("\n").length; }
    lastArt = art;
    const fitNote = w !== S.width ? " (fit→" + w + ")" : "";
    out.write("\x1b[H\x1b[2J" + art + "\n");
    const line = ("[" + S.mode + "] w " + S.width + fitNote + " · " + S.alg + " · c " + S.contrast.toFixed(2) + " s " + S.sharpen.toFixed(1) + (S.palette ? " · p " + S.palette : "") + (S.levels ? " · levels" : "") + (S.localContrast ? " · clahe " + S.localContrast.toFixed(1) : "") + (S.invert ? " · inv" : "") + (S.mono ? " · mono" : "") + (themeIdx >= 0 ? " · theme " + THEMES[themeIdx] : "") + "   " + status).slice(0, (out.columns || 80) - 1);
    out.write("\x1b[7m" + line + "\x1b[0m\n" + "m/M mode  [/] width  a/A alg  c/C contrast  s/S sharpen  p/P palette  t/T theme  l levels  k/K clahe  i invert  o mono  r reset  w write  e cli  q quit");
    status = "";
  };
  const cli = () => {
    const parts = ["ditherlab", S.mode, JSON.stringify(name || "image"), "-w", S.width];
    if (S.alg !== "floyd-steinberg") parts.push("-a", S.alg);
    if (S.contrast) parts.push("--contrast", +S.contrast.toFixed(2));
    if (S.sharpen) parts.push("--sharpen", +S.sharpen.toFixed(1));
    if (S.palette) parts.push("-p", S.palette);
    if (S.levels) parts.push("--levels");
    if (S.localContrast) parts.push("--clahe", +S.localContrast.toFixed(1));
    if (S.invert) parts.push("--invert");
    if (S.mono) parts.push("--mono");
    if (S.charset !== "classic") parts.push("-c", S.charset);
    return parts.join(" ");
  };
  inp.setRawMode(true); inp.resume(); inp.setEncoding("utf8");
  out.write("\x1b[?25l");
  const quit = () => { inp.setRawMode(false); out.write("\x1b[?25h\x1b[0m\n" + cli() + "\n"); process.exit(0); };
  inp.on("data", (k) => {
    if (k === "q" || k === "" || k === "") return quit();
    if (k === "m") S.mode = cycle(codec.MODES, S.mode, 1); else if (k === "M") S.mode = cycle(codec.MODES, S.mode, -1);
    else if (k === "]") S.width = Math.min(400, S.width + 4); else if (k === "[") S.width = Math.max(8, S.width - 4);
    else if (k === "a") S.alg = cycle(core.ALGORITHMS, S.alg, 1); else if (k === "A") S.alg = cycle(core.ALGORITHMS, S.alg, -1);
    else if (k === "c") S.contrast = Math.min(0.95, S.contrast + 0.05); else if (k === "C") S.contrast = Math.max(-0.95, S.contrast - 0.05);
    else if (k === "s") S.sharpen = Math.min(2, S.sharpen + 0.2); else if (k === "S") S.sharpen = Math.max(0, S.sharpen - 0.2);
    else if (k === "p") S.palette = cycle(PALS, S.palette, 1); else if (k === "P") S.palette = cycle(PALS, S.palette, -1);
    else if (k === "t" || k === "T") { themeIdx = (themeIdx + (k === "t" ? 1 : -1) + THEMES.length) % THEMES.length; Object.assign(S, themes.get(THEMES[themeIdx]).settings); }
    else if (k === "l") S.levels = !S.levels;
    else if (k === "k") S.localContrast = Math.min(1, +(S.localContrast + 0.2).toFixed(1)); else if (k === "K") S.localContrast = Math.max(0, +(S.localContrast - 0.2).toFixed(1));
    else if (k === "i") S.invert = !S.invert; else if (k === "o") S.mono = !S.mono;
    else if (k === "r") { Object.assign(S, { alg: "floyd-steinberg", contrast: 0, sharpen: 0, palette: "", invert: false, levels: false, localContrast: 0, mono: false }); themeIdx = -1; }
    else if (k === "w") { const f = "ditherlab-" + S.mode + ".txt"; fs.writeFileSync(f, codec.stripAnsi(lastArt) + "\n"); status = "wrote " + f; }
    else if (k === "e") { status = cli(); }
    else return;
    render();
  });
  out.on("resize", render);
  render();
}

module.exports = { run };
