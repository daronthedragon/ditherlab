/* ditherlab — generative art from nothing: seeded, deterministic pieces rendered
   either directly as text (truchet, maze) or as an image for any render mode
   (attractor, plant, plasma, automaton, rose). Zero deps, Node + browser. */
const Gen = (() => {
  "use strict";
  const core = typeof require === "function" ? require("./core.js") : (typeof DitherCore !== "undefined" ? DitherCore : null);
  const D = typeof require === "function" ? require("./diagram.js") : (typeof Diagram !== "undefined" ? Diagram : null);

  const grayImage = (w, h) => ({ data: new Float32Array(w * h), width: w, height: h });
  // Float gray (0..1, 1 = ink) → RGBA image for the ordinary render pipeline.
  function toRGBA(g) {
    const out = new Uint8ClampedArray(g.width * g.height * 4);
    for (let i = 0; i < g.width * g.height; i++) { const v = Math.max(0, Math.min(255, Math.round(g.data[i] * 255))); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
    return { data: out, width: g.width, height: g.height };
  }
  function stroke(g, x0, y0, x1, y1, w) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(len * 2));
    for (let i = 0; i <= n; i++) {
      const x = x0 + (dx * i) / n, y = y0 + (dy * i) / n;
      for (let oy = -w; oy <= w; oy++) for (let ox = -w; ox <= w; ox++) {
        const xx = Math.round(x + ox), yy = Math.round(y + oy);
        if (xx >= 0 && yy >= 0 && xx < g.width && yy < g.height && ox * ox + oy * oy <= w * w + 0.5) g.data[yy * g.width + xx] = 1;
      }
    }
  }

  /* truchet — the classic "10 PRINT" tile field, plus arc and block tilesets. */
  function truchet(opts) {
    opts = opts || {};
    const w = opts.width || 60, h = opts.rows || Math.max(8, Math.round(w / 3));
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    const sets = { classic: ["╱", "╲"], ascii: ["/", "\\"], arcs: ["◜", "◝", "◟", "◞"], blocks: ["▚", "▞"], pipes: ["┃", "━", "┏", "┓", "┗", "┛"] };
    const tiles = sets[opts.tiles || "classic"];
    if (!tiles) throw new Error("unknown tileset: " + opts.tiles + " (have: " + Object.keys(sets).join(", ") + ")");
    const out = [];
    for (let y = 0; y < h; y++) { let line = ""; for (let x = 0; x < w; x++) line += tiles[Math.floor(rnd() * tiles.length)]; out.push(line); }
    return { text: out.join("\n") };
  }

  /* maze — recursive backtracker; perfect maze (every cell reachable, no loops); --solve draws the path. */
  function maze(opts) {
    opts = opts || {};
    const W = Math.max(2, opts.cols || Math.floor((opts.width || 57) / 4)), H = Math.max(2, opts.rows || 9);
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    const visited = new Uint8Array(W * H);
    const walls = { h: [], v: [] }; // h[y][x]: wall above cell (y rows+1), v[y][x]: wall left of cell (x cols+1)
    for (let y = 0; y <= H; y++) walls.h.push(new Uint8Array(W).fill(1));
    for (let y = 0; y < H; y++) walls.v.push(new Uint8Array(W + 1).fill(1));
    const stack = [[0, 0]];
    visited[0] = 1;
    let carved = 0;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const nbs = [[x + 1, y, "v", x + 1, y], [x - 1, y, "v", x, y], [x, y + 1, "h", x, y + 1], [x, y - 1, "h", x, y]]
        .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < W && ny < H && !visited[ny * W + nx]);
      if (!nbs.length) { stack.pop(); continue; }
      const [nx, ny, kind, wx, wy] = nbs[Math.floor(rnd() * nbs.length)];
      if (kind === "v") walls.v[wy][wx] = 0; else walls.h[wy][wx] = 0;
      visited[ny * W + nx] = 1; carved++;
      stack.push([nx, ny]);
    }
    walls.h[0][0] = 0; walls.h[H][W - 1] = 0; // entrance / exit
    const c = new D.Canvas(W * 4 + 1, H * 2 + 1, opts.style || "single");
    for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) if (walls.h[y][x]) c.hline(x * 4, x * 4 + 4, y * 2);
    for (let y = 0; y < H; y++) for (let x = 0; x <= W; x++) if (walls.v[y][x]) c.vline(x * 4, y * 2, y * 2 + 2);
    let path = null;
    if (opts.solve) {
      // BFS from (0,0) to (W-1,H-1) through carved walls
      const prev = new Int32Array(W * H).fill(-2);
      prev[0] = -1;
      const q = [0];
      while (q.length) {
        const k = q.shift(), x = k % W, y = (k / W) | 0;
        if (k === W * H - 1) break;
        const moves = [];
        if (x + 1 < W && !walls.v[y][x + 1]) moves.push(k + 1);
        if (x > 0 && !walls.v[y][x]) moves.push(k - 1);
        if (y + 1 < H && !walls.h[y + 1][x]) moves.push(k + W);
        if (y > 0 && !walls.h[y][x]) moves.push(k - W);
        for (const m of moves) if (prev[m] === -2) { prev[m] = k; q.push(m); }
      }
      path = [];
      for (let k = W * H - 1; k >= 0; k = prev[k]) { path.push(k); if (prev[k] === -1) break; }
      for (const k of path) c.put((k % W) * 4 + 2, ((k / W) | 0) * 2 + 1, "·");
    }
    const t = c.render();
    return { text: t, meta: { carved, cells: W * H, pathLen: path ? path.length : null } };
  }

  /* attractor — Peter de Jong map density plot; params from a curated seeded range (always chaotic-looking). */
  function attractor(opts) {
    opts = opts || {};
    const w = opts.px || 320, h = opts.px || 320;
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    let a, b, c2, d;
    if (opts.params) { [a, b, c2, d] = String(opts.params).split(",").map(Number); if ([a, b, c2, d].some(Number.isNaN)) throw new Error("bad --params: want a,b,c,d numbers"); }
    else {
      const p = () => (rnd() * 4 - 2) * 1.2;
      for (let tries = 0; tries < 16; tries++) { // reject fixed points / thin orbits — keep drawing until it fills space
        a = p(); b = p(); c2 = p(); d = p();
        const seen = new Set();
        let sx = 0.1, sy = 0.1;
        for (let i = 0; i < 4000; i++) {
          const nx2 = Math.sin(a * sy) - Math.cos(b * sx), ny2 = Math.sin(c2 * sx) - Math.cos(d * sy);
          sx = nx2; sy = ny2;
          if (i > 100) seen.add((((sx + 2) * 16) | 0) * 97 + (((sy + 2) * 16) | 0));
        }
        if (seen.size > 220) break;
      }
    }
    // time morph: wobble each parameter on its own seeded phase (t loops 0..1)
    if (opts.t != null) {
      const ph = core.mulberry32((opts.seed == null ? 7 : opts.seed) + 101);
      const T = opts.t * Math.PI * 2, amp = opts.morph == null ? 0.14 : opts.morph;
      a += amp * Math.sin(T + ph() * Math.PI * 2); b += amp * Math.sin(T + ph() * Math.PI * 2);
      c2 += amp * Math.sin(T + ph() * Math.PI * 2); d += amp * Math.sin(T + ph() * Math.PI * 2);
    }
    const n = opts.iterations || 250000;
    const hist = new Float32Array(w * h);
    let x = 0.1, y = 0.1;
    for (let i = 0; i < n; i++) {
      const nx = Math.sin(a * y) - Math.cos(b * x);
      const ny = Math.sin(c2 * x) - Math.cos(d * y);
      x = nx; y = ny;
      if (i < 20) continue;
      const px = Math.round(((x + 2) / 4) * (w - 1)), py = Math.round(((y + 2) / 4) * (h - 1));
      if (px >= 0 && py >= 0 && px < w && py < h) hist[py * w + px]++;
    }
    let max = 1;
    for (let i = 0; i < hist.length; i++) if (hist[i] > max) max = hist[i];
    const g = grayImage(w, h);
    const lm = Math.log(1 + max);
    for (let i = 0; i < hist.length; i++) g.data[i] = Math.log(1 + hist[i]) / lm;
    return { image: toRGBA(g), meta: { a: +a.toFixed(3), b: +b.toFixed(3), c: +c2.toFixed(3), d: +d.toFixed(3) } };
  }

  /* plant — bracketed L-system (X → F+[[X]-X]-F[-FX]+X) drawn by a turtle. */
  function plant(opts) {
    opts = opts || {};
    const w = opts.px || 260, h = opts.px || 260;
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    const depth = Math.min(6, opts.depth || 5);
    let s = "X";
    const rules = { X: "F+[[X]-X]-F[-FX]+X", F: "FF" };
    for (let i = 0; i < depth; i++) s = Array.from(s).map((ch) => rules[ch] || ch).join("");
    const g = grayImage(w, h);
    const step = h / Math.pow(2, depth) / 1.55;
    const base = (25 * Math.PI) / 180;
    let x = w / 2, y = h - 2, ang = -Math.PI / 2;
    const stack = [];
    for (const ch of s) {
      if (ch === "F") { const nx = x + Math.cos(ang) * step, ny = y + Math.sin(ang) * step; stroke(g, x, y, nx, ny, 1); x = nx; y = ny; }
      else if (ch === "+") ang += base + (rnd() - 0.5) * 0.14;
      else if (ch === "-") ang -= base + (rnd() - 0.5) * 0.14;
      else if (ch === "[") stack.push([x, y, ang]);
      else if (ch === "]") { const t = stack.pop(); if (t) { x = t[0]; y = t[1]; ang = t[2]; } }
    }
    return { image: toRGBA(g) };
  }

  /* plasma — seeded value-noise fBm. */
  function plasma(opts) {
    opts = opts || {};
    const w = opts.px || 240, h = opts.px || 240;
    const seed = opts.seed == null ? 7 : opts.seed;
    const hash = (xi, yi) => { let t = (xi * 374761393 + yi * 668265263 + seed * 2246822519) | 0; t = (t ^ (t >>> 13)) * 1274126177; t = (t ^ (t >>> 16)) >>> 0; return t / 4294967295; };
    const smooth = (t) => t * t * (3 - 2 * t);
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      const u = smooth(xf), v = smooth(yf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const g = grayImage(w, h);
    const drift = (opts.t || 0) * w * 0.8; // clouds slide as t advances
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0, amp = 0.5, f = 4 / w;
      for (let o = 0; o < 5; o++) { v += noise((x + drift) * f, (y + drift * 0.4) * f) * amp; amp *= 0.5; f *= 2; }
      g.data[y * w + x] = v;
    }
    core.autoLevels && (g.data = core.autoLevels(g).data);
    return { image: toRGBA(g) };
  }

  /* automaton — 1-D elementary cellular automaton (default rule 30) from a single centre cell (or seeded soup). */
  function automaton(opts) {
    opts = opts || {};
    const w = opts.px || 240, rows = opts.rows2 || Math.floor(w / 2);
    const rule = opts.rule == null ? 30 : opts.rule | 0;
    if (rule < 0 || rule > 255) throw new Error("rule must be 0..255");
    const rnd = core.mulberry32(opts.seed == null ? 7 : opts.seed);
    let row = new Uint8Array(w);
    if (opts.soup) { for (let i = 0; i < w; i++) row[i] = rnd() < 0.5 ? 1 : 0; } else row[w >> 1] = 1;
    const g = grayImage(w, rows);
    const showRows = opts.t == null ? rows : Math.max(1, Math.ceil(rows * Math.min(1, opts.t)));
    for (let y = 0; y < rows; y++) {
      if (y < showRows) for (let x = 0; x < w; x++) g.data[y * w + x] = row[x];
      const next = new Uint8Array(w);
      for (let x = 0; x < w; x++) {
        const l = row[(x - 1 + w) % w], m = row[x], r = row[(x + 1) % w];
        next[x] = (rule >> ((l << 2) | (m << 1) | r)) & 1;
      }
      row = next;
    }
    return { image: toRGBA(g) };
  }

  /* rose — r = cos(kθ) rhodonea (k = n/d), optionally a Lissajous figure. */
  function rose(opts) {
    opts = opts || {};
    const w = opts.px || 260, h = opts.px || 260;
    const g = grayImage(w, h);
    const R = w * 0.44, cx = w / 2, cy = h / 2;
    if (opts.lissajous) {
      const [A, B] = String(opts.lissajous).split(",").map(Number);
      const a = A || 3, b = B || 4, delta = Math.PI / 2;
      let px = null, py = null;
      for (let t = 0; t <= Math.PI * 2 + 0.01; t += 0.004) {
        const x = cx + R * Math.sin(a * t + delta), y = cy + R * Math.sin(b * t);
        if (px != null) stroke(g, px, py, x, y, 1);
        px = x; py = y;
      }
    } else {
      const n = opts.n || 5, d = opts.d || 4, k = n / d;
      const rot = (opts.t || 0) * Math.PI * 2; // the whole curve spins over t
      let px = null, py = null;
      for (let t = 0; t <= Math.PI * 2 * d + 0.01; t += 0.004) {
        const r = R * Math.cos(k * t);
        const x = cx + r * Math.cos(t + rot), y = cy + r * Math.sin(t + rot);
        if (px != null) stroke(g, px, py, x, y, 1);
        px = x; py = y;
      }
    }
    return { image: toRGBA(g) };
  }

  const KINDS = { truchet, maze, attractor, plant, plasma, automaton, rose };
  const KIND_INFO = {
    truchet: "10 PRINT tile field (╱╲); --tiles classic|arcs|blocks|pipes|ascii",
    maze: "perfect maze, box-drawing walls; --cols --rows --solve --style",
    attractor: "de Jong strange attractor density (stunning in braille); --params a,b,c,d --iterations",
    plant: "L-system plant, turtle-drawn; --depth 3..6",
    plasma: "value-noise fBm clouds — nice with palettes/ansi",
    automaton: "elementary cellular automaton; --rule 0..255 (30, 90, 110…), --soup",
    rose: "rhodonea curve r=cos(kθ); --n --d, or --lissajous a,b",
  };
  function run(kind, opts) {
    const f = KINDS[kind];
    if (!f) throw new Error("unknown gen kind: " + kind + " (have: " + Object.keys(KINDS).join(", ") + ")");
    return f(opts || {});
  }
  return { KINDS: Object.keys(KINDS), KIND_INFO, run, truchet, maze, attractor, plant, plasma, automaton, rose };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Gen;
