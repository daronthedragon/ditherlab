/*
 * ditherlab gif — animated GIF89a encoder (LZW), zero dependencies.
 * Browser global `GifEncoder` or CJS require. Frames are palette indices.
 */
"use strict";
const GifEncoder = (() => {
  const isNode = typeof module !== "undefined" && module.exports;
  const core = isNode ? require("./core.js") : DitherCore;

  // LZW-compress a run of palette indices. Mirrors the classic compress()
  // code-size bookkeeping so every decoder stays in step.
  function lzw(indices, minCodeSize) {
    const CLEAR = 1 << minCodeSize, EOI = CLEAR + 1;
    let codeSize = minCodeSize + 1, nextCode = EOI + 1;
    const out = [];
    let acc = 0, nbits = 0;
    const write = (code) => {
      acc |= code << nbits; nbits += codeSize;
      while (nbits >= 8) { out.push(acc & 255); acc >>>= 8; nbits -= 8; }
    };
    let dict = new Map();
    write(CLEAR);
    if (!indices.length) { write(EOI); if (nbits > 0) out.push(acc & 255); return out; }
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], key = (prefix << 8) | k, code = dict.get(key);
      if (code !== undefined) { prefix = code; continue; }
      write(prefix);
      if (nextCode > (1 << codeSize) - 1 && codeSize < 12) codeSize++;
      if (nextCode < 4096) dict.set(key, nextCode++);
      else { write(CLEAR); dict = new Map(); codeSize = minCodeSize + 1; nextCode = EOI + 1; }
      prefix = k;
    }
    write(prefix); write(EOI);
    if (nbits > 0) out.push(acc & 255);
    return out;
  }

  /**
   * Encode frames into a GIF.
   * frames: [{ indices: Uint8Array(width*height), delay?: centiseconds }]
   * opts: { width, height, palette: [[r,g,b],...] (≤256), delay = 10, loop = 0 }
   * Returns Uint8Array.
   */
  function encode(frames, opts) {
    const { width, height } = opts;
    const pal = opts.palette;
    if (!pal || pal.length < 1 || pal.length > 256) throw new Error("palette must have 1..256 colors");
    let sizeBits = 1;
    while ((1 << sizeBits) < pal.length) sizeBits++;
    const tableSize = 1 << sizeBits;
    const bytes = [];
    const push = (...v) => { for (const x of v) bytes.push(x & 255); };
    const u16 = (v) => push(v & 255, (v >> 8) & 255);
    for (const c of "GIF89a") push(c.charCodeAt(0));
    u16(width); u16(height);
    push(0x80 | (7 << 4) | (sizeBits - 1), 0, 0);
    for (let i = 0; i < tableSize; i++) { const c = pal[i] || [0, 0, 0]; push(c[0], c[1], c[2]); }
    // Netscape looping extension
    push(0x21, 0xff, 0x0b);
    for (const c of "NETSCAPE2.0") push(c.charCodeAt(0));
    push(3, 1); u16(opts.loop == null ? 0 : opts.loop); push(0);
    const minCodeSize = Math.max(2, sizeBits);
    for (const f of frames) {
      const delay = f.delay == null ? (opts.delay == null ? 10 : opts.delay) : f.delay;
      push(0x21, 0xf9, 4, 0x04); u16(Math.max(1, Math.round(delay))); push(0, 0); // GCE: keep previous, no transparency
      push(0x2c); u16(0); u16(0); u16(width); u16(height); push(0);
      push(minCodeSize);
      const data = lzw(f.indices, minCodeSize);
      for (let i = 0; i < data.length; i += 255) {
        const n = Math.min(255, data.length - i);
        push(n);
        for (let j = 0; j < n; j++) bytes.push(data[i + j]);
      }
      push(0);
    }
    push(0x3b);
    return Uint8Array.from(bytes);
  }

  // Distinct colors of an RGBA image, up to `max` (null if more).
  function exactPalette(img, max) {
    const seen = new Map();
    for (let i = 0; i < img.data.length; i += 4) {
      const key = (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
      if (!seen.has(key)) { seen.set(key, [img.data[i], img.data[i + 1], img.data[i + 2]]); if (seen.size > max) return null; }
    }
    return Array.from(seen.values());
  }

  /**
   * Convenience: RGBA frames → GIF. Builds one global palette from the first
   * frame (exact colors if ≤256, else median-cut), maps every frame to it.
   * opts: { delay, loop, maxColors = 256, dither = false }
   */
  function fromImages(images, opts) {
    opts = opts || {};
    if (!images.length) throw new Error("no frames");
    const first = images[0];
    const maxColors = Math.min(256, opts.maxColors || 256);
    let palette = exactPalette(first, maxColors);
    if (!palette) palette = core.quantizePalette(first, maxColors);
    const frames = images.map((img) => {
      const q = core.ditherRGB(img, { palette, alg: opts.dither ? "floyd-steinberg" : "none" });
      return { indices: q.indices, delay: img.delay };
    });
    return encode(frames, { width: first.width, height: first.height, palette, delay: opts.delay, loop: opts.loop });
  }

  return { lzw, encode, fromImages, exactPalette };
})();

if (typeof module !== "undefined" && module.exports) module.exports = GifEncoder;
