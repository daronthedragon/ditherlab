/* ditherlab — lint and repair text art: tabs, trailing space, ragged rows, BOM/CRLF, zero-width and
   wide characters, box-drawing junctions that do not connect; safe auto-fixes; ASCII ⇄ box-drawing
   conversion. Shared by Node and the browser; no dependencies. */
const Lint = (() => {
  "use strict";
  const U = 1, R = 2, D = 4, L = 8;

  // ---- box-drawing connectivity: char → { bits, weight } (weight: l light, h heavy, d double)
  const BOX = {};
  const def = (chars, bits, weight) => { for (const ch of chars) BOX[ch] = { bits, weight: weight || "l" }; };
  def("─╌┄", L | R); def("│┆┊", U | D); def("┌╭", R | D); def("┐╮", L | D); def("└╰", U | R); def("┘╯", U | L);
  def("├", U | D | R); def("┤", U | D | L); def("┬", L | R | D); def("┴", L | R | U); def("┼", 15);
  def("╴", L); def("╵", U); def("╶", R); def("╷", D);
  def("━╍┅", L | R, "h"); def("┃┇┋", U | D, "h"); def("┏", R | D, "h"); def("┓", L | D, "h"); def("┗", U | R, "h"); def("┛", U | L, "h");
  def("┣", U | D | R, "h"); def("┫", U | D | L, "h"); def("┳", L | R | D, "h"); def("┻", L | R | U, "h"); def("╋", 15, "h");
  def("╸", L, "h"); def("╹", U, "h"); def("╺", R, "h"); def("╻", D, "h");
  def("═", L | R, "d"); def("║", U | D, "d"); def("╔", R | D, "d"); def("╗", L | D, "d"); def("╚", U | R, "d"); def("╝", U | L, "d");
  def("╠", U | D | R, "d"); def("╣", U | D | L, "d"); def("╦", L | R | D, "d"); def("╩", L | R | U, "d"); def("╬", 15, "d");
  // mixed single/double junctions count as double for reciprocity purposes
  def("╒╓", R | D, "d"); def("╕╖", L | D, "d"); def("╘╙", U | R, "d"); def("╛╜", U | L, "d"); def("╞╟", U | D | R, "d"); def("╡╢", U | D | L, "d"); def("╤╥", L | R | D, "d"); def("╧╨", L | R | U, "d"); def("╪╫", 15, "d");
  const ARROW = { "▲": D, "▼": U, "◀": R, "▶": L, "△": D, "▽": U, "◁": R, "▷": L, "↑": D, "↓": U, "←": R, "→": L };
  const BY_BITS = { l: {}, h: {}, d: {} };
  for (const ch in BOX) { const b = BOX[ch]; if (!BY_BITS[b.weight][b.bits]) BY_BITS[b.weight][b.bits] = ch; }
  BY_BITS.l[R | D] = "┌"; BY_BITS.l[L | D] = "┐"; BY_BITS.l[U | R] = "└"; BY_BITS.l[U | L] = "┘"; BY_BITS.l[L | R] = "─"; BY_BITS.l[U | D] = "│";
  BY_BITS.h[L | R] = "━"; BY_BITS.h[U | D] = "┃";
  const charFor = (bits, weight) => (BY_BITS[weight || "l"] || BY_BITS.l)[bits] || BY_BITS.l[bits] || null;
  const opposite = { 1: D, 4: U, 2: L, 8: R };
  const DIRS = [[U, 0, -1], [R, 1, 0], [D, 0, 1], [L, -1, 0]];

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

  // A grid of cells (one per column) so neighbours can be inspected; wide chars occupy two cells.
  function grid(lines) {
    return lines.map((line) => {
      const cells = [];
      for (const ch of line) { const w = charWidth(ch.codePointAt(0)); if (w === 0) { if (cells.length) cells[cells.length - 1] += ch; continue; } cells.push(ch); if (w === 2) cells.push(""); }
      return cells;
    });
  }
  const at = (g, x, y) => (y >= 0 && y < g.length && x >= 0 && x < g[y].length ? g[y][x] : " ");
  // Which side of a straight border run is "inside"? Walk to both ends of the run at (nx,ny) and read the corners.
  // Returns the bit (U/D/L/R) pointing from the run toward its inside, or 0 when the run is not a recognisable border.
  function insideOf(g, nx, ny, horizontal) {
    let a, b;
    if (horizontal) {
      let x0 = nx; while (BOX[at(g, x0 - 1, ny)] && (BOX[at(g, x0 - 1, ny)].bits & R) && (BOX[at(g, x0 - 1, ny)].bits & L)) x0--; x0--;
      let x1 = nx; while (BOX[at(g, x1 + 1, ny)] && (BOX[at(g, x1 + 1, ny)].bits & L) && (BOX[at(g, x1 + 1, ny)].bits & R)) x1++; x1++;
      a = BOX[at(g, x0, ny)]; b = BOX[at(g, x1, ny)];
      if (!a || !b || !(a.bits & R) || (a.bits & L) || !(b.bits & L) || (b.bits & R)) return 0;
      if ((a.bits & D) && (b.bits & D) && !(a.bits & U) && !(b.bits & U)) return D; // ┌───┐ top border: inside is below
      if ((a.bits & U) && (b.bits & U) && !(a.bits & D) && !(b.bits & D)) return U; // └───┘ bottom border: inside is above
      return 0;
    }
    let y0 = ny; while (BOX[at(g, nx, y0 - 1)] && (BOX[at(g, nx, y0 - 1)].bits & D) && (BOX[at(g, nx, y0 - 1)].bits & U)) y0--; y0--;
    let y1 = ny; while (BOX[at(g, nx, y1 + 1)] && (BOX[at(g, nx, y1 + 1)].bits & U) && (BOX[at(g, nx, y1 + 1)].bits & D)) y1++; y1++;
    a = BOX[at(g, nx, y0)]; b = BOX[at(g, nx, y1)];
    if (!a || !b || !(a.bits & D) || (a.bits & U) || !(b.bits & U) || (b.bits & D)) return 0;
    if ((a.bits & R) && (b.bits & R) && !(a.bits & L) && !(b.bits & L)) return R; // ┌ … └ left border: inside is to the right
    if ((a.bits & L) && (b.bits & L) && !(a.bits & R) && !(b.bits & R)) return L; // ┐ … ┘ right border: inside is to the left
    return 0;
  }

  /* lint(text, opts) → { rows, cols, widths:{min,max,mode,ragged}, issues:[{level,code,row,col,message,suggest}], counts:{error,warning,info} }
     opts.tabs (tab stop, default 8), opts.maxWidth (warn if wider, default 0 = off), opts.frame (expect a closed frame) */
  function lint(text, opts) {
    opts = opts || {};
    const issues = [];
    const add = (level, code, row, col, message, suggest) => issues.push({ level, code, row: row == null ? null : row + 1, col: col == null ? null : col + 1, message, suggest });
    let src = String(text == null ? "" : text);
    if (src.charCodeAt(0) === 0xfeff) { add("warning", "bom", 0, 0, "byte-order mark at the start of the file"); src = src.slice(1); }
    if (/\r\n/.test(src)) add("info", "crlf", null, null, "CRLF line endings (normalized to LF by --fix)");
    if (/\r(?!\n)/.test(src)) add("warning", "bare-cr", null, null, "bare carriage returns inside the text");
    src = src.replace(/\r\n?/g, "\n");
    const lines = src.split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    let tabRows = 0, trailRows = 0;
    const widths = [];
    const counts = new Map();
    lines.forEach((line, y) => {
      if (/\t/.test(line)) { tabRows++; if (tabRows <= 3) add("error", "tab", y, line.indexOf("\t"), "tab character (renders at an unpredictable width)", "expand to spaces"); }
      if (/[ \t]+$/.test(line)) trailRows++;
      const w = strWidth(line.replace(/[ \t]+$/, ""));
      widths.push(w); counts.set(w, (counts.get(w) || 0) + 1);
      let x = 0;
      for (const ch of line) {
        const cp = ch.codePointAt(0);
        const cw = charWidth(cp);
        if (cp === 0xa0) add("warning", "nbsp", y, x, "non-breaking space (looks like a space, breaks some renderers)", "replace with a space");
        else if (cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0xfeff || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)) add("warning", "zero-width", y, x, "zero-width character U+" + cp.toString(16).toUpperCase() + " (invisible, shifts nothing, confuses diffs and width)");
        else if (cp >= 0x300 && cp <= 0x36f) add("warning", "combining", y, x, "combining mark U+" + cp.toString(16).toUpperCase() + " (font-dependent rendering)");
        else if (cp < 32 && cp !== 9) add("error", "control", y, x, "control character U+" + cp.toString(16).toUpperCase().padStart(4, "0"));
        else if (cw === 2) { const k = "wide"; if (!counts.has(k)) { counts.set(k, 0); add("warning", "wide", y, x, "double-width character “" + ch + "” — occupies two cells in terminals, one in many editors; rows with wide chars misalign", "avoid, or keep every row's wide-char count equal"); } counts.set(k, counts.get(k) + 1); }
        x += cw;
      }
    });
    if (tabRows > 3) add("error", "tab", null, null, "…and " + (tabRows - 3) + " more rows with tabs");
    const rawWidths = lines.map((l) => strWidth(l));
    const padded = trailRows > 0 && lines.length > 1 && rawWidths.every((w) => w === rawWidths[0]);
    if (padded) add("info", "padded", null, null, "rows are padded with spaces to a " + rawWidths[0] + "-column block (fine for side-by-side; --fix strips it)");
    else if (trailRows) add("info", "trailing-space", null, null, trailRows + " row" + (trailRows > 1 ? "s" : "") + " with trailing whitespace", "strip");
    const nonEmpty = widths.filter((w) => w > 0);
    const min = nonEmpty.length ? Math.min.apply(null, nonEmpty) : 0, max = widths.length ? Math.max.apply(null, widths) : 0;
    let mode = 0, modeN = -1; for (const [w, n] of counts) if (typeof w === "number" && w > 0 && n > modeN) { modeN = n; mode = w; }
    const ragged = nonEmpty.length > 1 && min !== max;
    if (opts.maxWidth && max > opts.maxWidth) add("warning", "too-wide", null, null, "widest row is " + max + " columns; limit " + opts.maxWidth);
    // frame detection: first and last rows are box borders → every row should be the same width
    const g = grid(lines);
    const isBorderRow = (row) => row.length >= 3 && BOX[row[0]] && BOX[row[row.length - 1]] && row.slice(1, -1).every((c) => BOX[c] && (BOX[c].bits & (L | R)) === (L | R) || c === "");
    const leftBorder = (row) => row.length && BOX[row[0]] && (BOX[row[0]].bits & (U | D)) === (U | D);
    const framed = opts.frame || (g.length >= 3 && isBorderRow(g[0]) && isBorderRow(g[g.length - 1]) && g.slice(1, -1).every(leftBorder));
    if (framed && ragged) add("error", "broken-frame", null, null, "framed art but rows differ in width (" + min + "–" + max + ") — the right border will not line up", "extend every row to " + max + " columns and close the right border");
    // box-drawing connectivity
    let mismatches = 0, dangling = 0, mixed = 0;
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
      const ch = g[y][x], b = BOX[ch];
      if (!b) continue;
      const straight = b.bits === (L | R) || b.bits === (U | D) || b.bits === U || b.bits === D || b.bits === L || b.bits === R;
      for (const [bit, dx, dy] of DIRS) {
        if (!(b.bits & bit)) continue;
        const n = at(g, x + dx, y + dy), nb = BOX[n];
        if (nb) {
          // a line touching a border from outside is fine (stub under a box, arrow into a side); from inside it should be a tee
          let perp = (bit === U || bit === D) ? nb.bits === (L | R) : nb.bits === (U | D);
          if (perp) { const inside = insideOf(g, x + dx, y + dy, bit === U || bit === D); if (inside && inside === opposite[bit]) perp = false; }
          if (!(nb.bits & opposite[bit]) && !perp) {
            mismatches++;
            if (mismatches <= 8) add("warning", "junction", y + dy, x + dx, "“" + ch + "” at " + (y + 1) + ":" + (x + 1) + " points at “" + n + "”, which does not connect back", "use “" + (charFor(nb.bits | opposite[bit], nb.weight) || "?") + "”");
          } else if (nb.weight !== b.weight) mixed++;
        } else if (ARROW[n] !== undefined) {
          if (ARROW[n] !== opposite[bit] && ARROW[n] !== bit) { /* arrow not aimed along this line */ }
        } else if (!straight && (n === " " || n === "")) {
          dangling++;
          if (dangling <= 8) add("warning", "dangling", y, x, "“" + ch + "” has a branch toward " + (bit === U ? "above" : bit === D ? "below" : bit === L ? "the left" : "the right") + " but nothing is there", "use “" + (charFor(b.bits & ~bit, b.weight) || "─") + "” or extend the line");
        }
      }
    }
    if (mismatches > 8) add("warning", "junction", null, null, "…and " + (mismatches - 8) + " more junctions that do not connect");
    if (dangling > 8) add("warning", "dangling", null, null, "…and " + (dangling - 8) + " more dangling branches");
    if (mixed) add("info", "mixed-weight", null, null, "light, heavy and double lines meet in " + mixed + " place" + (mixed > 1 ? "s" : "") + " (on purpose?)");
    if (ragged && !framed && nonEmpty.length > 4 && max - min > 0 && opts.ragged !== false) add("info", "ragged", null, null, "rows are " + min + "–" + max + " columns wide (fine for freehand art; --fix --pad makes them equal for side-by-side use)");
    const summary = { error: 0, warning: 0, info: 0 };
    for (const i of issues) summary[i.level]++;
    return { rows: lines.length, cols: max, widths: { min, max, mode, ragged }, fits: { 80: max <= 80, 100: max <= 100, 120: max <= 120 }, framed: !!framed, issues, counts: summary, wide: counts.get("wide") || 0 };
  }

  /* fix(text, opts) → { text, applied: [...] } — safe normalizations (BOM, CRLF, tabs, trailing space, NBSP, zero-width spaces);
     opts.pad (equal widths), opts.junctions (recompute box-drawing junctions from neighbours), opts.tabs (tab stop, 8) */
  function fix(text, opts) {
    opts = opts || {};
    const applied = [];
    let s = String(text == null ? "" : text);
    if (s.charCodeAt(0) === 0xfeff) { s = s.slice(1); applied.push("removed BOM"); }
    if (/\r/.test(s)) { s = s.replace(/\r\n?/g, "\n"); applied.push("normalized line endings"); }
    const tab = opts.tabs || 8;
    let lines = s.split("\n");
    if (lines.some((l) => /\t/.test(l))) {
      lines = lines.map((l) => { let out = "", col = 0; for (const ch of l) { if (ch === "\t") { const n = tab - (col % tab); out += " ".repeat(n); col += n; } else { out += ch; col += charWidth(ch.codePointAt(0)); } } return out; });
      applied.push("expanded tabs to spaces (stop " + tab + ")");
    }
    if (lines.some((l) => / /.test(l))) { lines = lines.map((l) => l.replace(/ /g, " ")); applied.push("replaced non-breaking spaces"); }
    if (lines.some((l) => /[​﻿]/.test(l))) { lines = lines.map((l) => l.replace(/[​﻿]/g, "")); applied.push("removed zero-width spaces"); }
    if (lines.some((l) => /[ \t]+$/.test(l))) { lines = lines.map((l) => l.replace(/[ \t]+$/, "")); applied.push("stripped trailing whitespace"); }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (opts.junctions) {
      const g = grid(lines);
      let n = 0;
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
        const ch = g[y][x], b = BOX[ch];
        if (!b) continue;
        let bits = b.bits;
        for (const [bit, dx, dy] of DIRS) { const nb = BOX[at(g, x + dx, y + dy)]; if (nb && (nb.bits & opposite[bit])) bits |= bit; }
        if (bits !== b.bits) { const c = charFor(bits, b.weight); if (c) { g[y][x] = c; n++; } }
      }
      if (n) { lines = g.map((row) => row.join("")); applied.push("repaired " + n + " junction" + (n > 1 ? "s" : "")); }
    }
    if (opts.pad) {
      const w = lines.reduce((m, l) => Math.max(m, strWidth(l)), 0);
      lines = lines.map((l) => l + " ".repeat(Math.max(0, w - strWidth(l))));
      applied.push("padded rows to " + w + " columns");
    }
    return { text: lines.join("\n") + (lines.length ? "\n" : ""), applied };
  }

  // ---- ASCII ⇄ box-drawing
  const ASCII_MAP = { "▲": "^", "▼": "v", "◀": "<", "▶": ">", "△": "^", "▽": "v", "◁": "<", "▷": ">", "↑": "^", "↓": "v", "←": "<", "→": ">", "↔": "<->",
    "█": "#", "▓": "%", "▒": "+", "░": ".", "▀": "#", "▄": "#", "▌": "#", "▐": "#", "■": "#", "□": "[]", "●": "o", "○": "o", "•": "*", "◦": "o", "◆": "*", "◇": "<>",
    "…": "...", "—": "-", "–": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "×": "x", "✓": "v", "✔": "v", "✗": "x", "✘": "x", "·": ".", "°": "o", "±": "+-", "≤": "<=", "≥": ">=", "≠": "!=", "→": "->", "←": "<-" };
  function toAscii(text) {
    const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    return lines.map((line) => {
      let out = "";
      for (const ch of line) {
        const b = BOX[ch];
        if (b) { const bits = b.bits; out += bits === (L | R) || bits === L || bits === R ? "-" : bits === (U | D) || bits === U || bits === D ? "|" : "+"; continue; }
        if (ASCII_MAP[ch] !== undefined) { out += ASCII_MAP[ch]; continue; }
        const cp = ch.codePointAt(0);
        if (cp >= 0x2800 && cp <= 0x28ff) { out += cp === 0x2800 ? " " : "#"; continue; }
        out += cp < 128 ? ch : charWidth(cp) === 2 ? "??" : charWidth(cp) === 0 ? "" : "?";
      }
      return out;
    }).join("\n");
  }
  function toUnicode(text, opts) {
    opts = opts || {};
    const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    const g = grid(lines);
    const isH = (c) => c === "-" || c === "+" || c === "=" || BOX[c] && (BOX[c].bits & (L | R));
    const isV = (c) => c === "|" || c === "+" || c === ":" || BOX[c] && (BOX[c].bits & (U | D));
    const out = g.map((row) => row.slice());
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
      const ch = g[y][x];
      const up = at(g, x, y - 1), dn = at(g, x, y + 1), lf = at(g, x - 1, y), rt = at(g, x + 1, y);
      if (ch === "+") {
        const bits = (isV(up) || up === "^" ? U : 0) | (isV(dn) || dn === "v" ? D : 0) | (isH(lf) || lf === "<" ? L : 0) | (isH(rt) || rt === ">" ? R : 0);
        if (bits) out[y][x] = charFor(bits, "l") || ch;
      } else if (ch === "-") {
        if (isH(lf) || isH(rt) || lf === "+" || rt === "+" || "<>".indexOf(rt) >= 0 && isH(lf) || "<>".indexOf(lf) >= 0 && isH(rt)) out[y][x] = "─";
      } else if (ch === "=") {
        if (isH(lf) || isH(rt)) out[y][x] = "═";
      } else if (ch === "|") {
        if (isV(up) || isV(dn) || up === "+" || dn === "+" || up === "." || dn === "'" || (up === "v" || up === "^") || (dn === "v" || dn === "^")) out[y][x] = "│";
      } else if (ch === "." && opts.corners !== false) {
        if (isH(rt) && isV(dn)) out[y][x] = "╭"; else if (isH(lf) && isV(dn)) out[y][x] = "╮";
      } else if (ch === "'" && opts.corners !== false) {
        if (isH(rt) && isV(up)) out[y][x] = "╰"; else if (isH(lf) && isV(up)) out[y][x] = "╯";
      } else if (ch === "v" && (isV(up) || isH(up)) && !/[A-Za-z0-9]/.test(lf) && !/[A-Za-z0-9]/.test(rt)) out[y][x] = "▼";
      else if (ch === "^" && (isV(dn) || isH(dn)) && !/[A-Za-z0-9]/.test(lf) && !/[A-Za-z0-9]/.test(rt)) out[y][x] = "▲";
      else if (ch === ">" && (isH(lf) || isV(lf))) out[y][x] = "▶";
      else if (ch === "<" && (isH(rt) || isV(rt))) out[y][x] = "◀";
      else if (ch === "/" && (isH(lf) || isH(rt)) && opts.diagonals !== false) out[y][x] = "╱";
      else if (ch === "\\" && (isH(lf) || isH(rt)) && opts.diagonals !== false) out[y][x] = "╲";
    }
    return out.map((row) => row.join("")).join("\n");
  }

  function format(report, name) {
    const out = [];
    const head = (name ? name + ": " : "") + report.rows + " rows × " + report.cols + " cols" + (report.widths.ragged ? " (ragged " + report.widths.min + "–" + report.widths.max + ")" : "") + (report.framed ? ", framed" : "") +
      (report.wide ? ", " + report.wide + " wide chars" : "") + " — fits 80: " + (report.fits[80] ? "yes" : "no");
    out.push(head);
    for (const i of report.issues) out.push("  " + i.level.padEnd(8) + (i.row != null ? String(i.row) + ":" + (i.col != null ? i.col : "") : "").padEnd(8) + i.code.padEnd(15) + i.message + (i.suggest ? "  → " + i.suggest : ""));
    out.push("  " + report.counts.error + " error(s), " + report.counts.warning + " warning(s), " + report.counts.info + " note(s)");
    return out.join("\n");
  }

  return { lint, fix, toAscii, toUnicode, format, BOX, ARROW, charFor, grid, strWidth, charWidth };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Lint;
