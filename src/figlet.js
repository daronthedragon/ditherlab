/* ditherlab — FIGlet engine: parse .flf fonts, render with full horizontal smushing.
   Follows the FIGfont v2 spec (figfont.txt) and matches figlet/pyfiglet output for
   left-to-right fonts. Zero dependencies; shared by Node and the browser. */
const Figlet = (() => {
  "use strict";
  const SM_EQUAL = 1, SM_LOWLINE = 2, SM_HIERARCHY = 4, SM_PAIR = 8, SM_BIGX = 16, SM_HARDBLANK = 32, SM_KERN = 64, SM_SMUSH = 128;
  const GERMAN = [196, 214, 220, 228, 246, 252, 223];

  // Parse an .flf file (string) into { hardblank, height, baseline, maxLength, oldLayout, smushMode, direction, comment, chars: Map(code -> [rows]), widths }
  function parse(text, name) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const lines = text.split(/\r?\n/);
    const header = lines[0] || "";
    const m = /^([ft]lf2a)(.)\s*(.*)$/.exec(header);
    if (!m) throw new Error("not a FIGfont (bad header)" + (name ? ": " + name : ""));
    const hardblank = m[2];
    const nums = m[3].trim().split(/\s+/).map(Number);
    const height = nums[0] | 0, baseline = nums[1] | 0, maxLength = nums[2] | 0, oldLayout = nums[3] | 0, commentLines = nums[4] | 0;
    const direction = nums.length > 5 && !Number.isNaN(nums[5]) ? nums[5] | 0 : 0;
    let smushMode;
    if (nums.length > 6 && !Number.isNaN(nums[6])) smushMode = nums[6] | 0;
    else if (oldLayout === 0) smushMode = SM_KERN;
    else if (oldLayout < 0) smushMode = 0;
    else smushMode = (oldLayout & 31) | SM_SMUSH; // old layouts carry rules 1–5 only (figlet.c, pyfiglet)
    if (!height || height < 1) throw new Error("FIGfont with no height" + (name ? ": " + name : ""));
    const comment = lines.slice(1, 1 + commentLines).join("\n");
    let pos = 1 + commentLines;
    const chars = new Map();
    const readChar = () => {
      if (pos + height > lines.length) return null;
      const rows = [];
      for (let r = 0; r < height; r++) {
        let line = lines[pos++];
        if (line == null) return null;
        line = line.replace(/\s+$/, "");
        const end = line.charAt(line.length - 1);
        // strip one or two endmarks (two close the glyph) — like pyfiglet, so a glyph drawn with the endmark char itself survives
        if (end && end !== " ") { let e = line.length, n = 0; while (e > 0 && n < 2 && line.charAt(e - 1) === end) { e--; n++; } line = line.slice(0, e); }
        rows.push(line);
      }
      const w = Math.max.apply(null, rows.map((r) => r.length));
      return rows.map((r) => r + " ".repeat(w - r.length));
    };
    for (let code = 32; code <= 126; code++) { const g = readChar(); if (!g) break; chars.set(code, g); }
    for (const code of GERMAN) { const g = readChar(); if (!g) break; chars.set(code, g); }
    // code-tagged characters: "<code> [comment]" then <height> rows
    while (pos < lines.length) {
      const tag = (lines[pos] || "").trim();
      if (!tag) { pos++; continue; }
      const t = /^(-?0x[0-9a-fA-F]+|-?0[0-7]+|-?\d+)/.exec(tag);
      if (!t) break;
      pos++;
      const s = t[1];
      const code = /^-?0x/i.test(s) ? parseInt(s, 16) : /^-?0[0-7]+$/.test(s) && s.length > 1 ? parseInt(s, 8) : parseInt(s, 10);
      const g = readChar();
      if (!g) break;
      if (code >= 0) chars.set(code, g);
    }
    return { name: name || "", hardblank, height, baseline, maxLength, oldLayout, smushMode, direction, comment, chars };
  }

  // Serialize a parsed font back to .flf (used to bundle trimmed fonts).
  function serialize(font, codes) {
    const hb = font.hardblank;
    const header = "flf2a" + hb + " " + [font.height, font.baseline, font.maxLength, font.oldLayout, font.comment ? font.comment.split("\n").length : 0, font.direction, font.smushMode].join(" ");
    const out = [header];
    if (font.comment) out.push(font.comment);
    const emit = (g) => { for (let r = 0; r < g.length; r++) out.push(g[r] + (r === g.length - 1 ? "@@" : "@")); };
    const blank = Array.from({ length: font.height }, () => "");
    for (let c = 32; c <= 126; c++) emit(font.chars.get(c) || blank);
    for (const c of GERMAN) emit(font.chars.get(c) || blank);
    for (const c of codes || []) if (c > 126 && GERMAN.indexOf(c) < 0 && font.chars.has(c)) { out.push(String(c)); emit(font.chars.get(c)); }
    return out.join("\n") + "\n";
  }

  function smushChars(font, left, right, prevW, curW) {
    const hb = font.hardblank, mode = font.smushMode;
    if (left === " " || left === "") return right;
    if (right === " ") return left;
    if (prevW < 2 || curW < 2) return null; // no overlap with 1-wide glyphs
    if ((mode & SM_SMUSH) === 0) return null; // kerning only
    if ((mode & 63) === 0) { // universal smushing
      if (left === hb) return right;
      if (right === hb) return left;
      return font.direction === 1 ? left : right;
    }
    if (mode & SM_HARDBLANK) { if (left === hb && right === hb) return left; }
    if (left === hb || right === hb) return null;
    if (mode & SM_EQUAL) { if (left === right) return left; }
    if (mode & SM_LOWLINE) {
      if (left === "_" && "|/\\[]{}()<>".indexOf(right) >= 0) return right;
      if (right === "_" && "|/\\[]{}()<>".indexOf(left) >= 0) return left;
    }
    if (mode & SM_HIERARCHY) {
      const H = ["|", "/\\", "[]", "{}", "()", "<>"];
      const rank = (c) => { for (let i = 0; i < H.length; i++) if (H[i].indexOf(c) >= 0) return i; return -1; };
      const rl = rank(left), rr = rank(right);
      if (rl >= 0 && rr >= 0 && rl !== rr) return rl < rr ? right : left;
    }
    if (mode & SM_PAIR) {
      const p = left + right, q = right + left;
      if (p === "[]" || p === "{}" || p === "()" || q === "[]" || q === "{}" || q === "()") return "|";
    }
    if (mode & SM_BIGX) {
      if (left === "/" && right === "\\") return "|";
      if (left === "\\" && right === "/") return "Y";
      if (left === ">" && right === "<") return "X";
    }
    return null;
  }

  function smushAmount(font, buffer, glyph, prevW, curW) {
    if ((font.smushMode & (SM_SMUSH | SM_KERN)) === 0) return 0;
    let maxSmush = curW;
    for (let row = 0; row < font.height; row++) {
      const rtl = font.direction === 1;
      const L = rtl ? glyph[row] : buffer[row], R = rtl ? buffer[row] : glyph[row];
      let linebd = L.replace(/\s+$/, "").length - 1;
      let ch1;
      if (linebd < 0) linebd = 0;
      if (linebd < L.length) ch1 = L.charAt(linebd); else { linebd = 0; ch1 = ""; }
      let charbd = R.length - R.replace(/^\s+/, "").length, ch2;
      if (charbd < R.length) ch2 = R.charAt(charbd); else { charbd = R.length; ch2 = ""; }
      let amt = charbd + L.length - 1 - linebd;
      if (ch1 === "" || ch1 === " ") amt++;
      else if (ch2 !== "" && smushChars(font, ch1, ch2, prevW, curW) != null) amt++;
      if (amt < maxSmush) maxSmush = amt;
    }
    return Math.max(0, maxSmush);
  }

  // Render one line of text (no wrapping) → array of `height` strings, hardblanks still in place.
  function renderLine(font, text) {
    const buffer = Array.from({ length: font.height }, () => "");
    let prevW = 0;
    for (const ch of text) {
      let code = ch.codePointAt(0);
      let glyph = font.chars.get(code);
      if (!glyph) {
        // graceful fallbacks: tab → space, unknown → skip (figlet prints nothing for missing glyphs)
        if (code === 9) { glyph = font.chars.get(32); code = 32; }
        if (!glyph) continue;
      }
      const curW = glyph[0].length;
      const maxSmush = smushAmount(font, buffer, glyph, prevW, curW);
      for (let row = 0; row < font.height; row++) {
        const rtl = font.direction === 1;
        const left = rtl ? glyph[row] : buffer[row];
        const right = rtl ? buffer[row] : glyph[row];
        const arr = left.split("");
        for (let i = 0; i < maxSmush; i++) {
          const idx = left.length - maxSmush + i;
          const l = idx >= 0 && idx < left.length ? left.charAt(idx) : "";
          const s = smushChars(font, l, right.charAt(i), prevW, curW);
          if (idx >= 0 && idx < arr.length) arr[idx] = s == null ? arr[idx] : s;
        }
        buffer[row] = arr.join("") + right.slice(maxSmush);
      }
      prevW = curW;
    }
    return buffer;
  }

  function lineWidth(rows) { return rows.reduce((m, r) => Math.max(m, r.length), 0); }

  // Word-wrap a string at `width` columns (figlet -w): greedy on spaces, hard-break overlong words.
  function wrapWords(font, text, width) {
    const out = [];
    for (const para of text.split("\n")) {
      const words = para.split(" ");
      let cur = "";
      const flush = () => { out.push(cur); cur = ""; };
      for (const w of words) {
        const cand = cur ? cur + " " + w : w;
        if (lineWidth(renderLine(font, cand)) <= width || !cur && lineWidth(renderLine(font, w)) <= width) { cur = cand; continue; }
        if (cur) flush();
        // word alone too wide: hard-break by characters
        let piece = "";
        for (const ch of w) {
          const c2 = piece + ch;
          if (piece && lineWidth(renderLine(font, c2)) > width) { out.push(piece); piece = ch; } else piece = c2;
        }
        cur = piece;
      }
      flush();
    }
    return out;
  }

  /* render(text, font, opts) → string
     opts.width   : wrap width in columns (0/undefined = no wrap)
     opts.justify : "left" | "center" | "right" (needs width for center/right; defaults to 80)
     opts.trim    : strip blank leading/trailing rows (default true)
     opts.keepTrailing : keep trailing spaces on rows (default false) */
  function render(text, font, opts) {
    opts = opts || {};
    if (typeof font === "string") font = parse(font);
    text = String(text == null ? "" : text).replace(/\r\n?/g, "\n").replace(/\t/g, " ");
    const width = opts.width | 0;
    const lines = width > 0 ? wrapWords(font, text, width) : text.split("\n");
    let rows = [];
    for (const ln of lines) {
      const r = renderLine(font, ln);
      const w = lineWidth(r);
      const tw = width > 0 ? width : (opts.justify && opts.justify !== "left" ? 80 : w);
      let pad = 0;
      if (opts.justify === "center") pad = Math.max(0, Math.floor((tw - w) / 2));
      else if (opts.justify === "right") pad = Math.max(0, tw - w);
      for (const s of r) rows.push(" ".repeat(pad) + s.split(font.hardblank).join(" "));
    }
    if (opts.trim !== false) { while (rows.length && !rows[0].trim()) rows.shift(); while (rows.length && !rows[rows.length - 1].trim()) rows.pop(); }
    if (!opts.keepTrailing) rows = rows.map((s) => s.replace(/\s+$/, ""));
    return rows.join("\n");
  }

  // Font registry: bundled fonts (src/figfonts.js) + anything loaded at runtime.
  const registry = new Map();
  const parsed = new Map();
  function register(name, flfText) { registry.set(name.toLowerCase(), flfText); parsed.delete(name.toLowerCase()); }
  function registerAll(map) { for (const k in map) register(k, map[k]); }
  function names() { return Array.from(registry.keys()).sort(); }
  function has(name) { return registry.has(String(name).toLowerCase()); }
  function font(name) {
    const key = String(name).toLowerCase().replace(/\.flf$/, "");
    if (!registry.has(key)) throw new Error("unknown FIGlet font: " + name + " (have: " + names().join(", ") + ")");
    if (!parsed.has(key)) parsed.set(key, parse(registry.get(key), key));
    return parsed.get(key);
  }
  // Glyph preview for docs/UI: the font's name rendered in itself.
  function sample(name, text) { return render(text || name, font(name)); }

  // Parse a font from raw bytes (Uint8Array/Buffer): UTF-8 when valid, else Latin-1; zip-compressed
  // .flf (the figlet convention: a zip whose first entry is the font) is inflated in Node.
  function fromBytes(bytes, name) {
    let b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4) {
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const method = dv.getUint16(8, true), csize = dv.getUint32(18, true), nlen = dv.getUint16(26, true), xlen = dv.getUint16(28, true);
      const start = 30 + nlen + xlen;
      const payload = b.subarray(start, start + csize);
      if (method === 0) b = payload;
      else if (method === 8) {
        if (typeof require !== "function") throw new Error("zipped FIGlet fonts need Node (zlib) — unzip " + (name || "the font") + " first");
        b = new Uint8Array(require("zlib").inflateRawSync(Buffer.from(payload)));
      } else throw new Error("unsupported zip compression in FIGlet font" + (name ? ": " + name : ""));
    }
    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { text = Array.from(b, (c) => String.fromCharCode(c)).join(""); }
    return parse(text, name);
  }

  return { parse, fromBytes, serialize, render, renderLine, smushChars, smushAmount, register, registerAll, names, has, font, sample, GERMAN,
    SM: { EQUAL: SM_EQUAL, LOWLINE: SM_LOWLINE, HIERARCHY: SM_HIERARCHY, PAIR: SM_PAIR, BIGX: SM_BIGX, HARDBLANK: SM_HARDBLANK, KERN: SM_KERN, SMUSH: SM_SMUSH } };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Figlet;
