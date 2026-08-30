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
  const SYM = isNode ? require("./symbols.js") : DitherSymbols;
  const FONT16 = isNode ? require("./font8x16.js") : (typeof Font8x16 !== "undefined" ? Font8x16 : null);
  // opts.font: "bitmap" (5x7, default) | "mono" (shipped 8x16 atlas) | an atlas object
  function fontAtlasFor(opts) {
    if (!opts) return undefined;
    if (opts.atlas) return opts.atlas;
    if (opts.font === "mono" && FONT16) return FONT16;
    if (opts.font && typeof opts.font === "object" && opts.font.glyphs) return opts.font;
    return undefined;
  }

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
    if (opts.levels) g = core.autoLevels(g);
    if (opts.localContrast > 0) g = core.localContrast(g, opts.localContrast);
    if (opts.blur > 0) g = core.blurGray(g, opts.blur);
    if (opts.sharpen > 0) g = core.sharpenGray(g, opts.sharpen, 1);
    g = core.adjustGray(g, {
      brightness: opts.brightness, contrast: opts.contrast,
      gamma: opts.gamma, invert: !!opts.paper !== !!opts.invert, // either flips, both cancel
    });
    return core.resampleGray(g, sw, sh);
  }

  // color space for palette work: --oklab (perceptual nearest + linear diffusion) | --linear | default sRGB codes
  function colorSpace(opts) { return opts.oklab ? "oklab" : opts.linear ? "linear" : "srgb"; }

  function ditherOpts(opts, levels) {
    return {
      alg: opts.alg || "floyd-steinberg", levels,
      threshold: opts.threshold, seed: opts.seed, serpentine: opts.serpentine,
      strength: opts.strength, linear: !!(opts.linear || opts.oklab),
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
    return (opts.color ? colorize(lines, img, opts) : lines).join("\n");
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
    return (opts.color ? colorize(lines, img, opts) : lines).join("\n");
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
    return (opts.color ? colorize(lines, img, opts) : lines).join("\n");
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
    return (opts.color ? colorize(lines, img, opts) : lines).join("\n");
  }

  function rgbAt(rgb, x, y) {
    const p = (y * rgb.width + x) * 4, a = rgb.data[p + 3] / 255;
    return [Math.round(rgb.data[p] * a), Math.round(rgb.data[p + 1] * a), Math.round(rgb.data[p + 2] * a)];
  }

  // Apply the gray tone ops to RGB by scaling each pixel with its luminance ratio.
  function toneRGB(img, opts) {
    if (!opts.levels && !(opts.localContrast > 0)) return img;
    const g0 = core.toGray(img);
    let g = g0;
    if (opts.levels) g = core.autoLevels(g);
    if (opts.localContrast > 0) g = core.localContrast(g, opts.localContrast);
    const out = new Uint8ClampedArray(img.data.length);
    for (let i = 0; i < g.data.length; i++) {
      const k = g0.data[i] > 0.002 ? g.data[i] / g0.data[i] : 0, p = i * 4;
      out[p] = img.data[p] * k; out[p + 1] = img.data[p + 1] * k; out[p + 2] = img.data[p + 2] * k; out[p + 3] = img.data[p + 3];
    }
    return { data: out, width: img.width, height: img.height };
  }

  function prepRGB(img, opts, sw, sh) {
    let rgb = core.resampleRGBA(toneRGB(img, opts), sw, sh);
    if (opts.palette) rgb = core.ditherRGB(rgb, {
      alg: opts.alg || "floyd-steinberg", palette: opts.palette,
      seed: opts.seed, serpentine: opts.serpentine, strength: opts.strength, space: colorSpace(opts),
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

  // Symbol matching (chafa-style): every cell is compared against a symbol
  // library at 4×8 subpixels; for color output each candidate gets its optimal
  // foreground/background (means under/outside the mask) and the cell keeps
  // the one with the least squared error. Mono output thresholds instead.
  function renderSymbols(img, opts) {
    opts = opts || {};
    const CW = 4, CH = 8, N = CW * CH;
    const { sw, sh } = gridFor(img, opts.width || 80, CW, CH, opts.aspect, opts.exact);
    const lib = SYM.library(SYM.parseSets(opts.symbols), CW, CH, opts.atlas);
    const mono = !!opts.mono;
    const cols = sw / CW, rows = sh / CH;
    const lines = [];
    const pal = opts.palette ? core.resolvePalette(opts.palette, img) : null;
    const nearestPal = (c) => {
      let best = pal[0], bd = Infinity;
      for (const q of pal) { const d = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2; if (d < bd) { bd = d; best = q; } }
      return best;
    };
    if (mono) {
      const g = prepGray(img, opts, sw, sh);
      // Blend in a dithered target so smooth tone survives (same trick as shape mode).
      const mix = opts.strength == null ? 0.6 : Math.max(0, Math.min(1, opts.strength));
      if (mix > 0) {
        const d = core.ditherGray(g, ditherOpts(Object.assign({}, opts, { alg: opts.alg || "floyd-steinberg" }), 2));
        for (let i = 0; i < g.data.length; i++) g.data[i] = g.data[i] * (1 - mix) + d.data[i] * mix;
      }
      const cell = new Float32Array(N);
      for (let cy = 0; cy < rows; cy++) {
        let line = "";
        for (let cx = 0; cx < cols; cx++) {
          let sumSq = 0;
          for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const v = g.data[(cy * CH + y) * sw + cx * CW + x]; cell[y * CW + x] = v; sumSq += v * v; }
          let best = " ", bestScore = sumSq;
          for (const sym of lib) {
            let dot = 0;
            for (let i = 0; i < sym.on.length; i++) dot += cell[sym.on[i]];
            const score = sumSq - 2 * dot + sym.ink;
            if (score < bestScore) { bestScore = score; best = sym.ch; }
          }
          line += best;
        }
        lines.push(line);
      }
      return lines.join("\n");
    }
    // color: RGB cells (palette dithered first when requested)
    let rgb = core.resampleRGBA(toneRGB(img, opts), sw, sh);
    if (pal) rgb = core.ditherRGB(rgb, { alg: opts.alg || "floyd-steinberg", palette: pal, strength: opts.strength, serpentine: opts.serpentine, space: colorSpace(opts) });
    // penalty scale: a fraction of a cell's total squared magnitude at mid-gray
    const busyPenalty = (opts.busyPenalty == null ? 0.035 : opts.busyPenalty) * N * 3 * 128 * 128;
    for (const sym of lib) if (sym.busy === undefined) sym.busy = sym.ch.codePointAt(0) >= 0x2800 && sym.ch.codePointAt(0) <= 0x28ff || sym.ch === "░" || sym.ch === "▒" || sym.ch === "▓";
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
    for (let cy = 0; cy < rows; cy++) {
      let line = "", curFg = "", curBg = "";
      for (let cx = 0; cx < cols; cx++) {
        let sr = 0, sg = 0, sb = 0;
        for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
          const p = ((cy * CH + y) * sw + cx * CW + x) * 4, a = rgb.data[p + 3] / 255, i = y * CW + x;
          R[i] = rgb.data[p] * a; G[i] = rgb.data[p + 1] * a; B[i] = rgb.data[p + 2] * a;
          sr += R[i]; sg += G[i]; sb += B[i];
        }
        let best = null, bestGain = -1, bestFg = null, bestBg = null;
        for (const sym of lib) {
          const n1 = sym.ink, n0 = N - n1;
          let r1 = 0, g1 = 0, b1 = 0;
          for (let i = 0; i < sym.on.length; i++) { const k = sym.on[i]; r1 += R[k]; g1 += G[k]; b1 += B[k]; }
          const r0 = sr - r1, g0 = sg - g1, b0 = sb - b1;
          let gain = (n1 ? (r1 * r1 + g1 * g1 + b1 * b1) / n1 : 0) + (n0 ? (r0 * r0 + g0 * g0 + b0 * b0) / n0 : 0);
          // Busy glyphs (braille, dotted) must beat a block by a margin, or flat
          // areas fill with noise that fonts then render as speckle.
          if (sym.busy) gain -= busyPenalty;
          if (gain > bestGain) { bestGain = gain; best = sym; bestFg = n1 ? [r1 / n1, g1 / n1, b1 / n1] : [0, 0, 0]; bestBg = n0 ? [r0 / n0, g0 / n0, b0 / n0] : [0, 0, 0]; }
        }
        let fg = bestFg.map(Math.round), bg = bestBg.map(Math.round);
        if (pal) { fg = nearestPal(fg); bg = nearestPal(bg); }
        const fgs = "38;2;" + fg[0] + ";" + fg[1] + ";" + fg[2], bgs = "48;2;" + bg[0] + ";" + bg[1] + ";" + bg[2];
        if (fgs !== curFg) { line += "\x1b[" + fgs + "m"; curFg = fgs; }
        if (bgs !== curBg) { line += "\x1b[" + bgs + "m"; curBg = bgs; }
        line += best.ch;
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

  // ---------------------------------------------------------------- shape matching

  // Glyph bitmaps as 6×8 cells (5×7 glyph + 1px gap), from the bundled font.
  let GLYPHS = null;
  function glyphTable() {
    if (GLYPHS) return GLYPHS;
    GLYPHS = [];
    for (const ch of Object.keys(FONT)) {
      const on = [];
      for (let col = 0; col < 5; col++)
        for (let bit = 0; bit < 7; bit++)
          if (FONT[ch][col] & (1 << bit)) on.push(bit * 6 + col);
      GLYPHS.push({ ch, on, ink: on.length });
    }
    return GLYPHS;
  }

  // Build a glyph table (for shape matching / rasterizing) from an atlas
  // { cell: [w, h], glyphs: { "A": "hex…" } } — each glyph is h rows of w bits,
  // packed MSB-first into hex (rows padded to whole bytes).
  function atlasTable(atlas) {
    const [cw, ch] = atlas.cell, bytesPerRow = Math.ceil(cw / 8);
    const out = [];
    for (const chr of Object.keys(atlas.glyphs)) {
      const hex = atlas.glyphs[chr], on = [];
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          const byteIdx = y * bytesPerRow + (x >> 3), byte = parseInt(hex.substr(byteIdx * 2, 2), 16) || 0;
          if (byte & (0x80 >> (x & 7))) on.push(y * cw + x);
        }
      out.push({ ch: chr, on, ink: on.length });
    }
    return { cw, ch, glyphs: out };
  }

  // Structure-aware ASCII: each 6×8 cell picks the glyph whose bitmap best
  // matches the local pixels (least squares), so edges and curves become the
  // strokes that actually look like them — not just a density ramp.
  function renderShape(img, opts) {
    opts = opts || {};
    const atlasSrc = fontAtlasFor(opts);
    const atlas = atlasSrc ? atlasTable(atlasSrc) : null;
    const CW = atlas ? atlas.cw : 6, CH = atlas ? atlas.ch : 8;
    const { sw, sh } = gridFor(img, opts.width || 80, CW, CH, opts.aspect, opts.exact);
    const g = prepGray(img, opts, sw, sh);
    // Shape matching on a flat mid-gray yields nothing; mix in a dithered
    // target so tone survives where there is no structure to follow.
    const mix = opts.strength == null ? 0.5 : Math.max(0, Math.min(1, opts.strength));
    if (mix > 0) {
      const d = core.ditherGray(g, ditherOpts(Object.assign({}, opts, { alg: opts.alg === "none" ? "floyd-steinberg" : opts.alg || "floyd-steinberg" }), 2));
      for (let i = 0; i < g.data.length; i++) g.data[i] = g.data[i] * (1 - mix) + d.data[i] * mix;
    }
    let glyphs = atlas ? atlas.glyphs : glyphTable();
    if (!opts.charset) glyphs = glyphs.filter((gl) => !/[A-Za-z]/.test(gl.ch)); // letters read as text, not texture
    if (opts.charset) { // restrict candidates to a ramp's characters (+ space)
      const allow = new Set([...resolveCharset(opts.charset)].map((c) => (FONT[c] ? c : c.toUpperCase())));
      allow.add(" ");
      const sub = glyphs.filter((gl) => allow.has(gl.ch));
      if (sub.length >= 2) glyphs = sub;
    }
    const cols = sw / CW, rows = sh / CH;
    const lines = [];
    const cell = new Float32Array(CW * CH);
    for (let cy = 0; cy < rows; cy++) {
      let line = "";
      for (let cx = 0; cx < cols; cx++) {
        let sumSq = 0;
        for (let y = 0; y < CH; y++)
          for (let x = 0; x < CW; x++) {
            const v = g.data[(cy * CH + y) * sw + cx * CW + x];
            cell[y * CW + x] = v; sumSq += v * v;
          }
        // SSE = Σv² − 2Σ(v·b) + Σb  → minimize (Σb − 2·Σ over glyph pixels)
        let best = " ", bestScore = sumSq;
        for (const gl of glyphs) {
          let dot = 0;
          for (let i = 0; i < gl.on.length; i++) dot += cell[gl.on[i]];
          const score = sumSq - 2 * dot + gl.ink;
          if (score < bestScore) { bestScore = score; best = gl.ch; }
        }
        line += best;
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  // Wrap mono art lines in truecolor foreground escapes, one color per cell,
  // taken from the image resampled to the character grid.
  function colorize(lines, img, opts) {
    const cols = Math.max.apply(null, lines.map((l) => [...l].length)), rows = lines.length;
    const rgb = prepRGB(img, opts, cols, rows);
    const boost = opts.colorBoost == null ? 1.15 : opts.colorBoost;
    return lines.map((line, y) => {
      let out = "", cur = "";
      const chars = [...line];
      for (let x = 0; x < chars.length; x++) {
        if (chars[x] === " " || chars[x] === "\u2800") { out += chars[x]; continue; }
        let c = rgbAt(rgb, x, y);
        // lift very dark cells so the glyph stays visible on black
        const m = Math.max(c[0], c[1], c[2]);
        const k = m > 0 ? Math.min(255 / m, boost) * (m < 60 ? 60 / Math.max(1, m) : 1) : 1;
        c = c.map((v) => Math.min(255, Math.round(v * k)));
        const fg = "38;2;" + c[0] + ";" + c[1] + ";" + c[2];
        if (fg !== cur) { out += "\x1b[" + fg + "m"; cur = fg; }
        out += chars[x];
      }
      return out + (cur ? "\x1b[0m" : "");
    });
  }

  // Box-drawing frame around (possibly ANSI) art, optional title.
  const FRAMES = {
    single: "┌─┐││└─┘", double: "╔═╗║║╚═╝", round: "╭─╮││╰─╯", heavy: "┏━┓┃┃┗━┛", ascii: "+-+||+-+",
  };
  function frame(text, opts) {
    opts = opts || {};
    const st = FRAMES[opts.style || "single"];
    if (!st) throw new Error("frame style must be one of: " + Object.keys(FRAMES).join(", "));
    const [tl, hz, tr, vl, vr, bl, , br] = [...st];
    const pad = opts.pad == null ? 1 : opts.pad;
    const lines = String(text).replace(/\r/g, "").split("\n");
    while (lines.length && stripAnsi(lines[lines.length - 1]).trim() === "") lines.pop();
    const width = Math.max.apply(null, lines.map((l) => strWidth(l)).concat([1]));
    const inner = width + pad * 2;
    let top = hz.repeat(inner);
    if (opts.title) {
      const t = " " + opts.title + " ";
      const left = Math.max(0, Math.floor((inner - strWidth(t)) / 2));
      top = hz.repeat(left) + t + hz.repeat(Math.max(0, inner - left - strWidth(t)));
    }
    const out = [tl + top + tr];
    for (const l of lines) {
      const vis = strWidth(l);
      out.push(vl + " ".repeat(pad) + l + " ".repeat(width - vis + pad) + vr);
    }
    out.push(bl + hz.repeat(inner) + br);
    return out.join("\n");
  }

  // ---------------------------------------------------------------- banner

  // Render text to a 1-bit bitmap with the 5x7 font. Handles \n.
  function textBitmap(text, opts) {
    opts = opts || {};
    const scale = Math.max(1, opts.scale | 0 || 1);
    const atlas = fontAtlasFor(opts);
    if (atlas) {
      const t = atlasTable(atlas), byCh = new Map(t.glyphs.map((g) => [g.ch, g]));
      const rows = String(text).split(/\r?\n/);
      const w = Math.max.apply(null, rows.map((r) => Math.max(1, [...r].length * t.cw))), h = rows.length * t.ch;
      const data = new Float32Array(w * h);
      rows.forEach((row, ri) => [...row].forEach((ch, ci) => {
        const g = byCh.get(ch) || byCh.get("?");
        if (g) for (const i of g.on) data[(ri * t.ch + ((i / t.cw) | 0)) * w + ci * t.cw + (i % t.cw)] = 1;
      }));
      let bmp = { data, width: w, height: h };
      if (scale > 1) { const up = new Float32Array(w * scale * h * scale); for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) up[y * w * scale + x] = data[((y / scale) | 0) * w + ((x / scale) | 0)]; bmp = { data: up, width: w * scale, height: h * scale }; }
      return bmp;
    }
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
    const bmp = textBitmap(text, { scale: opts.scale, font: opts.font, atlas: opts.atlas });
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

  // Terminal cell width of a code point: 0 (combining), 2 (East Asian wide / emoji), else 1.
  function charWidth(cp) {
    if (cp === 0) return 0;
    if ((cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x20d0 && cp <= 0x20ff) || cp === 0x200d) return 0;
    if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1f64f) || (cp >= 0x1f680 && cp <= 0x1f6ff) || (cp >= 0x1f900 && cp <= 0x1f9ff) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
    return 1;
  }
  function strWidth(s) { let w = 0; for (const ch of stripAnsi(s)) w += charWidth(ch.codePointAt(0)); return w; }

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

  // Re-quantize truecolor SGR escapes to xterm-256 or the 16 ANSI colors —
  // for terminals and log viewers without 24-bit color.
  function limitColors(text, mode) {
    if (mode !== 16 && mode !== 256 && mode !== "16" && mode !== "256") return text;
    const m = Number(mode);
    const cube = (v) => { if (v < 48) return 0; if (v < 115) return 1; return Math.min(5, ((v - 35) / 40) | 0); };
    const to256 = (r, g, b) => {
      // gray ramp if nearly neutral, else 6x6x6 cube
      if (Math.abs(r - g) < 12 && Math.abs(g - b) < 12) { const v = (r + g + b) / 3; if (v < 4) return 16; if (v > 247) return 231; return 232 + Math.min(23, Math.round((v - 8) / 10)); }
      return 16 + 36 * cube(r) + 6 * cube(g) + cube(b);
    };
    const BASE16 = [[0, 0, 0], [205, 0, 0], [0, 205, 0], [205, 205, 0], [0, 0, 238], [205, 0, 205], [0, 205, 205], [229, 229, 229], [127, 127, 127], [255, 0, 0], [0, 255, 0], [255, 255, 0], [92, 92, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255]];
    const to16 = (r, g, b) => { let bi = 0, bd = Infinity; for (let i = 0; i < 16; i++) { const c = BASE16[i], d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
    return String(text).replace(/\x1b\[([0-9;]*)m/g, (all, ps) => {
      const parts = ps.split(";").map(Number), out = [];
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if ((p === 38 || p === 48) && parts[i + 1] === 2) {
          const r = parts[i + 2] | 0, g = parts[i + 3] | 0, b = parts[i + 4] | 0;
          if (m === 256) out.push(p + ";5;" + to256(r, g, b));
          else { const k = to16(r, g, b); out.push(String((p === 38 ? (k < 8 ? 30 : 90 - 8) : (k < 8 ? 40 : 100 - 8)) + k)); }
          i += 4;
        } else out.push(String(p));
      }
      return "\x1b[" + out.join(";") + "m";
    });
  }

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

  /* toSvgAnim(frames, opts) — one self-contained looping SVG: every frame is a <g>,
     a CSS keyframe steps() animation shows exactly one at a time. Renders in GitHub
     READMEs (plain <img> embed), browsers, and editors — no JS, crisp text. */
  function toSvgAnim(frames, opts) {
    opts = opts || {};
    const size = opts.fontSize || 12, cw = size * 0.6, lh = size * 1.0;
    const fps = opts.fps || 10;
    const plain = frames.map((f) => String(f).replace(/\r/g, ""));
    let cols = 1, rows = 1;
    for (const f of plain) {
      const ls = f.split("\n");
      rows = Math.max(rows, ls.length);
      for (const l of ls) cols = Math.max(cols, [...stripAnsi(l)].length);
    }
    const pad = size;
    const W = Math.ceil(cols * cw + pad * 2), H = Math.ceil(rows * lh + pad * 2);
    const bg = opts.paper ? "#f4f1ea" : "#000", fg = opts.paper ? "#1a1a1a" : "#e8e8e8";
    const n = plain.length, dur = (n / fps).toFixed(3);
    let out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
      '" viewBox="0 0 ' + W + " " + H + '" font-family="ui-monospace,Consolas,\'Cascadia Mono\',Menlo,monospace" font-size="' + size + '">\n';
    out += "<style>.f{visibility:hidden}";
    for (let i = 0; i < n; i++) {
      const from = ((i / n) * 100).toFixed(4), to = (((i + 1) / n) * 100).toFixed(4);
      out += "@keyframes k" + i + "{0%,100%{visibility:hidden}" + from + "%{visibility:visible}" + (to < 100 ? to + "%{visibility:hidden}" : "") + "}";
      out += "#f" + i + "{animation:k" + i + " " + dur + "s steps(1) infinite}";
    }
    out += "</style>\n";
    out += '<rect width="' + W + '" height="' + H + '" fill="' + bg + '"/>\n';
    plain.forEach((frame, fi) => {
      out += '<g id="f' + fi + '" class="f">\n';
      frame.split("\n").forEach((line, i) => {
        const runs = parseAnsiLine(line);
        const y = pad + (i + 0.8) * lh;
        let x = pad;
        for (const r of runs) {
          const m = [...r.text].length;
          if (r.bg) out += '<rect x="' + x.toFixed(1) + '" y="' + (pad + i * lh).toFixed(1) + '" width="' + (m * cw).toFixed(1) + '" height="' + lh.toFixed(1) + '" fill="' + hex(r.bg) + '"/>';
          x += m * cw;
        }
        x = pad;
        if (stripAnsi(line).trim()) {
          out += '<text y="' + y.toFixed(1) + '" xml:space="preserve" fill="' + fg + '">';
          for (const r of runs) {
            const m = [...r.text].length;
            out += '<tspan x="' + x.toFixed(1) + '" textLength="' + (m * cw).toFixed(1) + '" lengthAdjust="spacingAndGlyphs"' + (r.fg ? ' fill="' + hex(r.fg) + '"' : "") + ">" + escapeHtml(r.text) + "</tspan>";
            x += m * cw;
          }
          out += "</text>\n";
        }
      });
      out += "</g>\n";
    });
    return out + "</svg>\n";
  }

  // ---------------------------------------------------------------- rasterize

  // Text art → RGBA pixels, 6×12 px per cell (×scale). Every character family
  // this tool emits renders faithfully: braille dots, block elements, shades,
  // bars, and the 5×7 font for printable ASCII. Unknown glyphs use density.
  // ---- procedural box-drawing / arrow glyphs for the rasterizer (crisp at any cell size, no font needed)
  // arms: U R D L as 0 none | 1 light | 2 heavy | 3 double; flags: r rounded, d dashes (2/3/4)
  const BOXARMS = {};
  (function () {
    const add = (chars, arms, extra) => { for (const ch of chars) BOXARMS[ch] = Object.assign({ arms }, extra || {}); };
    add("─", [0, 1, 0, 1]); add("│", [1, 0, 1, 0]); add("┌", [0, 1, 1, 0]); add("┐", [0, 0, 1, 1]); add("└", [1, 1, 0, 0]); add("┘", [1, 0, 0, 1]);
    add("├", [1, 1, 1, 0]); add("┤", [1, 0, 1, 1]); add("┬", [0, 1, 1, 1]); add("┴", [1, 1, 0, 1]); add("┼", [1, 1, 1, 1]);
    add("╴", [0, 0, 0, 1]); add("╵", [1, 0, 0, 0]); add("╶", [0, 1, 0, 0]); add("╷", [0, 0, 1, 0]);
    add("━", [0, 2, 0, 2]); add("┃", [2, 0, 2, 0]); add("┏", [0, 2, 2, 0]); add("┓", [0, 0, 2, 2]); add("┗", [2, 2, 0, 0]); add("┛", [2, 0, 0, 2]);
    add("┣", [2, 2, 2, 0]); add("┫", [2, 0, 2, 2]); add("┳", [0, 2, 2, 2]); add("┻", [2, 2, 0, 2]); add("╋", [2, 2, 2, 2]);
    add("╸", [0, 0, 0, 2]); add("╹", [2, 0, 0, 0]); add("╺", [0, 2, 0, 0]); add("╻", [0, 0, 2, 0]);
    add("═", [0, 3, 0, 3]); add("║", [3, 0, 3, 0]); add("╔", [0, 3, 3, 0]); add("╗", [0, 0, 3, 3]); add("╚", [3, 3, 0, 0]); add("╝", [3, 0, 0, 3]);
    add("╠", [3, 3, 3, 0]); add("╣", [3, 0, 3, 3]); add("╦", [0, 3, 3, 3]); add("╩", [3, 3, 0, 3]); add("╬", [3, 3, 3, 3]);
    add("╒", [0, 3, 1, 0]); add("╓", [0, 1, 3, 0]); add("╕", [0, 0, 1, 3]); add("╖", [0, 0, 3, 1]); add("╘", [1, 3, 0, 0]); add("╙", [3, 1, 0, 0]); add("╛", [1, 0, 0, 3]); add("╜", [3, 0, 0, 1]);
    add("╞", [1, 3, 1, 0]); add("╟", [3, 1, 3, 0]); add("╡", [1, 0, 1, 3]); add("╢", [3, 0, 3, 1]); add("╤", [0, 3, 1, 3]); add("╥", [0, 1, 3, 1]); add("╧", [1, 3, 0, 3]); add("╨", [3, 1, 0, 1]); add("╪", [1, 3, 1, 3]); add("╫", [3, 1, 3, 1]);
    add("╭", [0, 1, 1, 0], { r: 1 }); add("╮", [0, 0, 1, 1], { r: 1 }); add("╰", [1, 1, 0, 0], { r: 1 }); add("╯", [1, 0, 0, 1], { r: 1 });
    add("╌", [0, 1, 0, 1], { d: 2 }); add("┄", [0, 1, 0, 1], { d: 3 }); add("┈", [0, 1, 0, 1], { d: 4 }); add("╍", [0, 2, 0, 2], { d: 2 }); add("┅", [0, 2, 0, 2], { d: 3 }); add("┉", [0, 2, 0, 2], { d: 4 });
    add("╎", [1, 0, 1, 0], { d: 2 }); add("┆", [1, 0, 1, 0], { d: 3 }); add("┊", [1, 0, 1, 0], { d: 4 }); add("╏", [2, 0, 2, 0], { d: 2 }); add("┇", [2, 0, 2, 0], { d: 3 }); add("┋", [2, 0, 2, 0], { d: 4 });
  })();
  // Paint ch into mask (CW×CH, row-major). Returns true when handled.
  function boxGlyphMask(ch, CW, CH, mask) {
    const fill = (x0, y0, x1, y1) => { x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(CW, Math.round(x1)); y1 = Math.min(CH, Math.round(y1)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * CW + x] = 1; };
    const cx = CW >> 1, cy = CH >> 1, t = Math.max(1, Math.round(Math.min(CW, CH) / 8)), th = Math.max(t + 1, Math.round(t * 2.5));
    const g = Math.max(1, Math.round(Math.min(CW, CH) / 5)); // half-gap of double lines
    if (ch === "▲" || ch === "▴" || ch === "△") { const h = ch === "▴" ? CH / 3 : CH / 2, y0 = (CH - h) / 2; for (let y = 0; y < h; y++) { const f = y / h; fill(cx - f * cx, y0 + y, cx + f * cx + 1, y0 + y + 1); } return true; }
    if (ch === "▼" || ch === "▾" || ch === "▽") { const h = ch === "▾" ? CH / 3 : CH / 2, y0 = (CH - h) / 2; for (let y = 0; y < h; y++) { const f = 1 - y / h; fill(cx - f * cx, y0 + y, cx + f * cx + 1, y0 + y + 1); } return true; }
    if (ch === "▶" || ch === "▸" || ch === "▷" || ch === "►") { const w = ch === "▸" ? CW * 0.6 : CW, x0 = (CW - w) / 2, h = CH / 2, y0 = (CH - h) / 2; for (let x = 0; x < w; x++) { const f = 1 - x / w; fill(x0 + x, y0 + (h / 2) * (1 - f), x0 + x + 1, y0 + (h / 2) * (1 + f) + 1); } return true; }
    if (ch === "◀" || ch === "◂" || ch === "◁" || ch === "◄") { const w = ch === "◂" ? CW * 0.6 : CW, x0 = (CW - w) / 2, h = CH / 2, y0 = (CH - h) / 2; for (let x = 0; x < w; x++) { const f = x / w; fill(x0 + x, y0 + (h / 2) * (1 - f), x0 + x + 1, y0 + (h / 2) * (1 + f) + 1); } return true; }
    if (ch === "╱" || ch === "╲" || ch === "╳") {
      const n = Math.max(CW, CH) * 2;
      for (let i = 0; i <= n; i++) { const f = i / n; const y = f * (CH - 1); if (ch !== "╲") fill((1 - f) * (CW - 1), y, (1 - f) * (CW - 1) + t, y + 1); if (ch !== "╱") fill(f * (CW - 1), y, f * (CW - 1) + t, y + 1); }
      return true;
    }
    const b = BOXARMS[ch];
    if (!b) return false;
    const [au, ar, ad, al] = b.arms;
    const dashOn = (p, len, n) => n ? Math.floor((p * 2 * n) / len) % 2 === 0 : true;
    const hseg = (x0, x1, y, w, dash) => { for (let x = Math.round(x0); x < Math.round(x1); x++) if (dashOn(x, CW, dash)) fill(x, y - Math.floor(w / 2), x + 1, y - Math.floor(w / 2) + w); };
    const vseg = (y0, y1, x, w, dash) => { for (let y = Math.round(y0); y < Math.round(y1); y++) if (dashOn(y, CH, dash)) fill(x - Math.floor(w / 2), y, x - Math.floor(w / 2) + w, y + 1); };
    if (b.r) { // rounded corner: two straight arms + a quarter arc
      const r = Math.max(1, Math.min(cx, cy) - 1);
      if (ar) hseg(cx + r, CW, cy, t); if (al) hseg(0, cx - r + 1, cy, t);
      if (ad) vseg(cy + r, CH, cx, t); if (au) vseg(0, cy - r + 1, cx, t);
      const ox = ar ? cx + r : cx - r, oy = ad ? cy + r : cy - r; // arc centre
      for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI / 2; const px = ox + (ar ? -1 : 1) * r * Math.cos(a), py = oy + (ad ? -1 : 1) * r * Math.sin(a); fill(px, py, px + t, py + t); }
      return true;
    }
    const heavy = Math.max(au, ar, ad, al) === 2 && !b.d;
    const anyDouble = au === 3 || ar === 3 || ad === 3 || al === 3;
    if (!anyDouble) {
      const w = (k) => (k === 2 ? th : t);
      if (au) vseg(0, cy + 1, cx, w(au), b.d); if (ad) vseg(cy, CH, cx, w(ad), b.d);
      if (al) hseg(0, cx + 1, cy, w(al), b.d); if (ar) hseg(cx, CW, cy, w(ar), b.d);
      const cw = heavy ? th : t; if (!b.d) fill(cx - Math.floor(cw / 2), cy - Math.floor(cw / 2), cx - Math.floor(cw / 2) + cw, cy - Math.floor(cw / 2) + cw);
      return true;
    }
    // double lines: each arm is two parallel lines up to a centre square; the square's free sides close the shape
    if (al === 3) { hseg(0, cx - g + 1, cy - g, t); hseg(0, cx - g + 1, cy + g, t); } else if (al) hseg(0, cx + 1, cy, t);
    if (ar === 3) { hseg(cx + g, CW, cy - g, t); hseg(cx + g, CW, cy + g, t); } else if (ar) hseg(cx, CW, cy, t);
    if (au === 3) { vseg(0, cy - g + 1, cx - g, t); vseg(0, cy - g + 1, cx + g, t); } else if (au) vseg(0, cy + 1, cx, t);
    if (ad === 3) { vseg(cy + g, CH, cx - g, t); vseg(cy + g, CH, cx + g, t); } else if (ad) vseg(cy, CH, cx, t);
    if (au !== 3) hseg(cx - g, cx + g + 1, cy - g, t);
    if (ad !== 3) hseg(cx - g, cx + g + 1, cy + g, t);
    if (al !== 3) vseg(cy - g, cy + g + 1, cx - g, t);
    if (ar !== 3) vseg(cy - g, cy + g + 1, cx + g, t);
    return true;
  }

  function rasterize(text, opts) {
    opts = opts || {};
    const atlasSrc = fontAtlasFor(opts);
    const atlas = atlasSrc ? atlasTable(atlasSrc) : null;
    const atlasMap = atlas ? new Map(atlas.glyphs.map((g) => [g.ch, g])) : null;
    const scale = Math.max(1, opts.scale | 0 || 1), CW = atlas ? atlas.cw : 6, CH = atlas ? atlas.ch : 12;
    const lines = String(text).replace(/\r/g, "").split("\n");
    while (lines.length && stripAnsi(lines[lines.length - 1]).trim() === "") lines.pop();
    const cols = Math.max.apply(null, lines.map((l) => [...stripAnsi(l)].length).concat([1]));
    const rows = Math.max(1, lines.length);
    const W = cols * CW * scale, H = rows * CH * scale;
    const out = new Uint8ClampedArray(W * H * 4);
    const BG = opts.paper ? [244, 241, 234] : opts.bg || [0, 0, 0];
    const FG = opts.paper ? [26, 26, 26] : opts.fg || [232, 232, 232];
    for (let i = 0; i < W * H; i++) { out[i * 4] = BG[0]; out[i * 4 + 1] = BG[1]; out[i * 4 + 2] = BG[2]; out[i * 4 + 3] = 255; }
    const mask = new Uint8Array(CW * CH);
    const cellMask = (ch) => {
      mask.fill(0);
      const cp = ch.codePointAt(0);
      const fillRect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * CW + x] = 1; };
      const hw = CW / 2, qh = CH / 4, hh = CH / 2, th = CH / 3;
      if (cp >= 0x2800 && cp <= 0x28ff) {
        const bits = cp - 0x2800, dot = Math.max(1, Math.floor(Math.min(hw, qh) * 0.7));
        for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++)
          if (bits & BRAILLE_BITS[dy][dx]) fillRect(Math.round(dx * hw), Math.round(dy * qh), Math.round(dx * hw) + dot, Math.round(dy * qh) + dot);
        return;
      }
      const q = QUADRANTS.indexOf(ch);
      if (q > 0) {
        if (q & 1) fillRect(0, 0, Math.round(hw), Math.round(hh)); if (q & 2) fillRect(Math.round(hw), 0, CW, Math.round(hh));
        if (q & 4) fillRect(0, Math.round(hh), Math.round(hw), CH); if (q & 8) fillRect(Math.round(hw), Math.round(hh), CW, CH);
        return;
      }
      const sx = sextantBits(cp);
      if (sx > 0 && cp >= 0x1fb00) {
        let bit = 1;
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++, bit <<= 1)
          if (sx & bit) fillRect(Math.round(dx * hw), Math.round(dy * th), Math.round((dx + 1) * hw), Math.round((dy + 1) * th));
        return;
      }
      if (ch === "\u2591" || ch === "\u2592" || ch === "\u2593") {
        const dens = ch === "\u2591" ? 1 : ch === "\u2592" ? 2 : 3;
        for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
          const k = ((x >> 1) + (y >> 1)) & 3;
          if ((dens === 1 && k === 0) || (dens === 2 && (k & 1) === 0) || (dens === 3 && k !== 3)) mask[y * CW + x] = 1;
        }
        return;
      }
      const bar = "\u2581\u2582\u2583\u2584\u2585\u2586\u2587\u2588".indexOf(ch);
      if (bar >= 0 && ch !== "\u2584" && ch !== "\u2588") { fillRect(0, CH - Math.round(((bar + 1) * CH) / 8), CW, CH); return; }
      if (boxGlyphMask(ch, CW, CH, mask)) return;
      if (atlasMap && atlasMap.has(ch)) { for (const i of atlasMap.get(ch).on) mask[i] = 1; return; }
      let glyphCh = ch;
      if (!FONT[glyphCh]) glyphCh = ch.toUpperCase();
      if (FONT[glyphCh]) {
        const gl = FONT[glyphCh];
        const gh = Math.max(7, Math.round(CH * 0.83)), gw = Math.max(5, Math.round(CW * 0.83)); // glyph box inside the cell
        for (let y = 0; y < gh && y < CH; y++) {
          const bit = Math.min(6, Math.floor((y * 7) / gh));
          for (let x = 0; x < gw && x < CW; x++) {
            const col = Math.min(4, Math.floor((x * 5) / gw));
            if (gl[col] & (1 << bit)) mask[y * CW + x] = 1;
          }
        }
        return;
      }
      const sm = SYM.maskFor(ch, CW, CH);
      if (sm) { mask.set(sm); return; }
      if (ch !== " " && (ch in DENSITY ? DENSITY[ch] : 0.5) >= 0.5) fillRect(1, 1, 5, 11);
    };
    lines.forEach((line, row) => {
      let col = 0;
      for (const run of parseAnsiLine(line)) {
        const fg = run.fg || FG, bg = run.bg || null;
        for (const ch of run.text) {
          cellMask(ch);
          for (let y = 0; y < CH * scale; y++) {
            const my = (y / scale) | 0;
            for (let x = 0; x < CW * scale; x++) {
              const on = mask[my * CW + ((x / scale) | 0)];
              const c = on ? fg : bg;
              if (!c) continue;
              const o = ((row * CH * scale + y) * W + col * CW * scale + x) * 4;
              out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2];
            }
          }
          col++;
        }
      }
    });
    return { data: out, width: W, height: H };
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
    if (!lines.length) lines.push(" "); // empty input decodes to one blank cell, never a 0-size image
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
    if (!rawLines.length) rawLines.push(" ");
    const width = Math.max.apply(null, rawLines.map((l) => [...stripAnsi(l)].length).concat([1]));
    const plain = stripAnsi(text);
    if (/[^ \u2580\u2584\u2588\n]/.test(plain)) return decodeAnsiSymbols(rawLines, width);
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

  // ANSI art with arbitrary symbols: paint each cell's fg/bg through the
  // symbol mask at 4×8 subpixels (falls back to density for unknown glyphs).
  function decodeAnsiSymbols(rawLines, width) {
    const CW = 4, CH = 8, W = width * CW, H = rawLines.length * CH;
    const data = new Uint8ClampedArray(W * H * 4);
    rawLines.forEach((line, row) => {
      let x = 0;
      for (const run of parseAnsiLine(line)) {
        const fg = run.fg || [255, 255, 255], bg = run.bg || [0, 0, 0];
        for (const ch of run.text) {
          let m = SYM.maskFor(ch, CW, CH);
          if (!m) { const d = ch in DENSITY ? DENSITY[ch] : 0.5; m = new Uint8Array(CW * CH); for (let i = 0; i < m.length; i++) m[i] = (i * 7) % 32 < d * 32 ? 1 : 0; }
          for (let y = 0; y < CH; y++) for (let xx = 0; xx < CW; xx++) {
            const c = m[y * CW + xx] ? fg : bg, o = ((row * CH + y) * W + x * CW + xx) * 4;
            data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
          }
          x++;
        }
      }
      for (; x < width; x++) for (let y = 0; y < CH; y++) for (let xx = 0; xx < CW; xx++) { const o = ((row * CH + y) * W + x * CW + xx) * 4; data[o + 3] = 255; }
    });
    return { data, width: W, height: H };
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
  const MODES = ["ascii", "shape", "braille", "blocks", "half", "quadrant", "sextant", "ansi", "symbols", "color", "edge", "flow", "hatch", "stipple"];
  const MODE_INFO = {
    ascii: "character ramp, 1 cell per char",
    shape: "glyph shape matching — strokes follow the image's edges",
    braille: "2×4 dots per char — highest mono detail",
    blocks: "░▒▓█ shade ramp",
    half: "▀▄█ mono half-blocks, 1×2 per char",
    quadrant: "▘▝▖▗ quadrant blocks, 2×2 per char",
    sextant: "2×3 sextant blocks (needs a modern font)",
    ansi: "truecolor ▀ half-blocks for terminals",
    symbols: "per-cell symbol matching (blocks, shapes, braille) with fg+bg color — highest terminal fidelity; --mono for text-only",
    color: "ramp characters with truecolor foreground",
    edge: "Sobel edge sketch with - / | \\ strokes",
    flow: "streamlines follow the image's structure tensor — strokes wrap around forms (seeded)",
    hatch: "pen-and-ink cross-hatch engraving: tone bands from sparse ╱ to ╳ to solid, contours follow edges",
    stipple: "blue-noise dot stippling · • ● — organic, evenly spaced ink",
  };
  // ------------------------------------------------- unique structural modes (v0.13)
  // Shared: gradient field at an arbitrary grid — returns {gx, gy, mag} Float32Arrays.
  function gradients(g) {
    const w = g.width, h = g.height, d = g.data;
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
    const at = (x, y) => d[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const sy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      const k = y * w + x;
      gx[k] = sx; gy[k] = sy; mag[k] = Math.hypot(sx, sy);
    }
    return { gx, gy, mag, w, h };
  }
  // Smoothed structure-tensor orientation: theta of the dominant edge direction (flow runs ALONG edges).
  function flowField(g, radius) {
    const { gx, gy, w, h } = gradients(core.blurGray(g, 1.1));
    const jxx = new Float32Array(w * h), jyy = new Float32Array(w * h), jxy = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) { jxx[k] = gx[k] * gx[k]; jyy[k] = gy[k] * gy[k]; jxy[k] = gx[k] * gy[k]; }
    const box = (src) => { // two-pass box blur, radius cells
      const r = radius | 0, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s2 = 0, n = 0; for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < w) { s2 += src[y * w + xx]; n++; } } tmp[y * w + x] = s2 / n; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s2 = 0, n = 0; for (let i = -r; i <= r; i++) { const yy = y + i; if (yy >= 0 && yy < h) { s2 += tmp[yy * w + x]; n++; } } out[y * w + x] = s2 / n; }
      return out;
    };
    const bxx = box(jxx), byy = box(jyy), bxy = box(jxy);
    const theta = new Float32Array(w * h), coh = new Float32Array(w * h), en = new Float32Array(w * h);
    let emax = 1e-9;
    for (let k = 0; k < w * h; k++) {
      theta[k] = 0.5 * Math.atan2(2 * bxy[k], bxx[k] - byy[k]) + Math.PI / 2; // along the edge
      const tr = bxx[k] + byy[k];
      coh[k] = tr > 1e-9 ? Math.hypot(bxx[k] - byy[k], 2 * bxy[k]) / tr : 0;   // 0 isotropic .. 1 strongly oriented
      en[k] = tr; if (tr > emax) emax = tr;
    }
    for (let k = 0; k < w * h; k++) en[k] /= emax; // 0..1 edge energy
    return { theta, coh, en, w, h };
  }
  const angleGlyph = (theta, set) => { // screen coords, y down; set: 4 glyphs for 0° 45° 90° 135°
    let a = theta % Math.PI; if (a < 0) a += Math.PI;
    return set[Math.round(a / (Math.PI / 4)) % 4];
  };

  /* flow — seeded streamlines traced along the structure tensor; seed density follows ink.
     opts.density (seeds per cell, default 2.2), opts.flowLen (steps, default 10), opts.seed. */
  function renderFlow(img, opts) {
    const cols = opts.width || 80;
    const { sw, sh } = gridFor(img, cols, 2, 4, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const rows = sh / 4;
    const field = flowField(g, 3);
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    const ASCII4 = ["-", "\\", "|", "/"], UNI4 = ["─", "╲", "│", "╱"];
    const set = opts.charset && resolveCharset(opts.charset).length >= 4 ? Array.from(resolveCharset(opts.charset)).slice(0, 4) : UNI4;
    const cellCh = new Array(cols * rows).fill(null);
    const cellW = new Float32Array(cols * rows);
    const ink = (x, y) => { const xx = Math.max(0, Math.min(sw - 1, x | 0)), yy = Math.max(0, Math.min(sh - 1, y | 0)); return g.data[yy * sw + xx]; };
    const idxAt = (x, y) => Math.max(0, Math.min(sh - 1, y | 0)) * sw + Math.max(0, Math.min(sw - 1, x | 0));
    const dirAt = (x, y) => field.theta[idxAt(x, y)];
    const cohAt = (x, y) => field.coh[idxAt(x, y)];
    const enAt = (x, y) => field.en[idxAt(x, y)];
    const seeds = Math.floor(cols * rows * (opts.density == null ? 2.2 : opts.density));
    const maxLen = opts.flowLen == null ? 10 : opts.flowLen;
    for (let i = 0; i < seeds; i++) {
      const x0 = rnd() * sw, y0 = rnd() * sh;
      const v = ink(x0, y0);
      const c0 = cohAt(x0, y0);
      if (c0 < 0.15 || enAt(x0, y0) < 0.02) continue; // flat or featureless regions stay empty
      if (rnd() > Math.pow(v, 1.4) * (0.25 + 0.75 * c0)) continue;
      for (const sgn of [1, -1]) {
        let x = x0, y = y0, px = NaN, py = NaN;
        for (let st = 0; st < maxLen; st++) {
          const th = dirAt(x, y);
          let dx = Math.cos(th) * sgn, dy = Math.sin(th) * sgn;
          if (!Number.isNaN(px) && dx * px + dy * py < 0) { dx = -dx; dy = -dy; } // keep continuity
          px = dx; py = dy;
          x += dx * 1.1; y += dy * 1.1;
          if (x < 0 || y < 0 || x >= sw || y >= sh) break;
          const vv = ink(x, y);
          if (vv < 0.12 || cohAt(x, y) < 0.12 || enAt(x, y) < 0.012) break;
          const cx = Math.min(cols - 1, x / 2 | 0), cy = Math.min(rows - 1, y / 4 | 0);
          const k = cy * cols + cx;
          if (vv > cellW[k]) { cellW[k] = vv; cellCh[k] = angleGlyph(dirAt(x, y), set); }
        }
      }
    }
    const out = [];
    for (let y = 0; y < rows; y++) { let line = ""; for (let x = 0; x < cols; x++) line += cellCh[y * cols + x] || " "; out.push(line.replace(/\s+$/, "")); }
    return finishStructural(out, img, opts);
  }

  /* hatch — engraving: tone bands from sparse diagonals to crosshatch to solid; strong edges draw their contour. */
  function renderHatch(img, opts) {
    const cols = opts.width || 80;
    const { sw, sh } = gridFor(img, cols, 1, 1, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const rows = sh;
    const ascii = opts.charset === "ascii";
    const DIAG = ascii ? "/" : "╱", CROSS = ascii ? "X" : "╳", DARK = ascii ? "#" : "▓", FULL = ascii ? "@" : "█";
    const EDGE4 = ascii ? ["-", "\\", "|", "/"] : ["─", "╲", "│", "╱"];
    const { mag } = gradients(g);
    const field = flowField(g, 2);
    let emax = 1e-9; for (let k = 0; k < mag.length; k++) emax = Math.max(emax, mag[k]);
    const sorted = Float32Array.from(mag).sort();
    const median = sorted[sorted.length >> 1] || 0;
    const out = [];
    for (let y = 0; y < rows; y++) {
      let line = "";
      for (let x = 0; x < cols; x++) {
        const k = y * sw + x;
        const v = g.data[k]; // ink
        const band = Math.min(6, Math.floor(v * 7));
        let ch = " ";
        if (band === 1) ch = (x + y * 2) % 4 === 0 ? "." : " ";
        else if (band === 2) ch = (x + y) % 3 === 0 ? DIAG : " ";
        else if (band === 3) ch = (x + y) % 2 === 0 ? DIAG : " ";
        else if (band === 4) ch = DIAG;
        else if (band === 5) ch = CROSS;
        else if (band === 6) ch = v > 0.93 ? FULL : DARK;
        if (band >= 1 && band <= 4 && mag[k] / emax > (opts.threshold == null ? 0.34 : opts.threshold) && mag[k] > median * 2.5 && field.coh[k] > 0.4) ch = angleGlyph(field.theta[k], EDGE4);
        line += ch;
      }
      out.push(line.replace(/\s+$/, ""));
    }
    return finishStructural(out, img, opts);
  }

  /* stipple — blue-noise thresholded dots; dot size follows ink. */
  function renderStipple(img, opts) {
    const cols = opts.width || 80;
    const { sw, sh } = gridFor(img, cols, 1, 1, opts.aspect);
    const g = prepGray(img, opts, sw, sh);
    const ascii = opts.charset === "ascii";
    const DOTS = ascii ? [".", "*", "@"] : ["·", "•", "●"];
    const M = core.blueNoiseMatrix(64);
    const N = 64 * 64;
    const out = [];
    for (let y = 0; y < sh; y++) {
      let line = "";
      for (let x = 0; x < cols; x++) {
        const v = g.data[y * sw + x];
        const t = (M[y % 64][x % 64] + 0.5) / N;
        line += v > t ? (v > 0.78 ? DOTS[2] : v > 0.45 ? DOTS[1] : DOTS[0]) : " ";
      }
      out.push(line.replace(/\s+$/, ""));
    }
    return finishStructural(out, img, opts);
  }
  // finish a structural-mode render: optional truecolor per cell, then trim (ANSI-aware)
  function finishStructural(rows, img, opts) {
    if (opts.color) rows = colorize(rows, img, opts);
    const blank = (l) => !stripAnsi(l).trim();
    while (rows.length && blank(rows[0])) rows.shift();
    while (rows.length && blank(rows[rows.length - 1])) rows.pop();
    return rows.length ? rows.join("\n") : " ";
  }
  // drop fully blank leading/trailing rows (keeps interior spacing)
  function trimArt(rowsArr) {
    while (rowsArr.length && !rowsArr[0]) rowsArr.shift();
    while (rowsArr.length && !rowsArr[rowsArr.length - 1]) rowsArr.pop();
    return rowsArr.length ? rowsArr.join("\n") : " ";
  }

  function render(img, opts) {
    opts = opts || {};
    const mode = opts.mode || "ascii";
    if (mode === "flow") return renderFlow(img, opts);
    if (mode === "hatch") return renderHatch(img, opts);
    if (mode === "stipple") return renderStipple(img, opts);
    if (mode === "ascii") return renderAscii(img, opts);
    if (mode === "shape") return renderShape(img, opts);
    if (mode === "blocks") return renderAscii(img, Object.assign({}, opts, { charset: opts.charset && opts.charset !== "classic" ? opts.charset : "blocks" }));
    if (mode === "braille") return renderBraille(img, opts);
    if (mode === "half") return renderHalfMono(img, opts);
    if (mode === "quadrant") return renderQuadrant(img, opts);
    if (mode === "sextant") return renderSextant(img, opts);
    if (mode === "ansi") return renderAnsi(img, opts);
    if (mode === "symbols") return renderSymbols(img, opts);
    if (mode === "color") return renderColorAscii(img, opts);
    if (mode === "edge") return renderEdge(img, opts);
    throw new Error("unknown mode: " + mode + " (have: " + MODES.join(", ") + ")");
  }

  return {
    CHARSETS, MODES, MODE_INFO, BANNER_STYLES, QUADRANTS,
    resolveCharset, gridFor, imageFromGray, edgeStrokes,
    renderAscii, renderShape, renderBraille, renderHalfMono, renderQuadrant, renderSextant,
    renderAnsi, renderSymbols, renderColorAscii, renderEdge, renderFlow, renderHatch, renderStipple, flowField, colorize, frame, FRAMES, rasterize, boxGlyphMask, BOXARMS, glyphTable, atlasTable, toneRGB, fontAtlasFor, FONT16,
    textBitmap, renderBanner, render,
    stripAnsi, parseAnsiLine, toHtml, toSvg, toSvgAnim, xterm256, limitColors, charWidth, strWidth,
    detectKind, decodeBraille, decodeQuadrant, decodeSextant, decodeRamp, decodeAnsi, decode,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ArtCodec;
