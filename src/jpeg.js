/*
 * ditherlab jpeg — baseline + progressive JPEG decoder, zero dependencies.
 * Huffman-coded, 8-bit, 1/3/4 components, any subsampling, restart markers,
 * Adobe APP14 transform, EXIF orientation. Arithmetic/lossless/12-bit are
 * not supported (the caller falls back to ffmpeg when present).
 * Structure follows the classic pdf.js decoder; IDCT is a separable float
 * implementation with a precomputed cosine table.
 */
"use strict";

const ZIGZAG = new Int32Array([
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48,
  41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23,
  30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);

// C(u)*cos((2x+1)uπ/16)/2 — separable 1D IDCT basis.
const COS = (() => {
  const t = new Float32Array(64);
  for (let x = 0; x < 8; x++)
    for (let u = 0; u < 8; u++)
      t[x * 8 + u] = ((u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16)) / 2;
  return t;
})();

function buildHuffman(codeLengths, values) {
  // Canonical Huffman: mincode/maxcode/valptr per length (JPEG F.2.2.3).
  const maxcode = new Int32Array(18).fill(-1), mincode = new Int32Array(17), valptr = new Int32Array(17);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    const n = codeLengths[l - 1];
    valptr[l] = k; mincode[l] = code;
    code += n; k += n;
    maxcode[l] = n ? code - 1 : -1;
    code <<= 1;
  }
  return { maxcode, mincode, valptr, values };
}

