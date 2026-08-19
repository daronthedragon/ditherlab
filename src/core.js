/*
 * ditherlab core — grayscale pipeline, dither engine, palettes.
 * Pure functions, zero dependencies. Loads two ways:
 *   - browser classic script:  <script src="src/core.js">  → window.DitherCore
 *   - node CJS:                require("./core.js")
 * Conventions:
 *   img  = { data: Uint8ClampedArray|Uint8Array (RGBA), width, height }
 *   gray = { data: Float32Array (0..1 luminance), width, height }
 */
"use strict";
const DitherCore = (() => {

  // ---------------------------------------------------------------- gray

  function toGray(img) {
    const { data, width, height } = img;
    const g = new Float32Array(width * height);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) {
      const a = data[p + 3] / 255;
      // Rec.709 luma, alpha composited over black.
      g[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) / 255 * a;
    }
    return { data: g, width, height };
  }

  function adjustGray(gray, opts) {
    opts = opts || {};
    const brightness = opts.brightness || 0;
    const contrast = opts.contrast || 0;
    const gamma = opts.gamma || 1;
    const invert = !!opts.invert;
    const g = new Float32Array(gray.data.length);
    const c = Math.tan(((Math.max(-0.99, Math.min(0.99, contrast)) + 1) * Math.PI) / 4);
    for (let i = 0; i < g.length; i++) {
      let v = gray.data[i];
      v = Math.pow(Math.max(0, v), 1 / gamma);   // gamma first
      v = (v - 0.5) * c + 0.5 + brightness;      // contrast around mid, then lift
      if (invert) v = 1 - v;
      g[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    return { data: g, width: gray.width, height: gray.height };
  }

  // Box-filter resample (area average) — good for the heavy downscales art needs.
  function resampleGray(gray, dw, dh) {
    const data = gray.data, sw = gray.width, sh = gray.height;
    dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
    const out = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) {
      const y0 = Math.floor((y * sh) / dh);
      const y1 = Math.max(y0 + 1, Math.ceil(((y + 1) * sh) / dh));
      for (let x = 0; x < dw; x++) {
        const x0 = Math.floor((x * sw) / dw);
        const x1 = Math.max(x0 + 1, Math.ceil(((x + 1) * sw) / dw));
        let sum = 0, n = 0;
        for (let yy = y0; yy < y1; yy++)
          for (let xx = x0; xx < x1; xx++) { sum += data[yy * sw + xx]; n++; }
        out[y * dw + x] = sum / n;
      }
    }
    return { data: out, width: dw, height: dh };
  }

  function resampleRGBA(img, dw, dh) {
    const data = img.data, sw = img.width, sh = img.height;
    dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
    const out = new Uint8ClampedArray(dw * dh * 4);
    for (let y = 0; y < dh; y++) {
      const y0 = Math.floor((y * sh) / dh);
      const y1 = Math.max(y0 + 1, Math.ceil(((y + 1) * sh) / dh));
      for (let x = 0; x < dw; x++) {
        const x0 = Math.floor((x * sw) / dw);
        const x1 = Math.max(x0 + 1, Math.ceil(((x + 1) * sw) / dw));
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let yy = y0; yy < y1; yy++)
          for (let xx = x0; xx < x1; xx++) {
            const p = (yy * sw + xx) * 4;
            r += data[p]; g += data[p + 1]; b += data[p + 2]; a += data[p + 3]; n++;
          }
        const q = (y * dw + x) * 4;
        out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = a / n;
      }
    }
    return { data: out, width: dw, height: dh };
  }

  // ---------------------------------------------------------------- dither

  // Error-diffusion kernels: taps are [dx, dy, weight] / div.
  const KERNELS = {
    "floyd-steinberg": { div: 16, taps: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]] },
    "atkinson":        { div: 8,  taps: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]] },
    "jjn":             { div: 48, taps: [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]] },
    "stucki":          { div: 42, taps: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]] },
    "burkes":          { div: 32, taps: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2]] },
    "sierra":          { div: 32, taps: [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 2], [0, 2, 3], [1, 2, 2]] },
    "sierra-lite":     { div: 4,  taps: [[1, 0, 2], [-1, 1, 1], [0, 1, 1]] },
  };

  function bayerMatrix(n) { // n = 2, 4, 8 ... (power of two)
    let m = [[0]], size = 1;
    while (size < n) {
      const s2 = size * 2, next = [];
      for (let y = 0; y < s2; y++) next.push(new Array(s2));
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const v = 4 * m[y][x];
          next[y][x] = v; next[y][x + size] = v + 2;
          next[y + size][x] = v + 3; next[y + size][x + size] = v + 1;
        }
      m = next; size = s2;
    }
    return m;
  }

  // 4x4 clustered-dot matrix — newsprint-style halftone dots.
  const HALFTONE4 = [
    [12, 5, 6, 13],
    [4, 0, 1, 7],
    [11, 3, 2, 8],
    [15, 10, 9, 14],
  ];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const ALGORITHMS = [
    "floyd-steinberg", "atkinson", "jjn", "stucki", "burkes", "sierra",
    "sierra-lite", "bayer2", "bayer4", "bayer8", "halftone", "random", "none",
  ];

  function orderedMatrixFor(alg) {
    if (alg === "halftone") return HALFTONE4;
    if (alg.indexOf("bayer") === 0) return bayerMatrix(parseInt(alg.slice(5), 10) || 4);
    return null;
  }

  /**
   * Quantize a gray image to `levels` evenly spaced values with dithering.
   * Returns a gray image whose values are the quantized 0..1 levels.
   */
  function ditherGray(gray, opts) {
    opts = opts || {};
    const alg = opts.alg || "floyd-steinberg";
    const levels = Math.max(2, opts.levels | 0 || 2);
    const threshold = opts.threshold == null ? 0.5 : opts.threshold;
    const serpentine = opts.serpentine !== false;
    const seed = opts.seed == null ? 1234 : opts.seed;
    const w = gray.width, h = gray.height;
    const step = 1 / (levels - 1);
    const out = new Float32Array(w * h);
    const quant = (v) => {
      // Two levels honour the threshold; more levels quantize uniformly.
      if (levels === 2) return v >= threshold ? 1 : 0;
      const q = Math.round(v / step) * step;
      return q < 0 ? 0 : q > 1 ? 1 : q;
    };

    if (alg === "none") {
      for (let i = 0; i < out.length; i++) out[i] = quant(gray.data[i]);
      return { data: out, width: w, height: h };
    }
    if (alg === "random") {
      const rnd = mulberry32(seed);
      for (let i = 0; i < out.length; i++)
        out[i] = quant(gray.data[i] + (rnd() - 0.5) * step);
      return { data: out, width: w, height: h };
    }
    const matrix = orderedMatrixFor(alg);
    if (matrix) {
      const n = matrix.length, n2 = n * n;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t = (matrix[y % n][x % n] + 0.5) / n2 - 0.5; // -0.5..0.5
          out[y * w + x] = quant(gray.data[y * w + x] + t * step);
        }
      return { data: out, width: w, height: h };
    }

    const k = KERNELS[alg];
    if (!k) throw new Error("unknown algorithm: " + alg + " (have: " + ALGORITHMS.join(", ") + ")");
    const buf = Float32Array.from(gray.data);
    for (let y = 0; y < h; y++) {
      const rev = serpentine && (y & 1);
      for (let i = 0; i < w; i++) {
        const x = rev ? w - 1 - i : i;
        const v = buf[y * w + x];
        const q = quant(v);
        out[y * w + x] = q;
        const err = v - q;
        for (let ti = 0; ti < k.taps.length; ti++) {
          const tap = k.taps[ti];
          const nx = x + (rev ? -tap[0] : tap[0]), ny = y + tap[1];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h)
            buf[ny * w + nx] += (err * tap[2]) / k.div;
        }
      }
    }
    return { data: out, width: w, height: h };
  }

  // ---------------------------------------------------------------- palettes

  const PALETTES = {
    bw:     ["#000000", "#ffffff"],
    gray4:  ["#000000", "#555555", "#aaaaaa", "#ffffff"],
    gray16: (function () {
      const out = [];
      for (let i = 0; i < 16; i++) {
        const v = Math.round((i * 255) / 15).toString(16);
        const vv = (v.length < 2 ? "0" : "") + v;
        out.push("#" + vv + vv + vv);
      }
      return out;
    })(),
    gb:     ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
    cga:    ["#000000", "#55ffff", "#ff55ff", "#ffffff"],
    amber:  ["#100800", "#ffb000"],
    green:  ["#001100", "#33ff33"],
  };

  function parseColor(s) {
    let m = /^#?([0-9a-f]{3})$/i.exec(String(s).trim());
    if (m) return m[1].split("").map(function (c) { return parseInt(c + c, 16); });
    m = /^#?([0-9a-f]{6})$/i.exec(String(s).trim());
    if (m) return [0, 2, 4].map(function (i) { return parseInt(m[1].slice(i, i + 2), 16); });
    throw new Error("bad color: " + s);
  }

  function resolvePalette(p) {
    if (Array.isArray(p)) return p.map(parseColor);
    if (typeof p === "string") {
      if (PALETTES[p]) return PALETTES[p].map(parseColor);
      const parts = p.split(/[,\s]+/).filter(Boolean);
      if (parts.length < 2) throw new Error("unknown palette: " + p + " (have: " + Object.keys(PALETTES).join(", ") + ", or a list of hex colors)");
      return parts.map(parseColor);
    }
    throw new Error("palette must be a name or list of hex colors");
  }

  /**
   * Dither an RGBA image to a fixed palette with error diffusion (or an
   * ordered/random luminance offset for those algorithms).
   * Returns { data (RGBA), width, height, indices, palette }.
   */
  function ditherRGB(img, opts) {
    opts = opts || {};
    const alg = opts.alg || "floyd-steinberg";
    const serpentine = opts.serpentine !== false;
    const seed = opts.seed == null ? 1234 : opts.seed;
    const pal = resolvePalette(opts.palette || "bw");
    const w = img.width, h = img.height;
    const buf = new Float32Array(w * h * 3);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const a = img.data[p + 3] / 255;
      buf[i * 3] = img.data[p] * a;
      buf[i * 3 + 1] = img.data[p + 1] * a;
      buf[i * 3 + 2] = img.data[p + 2] * a;
    }
    const nearest = function (r, g, b) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < pal.length; i++) {
        const dr = r - pal[i][0], dg = g - pal[i][1], db = b - pal[i][2];
        const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db; // cheap perceptual weights
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    const out = new Uint8ClampedArray(w * h * 4);
    const indices = new Uint8Array(w * h);
    const k = KERNELS[alg];
    let matrix = null, rnd = null;
    if (!k && alg !== "none") {
      matrix = orderedMatrixFor(alg);
      if (!matrix) {
        if (alg === "random") rnd = mulberry32(seed);
        else throw new Error("unknown algorithm: " + alg);
      }
    }
    const spread = 255 / Math.max(2, Math.cbrt(pal.length));
    for (let y = 0; y < h; y++) {
      const rev = serpentine && (y & 1) && k;
      for (let i = 0; i < w; i++) {
        const x = rev ? w - 1 - i : i;
        const j = (y * w + x) * 3;
        let r = buf[j], g = buf[j + 1], b = buf[j + 2];
        if (matrix) {
          const n = matrix.length;
          const t = (matrix[y % n][x % n] + 0.5) / (n * n) - 0.5;
          r += t * spread; g += t * spread; b += t * spread;
        } else if (rnd) {
          const t = rnd() - 0.5;
          r += t * spread; g += t * spread; b += t * spread;
        }
        const pi = nearest(r, g, b);
        indices[y * w + x] = pi;
        const q = (y * w + x) * 4;
        out[q] = pal[pi][0]; out[q + 1] = pal[pi][1]; out[q + 2] = pal[pi][2]; out[q + 3] = 255;
        if (k) {
          const er = buf[j] - pal[pi][0], eg = buf[j + 1] - pal[pi][1], eb = buf[j + 2] - pal[pi][2];
          for (let ti = 0; ti < k.taps.length; ti++) {
            const tap = k.taps[ti];
            const nx = x + (rev ? -tap[0] : tap[0]), ny = y + tap[1];
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const nj = (ny * w + nx) * 3, f = tap[2] / k.div;
              buf[nj] += er * f; buf[nj + 1] += eg * f; buf[nj + 2] += eb * f;
            }
          }
        }
      }
    }
    return { data: out, width: w, height: h, indices, palette: pal };
  }

  // ---------------------------------------------------------------- test card

  // Procedural demo scene (lit sphere on a gradient, checker corner) so the
  // CLI, tests, and the skill can run with no input image at all.
  function demoImage(w, h) {
    w = w || 256; h = h || 256;
    const data = new Uint8ClampedArray(w * h * 4);
    const cx = w * 0.42, cy = h * 0.44, R = Math.min(w, h) * 0.30;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r, g, b;
        // background: vertical gradient
        const t = y / (h - 1);
        r = 235 - 205 * t; g = 240 - 210 * t; b = 250 - 215 * t;
        // checkerboard floor, bottom-right corner
        if (x > w * 0.62 && y > h * 0.62) {
          const c = ((x >> 4) + (y >> 4)) & 1 ? 250 : 40;
          r = g = b = c;
        }
        // sphere with a light from the upper left
        const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
        if (d < R) {
          const z = Math.sqrt(R * R - dx * dx - dy * dy);
          const lx = -0.55, ly = -0.6, lz = 0.58;
          let lit = (dx / R) * lx + (dy / R) * ly + (z / R) * lz;
          lit = Math.max(0.04, lit);
          r = 255 * lit; g = 120 * lit + 40; b = 90 * lit + 20;
        }
        const p = (y * w + x) * 4;
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
    return { data, width: w, height: h };
  }

  return {
    toGray, adjustGray, resampleGray, resampleRGBA,
    ditherGray, ditherRGB, bayerMatrix, mulberry32,
    KERNELS, ALGORITHMS, PALETTES, resolvePalette, parseColor,
    demoImage,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DitherCore;
