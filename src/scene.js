/*
 * ditherlab scene — geometry first, characters second.
 *   2D scene DSL  → RGBA image  (draw a house/rocket/face from primitives)
 *   3D scene spec → object list for core.render3d (CSG, transforms, extruded text/bitmaps)
 * Browser global `DitherScene` or CJS require. Zero dependencies.
 *
 * 2D DSL (one primitive per line, units 0..100 on both axes unless `size` says otherwise):
 *   size W H                 logical canvas (default 100 100); aspect follows
 *   bg <tone>                background: gray 0..1 or #hex (default 0)
 *   rect x y w h [fill=] [stroke=] [width=] [rotate=] [shade=] [radius=]
 *   circle cx cy r [fill=] [stroke=] [width=] [shade=sphere|linear:deg]
 *   ellipse cx cy rx ry [fill=] [stroke=] [width=] [rotate=] [shade=]
 *   line x1 y1 x2 y2 [width=] [fill=]
 *   poly x1,y1 x2,y2 x3,y3 ... [fill=] [stroke=] [width=]
 *   text x y "TEXT" [size=] [fill=] [align=left|center|right]
 *   # comments
 * Tones: 0..1 gray, #rgb/#rrggbb, or 0..255 gray. shade=sphere|cylinder|linear:<deg>
 */
