/*
 * ditherlab tune — closed-loop parameter search.
 * Renders candidates, decodes the art back to pixels, and scores how much of
 * the source's structure survived (zero-mean normalized cross-correlation of
 * luminance and of edge maps — invariant to contrast/brightness, so it rewards
 * legibility, not just tonal agreement). Browser global `DitherTune` or CJS.
 */
"use strict";
const DitherTune = (() => {
  const isNode = typeof module !== "undefined" && module.exports;
  const core = isNode ? require("./core.js") : DitherCore;
  const codec = isNode ? require("./artcodec.js") : ArtCodec;

  function zncc(a, b) {
    const n = a.length;
    let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
  }

  function sobelMag(g) {
    const { width: w, height: h, data } = g, out = new Float32Array(w * h);
    const at = (x, y) => data[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = -at(x - 1, y - 1) + at(x + 1, y - 1) - 2 * at(x - 1, y) + 2 * at(x + 1, y) - at(x - 1, y + 1) + at(x + 1, y + 1);
      const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
      out[y * w + x] = Math.hypot(gx, gy);
    }
    return { data: out, width: w, height: h };
  }

  /**
   * Score art against its source: 0..1-ish (1 = perfect structure).
   * Decodes the art (any family), resamples the source gray to the decoded
   * grid, blurs both a little (the eye does), compares luminance and edges.
   */
  function score(art, img, opts) {
    opts = opts || {};
    // Ramp/shape art is judged by what it looks like (rasterized glyphs), not by
    // the symbolic decode — otherwise a density table round-trips perfectly.
    const kind = opts.kind || codec.detectKind(art);
    let g;
    if (kind === "ramp") {
      const ras = codec.rasterize(art, { scale: 1 });
      g = core.resampleGray(core.toGray(ras), Math.max(1, Math.round(ras.width / 3)), Math.max(1, Math.round(ras.height / 3)));
    } else {
      g = core.toGray(codec.decode(art, { kind }).image);
    }
    let src = core.toGray(img);
    if (opts.invert) for (let i = 0; i < src.data.length; i++) src.data[i] = 1 - src.data[i];
    src = core.resampleGray(src, g.width, g.height);
    const sigma = opts.sigma == null ? 1.2 : opts.sigma;
    const gb = core.blurGray(g, sigma), sb = core.blurGray(src, sigma);
    const lum = zncc(gb.data, sb.data);
    const edge = zncc(sobelMag(gb).data, sobelMag(sb).data);
    return { score: 0.6 * lum + 0.4 * edge, lum, edge, width: g.width, height: g.height };
  }

  // Candidate grid per mode (kept small: ~1–2 s of renders at width 80).
  function candidates(mode, base) {
    if (mode === "flow") { // vary the stroke seeding and local contrast; alg is irrelevant
      const out = [];
      for (const seed of [1, 7, 42]) for (const density of [1.6, 2.2, 3]) for (const localContrast of [0, 0.4])
        out.push(Object.assign({}, base, { mode, seed, density, localContrast }));
      return out;
    }
    if (mode === "hatch") {
      const out = [];
      for (const threshold of [0.25, 0.34, 0.45]) for (const contrast of [0, 0.2]) for (const localContrast of [0, 0.4])
        out.push(Object.assign({}, base, { mode, threshold, contrast, localContrast }));
      return out;
    }
    if (mode === "stipple") {
      const out = [];
      for (const contrast of [0, 0.15, 0.3]) for (const gamma of [1, 1.2]) for (const localContrast of [0, 0.4])
        out.push(Object.assign({}, base, { mode, contrast, gamma, localContrast }));
      return out;
    }
    const algs = mode === "shape" ? ["floyd-steinberg"] : mode === "edge" ? ["none"] : ["floyd-steinberg", "atkinson", "bluenoise", "stucki"];
    const contrasts = [0, 0.15, 0.3], sharpens = [0, 0.6, 1.2];
    const thresholds = mode === "edge" ? [0.12, 0.18, 0.26] : mode === "braille" || mode === "half" || mode === "quadrant" || mode === "sextant" ? [0.45, 0.5, 0.55] : [0.5];
    const strengths = mode === "shape" ? [0.2, 0.4, 0.6] : [1];
    const charsets = mode === "ascii" ? ["classic", "dense"] : [undefined];
    const out = [];
    for (const alg of algs) for (const contrast of contrasts) for (const sharpen of sharpens) for (const threshold of thresholds) for (const strength of strengths) for (const charset of charsets) {
      const c = Object.assign({}, base, { mode, alg, contrast, sharpen, threshold, strength });
      if (charset) c.charset = charset;
      out.push(c);
    }
    return out;
  }

  /**
   * Search settings for (img, mode). opts: { width, budget (max candidates), base (fixed opts), onProgress }
   * Returns { best: {opts, score, art}, top: [...3], tried }
   */
  function tune(img, opts) {
    opts = opts || {};
    const mode = opts.mode || "braille";
    const base = Object.assign({ width: opts.width || 80 }, opts.base || {});
    let cands = candidates(mode, base);
    if (opts.budget && cands.length > opts.budget) { // stride-sample the grid
      const step = cands.length / opts.budget, picked = [];
      for (let i = 0; i < opts.budget; i++) picked.push(cands[Math.floor(i * step)]);
      cands = picked;
    }
    // A smaller working copy keeps the loop fast; the score is about structure, not pixels.
    const work = img.width > 400 ? core.resampleRGBA(img, 400, Math.round((img.height / img.width) * 400)) : img;
    const results = [];
    cands.forEach((c, i) => {
      let art, sc;
      try { art = codec.render(work, c); sc = score(art, work, { invert: !!c.invert !== !!c.paper }); }
      catch (e) { return; }
      results.push({ opts: c, score: sc.score, lum: sc.lum, edge: sc.edge, art });
      if (opts.onProgress) opts.onProgress(i + 1, cands.length, sc.score);
    });
    results.sort((a, b) => b.score - a.score);
    return { best: results[0], top: results.slice(0, 3), tried: results.length };
  }

  return { score, tune, candidates, zncc };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DitherTune;
