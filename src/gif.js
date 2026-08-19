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

  // ------------------------------------------------ decoder

  function lzwDecode(bytes, minCodeSize, expectLen) {
    const CLEAR = 1 << minCodeSize, EOI = CLEAR + 1;
    let codeSize, dict, prev, acc = 0, nbits = 0, pos = 0;
    const out = new Uint8Array(expectLen);
    let op = 0;
    const reset = () => { dict = []; for (let i = 0; i < CLEAR; i++) dict.push([i]); dict.push(null, null); codeSize = minCodeSize + 1; prev = null; };
    reset();
    while (op < expectLen) {
      while (nbits < codeSize && pos < bytes.length) { acc |= bytes[pos++] << nbits; nbits += 8; }
      if (nbits < codeSize) break;
      const code = acc & ((1 << codeSize) - 1); acc >>>= codeSize; nbits -= codeSize;
      if (code === CLEAR) { reset(); continue; }
      if (code === EOI) break;
      let entry;
      if (code < dict.length && dict[code]) entry = dict[code];
      else if (prev) entry = prev.concat([prev[0]]);
      else break;
      for (let i = 0; i < entry.length && op < expectLen; i++) out[op++] = entry[i];
      if (prev && dict.length < 4096) dict.push(prev.concat([entry[0]]));
      prev = entry;
      if (dict.length === (1 << codeSize) && codeSize < 12) codeSize++;
    }
    return out;
  }

  /**
   * Decode a GIF (87a/89a) into composited RGBA frames.
   * Returns { width, height, frames: [{ data, width, height, delay (cs) }], loop }
   */
  function decode(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const sig = String.fromCharCode(b[0], b[1], b[2], b[3], b[4], b[5]);
    if (!/^GIF8[79]a$/.test(sig)) throw new Error("not a GIF");
    const u16 = (i) => b[i] | (b[i + 1] << 8);
    const W = u16(6), H = u16(8), flags = b[10], bgIndex = b[11];
    let pos = 13, gct = null;
    if (flags & 0x80) { const n = 1 << ((flags & 7) + 1); gct = b.subarray(pos, pos + n * 3); pos += n * 3; }
    const frames = [];
    let loop = null, delay = 10, disposal = 0, transparent = -1;
    let canvas = new Uint8ClampedArray(W * H * 4); // starts transparent black
    let prevCanvas = null;
    const readSubBlocks = () => { const parts = []; let total = 0; while (pos < b.length) { const n = b[pos++]; if (!n) break; parts.push(b.subarray(pos, pos + n)); total += n; pos += n; } const out = new Uint8Array(total); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
    while (pos < b.length) {
      const tag = b[pos++];
      if (tag === 0x3b) break;
      if (tag === 0x21) {
        const label = b[pos++];
        if (label === 0xf9) { const n = b[pos++]; const pk = b[pos]; disposal = (pk >> 2) & 7; delay = u16(pos + 1); transparent = pk & 1 ? b[pos + 3] : -1; pos += n; readSubBlocks(); }
        else if (label === 0xff) { const n = b[pos++]; const app = String.fromCharCode.apply(null, b.subarray(pos, pos + n)); pos += n; const data = readSubBlocks(); if (/^NETSCAPE2.0|^ANIMEXTS1.0/.test(app) && data.length >= 3) loop = data[1] | (data[2] << 8); }
        else { pos++; readSubBlocks(); }
        continue;
      }
      if (tag !== 0x2c) throw new Error("bad GIF block 0x" + tag.toString(16));
      const left = u16(pos), top = u16(pos + 2), fw = u16(pos + 4), fh = u16(pos + 6), fflags = b[pos + 8]; pos += 9;
      let ct = gct;
      if (fflags & 0x80) { const n = 1 << ((fflags & 7) + 1); ct = b.subarray(pos, pos + n * 3); pos += n * 3; }
      const interlaced = !!(fflags & 0x40);
      const minCode = b[pos++];
      const data = readSubBlocks();
      const idx = lzwDecode(data, minCode, fw * fh);
      if (disposal === 3) prevCanvas = new Uint8ClampedArray(canvas);
      // paint
      let rowOrder = null;
      if (interlaced) { rowOrder = []; for (let y = 0; y < fh; y += 8) rowOrder.push(y); for (let y = 4; y < fh; y += 8) rowOrder.push(y); for (let y = 2; y < fh; y += 4) rowOrder.push(y); for (let y = 1; y < fh; y += 2) rowOrder.push(y); }
      for (let r = 0; r < fh; r++) {
        const y = interlaced ? rowOrder[r] : r, cy = top + y;
        if (cy >= H) continue;
        for (let x = 0; x < fw; x++) {
          const cx = left + x; if (cx >= W) continue;
          const ci = idx[r * fw + x];
          if (ci === transparent || !ct) continue;
          const o = (cy * W + cx) * 4;
          canvas[o] = ct[ci * 3]; canvas[o + 1] = ct[ci * 3 + 1]; canvas[o + 2] = ct[ci * 3 + 2]; canvas[o + 3] = 255;
        }
      }
      frames.push({ data: new Uint8ClampedArray(canvas), width: W, height: H, delay: delay || 10 });
      // dispose for the next frame
      if (disposal === 2) { for (let y = top; y < Math.min(H, top + fh); y++) for (let x = left; x < Math.min(W, left + fw); x++) { const o = (y * W + x) * 4; canvas[o] = canvas[o + 1] = canvas[o + 2] = canvas[o + 3] = 0; } }
      else if (disposal === 3 && prevCanvas) canvas = prevCanvas;
      disposal = 0; transparent = -1; delay = 10;
    }
    void bgIndex;
    return { width: W, height: H, frames, loop };
  }

  return { lzw, encode, fromImages, exactPalette, lzwDecode, decode };
})();

if (typeof module !== "undefined" && module.exports) module.exports = GifEncoder;
