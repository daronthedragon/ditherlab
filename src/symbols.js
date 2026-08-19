/*
 * ditherlab symbols — a resolution-independent symbol library and the
 * per-cell matcher behind `symbols` mode (and the rasterizer's Unicode glyphs).
 * Each symbol is a predicate on normalized cell coordinates (u right, v down,
 * both 0..1) so it can be sampled at any cell size. Browser global
 * `DitherSymbols` or CJS require.
 */
"use strict";
const DitherSymbols = (() => {
  const isNode = typeof module !== "undefined" && module.exports;
  const FONT = isNode ? require("./font5x7.js") : Font5x7;

  // ------------------------------------------------ predicates
  const P = {};
  P[" "] = () => false;
  P["█"] = () => true;
  P["▀"] = (u, v) => v < 0.5; P["▄"] = (u, v) => v >= 0.5; P["▌"] = (u) => u < 0.5; P["▐"] = (u) => u >= 0.5;
  // eighth blocks (lower k/8 and left k/8)
  const lower = ["▁", "▂", "▃", "▄", "▅", "▆", "▇"];
  lower.forEach((ch, i) => { const k = (i + 1) / 8; P[ch] = (u, v) => v >= 1 - k; });
  const left = ["▏", "▎", "▍", "▌", "▋", "▊", "▉"];
  left.forEach((ch, i) => { const k = (i + 1) / 8; P[ch] = (u) => u < k; });
  P["▔"] = (u, v) => v < 1 / 8; P["▕"] = (u) => u >= 7 / 8;
  // quadrants (mask TL=1 TR=2 BL=4 BR=8)
  const Q = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";
  for (let m = 1; m < 15; m++) {
    if (m === 3 || m === 5 || m === 10 || m === 12) continue; // already defined as half blocks
    P[Q[m]] = (u, v) => { const bit = (u < 0.5 ? 0 : 1) + (v < 0.5 ? 0 : 2); return !!(m & (1 << bit)); };
  }
  // shades as ordered patterns
  P["░"] = (u, v) => (((u * 4) | 0) + ((v * 8) | 0)) % 4 === 0;
  P["▒"] = (u, v) => ((((u * 4) | 0) + ((v * 8) | 0)) & 1) === 0;
  P["▓"] = (u, v) => (((u * 4) | 0) + ((v * 8) | 0)) % 4 !== 3;
  // triangles, diamonds, circles, lines (cell aspect ≈ 1:2 is folded into the shapes)
  P["◢"] = (u, v) => v >= 1 - u; P["◣"] = (u, v) => v >= u; P["◤"] = (u, v) => v <= 1 - u; P["◥"] = (u, v) => v <= u;
  P["▲"] = (u, v) => v >= 0.15 && Math.abs(u - 0.5) <= ((v - 0.15) / 0.85) * 0.5;
  P["▼"] = (u, v) => v <= 0.85 && Math.abs(u - 0.5) <= ((0.85 - v) / 0.85) * 0.5;
  P["◀"] = (u, v) => u >= 0.1 && Math.abs(v - 0.5) <= ((u - 0.1) / 0.9) * 0.5;
  P["▶"] = (u, v) => u <= 0.9 && Math.abs(v - 0.5) <= ((0.9 - u) / 0.9) * 0.5;
  P["◆"] = (u, v) => Math.abs(u - 0.5) + Math.abs(v - 0.5) * 1.0 <= 0.5;
  P["●"] = (u, v) => (u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5) * 4 <= 0.46 * 0.46;
  P["○"] = (u, v) => { const r = Math.sqrt((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5) * 4); return r <= 0.46 && r >= 0.3; };
  P["╱"] = (u, v) => Math.abs(1 - v - u) < 0.18; P["╲"] = (u, v) => Math.abs(v - u) < 0.18; P["╳"] = (u, v) => P["╱"](u, v) || P["╲"](u, v);
  P["─"] = (u, v) => Math.abs(v - 0.5) < 0.08; P["│"] = (u) => Math.abs(u - 0.5) < 0.16; P["┼"] = (u, v) => P["─"](u, v) || P["│"](u, v);
  P["┌"] = (u, v) => (Math.abs(v - 0.5) < 0.08 && u >= 0.5) || (Math.abs(u - 0.5) < 0.16 && v >= 0.5);
  P["┐"] = (u, v) => (Math.abs(v - 0.5) < 0.08 && u <= 0.5) || (Math.abs(u - 0.5) < 0.16 && v >= 0.5);
  P["└"] = (u, v) => (Math.abs(v - 0.5) < 0.08 && u >= 0.5) || (Math.abs(u - 0.5) < 0.16 && v <= 0.5);
  P["┘"] = (u, v) => (Math.abs(v - 0.5) < 0.08 && u <= 0.5) || (Math.abs(u - 0.5) < 0.16 && v <= 0.5);
  P["━"] = (u, v) => Math.abs(v - 0.5) < 0.14; P["┃"] = (u) => Math.abs(u - 0.5) < 0.26;
  // braille: 2×4 dots; dot (dx,dy) fills the cell region [dx/2,(dx+1)/2) × [dy/4,(dy+1)/4) minus a margin
  const BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];
  const brailleMask = (bits) => (u, v) => { const dx = u < 0.5 ? 0 : 1, dy = Math.min(3, (v * 4) | 0); if (!(bits & BITS[dy][dx])) return false; const lu = (u - dx * 0.5) * 2, lv = v * 4 - dy; return lu > 0.12 && lu < 0.88 && lv > 0.12 && lv < 0.88; };
  const BRAILLE = []; for (let b = 1; b < 256; b++) BRAILLE.push(String.fromCharCode(0x2800 + b));
  for (let b = 1; b < 256; b++) P[String.fromCharCode(0x2800 + b)] = brailleMask(b);
  // sextants: 2×3
  const sextantChar = (n) => n === 0 ? " " : n === 63 ? "█" : n === 21 ? "▌" : n === 42 ? "▐" : String.fromCodePoint(0x1fb00 + n - 1 - (n > 21 ? 1 : 0) - (n > 42 ? 1 : 0));
  const SEXTANTS = [];
  for (let n = 1; n < 63; n++) { if (n === 21 || n === 42) continue; const ch = sextantChar(n); SEXTANTS.push(ch); P[ch] = (u, v) => { const dx = u < 0.5 ? 0 : 1, dy = Math.min(2, (v * 3) | 0); return !!(n & (1 << (dy * 2 + dx))); }; }
  // ASCII from the 5x7 font (glyph occupies the top ~85% of the cell, left ~85%)
  const ASCII = [];
  for (const ch of Object.keys(FONT)) {
    if (ch === " ") continue;
    ASCII.push(ch);
    const gl = FONT[ch];
    P[ch] = (u, v) => { if (u >= 0.85 || v >= 0.85) return false; const col = Math.min(4, ((u / 0.85) * 5) | 0), bit = Math.min(6, ((v / 0.85) * 7) | 0); return !!(gl[col] & (1 << bit)); };
  }

  const SETS = {
    blocks: [" ", "█", "▀", "▄", "▌", "▐", ...lower.filter((c) => c !== "▄"), ...left.filter((c) => c !== "▌"), "▔", "▕", "▘", "▝", "▖", "▗", "▚", "▞", "▛", "▜", "▙", "▟", "░", "▒", "▓"],
    geometric: ["◢", "◣", "◤", "◥", "▲", "▼", "◀", "▶", "◆", "●"],
    lines: ["○", "╱", "╲", "╳", "─", "│", "┼", "┌", "┐", "└", "┘", "━", "┃"],
    braille: BRAILLE,
    sextant: SEXTANTS,
    ascii: ASCII,
  };
  const DEFAULT_SETS = ["blocks", "geometric", "braille"];

  // Build masks for a set list at a cell size. Cached by key.
  const cache = new Map();
  function library(sets, cw, ch, atlas) {
    sets = sets && sets.length ? sets : DEFAULT_SETS;
    const key = sets.join(",") + "|" + cw + "x" + ch + "|" + (atlas ? "atlas" : "");
    if (cache.has(key)) return cache.get(key);
    const out = [], seen = new Set();
    const add = (chr, pred) => {
      if (seen.has(chr)) return;
      seen.add(chr);
      const on = [];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (pred((x + 0.5) / cw, (y + 0.5) / ch)) on.push(y * cw + x);
      out.push({ ch: chr, on, ink: on.length });
    };
    add(" ", P[" "]);
    for (const name of sets) {
      if (name === "ascii" && atlas) {
        // atlas glyphs sampled down to the cell
        const [aw, ah] = atlas.cell, bpr = Math.ceil(aw / 8);
        for (const chr of Object.keys(atlas.glyphs)) {
          if (chr === " ") continue;
          const hex = atlas.glyphs[chr];
          const bit = (x, y) => { const b = parseInt(hex.substr((y * bpr + (x >> 3)) * 2, 2), 16) || 0; return !!(b & (0x80 >> (x & 7))); };
          add(chr, (u, v) => bit(Math.min(aw - 1, (u * aw) | 0), Math.min(ah - 1, (v * ah) | 0)));
        }
        continue;
      }
      const list = SETS[name];
      if (!list) throw new Error("unknown symbol set: " + name + " (have: " + Object.keys(SETS).join(", ") + ")");
      for (const chr of list) add(chr, P[chr]);
    }
    cache.set(key, out);
    return out;
  }

  function parseSets(spec) {
    if (!spec) return DEFAULT_SETS.slice();
    if (Array.isArray(spec)) return spec;
    if (spec === "all") return Object.keys(SETS);
    return String(spec).split(/[,\s+]+/).filter(Boolean);
  }

  // Mask for rasterizing one character at cw×ch, or null if unknown.
  function maskFor(ch, cw, ch2) {
    const pred = P[ch];
    if (!pred) return null;
    const m = new Uint8Array(cw * ch2);
    for (let y = 0; y < ch2; y++) for (let x = 0; x < cw; x++) if (pred((x + 0.5) / cw, (y + 0.5) / ch2)) m[y * cw + x] = 1;
    return m;
  }

  return { P, SETS, DEFAULT_SETS, library, parseSets, maskFor };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DitherSymbols;
