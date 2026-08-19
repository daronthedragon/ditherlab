/*
 * ditherlab imageio — Node-only image reading/writing, zero dependencies.
 * Built-in codecs: PNG (decode+encode), JPEG (baseline + progressive decode),
 * GIF (decode, all frames), BMP (decode), PGM/PPM (decode+encode). Anything
 * else (WebP, TIFF, video, exotic JPEGs ...) falls back to ffmpeg if present.
 */
"use strict";
const fs = require("fs");
const zlib = require("zlib");
const { spawnSync } = require("child_process");
const { decodeJPEG } = require("./jpeg.js");
const Gif = require("./gif.js");

// ---------------------------------------------------------------- PNG

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePNG(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error("not a PNG");
  let pos = 8, ihdr = null, palette = null, trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      ihdr = {
        width: data.readUInt32BE(0), height: data.readUInt32BE(4),
        bitDepth: data[8], colorType: data[9], interlace: data[12],
      };
    } else if (type === "PLTE") palette = Buffer.from(data);
    else if (type === "tRNS") trns = Buffer.from(data);
    else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!ihdr) throw new Error("PNG missing IHDR");
  if (ihdr.interlace) throw new Error("interlaced PNG unsupported");
  const { width: w, height: h, bitDepth: bd, colorType: ct } = ihdr;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  if (!channels) throw new Error("PNG color type " + ct + " unsupported");
  if (![1, 2, 4, 8, 16].includes(bd) || (bd < 8 && ct !== 0 && ct !== 3))
    throw new Error("PNG bit depth " + bd + " with color type " + ct + " unsupported");

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rowBytes = Math.ceil((w * channels * bd) / 8);
  const bpp = Math.max(1, (channels * bd) >> 3);
  const img = Buffer.alloc(h * rowBytes);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (rowBytes + 1)];
    const src = raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1));
    const cur = img.subarray(y * rowBytes, (y + 1) * rowBytes);
    const prev = y > 0 ? img.subarray((y - 1) * rowBytes, y * rowBytes) : null;
    for (let x = 0; x < rowBytes; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      else if (filter !== 0) throw new Error("bad PNG filter " + filter);
      cur[x] = v & 0xff;
    }
  }

  // Extract per-pixel samples → RGBA.
  const out = new Uint8ClampedArray(w * h * 4);
  const maxVal = (1 << Math.min(bd, 8)) - 1;
  const sampleAt = (row, i) => { // i-th sample in a row, any bit depth
    if (bd === 8) return img[row * rowBytes + i];
    if (bd === 16) return img[row * rowBytes + i * 2]; // high byte
    const bitPos = i * bd;
    const byte = img[row * rowBytes + (bitPos >> 3)];
    return (byte >> (8 - bd - (bitPos & 7))) & maxVal;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ct === 0) {
        const v = Math.round((sampleAt(y, x) * 255) / maxVal);
        out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
      } else if (ct === 2) {
        out[o] = sampleAt(y, x * 3); out[o + 1] = sampleAt(y, x * 3 + 1);
        out[o + 2] = sampleAt(y, x * 3 + 2); out[o + 3] = 255;
      } else if (ct === 3) {
        const idx = sampleAt(y, x);
        out[o] = palette[idx * 3]; out[o + 1] = palette[idx * 3 + 1]; out[o + 2] = palette[idx * 3 + 2];
        out[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else if (ct === 4) {
        const v = sampleAt(y, x * 2);
        out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = sampleAt(y, x * 2 + 1);
      } else { // 6
        out[o] = sampleAt(y, x * 4); out[o + 1] = sampleAt(y, x * 4 + 1);
        out[o + 2] = sampleAt(y, x * 4 + 2); out[o + 3] = sampleAt(y, x * 4 + 3);
      }
    }
  }
  return { data: out, width: w, height: h };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePNG(img) {
  const { width: w, height: h } = img;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    const rowStart = y * (w * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let i = 0; i < w * 4; i++) raw[rowStart + 1 + i] = img.data[y * w * 4 + i];
  }
  return Buffer.concat([
    PNG_SIG,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- BMP

function decodeBMP(buf) {
  if (buf.toString("latin1", 0, 2) !== "BM") throw new Error("not a BMP");
  const dataOffset = buf.readUInt32LE(10);
  const w = buf.readInt32LE(18);
  let h = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  const compression = buf.readUInt32LE(30);
  if (compression !== 0 && compression !== 3) throw new Error("compressed BMP unsupported");
  if (bpp !== 24 && bpp !== 32) throw new Error(bpp + "-bit BMP unsupported (use 24/32-bit)");
  const topDown = h < 0; if (topDown) h = -h;
  const stride = Math.ceil((w * bpp) / 32) * 4;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcY = topDown ? y : h - 1 - y;
    for (let x = 0; x < w; x++) {
      const p = dataOffset + srcY * stride + x * (bpp / 8);
      const o = (y * w + x) * 4;
      out[o] = buf[p + 2]; out[o + 1] = buf[p + 1]; out[o + 2] = buf[p];
      out[o + 3] = bpp === 32 ? buf[p + 3] : 255;
    }
  }
  return { data: out, width: w, height: h };
}

// ---------------------------------------------------------------- PNM

function decodePNM(buf) {
  const magic = buf.toString("latin1", 0, 2);
  if (!["P2", "P3", "P5", "P6"].includes(magic)) throw new Error("not a PGM/PPM");
  // Tokenize the header (handles # comments).
  let pos = 2;
  const tokens = [];
  while (tokens.length < 3) {
    while (pos < buf.length && /\s/.test(String.fromCharCode(buf[pos]))) pos++;
    if (buf[pos] === 0x23) { while (pos < buf.length && buf[pos] !== 10) pos++; continue; }
    let tok = "";
    while (pos < buf.length && !/\s/.test(String.fromCharCode(buf[pos]))) tok += String.fromCharCode(buf[pos++]);
    tokens.push(tok);
  }
  pos++; // single whitespace after maxval
  const [w, h, maxVal] = tokens.map(Number);
  const gray = magic === "P2" || magic === "P5";
  const out = new Uint8ClampedArray(w * h * 4);
  const put = (i, r, g, b) => {
    const o = i * 4;
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
  };
  const scale = (v) => Math.round((v * 255) / maxVal);
  if (magic === "P2" || magic === "P3") {
    const nums = buf.toString("latin1", pos).split(/\s+/).filter(Boolean).map(Number);
    for (let i = 0; i < w * h; i++) {
      if (gray) { const v = scale(nums[i]); put(i, v, v, v); }
      else put(i, scale(nums[i * 3]), scale(nums[i * 3 + 1]), scale(nums[i * 3 + 2]));
    }
  } else {
    const wide = maxVal > 255;
    const stepBytes = wide ? 2 : 1;
    const read = (j) => (wide ? buf[pos + j * 2] * 256 + buf[pos + j * 2 + 1] : buf[pos + j]);
    for (let i = 0; i < w * h; i++) {
      if (gray) { const v = scale(read(i)); put(i, v, v, v); }
      else put(i, scale(read(i * 3)), scale(read(i * 3 + 1)), scale(read(i * 3 + 2)));
    }
    void stepBytes;
  }
  return { data: out, width: w, height: h };
}

function encodePGM(gray) { // gray = Float32 image 0..1
  const { width: w, height: h } = gray;
  const head = Buffer.from("P5\n" + w + " " + h + "\n255\n", "latin1");
  const body = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) body[i] = Math.round(Math.max(0, Math.min(1, gray.data[i])) * 255);
  return Buffer.concat([head, body]);
}

