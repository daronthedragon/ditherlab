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
  ditherlab <mode> <image> [options]     text art. modes: ${codec.MODES.join(" ")}
  ditherlab dither <image> -o out.png    dithered / palette-quantized image file
  ditherlab decode [art.txt] -o out.png  ASCII / braille / blocks / ANSI art → image (stdin if no file)
  ditherlab undither <image> -o out.png  blur a dithered image back into tones
  ditherlab text "MESSAGE" [options]     5x7 banner text
  ditherlab demo [mode]                  render the built-in test scene, no image needed
  ditherlab info                         list modes, algorithms, charsets, palettes
  ditherlab serve [port]                 open the local web UI

Options:
  -w, --width <n>     output width in characters (dither: pixels). default 80 (braille 60)
  -a, --alg <name>    dither algorithm (default floyd-steinberg; see: ditherlab info)
      --strength <0..1>  dither amount (1 = full, 0 = plain threshold)
  -c, --charset <x>   ascii ramp: name (classic dense blocks minimal binary bars digits hearts)
                      or a literal ramp string, least→most ink, e.g. " .*#"
  -o, --out <file>    write to file. text modes: .txt .ans .html .svg; images: .png .ppm .pgm
  -p, --palette <x>   bw gray4 gray16 gb cga ega pico8 c64 zx rgb8 amber green sepia blueprint,
                      auto:N (median cut from the image), or "#000,#fff,..."
      --levels <n>    gray levels for dither command (shortcut for a gray palette)
      --edges         overlay - / | \\ edge strokes on ascii / color modes
      --paper         light-background convention (dense chars = dark pixels)
      --invert        invert brightness
      --brightness <-1..1>  --contrast <-1..1>  --gamma <n>  --sharpen <0..2>  --blur <sigma>
      --threshold <0..1>    b/w cutoff (2-level dithers, edge sensitivity)
      --seed <n>      seed for the random algorithm
      --no-serpentine scan left-to-right only
      --aspect <n>    character cell width/height ratio (default 0.5)
      --space         braille: use a plain space for empty cells
      --kind <k>      decode: force ramp | braille | quadrant | sextant | ansi (default: auto)
      --scale <n>     decode/text: integer upscale; svg/html export: font size px
      --radius <n>    undither: blur sigma in pixels (default 1.5)
      --style <s>     text: ${codec.BANNER_STYLES.join(" | ")} (default block)
      --char <c>      text: ink character for block/shadow style (default █)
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
  const flags = new Set(["paper", "invert", "no-serpentine", "demo", "help", "edges", "space"]);
  const numeric = new Set(["width", "brightness", "contrast", "gamma", "threshold", "seed", "aspect", "scale", "levels", "strength", "sharpen", "blur", "radius"]);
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
    width: opts.width, alg: opts.alg, charset: opts.charset, strength: opts.strength,
    paper: opts.paper, invert: opts.invert, edges: opts.edges, space: opts.space,
    brightness: opts.brightness, contrast: opts.contrast, gamma: opts.gamma,
    sharpen: opts.sharpen, blur: opts.blur,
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

// Text output: stdout, or a file whose extension picks the container.
function emit(text, opts) {
  if (!opts.out) { process.stdout.write(text + "\n"); return; }
  const ext = path.extname(opts.out).toLowerCase();
  let body = text + "\n";
  if (ext === ".html") body = codec.toHtml(text, { paper: opts.paper, fontSize: opts.scale });
  else if (ext === ".svg") body = codec.toSvg(text, { paper: opts.paper, fontSize: opts.scale });
  else if (ext === ".txt") body = codec.stripAnsi(text) + "\n";
  fs.writeFileSync(opts.out, body, "utf8");
  process.stderr.write("wrote " + opts.out + "\n");
}

function upscale(img, scale) {
  const k = Math.max(1, Math.round(scale || 1));
  return k === 1 ? img : core.resampleRGBA(img, img.width * k, img.height * k);
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opts = parseArgs(argv.slice(1));
  if (!cmd || cmd === "-h" || cmd === "--help" || opts.help) {
    process.stdout.write(HELP);
    return;
  }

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
    if (opts.blur > 0) src = core.blurRGBA(src, opts.blur);
    if (opts.brightness || opts.contrast || opts.gamma || opts.invert || opts.sharpen) {
      let g = core.toGray(src);
      if (opts.sharpen > 0) g = core.sharpenGray(g, opts.sharpen, 1);
      g = core.adjustGray(g, {
        brightness: opts.brightness, contrast: opts.contrast, gamma: opts.gamma, invert: opts.invert,
      });
      src = codec.imageFromGray(g);
    }
    const out = core.ditherRGB(src, {
      alg: opts.alg || "floyd-steinberg", palette: palette || "bw",
      seed: opts.seed, serpentine: !opts["no-serpentine"], strength: opts.strength,
    });
    const dest = opts.out || "dithered.png";
    io.saveImage(dest, upscale(out, opts.scale));
    process.stderr.write("wrote " + dest + " (" + out.width + "x" + out.height + ", " + out.palette.length + " colors)\n");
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

  if (cmd === "undither") {
    const img = getImage(opts, "undithering");
    const out = core.blurRGBA(img, opts.radius == null ? 1.5 : opts.radius);
    const dest = opts.out || "undithered.png";
    io.saveImage(dest, opts.width ? core.resampleRGBA(out, opts.width, Math.round((out.height / out.width) * opts.width)) : out);
    process.stderr.write("wrote " + dest + "\n");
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
    lines.push("modes:");
    for (const m of codec.MODES) lines.push("  " + m.padEnd(9) + codec.MODE_INFO[m]);
    lines.push("algorithms: " + core.ALGORITHMS.join(" "));
    lines.push("charsets:");
    for (const k of Object.keys(codec.CHARSETS))
      lines.push("  " + k.padEnd(9) + JSON.stringify(codec.CHARSETS[k]));
    lines.push("palettes:   " + Object.keys(core.PALETTES).join(" ") + "  auto:N  or \"#112233,#aabbcc,...\"");
    lines.push("banner:     styles " + codec.BANNER_STYLES.join(" ") + "; 5x7 font, A-Z 0-9 punctuation");
    lines.push("outputs:    .txt .ans .html .svg (text modes)  .png .ppm .pgm (dither / decode / undither)");
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }

  if (cmd === "serve") {
    process.argv[2] = opts._[0] || "";
    require("./serve.js");
    return;
  }

  fail("unknown command: " + cmd + ". See: ditherlab --help");
}

main();
