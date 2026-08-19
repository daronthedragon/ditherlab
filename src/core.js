/*
 * ditherlab core — grayscale pipeline, dither engine, palettes, filters.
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

  // Box-filter resample (area average) — right for the heavy downscales art needs.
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

  // ---------------------------------------------------------------- filters

  // Separable Gaussian blur on one float plane (clamped edges).
  function gaussianPlane(src, w, h, sigma) {
    if (!(sigma > 0)) return Float32Array.from(src);
    const r = Math.max(1, Math.ceil(sigma * 3));
    const k = new Float32Array(2 * r + 1);
    let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) {
          const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
          acc += src[y * w + xx] * k[i + r];
        }
        tmp[y * w + x] = acc;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) {
          const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
          acc += tmp[yy * w + x] * k[i + r];
        }
        out[y * w + x] = acc;
      }
    return out;
  }

  function blurGray(gray, sigma) {
    return { data: gaussianPlane(gray.data, gray.width, gray.height, sigma), width: gray.width, height: gray.height };
  }

  // Unsharp mask: g + amount * (g - blur(g)).
  function sharpenGray(gray, amount, sigma) {
    if (!(amount > 0)) return gray;
    const b = gaussianPlane(gray.data, gray.width, gray.height, sigma || 1);
    const out = new Float32Array(gray.data.length);
    for (let i = 0; i < out.length; i++) {
      const v = gray.data[i] + amount * (gray.data[i] - b[i]);
      out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    return { data: out, width: gray.width, height: gray.height };
  }

  // Auto-levels: stretch so the 1st..99th percentile spans 0..1 (robust to
  // a few blown or crushed pixels). Photos with haze or murk wake right up.
  function autoLevels(gray, lo, hi) {
    lo = lo == null ? 0.01 : lo; hi = hi == null ? 0.99 : hi;
    const hist = new Uint32Array(256), n = gray.data.length;
    for (let i = 0; i < n; i++) hist[Math.max(0, Math.min(255, Math.round(gray.data[i] * 255)))]++;
    let acc = 0, a = 0, b = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * lo) { a = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * (1 - hi)) { b = i; break; } }
    if (b - a < 8) return gray; // flat image, nothing to stretch
    const out = new Float32Array(n), scale = 255 / (b - a);
    for (let i = 0; i < n; i++) { const v = (gray.data[i] * 255 - a) * scale / 255; out[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
    return { data: out, width: gray.width, height: gray.height };
  }

  // Local contrast (CLAHE-lite): tile histogram equalization with clip limit,
  // bilinearly blended between tile centres, mixed with the original by
  // `amount` (0 = off, 1 = full). Brings out detail in shadows and skies
  // without the halos of a global curve.
  function localContrast(gray, amount, tiles, clip) {
    amount = amount == null ? 0.5 : Math.max(0, Math.min(1, amount));
    if (amount === 0) return gray;
    tiles = tiles || 8; clip = clip || 3;
    const { width: w, height: h, data } = gray;
    const tw = Math.ceil(w / tiles), th = Math.ceil(h / tiles);
    const tx = Math.ceil(w / tw), ty = Math.ceil(h / th);
    const luts = new Array(tx * ty);
    for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
      const x0 = i * tw, y0 = j * th, x1 = Math.min(w, x0 + tw), y1 = Math.min(h, y0 + th);
      const hist = new Float32Array(256);
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[Math.max(0, Math.min(255, Math.round(data[y * w + x] * 255)))]++; n++; }
      // clip and redistribute
      const limit = Math.max(1, (clip * n) / 256);
      let excess = 0;
      for (let k = 0; k < 256; k++) if (hist[k] > limit) { excess += hist[k] - limit; hist[k] = limit; }
      const add = excess / 256;
      const lut = new Float32Array(256);
      let cum = 0;
      for (let k = 0; k < 256; k++) { cum += hist[k] + add; lut[k] = cum / n; }
      luts[j * tx + i] = lut;
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(ty - 1, (y - th / 2) / th)), j0 = Math.floor(fy), j1 = Math.min(ty - 1, j0 + 1), wy = fy - j0;
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(tx - 1, (x - tw / 2) / tw)), i0 = Math.floor(fx), i1 = Math.min(tx - 1, i0 + 1), wx = fx - i0;
        const k = Math.max(0, Math.min(255, Math.round(data[y * w + x] * 255)));
        const v = (luts[j0 * tx + i0][k] * (1 - wx) + luts[j0 * tx + i1][k] * wx) * (1 - wy) + (luts[j1 * tx + i0][k] * (1 - wx) + luts[j1 * tx + i1][k] * wx) * wy;
        out[y * w + x] = data[y * w + x] * (1 - amount) + v * amount;
      }
    }
    return { data: out, width: w, height: h };
  }

  // Per-channel Gaussian on RGBA (alpha untouched). Also the "undither" op:
  // a dithered 1-bit image blurred back into the tones that produced it.
  function blurRGBA(img, sigma) {
    const { width: w, height: h } = img;
    const out = new Uint8ClampedArray(img.data.length);
    const plane = new Float32Array(w * h);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < w * h; i++) plane[i] = img.data[i * 4 + c];
      const b = gaussianPlane(plane, w, h, sigma);
      for (let i = 0; i < w * h; i++) out[i * 4 + c] = b[i];
    }
    for (let i = 0; i < w * h; i++) out[i * 4 + 3] = img.data[i * 4 + 3];
    return { data: out, width: w, height: h };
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
    "stevenson-arce":  { div: 200, taps: [[2, 0, 32], [-3, 1, 12], [-1, 1, 26], [1, 1, 30], [3, 1, 16], [-2, 2, 12], [0, 2, 26], [2, 2, 12], [-3, 3, 5], [-1, 3, 12], [1, 3, 12], [3, 3, 5]] },
  };

  function bayerMatrix(n) { // n = 2, 4, 8, 16 ... (power of two)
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

  // n×n clustered dot, two dots per cell (centre + tiling corner) so the
  // screen reads as a 45° halftone. Cells ranked by distance to nearest dot.
  function clusteredDot(n) {
    const c = (n - 1) / 2, cells = [];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const dc = Math.hypot(x - c, y - c);
        const ex = Math.min(x + 0.5, n - 0.5 - x), ey = Math.min(y + 0.5, n - 0.5 - y);
        const dk = Math.hypot(ex, ey);
        cells.push({ x, y, key: Math.min(dc, dk), tie: Math.atan2(y - c, x - c) });
      }
    cells.sort((a, b) => a.key - b.key || a.tie - b.tie);
    const m = [];
    for (let y = 0; y < n; y++) m.push(new Array(n));
    cells.forEach((cell, i) => { m[cell.y][cell.x] = i; });
    return m;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 64×64 blue-noise threshold matrix via Ulichney's void-and-cluster.
  // Generated once (~50ms), deterministic, cached.
  let BLUE = null;
  function blueNoiseMatrix() {
    if (BLUE) return BLUE;
    const N = 64, sigma = 1.9, NN = N * N;
    const kern = new Float32Array(NN);
    for (let dy = 0; dy < N; dy++)
      for (let dx = 0; dx < N; dx++) {
        const ex = Math.min(dx, N - dx), ey = Math.min(dy, N - dy);
        kern[dy * N + dx] = Math.exp(-(ex * ex + ey * ey) / (2 * sigma * sigma));
      }
    const pat = new Uint8Array(NN), energy = new Float32Array(NN);
    const addE = (p, sign) => {
      const px = p % N, py = (p / N) | 0;
      for (let y = 0; y < N; y++) {
        const row = ((y - py + N) % N) * N;
        for (let x = 0; x < N; x++) energy[y * N + x] += sign * kern[row + ((x - px + N) % N)];
      }
    };
    const rnd = mulberry32(7);
    let ones = 0;
    const start = Math.floor(NN / 10);
    while (ones < start) { const p = Math.floor(rnd() * NN); if (!pat[p]) { pat[p] = 1; addE(p, 1); ones++; } }
    const tightest = () => { let b = -1, bv = -Infinity; for (let p = 0; p < NN; p++) if (pat[p] && energy[p] > bv) { bv = energy[p]; b = p; } return b; };
    const largestVoid = () => { let b = -1, bv = Infinity; for (let p = 0; p < NN; p++) if (!pat[p] && energy[p] < bv) { bv = energy[p]; b = p; } return b; };
    for (let it = 0; it < NN; it++) { // relax the initial pattern
      const t = tightest(); pat[t] = 0; addE(t, -1);
      const v = largestVoid(); pat[v] = 1; addE(v, 1);
      if (v === t) break;
    }
    const rank = new Int32Array(NN);
    const pat0 = Uint8Array.from(pat), e0 = Float32Array.from(energy);
    let n1 = ones;
    while (n1 > 0) { const t = tightest(); pat[t] = 0; addE(t, -1); n1--; rank[t] = n1; }
    pat.set(pat0); energy.set(e0); n1 = ones;
    // Phases 2 and 3 coincide under a toroidal kernel: the tightest cluster
    // of zeros is exactly the largest void of ones.
    while (n1 < NN) { const v = largestVoid(); pat[v] = 1; addE(v, 1); rank[v] = n1; n1++; }
    const m = [];
    for (let y = 0; y < N; y++) { const row = new Array(N); for (let x = 0; x < N; x++) row[x] = rank[y * N + x]; m.push(row); }
    BLUE = m;
    return m;
  }

  // Hilbert curve index → (x, y) on an n×n grid (n power of two).
  function hilbertD2XY(n, d) {
    let x = 0, y = 0, t = d;
    for (let s = 1; s < n; s *= 2) {
      const rx = 1 & (t >> 1), ry = 1 & (t ^ rx);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; }
      x += s * rx; y += s * ry; t >>= 2;
    }
    return [x, y];
  }

  const ALGORITHMS = [
    "floyd-steinberg", "atkinson", "jjn", "stucki", "burkes", "sierra",
    "sierra-lite", "stevenson-arce", "riemersma",
    "bayer2", "bayer4", "bayer8", "bayer16", "halftone", "halftone8", "bluenoise",
    "random", "none",
  ];

  function orderedMatrixFor(alg) {
    if (alg === "halftone") return HALFTONE4;
    if (alg === "halftone8") return clusteredDot(8);
    if (alg === "bluenoise") return blueNoiseMatrix();
    if (alg.indexOf("bayer") === 0) return bayerMatrix(parseInt(alg.slice(5), 10) || 4);
    return null;
  }

  /**
   * Quantize a gray image to `levels` evenly spaced values with dithering.
   * Returns a gray image whose values are the quantized 0..1 levels.
   * opts: alg, levels, threshold, serpentine, seed, strength (0..1)
   */
  // ---------------------------------------------------------------- color spaces
  // sRGB transfer function; LIN[c] is the linear-light value of the 8-bit code c.
  function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function linearToSrgb(l) { return l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; }
  const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) LIN[i] = srgbToLinear(i / 255);
  // OKLab (Björn Ottosson) from linear RGB 0..1 → [L, a, b]
  function oklab(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s2 = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s2, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s2, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s2];
  }

  function ditherGray(gray, opts) {
    opts = opts || {};
    if (opts.linear) {
      // linear-light dithering: diffuse and threshold in linear space, emit the sRGB-spaced levels
      const lv = Math.max(2, opts.levels | 0 || 2), st = 1 / (lv - 1);
      const levelsLin = Array.from({ length: lv }, (_, k) => srgbToLinear(k * st));
      const lin = { data: Float32Array.from(gray.data, (v) => srgbToLinear(v < 0 ? 0 : v > 1 ? 1 : v)), width: gray.width, height: gray.height };
      const r = ditherGray(lin, Object.assign({}, opts, { linear: false, _levelsLin: levelsLin, threshold: srgbToLinear(opts.threshold == null ? 0.5 : opts.threshold) }));
      const out = new Float32Array(r.data.length);
      for (let i = 0; i < out.length; i++) { const v = r.data[i]; let best = 0, bd = Infinity; for (let k = 0; k < lv; k++) { const d = Math.abs(levelsLin[k] - v); if (d < bd) { bd = d; best = k; } } out[i] = best * st; }
      return { data: out, width: r.width, height: r.height };
    }
    const levelsLin = opts._levelsLin || null;
    const alg = opts.alg || "floyd-steinberg";
    const levels = Math.max(2, opts.levels | 0 || 2);
    const threshold = opts.threshold == null ? 0.5 : opts.threshold;
    const serpentine = opts.serpentine !== false;
    const seed = opts.seed == null ? 1234 : opts.seed;
    const strength = opts.strength == null ? 1 : Math.max(0, Math.min(1, opts.strength));
    const w = gray.width, h = gray.height;
    const step = 1 / (levels - 1);
    const out = new Float32Array(w * h);
    const quant = (v) => {
      if (levelsLin) {
        if (levels === 2) return v >= threshold ? levelsLin[1] : levelsLin[0];
        let best = 0, bd = Infinity; for (let k = 0; k < levels; k++) { const d = Math.abs(levelsLin[k] - v); if (d < bd) { bd = d; best = k; } }
        return levelsLin[best];
      }
      if (levels === 2) return v >= threshold ? 1 : 0; // two levels honour the threshold
      const q = Math.round(v / step) * step;
      return q < 0 ? 0 : q > 1 ? 1 : q;
    };
    // ordered / random dithering with a threshold t in -0.5..0.5: pick the upper neighbouring level when the
    // fractional position between the two nearest levels exceeds 0.5 - t*strength (exact in any spacing)
    const quantT = (v, t) => {
      if (!levelsLin) return quant(v + t * step * strength);
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      let k = 0; while (k < levels - 2 && v > levelsLin[k + 1]) k++;
      const lo = levelsLin[k], hi = levelsLin[k + 1];
      const f = (v - lo) / (hi - lo);
      return f >= 0.5 - t * strength ? hi : lo;
    };

    if (alg === "none" || strength === 0) {
      for (let i = 0; i < out.length; i++) out[i] = quant(gray.data[i]);
      return { data: out, width: w, height: h };
    }
    if (alg === "random") {
      const rnd = mulberry32(seed);
      for (let i = 0; i < out.length; i++)
        out[i] = quantT(gray.data[i], rnd() - 0.5);
      return { data: out, width: w, height: h };
    }
    const matrix = orderedMatrixFor(alg);
    if (matrix) {
      const n = matrix.length, n2 = n * n;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t = (matrix[y % n][x % n] + 0.5) / n2 - 0.5; // -0.5..0.5
          out[y * w + x] = quantT(gray.data[y * w + x], t);
        }
      return { data: out, width: w, height: h };
    }
    if (alg === "riemersma") {
      // Hilbert-curve traversal with an exponentially weighted error history.
      let n = 1; while (n < Math.max(w, h)) n *= 2;
      const Q = 16, R = 16, weights = new Float32Array(Q), errs = new Float32Array(Q);
      for (let i = 0; i < Q; i++) weights[i] = Math.exp((-Math.log(R) * (Q - 1 - i)) / (Q - 1));
      let head = 0;
      for (let d = 0; d < n * n; d++) {
        const xy = hilbertD2XY(n, d), x = xy[0], y = xy[1];
        if (x >= w || y >= h) continue;
        let acc = 0;
        for (let i = 0; i < Q; i++) acc += weights[i] * errs[(head + i) % Q];
        const p = gray.data[y * w + x];
        const q = quant(p + acc * strength);
        out[y * w + x] = q;
        errs[head] = p - q; head = (head + 1) % Q;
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
        const err = (v - q) * strength;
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
    bw:        ["#000000", "#ffffff"],
    gray4:     ["#000000", "#555555", "#aaaaaa", "#ffffff"],
    gray16:    (function () {
      const out = [];
      for (let i = 0; i < 16; i++) {
        const v = Math.round((i * 255) / 15).toString(16);
        const vv = (v.length < 2 ? "0" : "") + v;
        out.push("#" + vv + vv + vv);
      }
      return out;
    })(),
    gb:        ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
    cga:       ["#000000", "#55ffff", "#ff55ff", "#ffffff"],
    ega:       ["#000000", "#0000aa", "#00aa00", "#00aaaa", "#aa0000", "#aa00aa", "#aa5500", "#aaaaaa",
                "#555555", "#5555ff", "#55ff55", "#55ffff", "#ff5555", "#ff55ff", "#ffff55", "#ffffff"],
    pico8:     ["#000000", "#1d2b53", "#7e2553", "#008751", "#ab5236", "#5f574f", "#c2c3c7", "#fff1e8",
                "#ff004d", "#ffa300", "#ffec27", "#00e436", "#29adff", "#83769c", "#ff77a8", "#ffccaa"],
    c64:       ["#000000", "#ffffff", "#880000", "#aaffee", "#cc44cc", "#00cc55", "#0000aa", "#eeee77",
                "#dd8855", "#664400", "#ff7777", "#333333", "#777777", "#aaff66", "#0088ff", "#bbbbbb"],
    zx:        ["#000000", "#0000d7", "#d70000", "#d700d7", "#00d700", "#00d7d7", "#d7d700", "#d7d7d7",
                "#0000ff", "#ff0000", "#ff00ff", "#00ff00", "#00ffff", "#ffff00", "#ffffff"],
    rgb8:      ["#000000", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff", "#ffffff"],
    amber:     ["#100800", "#ffb000"],
    green:     ["#001100", "#33ff33"],
    sepia:     ["#2b1d0e", "#f4e4c1"],
    blueprint: ["#0b2a6b", "#e9f1ff"],
  };

  function parseColor(s) {
    let m = /^#?([0-9a-f]{3})$/i.exec(String(s).trim());
    if (m) return m[1].split("").map(function (c) { return parseInt(c + c, 16); });
    m = /^#?([0-9a-f]{6})$/i.exec(String(s).trim());
    if (m) return [0, 2, 4].map(function (i) { return parseInt(m[1].slice(i, i + 2), 16); });
    throw new Error("bad color: " + s);
  }

  // Median-cut palette from an image: n representative colors.
  function quantizePalette(img, n) {
    n = Math.max(2, Math.min(256, n | 0 || 8));
    const N = img.width * img.height, step = Math.max(1, Math.floor(N / 16384));
    let px = [];
    for (let i = 0; i < N; i += step) {
      const p = i * 4;
      if (img.data[p + 3] < 128) continue;
      px.push([img.data[p], img.data[p + 1], img.data[p + 2]]);
    }
    if (!px.length) return [[0, 0, 0], [255, 255, 255]];
    let boxes = [px];
    while (boxes.length < n) {
      let bi = -1, br = -1, bc = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) {
          let lo = 255, hi = 0;
          for (const q of b) { if (q[c] < lo) lo = q[c]; if (q[c] > hi) hi = q[c]; }
          if (hi - lo > br) { br = hi - lo; bi = i; bc = c; }
        }
      });
      if (bi < 0) break;
      const b = boxes[bi];
      b.sort((a, q) => a[bc] - q[bc]);
      const mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    let centers = boxes.map((b) => {
      let r = 0, g = 0, bl = 0;
      for (const q of b) { r += q[0]; g += q[1]; bl += q[2]; }
      return [r / b.length, g / b.length, bl / b.length];
    });
    // A few k-means sweeps tighten the median-cut seeds noticeably.
    for (let it = 0; it < 6; it++) {
      const sum = centers.map(() => [0, 0, 0, 0]);
      for (const q of px) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < centers.length; i++) {
          const c = centers[i], d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2;
          if (d < bd) { bd = d; bi = i; }
        }
        const acc = sum[bi]; acc[0] += q[0]; acc[1] += q[1]; acc[2] += q[2]; acc[3]++;
      }
      centers = centers.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c));
    }
    return centers.map((c) => c.map(Math.round));
  }

  // Palette spec → [[r,g,b],...]. Names, "auto:N" (needs img), or hex lists.
  function resolvePalette(p, img) {
    if (Array.isArray(p)) return p.map((c) => (Array.isArray(c) ? c : parseColor(c)));
    if (typeof p === "string") {
      if (PALETTES[p]) return PALETTES[p].map(parseColor);
      const auto = /^auto(?::(\d+))?$/.exec(p);
      if (auto) {
        if (!img) throw new Error("auto palette needs an image");
        return quantizePalette(img, auto[1] ? Number(auto[1]) : 8);
      }
      const parts = p.split(/[,\s]+/).filter(Boolean);
      if (parts.length < 2) throw new Error("unknown palette: " + p + " (have: " + Object.keys(PALETTES).join(", ") + ", auto:N, or a list of hex colors)");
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
    const strength = opts.strength == null ? 1 : Math.max(0, Math.min(1, opts.strength));
    const palSrgb = resolvePalette(opts.palette || "bw", img);
    const space = opts.space === "oklab" || opts.space === "linear" ? opts.space : opts.linear ? "linear" : "srgb";
    const linear = space !== "srgb";
    // working palette: sRGB codes, or linear light scaled to 0..255 so the error-diffusion math is unchanged
    const pal = linear ? palSrgb.map((c) => [LIN[c[0]] * 255, LIN[c[1]] * 255, LIN[c[2]] * 255]) : palSrgb;
    const palLab = space === "oklab" ? palSrgb.map((c) => oklab(LIN[c[0]], LIN[c[1]], LIN[c[2]])) : null;
    const w = img.width, h = img.height;
    const buf = new Float32Array(w * h * 3);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const a = img.data[p + 3] / 255;
      if (linear) { buf[i * 3] = LIN[img.data[p]] * 255 * a; buf[i * 3 + 1] = LIN[img.data[p + 1]] * 255 * a; buf[i * 3 + 2] = LIN[img.data[p + 2]] * 255 * a; }
      else { buf[i * 3] = img.data[p] * a; buf[i * 3 + 1] = img.data[p + 1] * a; buf[i * 3 + 2] = img.data[p + 2] * a; }
    }
    const nearest = function (r, g, b) {
      let best = 0, bd = Infinity;
      if (palLab) {
        const c = oklab(Math.max(0, r) / 255, Math.max(0, g) / 255, Math.max(0, b) / 255);
        for (let i = 0; i < palLab.length; i++) {
          const dL = c[0] - palLab[i][0], da = c[1] - palLab[i][1], db = c[2] - palLab[i][2];
          const d = dL * dL + da * da + db * db;
          if (d < bd) { bd = d; best = i; }
        }
        return best;
      }
      for (let i = 0; i < pal.length; i++) {
        const dr = r - pal[i][0], dg = g - pal[i][1], db = b - pal[i][2];
        const d = linear ? 0.2126 * dr * dr + 0.7152 * dg * dg + 0.0722 * db * db + 0.25 * (dr * dr + dg * dg + db * db) : 2 * dr * dr + 4 * dg * dg + 3 * db * db;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    const out = new Uint8ClampedArray(w * h * 4);
    const indices = new Uint8Array(w * h);
    const k = KERNELS[alg];
    let matrix = null, rnd = null, hilbert = false;
    if (!k && alg !== "none") {
      matrix = orderedMatrixFor(alg);
      if (!matrix) {
        if (alg === "random") rnd = mulberry32(seed);
        else if (alg === "riemersma") hilbert = true;
        else throw new Error("unknown algorithm: " + alg);
      }
    }
    const spread = (255 / Math.max(2, Math.cbrt(pal.length))) * strength;
    const emit = (x, y, r, g, b) => {
      const pi = nearest(r, g, b);
      indices[y * w + x] = pi;
      const q = (y * w + x) * 4;
      out[q] = palSrgb[pi][0]; out[q + 1] = palSrgb[pi][1]; out[q + 2] = palSrgb[pi][2]; out[q + 3] = 255;
      return pi;
    };
    if (hilbert) {
      let n = 1; while (n < Math.max(w, h)) n *= 2;
      const Q = 16, R = 16, weights = new Float32Array(Q), er = new Float32Array(Q), eg = new Float32Array(Q), eb = new Float32Array(Q);
      for (let i = 0; i < Q; i++) weights[i] = Math.exp((-Math.log(R) * (Q - 1 - i)) / (Q - 1));
      let head = 0;
      for (let d = 0; d < n * n; d++) {
        const xy = hilbertD2XY(n, d), x = xy[0], y = xy[1];
        if (x >= w || y >= h) continue;
        let ar = 0, ag = 0, ab = 0;
        for (let i = 0; i < Q; i++) { const j = (head + i) % Q; ar += weights[i] * er[j]; ag += weights[i] * eg[j]; ab += weights[i] * eb[j]; }
        const j = (y * w + x) * 3;
        const pi = emit(x, y, buf[j] + ar * strength, buf[j + 1] + ag * strength, buf[j + 2] + ab * strength);
        er[head] = buf[j] - pal[pi][0]; eg[head] = buf[j + 1] - pal[pi][1]; eb[head] = buf[j + 2] - pal[pi][2];
        head = (head + 1) % Q;
      }
      return { data: out, width: w, height: h, indices, palette: palSrgb };
    }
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
        const pi = emit(x, y, r, g, b);
        if (k) {
          const er = (buf[j] - pal[pi][0]) * strength, eg = (buf[j + 1] - pal[pi][1]) * strength, eb = (buf[j + 2] - pal[pi][2]) * strength;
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
    return { data: out, width: w, height: h, indices, palette: palSrgb };
  }

  // ---------------------------------------------------------------- image ops

  // Composite alpha over a solid color (logos on transparent backgrounds).
  function compositeBg(img, color) {
    const bg = resolvePalette([color])[0];
    const out = new Uint8ClampedArray(img.data.length);
    for (let i = 0; i < img.data.length; i += 4) {
      const a = img.data[i + 3] / 255;
      out[i] = img.data[i] * a + bg[0] * (1 - a); out[i + 1] = img.data[i + 1] * a + bg[1] * (1 - a); out[i + 2] = img.data[i + 2] * a + bg[2] * (1 - a); out[i + 3] = 255;
    }
    return { data: out, width: img.width, height: img.height };
  }

  // Crop away uniform borders (color within `tol` of the corner pixel, or transparent).
  function trimBorders(img, tol) {
    tol = tol == null ? 12 : tol;
    const { width: w, height: h, data } = img;
    const ref = [data[0], data[1], data[2], data[3]];
    const same = (x, y) => { const p = (y * w + x) * 4; if (data[p + 3] < 8 && ref[3] < 8) return true; return Math.abs(data[p] - ref[0]) <= tol && Math.abs(data[p + 1] - ref[1]) <= tol && Math.abs(data[p + 2] - ref[2]) <= tol && Math.abs(data[p + 3] - ref[3]) <= tol; };
    let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
    // Entirely uniform image: nothing to trim (never collapse content to 1x1).
    let anyDiff = false;
    for (let i = 0; i < w * h && !anyDiff; i++) if (!same(i % w, (i / w) | 0)) anyDiff = true;
    if (!anyDiff) return img;
    const rowUniform = (y) => { for (let x = 0; x < w; x++) if (!same(x, y)) return false; return true; };
    const colUniform = (x) => { for (let y = y0; y <= y1; y++) if (!same(x, y)) return false; return true; };
    while (y0 < y1 && rowUniform(y0)) y0++;
    while (y1 > y0 && rowUniform(y1)) y1--;
    while (x0 < x1 && colUniform(x0)) x0++;
    while (x1 > x0 && colUniform(x1)) x1--;
    if (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1) return img;
    return cropImage(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  function cropImage(img, x, y, w, h) {
    x = Math.max(0, x | 0); y = Math.max(0, y | 0);
    w = Math.max(1, Math.min(img.width - x, w | 0)); h = Math.max(1, Math.min(img.height - y, h | 0));
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4);
    return { data: out, width: w, height: h };
  }

  // Rotate by 90/180/270 degrees clockwise, optionally mirror horizontally.
  function orient(img, degrees, flip) {
    let { width: w, height: h, data } = img;
    const turns = (((Math.round((degrees || 0) / 90) % 4) + 4) % 4);
    for (let t = 0; t < turns; t++) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (x * h + (h - 1 - y)) * 4; out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2]; out[d + 3] = data[s + 3]; }
      data = out; const tmp = w; w = h; h = tmp;
    }
    if (flip) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (y * w + (w - 1 - x)) * 4; out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2]; out[d + 3] = data[s + 3]; }
      data = out;
    }
    return { data, width: w, height: h };
  }

  // Facts about an image an agent can reason from before rendering.
  function inspect(img) {
    const g = toGray(img), n = g.data.length;
    const hist = new Uint32Array(16);
    let sum = 0, sumSq = 0, transparent = 0, colorful = 0;
    for (let i = 0; i < n; i++) {
      const v = g.data[i]; sum += v; sumSq += v * v; hist[Math.min(15, (v * 16) | 0)]++;
      const p = i * 4; if (img.data[p + 3] < 128) transparent++;
      const mx = Math.max(img.data[p], img.data[p + 1], img.data[p + 2]), mn = Math.min(img.data[p], img.data[p + 1], img.data[p + 2]);
      if (mx - mn > 40) colorful++;
    }
    const mean = sum / n, std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
    let lo = 0, hi = 15; while (lo < 15 && hist[lo] < n * 0.01) lo++; while (hi > 0 && hist[hi] < n * 0.01) hi--;
    // edge density: mean Sobel magnitude on a downsampled copy
    const s = resampleGray(g, Math.min(160, g.width), Math.max(1, Math.round((g.height / g.width) * Math.min(160, g.width))));
    let edge = 0; const at = (x, y) => s.data[Math.max(0, Math.min(s.height - 1, y)) * s.width + Math.max(0, Math.min(s.width - 1, x))];
    for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) edge += Math.abs(at(x + 1, y) - at(x - 1, y)) + Math.abs(at(x, y + 1) - at(x, y - 1));
    edge /= s.width * s.height * 2;
    const palette = quantizePalette(img, 6);
    const aspect = img.width / img.height;
    const suggest = [];
    if (colorful / n > 0.15) suggest.push("symbols (color) or ansi"); else suggest.push("braille (mono detail)");
    if (hi - lo <= 6) suggest.push("--levels (compressed tones)");
    if (std < 0.12) suggest.push("--contrast 0.2");
    if (edge > 0.12) suggest.push("shape (busy edges) or --sharpen 0.6");
    if (transparent / n > 0.05) suggest.push("--bg #hex (has transparency)");
    return {
      width: img.width, height: img.height, aspect: +aspect.toFixed(3), megapixels: +((img.width * img.height) / 1e6).toFixed(2),
      luminance: { mean: +mean.toFixed(3), std: +std.toFixed(3), p1: +(lo / 16).toFixed(2), p99: +((hi + 1) / 16).toFixed(2) },
      histogram16: Array.from(hist).map((c) => +(c / n).toFixed(3)),
      colorfulness: +(colorful / n).toFixed(3), transparency: +(transparent / n).toFixed(3), edgeDensity: +edge.toFixed(3),
      dominant: palette.map((c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("")),
      suggest,
      widthFor: { rows24: Math.max(8, Math.round((24 / 0.5) * aspect)), rows40: Math.max(8, Math.round((40 / 0.5) * aspect)), cols80rows: Math.round((80 / aspect) * 0.5) },
    };
  }

  // ---------------------------------------------------------------- test card

  // Procedural demo scene (lit sphere on a gradient, checker corner) so the
  // CLI, tests, UI, and the skill can run with no input image at all.
  function demoImage(w, h, t) {
    w = w || 256; h = h || 256; t = t || 0;
    const th = Math.atan2(-0.6, -0.55) + t * Math.PI * 2, lr = Math.hypot(0.55, 0.6);
    const LX = Math.cos(th) * lr, LY = Math.sin(th) * lr, LZ = 0.58;
    const data = new Uint8ClampedArray(w * h * 4);
    const cx = w * 0.42, cy = h * 0.44, R = Math.min(w, h) * 0.30;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r, g, b;
        const t = y / (h - 1);
        r = 235 - 205 * t; g = 240 - 210 * t; b = 250 - 215 * t;
        if (x > w * 0.62 && y > h * 0.62) {
          const c = ((x >> 4) + (y >> 4)) & 1 ? 250 : 40;
          r = g = b = c;
        }
        const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
        if (d < R) {
          const z = Math.sqrt(R * R - dx * dx - dy * dy);
          let lit = (dx / R) * LX + (dy / R) * LY + (z / R) * LZ;
          lit = Math.max(0.04, lit);
          r = 255 * lit; g = 120 * lit + 40; b = 90 * lit + 20;
        }
        const p = (y * w + x) * 4;
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
    return { data, width: w, height: h };
  }

  // ---------------------------------------------------------------- 3d

  // Signed-distance scenes ray-marched to a shaded RGBA image. Enough for
  // spinning donuts, spheres, cubes — the classic terminal 3D pieces.
  const SHAPES = ["sphere", "torus", "box", "cylinder", "capsule", "octahedron", "scene", "text", "bitmap"];

  // Primitive SDFs in object space (unit-ish sizes).
  function primitiveSdf(shape, x, y, z, o) {
    switch (shape) {
      case "sphere": return Math.hypot(x, y, z) - 1;
      case "torus": return Math.hypot(Math.hypot(x, z) - 0.95, y) - 0.42;
      case "box": {
        const dx = Math.abs(x) - 0.8, dy = Math.abs(y) - 0.8, dz = Math.abs(z) - 0.8;
        return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0) - 0.05;
      }
      case "cylinder": {
        const dr = Math.hypot(x, z) - 0.8, dy = Math.abs(y) - 0.9;
        return Math.min(Math.max(dr, dy), 0) + Math.hypot(Math.max(dr, 0), Math.max(dy, 0)) - 0.04;
      }
      case "capsule": { const yy = Math.max(-0.7, Math.min(0.7, y)); return Math.hypot(x, y - yy, z) - 0.55; }
      case "octahedron": return (Math.abs(x) + Math.abs(y) + Math.abs(z) - 1.2) * 0.57735;
      case "plane": return y + 1.0;
      case "scene": return Math.min(Math.hypot(Math.hypot(x, z) - 0.95, y) - 0.32, Math.hypot(x, y, z) - 0.5);
      case "text": case "bitmap": {
        // Extrusion of a 2D distance field (o.field, in field pixels; o.fieldScale units per pixel).
        const f = o.field; if (!f) return 1e9;
        const fx = x / o.fieldScale + f.width / 2, fy = -y / o.fieldScale + f.height / 2;
        let d2;
        if (fx < 0 || fy < 0 || fx >= f.width - 1 || fy >= f.height - 1) {
          const cx = Math.max(0, Math.min(f.width - 1, fx)), cy = Math.max(0, Math.min(f.height - 1, fy));
          d2 = f.data[Math.round(cy) * f.width + Math.round(cx)] + Math.hypot(fx - cx, fy - cy);
        } else {
          const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
          const a = f.data[y0 * f.width + x0], b = f.data[y0 * f.width + x0 + 1], c = f.data[(y0 + 1) * f.width + x0], d = f.data[(y0 + 1) * f.width + x0 + 1];
          d2 = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
        }
        d2 *= o.fieldScale;
        const dz = Math.abs(z) - o.depth / 2;
        return Math.min(Math.max(d2, dz), 0) + Math.hypot(Math.max(d2, 0), Math.max(dz, 0));
      }
      default: throw new Error("unknown shape: " + shape + " (have: " + SHAPES.join(", ") + ")");
    }
  }

  function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }

  // Signed-distance scenes ray-marched to a shaded RGBA image. Enough for
  // spinning donuts, spheres, cubes, CSG, and extruded text/logos.
  // opts.shape (single) or opts.objects: [{shape,x,y,z,rx,ry,rz,sx,sy,sz,op,k,depth,field,color}]
  function render3d(opts) {
    opts = opts || {};
    const w = opts.width || 160, h = opts.height || 160;
    const zoom = opts.zoom || 1;
    const light = opts.light || [-0.5, 0.7, -0.6];
    const color = opts.color ? resolvePalette([opts.color])[0] : [255, 255, 255];
    const bg = opts.bg ? resolvePalette([opts.bg])[0] : [0, 0, 0];
    const shininess = opts.shininess == null ? 24 : opts.shininess;
    const ll = Math.hypot(light[0], light[1], light[2]) || 1;
    const L = [light[0] / ll, light[1] / ll, light[2] / ll];
    // Scene rotation (global) + per-object transforms.
    const objects = (opts.objects && opts.objects.length ? opts.objects : [{ shape: opts.shape || "torus" }]).map((o) => {
      const ob = Object.assign({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, op: "union", k: 0.15, depth: 0.35 }, o);
      if ((ob.shape === "text" || ob.shape === "bitmap") && ob.field && !ob.fieldScale) {
        // fit the field to ~2.6 units wide
        ob.fieldScale = 2.6 / Math.max(ob.field.width, 1);
      }
      ob._c = [Math.cos(ob.rx), Math.sin(ob.rx), Math.cos(ob.ry), Math.sin(ob.ry), Math.cos(ob.rz), Math.sin(ob.rz)];
      ob._col = ob.color ? resolvePalette([ob.color])[0] : null;
      return ob;
    });
    const grx = opts.rx || 0, gry = opts.ry || 0, grz = opts.rz || 0;
    const G = [Math.cos(grx), Math.sin(grx), Math.cos(gry), Math.sin(gry), Math.cos(grz), Math.sin(grz)];
    const rot = (p, c) => { // inverse rotation (world → object), order -rz, -ry, -rx
      let x = p[0], y = p[1], z = p[2], t;
      t = c[4] * x + c[5] * y; y = -c[5] * x + c[4] * y; x = t;
      t = c[2] * x - c[3] * z; z = c[3] * x + c[2] * z; x = t;
      t = c[0] * y + c[1] * z; z = -c[1] * y + c[0] * z; y = t;
      return [x, y, z];
    };
    let lastHitColor = null;
    const sdf = (p, wantColor) => {
      const q = rot(p, G);
      let d = 1e9, col = null;
      for (const ob of objects) {
        let lx = q[0] - ob.x, ly = q[1] - ob.y, lz = q[2] - ob.z;
        const r = ob.rx || ob.ry || ob.rz ? rot([lx, ly, lz], ob._c) : [lx, ly, lz];
        const sc = Math.min(ob.sx, ob.sy, ob.sz);
        let od = primitiveSdf(ob.shape, r[0] / ob.sx, r[1] / ob.sy, r[2] / ob.sz, ob) * sc;
        if (ob.op === "subtract") d = Math.max(d, -od);
        else if (ob.op === "intersect") d = Math.max(d, od);
        else if (ob.op === "smooth") { const nd = smin(d, od, ob.k); if (od < d) col = ob._col; d = nd; }
        else { if (od < d) { d = od; col = ob._col; } }
      }
      if (wantColor) lastHitColor = col;
      return d;
    };
    const out = new Uint8ClampedArray(w * h * 4);
    const aspect = w / h, camZ = -3.2 / zoom, EPS = 0.0015;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const u = ((px + 0.5) / w - 0.5) * 2 * aspect, v = (0.5 - (py + 0.5) / h) * 2;
        let dx = u, dy = v, dz = 1.9;
        const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
        let t = 0, hit = false, d = 0;
        for (let i = 0; i < 128; i++) {
          d = sdf([dx * t, dy * t, camZ + dz * t], false);
          if (d < EPS) { hit = true; break; }
          t += d * 0.9; if (t > 9) break;
        }
        const o = (py * w + px) * 4;
        if (!hit) { out[o] = bg[0]; out[o + 1] = bg[1]; out[o + 2] = bg[2]; out[o + 3] = 255; continue; }
        const p = [dx * t, dy * t, camZ + dz * t], e = 0.002;
        sdf(p, true);
        const col = lastHitColor || color;
        let nx = sdf([p[0] + e, p[1], p[2]]) - sdf([p[0] - e, p[1], p[2]]);
        let ny = sdf([p[0], p[1] + e, p[2]]) - sdf([p[0], p[1] - e, p[2]]);
        let nz = sdf([p[0], p[1], p[2] + e]) - sdf([p[0], p[1], p[2] - e]);
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        let hx = L[0] - dx, hy = L[1] - dy, hz = L[2] - dz;
        const hl = Math.hypot(hx, hy, hz) || 1;
        const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), shininess);
        const amb = 0.08, rim = Math.pow(1 - Math.max(0, -(nx * dx + ny * dy + nz * dz)), 3) * 0.15;
        // soft shadow toward the light
        let sh = 1;
        if (opts.shadows !== false) {
          let st = 0.04, k = 1;
          for (let i = 0; i < 24 && st < 4; i++) {
            const sd = sdf([p[0] + L[0] * st + nx * 0.01, p[1] + L[1] * st + ny * 0.01, p[2] + L[2] * st + nz * 0.01]);
            if (sd < 0.0005) { k = 0; break; }
            k = Math.min(k, (10 * sd) / st); st += Math.max(sd, 0.02);
          }
          sh = 0.35 + 0.65 * Math.max(0, Math.min(1, k));
        }
        const lit = Math.min(1, amb + diff * 0.85 * sh + rim);
        out[o] = Math.min(255, col[0] * lit + 255 * spec * 0.6 * sh);
        out[o + 1] = Math.min(255, col[1] * lit + 255 * spec * 0.6 * sh);
        out[o + 2] = Math.min(255, col[2] * lit + 255 * spec * 0.6 * sh);
        out[o + 3] = 255;
      }
    }
    return { data: out, width: w, height: h };
  }

  return {
    toGray, adjustGray, resampleGray, resampleRGBA,
    SHAPES, render3d, primitiveSdf, smin, compositeBg, trimBorders, cropImage, orient, inspect,
    gaussianPlane, blurGray, sharpenGray, blurRGBA, autoLevels, localContrast,
    ditherGray, ditherRGB, bayerMatrix, clusteredDot, blueNoiseMatrix, hilbertD2XY, mulberry32,
    KERNELS, ALGORITHMS, PALETTES, resolvePalette, parseColor, quantizePalette,
    demoImage, srgbToLinear, linearToSrgb, oklab, LIN,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DitherCore;
