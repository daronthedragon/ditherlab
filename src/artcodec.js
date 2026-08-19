/*
 * ditherlab artcodec — text-art encoders and decoders on top of core.js.
 * Encode: image → ASCII ramp / braille / mono half-blocks / truecolor ANSI /
 *         edge sketch / 5x7 text banners.
 * Decode: ASCII ramp, braille, and ANSI half-block art → images.
 * Same loading story as core.js: browser global `ArtCodec` or CJS require.
 */
"use strict";
const ArtCodec = (() => {
  const isNode = typeof module !== "undefined" && module.exports;
  const core = isNode ? require("./core.js") : DitherCore;
  const FONT = isNode ? require("./font5x7.js") : Font5x7;

  // Charsets run least-ink → most-ink. Dark terminal background assumed:
  // bright pixels get dense characters. `paper: true` flips for light bg.
  const CHARSETS = {
    classic: " .:-=+*#%@",
    dense: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    blocks: " ░▒▓█",
    minimal: " .oO@",
    binary: " █",
    bars: " ▁▂▃▄▅▆▇█",
  };

  function resolveCharset(cs) {
    if (!cs) return CHARSETS.classic;
    if (CHARSETS[cs]) return CHARSETS[cs];
    if (typeof cs === "string" && cs.length >= 2) return cs; // literal ramp
    throw new Error("charset needs a name (" + Object.keys(CHARSETS).join(", ") + ") or a literal ramp of 2+ chars");
  }

  // Cell of px × py subpixels; `aspect` = char width/height in the target
  // font (0.5 for terminals). Returns a subpixel grid that keeps the image's
  // shape when drawn with those cells.
  function gridFor(img, cols, px, py, aspect) {
    aspect = aspect || 0.5;
    const sw = Math.max(px, Math.round(cols) * px);
    let sh = Math.round((img.height / img.width) * sw * (aspect * py) / px);
    sh = Math.max(py, Math.ceil(sh / py) * py);
    return { sw, sh };
  }

  function prepGray(img, opts, sw, sh) {
    let g = core.toGray(img);
    g = core.adjustGray(g, {
      brightness: opts.brightness, contrast: opts.contrast,
      gamma: opts.gamma, invert: !!opts.paper !== !!opts.invert, // either flips, both cancel
    });
    return core.resampleGray(g, sw, sh);
  }

  function imageFromGray(gray) {
    const out = new Uint8ClampedArray(gray.width * gray.height * 4);
    for (let i = 0; i < gray.data.length; i++) {
      const v = Math.round(gray.data[i] * 255);
      out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
    }
    return { data: out, width: gray.width, height: gray.height };
  }

  // ---------------------------------------------------------------- encoders

  function renderAscii(img, opts) {
    opts = opts || {};
    const ramp = resolveCharset(opts.charset);
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 1, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, {
      alg: opts.alg || "floyd-steinberg", levels: ramp.length,
      threshold: opts.threshold, seed: opts.seed, serpentine: opts.serpentine,
    });
    const lines = [];
    for (let y = 0; y < sh; y++) {
      let line = "";
      for (let x = 0; x < sw; x++)
        line += ramp[Math.round(d.data[y * sw + x] * (ramp.length - 1))];
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Braille dot bit for subpixel (cx 0..1, cy 0..3) inside a cell.
  const BRAILLE_BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];

  function renderBraille(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 60, 2, 4, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, {
      alg: opts.alg || "floyd-steinberg", levels: 2,
      threshold: opts.threshold, seed: opts.seed, serpentine: opts.serpentine,
    });
    const lines = [];
    for (let cy = 0; cy < sh / 4; cy++) {
      let line = "";
      for (let cx = 0; cx < sw / 2; cx++) {
        let bits = 0;
        for (let dy = 0; dy < 4; dy++)
          for (let dx = 0; dx < 2; dx++)
            if (d.data[(cy * 4 + dy) * sw + cx * 2 + dx] >= 0.5)
              bits |= BRAILLE_BITS[dy][dx];
        line += String.fromCharCode(0x2800 + bits);
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Mono half-blocks: two dithered rows per character row using " ▀▄█".
  function renderHalfMono(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 2, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, {
      alg: opts.alg || "floyd-steinberg", levels: 2,
      threshold: opts.threshold, seed: opts.seed, serpentine: opts.serpentine,
    });
    const glyph = [" ", "▀", "▄", "█"]; // none, top, bottom, both
    const lines = [];
    for (let cy = 0; cy < sh / 2; cy++) {
      let line = "";
      for (let x = 0; x < sw; x++) {
        const top = d.data[(cy * 2) * sw + x] >= 0.5 ? 1 : 0;
        const bot = d.data[(cy * 2 + 1) * sw + x] >= 0.5 ? 2 : 0;
        line += glyph[top | bot];
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Truecolor ANSI half-blocks: each char shows two pixels (fg=top, bg=bottom).
  function renderAnsi(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 2, opts.aspect);
    let rgb = core.resampleRGBA(img, sw, sh);
    if (opts.palette) rgb = core.ditherRGB(rgb, {
      alg: opts.alg || "floyd-steinberg", palette: opts.palette,
      seed: opts.seed, serpentine: opts.serpentine,
    });
    const px = (x, y) => {
      const p = (y * sw + x) * 4;
      const a = rgb.data[p + 3] / 255;
      return [Math.round(rgb.data[p] * a), Math.round(rgb.data[p + 1] * a), Math.round(rgb.data[p + 2] * a)];
    };
    const lines = [];
    for (let cy = 0; cy < sh / 2; cy++) {
      let line = "", curFg = "", curBg = "";
      for (let x = 0; x < sw; x++) {
        const t = px(x, cy * 2), b = px(x, cy * 2 + 1);
        const fg = "38;2;" + t[0] + ";" + t[1] + ";" + t[2];
        const bg = "48;2;" + b[0] + ";" + b[1] + ";" + b[2];
        if (fg !== curFg) { line += "\x1b[" + fg + "m"; curFg = fg; }
        if (bg !== curBg) { line += "\x1b[" + bg + "m"; curBg = bg; }
        line += "▀";
      }
      lines.push(line + "\x1b[0m");
    }
    return lines.join("\n");
  }

  // Edge sketch: Sobel magnitude + orientation → ─ ╱ │ ╲ strokes.
  function renderEdge(img, opts) {
    opts = opts || {};
    const aspect = opts.aspect || 0.5;
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 1, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const at = (x, y) => g.data[Math.max(0, Math.min(sh - 1, y)) * sw + Math.max(0, Math.min(sw - 1, x))];
    const thresh = opts.threshold == null ? 0.18 : opts.threshold;
    const chars = { h: "-", v: "|", up: "/", down: "\\" };
    const lines = [];
    for (let y = 0; y < sh; y++) {
      let line = "";
      for (let x = 0; x < sw; x++) {
        const gx =
          -at(x - 1, y - 1) + at(x + 1, y - 1)
          - 2 * at(x - 1, y) + 2 * at(x + 1, y)
          - at(x - 1, y + 1) + at(x + 1, y + 1);
        let gy =
          -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)
          + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
        gy *= aspect; // cells are ~2x taller than wide; rescale to true angle
        const mag = Math.sqrt(gx * gx + gy * gy);
        if (mag < thresh) { line += " "; continue; }
        // Edge runs perpendicular to the gradient (0° = horizontal edge).
        let deg = (Math.atan2(gy, gx) * 180) / Math.PI + 90;
        deg = ((deg % 180) + 180) % 180;
        let ch;
        if (deg < 22.5 || deg >= 157.5) ch = chars.h;
        else if (deg < 67.5) ch = chars.down; // screen y grows downward
        else if (deg < 112.5) ch = chars.v;
        else ch = chars.up;
        line += ch;
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // ---------------------------------------------------------------- banner

  // Render text to a 1-bit bitmap with the 5x7 font. Handles \n.
  function textBitmap(text, opts) {
    opts = opts || {};
    const scale = Math.max(1, opts.scale | 0 || 1);
    const rows = String(text).split(/\r?\n/);
    const glyphW = 6; // 5 columns + 1 gap
    const w = Math.max.apply(null, rows.map((r) => Math.max(1, r.length * glyphW - 1)));
    const h = rows.length * 8 - 1; // 7 rows + 1 gap
    const data = new Float32Array(w * h);
    rows.forEach((row, ri) => {
      for (let ci = 0; ci < row.length; ci++) {
        let ch = row[ci];
        if (!FONT[ch]) ch = ch.toUpperCase();
        const glyph = FONT[ch] || FONT["?"];
        for (let col = 0; col < 5; col++)
          for (let bit = 0; bit < 7; bit++)
            if (glyph[col] & (1 << bit))
              data[(ri * 8 + bit) * w + ci * glyphW + col] = 1;
      }
    });
    let bmp = { data, width: w, height: h };
    if (scale > 1) bmp = core.resampleGray(bmp, w * scale, h * scale); // nearest-ish via box
    // Re-threshold after scaling so edges stay crisp.
    for (let i = 0; i < bmp.data.length; i++) bmp.data[i] = bmp.data[i] >= 0.5 ? 1 : 0;
    return bmp;
  }

  // Banner styles reuse the image encoders on the text bitmap.
  function renderBanner(text, opts) {
    opts = opts || {};
    const style = opts.style || "block";
    const bmp = textBitmap(text, { scale: opts.scale });
    if (style === "block") {
      const on = opts.char || "█";
      const off = " ";
      const lines = [];
      for (let y = 0; y < bmp.height; y++) {
        let line = "";
        for (let x = 0; x < bmp.width; x++)
          line += bmp.data[y * bmp.width + x] ? on + on : off + off; // 2x wide = square pixels
        lines.push(line.replace(/\s+$/, ""));
      }
      return lines.join("\n");
    }
    const img = imageFromGray(bmp);
    const common = { alg: "none", threshold: 0.5, aspect: opts.aspect };
    if (style === "half")
      return renderHalfMono(img, Object.assign({ width: bmp.width }, common));
    if (style === "braille")
      return renderBraille(img, Object.assign({ width: Math.ceil(bmp.width / 2) }, common));
    throw new Error("banner style must be block, half, or braille");
  }

  // ---------------------------------------------------------------- decoders

  const ESC_RE = /\x1b\[[0-9;]*m/g;
  function stripAnsi(text) { return String(text).replace(ESC_RE, ""); }

  function detectKind(text) {
    if (/\x1b\[[0-9;]*m/.test(text)) return "ansi";
    let braille = 0, ink = 0;
    for (const ch of text) {
      const c = ch.codePointAt(0);
      if (c >= 0x2800 && c <= 0x28ff) braille++;
      if (ch !== " " && ch !== "\n" && ch !== "\r") ink++;
    }
    if (ink > 0 && braille / ink > 0.5) return "braille";
    return "ramp";
  }

  function padLines(text) {
    const lines = String(text).replace(/\r/g, "").split("\n");
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    const w = Math.max.apply(null, lines.map((l) => l.length).concat([1]));
    return { lines: lines.map((l) => l + " ".repeat(w - l.length)), width: w };
  }

  function decodeBraille(text) {
    const { lines, width } = padLines(stripAnsi(text));
    const w = width * 2, h = lines.length * 4;
    const data = new Float32Array(w * h);
    lines.forEach((line, cy) => {
      for (let cx = 0; cx < line.length; cx++) {
        const c = line.codePointAt(cx);
        if (c < 0x2800 || c > 0x28ff) continue;
        const bits = c - 0x2800;
        for (let dy = 0; dy < 4; dy++)
          for (let dx = 0; dx < 2; dx++)
            if (bits & BRAILLE_BITS[dy][dx])
              data[(cy * 4 + dy) * w + cx * 2 + dx] = 1;
      }
    });
    return { data, width: w, height: h };
  }

  // Density table for arbitrary characters, built from the bundled ramps.
  const DENSITY = (() => {
    const t = {};
    const add = (ramp) => {
      for (let i = 0; i < ramp.length; i++)
        if (!(ramp[i] in t)) t[ramp[i]] = i / (ramp.length - 1);
    };
    add(CHARSETS.dense); add(CHARSETS.classic); add(CHARSETS.blocks);
    add(CHARSETS.bars); add(CHARSETS.minimal); add(CHARSETS.binary);
    t[" "] = 0; t["█"] = 1; t["▀"] = 0.5; t["▄"] = 0.5;
    return t;
  })();

  // Pick the bundled ramp that covers the art's characters best; on a tie
  // prefer the shortest (dense contains classic's chars, not vice versa).
  function guessRamp(text) {
    const used = new Set();
    for (const ch of text) if (ch !== " " && ch !== "\n" && ch !== "\r") used.add(ch);
    if (!used.size) return null;
    let best = null, bestScore = -1;
    for (const name of Object.keys(CHARSETS)) {
      const ramp = CHARSETS[name];
      let hit = 0;
      for (const ch of used) if (ramp.indexOf(ch) >= 0) hit++;
      const score = hit / used.size;
      if (score > bestScore || (score === bestScore && ramp.length < best.length)) {
        best = ramp; bestScore = score;
      }
    }
    return bestScore > 0.5 ? best : null;
  }

  function decodeRamp(text, opts) {
    opts = opts || {};
    const { lines, width } = padLines(stripAnsi(text));
    const h = lines.length;
    const data = new Float32Array(width * h);
    let ramp = null;
    if (opts.charset) ramp = resolveCharset(opts.charset);
    else ramp = guessRamp(stripAnsi(text));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < width; x++) {
        const ch = lines[y][x];
        let v;
        if (ramp) {
          const i = ramp.indexOf(ch);
          v = i >= 0 ? i / (ramp.length - 1) : (ch in DENSITY ? DENSITY[ch] : 0.5);
        } else {
          v = ch in DENSITY ? DENSITY[ch] : 0.5;
        }
        data[y * width + x] = v;
      }
    return { data, width, height: h };
  }

  // xterm 256-color index → rgb (for decoding ANSI art from the wild).
  function xterm256(n) {
    const base = [
      [0, 0, 0], [205, 0, 0], [0, 205, 0], [205, 205, 0], [0, 0, 238], [205, 0, 205], [0, 205, 205], [229, 229, 229],
      [127, 127, 127], [255, 0, 0], [0, 255, 0], [255, 255, 0], [92, 92, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255],
    ];
    if (n < 16) return base[n];
    if (n < 232) {
      const c = n - 16, steps = [0, 95, 135, 175, 215, 255];
      return [steps[(c / 36) | 0], steps[((c / 6) | 0) % 6], steps[c % 6]];
    }
    const v = 8 + (n - 232) * 10;
    return [v, v, v];
  }

  function decodeAnsi(text) {
    const rawLines = String(text).replace(/\r/g, "").split("\n");
    while (rawLines.length && stripAnsi(rawLines[rawLines.length - 1]).trim() === "") rawLines.pop();
    const width = Math.max.apply(null, rawLines.map((l) => stripAnsi(l).length).concat([1]));
    const h = rawLines.length * 2;
    const data = new Uint8ClampedArray(width * h * 4);
    const put = (x, y, rgb) => {
      const p = (y * width + x) * 4;
      data[p] = rgb[0]; data[p + 1] = rgb[1]; data[p + 2] = rgb[2]; data[p + 3] = 255;
    };
    rawLines.forEach((line, row) => {
      let fg = [255, 255, 255], bg = [0, 0, 0], x = 0;
      let i = 0;
      while (i < line.length) {
        const m = /^\x1b\[([0-9;]*)m/.exec(line.slice(i));
        if (m) {
          const ps = m[1] === "" ? [0] : m[1].split(";").map(Number);
          for (let j = 0; j < ps.length; j++) {
            const p = ps[j];
            if (p === 0) { fg = [255, 255, 255]; bg = [0, 0, 0]; }
            else if (p === 38 && ps[j + 1] === 2) { fg = [ps[j + 2] | 0, ps[j + 3] | 0, ps[j + 4] | 0]; j += 4; }
            else if (p === 48 && ps[j + 1] === 2) { bg = [ps[j + 2] | 0, ps[j + 3] | 0, ps[j + 4] | 0]; j += 4; }
            else if (p === 38 && ps[j + 1] === 5) { fg = xterm256(ps[j + 2] | 0); j += 2; }
            else if (p === 48 && ps[j + 1] === 5) { bg = xterm256(ps[j + 2] | 0); j += 2; }
            else if (p >= 30 && p <= 37) fg = xterm256(p - 30);
            else if (p >= 90 && p <= 97) fg = xterm256(p - 90 + 8);
            else if (p >= 40 && p <= 47) bg = xterm256(p - 40);
            else if (p >= 100 && p <= 107) bg = xterm256(p - 100 + 8);
            else if (p === 39) fg = [255, 255, 255];
            else if (p === 49) bg = [0, 0, 0];
          }
          i += m[0].length;
          continue;
        }
        const ch = line[i];
        if (ch === "▀") { put(x, row * 2, fg); put(x, row * 2 + 1, bg); }
        else if (ch === "▄") { put(x, row * 2, bg); put(x, row * 2 + 1, fg); }
        else if (ch === "█") { put(x, row * 2, fg); put(x, row * 2 + 1, fg); }
        else if (ch === " ") { put(x, row * 2, bg); put(x, row * 2 + 1, bg); }
        else { // ramp char under current colors: scale fg by its density
          const dsty = ch in DENSITY ? DENSITY[ch] : 0.5;
          const mix = [fg[0] * dsty + bg[0] * (1 - dsty), fg[1] * dsty + bg[1] * (1 - dsty), fg[2] * dsty + bg[2] * (1 - dsty)];
          put(x, row * 2, mix); put(x, row * 2 + 1, mix);
        }
        x++; i++;
      }
      for (; x < width; x++) { put(x, row * 2, [0, 0, 0]); put(x, row * 2 + 1, [0, 0, 0]); }
    });
    return { data, width, height: h };
  }

  // One-stop decode: returns { kind, image (RGBA) }.
  function decode(text, opts) {
    opts = opts || {};
    const kind = opts.kind || detectKind(text);
    if (kind === "ansi") return { kind, image: decodeAnsi(text) };
    if (kind === "braille") return { kind, image: imageFromGray(decodeBraille(text)) };
    const g = decodeRamp(text, opts);
    if (opts.paper) for (let i = 0; i < g.data.length; i++) g.data[i] = 1 - g.data[i];
    return { kind: "ramp", image: imageFromGray(g) };
  }

  // Mode dispatcher shared by CLI and web UI.
  const MODES = ["ascii", "braille", "blocks", "half", "ansi", "edge"];
  function render(img, opts) {
    opts = opts || {};
    const mode = opts.mode || "ascii";
    if (mode === "ascii") return renderAscii(img, opts);
    if (mode === "blocks") return renderAscii(img, Object.assign({}, opts, { charset: opts.charset || "blocks" }));
    if (mode === "braille") return renderBraille(img, opts);
    if (mode === "half") return renderHalfMono(img, opts);
    if (mode === "ansi") return renderAnsi(img, opts);
    if (mode === "edge") return renderEdge(img, opts);
    throw new Error("unknown mode: " + mode + " (have: " + MODES.join(", ") + ")");
  }

  return {
    CHARSETS, MODES, resolveCharset, gridFor, imageFromGray,
    renderAscii, renderBraille, renderHalfMono, renderAnsi, renderEdge,
    textBitmap, renderBanner, render,
    stripAnsi, detectKind, decodeBraille, decodeRamp, decodeAnsi, decode,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ArtCodec;