function decodeJPEG(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("not a JPEG");
  let pos = 2;
  const u16 = () => { const v = (buf[pos] << 8) | buf[pos + 1]; pos += 2; return v; };
  const quant = [], huffDC = [], huffAC = [];
  let frame = null, resetInterval = 0, adobe = null, orientation = 1;

  function parseExif(data) {
    if (data.length < 14 || data.toString("latin1", 0, 4) !== "Exif") return;
    const t = data.subarray(6);
    const le = t.toString("latin1", 0, 2) === "II";
    const r16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
    const r32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    if (r16(2) !== 42) return;
    const ifd = r32(4);
    if (ifd + 2 > t.length) return;
    const n = r16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > t.length) break;
      if (r16(e) === 0x0112) { const v = r16(e + 8); if (v >= 1 && v <= 8) orientation = v; break; }
    }
  }

  function prepareComponents(f) {
    let maxH = 1, maxV = 1;
    for (const c of f.components) { maxH = Math.max(maxH, c.h); maxV = Math.max(maxV, c.v); }
    f.maxH = maxH; f.maxV = maxV;
    f.mcusPerLine = Math.ceil(f.samplesPerLine / (8 * maxH));
    f.mcusPerColumn = Math.ceil(f.scanLines / (8 * maxV));
    for (const c of f.components) {
      c.blocksPerLine = Math.ceil((Math.ceil(f.samplesPerLine / 8) * c.h) / maxH);
      c.blocksPerColumn = Math.ceil((Math.ceil(f.scanLines / 8) * c.v) / maxV);
      c.stride = f.mcusPerLine * c.h;              // blocks per row in the MCU-padded buffer
      c.rowsMcu = f.mcusPerColumn * c.v;
      c.blockData = new Int16Array(c.stride * c.rowsMcu * 64);
      c.pred = 0;
    }
  }

  function decodeScan(comps, ss, se, ah, al) {
    const progressive = frame.progressive, mcusPerLine = frame.mcusPerLine;
    let bitsData = 0, bitsCount = 0, eobrun = 0, acState = 0, acNext = 0;
    const startOffset = pos;
    function readBit() {
      if (bitsCount > 0) { bitsCount--; return (bitsData >> bitsCount) & 1; }
      bitsData = buf[pos++];
      if (bitsData === 0xff) {
        const next = buf[pos];
        if (next) { if (next === 0xd9) throw new Error("unexpected EOI in scan"); throw new Error("unexpected marker " + next.toString(16) + " in scan"); }
        pos++; // stuffed zero
      }
      bitsCount = 7;
      return bitsData >>> 7;
    }
    function decodeHuffman(t) {
      let code = 0;
      for (let l = 1; l <= 16; l++) {
        code = (code << 1) | readBit();
        if (code <= t.maxcode[l]) return t.values[t.valptr[l] + code - t.mincode[l]];
      }
      throw new Error("invalid huffman sequence");
    }
    function receive(len) { let n = 0; while (len-- > 0) n = (n << 1) | readBit(); return n; }
    function receiveAndExtend(len) {
      if (len === 0) return 0;
      if (len === 1) return readBit() ? 1 : -1;
      const n = receive(len);
      return n >= 1 << (len - 1) ? n : n + (-1 << len) + 1;
    }
    function decodeBaseline(c, off) {
      const t = decodeHuffman(c.dcTable);
      c.pred += t === 0 ? 0 : receiveAndExtend(t);
      c.blockData[off] = c.pred;
      let k = 1;
      while (k < 64) {
        const rs = decodeHuffman(c.acTable), s = rs & 15, r = rs >> 4;
        if (s === 0) { if (r < 15) break; k += 16; continue; }
        k += r;
        c.blockData[off + ZIGZAG[k]] = receiveAndExtend(s);
        k++;
      }
    }
    function decodeDCFirst(c, off) {
      const t = decodeHuffman(c.dcTable);
      c.pred += t === 0 ? 0 : receiveAndExtend(t) << al;
      c.blockData[off] = c.pred;
    }
    function decodeDCSuccessive(c, off) { if (readBit()) c.blockData[off] |= 1 << al; }
    function decodeACFirst(c, off) {
      if (eobrun > 0) { eobrun--; return; }
      let k = ss;
      while (k <= se) {
        const rs = decodeHuffman(c.acTable), s = rs & 15, r = rs >> 4;
        if (s === 0) { if (r < 15) { eobrun = receive(r) + (1 << r) - 1; break; } k += 16; continue; }
        k += r;
        c.blockData[off + ZIGZAG[k]] = receiveAndExtend(s) * (1 << al);
        k++;
      }
    }
    function decodeACSuccessive(c, off) {
      let k = ss, r = 0;
      while (k <= se) {
        const z = off + ZIGZAG[k];
        const sign = c.blockData[z] < 0 ? -1 : 1;
        switch (acState) {
          case 0: {
            const rs = decodeHuffman(c.acTable), s = rs & 15; r = rs >> 4;
            if (s === 0) {
              if (r < 15) { eobrun = receive(r) + (1 << r); acState = 4; }
              else { r = 16; acState = 1; }
            } else {
              if (s !== 1) throw new Error("invalid ACn encoding");
              acNext = receiveAndExtend(s);
              acState = r ? 2 : 3;
            }
            continue;
          }
          case 1: case 2:
            if (c.blockData[z]) c.blockData[z] += sign * (readBit() << al);
            else { r--; if (r === 0) acState = acState === 2 ? 3 : 0; }
            break;
          case 3:
            if (c.blockData[z]) c.blockData[z] += sign * (readBit() << al);
            else { c.blockData[z] = acNext << al; acState = 0; }
            break;
          case 4:
            if (c.blockData[z]) c.blockData[z] += sign * (readBit() << al);
            break;
        }
        k++;
      }
      if (acState === 4) { eobrun--; if (eobrun === 0) acState = 0; }
    }
    const offsetOf = (c, row, col) => 64 * (c.stride * row + col);
    function decodeMcu(c, fn, mcu, row, col) {
      const mcuRow = (mcu / mcusPerLine) | 0, mcuCol = mcu % mcusPerLine;
      fn(c, offsetOf(c, mcuRow * c.v + row, mcuCol * c.h + col));
    }
    function decodeBlock(c, fn, n) {
      fn(c, offsetOf(c, (n / c.blocksPerLine) | 0, n % c.blocksPerLine));
    }
    const fn = progressive ? (ss === 0 ? (ah === 0 ? decodeDCFirst : decodeDCSuccessive) : (ah === 0 ? decodeACFirst : decodeACSuccessive)) : decodeBaseline;
    const single = comps.length === 1;
    const mcuExpected = single ? comps[0].blocksPerLine * comps[0].blocksPerColumn : mcusPerLine * frame.mcusPerColumn;
    let mcu = 0;
    while (mcu < mcuExpected) {
      const toRead = resetInterval ? Math.min(mcuExpected - mcu, resetInterval) : mcuExpected;
      for (const c of comps) c.pred = 0;
      eobrun = 0;
      if (single) {
        const c = comps[0];
        for (let n = 0; n < toRead; n++) { decodeBlock(c, fn, mcu); mcu++; }
      } else {
        for (let n = 0; n < toRead; n++) {
          for (const c of comps) for (let j = 0; j < c.v; j++) for (let k = 0; k < c.h; k++) decodeMcu(c, fn, mcu, j, k);
          mcu++;
        }
      }
      // Restart marker (or end of scan).
      bitsCount = 0;
      while (pos < buf.length && !(buf[pos] === 0xff && buf[pos + 1] !== 0 && !(buf[pos + 1] >= 0xd0 && buf[pos + 1] <= 0xd7 && false))) {
        if (buf[pos] === 0xff && buf[pos + 1] !== 0) break;
        pos++;
      }
      // skip fill bytes
      while (buf[pos] === 0xff && buf[pos + 1] === 0xff) pos++;
      const marker = (buf[pos] << 8) | buf[pos + 1];
      if (marker >= 0xffd0 && marker <= 0xffd7) { pos += 2; continue; }
      break;
    }
    return pos - startOffset;
  }

  while (pos < buf.length) {
    if (buf[pos] !== 0xff) { pos++; continue; }
    const marker = u16();
    if (marker === 0xffff) { pos--; continue; }
    if (marker === 0xffd8) continue;
    if (marker === 0xffd9) break;
    if (marker >= 0xffd0 && marker <= 0xffd7) continue;
    const len = u16();
    const segEnd = pos + len - 2;
    if (marker >= 0xffe0 && marker <= 0xffef) {
      const data = buf.subarray(pos, segEnd);
      if (marker === 0xffe1) parseExif(data);
      if (marker === 0xffee && data.toString("latin1", 0, 5) === "Adobe") adobe = { transform: data[11] };
      pos = segEnd;
    } else if (marker === 0xffdb) {
      while (pos < segEnd) {
        const spec = buf[pos++], prec = spec >> 4, id = spec & 15;
        const t = new Int32Array(64);
        for (let j = 0; j < 64; j++) t[ZIGZAG[j]] = prec ? u16() : buf[pos++];
        quant[id] = t;
      }
    } else if (marker === 0xffc0 || marker === 0xffc1 || marker === 0xffc2) {
      if (frame) throw new Error("multiple frames unsupported");
      const precision = buf[pos++];
      if (precision !== 8) throw new Error(precision + "-bit JPEG unsupported");
      frame = { progressive: marker === 0xffc2, scanLines: u16(), samplesPerLine: u16(), components: [] };
      const n = buf[pos++];
      for (let i = 0; i < n; i++) {
        frame.components.push({ id: buf[pos], h: buf[pos + 1] >> 4, v: buf[pos + 1] & 15, quantId: buf[pos + 2] });
        pos += 3;
      }
      prepareComponents(frame);
    } else if (marker === 0xffc4) {
      while (pos < segEnd) {
        const spec = buf[pos++];
        const lengths = buf.subarray(pos, pos + 16); pos += 16;
        let total = 0; for (let i = 0; i < 16; i++) total += lengths[i];
        const values = buf.subarray(pos, pos + total); pos += total;
        (spec >> 4 === 0 ? huffDC : huffAC)[spec & 15] = buildHuffman(lengths, values);
      }
    } else if (marker === 0xffdd) {
      resetInterval = u16();
    } else if (marker === 0xffda) {
      if (!frame) throw new Error("SOS before SOF");
      const n = buf[pos++], comps = [];
      for (let i = 0; i < n; i++) {
        const id = buf[pos++], t = buf[pos++];
        const c = frame.components.find((x) => x.id === id) || frame.components[i];
        c.dcTable = huffDC[t >> 4]; c.acTable = huffAC[t & 15];
        comps.push(c);
      }
      const ss = buf[pos++], se = buf[pos++], a = buf[pos++];
      decodeScan(comps, ss, se, a >> 4, a & 15);
    } else if (marker === 0xffdc) { // DNL
      pos = segEnd;
    } else if ((marker & 0xff00) === 0xff00) {
      if (marker >= 0xffc3 && marker <= 0xffcf && marker !== 0xffc4 && marker !== 0xffc8 && marker !== 0xffcc)
        throw new Error("unsupported JPEG process (lossless/arithmetic/hierarchical)");
      pos = segEnd; // COM, unknown
    } else {
      throw new Error("bad marker " + marker.toString(16));
    }
  }
  if (!frame) throw new Error("no frame");

  // Dequantize + IDCT → per-component sample planes.
  const tmp = new Float32Array(64);
  for (const c of frame.components) {
    const qt = quant[c.quantId];
    if (!qt) throw new Error("missing quant table");
    const W = c.blocksPerLine * 8, H = c.blocksPerColumn * 8;
    const out = new Uint8ClampedArray(W * H);
    for (let br = 0; br < c.blocksPerColumn; br++) {
      for (let bc = 0; bc < c.blocksPerLine; bc++) {
        const off = 64 * (c.stride * br + bc);
        // rows: for each u-row (freq v index), transform along x
        for (let v = 0; v < 8; v++) {
          for (let x = 0; x < 8; x++) {
            let s = 0;
            for (let u = 0; u < 8; u++) s += c.blockData[off + v * 8 + u] * qt[v * 8 + u] * COS[x * 8 + u];
            tmp[v * 8 + x] = s;
          }
        }
        for (let x = 0; x < 8; x++) {
          for (let y = 0; y < 8; y++) {
            let s = 0;
            for (let v = 0; v < 8; v++) s += tmp[v * 8 + x] * COS[y * 8 + v];
            out[(br * 8 + y) * W + bc * 8 + x] = s + 128;
          }
        }
      }
    }
    c.output = out; c.outW = W; c.outH = H;
  }

  // Color conversion with nearest-neighbour chroma upsampling.
  const w = frame.samplesPerLine, h = frame.scanLines;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const comps = frame.components;
  // Bilinear ("fancy") upsampling for subsampled components; direct lookup otherwise.
  const sample = (c, x, y) => {
    if (c.h === frame.maxH && c.v === frame.maxV) return c.output[Math.min(c.outH - 1, y) * c.outW + Math.min(c.outW - 1, x)];
    const fx = ((x + 0.5) * c.h) / frame.maxH - 0.5, fy = ((y + 0.5) * c.v) / frame.maxV - 0.5;
    const x0 = Math.max(0, Math.min(c.outW - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(c.outH - 1, Math.floor(fy)));
    const x1 = Math.min(c.outW - 1, x0 + 1), y1 = Math.min(c.outH - 1, y0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
    const a = c.output[y0 * c.outW + x0], bq = c.output[y0 * c.outW + x1], cq = c.output[y1 * c.outW + x0], d = c.output[y1 * c.outW + x1];
    return (a * (1 - tx) + bq * tx) * (1 - ty) + (cq * (1 - tx) + d * tx) * ty;
  };
  const transform = adobe ? adobe.transform : comps.length === 3 ? 1 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (comps.length === 1) {
        const g = sample(comps[0], x, y); rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
      } else if (comps.length === 3) {
        const Y = sample(comps[0], x, y), Cb = sample(comps[1], x, y), Cr = sample(comps[2], x, y);
        if (transform) {
          rgba[o] = Y + 1.402 * (Cr - 128);
          rgba[o + 1] = Y - 0.344136 * (Cb - 128) - 0.714136 * (Cr - 128);
          rgba[o + 2] = Y + 1.772 * (Cb - 128);
        } else { rgba[o] = Y; rgba[o + 1] = Cb; rgba[o + 2] = Cr; }
      } else { // CMYK / YCCK (Adobe inverted)
        let C = sample(comps[0], x, y), M = sample(comps[1], x, y), Yc = sample(comps[2], x, y);
        const K = sample(comps[3], x, y);
        if (transform === 2) { const R = C + 1.402 * (Yc - 128), G = C - 0.344136 * (M - 128) - 0.714136 * (Yc - 128), B = C + 1.772 * (M - 128); C = R; M = G; Yc = B; }
        // Adobe CMYK JPEGs are stored inverted
        rgba[o] = (C * K) / 255; rgba[o + 1] = (M * K) / 255; rgba[o + 2] = (Yc * K) / 255;
      }
      rgba[o + 3] = 255;
    }
  }
  return applyOrientation({ data: rgba, width: w, height: h }, orientation);
}

function applyOrientation(img, o) {
  if (!o || o === 1) return img;
  const { width: w, height: h, data } = img;
  const swap = o >= 5;
  const W = swap ? h : w, H = swap ? w : h;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let nx, ny;
    switch (o) {
      case 2: nx = w - 1 - x; ny = y; break;
      case 3: nx = w - 1 - x; ny = h - 1 - y; break;
      case 4: nx = x; ny = h - 1 - y; break;
      case 5: nx = y; ny = x; break;
      case 6: nx = h - 1 - y; ny = x; break;
      case 7: nx = h - 1 - y; ny = w - 1 - x; break;
      case 8: nx = y; ny = w - 1 - x; break;
      default: nx = x; ny = y;
    }
    const s = (y * w + x) * 4, d = (ny * W + nx) * 4;
    out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2]; out[d + 3] = data[s + 3];
  }
  return { data: out, width: W, height: H };
}

module.exports = { decodeJPEG, applyOrientation };
