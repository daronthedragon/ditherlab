#!/usr/bin/env node
/* ditherlab CLI — image → ASCII/braille/ANSI art, dithered images, banners,
 * and back (decode art to images). Zero dependencies. */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("../src/core.js");
const codec = require("../src/artcodec.js");
const io = require("../src/imageio.js");

const HELP = `ditherlab — dithering & ASCII art, both directions

Usage:
  ditherlab <mode> <image> [options]     text art. modes: ascii braille blocks half ansi edge
  ditherlab dither <image> -o out.png    dithered/quantized image file
  ditherlab decode [art.txt] -o out.png  ASCII/braille/ANSI art → image (stdin if no file)
  ditherlab text "MESSAGE" [options]     5x7 banner text
  ditherlab info                         list modes, algorithms, charsets, palettes
  ditherlab demo [mode]                  render the built-in test scene, no image needed

Options:
  -w, --width <n>     output width in characters (dither: pixels). default 80 (braille 60)
  -a, --alg <name>    dither algorithm (default floyd-steinberg; see: ditherlab info)
  -c, --charset <x>   ascii ramp: name (classic dense blocks minimal binary bars)
                      or a literal ramp string, least→most ink, e.g. " .*#"
  -o, --out <file>    write to file (text modes: .txt; dither/decode: .png .ppm .pgm)
  -p, --palette <x>   color palette: bw gray4 gray16 gb cga amber green, or "#000,#fff,..."
      --levels <n>    gray levels for dither command (shortcut for a gray palette)
      --paper         light-background convention (dense chars = dark pixels)
      --invert        invert brightness
      --brightness <-1..1>  --contrast <-1..1>  --gamma <n>
      --threshold <0..1>    b/w cutoff (2-level dithers, edge sensitivity)
      --seed <n>      seed for the random algorithm
      --no-serpentine scan left-to-right only
      --aspect <n>    character cell width/height ratio (default 0.5)
      --kind <k>      decode: force ramp | braille | ansi (default: auto-detect)
      --scale <n>     decode/text: integer upscale
      --style <s>     text: block | half | braille (default block)
      --char <c>      text: ink character for block style (default █)
      --demo          use the built-in test scene instead of an image file
  -h, --help          this help
`;

function fail(msg) {
  process.stderr.write("ditherlab: " + msg + "\n");
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { _: [] };
  const alias = { w: "width", a: "alg", c: "charset", o: "out", p: "palette", h: "help" };
  const flags = new Set(["paper", "invert", "no-serpentine", "demo", "help"]);
  const numeric = new Set(["width", "brightness", "contrast", "gamma", "threshold", "seed", "aspect", "scale", "levels"]);
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    if (a === "--") { opts._.push(...argv.slice(i + 1)); break; }
    if (a.startsWith("--")) a = a.slice(2);
    else if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) a = alias[a.slice(1)] || a.slice(1);
    else { opts._.push(a); continue; }
    if (alias[a]) a = alias[a];
    if (flags.has(a)) { opts[a] = true; continue; }
    const v = argv[++i];
    if (v === undefined) fail("--" + a + " needs a value");
    opts[a] = numeric.has(a) ? Number(v) : v;
    if (numeric.has(a) && Number.isNaN(opts[a])) fail("--" + a + " needs a number, got " + v);
  }
  return opts;
}

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch (e) {
    fail("no input file given and nothing on stdin");
  }
}

function renderOpts(opts) {
  return {
    width: opts.width, alg: opts.alg, charset: opts.charset,
    paper: opts.paper, invert: opts.invert,
    brightness: opts.brightness, contrast: opts.contrast, gamma: opts.gamma,
    threshold: opts.threshold, seed: opts.seed,
    serpentine: !opts["no-serpentine"], aspect: opts.aspect,
    palette: opts.palette,
  };
}

function getImage(opts, what) {
  if (opts.demo) return core.demoImage(320, 320);
  const file = opts._[0];
  if (!file) fail("need an image file for " + what + " (or --demo). See: ditherlab --help");
  if (!fs.existsSync(file)) fail("no such file: " + file);
  return io.loadImage(file);
}