function encodePPM(img) { // RGBA in, alpha dropped
  const { width: w, height: h } = img;
  const head = Buffer.from("P6\n" + w + " " + h + "\n255\n", "latin1");
  const body = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    body[i * 3] = img.data[i * 4]; body[i * 3 + 1] = img.data[i * 4 + 1]; body[i * 3 + 2] = img.data[i * 4 + 2];
  }
  return Buffer.concat([head, body]);
}

// ---------------------------------------------------------------- ffmpeg

let ffmpegOk = null;
function hasFfmpeg() {
  if (ffmpegOk === null)
    ffmpegOk = spawnSync("ffmpeg", ["-version"], { stdio: "ignore", shell: false }).status === 0;
  return ffmpegOk;
}

function ffmpegToPNG(path) {
  const r = spawnSync("ffmpeg", [
    "-v", "error", "-i", path, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-",
  ], { maxBuffer: 1 << 28, shell: false });
  if (r.status !== 0 || !r.stdout || !r.stdout.length)
    throw new Error("ffmpeg could not read " + path + (r.stderr ? ": " + r.stderr.toString().trim() : ""));
  return decodePNG(r.stdout);
}

// ---------------------------------------------------------------- front door

function decodeBuffer(buf, name) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) return decodePNG(buf);
  if (buf[0] === 0xff && buf[1] === 0xd8) return decodeJPEG(buf);
  if (buf.length > 6 && buf.toString("latin1", 0, 4) === "GIF8") return Gif.decode(buf).frames[0];
  const m2 = buf.toString("latin1", 0, 2);
  if (m2 === "BM") return decodeBMP(buf);
  if (["P2", "P3", "P5", "P6"].includes(m2)) return decodePNM(buf);
  throw new Error("unrecognized image format" + (name ? " for " + name : ""));
}

function loadImage(path) {
  const buf = fs.readFileSync(path);
  try {
    return decodeBuffer(buf, path);
  } catch (e) {
    if (hasFfmpeg()) return ffmpegToPNG(path); // JPEG/WebP/GIF/interlaced/...
    throw new Error(
      e.message + "\nBuilt-in decoders handle PNG, JPEG, BMP, PGM/PPM. " +
      "Install ffmpeg (or convert the file) for WebP/GIF/TIFF/etc."
    );
  }
}

