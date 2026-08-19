/*
 * ditherlab artcodec — text-art encoders and decoders on top of core.js.
 * Encode: ASCII ramp · braille · mono half-blocks · quadrants · sextants ·
 *         truecolor ANSI half-blocks · colored ASCII · edge sketch · banners.
 * Export: ANSI → HTML, text art → SVG.
 * Decode: ASCII ramp, braille, quadrant/sextant blocks, ANSI art → images.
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
    digits: " 123456789",
    hearts: " .♡♥",
  };

  function resolveCharset(cs) {
    if (!cs) return CHARSETS.classic;
    if (CHARSETS[cs]) return CHARSETS[cs];
    if (typeof cs === "string" && [...cs].length >= 2) return cs; // literal ramp
    throw new Error("charset needs a name (" + Object.keys(CHARSETS).join(", ") + ") or a literal ramp of 2+ chars");
  }

  // Cell of px × py subpixels; `aspect` = char width/height in the target
  // font (0.5 for terminals). Returns a subpixel grid that keeps the image's
  // shape when drawn with those cells.
  function gridFor(img, cols, px, py, aspect, exact) {
    // exact: the image already is the subpixel grid (decoded art) — use it 1:1.
    if (exact) return { sw: Math.ceil(img.width / px) * px, sh: Math.ceil(img.height / py) * py };
    aspect = aspect || 0.5;
    const sw = Math.max(px, Math.round(cols) * px);
    let sh = Math.round((img.height / img.width) * sw * (aspect * py) / px);
    sh = Math.max(py, Math.ceil(sh / py) * py);
    return { sw, sh };
  }

  // Shared tone pipeline: gray → sharpen/blur → tone curve → resample.
  function prepGray(img, opts, sw, sh) {
    let g = core.toGray(img);
    if (opts.blur > 0) g = core.blurGray(g, opts.blur);
    if (opts.sharpen > 0) g = core.sharpenGray(g, opts.sharpen, 1);
    g = core.adjustGray(g, {
      brightness: opts.brightness, contrast: opts.contrast,
      gamma: opts.gamma, invert: !!opts.paper !== !!opts.invert, // either flips, both cancel
    });
    return core.resampleGray(g, sw, sh);
  }

  function ditherOpts(opts, levels) {
    return {
      alg: opts.alg || "floyd-steinberg", levels,
      threshold: opts.threshold, seed: opts.seed, serpentine: opts.serpentine,
      strength: opts.strength,
    };
  }

  function imageFromGray(gray) {
    const out = new Uint8ClampedArray(gray.width * gray.height * 4);
    for (let i = 0; i < gray.data.length; i++) {
      const v = Math.round(gray.data[i] * 255);
      out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
    }
    return { data: out, width: gray.width, height: gray.height };
  }

  // ---------------------------------------------------------------- edges

  // Sobel on a cell grid → stroke char per cell (or null). Used by edge mode
  // and as an overlay on the ramp modes.
  function edgeStrokes(g, aspect, thresh) {
    const sw = g.width, sh = g.height;
    const at = (x, y) => g.data[Math.max(0, Math.min(sh - 1, y)) * sw + Math.max(0, Math.min(sw - 1, x))];
    const out = new Array(sw * sh).fill(null);
    for (let y = 0; y < sh; y++)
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
        if (mag < thresh) continue;
        // Edge runs perpendicular to the gradient (0° = horizontal edge).
        let deg = (Math.atan2(gy, gx) * 180) / Math.PI + 90;
        deg = ((deg % 180) + 180) % 180;
        out[y * sw + x] =
          deg < 22.5 || deg >= 157.5 ? "-" : deg < 67.5 ? "\\" : deg < 112.5 ? "|" : "/";
      }
    return out;
  }

  // ---------------------------------------------------------------- encoders

  function renderAscii(img, opts) {
    opts = opts || {};
    const ramp = [...resolveCharset(opts.charset)];
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 1, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, ramp.length));
    const strokes = opts.edges ? edgeStrokes(g, opts.aspect || 0.5, opts.edgeThreshold == null ? 0.25 : opts.edgeThreshold) : null;
    const lines = [];
    for (let y = 0; y < sh; y++) {
      let line = "";
      for (let x = 0; x < sw; x++) {
        const s = strokes && strokes[y * sw + x];
        line += s || ramp[Math.round(d.data[y * sw + x] * (ramp.length - 1))];
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Braille dot bit for subpixel (cx 0..1, cy 0..3) inside a cell.
  const BRAILLE_BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];

  function renderBraille(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 60, 2, 4, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, 2));
    const blank = opts.space ? " " : String.fromCharCode(0x2800);
    const lines = [];
    for (let cy = 0; cy < sh / 4; cy++) {
      let line = "";
      for (let cx = 0; cx < sw / 2; cx++) {
        let bits = 0;
        for (let dy = 0; dy < 4; dy++)
          for (let dx = 0; dx < 2; dx++)
            if (d.data[(cy * 4 + dy) * sw + cx * 2 + dx] >= 0.5)
              bits |= BRAILLE_BITS[dy][dx];
        line += bits ? String.fromCharCode(0x2800 + bits) : blank;
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Mono half-blocks: two dithered rows per character row using " ▀▄█".
  function renderHalfMono(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 2, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, 2));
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

  // Quadrant blocks: 2×2 subpixels per char. Mask bits TL=1 TR=2 BL=4 BR=8.
  const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";
  function renderQuadrant(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 2, 2, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, 2));
    const lines = [];
    for (let cy = 0; cy < sh / 2; cy++) {
      let line = "";
      for (let cx = 0; cx < sw / 2; cx++) {
        const on = (dx, dy) => d.data[(cy * 2 + dy) * sw + cx * 2 + dx] >= 0.5;
        line += QUADRANTS[(on(0, 0) ? 1 : 0) | (on(1, 0) ? 2 : 0) | (on(0, 1) ? 4 : 0) | (on(1, 1) ? 8 : 0)];
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Sextants (Unicode 13 Symbols for Legacy Computing): 2×3 subpixels per
  // char. Needs a font that has U+1FB00–U+1FB3B (Cascadia, Iosevka, DejaVu…).
  function sextantChar(n) {
    if (n === 0) return " ";
    if (n === 63) return "█";
    if (n === 21) return "▌";
    if (n === 42) return "▐";
    return String.fromCodePoint(0x1fb00 + n - 1 - (n > 21 ? 1 : 0) - (n > 42 ? 1 : 0));
  }
  function sextantBits(cp) {
    if (cp === 0x20) return 0;
    if (cp === 0x2588) return 63;
    if (cp === 0x258c) return 21;
    if (cp === 0x2590) return 42;
    if (cp < 0x1fb00 || cp > 0x1fb3b) return -1;
    let n = cp - 0x1fb00 + 1;
    if (n >= 21) n++;
    if (n >= 42) n++;
    return n;
  }
  function renderSextant(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 2, 3, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, 2));
    const lines = [];
    for (let cy = 0; cy < sh / 3; cy++) {
      let line = "";
      for (let cx = 0; cx < sw / 2; cx++) {
        let n = 0, bit = 1;
        for (let dy = 0; dy < 3; dy++)
          for (let dx = 0; dx < 2; dx++, bit <<= 1)
            if (d.data[(cy * 3 + dy) * sw + cx * 2 + dx] >= 0.5) n |= bit;
        line += sextantChar(n);
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  function rgbAt(rgb, x, y) {
    const p = (y * rgb.width + x) * 4, a = rgb.data[p + 3] / 255;
    return [Math.round(rgb.data[p] * a), Math.round(rgb.data[p + 1] * a), Math.round(rgb.data[p + 2] * a)];
  }

  function prepRGB(img, opts, sw, sh) {
    let rgb = core.resampleRGBA(img, sw, sh);
    if (opts.palette) rgb = core.ditherRGB(rgb, {
      alg: opts.alg || "floyd-steinberg", palette: opts.palette,
      seed: opts.seed, serpentine: opts.serpentine, strength: opts.strength,
    });
    return rgb;
  }

  // Truecolor ANSI half-blocks: each char shows two pixels (fg=top, bg=bottom).
  function renderAnsi(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 2, opts.aspect, opts.exact);
    const rgb = prepRGB(img, opts, sw, sh);
    const lines = [];
    for (let cy = 0; cy < sh / 2; cy++) {
      let line = "", curFg = "", curBg = "";
      for (let x = 0; x < sw; x++) {
        const t = rgbAt(rgb, x, cy * 2), b = rgbAt(rgb, x, cy * 2 + 1);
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

  // Colored ASCII: ramp character by luma, truecolor foreground by cell color.
  function renderColorAscii(img, opts) {
    opts = opts || {};
    const ramp = [...resolveCharset(opts.charset)];
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 1, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const d = core.ditherGray(g, ditherOpts(opts, ramp.length));
    const rgb = prepRGB(img, opts, sw, sh);
    const lines = [];
    for (let y = 0; y < sh; y++) {
      let line = "", cur = "";
      for (let x = 0; x < sw; x++) {
        const c = rgbAt(rgb, x, y);
        // Boost saturation/brightness a touch so dark cells stay readable.
        const fg = "38;2;" + c[0] + ";" + c[1] + ";" + c[2];
        if (fg !== cur) { line += "\x1b[" + fg + "m"; cur = fg; }
        line += ramp[Math.round(d.data[y * sw + x] * (ramp.length - 1))];
      }
      lines.push(line + "\x1b[0m");
    }
    return lines.join("\n");
  }

  // Edge sketch: Sobel magnitude + orientation → - / | \ strokes.
  function renderEdge(img, opts) {
    opts = opts || {};
    const { sw, sh } = gridFor(img, opts.width || 80, 1, 1, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    const strokes = edgeStrokes(g, opts.aspect || 0.5, opts.threshold == null ? 0.18 : opts.threshold);
    const lines = [];
    for (let y = 0; y < sh; y++) {
      let line = "";
      for (let x = 0; x < sw; x++) line += strokes[y * sw + x] || " ";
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
    if (scale > 1) {
      const up = new Float32Array(w * scale * h * scale);
      for (let y = 0; y < h * scale; y++)
        for (let x = 0; x < w * scale; x++)
          up[y * w * scale + x] = data[((y / scale) | 0) * w + ((x / scale) | 0)];
      bmp = { data: up, width: w * scale, height: h * scale };
    }
    return bmp;
  }

  const BANNER_STYLES = ["block", "shadow", "half", "braille", "quadrant"];
  // Banner styles reuse the image encoders on the text bitmap.
  function renderBanner(text, opts) {
    opts = opts || {};
    const style = opts.style || "block";
    const bmp = textBitmap(text, { scale: opts.scale });
    if (style === "block" || style === "shadow") {
      const on = opts.char || "█", off = " ";
      const shadow = style === "shadow";
      const W = bmp.width + (shadow ? 1 : 0), H = bmp.height + (shadow ? 1 : 0);
      const at = (x, y) => x >= 0 && y >= 0 && x < bmp.width && y < bmp.height && bmp.data[y * bmp.width + x];
      const lines = [];
      for (let y = 0; y < H; y++) {
        let line = "";
        for (let x = 0; x < W; x++) {
          const ink = at(x, y) ? on + on : shadow && at(x - 1, y - 1) ? "░░" : off + off;
          line += ink;
        }
        lines.push(line.replace(/\s+$/, ""));
      }
      return lines.join("\n");
    }
    const img = imageFromGray(bmp);
    const common = { alg: "none", threshold: 0.5, aspect: opts.aspect };
    if (style === "half") return renderHalfMono(img, Object.assign({ width: bmp.width }, common));
    if (style === "quadrant") return renderQuadrant(img, Object.assign({ width: Math.ceil(bmp.width / 2) }, common));
    if (style === "braille") return renderBraille(img, Object.assign({ width: Math.ceil(bmp.width / 2) }, common));
    throw new Error("banner style must be one of: " + BANNER_STYLES.join(", "));
  }

  // ---------------------------------------------------------------- ANSI → HTML/SVG

  const ESC_RE = /\x1b\[[0-9;]*m/g;
  function stripAnsi(text) { return String(text).replace(ESC_RE, ""); }

  // xterm 256-color index → rgb.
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

  // Parse one line of ANSI text into runs: [{text, fg:[r,g,b]|null, bg:[r,g,b]|null}]
  function parseAnsiLine(line) {
    const runs = [];
    let fg = null, bg = null, buf = "", i = 0;
    const flush = () => { if (buf) { runs.push({ text: buf, fg, bg }); buf = ""; } };
    while (i < line.length) {
      const m = /^\x1b\[([0-9;]*)m/.exec(line.slice(i));
      if (m) {
        flush();
        const ps = m[1] === "" ? [0] : m[1].split(";").map(Number);
        for (let j = 0; j < ps.length; j++) {
          const p = ps[j];
          if (p === 0) { fg = null; bg = null; }
          else if (p === 38 && ps[j + 1] === 2) { fg = [ps[j + 2] | 0, ps[j + 3] | 0, ps[j + 4] | 0]; j += 4; }
          else if (p === 48 && ps[j + 1] === 2) { bg = [ps[j + 2] | 0, ps[j + 3] | 0, ps[j + 4] | 0]; j += 4; }
          else if (p === 38 && ps[j + 1] === 5) { fg = xterm256(ps[j + 2] | 0); j += 2; }
          else if (p === 48 && ps[j + 1] === 5) { bg = xterm256(ps[j + 2] | 0); j += 2; }
          else if (p >= 30 && p <= 37) fg = xterm256(p - 30);
          else if (p >= 90 && p <= 97) fg = xterm256(p - 90 + 8);
          else if (p >= 40 && p <= 47) bg = xterm256(p - 40);
          else if (p >= 100 && p <= 107) bg = xterm256(p - 100 + 8);
          else if (p === 39) fg = null;
          else if (p === 49) bg = null;
        }
        i += m[0].length;
        continue;
      }
      buf += line[i++];
    }
    flush();
    return runs;
  }

  const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const hex = (c) => "#" + c.map((v) => (v < 16 ? "0" : "") + v.toString(16)).join("");

  // Text (plain or ANSI) → self-contained HTML <pre>.
  function toHtml(text, opts) {
    opts = opts || {};
    const bg = opts.paper ? "#f4f1ea" : "#000", fg = opts.paper ? "#1a1a1a" : "#e8e8e8";
    const size = opts.fontSize || 12;
    const body = String(text).replace(/\r/g, "").split("\n").map((line) =>
      parseAnsiLine(line).map((r) => {
        const style = (r.fg ? "color:" + hex(r.fg) + ";" : "") + (r.bg ? "background:" + hex(r.bg) + ";" : "");
        return style ? '<span style="' + style + '">' + escapeHtml(r.text) + "</span>" : escapeHtml(r.text);
      }).join("")
    ).join("\n");
    return '<pre style="margin:0;padding:12px;background:' + bg + ";color:" + fg +
      ";font:" + size + "px/1 ui-monospace,Consolas,'Cascadia Mono',Menlo,monospace;white-space:pre\">" +
      body + "</pre>";
  }

  // Text (plain or ANSI) → SVG with one <text> per line (textLength keeps
  // columns aligned regardless of the viewer's font).
  function toSvg(text, opts) {
    opts = opts || {};
    const size = opts.fontSize || 12, cw = size * 0.6, lh = size * 1.0;
    const lines = String(text).replace(/\r/g, "").split("\n");
    const cols = Math.max.apply(null, lines.map((l) => [...stripAnsi(l)].length).concat([1]));
    const pad = size;
    const W = Math.ceil(cols * cw + pad * 2), H = Math.ceil(lines.length * lh + pad * 2);
    const bg = opts.paper ? "#f4f1ea" : "#000", fg = opts.paper ? "#1a1a1a" : "#e8e8e8";
    let out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
      '" viewBox="0 0 ' + W + " " + H + '" font-family="ui-monospace,Consolas,\'Cascadia Mono\',Menlo,monospace" font-size="' + size + '">\n';
    out += '<rect width="' + W + '" height="' + H + '" fill="' + bg + '"/>\n';
    lines.forEach((line, i) => {
      const runs = parseAnsiLine(line);
      const y = pad + (i + 0.8) * lh;
      // background cells first
      let x = pad;
      for (const r of runs) {
        const n = [...r.text].length;
        if (r.bg) out += '<rect x="' + x.toFixed(2) + '" y="' + (pad + i * lh).toFixed(2) + '" width="' + (n * cw).toFixed(2) + '" height="' + lh.toFixed(2) + '" fill="' + hex(r.bg) + '"/>';
        x += n * cw;
      }
      x = pad;
      out += '<text y="' + y.toFixed(2) + '" xml:space="preserve" fill="' + fg + '">';
      for (const r of runs) {
        const n = [...r.text].length;
        out += '<tspan x="' + x.toFixed(2) + '" textLength="' + (n * cw).toFixed(2) + '" lengthAdjust="spacingAndGlyphs"' +
          (r.fg ? ' fill="' + hex(r.fg) + '"' : "") + ">" + escapeHtml(r.text) + "</tspan>";
        x += n * cw;
      }
      out += "</text>\n";
    });
    return out + "</svg>\n";
  }

  // ---------------------------------------------------------------- decoders

  const SEXTANT_RE = /[\u{1FB00}-\u{1FB3B}]/u;
  function detectKind(text) {
    if (/\x1b\[[0-9;]*m/.test(text)) return "ansi";
    let braille = 0, quad = 0, sext = 0, ink = 0;
    for (const ch of text) {
      const c = ch.codePointAt(0);
      if (ch === " " || ch === "\n" || ch === "\r") continue;
      ink++;
      if (c >= 0x2800 && c <= 0x28ff) braille++;
      else if (c >= 0x1fb00 && c <= 0x1fb3b) sext++;
      else if (QUADRANTS.indexOf(ch) > 0) quad++;
    }
    if (!ink) return "ramp";
    if (braille / ink > 0.5) return "braille";
    if (sext / ink > 0.3) return "sextant";
    if (quad / ink > 0.5) return "quadrant";
    return "ramp";
  }

  function padLines(text) {
    const lines = String(text).replace(/\r/g, "").split("\n");
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    const arr = lines.map((l) => [...l]);
    const w = Math.max.apply(null, arr.map((l) => l.length).concat([1]));
    return { lines: arr.map((l) => l.concat(new Array(w - l.length).fill(" "))), width: w };
  }

  function decodeBraille(text) {
    const { lines, width } = padLines(stripAnsi(text));
    const w = width * 2, h = lines.length * 4;
    const data = new Float32Array(w * h);
    lines.forEach((line, cy) => {
      for (let cx = 0; cx < line.length; cx++) {
        const c = line[cx].codePointAt(0);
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

  function decodeQuadrant(text) {
    const { lines, width } = padLines(stripAnsi(text));
    const w = width * 2, h = lines.length * 2;
    const data = new Float32Array(w * h);
    lines.forEach((line, cy) => {
      for (let cx = 0; cx < line.length; cx++) {
        let m = QUADRANTS.indexOf(line[cx]);
        if (m < 0) m = line[cx] in DENSITY && DENSITY[line[cx]] >= 0.5 ? 15 : 0;
        if (m & 1) data[(cy * 2) * w + cx * 2] = 1;
        if (m & 2) data[(cy * 2) * w + cx * 2 + 1] = 1;
        if (m & 4) data[(cy * 2 + 1) * w + cx * 2] = 1;
        if (m & 8) data[(cy * 2 + 1) * w + cx * 2 + 1] = 1;
      }
    });
    return { data, width: w, height: h };
  }

  function decodeSextant(text) {
    const { lines, width } = padLines(stripAnsi(text));
    const w = width * 2, h = lines.length * 3;
    const data = new Float32Array(w * h);
    lines.forEach((line, cy) => {
      for (let cx = 0; cx < line.length; cx++) {
        let n = sextantBits(line[cx].codePointAt(0));
        if (n < 0) n = 0;
        let bit = 1;
        for (let dy = 0; dy < 3; dy++)
          for (let dx = 0; dx < 2; dx++, bit <<= 1)
            if (n & bit) data[(cy * 3 + dy) * w + cx * 2 + dx] = 1;
      }
    });
    return { data, width: w, height: h };
  }

  // Density table for arbitrary characters, built from the bundled ramps.
  const DENSITY = (() => {
    const t = {};
    const add = (ramp) => {
      const a = [...ramp];
      for (let i = 0; i < a.length; i++) if (!(a[i] in t)) t[a[i]] = i / (a.length - 1);
    };
    add(CHARSETS.dense); add(CHARSETS.classic); add(CHARSETS.blocks);
    add(CHARSETS.bars); add(CHARSETS.minimal); add(CHARSETS.binary);
    t[" "] = 0; t["█"] = 1; t["▀"] = 0.5; t["▄"] = 0.5; t["▌"] = 0.5; t["▐"] = 0.5;
    t["-"] = 0.15; t["|"] = 0.2; t["/"] = 0.2; t["\\"] = 0.2;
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
      const ramp = [...CHARSETS[name]];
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
    const plain = stripAnsi(text);
    const { lines, width } = padLines(plain);
    const h = lines.length;
    const data = new Float32Array(width * h);
    let ramp = opts.charset ? [...resolveCharset(opts.charset)] : guessRamp(plain);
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

  function decodeAnsi(text) {
    const rawLines = String(text).replace(/\r/g, "").split("\n");
    while (rawLines.length && stripAnsi(rawLines[rawLines.length - 1]).trim() === "") rawLines.pop();
    const width = Math.max.apply(null, rawLines.map((l) => [...stripAnsi(l)].length).concat([1]));
    const h = rawLines.length * 2;
    const data = new Uint8ClampedArray(width * h * 4);
    const put = (x, y, rgb) => {
      const p = (y * width + x) * 4;
      data[p] = rgb[0]; data[p + 1] = rgb[1]; data[p + 2] = rgb[2]; data[p + 3] = 255;
    };
    rawLines.forEach((line, row) => {
      let x = 0;
      for (const run of parseAnsiLine(line)) {
        const fg = run.fg || [255, 255, 255], bg = run.bg || [0, 0, 0];
        for (const ch of run.text) {
          if (ch === "▀") { put(x, row * 2, fg); put(x, row * 2 + 1, bg); }
          else if (ch === "▄") { put(x, row * 2, bg); put(x, row * 2 + 1, fg); }
          else if (ch === "█") { put(x, row * 2, fg); put(x, row * 2 + 1, fg); }
          else if (ch === " ") { put(x, row * 2, bg); put(x, row * 2 + 1, bg); }
          else { // ramp char under current colors: scale fg by its density
            const d = ch in DENSITY ? DENSITY[ch] : 0.5;
            const mix = [fg[0] * d + bg[0] * (1 - d), fg[1] * d + bg[1] * (1 - d), fg[2] * d + bg[2] * (1 - d)];
            put(x, row * 2, mix); put(x, row * 2 + 1, mix);
          }
          x++;
        }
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
    if (kind === "quadrant") return { kind, image: imageFromGray(decodeQuadrant(text)) };
    if (kind === "sextant") return { kind, image: imageFromGray(decodeSextant(text)) };
    const g = decodeRamp(text, opts);
    if (opts.paper) for (let i = 0; i < g.data.length; i++) g.data[i] = 1 - g.data[i];
    return { kind: "ramp", image: imageFromGray(g) };
  }

  // Mode dispatcher shared by CLI and web UI.
  const MODES = ["ascii", "braille", "blocks", "half", "quadrant", "sextant", "ansi", "color", "edge"];
  const MODE_INFO = {
    ascii: "character ramp, 1 cell per char",
    braille: "2×4 dots per char — highest mono detail",
    blocks: "░▒▓█ shade ramp",
    half: "▀▄█ mono half-blocks, 1×2 per char",
    quadrant: "▘▝▖▗ quadrant blocks, 2×2 per char",
    sextant: "2×3 sextant blocks (needs a modern font)",
    ansi: "truecolor ▀ half-blocks for terminals",
    color: "ramp characters with truecolor foreground",
    edge: "Sobel edge sketch with - / | \\ strokes",
  };
  function render(img, opts) {
    opts = opts || {};
    const mode = opts.mode || "ascii";
    if (mode === "ascii") return renderAscii(img, opts);
    if (mode === "blocks") return renderAscii(img, Object.assign({}, opts, { charset: opts.charset && opts.charset !== "classic" ? opts.charset : "blocks" }));
    if (mode === "braille") return renderBraille(img, opts);
    if (mode === "half") return renderHalfMono(img, opts);
    if (mode === "quadrant") return renderQuadrant(img, opts);
    if (mode === "sextant") return renderSextant(img, opts);
    if (mode === "ansi") return renderAnsi(img, opts);
    if (mode === "color") return renderColorAscii(img, opts);
    if (mode === "edge") return renderEdge(img, opts);
    throw new Error("unknown mode: " + mode + " (have: " + MODES.join(", ") + ")");
  }

  return {
    CHARSETS, MODES, MODE_INFO, BANNER_STYLES, QUADRANTS,
    resolveCharset, gridFor, imageFromGray, edgeStrokes,
    renderAscii, renderBraille, renderHalfMono, renderQuadrant, renderSextant,
    renderAnsi, renderColorAscii, renderEdge,
    textBitmap, renderBanner, render,
    stripAnsi, parseAnsiLine, toHtml, toSvg, xterm256,
    detectKind, decodeBraille, decodeQuadrant, decodeSextant, decodeRamp, decodeAnsi, decode,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ArtCodec;
