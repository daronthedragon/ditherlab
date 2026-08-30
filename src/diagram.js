/* ditherlab — structured text art: flowcharts from a Mermaid subset (or `a -> b` lines), tables,
   trees and boxes, drawn on a junction-aware line canvas (box-drawing or pure ASCII).
   Shared by Node and the browser; no dependencies. */
const Diagram = (() => {
  "use strict";

  // ------------------------------------------------------------------ widths
  function charWidth(cp) {
    if (cp === 0) return 0;
    if (cp < 0x300) return 1;
    if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || cp === 0x2028 || cp === 0x2029 || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0xfeff || (cp >= 0xe0100 && cp <= 0xe01ef)) return 0;
    if ((cp >= 0x1100 && cp <= 0x115f) || cp === 0x2329 || cp === 0x232a || (cp >= 0x2e80 && cp <= 0x303e) || (cp >= 0x3041 && cp <= 0x33ff) || (cp >= 0x3400 && cp <= 0x4dbf) ||
        (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xa000 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) ||
        (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1f64f) || (cp >= 0x1f900 && cp <= 0x1f9ff) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
    return 1;
  }
  function strWidth(s) { let w = 0; for (const ch of String(s)) w += charWidth(ch.codePointAt(0)); return w; }
  function padEnd(s, w, align) {
    const sw = strWidth(s), pad = Math.max(0, w - sw);
    if (align === "right") return " ".repeat(pad) + s;
    if (align === "center") { const l = Math.floor(pad / 2); return " ".repeat(l) + s + " ".repeat(pad - l); }
    return s + " ".repeat(pad);
  }

  // ------------------------------------------------------------------ styles
  const U = 1, R = 2, D = 4, L = 8;
  const STYLES = {
    ascii:   { h: "-", v: "|", tl: "+", tr: "+", bl: "+", br: "+", lt: "+", rt: "+", tt: "+", bt: "+", x: "+", au: "^", ad: "v", al: "<", ar: ">", dh: ".", dv: ":", hh: "=", hv: "|", rtl: ".", rtr: ".", rbl: "'", rbr: "'" },
    single:  { h: "─", v: "│", tl: "┌", tr: "┐", bl: "└", br: "┘", lt: "├", rt: "┤", tt: "┬", bt: "┴", x: "┼", au: "▲", ad: "▼", al: "◀", ar: "▶", dh: "╌", dv: "┆", hh: "━", hv: "┃", rtl: "╭", rtr: "╮", rbl: "╰", rbr: "╯" },
    rounded: { h: "─", v: "│", tl: "╭", tr: "╮", bl: "╰", br: "╯", lt: "├", rt: "┤", tt: "┬", bt: "┴", x: "┼", au: "▲", ad: "▼", al: "◀", ar: "▶", dh: "╌", dv: "┆", hh: "━", hv: "┃", rtl: "╭", rtr: "╮", rbl: "╰", rbr: "╯" },
    double:  { h: "═", v: "║", tl: "╔", tr: "╗", bl: "╚", br: "╝", lt: "╠", rt: "╣", tt: "╦", bt: "╩", x: "╬", au: "▲", ad: "▼", al: "◀", ar: "▶", dh: "╌", dv: "┆", hh: "━", hv: "┃", rtl: "╔", rtr: "╗", rbl: "╚", rbr: "╝" },
    heavy:   { h: "━", v: "┃", tl: "┏", tr: "┓", bl: "┗", br: "┛", lt: "┣", rt: "┫", tt: "┳", bt: "┻", x: "╋", au: "▲", ad: "▼", al: "◀", ar: "▶", dh: "╍", dv: "┇", hh: "━", hv: "┃", rtl: "┏", rtr: "┓", rbl: "┗", rbr: "┛" },
  };
  STYLES.sketch = { h: "-", v: "|", tl: ".", tr: ".", bl: "'", br: "'", lt: "+", rt: "+", tt: "+", bt: "+", x: "+", au: "^", ad: "v", al: "<", ar: ">", dh: ".", dv: ":", hh: "=", hv: "|", rtl: ".", rtr: ".", rbl: "'", rbr: "'" };
  STYLES.shadow = Object.assign({}, STYLES.single);
  const JUNCTION = { 1: "v", 4: "v", 5: "v", 2: "h", 8: "h", 10: "h", 6: "tl", 12: "tr", 3: "bl", 9: "br", 7: "lt", 13: "rt", 14: "tt", 11: "bt", 15: "x" };
  function styleOf(name) { return STYLES[name] || STYLES.single; }

  // ------------------------------------------------------------------ canvas
  function Canvas(w, h, style) {
    this.w = Math.max(1, w | 0); this.h = Math.max(1, h | 0);
    this.style = typeof style === "string" ? styleOf(style) : style || STYLES.single;
    this.chars = new Array(this.w * this.h).fill(null);
    this.bits = new Uint8Array(this.w * this.h);
    this.variant = new Uint8Array(this.w * this.h); // 0 solid, 1 dotted, 2 thick
    this.round = new Uint8Array(this.w * this.h);   // rounded corners allowed on this cell
    this.colorIdx = new Uint8Array(this.w * this.h); // 0 = default, else palette[i-1]
    this.palette = [];
    this._color = 0;
  }
  Canvas.prototype.setColor = function (ci) { this._color = ci | 0; };
  Canvas.prototype.colorFor = function (rgb) { this.palette.push(rgb); return this.palette.length; };
  Canvas.prototype.inside = function (x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; };
  Canvas.prototype.put = function (x, y, ch) { if (this.inside(x, y)) { const k = y * this.w + x; this.chars[k] = ch; if (this._color) this.colorIdx[k] = this._color; } };
  Canvas.prototype.putIfEmpty = function (x, y, ch) { if (!this.inside(x, y)) return; const k = y * this.w + x; if (this.chars[k] == null && !this.bits[k]) { this.chars[k] = ch; if (this._color) this.colorIdx[k] = this._color; } };
  Canvas.prototype.text = function (x, y, s) {
    let cx = x;
    for (const ch of String(s)) {
      const cw = charWidth(ch.codePointAt(0));
      if (cw === 0) { if (cx > x) { const p = this.chars[y * this.w + cx - 1]; if (p != null) this.chars[y * this.w + cx - 1] = p + ch; } continue; }
      this.put(cx, y, ch);
      if (cw === 2) this.put(cx + 1, y, "");
      cx += cw;
    }
    return cx - x;
  };
  Canvas.prototype.isEmpty = function (x, y, len) {
    for (let i = 0; i < len; i++) { if (!this.inside(x + i, y)) return false; const k = y * this.w + x + i; if (this.chars[k] != null || this.bits[k]) return false; }
    return true;
  };
  Canvas.prototype.or = function (x, y, b, variant) {
    if (!this.inside(x, y)) return;
    const k = y * this.w + x;
    if (this.bits[k] && this.variant[k] !== (variant || 0)) this.variant[k] = 0; // shared cells fall back to solid
    else if (variant) this.variant[k] = variant;
    if (this._color && !this.bits[k]) this.colorIdx[k] = this._color;
    this.bits[k] |= b;
  };
  Canvas.prototype.hline = function (x0, x1, y, variant) {
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
    for (let x = x0; x <= x1; x++) this.or(x, y, (x > x0 ? L : 0) | (x < x1 ? R : 0), variant);
    if (x0 === x1) this.or(x0, y, L | R, variant);
  };
  Canvas.prototype.vline = function (x, y0, y1, variant) {
    if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
    for (let y = y0; y <= y1; y++) this.or(x, y, (y > y0 ? U : 0) | (y < y1 ? D : 0), variant);
    if (y0 === y1) this.or(x, y0, U | D, variant);
  };
  // A box border (lines only; callers write the text). shape: rect | round | diamond | stadium
  Canvas.prototype.box = function (x, y, w, h, shape) {
    const s = this.style;
    if (shape === "diamond") {
      const a = this.style === STYLES.ascii;
      this.hline(x + 2, x + w - 3, y); this.hline(x + 2, x + w - 3, y + h - 1);
      this.put(x + 1, y, a ? "/" : "╱"); this.put(x + w - 2, y, a ? "\\" : "╲");
      this.put(x + 1, y + h - 1, a ? "\\" : "╲"); this.put(x + w - 2, y + h - 1, a ? "/" : "╱");
      const mid = y + (h >> 1);
      for (let yy = y + 1; yy < y + h - 1; yy++) {
        if (yy === mid) { this.put(x, yy, "<"); this.put(x + w - 1, yy, ">"); }
        else { this.put(x, yy, s.v); this.put(x + w - 1, yy, s.v); }
      }
      return;
    }
    this.hline(x, x + w - 1, y); this.hline(x, x + w - 1, y + h - 1);
    this.vline(x, y, y + h - 1); this.vline(x + w - 1, y, y + h - 1);
    if (shape === "round" || shape === "stadium") { for (const [cx, cy] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) this.round[cy * this.w + cx] = 1; }
    if (shape === "stadium") for (let yy = y + 1; yy < y + h - 1; yy++) { this.put(x, yy, "("); this.put(x + w - 1, yy, ")"); }
  };
  Canvas.prototype.arrow = function (x, y, dir) { const s = this.style; this.put(x, y, dir === "up" ? s.au : dir === "down" ? s.ad : dir === "left" ? s.al : s.ar); };
  Canvas.prototype.charAt = function (x, y) {
    const k = y * this.w + x, c = this.chars[k];
    if (c != null) return c;
    const b = this.bits[k];
    if (!b) return " ";
    const s = this.style, key = JUNCTION[b];
    const v = this.variant[k];
    if (v === 1 && (key === "h" || key === "v")) return key === "h" ? s.dh : s.dv;
    if (v === 2 && (key === "h" || key === "v")) return key === "h" ? s.hh : s.hv;
    if (this.round[k] && (key === "tl" || key === "tr" || key === "bl" || key === "br")) return s["r" + key];
    return s[key];
  };
  Canvas.prototype.render = function (opts) {
    const color = !!(opts && opts.color) && this.palette.length > 0;
    const out = [];
    for (let y = 0; y < this.h; y++) {
      let line = "", cur = 0;
      for (let x = 0; x < this.w; x++) {
        const ch = this.charAt(x, y);
        if (color) {
          const ci = ch === " " ? 0 : this.colorIdx[y * this.w + x];
          if (ci !== cur) { line += ci ? "\x1b[38;2;" + this.palette[ci - 1].join(";") + "m" : "\x1b[0m"; cur = ci; }
        }
        line += ch;
      }
      if (color && cur) line += "\x1b[0m";
      out.push(line.replace(/\s+$/, "").replace(/[ \t]+(\x1b\[0m)?$/, "$1"));
    }
    while (out.length && !out[out.length - 1]) out.pop();
    return out.join("\n");
  };
  // golden-angle categorical palette (dark-terminal friendly)
  function hue(i) {
    const h = (i * 137.508) % 360, s2 = 0.62, l = 0.66;
    const f = (n2) => { const k = (n2 + h / 30) % 12; return l - s2 * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }

  // ------------------------------------------------------------------ parser
  const SHAPES = [
    ["((", "))", "round"], ["([", "])", "stadium"], ["[[", "]]", "rect"], ["[(", ")]", "rect"], ["{{", "}}", "diamond"],
    ["[/", "/]", "rect"], ["[\\", "\\]", "rect"], ["[/", "\\]", "rect"], ["[\\", "/]", "rect"], [">", "]", "rect"],
    ["[", "]", "rect"], ["(", ")", "round"], ["{", "}", "diamond"],
  ];
  function cleanLabel(s) {
    s = s.trim();
    if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) s = s.slice(1, -1);
    return s.replace(/<br\s*\/?>/gi, "\n").replace(/\\n/g, "\n").replace(/&quot;|#quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();
  }
  const ID_RE = /^[\p{L}\p{N}_.\-:]+/u;
  const EDGE_RE = /^\s*(<)?(-\.+->|-\.+-|-{2,}>|-{2,}[xo]|-{2,}|={2,}>|={2,}|\.->)(?:\s*\|([^|]*)\|)?/;
  const EDGE_TEXT_RE = /^\s*(<)?(--|-\.|==)\s+(.+?)\s+(-->|---|\.->|\.-|==>|===)/;

  function parse(text) {
    const g = { direction: "TB", nodes: new Map(), edges: [], order: [], title: "", groups: [], groupOf: new Map() };
    const addNode = (id, label, shape) => {
      let n = g.nodes.get(id);
      if (!n) { n = { id, label: id, shape: "rect" }; g.nodes.set(id, n); g.order.push(id); }
      if (subgraphDepth > 0 && g.groups.length && !g.groupOf.has(id)) { const grp = g.groups[g.groups.length - 1]; grp.members.push(id); g.groupOf.set(id, grp.id); }
      if (label != null) n.label = label;
      if (shape) n.shape = shape;
      return n;
    };
    let srcText = String(text || "").replace(/\r\n?/g, "\n");
    // stateDiagram sugar: [*] start/end pseudo-states, "A --> B: label" labels
    if (/^\s*stateDiagram/im.test(srcText)) {
      let started = false;
      srcText = srcText.split("\n").map((ln) => {
        ln = ln.replace(/^\s*stateDiagram(-v2)?\s*$/i, "");
        ln = ln.replace(/^(\s*)state\s+"([^"]+)"\s+as\s+(\S+)/i, "$1$3[$2]");
        ln = ln.replace(/^(\s*)\[\*\]\s*-->/, (m0, sp) => { started = true; return sp + "__start((●)) -->"; });
        ln = ln.replace(/-->\s*\[\*\]/, "--> __end((◉))");
        const m2 = /^(\s*\S+\s*-->\s*\S+)\s*:\s*(.+)$/.exec(ln);
        if (m2) ln = m2[1].replace("-->", "-->|" + m2[2].trim() + "|");
        return ln;
      }).join("\n");
    }
    const src = srcText;
    const raw = src.split("\n").map((l) => l.replace(/%%.*$/, "").replace(/^\s*\/\/.*$/, "")).join("\n");
    let stmts = [];
    for (const line of raw.split("\n")) for (const part of line.split(";")) if (part.trim()) stmts.push(part.trim());
    let subgraphDepth = 0;
    for (let st of stmts) {
      let m;
      if ((m = /^(graph|flowchart)\b\s*(TD|TB|BT|LR|RL)?/i.exec(st))) { if (m[2]) g.direction = m[2].toUpperCase() === "TD" ? "TB" : m[2].toUpperCase(); continue; }
      if ((m = /^(?:dir|direction)\s*:?\s*(TD|TB|BT|LR|RL)$/i.exec(st))) { g.direction = m[1].toUpperCase() === "TD" ? "TB" : m[1].toUpperCase(); continue; }
      if ((m = /^title\s*:?\s*(.+)$/i.exec(st))) { g.title = m[1].trim(); continue; }
      if (/^subgraph\b/i.test(st)) {
        const gm = /^subgraph\s+(?:([\p{L}\p{N}_.-]+)\s*\[([^\]]*)\]|(.+))$/iu.exec(st);
        const title = gm ? cleanLabel(gm[2] != null ? gm[2] : gm[3] || gm[1] || "") : "";
        g.groups.push({ id: "g" + g.groups.length, title, members: [] });
        subgraphDepth++;
        continue;
      }
      if (/^end$/i.test(st)) { subgraphDepth = Math.max(0, subgraphDepth - 1); continue; }
      if (/^(style|classDef|class|linkStyle|click|accTitle|accDescr|sequenceDiagram|participant)\b/i.test(st)) continue;
      // simple DSL sugar → mermaid: "a -> b: label", "a <-> b", "a => b", "a -- b", "id: Label"
      if (!/-->|---|==>|===|-\.-|\.->|\|/.test(st)) {
        if ((m = /^(.+?)\s*(<->|->|=>|--)\s*(.+?)(?:\s*:\s*(.+))?$/.exec(st))) {
          const op = m[2] === "<->" ? "<-->" : m[2] === "->" ? "-->" : m[2] === "=>" ? "==>" : "---";
          st = m[1] + " " + op + (m[4] ? "|" + m[4].trim() + "| " : " ") + m[3];
        } else if ((m = /^([\p{L}\p{N}_.\-]+)\s*:\s*(.+)$/u.exec(st))) { st = m[1] + "[" + m[2].trim() + "]"; }
      }
      // statement: node (& node)* (edge node (& node)*)*
      let rest = st;
      const parseNodeList = () => {
        const ids = [];
        for (;;) {
          rest = rest.replace(/^\s+/, "");
          const im = ID_RE.exec(rest);
          if (!im) break;
          let id = im[0];
          rest = rest.slice(id.length);
          let label = null, shape = null;
          for (const [open, close, sh] of SHAPES) {
            if (rest.startsWith(open)) {
              const end = rest.indexOf(close, open.length);
              if (end < 0) break;
              label = cleanLabel(rest.slice(open.length, end)); shape = sh; rest = rest.slice(end + close.length);
              break;
            }
          }
          addNode(id, label, shape);
          ids.push(id);
          const amp = /^\s*&\s*/.exec(rest);
          if (!amp) break;
          rest = rest.slice(amp[0].length);
        }
        return ids;
      };
      let left = parseNodeList();
      if (!left.length) continue;
      for (;;) {
        let em = EDGE_TEXT_RE.exec(rest), label = null, tok, headStart = false;
        if (em) { headStart = !!em[1]; label = cleanLabel(em[3]); tok = em[2] + em[4]; rest = rest.slice(em[0].length); }
        else {
          em = EDGE_RE.exec(rest);
          if (!em) break;
          headStart = !!em[1]; tok = em[2]; label = em[3] != null ? cleanLabel(em[3]) : null; rest = rest.slice(em[0].length);
          const pm = /^\s*\|([^|]*)\|/.exec(rest); if (pm && label == null) { label = cleanLabel(pm[1]); rest = rest.slice(pm[0].length); }
        }
        const variant = /\./.test(tok) ? "dotted" : /=/.test(tok) ? "thick" : "solid";
        const headEnd = /[>xo]$/.test(tok);
        const right = parseNodeList();
        if (!right.length) break;
        for (const a of left) for (const b of right) g.edges.push({ from: a, to: b, label, variant, headEnd, headStart });
        left = right;
      }
    }
    return g;
  }

  // ------------------------------------------------------------------ layout
  function labelLines(n) { return String(n.label == null ? n.id : n.label).split("\n"); }
  function nodeSize(n) {
    const lines = labelLines(n);
    const lw = lines.reduce((m, l) => Math.max(m, strWidth(l)), 0);
    const w = lw + 4, h = lines.length + 2;
    return { w: n.shape === "diamond" ? w + 2 : w, h };
  }

  function layout(g, opts) {
    opts = opts || {};
    const dir = (opts.direction || g.direction || "TB").toUpperCase();
    const horizontal = dir === "LR" || dir === "RL";
    const reversed = dir === "BT" || dir === "RL";
    const ids = g.order.slice();
    const hasGroups = g.groups && g.groups.length > 0;
    const idx = new Map(ids.map((id, i) => [id, i]));
    // 1. break cycles (DFS back edges get reversed for layout; arrowheads stay on the original target)
    const out = new Map(ids.map((id) => [id, []]));
    const edges = g.edges.filter((e) => e.from !== e.to && g.nodes.has(e.from) && g.nodes.has(e.to)).map((e, i) => Object.assign({ i, rev: false }, e));
    for (const e of edges) out.get(e.from).push(e);
    const state = new Map();
    const visit = (v) => {
      state.set(v, 1);
      for (const e of out.get(v)) {
        const s = state.get(e.to);
        if (s === 1) e.rev = true;
        else if (!s) visit(e.to);
      }
      state.set(v, 2);
    };
    for (const id of ids) if (!state.get(id)) visit(id);
    const src = (e) => (e.rev ? e.to : e.from), dst = (e) => (e.rev ? e.from : e.to);
    // 2. longest-path layering
    const layer = new Map(ids.map((id) => [id, 0]));
    const inc = new Map(ids.map((id) => [id, []]));
    for (const e of edges) inc.get(dst(e)).push(e);
    const topo = [];
    const seen = new Set();
    const dfs = (v) => { if (seen.has(v)) return; seen.add(v); for (const e of out.get(v)) if (!e.rev) dfs(e.to); for (const e of inc.get(v)) if (e.rev && e.from === v) {} topo.push(v); };
    // proper topological order over the acyclic orientation
    const succ = new Map(ids.map((id) => [id, []]));
    for (const e of edges) succ.get(src(e)).push(dst(e));
    const seen2 = new Set(), order2 = [];
    const dfs2 = (v) => { if (seen2.has(v)) return; seen2.add(v); for (const w of succ.get(v)) dfs2(w); order2.push(v); };
    for (const id of ids) dfs2(id);
    order2.reverse();
    for (const v of order2) for (const e of edges) if (src(e) === v) layer.set(dst(e), Math.max(layer.get(dst(e)), layer.get(v) + 1));
    // pull sinks that only hang off deep nodes? (longest path is fine for flowcharts)
    if (hasGroups) {
      const succLayers = new Map(ids.map((id) => [id, []]));
      for (const e of edges) succLayers.get(src(e)).push(dst(e));
      for (const grp of g.groups) {
        const mem = grp.members.filter((id) => layer.has(id));
        if (mem.length < 2) continue;
        const target = Math.max.apply(null, mem.map((id) => layer.get(id)));
        for (const id of mem) {
          if (layer.get(id) >= target) continue;
          let cap = target;
          for (const t of succLayers.get(id)) cap = Math.min(cap, layer.get(t) - 1);
          if (cap > layer.get(id)) layer.set(id, cap);
        }
      }
    }
    let L = 0; for (const v of layer.values()) L = Math.max(L, v);
    if (reversed) for (const id of ids) layer.set(id, L - layer.get(id));
    // 3. dummy nodes for long edges
    const vnodes = new Map(); // id → {id, real, w, h, layer, lines, shape}
    const hasLoop = new Set(); for (const e of edges) if (e.rev) { hasLoop.add(e.from); hasLoop.add(e.to); }
    for (const id of ids) {
      const n = g.nodes.get(id); const sz = nodeSize(n);
      let w = sz.w, h = sz.h;
      if (horizontal && hasLoop.has(id) && h < 5) h = 5; // room for an offset port beside the main one
      vnodes.set(id, { id, real: true, w, h, layer: layer.get(id), lines: labelLines(n), shape: n.shape, node: n });
    }
    const segs = []; // {from, to, edge, first, last}
    let dummyN = 0;
    for (const e of edges) {
      let a = src(e), b = dst(e);
      let la = layer.get(a), lb = layer.get(b);
      if (la > lb) { const t = a; a = b; b = t; const tl = la; la = lb; lb = tl; e.flip = true; } // after BT/RL reversal
      const chain = [a];
      for (let l = la + 1; l < lb; l++) { const d = "__d" + dummyN++; vnodes.set(d, { id: d, real: false, w: 1, h: 1, layer: l, rev: e.rev }); chain.push(d); }
      chain.push(b);
      for (let i = 0; i + 1 < chain.length; i++) segs.push({ from: chain[i], to: chain[i + 1], edge: e, first: i === 0, last: i === chain.length - 2 });
    }
    // 4. ordering: BFS initial, barycenter sweeps
    const layers = [];
    for (let l = 0; l <= L; l++) layers.push([]);
    for (const v of vnodes.values()) layers[v.layer].push(v.id);
    const nbUp = new Map(), nbDown = new Map();
    for (const v of vnodes.keys()) { nbUp.set(v, []); nbDown.set(v, []); }
    for (const s of segs) { nbDown.get(s.from).push(s.to); nbUp.get(s.to).push(s.from); }
    for (let l = 0; l <= L; l++) layers[l].sort((a, b) => (idx.has(a) ? idx.get(a) : 1e6) - (idx.has(b) ? idx.get(b) : 1e6));
    const pos = new Map();
    const setPos = () => { for (const row of layers) row.forEach((id, i) => pos.set(id, i)); };
    setPos();
    const sweep = (l, nb) => {
      const row = layers[l];
      const bary = new Map();
      for (const id of row) { const ns = nb.get(id); const v = vnodes.get(id); bary.set(id, (ns.length ? ns.reduce((s, n) => s + pos.get(n), 0) / ns.length : pos.get(id)) + (!v.real && v.rev ? 0.6 : 0)); }
      row.sort((a, b) => bary.get(a) - bary.get(b) || pos.get(a) - pos.get(b));
      row.forEach((id, i) => pos.set(id, i));
    };
    for (let it = 0; it < 4; it++) {
      for (let l = 1; l <= L; l++) sweep(l, nbUp);
      for (let l = L - 1; l >= 0; l--) sweep(l, nbDown);
    }
    // 5. coordinates along the breadth axis (v)
    const breadth = (v) => (horizontal ? v.h : v.w);
    const depth = (v) => (horizontal ? v.w : v.h);
    const gap = horizontal ? 1 : 3;
    const center = new Map();
    const place = (row, targets) => {
      // average of left-greedy and right-greedy placements that both respect separation
      const n = row.length;
      const sizes = row.map((id) => breadth(vnodes.get(id)));
      const left = new Array(n), right = new Array(n);
      for (let i = 0; i < n; i++) { const want = targets[i] - sizes[i] / 2; left[i] = i ? Math.max(want, left[i - 1] + sizes[i - 1] + gap) : want; }
      for (let i = n - 1; i >= 0; i--) { const want = targets[i] - sizes[i] / 2; right[i] = i < n - 1 ? Math.min(want, right[i + 1] - sizes[i] - gap) : want; }
      row.forEach((id, i) => center.set(id, (left[i] + right[i]) / 2 + sizes[i] / 2));
    };
    for (const row of layers) place(row, row.map((id, i) => i * 8)); // initial
    const align = (l, nb) => {
      const row = layers[l];
      place(row, row.map((id) => { const ns = nb.get(id); return ns.length ? ns.reduce((s, n) => s + center.get(n), 0) / ns.length : center.get(id); }));
    };
    for (let it = 0; it < 3; it++) {
      for (let l = 1; l <= L; l++) align(l, nbUp);
      for (let l = L - 1; l >= 0; l--) align(l, nbDown);
    }
    // cluster subgraph members within each layer (adjacent, ordered by the group's mean position)
    const groupOf = (id) => (g.groupOf && g.groupOf.get(id)) || null;
    if (hasGroups) {
      for (const row of layers) {
        const mean = new Map();
        for (const id of row) { const gr = groupOf(id); if (gr) { if (!mean.has(gr)) mean.set(gr, []); mean.get(gr).push(center.get(id)); } }
        for (const [k2, arr] of mean) mean.set(k2, arr.reduce((a2, b2) => a2 + b2, 0) / arr.length);
        row.sort((a2, b2) => {
          const ga = groupOf(a2), gb = groupOf(b2);
          const ka = ga ? mean.get(ga) : center.get(a2), kb = gb ? mean.get(gb) : center.get(b2);
          return ka - kb || (ga === gb ? center.get(a2) - center.get(b2) : String(ga).localeCompare(String(gb)));
        });
        row.forEach((id, i) => pos.set(id, i));
      }
    }
    // snap to integers and re-enforce separation (extra gap where a container border will run)
    for (const row of layers) {
      let prevEnd = -Infinity, prevGroup = null;
      for (const id of row) {
        const v = vnodes.get(id);
        const gr = groupOf(id);
        const extra = hasGroups && v.real && gr !== prevGroup && (gr || prevGroup) ? 3 : 0;
        let start = Math.round(center.get(id) - breadth(v) / 2);
        if (start < prevEnd + gap + extra) start = prevEnd + gap + extra;
        v.v0 = start; prevEnd = start + breadth(v) - 1;
        if (v.real) prevGroup = gr;
      }
    }
    let minV = Infinity; for (const v of vnodes.values()) minV = Math.min(minV, v.v0);
    for (const v of vnodes.values()) v.v0 -= minV;
    // 6. layer bands and channel tracks along the depth axis (u)
    const bandDepth = layers.map((row) => row.reduce((m, id) => Math.max(m, depth(vnodes.get(id))), 1));
    const portV = (id, seg) => {
      const v = vnodes.get(id);
      if (!v.real) return v.v0;
      const b = breadth(v);
      let off = 0;
      if (seg && seg.edge.rev) off = b >= 7 ? 2 : b >= 5 ? 1 : 0; // loop-back edges land beside the main port
      return v.v0 + Math.floor(b / 2) + off;
    };
    for (const sg of segs) { sg.va = portV(sg.from, sg); sg.vb = portV(sg.to, sg); }
    const tracks = []; // per gap: number of horizontal tracks
    const labelRoom = [], turnLabel = [];
    for (let l = 0; l < L; l++) {
      const here = segs.filter((s) => vnodes.get(s.from).layer === l);
      const need = here.filter((s) => s.va !== s.vb).map((s) => ({ s, a: Math.min(s.va, s.vb), b: Math.max(s.va, s.vb) }));
      need.sort((p, q) => p.a - q.a || p.b - q.b);
      const rows = []; // each: array of need items
      const conflict = (i, j) => {
        const lo = Math.max(i.a, j.a), hi = Math.min(i.b, j.b);
        if (lo > hi) return false;            // disjoint (adjacent cells are fine: distinct corner glyphs)
        if (lo === hi) {                      // touching at one cell: allowed when it is the same port of the same node
          const p = lo;
          const sameSrc = i.s.va === p && j.s.va === p && i.s.from === j.s.from;
          const sameDst = i.s.vb === p && j.s.vb === p && i.s.to === j.s.to;
          if (sameSrc || sameDst) return false;
        }
        return true;
      };
      for (const it of need) {
        let t = 0;
        for (; t < rows.length; t++) if (rows[t].every((o) => !conflict(it, o))) break;
        if (t === rows.length) rows.push([]);
        rows[t].push(it);
        it.s.track = t;
      }
      tracks.push(rows.length);
      let lab = 0, turn = false;
      for (const s of here) if (s.first && s.edge.label) { lab = Math.max(lab, strWidth(s.edge.label.split("\n")[0])); if (s.va !== s.vb) turn = true; }
      labelRoom.push(lab); turnLabel.push(turn);
    }
    const bandU = [], gapU = [];
    let u = 0;
    for (let l = 0; l <= L; l++) {
      bandU.push(u); u += bandDepth[l];
      if (l < L) {
        let gapSize = tracks[l] > 0 ? tracks[l] + 2 + (turnLabel[l] && !horizontal ? 1 : 0) : 1;
        if (horizontal && labelRoom[l]) gapSize = Math.max(gapSize, labelRoom[l] + 2);
        if (!horizontal && labelRoom[l]) gapSize = Math.max(gapSize, 2);
        if (hasGroups) gapSize += 4;
        gapU.push(gapSize); u += gapSize;
      }
    }
    for (const v of vnodes.values()) { v.u0 = bandU[v.layer]; if (!v.real) { v.uLen = bandDepth[v.layer]; } }
    let totalU = u;
    let totalV = 0; for (const v of vnodes.values()) totalV = Math.max(totalV, v.v0 + breadth(v));
    if (!horizontal) for (const sg of segs) if (sg.first && sg.edge.label) totalV = Math.max(totalV, Math.max(sg.va, sg.vb) + 3 + strWidth(sg.edge.label.split("\n")[0]));
    if (hasGroups) { for (const v of vnodes.values()) { v.u0 += 2; v.v0 += 2; } totalU += 4; totalV += 4; for (const sg of segs) { sg.va += 2; sg.vb += 2; } for (let i2 = 0; i2 < bandU.length; i2++) bandU[i2] += 2; }
    return { dir, horizontal, reversed, vnodes, segs, layers, bandU, bandDepth, gapU, tracks, totalU, totalV, portV, edges, groups: hasGroups ? g.groups : [], groupOf: g.groupOf };
  }

  // ------------------------------------------------------------------ draw
  function draw(lay, opts) {
    opts = opts || {};
    const styleName = opts.style || "single";
    const style = styleOf(styleName);
    const H = lay.horizontal;
    const W = H ? lay.totalU : lay.totalV, Hh = H ? lay.totalV : lay.totalU;
    const pad2 = styleName === "shadow" ? 2 : 1;
    const c = new Canvas(W + pad2, Hh + pad2, style);
    const X = (u, v) => (H ? u : v), Y = (u, v) => (H ? v : u);
    const useColor = !!opts.color;
    const nodeColor = new Map();
    if (useColor) { let ci = 0; for (const v of lay.vnodes.values()) if (v.real) nodeColor.set(v.id, c.colorFor(hue(ci++))); }
    // subgraph containers first (nodes and edges draw over them)
    for (const grp of lay.groups || []) {
      const mem = grp.members.map((id) => lay.vnodes.get(id)).filter(Boolean);
      if (!mem.length) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const v of mem) {
        const x = X(v.u0, v.v0), y = Y(v.u0, v.v0);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + v.w - 1); y1 = Math.max(y1, y + v.h - 1);
      }
      x0 -= 2; y0 -= 1; x1 += 2; y1 += 1;
      c.hline(x0, x1, y0, 1); c.hline(x0, x1, y1, 1); c.vline(x0, y0, y1, 1); c.vline(x1, y0, y1, 1);
      if (grp.title) c.text(x0 + 2, y0, " " + grp.title + " ");
    }
    // nodes
    for (const v of lay.vnodes.values()) {
      if (!v.real) continue;
      if (useColor) c.setColor(nodeColor.get(v.id));
      const x = X(v.u0, v.v0), y = Y(v.u0, v.v0);
      c.box(x, y, v.w, v.h, v.shape === "diamond" ? "diamond" : v.shape === "round" ? "round" : v.shape === "stadium" ? "stadium" : "rect");
      const inner = v.w - (v.shape === "diamond" ? 4 : 2);
      if (!useColor) c.setColor(0);
      const top = y + 1 + Math.max(0, Math.floor((v.h - 2 - v.lines.length) / 2));
      v.lines.forEach((ln, i) => {
        const tw = strWidth(ln);
        const off = (v.shape === "diamond" ? 2 : 1) + Math.max(0, Math.floor((inner - tw) / 2));
        c.text(x + off, top + i, ln);
      });
    }
    if (useColor) c.setColor(0);
    // edges: along-axis lines via seg(u0,v0,u1,v1)
    const lineU = (vv, ua, ub, variant) => { if (H) c.hline(ua, ub, vv, variant); else c.vline(vv, ua, ub, variant); };
    const lineV = (uu, va, vb, variant) => { if (H) c.vline(uu, va, vb, variant); else c.hline(va, vb, uu, variant); };
    const variantOf = (e) => (e.variant === "dotted" ? 1 : e.variant === "thick" ? 2 : 0);
    // dummy pass-throughs
    for (const v of lay.vnodes.values()) if (!v.real) {
      const e = lay.segs.find((s) => s.from === v.id || s.to === v.id);
      lineU(v.v0, v.u0, v.u0 + lay.bandDepth[v.layer] - 1, e ? variantOf(e.edge) : 0);
    }
    const labelsPending = [];
    for (const s of lay.segs) {
      const a = lay.vnodes.get(s.from), b = lay.vnodes.get(s.to);
      if (useColor) { const srcReal = s.edge.rev ^ !!s.edge.flip ? s.edge.to : s.edge.from; c.setColor(nodeColor.get(s.edge.from) || nodeColor.get(srcReal) || 0); }
      const l = a.layer;
      const uStart = a.real ? a.u0 + (H ? a.w : a.h) : a.u0 + lay.bandDepth[l]; // first cell after the source
      const uEnd = b.u0 - 1;                                                     // last cell before the target
      const va = s.va, vb = s.vb;
      const variant = variantOf(s.edge);
      const e = s.edge;
      // which end carries the arrowhead? e.headEnd → at dst (e.to); e.headStart → at e.from. After layout flips, map to this segment's ends.
      const segTopIsSource = !(e.rev ^ !!e.flip); // the segment's "from" (upper) is the edge's original source?
      const headAtBottom = s.last && (segTopIsSource ? e.headEnd : e.headStart);
      const headAtTop = s.first && (segTopIsSource ? e.headStart : e.headEnd);
      if (va === vb) {
        lineU(va, uStart, uEnd, variant);
      } else {
        const t = uStart + 1 + (s.track || 0);
        lineU(va, uStart, t, variant);
        lineV(t, va, vb, variant);
        lineU(vb, t, uEnd, variant);
      }
      if (headAtBottom) c.arrow(X(uEnd, vb), Y(uEnd, vb), H ? "right" : "down");
      if (headAtTop) c.arrow(X(uStart, va), Y(uStart, va), H ? "left" : "up");
      if (s.first && e.label) labelsPending.push({ s, uStart, uEnd, va, vb, t: va === vb ? null : uStart + 1 + (s.track || 0) });
    }
    if (useColor) c.setColor(0);
    // labels: beside the first stub (TB) / above the stub (LR); fall back to the other side
    for (const p of labelsPending) {
      const text = p.s.edge.label.split("\n")[0];
      const tw = strWidth(text);
      const tries = [];
      if (H) {
        const u0 = p.uStart + 1;
        tries.push([X(u0, p.va - 1), Y(u0, p.va - 1)], [X(u0, p.va + 1), Y(u0, p.va + 1)], [X(p.uStart, p.va - 1), Y(p.uStart, p.va - 1)]);
      } else {
        if (p.t == null) { // straight edge: stagger outward beside either end so two-way pairs never collide
          for (const k of [0, 3, 6]) tries.push([X(p.uStart, p.va + 2 + k), Y(p.uStart, p.va + 2 + k)], [X(p.uEnd, p.vb + 2 + k), Y(p.uEnd, p.vb + 2 + k)]);
          tries.push([X(p.uStart, p.va - 1 - tw), Y(p.uStart, p.va - 1 - tw)], [X(p.uEnd, p.vb - 1 - tw), Y(p.uEnd, p.vb - 1 - tw)]);
        } else { // turning edge: beside the segment that descends to the target, just after the turn
          const u1 = Math.min(p.t + 1, p.uEnd);
          tries.push([X(u1, p.vb + 2), Y(u1, p.vb + 2)], [X(u1, p.vb - 1 - tw), Y(u1, p.vb - 1 - tw)], [X(p.uStart, p.va + 2), Y(p.uStart, p.va + 2)]);
        }
      }
      if (useColor) c.setColor(nodeColor.get(p.s.edge.from) || 0);
      let placed = false;
      for (const [x, y] of tries) { if (c.isEmpty(x, y, tw)) { c.text(x, y, text); placed = true; break; } }
      if (!placed) { const [x, y] = tries[0]; c.text(Math.max(0, x), Math.max(0, y), text); }
    }
    c.setColor(0);
    // drop shadows: ▒ into still-empty cells right+below each node (drawn last so nothing is covered)
    if (styleName === "shadow") {
      for (const v of lay.vnodes.values()) {
        if (!v.real) continue;
        const x = X(v.u0, v.v0), y = Y(v.u0, v.v0);
        if (useColor) c.setColor(nodeColor.get(v.id));
        for (let yy = y + 1; yy <= y + v.h; yy++) c.putIfEmpty(x + v.w, yy, "▒");
        let free = true;
        for (let xx = x + 1; xx <= x + v.w && free; xx++) { const k2 = (y + v.h) * c.w + xx; if (!c.inside(xx, y + v.h) || c.chars[k2] != null || c.bits[k2]) free = false; }
        if (free) for (let xx = x + 1; xx <= x + v.w; xx++) c.putIfEmpty(xx, y + v.h, "▒");
      }
      c.setColor(0);
    }
    let out = c.render(opts);
    // sketch wobble: seeded hand-drawn jitter on horizontal runs (widths untouched)
    if (styleName === "sketch") {
      const rnd = (function () { let a2 = 77; return function () { a2 = (a2 * 1103515245 + 12345) & 0x7fffffff; return a2 / 0x7fffffff; }; })();
      out = out.split("\n").map((l) => Array.from(l).map((ch) => (ch === "-" && rnd() < 0.18 ? "~" : ch)).join("")).join("\n");
    }
    return out;
  }

  function render(text, opts) {
    opts = opts || {};
    const g = typeof text === "string" ? parse(text) : text;
    if (!g.nodes.size) throw new Error("no nodes found — use mermaid flowchart syntax (A[Start] --> B{Decide?}) or lines like `start -> decide`");
    const lay = layout(g, opts);
    lay.groups = g.groups || []; lay.groupOf = g.groupOf;
    let out = draw(lay, opts);
    if (g.title && opts.title !== false) out = g.title + "\n\n" + out;
    return out;
  }

  // ------------------------------------------------------------------ table
  function parseTable(input) {
    if (Array.isArray(input)) {
      if (input.length && !Array.isArray(input[0]) && typeof input[0] === "object") {
        const keys = []; for (const r of input) for (const k of Object.keys(r)) if (keys.indexOf(k) < 0) keys.push(k);
        return { rows: [keys].concat(input.map((r) => keys.map((k) => (r[k] == null ? "" : String(r[k]))))), header: true };
      }
      return { rows: input.map((r) => r.map((c) => (c == null ? "" : String(c)))), header: true };
    }
    const text = String(input).replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
    const lines = text.split("\n").filter((l) => l.trim());
    if (!lines.length) return { rows: [], header: false };
    if (text.trim()[0] === "[" || text.trim()[0] === "{") { try { const j = JSON.parse(text); return parseTable(Array.isArray(j) ? j : [j]); } catch (e) { /* fall through */ } }
    // markdown
    if (lines.every((l) => /^\s*\|.*\|\s*$/.test(l)) || (lines.length > 1 && /^\s*\|?\s*:?-+/.test(lines[1]))) {
      const rows = [], aligns = [];
      let header = false;
      lines.forEach((l, i) => {
        const cells = l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        if (i === 1 && cells.some((c) => /^:?-+:?$/.test(c)) && cells.every((c) => /^:?-+:?$/.test(c) || c === "")) { header = true; cells.forEach((c) => aligns.push(/^:-+:$/.test(c) ? "center" : /-+:$/.test(c) ? "right" : "left")); return; }
        rows.push(cells);
      });
      return { rows, header, aligns };
    }
    // CSV / TSV
    const delim = lines[0].indexOf("\t") >= 0 ? "\t" : lines[0].indexOf(",") >= 0 ? "," : /\s{2,}/.test(lines[0]) ? "  " : ",";
    const rows = lines.map((l) => {
      if (delim === "  ") return l.trim().split(/\s{2,}/);
      const cells = []; let cur = "", q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"') q = true;
        else if (ch === delim) { cells.push(cur); cur = ""; }
        else cur += ch;
      }
      cells.push(cur);
      return cells.map((c) => c.trim());
    });
    return { rows, header: true };
  }
  function wrapCell(s, maxw) {
    if (!maxw || maxw < 1) return String(s).split("\n");
    const out = [];
    for (const para of String(s).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        if (!word) continue;
        if (!line) { line = word; }
        else if (strWidth(line) + 1 + strWidth(word) <= maxw) line += " " + word;
        else { out.push(line); line = word; }
        while (strWidth(line) > maxw) { // hard break long words
          let cut = "", i = 0; for (const ch of line) { if (strWidth(cut + ch) > maxw) break; cut += ch; i++; }
          out.push(cut); line = Array.from(line).slice(i).join("");
        }
      }
      out.push(line);
    }
    return out.length ? out : [""];
  }
  /* table(input, opts): input = markdown | csv/tsv | JSON | array; opts: style (single|double|rounded|heavy|ascii|markdown|minimal|github),
     header (bool), align ("auto" numbers right | "left" | array), maxWidth (per cell wrap), padding (default 1), title */
  function table(input, opts) {
    opts = opts || {};
    const t = parseTable(input);
    let rows = t.rows.map((r) => r.slice());
    if (!rows.length) return "";
    const ncol = rows.reduce((m, r) => Math.max(m, r.length), 0);
    for (const r of rows) while (r.length < ncol) r.push("");
    const header = opts.header != null ? !!opts.header : t.header;
    const styleName = opts.style || "single";
    const pad = opts.padding == null ? 1 : opts.padding | 0;
    const maxw = opts.maxWidth | 0;
    const cells = rows.map((r) => r.map((cell) => wrapCell(cell, maxw)));
    const widths = new Array(ncol).fill(0);
    cells.forEach((r) => r.forEach((lines, j) => { for (const l of lines) widths[j] = Math.max(widths[j], strWidth(l)); }));
    const isNum = (s) => /^\s*[-+$€£]?\d[\d,._ ]*%?\s*$/.test(s) || /^\s*[-+]?\d*\.\d+%?\s*$/.test(s);
    const aligns = new Array(ncol).fill(0).map((_, j) => {
      if (Array.isArray(opts.align)) return opts.align[j] || "left";
      if (opts.align && opts.align !== "auto") return opts.align;
      if (t.aligns && t.aligns[j]) return t.aligns[j];
      const body = rows.slice(header ? 1 : 0).map((r) => r[j]).filter((s) => s.trim());
      return body.length && body.every(isNum) ? "right" : "left";
    });
    if (styleName === "markdown" || styleName === "github") {
      const line = (r) => "| " + r.map((lines, j) => padEnd(lines.join(" "), widths[j], aligns[j])).join(" | ") + " |";
      const out = [];
      cells.forEach((r, i) => {
        out.push(line(r));
        if (i === 0 && header) out.push("|" + widths.map((w, j) => (aligns[j] === "right" ? "-".repeat(w + 1) + ":" : aligns[j] === "center" ? ":" + "-".repeat(w) + ":" : "-".repeat(w + 2))).join("|") + "|");
      });
      return out.join("\n");
    }
    const s = styleOf(styleName === "minimal" ? "single" : styleName);
    const P = " ".repeat(pad);
    const rowLines = (r) => {
      const hgt = r.reduce((m, lines) => Math.max(m, lines.length), 1);
      const out = [];
      for (let k = 0; k < hgt; k++) {
        const parts = r.map((lines, j) => P + padEnd(lines[k] == null ? "" : lines[k], widths[j], aligns[j]) + P);
        out.push(styleName === "minimal" ? parts.join(" ").replace(/\s+$/, "") : s.v + parts.join(s.v) + s.v);
      }
      return out;
    };
    const rule = (l, m, r) => l + widths.map((w) => s.h.repeat(w + 2 * pad)).join(m) + r;
    const out = [];
    if (styleName === "minimal") {
      cells.forEach((r, i) => { out.push(...rowLines(r)); if (i === 0 && header) out.push(widths.map((w) => s.h.repeat(w + 2 * pad)).join(" ")); });
    } else {
      if (opts.title) {
        const total = widths.reduce((a, w) => a + w + 2 * pad, 0) + ncol - 1;
        out.push(s.tl + s.h.repeat(total) + s.tr);
        out.push(s.v + padEnd(" " + opts.title, total, "left") + s.v);
        out.push(s.lt + widths.map((w) => s.h.repeat(w + 2 * pad)).join(s.tt) + s.rt);
      } else out.push(rule(s.tl, s.tt, s.tr));
      cells.forEach((r, i) => {
        out.push(...rowLines(r));
        if (i === 0 && header && cells.length > 1) out.push(rule(s.lt, s.x, s.rt));
        else if (opts.rules && i < cells.length - 1) out.push(rule(s.lt, s.x, s.rt));
      });
      out.push(rule(s.bl, s.bt, s.br));
    }
    return out.join("\n");
  }

  // ------------------------------------------------------------------ tree
  /* tree(input, opts): input = indented text (spaces/tabs, optional "- " bullets) | JSON object/array | {name, children}
     opts: style (single|ascii|rounded|heavy|double), root (label) */
  function parseTree(input) {
    if (input && typeof input === "object" && !Array.isArray(input) && (input.name != null || input.label != null) && Array.isArray(input.children)) return input;
    if (typeof input === "string") {
      const t = input.trim();
      if (t[0] === "{" || t[0] === "[") { try { return fromJson(JSON.parse(t), null); } catch (e) { /* text */ } }
      return fromIndented(input);
    }
    return fromJson(input, null);
  }
  function fromJson(v, name) {
    const node = { name: name == null ? "" : String(name), children: [] };
    if (Array.isArray(v)) v.forEach((x, i) => node.children.push(fromJson(x, typeof x === "object" && x !== null ? i : x)));
    else if (v && typeof v === "object") for (const k of Object.keys(v)) { const ch = v[k]; if (ch && typeof ch === "object") node.children.push(fromJson(ch, k)); else node.children.push({ name: k + (ch === null || ch === undefined || ch === true ? "" : ": " + String(ch)), children: [] }); }
    if (name == null && node.children.length === 1 && !Array.isArray(v) && v && typeof v === "object") return node.children[0];
    return node;
  }
  function fromIndented(text) {
    const root = { name: "", children: [], depth: -1 };
    const stack = [root];
    for (const raw of String(text).replace(/\r\n?/g, "\n").split("\n")) {
      if (!raw.trim()) continue;
      const m = /^(\s*)(?:[-*+•]\s+)?(.*)$/.exec(raw.replace(/\t/g, "  "));
      const depth = m[1].length, name = m[2].trim();
      const node = { name, children: [], depth };
      while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    }
    if (root.children.length === 1) return root.children[0];
    return root;
  }
  function tree(input, opts) {
    opts = opts || {};
    const s = styleOf(opts.style || "single");
    const root = parseTree(input);
    const out = [];
    const rootName = opts.root != null ? opts.root : root.name;
    const isAscii = s === STYLES.ascii;
    const T = isAscii ? "|-- " : s.lt + s.h + s.h + " ", Lc = isAscii ? "`-- " : s.bl + s.h + s.h + " ", V = isAscii ? "|   " : s.v + "   ", E = "    ";
    if (rootName !== "" || !root.children.length || root.children.length > 1) out.push(rootName || ".");
    const walk = (node, prefix) => {
      node.children.forEach((ch, i) => {
        const last = i === node.children.length - 1;
        out.push(prefix + (last ? Lc : T) + ch.name);
        walk(ch, prefix + (last ? E : V));
      });
    };
    walk(root, "");
    return out.join("\n");
  }

  // ------------------------------------------------------------------ box
  /* box(text, opts): style, padding (n or [v,h]), title, align (left|center|right), width (min inner width), shape (rect|round|stadium|diamond), margin */
  function box(text, opts) {
    opts = opts || {};
    const s = styleOf(opts.style || "single");
    const lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
    const pv = Array.isArray(opts.padding) ? opts.padding[0] | 0 : 0, ph = Array.isArray(opts.padding) ? opts.padding[1] | 0 : (opts.padding == null ? 1 : opts.padding | 0);
    const inner = Math.max(lines.reduce((m, l) => Math.max(m, strWidth(l)), 0), opts.width | 0, opts.title ? strWidth(opts.title) + 2 : 0);
    const w = inner + 2 * ph + 2, h = lines.length + 2 * pv + 2;
    const c = new Canvas(w, h, s);
    c.box(0, 0, w, h, opts.shape || "rect");
    if (opts.title) c.text(2, 0, " " + opts.title + " ");
    lines.forEach((l, i) => {
      const off = ph + 1 + (opts.align === "center" ? Math.floor((inner - strWidth(l)) / 2) : opts.align === "right" ? inner - strWidth(l) : 0);
      c.text(off, pv + 1 + i, l);
    });
    let out = c.render();
    if (opts.margin) out = out.split("\n").map((l) => " ".repeat(opts.margin | 0) + l).join("\n");
    return out;
  }

  return { STYLES, Canvas, parse, layout, draw, render, table, parseTable, tree, parseTree, box, strWidth, charWidth, padEnd, wrapCell };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Diagram;