function emit(text, opts) {
  if (opts.out) {
    fs.writeFileSync(opts.out, text + "\n", "utf8");
    process.stderr.write("wrote " + opts.out + "\n");
  } else {
    process.stdout.write(text + "\n");
  }
}

function upscale(img, scale) {
  const k = Math.max(1, Math.round(scale || 1));
  return k === 1 ? img : core.resampleRGBA(img, img.width * k, img.height * k);
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opts = parseArgs(argv.slice(1));
  if (!cmd || cmd === "-h" || cmd === "--help" || opts.help && !cmd) {
    process.stdout.write(HELP);
    return;
  }
  if (opts.help) { process.stdout.write(HELP); return; }

  if (codec.MODES.includes(cmd)) {
    const img = getImage(opts, cmd + " art");
    emit(codec.render(img, Object.assign(renderOpts(opts), { mode: cmd })), opts);
    return;
  }

  if (cmd === "demo") {
    const mode = opts._[0] || "braille";
    if (!codec.MODES.includes(mode)) fail("demo mode must be one of: " + codec.MODES.join(", "));
    emit(codec.render(core.demoImage(320, 320), Object.assign(renderOpts(opts), { mode })), opts);
    return;
  }

  if (cmd === "dither") {
    const img = getImage(opts, "dithering");
    let src = img;
    if (opts.width) src = core.resampleRGBA(img, opts.width, Math.round((img.height / img.width) * opts.width));
    let palette = opts.palette;
    if (!palette && opts.levels) {
      const n = Math.max(2, opts.levels | 0);
      palette = [];
      for (let i = 0; i < n; i++) {
        const v = Math.round((i * 255) / (n - 1)).toString(16).padStart(2, "0");
        palette.push("#" + v + v + v);
      }
    }
    // Tone controls apply in gray space first when requested.
    if (opts.brightness || opts.contrast || opts.gamma || opts.invert) {
      const g = core.adjustGray(core.toGray(src), {
        brightness: opts.brightness, contrast: opts.contrast, gamma: opts.gamma, invert: opts.invert,
      });
      src = codec.imageFromGray(g);
    }
    const out = core.ditherRGB(src, {
      alg: opts.alg || "floyd-steinberg", palette: palette || "bw",
      seed: opts.seed, serpentine: !opts["no-serpentine"],
    });
    const dest = opts.out || "dithered.png";
    io.saveImage(dest, upscale(out, opts.scale));
    process.stderr.write("wrote " + dest + " (" + out.width + "x" + out.height + ")\n");
    return;
  }

  if (cmd === "decode") {
    const src = opts._[0] && opts._[0] !== "-" ? fs.readFileSync(opts._[0], "utf8") : readStdin();
    const { kind, image } = codec.decode(src, { kind: opts.kind, charset: opts.charset, paper: opts.paper });
    const dest = opts.out || "decoded.png";
    io.saveImage(dest, upscale(image, opts.scale));
    process.stderr.write("decoded " + kind + " art → " + dest + " (" + image.width + "x" + image.height + ")\n");
    return;
  }

  if (cmd === "text") {
    const msg = opts._.join(" ");
    if (!msg) fail('need a message: ditherlab text "HELLO"');
    emit(codec.renderBanner(msg, {
      style: opts.style, scale: opts.scale, char: opts.char, aspect: opts.aspect,
    }), opts);
    return;
  }

  if (cmd === "info") {
    const lines = [];
    lines.push("modes:      " + codec.MODES.join(" "));
    lines.push("algorithms: " + core.ALGORITHMS.join(" "));
    lines.push("charsets:");
    for (const k of Object.keys(codec.CHARSETS))
      lines.push("  " + k.padEnd(9) + JSON.stringify(codec.CHARSETS[k]));
    lines.push("palettes:   " + Object.keys(core.PALETTES).join(" ") + "  (or \"#112233,#aabbcc,...\")");
    lines.push("banner:     styles block half braille; 5x7 font, A-Z 0-9 punctuation");
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }

  fail("unknown command: " + cmd + ". See: ditherlab --help");
}

main();