"use strict";
const DitherScene = (() => {
  const isNode = typeof module !== "undefined" && module.exports;
  const core = isNode ? require("./core.js") : DitherCore;
  const codec = isNode ? require("./artcodec.js") : ArtCodec;

  // ---------------------------------------------------------------- parsing

  function tone(v) {
    if (v == null) return null;
    v = String(v).trim();
    if (v[0] === "#") return core.parseColor(v);
    const n = Number(v);
    if (Number.isNaN(n)) throw new Error("bad tone: " + v);
    const g = n > 1 ? Math.max(0, Math.min(255, n)) : Math.round(Math.max(0, Math.min(1, n)) * 255);
    return [g, g, g];
  }

  function tokenize(line) {
    // split on spaces, keep quoted strings whole
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(line))) out.push(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]);
    return out;
  }

  function parse2d(text) {
    const scene = { width: 100, height: 100, bg: [0, 0, 0], items: [] };
    String(text).replace(/\r/g, "").split("\n").forEach((raw, li) => {
      const line = raw.replace(/(^|\s)#(?![0-9a-fA-F]{3}\b|[0-9a-fA-F]{6}\b).*$/, "").trim();
      if (!line) return;
      const toks = tokenize(line);
      const cmd = toks[0].toLowerCase();
      const pos = [], kv = {};
      for (const t of toks.slice(1)) {
        const eq = t.indexOf("=");
        if (eq > 0 && !/^[-\d.]/.test(t)) kv[t.slice(0, eq).toLowerCase()] = t.slice(eq + 1);
        else pos.push(t);
      }
      const num = (i, name) => {
        const v = Number(pos[i]);
        if (Number.isNaN(v)) throw new Error("line " + (li + 1) + ": " + cmd + " needs numeric " + name);
        return v;
      };
      const common = {
        fill: tone(kv.fill == null && cmd !== "line" ? (kv.stroke ? null : 1) : kv.fill),
        stroke: tone(kv.stroke), width: kv.width != null ? Number(kv.width) : 1,
        rotate: kv.rotate ? (Number(kv.rotate) * Math.PI) / 180 : 0,
        shade: kv.shade || null,
      };
      switch (cmd) {
        case "size": scene.width = num(0, "w"); scene.height = num(1, "h"); break;
        case "bg": scene.bg = tone(pos[0]); break;
        case "rect": scene.items.push(Object.assign({ type: "rect", x: num(0, "x"), y: num(1, "y"), w: num(2, "w"), h: num(3, "h"), radius: Number(kv.radius || 0) }, common)); break;
        case "circle": scene.items.push(Object.assign({ type: "ellipse", cx: num(0, "cx"), cy: num(1, "cy"), rx: num(2, "r"), ry: num(2, "r") }, common)); break;
        case "ellipse": scene.items.push(Object.assign({ type: "ellipse", cx: num(0, "cx"), cy: num(1, "cy"), rx: num(2, "rx"), ry: num(3, "ry") }, common)); break;
        case "line": scene.items.push(Object.assign({ type: "line", x1: num(0, "x1"), y1: num(1, "y1"), x2: num(2, "x2"), y2: num(3, "y2") }, common, { fill: tone(kv.fill == null ? 1 : kv.fill) })); break;
        case "poly": {
          const pts = pos.map((p) => p.split(",").map(Number));
          if (pts.length < 3 || pts.some((p) => p.length !== 2 || p.some(Number.isNaN))) throw new Error("line " + (li + 1) + ": poly needs x,y pairs");
          scene.items.push(Object.assign({ type: "poly", pts }, common));
          break;
        }
        case "text": scene.items.push(Object.assign({ type: "text", x: num(0, "x"), y: num(1, "y"), text: pos[2] == null ? "" : String(pos[2]), size: Number(kv.size || 8), align: kv.align || "left" }, common)); break;
        default: throw new Error("line " + (li + 1) + ": unknown primitive '" + cmd + "' (rect circle ellipse line poly text size bg)");
      }
    });
    return scene;
  }

  // ---------------------------------------------------------------- 2D raster

  // Signed distance helpers (units).
  function sdRect(px, py, w, h, r) {
    const dx = Math.abs(px) - w / 2 + r, dy = Math.abs(py) - h / 2 + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  }
  function sdEllipse(px, py, rx, ry) { // approximate
    const k = Math.hypot(px / rx, py / ry);
    return (k - 1) * Math.min(rx, ry);
  }
  function sdSeg(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
    const t = Math.max(0, Math.min(1, (vx * wx + vy * wy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(wx - t * vx, wy - t * vy);
  }
  function sdPoly(px, py, pts) {
    let inside = false, d = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      d = Math.min(d, sdSeg(px, py, xi, yi, xj, yj));
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside ? -d : d;
  }

  function shadeTone(item, base, u, v, d, rx, ry) {
    // u,v in -1..1 across the shape; returns rgb
    if (!item.shade || !base) return base;
    let lit = 1;
    if (item.shade === "sphere") {
      const r2 = u * u + v * v;
      const z = Math.sqrt(Math.max(0, 1 - r2));
      lit = Math.max(0.08, (-0.5 * u + -0.6 * v + 0.62 * z));
    } else if (item.shade === "cylinder") {
      lit = Math.max(0.15, Math.sqrt(Math.max(0, 1 - u * u)) * 0.9 + 0.1 - 0.25 * u);
    } else if (item.shade.startsWith("linear")) {
      const deg = Number(item.shade.split(":")[1] || 0), a = (deg * Math.PI) / 180;
      lit = 0.5 + 0.5 * (u * Math.cos(a) + v * Math.sin(a));
      lit = 0.2 + 0.8 * lit;
    }
    void d; void rx; void ry;
    return base.map((c) => Math.max(0, Math.min(255, c * lit)));
  }

  // Rasterize a parsed scene to RGBA. opts: { px = 4 (pixels per unit), ss = 2 (supersample) }
  function render2d(scene, opts) {
    opts = opts || {};
    const px = opts.px || 4, ss = opts.ss || 2;
    const W = Math.round(scene.width * px), H = Math.round(scene.height * px);
    const acc = new Float32Array(W * H * 3);
    const cnt = ss * ss;
    // Pre-render text items into bitmaps.
    const textBmps = new Map();
    for (const it of scene.items) if (it.type === "text") {
      const bmp = codec.textBitmap(it.text, { scale: 1 });
      textBmps.set(it, bmp);
    }
    const sampleAt = (ux, uy) => { // returns rgb at unit coords, painter's order
      let col = scene.bg;
      for (const it of scene.items) {
        let d, u = 0, v = 0, hit = false, rgb = it.fill;
        if (it.type === "rect") {
          const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
          let lx = ux - cx, ly = uy - cy;
          if (it.rotate) { const c = Math.cos(-it.rotate), s = Math.sin(-it.rotate); const tx = lx * c - ly * s; ly = lx * s + ly * c; lx = tx; }
          d = sdRect(lx, ly, it.w, it.h, Math.min(it.radius, it.w / 2, it.h / 2));
          u = (lx / it.w) * 2; v = (ly / it.h) * 2;
        } else if (it.type === "ellipse") {
          let lx = ux - it.cx, ly = uy - it.cy;
          if (it.rotate) { const c = Math.cos(-it.rotate), s = Math.sin(-it.rotate); const tx = lx * c - ly * s; ly = lx * s + ly * c; lx = tx; }
          d = sdEllipse(lx, ly, it.rx, it.ry);
          u = lx / it.rx; v = ly / it.ry;
        } else if (it.type === "line") {
          d = sdSeg(ux, uy, it.x1, it.y1, it.x2, it.y2) - it.width / 2;
          if (d <= 0) { col = it.fill; }
          continue;
        } else if (it.type === "poly") {
          d = sdPoly(ux, uy, it.pts);
          let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
          for (const [x, y] of it.pts) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
          u = ((ux - minx) / (maxx - minx || 1)) * 2 - 1; v = ((uy - miny) / (maxy - miny || 1)) * 2 - 1;
        } else if (it.type === "text") {
          const bmp = textBmps.get(it);
          const s = it.size / 7; // units per glyph pixel
          const tw = bmp.width * s, th = bmp.height * s;
          const ox = it.align === "center" ? it.x - tw / 2 : it.align === "right" ? it.x - tw : it.x;
          const gx = Math.floor((ux - ox) / s), gy = Math.floor((uy - it.y) / s);
          if (gx >= 0 && gy >= 0 && gx < bmp.width && gy < bmp.height && bmp.data[gy * bmp.width + gx]) col = it.fill || [255, 255, 255];
          continue;
        }
        if (it.fill && d <= 0) { hit = true; rgb = shadeTone(it, it.fill, u, v, d); }
        if (it.stroke && Math.abs(d) <= it.width / 2) { hit = true; rgb = it.stroke; }
        if (hit) col = rgb;
      }
      return col;
    };
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0;
        for (let sy = 0; sy < ss; sy++)
          for (let sx = 0; sx < ss; sx++) {
            const c = sampleAt(((x + (sx + 0.5) / ss) / px), ((y + (sy + 0.5) / ss) / px));
            r += c[0]; g += c[1]; b += c[2];
          }
        const o = (y * W + x) * 3;
        acc[o] = r / cnt; acc[o + 1] = g / cnt; acc[o + 2] = b / cnt;
      }
    const out = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) { out[i * 4] = acc[i * 3]; out[i * 4 + 1] = acc[i * 3 + 1]; out[i * 4 + 2] = acc[i * 3 + 2]; out[i * 4 + 3] = 255; }
    return { data: out, width: W, height: H };
  }

  function draw(text, opts) { return render2d(parse2d(text), opts); }

  // Built-in examples — also the teaching material in skill/scenes/.
  const EXAMPLES = {
    house: `# a house with a sun
size 100 80
bg 0.05
rect 0 62 100 18 fill=0.25                # ground
circle 82 16 9 fill=1 shade=sphere        # sun
rect 22 38 50 26 fill=0.75                # walls
poly 18,38 47,14 76,38 fill=0.55          # roof
rect 43 48 9 16 fill=0.15                 # door
rect 28 44 9 8 fill=0.95                  # window
rect 58 44 9 8 fill=0.95
line 32.5 44 32.5 52 width=0.8 fill=0.3   # window cross
line 28 48 37 48 width=0.8 fill=0.3
rect 62 20 6 12 fill=0.5                  # chimney`,
    rocket: `# rocket
size 60 100
bg 0.02
ellipse 30 44 12 34 fill=0.85 shade=cylinder       # body
poly 18,30 30,4 42,30 fill=0.6                      # nose
poly 18,60 6,84 18,84 fill=0.5                      # fins
poly 42,60 54,84 42,84 fill=0.5
circle 30 36 5 fill=0.2 stroke=1 width=1.2          # window
poly 22,78 30,98 38,78 fill=1                       # flame
poly 26,78 30,90 34,78 fill=0.4`,
    face: `# a simple face
size 100 100
bg 0.03
circle 50 52 38 fill=0.9 shade=sphere
ellipse 36 44 6 4 fill=0.05                          # eyes
ellipse 64 44 6 4 fill=0.05
circle 36 44 2 fill=1
circle 64 44 2 fill=1
poly 50,52 46,64 54,64 stroke=0.3 width=1            # nose
ellipse 50 72 14 5 fill=0.2                          # mouth`,
    cup: `# coffee cup
size 100 100
bg 0.04
rect 22 36 46 44 fill=0.85 radius=4 shade=cylinder   # cup
ellipse 45 36 23 6 fill=0.3                          # rim
ellipse 45 36 18 4 fill=0.55                         # coffee
ellipse 76 54 9 11 stroke=0.85 width=4               # handle
rect 16 80 58 4 fill=0.4                             # saucer
line 36 22 36 12 width=1.5 fill=0.35                 # steam
line 45 20 45 8 width=1.5 fill=0.35
line 54 22 54 12 width=1.5 fill=0.35`,
    planet: `# planet with a ring
size 100 80
bg 0
ellipse 50 44 40 9 stroke=0.7 width=2.6 rotate=-18    # ring (full ellipse)
circle 50 40 22 fill=0.85 shade=sphere              # planet covers the far half
# near half of the ring, redrawn as a thick polyline so it passes in front
line 10 57 22 60 width=2.6 fill=0.7
line 22 60 38 61 width=2.6 fill=0.7
line 38 61 54 59 width=2.6 fill=0.7
line 54 59 68 55 width=2.6 fill=0.7
line 68 55 80 50 width=2.6 fill=0.7
line 80 50 89 44 width=2.6 fill=0.7
circle 14 14 1.2 fill=1
circle 88 10 1 fill=1
circle 80 70 1.4 fill=1
circle 20 66 0.8 fill=1`,
  };

  // ---------------------------------------------------------------- 3D scene spec

  // One object per line:  <shape> [x= y= z=] [rx= ry= rz=] [s= or sx= sy= sz=] [op=union|subtract|intersect|smooth] [k=]
  //                       text "HI" [depth=] ...    bitmap <name> (supplied via opts.bitmaps)
  function parse3d(text) {
    const objects = [];
    String(text).replace(/\r/g, "").split(/[\n;]/).forEach((raw, li) => {
      const line = raw.replace(/(^|\s)#(?![0-9a-fA-F]{3}\b|[0-9a-fA-F]{6}\b).*$/, "").trim();
      if (!line) return;
      const toks = tokenize(line);
      const shape = toks[0].toLowerCase();
      const o = { shape, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, op: "union", k: 0.15, depth: 0.35 };
      for (const t of toks.slice(1)) {
        const eq = t.indexOf("=");
        if (eq > 0) { const key = t.slice(0, eq).toLowerCase(), val = t.slice(eq + 1); if (key === "s") { o.sx = o.sy = o.sz = Number(val); } else if (key === "op" || key === "text" || key === "name") o[key] = val; else o[key] = Number(val); }
        else if (shape === "text" && o.text == null) o.text = t;
        else if (shape === "bitmap" && o.name == null) o.name = t;
      }
      if (shape === "text" && o.text == null) throw new Error("line " + (li + 1) + ': text needs a string: text "HI"');
      objects.push(o);
    });
    if (!objects.length) throw new Error("empty 3d scene");
    return objects;
  }

  // 2D Euclidean distance field of a bitmap (units of bitmap pixels), brute force
  // on small grids — banners and logos are small.
  function distanceField(bmp) {
    const { width: w, height: h, data } = bmp;
    const inside = [], outside = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) (data[y * w + x] >= 0.5 ? inside : outside).push([x, y]);
    const df = new Float32Array(w * h);
    const nearest = (x, y, set) => { let b = Infinity; for (const [px, py] of set) { const d = (px - x) * (px - x) + (py - y) * (py - y); if (d < b) b = d; } return Math.sqrt(b); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const on = data[y * w + x] >= 0.5;
      df[y * w + x] = on ? -(nearest(x, y, outside) - 0.5) : nearest(x, y, inside) - 0.5;
    }
    return { data: df, width: w, height: h };
  }

  function textField(text) {
    // 5x7 glyphs at 2x so edges are smoother; distances in glyph pixels
    const bmp = codec.textBitmap(text, { scale: 2 });
    return distanceField(bmp);
  }

  function bitmapField(img, threshold) { // RGBA → thresholded gray → field (downsample to ≤ 96 px wide)
    const g0 = core.toGray(img);
    const w = Math.min(96, g0.width), h = Math.max(1, Math.round((g0.height / g0.width) * w));
    const g = core.resampleGray(g0, w, h);
    for (let i = 0; i < g.data.length; i++) g.data[i] = g.data[i] >= (threshold == null ? 0.5 : threshold) ? 1 : 0;
    return distanceField(g);
  }

  return { parse2d, render2d, draw, EXAMPLES, parse3d, distanceField, textField, bitmapField, tokenize };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DitherScene;
