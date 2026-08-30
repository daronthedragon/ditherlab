/* ditherlab — motion & effects: cinematic camera paths over any image, art-level reveals,
   glitch, particle layers on the character grid, and CRT post for rasterized exports.
   Deterministic (seeded); every frame is real pipeline output. Shared by Node and browser. */
const Fx = (() => {
  "use strict";
  const core = typeof require === "function" ? require("./core.js") : (typeof DitherCore !== "undefined" ? DitherCore : null);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const EASE = {
    linear: (t) => t,
    in: (t) => t * t * t,
    out: (t) => 1 - Math.pow(1 - t, 3),
    inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  };

  // ---------------------------------------------------------------- cameras
  // A camera maps t∈[0,1] → {x, y, zoom} (x,y = view centre in normalized image coords).
  // Names follow the cinematic vocabulary; every move is a real crop, so frames stay honest.
  const CAMERAS = {
    "static":     () => ({ x: 0.5, y: 0.5, zoom: 1 }),
    "ken-burns":  (t) => ({ x: lerp(0.45, 0.55, t), y: lerp(0.55, 0.45, t), zoom: lerp(1.05, 1.3, EASE.inout(t)) }),
    "crash-zoom": (t) => ({ x: 0.5, y: 0.5, zoom: lerp(1, 3.2, EASE.in(t)) }),
    "dolly-in":   (t) => ({ x: 0.5, y: 0.5, zoom: lerp(1, 1.9, EASE.inout(t)) }),
    "pull-back":  (t) => ({ x: 0.5, y: 0.5, zoom: lerp(2.4, 1, EASE.out(t)) }),
    "pan":        (t) => ({ x: lerp(0.32, 0.68, EASE.inout(t)), y: 0.5, zoom: 1.5 }),
    "tilt":       (t) => ({ x: 0.5, y: lerp(0.32, 0.68, EASE.inout(t)), zoom: 1.5 }),
    "handheld":   (t, rnd) => ({ x: 0.5 + (rnd() - 0.5) * 0.02, y: 0.5 + (rnd() - 0.5) * 0.02, zoom: 1.18 + (rnd() - 0.5) * 0.03 }),
    "vertigo":    (t) => ({ x: 0.5, y: 0.5, zoom: lerp(1.6, 1.6, t), stretch: lerp(0.75, 1.35, EASE.inout(t)) }), // dolly-zoom feel: horizontal FOV shifts
  };
  const CAMERA_NAMES = Object.keys(CAMERAS);

  // Parse "0:x,y,zoom; 0.5:x,y,zoom; 1:x,y,zoom" into a camera function (linear between keys).
  function parsePath(spec) {
    const keys = String(spec).split(/[;|]/).map((k) => {
      const m = /^\s*([\d.]+)\s*:\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*$/.exec(k);
      if (!m) throw new Error("bad camera key '" + k.trim() + "' — use t:x,y,zoom like 0:0.5,0.5,1; 1:0.6,0.4,2");
      return { t: +m[1], x: +m[2], y: +m[3], zoom: +m[4] };
    }).sort((a, b) => a.t - b.t);
    if (!keys.length) throw new Error("empty camera path");
    return (t) => {
      if (t <= keys[0].t) return keys[0];
      for (let i = 1; i < keys.length; i++) if (t <= keys[i].t) {
        const a = keys[i - 1], b = keys[i], f = (t - a.t) / Math.max(1e-9, b.t - a.t);
        return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), zoom: lerp(a.zoom, b.zoom, f) };
      }
      return keys[keys.length - 1];
    };
  }

  // Crop the image for a camera sample (aspect preserved; view clamped inside the frame).
  function cameraCrop(img, cam) {
    const zoom = Math.max(1, cam.zoom || 1);
    let w = img.width / zoom, h = img.height / zoom;
    if (cam.stretch) w = clamp(w * cam.stretch, 8, img.width);
    const x = clamp(cam.x * img.width - w / 2, 0, img.width - w);
    const y = clamp(cam.y * img.height - h / 2, 0, img.height - h);
    const c = core.cropImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return cam.stretch ? core.resampleRGBA(c, img.width, img.height) : c;
  }

  // ---------------------------------------------------------------- grid helpers
  function toGrid(art) { return art.split("\n").map((l) => Array.from(l)); }
  function fromGrid(g) { return g.map((r) => r.join("").replace(/\s+$/, "")).join("\n"); }
  function gridSize(g) { return { rows: g.length, cols: g.reduce((m, r) => Math.max(m, r.length), 0) }; }
  const hasAnsi = (art) => art.indexOf("\x1b[") >= 0;

  // ---------------------------------------------------------------- reveals (t: 0..1 → art)
  const REVEALS = {
    typewriter(art, t) {
      const g = toGrid(art);
      let total = 0; for (const r of g) for (const c of r) if (c.trim()) total++;
      let budget = Math.floor(total * clamp(t, 0, 1)), done = false;
      for (const r of g) { for (let x = 0; x < r.length; x++) { if (!r[x].trim()) continue; if (budget-- <= 0) { r[x] = done ? " " : "▌"; done = true; for (let k = x + 1; k < r.length; k++) r[k] = " "; } } if (done) { for (let y = g.indexOf(r) + 1; y < g.length; y++) g[y] = g[y].map(() => " "); break; } }
      return fromGrid(g);
    },
    scan(art, t) {
      const g = toGrid(art), n = g.length;
      const head = Math.floor(n * clamp(t, 0, 1) + 1e-9);
      for (let y = 0; y < n; y++) { if (y > head) g[y] = g[y].map(() => " "); else if (y === head && t < 1) g[y] = g[y].map((c, x) => (x % 2 ? "─" : "═")); }
      return fromGrid(g);
    },
    dissolve(art, t, rnd) {
      const g = toGrid(art);
      const r2 = core.mulberry32(9007);
      for (const r of g) for (let x = 0; x < r.length; x++) if (r[x].trim() && r2() > clamp(t, 0, 1)) r[x] = " ";
      return fromGrid(g);
    },
    matrix(art, t, rnd) {
      const g = toGrid(art), { rows, cols } = gridSize(g);
      const KATA = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ0123456789";
      const colRnd = core.mulberry32(4242);
      for (let x = 0; x < cols; x++) {
        const speed = 1 + colRnd() * 0.9, off = colRnd() * 0.6;
        const p = clamp(clamp(t, 0, 1) * (1 + off) - off, 0, 1) * speed; // every column reaches the bottom by t=1
        const head = Math.floor(Math.min(1, p) * rows);
        for (let y = 0; y < rows; y++) {
          const c = (g[y] && g[y][x]) || " ";
          if (y > head) { if (g[y] && x < g[y].length) g[y][x] = " "; }
          else if (y > head - 3 && y >= 0 && t < 1) { if (g[y] && x < g[y].length) g[y][x] = KATA[Math.floor(rnd() * KATA.length)]; }
        }
      }
      return fromGrid(g);
    },
  };
  const REVEAL_NAMES = Object.keys(REVEALS);

  // ---------------------------------------------------------------- overlays (looping fx)
  function glitch(art, t, rnd, intensity) {
    const k = intensity == null ? 0.5 : intensity;
    const lines = art.split("\n");
    const burst = rnd() < 0.25 + 0.5 * k; // most frames are clean; bursts tear
    if (!burst) return art;
    const GL = "░▒▓█▚▞◢◣#%@";
    const out = lines.map((line) => {
      if (rnd() > 0.28 * k * 2) return line;
      const shift = Math.floor((rnd() - 0.5) * 8 * k);
      let s = shift > 0 ? " ".repeat(shift) + line : line.slice(-shift);
      if (!hasAnsi(s) && rnd() < 0.5) { const a = Array.from(s); const n = Math.floor(rnd() * 4) + 1; for (let i = 0; i < n; i++) { const p = Math.floor(rnd() * a.length); if (a[p] && a[p].trim()) a[p] = GL[Math.floor(rnd() * GL.length)]; } s = a.join(""); }
      return s;
    });
    return out.join("\n");
  }

  const PARTICLES = {
    rain:      { n: 0.10, ch: (v) => (v > 0.66 ? "│" : v > 0.33 ? "╎" : "┆"), dy: [0.6, 1.2], dx: [0, 0] },
    snow:      { n: 0.06, ch: (v) => (v > 0.5 ? "❄" : v > 0.25 ? "*" : "·"), dy: [0.12, 0.3], dx: [-0.15, 0.15] },
    stars:     { n: 0.05, ch: (v) => (v > 0.75 ? "✦" : v > 0.5 ? "+" : v > 0.25 ? "·" : " "), dy: [0, 0], dx: [0, 0], twinkle: true },
    fireworks: { n: 0, burst: true },
  };
  const PARTICLE_NAMES = Object.keys(PARTICLES);

  function particles(art, t, rnd, kind) {
    const spec = PARTICLES[kind];
    if (!spec) throw new Error("unknown particle layer: " + kind + " (have: " + PARTICLE_NAMES.join(", ") + ")");
    const g = toGrid(art), { rows, cols } = gridSize(g);
    for (const r of g) while (r.length < cols) r.push(" ");
    const over = !!spec.burst; // fireworks draw over the art; ambient layers fill empty cells only
    const put = (x, y, ch) => { x |= 0; y |= 0; if (y >= 0 && y < rows && x >= 0 && x < cols && (over || g[y][x] === " ")) g[y][x] = ch; };
    const seeded = core.mulberry32(7331);
    if (spec.burst) { // fireworks: a few seeded rockets, each bursts at its own time
      for (let i = 0; i < 3; i++) {
        const bx = 0.2 + seeded() * 0.6, by = 0.15 + seeded() * 0.3, bt = 0.15 + seeded() * 0.55;
        const local = (t - bt) / 0.35;
        if (local < 0) { // rising
          const rise = clamp(t / Math.max(bt, 1e-9), 0, 1);
          put(bx * cols, rows - 1 - rise * (rows - 1 - by * rows), "│");
          put(bx * cols, rows - 1 - rise * (rows - 1 - by * rows) + 1, "·");
        } else if (local <= 1) { // burst ring
          const R = local * Math.min(rows, cols) * 0.45;
          for (let a = 0; a < 24; a++) { const th = (a / 24) * Math.PI * 2; put(bx * cols + Math.cos(th) * R * 2, by * rows + Math.sin(th) * R, local > 0.6 ? "·" : local > 0.3 ? "+" : "✦"); }
        }
      }
      return fromGrid(g);
    }
    const count = Math.max(1, Math.floor(cols * rows * spec.n * 0.12));
    for (let i = 0; i < count; i++) {
      const x0 = seeded() * cols, y0 = seeded() * rows, v = seeded();
      const dy = spec.dy[0] + v * (spec.dy[1] - spec.dy[0]);
      const dx = spec.dx[0] + seeded() * (spec.dx[1] - spec.dx[0]);
      if (spec.twinkle) { if ((v * 10 + t * 6 + i) % 3 < 1.8) put(x0, y0, spec.ch((v * 7 + t * 4) % 1)); continue; }
      const y = (y0 + t * dy * rows * 2) % rows;
      const x = (x0 + t * dx * cols * 2 + cols) % cols;
      put(x, y, spec.ch(v));
    }
    return fromGrid(g);
  }

  // ---------------------------------------------------------------- CRT post (image-level, for PNG/GIF)
  function crt(img, opts) {
    opts = opts || {};
    const glow = core.blurRGBA(img, opts.glow == null ? 1.2 : opts.glow);
    const out = new Uint8ClampedArray(img.data.length);
    const W = img.width, H = img.height;
    const vig = opts.vignette == null ? 0.28 : opts.vignette;
    for (let y = 0; y < H; y++) {
      const scan = y % 3 === 2 ? 0.62 : 1; // every third row darker
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const dx = x / W - 0.5, dy2 = y / H - 0.5;
        const v = 1 - vig * (dx * dx + dy2 * dy2) * 4 * 0.7;
        for (let c = 0; c < 3; c++) {
          const base = img.data[i + c] * 0.82 + glow.data[i + c] * 0.5; // additive phosphor glow
          out[i + c] = clamp(base * scan * v, 0, 255);
        }
        out[i + 3] = 255;
      }
    }
    return { data: out, width: W, height: H };
  }

  /* frames(opts, renderFrame) — the driver.
     opts: { frames, camera (name|path spec|fn), reveal, fx: [glitch|rain|snow|stars|fireworks], seed, intensity }
     renderFrame(imgTransform, t, i) → art string: caller renders its source (image/3D/art) applying imgTransform to images.
     Returns array of art strings (or use onFrame). */
  function frames(opts, renderFrame, onFrame) {
    opts = opts || {};
    const n = Math.max(2, opts.frames | 0 || 24);
    const rnd = core.mulberry32(opts.seed == null ? 1234 : opts.seed);
    let cam = null;
    if (opts.camera && opts.camera !== "none") {
      if (typeof opts.camera === "function") cam = opts.camera;
      else if (CAMERAS[opts.camera]) cam = CAMERAS[opts.camera];
      else cam = parsePath(opts.camera);
    }
    const fxList = Array.isArray(opts.fx) ? opts.fx : String(opts.fx || "").split(",").map((s) => s.trim()).filter(Boolean);
    for (const f of fxList) if (f !== "glitch" && !PARTICLES[f]) throw new Error("unknown fx: " + f + " (have: glitch, " + PARTICLE_NAMES.join(", ") + ")");
    if (opts.reveal && !REVEALS[opts.reveal]) throw new Error("unknown reveal: " + opts.reveal + " (have: " + REVEAL_NAMES.join(", ") + ")");
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const imgTransform = cam ? (img) => cameraCrop(img, cam(t, rnd)) : (img) => img;
      let art = renderFrame(imgTransform, t, i);
      if (opts.reveal) art = REVEALS[opts.reveal](art, t, rnd);
      for (const f of fxList) art = f === "glitch" ? glitch(art, t, rnd, opts.intensity) : particles(art, t, rnd, f);
      if (onFrame) onFrame(art, t, i); else out.push(art);
    }
    return out;
  }

  const PRESETS = { // director presets: one word → a whole look
    "crash-zoom": { camera: "crash-zoom" },
    "ken-burns": { camera: "ken-burns" },
    "dolly-in": { camera: "dolly-in" },
    "pull-back": { camera: "pull-back" },
    "vertigo": { camera: "vertigo" },
    "handheld": { camera: "handheld" },
    "matrix": { reveal: "matrix" },
    "typewriter": { reveal: "typewriter" },
    "dissolve": { reveal: "dissolve" },
    "scan": { reveal: "scan" },
    "glitch": { fx: "glitch" },
    "rainy": { fx: "rain" },
    "snowy": { fx: "snow" },
    "starfield": { fx: "stars" },
    "finale": { camera: "pull-back", fx: "fireworks" },
    "boot": { reveal: "scan", fx: "glitch", intensity: 0.3 },
  };

  return { CAMERAS, CAMERA_NAMES, REVEALS, REVEAL_NAMES, PARTICLES, PARTICLE_NAMES, PRESETS, EASE, parsePath, cameraCrop, glitch, particles, crt, frames };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Fx;