function saveImage(path, img) {
  const ext = String(path).toLowerCase().split(".").pop();
  if (ext === "png") fs.writeFileSync(path, encodePNG(img));
  else if (ext === "ppm") fs.writeFileSync(path, encodePPM(img));
  else if (ext === "pgm") {
    // Luma flatten for PGM.
    const g = new Float32Array(img.width * img.height);
    for (let i = 0; i < g.length; i++) {
      const p = i * 4, a = img.data[p + 3] / 255;
      g[i] = ((0.2126 * img.data[p] + 0.7152 * img.data[p + 1] + 0.0722 * img.data[p + 2]) / 255) * a;
    }
    fs.writeFileSync(path, encodePGM({ data: g, width: img.width, height: img.height }));
  } else throw new Error("unsupported output extension ." + ext + " (use .png, .ppm, or .pgm)");
}

module.exports = {
  decodePNG, encodePNG, decodeBMP, decodePNM, encodePGM, encodePPM,
  decodeBuffer, loadImage, saveImage, hasFfmpeg,
};

// ---------------------------------------------------------------- video frames

/**
 * Stream frames from any video/GIF/image-sequence ffmpeg can read.
 * onFrame(img, index) is called per RGBA frame; returns a Promise that
 * resolves with the frame count. opts: { fps = 10, width = 320, maxFrames }
 */
function ffmpegFrames(path, opts, onFrame) {
  opts = opts || {};
  const { spawn } = require("child_process");
  const fps = opts.fps || 10, width = opts.width || 320, max = opts.maxFrames || Infinity;
  return new Promise((resolve, reject) => {
    if (!hasFfmpeg()) return reject(new Error("ffmpeg not found on PATH (needed for video)"));
    const args = ["-v", "error", "-i", path, "-vf", "fps=" + fps + ",scale=" + width + ":-2", "-f", "image2pipe", "-vcodec", "ppm", "-"];
    const ff = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let buf = Buffer.alloc(0), count = 0, err = "";
    ff.stderr.on("data", (d) => { err += d; });
    ff.stdout.on("data", (chunk) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      for (;;) {
        // P6\nW H\n255\n
        const m = /^P6\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(buf.toString("latin1", 0, Math.min(64, buf.length)));
        if (!m) break;
        const w = +m[1], h = +m[2], headLen = m[0].length, need = headLen + w * h * 3;
        if (buf.length < need) break;
        const frame = decodePNM(buf.subarray(0, need));
        buf = buf.subarray(need);
        count++;
        onFrame(frame, count - 1);
        if (count >= max) { ff.kill(); break; }
      }
    });
    ff.on("close", () => (count || !err ? resolve(count) : reject(new Error("ffmpeg: " + err.trim()))));
    ff.on("error", reject);
  });
}

module.exports.ffmpegFrames = ffmpegFrames;

// Frames from a file: native GIF decoding, else ffmpeg. Same onFrame contract as ffmpegFrames.
function frames(path, opts, onFrame) {
  opts = opts || {};
  const head = Buffer.alloc(6);
  try { const fd = fs.openSync(path, "r"); fs.readSync(fd, head, 0, 6, 0); fs.closeSync(fd); } catch (e) { return Promise.reject(e); }
  if (head.toString("latin1", 0, 4) === "GIF8") {
    const g = Gif.decode(fs.readFileSync(path));
    const max = opts.maxFrames || Infinity;
    let n = 0;
    for (const f of g.frames) { if (n >= max) break; const img = opts.width && f.width > opts.width ? require("./core.js").resampleRGBA(f, opts.width, Math.round((f.height / f.width) * opts.width)) : f; img.delay = f.delay; onFrame(img, n++); }
    return Promise.resolve(n);
  }
  return ffmpegFrames(path, opts, onFrame);
}
module.exports.frames = frames;

// CP437 (classic DOS/ANSI art) → Unicode. Used when a text file is not valid UTF-8.
const CP437_HIGH = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";
const CP437_LOW = "\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼";
function cp437ToString(buf) {
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0x1a) break; // EOF / SAUCE trailer starts here
    if (b >= 0x80) out += CP437_HIGH[b - 0x80];
    else if (b === 0x0a || b === 0x0d || b === 0x09 || b === 0x1b) out += String.fromCharCode(b);
    else if (b < 0x20) out += CP437_LOW[b];
    else if (b === 0x7f) out += "⌂";
    else out += String.fromCharCode(b);
  }
  return out;
}
// Read an art/text file: UTF-8 if valid, else CP437 (with SAUCE stripped). Returns { text, encoding }.
function readArt(path) {
  const buf = fs.readFileSync(path);
  try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^\ufeff/, ""), encoding: "utf-8" }; }
  catch (e) { return { text: cp437ToString(buf), encoding: "cp437" }; }
}
module.exports.cp437ToString = cp437ToString;
module.exports.readArt = readArt;
