/* ditherlab — more diagrams as text: sequence diagrams (Mermaid subset), timelines,
   mindmaps (mirrored horizontal trees), and bar/column/spark charts with sub-cell
   block precision. Builds on diagram.js's canvas and widths. Zero deps, Node+browser. */
const TextViz = (() => {
  "use strict";
  const D = typeof require === "function" ? require("./diagram.js") : (typeof Diagram !== "undefined" ? Diagram : null);
  const W = D.strWidth, pad = D.padEnd;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---------------------------------------------------------------- sequence
  /* Subset: participant/actor X [as Label], A->>B: msg, -->> dashed, -> open head, -x lost,
     -) async, self messages, activate/deactivate (or +/- suffix), Note over A[,B]: / left of / right of,
     loop/opt/alt/else/par/and/critical/break blocks, autonumber, title. */
  function parseSeq(text) {
    const seq = { participants: [], byId: new Map(), stmts: [], autonumber: false, title: "" };
    const part = (id, label, actor) => {
      if (!seq.byId.has(id)) { const p = { id, label: label || id, actor: !!actor }; seq.byId.set(id, p); seq.participants.push(p); }
      else if (label) seq.byId.get(id).label = label;
      return seq.byId.get(id);
    };
    const blocks = [{ stmts: seq.stmts }];
    const top = () => blocks[blocks.length - 1];
    for (let raw of String(text).replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.replace(/%%.*$/, "").trim();
      if (!line || /^sequencediagram$/i.test(line)) continue;
      let m;
      if ((m = /^title[:\s]\s*(.*)$/i.exec(line))) { seq.title = m[1].trim(); continue; }
      if (/^autonumber\b/i.test(line)) { seq.autonumber = true; continue; }
      if ((m = /^(participant|actor)\s+(\S+?)(?:\s+as\s+(.+))?$/i.exec(line))) { part(m[2], m[3] && m[3].trim(), /^actor$/i.test(m[1])); continue; }
      if ((m = /^note\s+(over|left of|right of)\s+([^:]+):\s*(.*)$/i.exec(line))) {
        const targets = m[2].split(",").map((s) => part(s.trim()).id);
        top().stmts.push({ type: "note", pos: m[1].toLowerCase(), targets, text: m[3].trim() });
        continue;
      }
      if ((m = /^(loop|opt|par|critical|break|rect)\s*(.*)$/i.exec(line))) { const b = { type: "block", kind: m[1].toLowerCase(), branches: [{ label: m[2].trim(), stmts: [] }] }; top().stmts.push(b); blocks.push({ block: b, stmts: b.branches[0].stmts }); continue; }
      if ((m = /^alt\s*(.*)$/i.exec(line))) { const b = { type: "block", kind: "alt", branches: [{ label: m[1].trim(), stmts: [] }] }; top().stmts.push(b); blocks.push({ block: b, stmts: b.branches[0].stmts }); continue; }
      if ((m = /^(else|and|option)\s*(.*)$/i.exec(line))) { const t = top(); if (t.block) { const br = { label: m[2].trim(), stmts: [] }; t.block.branches.push(br); t.stmts = br.stmts; } continue; }
      if (/^end$/i.test(line)) { if (blocks.length > 1) blocks.pop(); continue; }
      if ((m = /^(activate|deactivate)\s+(\S+)$/i.exec(line))) { top().stmts.push({ type: m[1].toLowerCase(), id: part(m[2]).id }); continue; }
      if ((m = /^(\S+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-])?\s*(\S+?)\s*:\s*(.*)$/.exec(line))) {
        const from = part(m[1]).id, to = part(m[4]).id;
        const tok = m[2];
        top().stmts.push({ type: "msg", from, to, text: m[5].trim(), dashed: tok.startsWith("--"), head: /x$/.test(tok) ? "x" : /\)$/.test(tok) ? "async" : tok.endsWith(">>") ? "fill" : "open", act: m[3] || null });
        continue;
      }
    }
    if (!seq.participants.length) throw new Error("no participants found — write mermaid sequence lines like: A->>B: hello");
    return seq;
  }

  function renderSeq(input, opts) {
    opts = opts || {};
    const seq = typeof input === "string" ? parseSeq(input) : input;
    const s = D.STYLES[opts.style === "sketch" || opts.style === "shadow" ? "single" : opts.style] || D.STYLES[opts.style] || D.STYLES.single;
    const ascii = s === D.STYLES.ascii;
    const P = seq.participants, n = P.length;
    const col = new Map(P.map((p, i) => [p.id, i]));
    let num = 0;
    // flatten with depth for sizing, and count numbering
    const flat = [];
    const walk = (stmts, depth) => { for (const st of stmts) { if (st.type === "block") { flat.push({ st, depth, open: true }); st.branches.forEach((br, bi) => { if (bi > 0) flat.push({ st, depth, divider: br }); br.stmts.forEach(() => {}); walk(br.stmts, depth + 1); }); flat.push({ st, depth, close: true }); } else flat.push({ st, depth }); } };
    walk(seq.stmts, 0);
    const label = (st) => (seq.autonumber && st.type === "msg" ? (++num) + ". " + st.text : st.text);
    // x centers: honour pairwise label widths
    num = 0;
    const need = Array.from({ length: n - 1 }, () => 14);
    const boxW = P.map((p) => (W(p.label) + 4) | 1); // odd width → exact centre
    for (let i = 0; i < n - 1; i++) need[i] = Math.max(need[i], Math.ceil((boxW[i] + boxW[i + 1]) / 2) + 2);
    for (const f of flat) {
      const st = f.st;
      if (st.type === "msg") {
        const a = col.get(st.from), b = col.get(st.to);
        const w = W(label(st)) + 4 + f.depth * 2;
        if (a === b) { if (a < n - 1) need[a] = Math.max(need[a], w + 8); }
        else { const lo = Math.min(a, b), hi = Math.max(a, b), span = hi - lo; for (let i = lo; i < hi; i++) need[i] = Math.max(need[i], Math.ceil(w / span) + 2); }
      } else if (st.type === "note") {
        const cols = st.targets.map((t) => col.get(t));
        const w = W(st.text) + 6;
        if (st.pos === "over" && cols.length > 1) { const lo = Math.min.apply(null, cols), hi = Math.max.apply(null, cols); for (let i = lo; i < hi; i++) need[i] = Math.max(need[i], Math.ceil(w / (hi - lo))); }
        else { const c = st.pos === "left of" ? cols[0] - 1 : cols[0]; if (c >= 0 && c < n - 1) need[c] = Math.max(need[c], w + 2); }
      }
    }
    num = 0;
    const X = [Math.ceil(boxW[0] / 2) + 1];
    for (let i = 1; i < n; i++) X.push(X[i - 1] + need[i - 1]);
    // height: header 3 + rows
    const rows = (stmts) => stmts.reduce((h, st) => {
      if (st.type === "msg") return h + (st.from === st.to ? 4 : 3);
      if (st.type === "note") return h + 4;
      if (st.type === "activate" || st.type === "deactivate") return h;
      if (st.type === "block") return h + st.branches.reduce((a, br) => a + rows(br.stmts), 0) + st.branches.length + 2;
      return h;
    }, 0);
    const H = 3 + 1 + rows(seq.stmts) + 2;
    const Wd = X[n - 1] + Math.ceil(boxW[n - 1] / 2) + 2;
    const c = new D.Canvas(Wd, H, opts.style === "sketch" || opts.style === "shadow" ? "single" : opts.style || "single");
    // headers
    P.forEach((p, i) => {
      const bw = boxW[i], x0 = X[i] - (bw >> 1);
      c.box(x0, 0, bw, 3, "rect");
      c.text(x0 + 1 + Math.max(1, Math.floor((bw - 2 - W(p.label)) / 2)), 1, p.label);
      if (p.actor) c.put(X[i], 0, "☺");
    });
    // lifelines
    const active = new Map(P.map((p) => [p.id, 0]));
    const lifelines = [];
    for (let i = 0; i < n; i++) lifelines.push({ x: X[i] });
    let y = 4;
    const drawLife = (yy) => { for (let i = 0; i < n; i++) { const id = P[i].id; c.or(X[i], yy, 1 | 4, active.get(id) > 0 ? 2 : 0); } };
    const arrowHead = (dir, head) => {
      if (head === "x") return ascii ? "x" : "✕";
      if (head === "async") return ascii ? ")" : "»";
      if (head === "open") return dir > 0 ? ">" : "<";
      return dir > 0 ? (ascii ? ">" : "▶") : (ascii ? "<" : "◀");
    };
    const emit = (stmts, depth) => {
      for (const st of stmts) {
        if (st.type === "activate") { active.set(st.id, active.get(st.id) + 1); continue; }
        if (st.type === "deactivate") { active.set(st.id, Math.max(0, active.get(st.id) - 1)); continue; }
        if (st.type === "msg") {
          if (st.act === "+") active.set(st.to, active.get(st.to) + 1);
          const a = X[col.get(st.from)], b = X[col.get(st.to)];
          const txt = label(st);
          if (st.from === st.to) {
            drawLife(y); c.text(a + 8, y, txt);
            c.hline(a + 1, a + 5, y + 1, st.dashed ? 1 : 0); c.vline(a + 5, y + 1, y + 2); c.hline(a + 2, a + 5, y + 2, st.dashed ? 1 : 0);
            c.put(a + 1, y + 2, arrowHead(-1, st.head));
            drawLife(y + 1); drawLife(y + 2); drawLife(y + 3);
            y += 4;
          } else {
            const dir = b > a ? 1 : -1, lo = Math.min(a, b), hi = Math.max(a, b);
            drawLife(y);
            c.text(lo + Math.max(1, Math.floor((hi - lo - W(txt)) / 2)), y, txt);
            drawLife(y + 1);
            c.hline(lo + 1, hi - 1, y + 1, st.dashed ? 1 : 0);
            c.put(b - dir, y + 1, arrowHead(dir, st.head));
            drawLife(y + 2);
            y += 3;
          }
          if (st.act === "-") active.set(st.to, Math.max(0, active.get(st.to) - 1));
          continue;
        }
        if (st.type === "note") {
          const cols = st.targets.map((t) => X[col.get(t)]);
          const w = W(st.text) + 4;
          let x0;
          if (st.pos === "left of") x0 = cols[0] - w - 1;
          else if (st.pos === "right of") x0 = cols[0] + 2;
          else x0 = Math.floor((Math.min.apply(null, cols) + Math.max.apply(null, cols)) / 2 - w / 2);
          x0 = clamp(x0, 0, Wd - w - 1);
          drawLife(y); drawLife(y + 1); drawLife(y + 2);
          c.box(x0, y, w, 3, "rect");
          c.text(x0 + 2, y + 1, st.text);
          drawLife(y + 3);
          y += 4;
          continue;
        }
        if (st.type === "block") {
          const x0 = 2, x1 = Wd - 3;
          const yTop = y;
          y += 1;
          st.branches.forEach((br, bi) => {
            if (bi > 0) { drawLife(y); c.hline(x0, x1, y, 1); c.text(x0 + 2, y, " " + (br.label ? "else " + br.label : "else") + " "); y += 1; }
            emit(br.stmts, depth + 1);
          });
          c.hline(x0, x1, yTop, 1); c.hline(x0, x1, y, 1);
          c.vline(x0, yTop, y, 1); c.vline(x1, yTop, y, 1);
          const tag = " " + st.kind + (st.branches[0].label ? " " + st.branches[0].label : "") + " ";
          c.text(x0 + 1, yTop, tag);
          y += 1;
          continue;
        }
      }
    };
    for (let i = 0; i < n; i++) c.or(X[i], 3, 1 | 4);
    emit(seq.stmts, 0);
    drawLife(y);
    let out = c.render();
    if (seq.title && opts.title !== false) out = seq.title + "\n\n" + out;
    return out;
  }

  // ---------------------------------------------------------------- timeline
  /* timeline\n title X\n 2021 : founded : first hire\n 2022 : launch */
  function renderTimeline(text, opts) {
    opts = opts || {};
    const s = D.STYLES[opts.style] || D.STYLES.single;
    const ascii = s === D.STYLES.ascii;
    let title = "";
    const items = [];
    for (const raw of String(text).replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.replace(/%%.*$/, "").trim();
      if (!line || /^timeline$/i.test(line) || /^section\b/i.test(line)) continue;
      const m = /^title[:\s]\s*(.*)$/i.exec(line);
      if (m) { title = m[1].trim(); continue; }
      const parts = line.split(":").map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) items.push({ period: parts[0], events: parts.slice(1) });
      else if (parts.length === 1 && items.length) items[items.length - 1].events.push(parts[0]);
    }
    if (!items.length) throw new Error("no timeline entries — write lines like: 2021 : founded");
    const pw = items.reduce((m2, it) => Math.max(m2, W(it.period)), 0);
    const spine = pw + 3;
    const out = [];
    const dot = ascii ? "*" : "●", v = ascii ? "|" : s.v, h = ascii ? "-" : s.h;
    items.forEach((it, i) => {
      it.events.forEach((ev, j) => {
        if (j === 0) out.push(pad(it.period, pw, "right") + " " + h + dot + " " + ev);
        else out.push(" ".repeat(pw + 1) + " " + v + "  " + ev);
      });
      if (i < items.length - 1) out.push(" ".repeat(pw + 2) + v);
    });
    let res = out.join("\n");
    if (title) res = title + "\n" + (ascii ? "=" : "═").repeat(W(title)) + "\n" + res;
    return res;
  }

  // ---------------------------------------------------------------- mindmap (mirrored horizontal tree)
  function parseMind(text) {
    const lines = String(text).replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() && !/^mindmap\s*$/i.test(l.trim()) && !/^%%/.test(l.trim()));
    const clean = (s) => { const m = /^(?:root)?\s*(?:\(\(|\[|\(|\)\)|\]|\))*\s*(.*?)\s*(?:\)\)|\]|\))*$/.exec(s.trim()); let t = s.trim().replace(/^root\s*/i, ""); t = t.replace(/^\(\((.*)\)\)$/, "$1").replace(/^\[(.*)\]$/, "$1").replace(/^\((.*)\)$/, "$1"); return t.trim(); };
    const root = { name: "", children: [], depth: -1 };
    const stack = [root];
    for (const raw of lines) {
      const m = /^(\s*)(.*)$/.exec(raw.replace(/\t/g, "  "));
      const depth = m[1].length, name = clean(m[2]);
      if (!name) continue;
      const node = { name, children: [], depth };
      while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    }
    return root.children.length === 1 ? root.children[0] : { name: root.children.length ? "·" : "", children: root.children };
  }
  // Render one side as a horizontal tree; returns { lines, anchor } (anchor = row of the join point).
  // Render one side as a horizontal tree. side=+1 grows right (connector prefix),
  // side=-1 grows left (connector suffix, mirrored corners). Returns { lines, anchor }.
  function hTree(node, s, side) {
    const kids = node.children || [];
    const name = node.name ? " " + node.name + " " : "";
    if (!kids.length) return { lines: [name], anchor: 0 };
    const blocks = kids.map((k) => hTree(k, s, side));
    const lines = [], anchors = [];
    if (side < 0) { // right-align every child block to its own width so suffixes line up
      for (const b of blocks) {
        const w = b.lines.reduce((m, l) => Math.max(m, W(l)), 0);
        anchors.push(lines.length + b.anchor);
        for (const l of b.lines) lines.push(" ".repeat(w - W(l)) + l);
      }
      const bw = lines.reduce((m, l) => Math.max(m, W(l)), 0);
      for (let i = 0; i < lines.length; i++) lines[i] = " ".repeat(bw - W(lines[i])) + lines[i];
    } else {
      for (const b of blocks) { anchors.push(lines.length + b.anchor); for (const l of b.lines) lines.push(l); }
    }
    const first = anchors[0], last = anchors[anchors.length - 1];
    const anchor = kids.length === 1 ? first : Math.floor((first + last) / 2);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const isA = anchors.indexOf(i) >= 0;
      let conn; // as seen on the RIGHT-growing side; mirrored below for the left
      if (kids.length === 1) conn = i === first ? s.h + s.h : "  ";
      else if (i < first || i > last) conn = "  ";
      else if (i === first) conn = (i === anchor ? s.tt : s.rtl) + s.h;
      else if (i === last) conn = (i === anchor ? s.bt : s.rbl) + s.h;
      else if (isA && i === anchor) conn = s.lt + s.h;
      else if (isA) conn = s.lt + s.h;
      else if (i === anchor) conn = s.h + s.rt;
      else conn = s.v + " ";
      if (side < 0) {
        const m = Array.from(conn).reverse().map((ch) => MIRROR[ch] || ch).join("");
        out.push(lines[i] + m + (i === anchor ? name : " ".repeat(W(name))));
      } else {
        out.push((i === anchor ? name : " ".repeat(W(name))) + conn + lines[i]);
      }
    }
    return { lines: out, anchor };
  }
  const MIRROR = { "─": "─", "│": "│", "┌": "┐", "┐": "┌", "└": "┘", "┘": "└", "├": "┤", "┤": "├", "┬": "┬", "┴": "┴", "┼": "┼", "╭": "╮", "╮": "╭", "╰": "╯", "╯": "╰", "-": "-", "|": "|", "+": "+", "'": "'", ".": "." };
  function renderMindmap(text, opts) {
    opts = opts || {};
    const s = D.STYLES[opts.style] || D.STYLES.rounded;
    const root = typeof text === "string" ? parseMind(text) : text;
    const kids = root.children || [];
    const rightKids = [], leftKids = [];
    kids.forEach((k, i) => (i % 2 === 0 ? rightKids : leftKids).push(k));
    const rBlock = rightKids.length ? hTree({ name: "", children: rightKids }, s, 1) : { lines: [], anchor: 0 };
    const lBlock = leftKids.length ? hTree({ name: "", children: leftKids }, s, -1) : { lines: [], anchor: 0 };
    const rootTxt = "(" + root.name + ")";
    const lw = lBlock.lines.reduce((m, l) => Math.max(m, W(l)), 0);
    const top = Math.max(lBlock.anchor, rBlock.anchor);
    const total = Math.max(lBlock.lines.length - lBlock.anchor, rBlock.lines.length - rBlock.anchor) + top;
    const out = [];
    for (let i = 0; i < total; i++) {
      const li = i - top + lBlock.anchor, ri = i - top + rBlock.anchor;
      const l = li >= 0 && li < lBlock.lines.length ? lBlock.lines[li] : "";
      const r = ri >= 0 && ri < rBlock.lines.length ? rBlock.lines[ri] : "";
      const mid = i === top ? rootTxt : " ".repeat(W(rootTxt));
      out.push(" ".repeat(Math.max(0, lw - W(l))) + l + mid + r);
    }
    return out.map((l) => l.replace(/\s+$/, "")).join("\n");
  }

  // ---------------------------------------------------------------- charts
  const HBLOCKS = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"];
  const VBLOCKS = ["", "▁", "▂", "▃", "▄", "▅", "▆", "▇"];
  function chartData(input) {
    const t = D.parseTable(input);
    let rows = t.rows.slice();
    if (!rows.length) throw new Error("no data");
    // find the first numeric column; first non-numeric column is the label
    const isNum = (s) => s !== "" && !isNaN(parseFloat(String(s).replace(/[, %$€£]/g, "")));
    const start = t.header && rows.length > 1 && !rows[0].some(isNum) ? 1 : 0;
    const body = rows.slice(start).filter((r) => r.some((c) => String(c).trim() !== ""));
    let li = 0, vi = 1;
    const cols = body[0].length;
    for (let j = 0; j < cols; j++) if (body.every((r) => isNum(r[j]))) { vi = j; break; }
    for (let j = 0; j < cols; j++) if (!body.every((r) => isNum(r[j]))) { li = j; break; }
    if (cols === 1) { li = -1; vi = 0; }
    else if (body.every((r) => r.every(isNum))) { li = 0; vi = 1; } // all numeric: first column is the x label
    return body.map((r, i) => ({ label: li >= 0 ? String(r[li]) : String(i + 1), value: parseFloat(String(r[vi]).replace(/[, %$€£]/g, "")) || 0 }));
  }
  function chart(input, opts) {
    opts = opts || {};
    const data = chartData(input);
    if (opts.sorted) data.sort((a, b) => b.value - a.value);
    const max = Math.max.apply(null, data.map((d) => Math.abs(d.value)).concat([1e-9]));
    const ascii = opts.style === "ascii";
    if (opts.spark) {
      const min = Math.min.apply(null, data.map((d) => d.value));
      const span = Math.max(1e-9, max - min);
      const RAMP = ascii ? " .:-=+*#%@" : " ▁▂▃▄▅▆▇█";
      return data.map((d) => RAMP[Math.round(((d.value - min) / span) * (RAMP.length - 1))]).join("");
    }
    if ((opts.dir || "").toUpperCase() === "TB" || opts.columns) {
      const H = opts.height || 8;
      const colw = Math.max(3, Math.min(9, Math.floor((opts.width || 72) / Math.max(1, data.length)) - 1));
      const rows = [];
      for (let y = H; y >= 1; y--) {
        let line = "";
        for (const d of data) {
          const cells = (Math.abs(d.value) / max) * H;
          let ch;
          if (cells >= y) ch = ascii ? "#" : "█";
          else if (cells > y - 1) ch = ascii ? "=" : VBLOCKS[Math.round((cells - (y - 1)) * 7)] || "▁";
          else ch = " ";
          line += ch.repeat(colw) + " ";
        }
        rows.push(line.replace(/\s+$/, ""));
      }
      rows.push(data.map(() => (ascii ? "-" : "─").repeat(colw)).join((ascii ? "-" : "─")));
      rows.push(data.map((d) => pad(d.label.slice(0, colw), colw)).join(" "));
      rows.push(data.map((d) => pad(String(+d.value.toFixed(2)), colw)).join(" "));
      return rows.join("\n");
    }
    // horizontal bars
    const lw = data.reduce((m, d) => Math.max(m, W(d.label)), 0);
    const vals = data.map((d) => String(+d.value.toFixed(2)));
    const vw = vals.reduce((m, v) => Math.max(m, v.length), 0);
    const barw = Math.max(8, (opts.width || 60) - lw - vw - 5);
    return data.map((d, i) => {
      const units = (Math.abs(d.value) / max) * barw;
      const full = Math.floor(units), frac = Math.round((units - full) * 8);
      let bar;
      if (ascii) bar = "#".repeat(full) + (units - full >= 0.5 ? "=" : "");
      else bar = "█".repeat(full) + (frac === 8 ? "█" : HBLOCKS[frac]);
      if (!bar && d.value !== 0) bar = ascii ? "=" : "▏";
      return pad(d.label, lw) + " " + (ascii ? "|" : "▕") + pad(bar, barw) + " " + pad(vals[i], vw, "right");
    }).join("\n");
  }

  function detect(text) {
    const t = String(text).trim();
    if (/^sequencediagram/i.test(t) || /^\s*\S+\s*(-->>|->>|--x|-x|--\)|-\))\s*\S+\s*:/m.test(t)) return "sequence";
    if (/^timeline\b/i.test(t)) return "timeline";
    if (/^mindmap\b/i.test(t)) return "mindmap";
    if (/^(gantt)\b/i.test(t)) return "unsupported:gantt";
    return null;
  }

  return { parseSeq, renderSeq, renderTimeline, parseMind, renderMindmap, chart, chartData, detect };
})();
if (typeof module !== "undefined" && module.exports) module.exports = TextViz;
