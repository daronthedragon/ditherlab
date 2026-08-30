/* ditherlab web UI — a stateful skin over the shared core. No deps. */
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const core = DitherCore, codec = ArtCodec, Gif = GifEncoder, Scene = DitherScene, Tune = DitherTune;

  // ------------------------------------------------ state
  const DEFAULTS = {
    mode: "braille", width: 100, aspect: 0.5, alg: "floyd-steinberg", strength: 1, threshold: 0.5,
    serpentine: true, charset: "classic", customCharset: "", palette: "", autoN: 8, customPalette: "",
    edges: false, color: false, space: false, frame: "", exactFont: false, symbolSets: "blocks,geometric,braille", mono: false,
    brightness: 0, contrast: 0, gamma: 1, sharpen: 0, blur: 0, invert: false, paper: false, levels: false, localContrast: 0,
  };
  const S = Object.assign({}, DEFAULTS);     // settings
  let image = core.demoImage(320, 320);      // current source (RGBA)
  let imageName = "demo scene";
  let lastArt = "", decoded = null, decodedRaw = null, activeTab = "art", view = "art";
  let camStream = null, motionTimer = 0, motionSrc = null, motionPaused = false;
  let themesData = [];

  // Built-in fallback presets; replaced by skill/themes.json when served over http.
  const PRESETS = {
    "readme": { mode: "ascii", width: 72, alg: "atkinson", charset: "classic", contrast: 0.1 },
    "terminal": { mode: "braille", width: 100, alg: "floyd-steinberg", contrast: 0.15, sharpen: 0.6 },
    "sketch": { mode: "shape", width: 90, strength: 0.35, contrast: 0.2, sharpen: 0.8 },
    "retro-gb": { mode: "ansi", width: 80, palette: "gb", alg: "bayer4" },
    "pico8": { mode: "ansi", width: 96, palette: "pico8", alg: "floyd-steinberg" },
    "newsprint": { mode: "half", width: 100, alg: "halftone8", contrast: 0.1 },
    "blueprint": { mode: "edge", width: 100, threshold: 0.16, blur: 0.6 },
    "1bit-mac": { mode: "quadrant", width: 90, alg: "atkinson", contrast: 0.15 },
    "amber": { mode: "color", width: 100, palette: "amber", charset: "blocks", alg: "atkinson" },
    "3d-wire": { mode: "braille", width: 70, contrast: 0.1 },
    "blue noise": { mode: "braille", alg: "bluenoise", width: 100 },
    "hilbert": { mode: "half", alg: "riemersma", width: 100 },
    "color braille": { mode: "braille", color: true, width: 90, contrast: 0.1 },
    "sketch + shade": { mode: "ascii", edges: true, charset: "classic", alg: "atkinson", width: 100 },
  };

  // ------------------------------------------------ populate controls
  const opt = (sel, value, label) => { const o = document.createElement("option"); o.value = value; o.textContent = label || value; sel.appendChild(o); };
  codec.MODES.forEach((m) => opt($("mode"), m));
  core.ALGORITHMS.forEach((a) => opt($("alg"), a));
  Object.keys(codec.CHARSETS).forEach((c) => opt($("charset"), c, c + "  " + codec.CHARSETS[c].trim().slice(0, 12)));
  opt($("cmdk"), "", "truecolor (no palette)");
  Object.keys(core.PALETTES).forEach((p) => opt($("cmdk"), p, p + " (" + core.PALETTES[p].length + ")"));
  opt($("cmdk"), "auto", "auto — median cut + k-means");
  opt($("cmdk"), "custom", "custom hex list ↓");
  codec.BANNER_STYLES.forEach((s) => opt($("bannerStyle"), s));
  core.SHAPES.forEach((s) => opt($("shape3d"), s));
  $("shape3d").value = "torus";

  function buildPresetChips() {
    $("presets").innerHTML = "";
    const list = themesData.length ? themesData.map((t) => [t.name, t.settings, t.description]) : Object.keys(PRESETS).map((k) => [k, PRESETS[k], ""]);
    for (const [name, settings, desc] of list) {
      const b = document.createElement("button");
      b.textContent = name; b.dataset.preset = name; b.title = desc || "";
      b.addEventListener("click", () => applyPreset(name, settings));
      $("presets").appendChild(b);
    }
  }
  buildPresetChips();

  // ------------------------------------------------ settings ⇄ controls
  const BIND = {
    mode: ["mode", "value"], width: ["width", "num"], aspect: ["aspect", "num100"], alg: ["alg", "value"],
    strength: ["strength", "num100"], threshold: ["threshold", "num100"], serpentine: ["serpentine", "bool"],
    charset: ["charset", "value"], customCharset: ["customCharset", "value"], palette: ["palette", "value"],
    autoN: ["autoN", "num"], customPalette: ["customPalette", "value"],
    edges: ["edges", "bool"], color: ["color", "bool"], space: ["space", "bool"], frame: ["frame", "value"], exactFont: ["exactFont", "bool"], symbolSets: ["symbolSets", "value"], mono: ["mono", "bool"],
    brightness: ["brightness", "num100"], contrast: ["contrast", "num100"], gamma: ["gamma", "num100"],
    sharpen: ["sharpen", "num100"], blur: ["blur", "num10"], invert: ["invert", "bool"], paper: ["paper", "bool"],
    levels: ["levels", "bool"], localContrast: ["localContrast", "num100"],
  };
  const SCALE = { num: 1, num10: 10, num100: 100 };
  function readControl(key) {
    const [id, kind] = BIND[key], el = $(id);
    if (kind === "bool") return el.checked;
    if (kind === "value") return el.value;
    return Number(el.value) / SCALE[kind];
  }
  function writeControl(key) {
    const [id, kind] = BIND[key], el = $(id);
    if (kind === "bool") el.checked = !!S[key];
    else if (kind === "value") el.value = S[key] == null ? "" : S[key];
    else el.value = Math.round(S[key] * SCALE[kind]);
    const out = $(id + "Out");
    if (out) out.textContent = fmt(key, S[key]);
  }
  function fmt(key, v) {
    if (key === "width" || key === "autoN") return String(v);
    if (key === "gamma" || key === "sharpen" || key === "blur" || key === "localContrast") return Number(v).toFixed(1);
    return Number(v).toFixed(2);
  }
  function syncAll() { for (const k of Object.keys(BIND)) writeControl(k); reflectUI(); }
  for (const key of Object.keys(BIND)) {
    $(BIND[key][0]).addEventListener("input", () => {
      S[key] = readControl(key);
      const out = $(BIND[key][0] + "Out");
      if (out) out.textContent = fmt(key, S[key]);
      markPreset(null); reflectUI(); schedule();
    });
  }

  // Does the UI font have sextant glyphs? (same advance as a full block → yes)
  const sextantOk = (() => {
    try {
      const c = document.createElement("canvas").getContext("2d");
      c.font = "20px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
      return Math.abs(c.measureText("\u{1FB00}").width - c.measureText("█").width) < 0.5;
    } catch (e) { return true; }
  })();

  // Show only the controls that matter for the current mode.
  function reflectUI() {
    const m = S.mode;
    const usesCharset = m === "ascii" || m === "blocks" || m === "color" || m === "shape";
    const usesPalette = m === "ansi" || m === "color" || (m === "symbols" && !S.mono) || S.color || activeTab === "image";
    const usesDither = m !== "edge";
    $("charsetRow").style.display = usesCharset ? "" : "none";
    $("paletteRow").style.display = usesPalette ? "" : "none";
    $("autoNRow").style.display = S.palette === "auto" ? "" : "none";
    $("customPalette").style.display = S.palette === "custom" ? "" : "none";
    $("edges").parentElement.style.display = m === "ascii" || m === "color" || m === "blocks" ? "" : "none";
    $("exactFont").parentElement.style.display = m === "shape" ? "" : "none";
    $("symbolsRow").style.display = m === "symbols" ? "" : "none";
    $("color").parentElement.style.display = ["braille", "half", "quadrant", "sextant"].includes(m) ? "" : "none";
    $("space").parentElement.style.display = m === "braille" ? "" : "none";
    $("strength").parentElement.style.display = usesDither ? "" : "none";
    $("serpentine").parentElement.style.display = usesDither && m !== "shape" ? "" : "none";
    $("modeDesc").textContent = codec.MODE_INFO[m] + (m === "sextant" && !sextantOk ? " — this font lacks sextant glyphs" : "");
    const sw = $("swatches"); sw.innerHTML = "";
    const spec = paletteSpec();
    if (spec) {
      try {
        core.resolvePalette(spec, image).forEach((c) => { const s = document.createElement("span"); s.style.background = "rgb(" + c.join(",") + ")"; sw.appendChild(s); });
      } catch (e) { /* partial custom input */ }
    }
  }
  function paletteSpec() {
    if (S.palette === "auto") return "auto:" + S.autoN;
    if (S.palette === "custom") {
      const ok = S.customPalette.split(/[,\s]+/).filter((x) => /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(x));
      return ok.length >= 2 ? ok.join(",") : undefined;
    }
    return S.palette || undefined;
  }
  function applyPreset(name, settings) {
    Object.assign(S, DEFAULTS, settings);
    if (S.palette && !core.PALETTES[S.palette] && S.palette !== "auto") { S.customPalette = S.palette; S.palette = "custom"; }
    syncAll(); markPreset(name); schedule();
  }
  function markPreset(name) {
    document.querySelectorAll("#presets button").forEach((b) => b.classList.toggle("active", b.dataset.preset === name));
  }

  // ------------------------------------------------ render options
  function setS(key, value) { S[key] = value; reflectUI(); schedule(); }
  function artOpts() {
    return {
      mode: S.mode, width: S.width, aspect: S.aspect, alg: S.alg, strength: S.strength, threshold: S.threshold,
      serpentine: S.serpentine,
      charset: [...S.customCharset].length >= 2 ? S.customCharset : (S.mode === "shape" ? undefined : S.charset),
      palette: paletteSpec(), edges: S.edges, color: S.color, space: S.space,
      brightness: S.brightness, contrast: S.contrast, gamma: S.gamma, sharpen: S.sharpen, blur: S.blur,
      invert: S.invert, paper: S.paper, levels: S.levels, localContrast: S.localContrast,
      atlas: S.mode === "shape" && S.exactFont ? fontAtlas() : undefined,
      symbols: S.mode === "symbols" ? S.symbolSets : undefined, mono: S.mode === "symbols" ? S.mono : undefined,
    };
  }
  // Glyph atlas rendered from the actual display font (exact shape matching + export).
  let ATLAS = null;
  function fontAtlas() {
    if (ATLAS) return ATLAS;
    const cw = 8, ch = 16, cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    cv.width = cw; cv.height = ch;
    const font = "14px " + getComputedStyle($("art")).fontFamily;
    const glyphs = {};
    for (let code = 32; code < 127; code++) {
      const chr = String.fromCharCode(code);
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = "#fff"; ctx.font = font; ctx.textBaseline = "top"; ctx.fillText(chr, 0, 1);
      const d = ctx.getImageData(0, 0, cw, ch).data;
      let hex = "";
      for (let y = 0; y < ch; y++) { let byte = 0; for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4] > 110) byte |= 0x80 >> x; hex += byte.toString(16).padStart(2, "0"); }
      glyphs[chr] = hex;
    }
    ATLAS = { cell: [cw, ch], glyphs, font: getComputedStyle($("art")).fontFamily.split(",")[0].replace(/"/g, "").trim() };
    return ATLAS;
  }
  function finish(text) { return S.frame ? codec.frame(text, { style: S.frame }) : text; }

  // ------------------------------------------------ worker (optional)
  let worker = null, workerSeq = 0;
  const workerJobs = new Map();
  try {
    if (location.protocol !== "file:") {
      worker = new Worker("worker.js");
      worker.onmessage = (e) => { const j = workerJobs.get(e.data.id); if (j) { workerJobs.delete(e.data.id); e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data); } };
      worker.onerror = () => { worker = null; };
    }
  } catch (e) { worker = null; }
  function renderAsync(img, opts) {
    if (!worker) return Promise.resolve({ text: codec.render(img, opts) });
    const id = ++workerSeq;
    return new Promise((resolve, reject) => {
      workerJobs.set(id, { resolve, reject });
      worker.postMessage({ id, kind: "render", image: { data: img.data, width: img.width, height: img.height }, opts });
    });
  }

  // ------------------------------------------------ render: text art
  let pending = 0, inflight = false, dirty = false;
  function schedule() { clearTimeout(pending); pending = setTimeout(renderScheduled, 16); }
  function renderScheduled() {
    if (activeTab === "image") { renderImage(); return; }
    if (activeTab === "3d") { render3d(); return; }
    if (activeTab === "compare") { renderCompare(); return; }
    if (activeTab === "scene") { renderScene(); return; }
    if (activeTab !== "art") return;
    if (inflight) { dirty = true; return; }
    inflight = true;
    const t0 = performance.now();
    renderAsync(image, artOpts()).then((r) => showArt(r.text, performance.now() - t0)).catch((e) => { $("art").textContent = "error: " + e.message; })
      .finally(() => { inflight = false; if (dirty) { dirty = false; schedule(); } });
  }
  // Synchronous render (QA harness, initial paint).
  function render() {
    if (activeTab === "image") { renderImage(); return; }
    if (activeTab === "3d") { render3d(); return; }
    if (activeTab === "compare") { renderCompare(); return; }
    if (activeTab === "scene") { renderScene(); return; }
    if (activeTab !== "art") return;
    const t0 = performance.now();
    try { showArt(codec.render(image, artOpts()), performance.now() - t0); }
    catch (e) { $("art").textContent = "error: " + e.message; }
  }
  function showArt(text, ms) {
    text = finish(text);
    lastArt = text;
    const pre = $("art"), m = S.mode;
    pre.classList.toggle("paper", S.paper);
    pre.classList.toggle("blocky", m === "ansi" || m === "half" || m === "quadrant" || m === "sextant" || m === "symbols");
    if (/\x1b\[/.test(text)) pre.innerHTML = ansiToHtml(text); else pre.textContent = text;
    const lines = text.split("\n");
    const cols = [...codec.stripAnsi(lines[0] || "")].length;
    $("artInfo").innerHTML = cols + "×" + lines.length + " chars · " + ms.toFixed(0) + " ms" + (worker ? " · worker" : "") + " · <code>" + escapeHtml(cliCommand()) + "</code>";
    drawSource();
  }
  function escapeHtml(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function ansiToHtml(text) {
    return text.split("\n").map((line) =>
      codec.parseAnsiLine(line).map((r) => {
        const st = (r.fg ? "color:rgb(" + r.fg.join(",") + ");" : "") + (r.bg ? "background:rgb(" + r.bg.join(",") + ");" : "");
        return st ? '<span style="' + st + '">' + escapeHtml(r.text) + "</span>" : escapeHtml(r.text);
      }).join("")
    ).join("\n");
  }

  // Source overlay for the "source"/"split" views — scaled to the art's box.
  function drawSource() {
    const cv = $("srcCanvas"), pre = $("art");
    if (view === "art") { cv.hidden = true; $("stage").classList.remove("split", "cropping"); pre.style.visibility = "visible"; return; }
    cv.hidden = false;
    const w = Math.max(1, pre.scrollWidth - 32), h = Math.max(1, pre.scrollHeight - 32);
    cv.width = image.width; cv.height = image.height;
    cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    $("stage").classList.toggle("split", view === "split");
    $("stage").classList.toggle("cropping", view === "source");
    pre.style.visibility = view === "source" ? "hidden" : "visible";
  }
  for (const [id, v] of [["viewArt", "art"], ["viewSrc", "source"], ["viewSplit", "split"]]) {
    $(id).addEventListener("click", () => {
      view = v;
      ["viewArt", "viewSrc", "viewSplit"].forEach((x) => $(x).classList.toggle("active", x === id));
      drawSource();
      if (v !== "source") { cropSel = null; $("cropBox").hidden = true; $("cropBtn").disabled = true; }
    });
  }

  // ------------------------------------------------ crop / rotate / flip
  let cropSel = null, cropStart = null;
  const stage = $("stage");
  stage.addEventListener("mousedown", (e) => {
    if (view !== "source") return;
    const r = $("srcCanvas").getBoundingClientRect();
    cropStart = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    cropSel = null;
  });
  stage.addEventListener("mousemove", (e) => {
    if (!cropStart || view !== "source") return;
    const r = $("srcCanvas").getBoundingClientRect();
    const cur = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    const clamp = (v) => Math.max(0, Math.min(1, v));
    const x0 = clamp(Math.min(cropStart[0], cur[0])), y0 = clamp(Math.min(cropStart[1], cur[1]));
    const x1 = clamp(Math.max(cropStart[0], cur[0])), y1 = clamp(Math.max(cropStart[1], cur[1]));
    cropSel = [x0, y0, x1, y1];
    const box = $("cropBox"), sr = stage.getBoundingClientRect();
    box.hidden = false;
    box.style.left = r.left - sr.left + stage.scrollLeft + x0 * r.width + "px";
    box.style.top = r.top - sr.top + stage.scrollTop + y0 * r.height + "px";
    box.style.width = (x1 - x0) * r.width + "px"; box.style.height = (y1 - y0) * r.height + "px";
    $("cropBtn").disabled = !(x1 - x0 > 0.02 && y1 - y0 > 0.02);
  });
  window.addEventListener("mouseup", () => { cropStart = null; });
  function cropTo(x0, y0, x1, y1) {
    const sx = Math.floor(x0 * image.width), sy = Math.floor(y0 * image.height);
    const w = Math.max(1, Math.round((x1 - x0) * image.width)), h = Math.max(1, Math.round((y1 - y0) * image.height));
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) out.set(image.data.subarray(((sy + y) * image.width + sx) * 4, ((sy + y) * image.width + sx + w) * 4), y * w * 4);
    setImage({ data: out, width: w, height: h }, imageName.replace(/ \(cropped\)$/, "") + " (cropped)");
  }
  $("cropBtn").addEventListener("click", () => {
    if (!cropSel) return;
    const sel = cropSel; cropSel = null; $("cropBox").hidden = true; $("cropBtn").disabled = true;
    cropTo(sel[0], sel[1], sel[2], sel[3]);
  });
  function transform(fn, w2, h2) {
    const { width: w, height: h } = image, out = new Uint8ClampedArray(w2 * h2 * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4, d = fn(x, y) * 4;
      out[d] = image.data[s]; out[d + 1] = image.data[s + 1]; out[d + 2] = image.data[s + 2]; out[d + 3] = image.data[s + 3];
    }
    setImage({ data: out, width: w2, height: h2 }, imageName);
  }
  $("rotBtn").addEventListener("click", () => { const { width: w, height: h } = image; transform((x, y) => x * h + (h - 1 - y), h, w); });
  $("flipBtn").addEventListener("click", () => { const { width: w, height: h } = image; transform((x, y) => y * w + (w - 1 - x), w, h); });

  // ------------------------------------------------ render: dithered image
  function renderImage() {
    const opts = artOpts();
    const pw = Math.max(8, Math.min(4096, Number($("pxWidth").value) || 320));
    let src = core.resampleRGBA(image, pw, Math.round((image.height / image.width) * pw));
    if (opts.blur > 0) src = core.blurRGBA(src, opts.blur);
    if (opts.brightness || opts.contrast || opts.gamma !== 1 || opts.invert || opts.sharpen) {
      let g = core.toGray(src);
      if (opts.sharpen) g = core.sharpenGray(g, opts.sharpen, 1);
      src = codec.imageFromGray(core.adjustGray(g, opts));
    }
    const t0 = performance.now();
    let out;
    try { out = core.ditherRGB(src, { alg: opts.alg, palette: opts.palette || "bw", strength: opts.strength, serpentine: opts.serpentine }); }
    catch (e) { $("imgInfo").textContent = "error: " + e.message; return; }
    drawTo($("ditherCanvas"), out);
    $("imgInfo").textContent = out.width + "×" + out.height + " px · " + out.palette.length + " colors · " + opts.alg + " · " + (performance.now() - t0).toFixed(0) + " ms";
  }
  function drawTo(canvas, img) {
    canvas.width = img.width; canvas.height = img.height;
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    const zoom = Math.max(1, Math.floor(Math.min(900, canvas.parentElement.clientWidth - 40) / img.width));
    canvas.style.width = img.width * zoom + "px";
  }
  $("pxWidth").addEventListener("input", () => { if (activeTab === "image") renderImage(); });
  $("dlPng").addEventListener("click", () => {
    const k = Math.max(1, Math.min(16, Number($("pxScale").value) || 1)), c = $("ditherCanvas");
    if (k === 1) { c.toBlob((b) => download("ditherlab.png", b)); return; }
    const big = document.createElement("canvas");
    big.width = c.width * k; big.height = c.height * k;
    const ctx = big.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, big.width, big.height);
    big.toBlob((b) => download("ditherlab@" + k + "x.png", b));
  });

  // ------------------------------------------------ render: compare gallery
  let cmpKind = "algs";
  function renderCompare() {
    const g = $("gallery"); g.innerHTML = "";
    const base = artOpts();
    const small = core.resampleRGBA(image, 160, Math.max(1, Math.round((image.height / image.width) * 160)));
    let items;
    if (cmpKind === "algs") items = core.ALGORITHMS.map((a) => [a, Object.assign({}, base, { alg: a, width: 60 })]);
    else if (cmpKind === "modes") items = codec.MODES.map((m) => [m, Object.assign({}, base, { mode: m, width: 60, charset: m === "shape" ? undefined : base.charset })]);
    else items = [""].concat(Object.keys(core.PALETTES), ["auto:8"]).map((p) => [p || "truecolor", Object.assign({}, base, { mode: base.mode === "ansi" || base.mode === "color" ? base.mode : "ansi", palette: p || undefined, width: 60 })]);
    for (const [label, opts] of items) {
      const card = document.createElement("div"); card.className = "card";
      const pre = document.createElement("pre");
      if (["ansi", "half", "quadrant", "sextant"].includes(opts.mode)) pre.classList.add("blocky");
      const t0 = performance.now();
      let txt = "";
      try { txt = codec.render(small, opts); } catch (e) { txt = "error: " + e.message; }
      if (/\x1b\[/.test(txt)) pre.innerHTML = ansiToHtml(txt); else pre.textContent = txt;
      const cap = document.createElement("div"); cap.className = "cap";
      cap.innerHTML = "<span>" + escapeHtml(label) + "</span><small>" + (performance.now() - t0).toFixed(0) + " ms</small>";
      card.append(pre, cap);
      const isActive = cmpKind === "algs" ? label === S.alg : cmpKind === "modes" ? label === S.mode : (label === "truecolor" ? !S.palette : label === (S.palette === "auto" ? "auto:8" : S.palette));
      card.classList.toggle("active", isActive);
      card.addEventListener("click", () => {
        if (cmpKind === "algs") S.alg = label;
        else if (cmpKind === "modes") S.mode = label;
        else if (label === "truecolor") S.palette = "";
        else if (label.startsWith("auto")) { S.palette = "auto"; S.autoN = 8; }
        else S.palette = label;
        if (cmpKind === "palettes" && !(S.mode === "ansi" || S.mode === "color")) S.mode = "ansi";
        syncAll(); markPreset(null);
        document.querySelector('#tabs button[data-tab="art"]').click();
      });
      g.appendChild(card);
    }
  }
  for (const [id, k] of [["cmpAlgs", "algs"], ["cmpModes", "modes"], ["cmpPalettes", "palettes"]]) {
    $(id).addEventListener("click", () => { cmpKind = k; ["cmpAlgs", "cmpModes", "cmpPalettes"].forEach((x) => $(x).classList.toggle("active", x === id)); renderCompare(); });
  }
  $("cmpRefresh").addEventListener("click", renderCompare);

  // ------------------------------------------------ scene tab
  Object.keys(Scene.EXAMPLES).forEach((k) => opt($("sceneExample"), k));
  $("sceneSrc").value = Scene.EXAMPLES.house;
  let lastSceneImg = null;
  function renderScene() {
    const t0 = performance.now();
    try {
      lastSceneImg = Scene.draw($("sceneSrc").value, { px: 4 });
      const opts = artOpts(); opts.width = Math.min(opts.width, 120);
      const art = finish(codec.render(lastSceneImg, opts));
      const pre = $("sceneArt");
      pre.classList.toggle("blocky", ["ansi", "half", "quadrant", "sextant"].includes(S.mode));
      if (/\x1b\[/.test(art)) pre.innerHTML = ansiToHtml(art); else pre.textContent = art;
      $("sceneInfo").textContent = lastSceneImg.width + "×" + lastSceneImg.height + " px scene → " + S.mode + " · " + (performance.now() - t0).toFixed(0) + " ms · ditherlab draw scene.txt --mode " + S.mode + " -w " + opts.width;
    } catch (e) { $("sceneArt").textContent = "error: " + e.message; $("sceneInfo").textContent = e.message; }
  }
  $("sceneExample").addEventListener("change", () => { $("sceneSrc").value = Scene.EXAMPLES[$("sceneExample").value]; renderScene(); });
  $("sceneSrc").addEventListener("input", () => { clearTimeout(pending); pending = setTimeout(renderScene, 200); });
  $("sceneUse").addEventListener("click", () => { if (lastSceneImg) { stopMotion(); setImage(lastSceneImg, "scene"); document.querySelector('#tabs button[data-tab="art"]').click(); } });
  $("sceneCopy").addEventListener("click", () => copyText(codec.stripAnsi($("sceneArt").textContent), $("sceneCopy")));

  // ------------------------------------------------ render: 3D
  let spinTimer = 0, spinT = 0, last3d = null;
  function render3d() {
    const shape = $("shape3d").value;
    const rx = Number($("rx").value) / 100 + spinT * 0.9, ry = Number($("ry").value) / 100 + spinT * 1.7;
    const t0 = performance.now();
    const txt3 = $("text3d").value.trim();
    const objects = txt3 ? [{ shape: "text", field: Scene.textField(txt3), depth: 0.45 }] : null;
    const img = core.render3d({ shape, objects, rx, ry, zoom: Number($("zoom3d").value) / 100, width: 200, height: 200 });
    last3d = img;
    const opts = artOpts(); opts.width = Math.min(opts.width, 120);
    let txt;
    try { txt = finish(codec.render(img, opts)); } catch (e) { txt = "error: " + e.message; }
    const pre = $("art3d");
    pre.classList.toggle("blocky", ["ansi", "half", "quadrant", "sextant"].includes(S.mode));
    if (/\x1b\[/.test(txt)) pre.innerHTML = ansiToHtml(txt); else pre.textContent = txt;
    $("info3d").textContent = shape + " · rx " + rx.toFixed(2) + " ry " + ry.toFixed(2) + " · " + S.mode + " · " + (performance.now() - t0).toFixed(0) + " ms · ditherlab 3d " + shape + " --rx " + rx.toFixed(2) + " --ry " + ry.toFixed(2) + " --mode " + S.mode + " -w " + opts.width;
  }
  for (const id of ["shape3d", "rx", "ry", "zoom3d", "text3d"]) $(id).addEventListener("input", () => { if (activeTab === "3d") render3d(); });
  $("spin3d").addEventListener("change", () => {
    clearInterval(spinTimer);
    if ($("spin3d").checked) spinTimer = setInterval(() => { spinT += 0.04; if (activeTab === "3d") render3d(); }, 80);
  });
  $("use3d").addEventListener("click", () => { if (last3d) { stopMotion(); setImage(last3d, "3d " + $("shape3d").value); document.querySelector('#tabs button[data-tab="art"]').click(); } });
  $("copy3d").addEventListener("click", () => copyText(codec.stripAnsi($("art3d").textContent), $("copy3d")));

  // ------------------------------------------------ diagram / table / tree / box / lint
  const DG_EXAMPLES = {
    flow: "graph TD\n  A[Start] --> B{Logged in?}\n  B -->|yes| C[Dashboard]\n  B -->|no| D[Login form]\n  D --> E[Submit]\n  E --> B\n  C --> F((Done))",
    sequence: "sequenceDiagram\n  autonumber\n  participant U as User\n  participant S as Server\n  U->>S: POST /login\n  activate S\n  S-->>U: 200 + token\n  deactivate S\n  Note over U,S: session starts\n  loop poll\n    U-)S: GET /events\n  end",
    state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running: start\n  Running --> Idle: stop\n  Running --> [*]",
    timeline: "timeline\n  title ditherlab\n  v0.1 : dithering core\n  v0.9 : figlet : diagrams\n  v0.11 : motion engine\n  v0.12 : sequence, charts",
    mindmap: "mindmap\n  root((ditherlab))\n    Art\n      braille\n      symbols\n    Diagrams\n      flowchart\n      sequence\n    Motion\n      cameras\n    Agents",
    chart: "lang,share\nJS,62\nPython,51\nRust,13\nGo,11",
    table: "| Mode | Detail | Color |\n|---|---:|:-:|\n| braille | 8 px/char | no |\n| symbols | 32 px/char | fg+bg |\n| ansi | 2 px/char | yes |",
    tree: "ditherlab\n  src\n    core.js\n    artcodec.js\n    diagram.js\n  web\n    app.js\n  skill\n    SKILL.md",
    box: "Text in a box.\nEvery row measured\nwith wide-char widths: 日本語 ✓",
    lint: "+------+\n| hello  |\n+-----+\n   v\n  done",
  };
  let lastDg = "";
  function renderDiagram() {
    const kind = $("dgKind").value, style = $("dgStyle").value, src = $("dgSrc").value;
    $("dgDirRow").style.display = kind === "flow" ? "" : "none";
    $("dgTitleRow").style.display = kind === "table" || kind === "box" ? "" : "none";
    $("dgFix").style.display = kind === "lint" ? "" : "none";
    $("dgAscii").style.display = kind === "lint" ? "" : "none";
    try {
      let out, info;
      const dstyle = style === "markdown" || style === "minimal" ? "single" : style;
      if (kind === "flow" || kind === "state") { out = Diagram.render(src, { style: dstyle, direction: $("dgDir").value || undefined }); info = "<code>ditherlab diagram flow.txt --style " + style + ($("dgDir").value ? " --dir " + $("dgDir").value : "") + "</code> · Mermaid " + (kind === "state" ? "stateDiagram" : "flowchart") + " or <code>a -> b: label</code> lines · subgraph…end draws containers"; }
      else if (kind === "sequence") { out = TextViz.renderSeq(src, { style: dstyle }); info = "<code>ditherlab diagram seq.mmd</code> · sequenceDiagram: messages, notes, loop/alt, activate, autonumber"; }
      else if (kind === "timeline") { out = TextViz.renderTimeline(src, { style: dstyle }); info = "<code>ditherlab diagram timeline.txt</code>"; }
      else if (kind === "mindmap") { out = TextViz.renderMindmap(src, { style: dstyle }); info = "<code>ditherlab mindmap map.txt</code> · mirrored horizontal tree"; }
      else if (kind === "chart") { out = TextViz.chart(src, { width: 60 }); info = "<code>ditherlab chart data.csv</code> · --dir TB columns, --spark"; }
      else if (kind === "table") { out = Diagram.table(src, { style, title: $("dgTitle").value || undefined }); info = "<code>ditherlab table data.csv --style " + style + "</code> · markdown, CSV/TSV or JSON in"; }
      else if (kind === "tree") { out = Diagram.tree(src, { style: style === "markdown" || style === "minimal" ? "single" : style }); info = "<code>ditherlab tree list.txt</code> · indented text, JSON, or a directory on the CLI"; }
      else if (kind === "box") { out = Diagram.box(src, { style: style === "markdown" || style === "minimal" ? "single" : style, title: $("dgTitle").value || undefined }); info = "<code>ditherlab box \"…\" --style " + style + "</code>"; }
      else { const r = Lint.lint(src); out = Lint.format(r, "pasted art"); info = r.counts.error + " error(s), " + r.counts.warning + " warning(s) · <code>ditherlab lint art.txt</code>; fix applies the safe repairs; ⇄ ascii converts line styles"; }
      lastDg = out; $("dgArt").textContent = out; $("dgInfo").innerHTML = info;
    } catch (e) { $("dgArt").textContent = "error: " + e.message; $("dgInfo").textContent = ""; }
  }
  $("dgSrc").value = DG_EXAMPLES.flow;
  $("dgKind").addEventListener("change", () => { $("dgSrc").value = DG_EXAMPLES[$("dgKind").value]; renderDiagram(); });
  for (const id of ["dgStyle", "dgDir", "dgTitle"]) $(id).addEventListener("input", renderDiagram);
  let dgPending = null;
  $("dgSrc").addEventListener("input", () => { clearTimeout(dgPending); dgPending = setTimeout(renderDiagram, 150); });
  $("dgFix").addEventListener("click", () => { const f = Lint.fix($("dgSrc").value, { pad: true, junctions: true }); $("dgSrc").value = f.text; renderDiagram(); toast(f.applied.length ? f.applied.join("; ") : "nothing to fix"); });
  $("dgAscii").addEventListener("click", () => { const s = $("dgSrc").value; $("dgSrc").value = /[─│┌┐└┘├┤┬┴┼═║╔╗╚╝╭╮╰╯━┃]/.test(s) ? Lint.toAscii(s) : Lint.toUnicode(s); renderDiagram(); });
  $("dgCopy").addEventListener("click", () => copyText(lastDg, $("dgCopy")));
  $("dgUse").addEventListener("click", () => { if (!lastDg) return; const img = codec.rasterize(lastDg, { scale: 2, font: "mono" }); stopMotion(); setImage(img, $("dgKind").value); document.querySelector('#tabs button[data-tab="art"]').click(); });
  renderDiagram();

  // ------------------------------------------------ director (fx over the current source)
  const DX = { arts: [], playing: false, timer: null, i: 0 };
  function dxSource() { return image || core.demoImage(360, 360); }
  function dxSettings() {
    const fx = Array.from(document.querySelectorAll("#dxFx button.on")).map((b) => b.dataset.fx);
    return { camera: $("dxCamera").value, reveal: $("dxReveal").value, fx, frames: Math.max(6, Math.min(120, +$("dxFrames").value || 32)), fps: Math.max(4, Math.min(30, +$("dxFps").value || 12)) };
  }
  function dxCli() {
    const s = dxSettings();
    let c = "ditherlab fx" + (image ? " photo.jpg" : " --demo") + " -w " + Math.min(S.width, 72);
    if (s.camera && s.camera !== "none") c += " --camera " + s.camera;
    if (s.reveal) c += " --reveal " + s.reveal;
    if (s.fx.length) c += " --fx " + s.fx.join(",");
    return c + " --frames " + s.frames + " --fps " + s.fps + " -o out.gif";
  }
  let dxPending = null;
  function dxRebuildNow() {
      const s = dxSettings();
      const src = dxSource();
      const opts = artOpts(); opts.width = Math.min(S.width, 72); delete opts.maxRows;
      try {
        DX.arts = Fx.frames({ camera: s.camera === "none" ? null : s.camera, reveal: s.reveal || null, fx: s.fx, frames: s.frames, seed: 7 },
          (tf) => finish(codec.render(tf(src), opts)));
      } catch (e) { $("dxArt").textContent = "error: " + e.message; return; }
      $("dxScrub").max = String(DX.arts.length - 1);
      DX.i = Math.min(DX.i, DX.arts.length - 1);
      dxShow(DX.i);
      $("dxInfo").innerHTML = "<code>" + escapeHtml(dxCli()) + "</code>";
  }
  function dxRebuild() { clearTimeout(dxPending); dxPending = setTimeout(dxRebuildNow, 120); }
  function dxShow(i) {
    DX.i = i;
    const art = DX.arts[i] || "";
    const pre = $("dxArt");
    if (/\x1b\[/.test(art)) pre.innerHTML = ansiToHtml(art); else pre.textContent = art;
    $("dxScrub").value = String(i);
    $("dxTime").textContent = (i + 1) + " / " + DX.arts.length;
  }
  function dxStop() { DX.playing = false; clearInterval(DX.timer); $("dxPlay").textContent = "▶"; }
  function dxPlay() {
    if (DX.playing) { dxStop(); return; }
    if (!DX.arts.length) return;
    DX.playing = true; $("dxPlay").textContent = "⏸";
    DX.timer = setInterval(() => { dxShow((DX.i + 1) % DX.arts.length); }, Math.round(1000 / dxSettings().fps));
  }
  // populate controls
  {
    const camSel = $("dxCamera");
    opt(camSel, "none"); for (const n of Fx.CAMERA_NAMES) opt(camSel, n);
    camSel.value = "ken-burns";
    const revSel = $("dxReveal");
    opt(revSel, ""); for (const n of Fx.REVEAL_NAMES) opt(revSel, n);
    const fxWrap = $("dxFx");
    for (const n of ["glitch"].concat(Fx.PARTICLE_NAMES)) { const b = document.createElement("button"); b.type = "button"; b.dataset.fx = n; b.textContent = n; b.addEventListener("click", () => { b.classList.toggle("on"); dxRebuild(); }); fxWrap.appendChild(b); }
    const chips = $("dxPresets");
    for (const [name, p] of Object.entries(Fx.PRESETS)) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = name;
      b.addEventListener("click", () => {
        chips.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        camSel.value = p.camera || "none"; revSel.value = p.reveal || "";
        fxWrap.querySelectorAll("button").forEach((x) => x.classList.toggle("on", (p.fx || "").split(",").includes(x.dataset.fx)));
        dxRebuild();
      });
      chips.appendChild(b);
    }
  }
  for (const id of ["dxCamera", "dxReveal", "dxFrames", "dxFps"]) $(id).addEventListener("input", () => { document.querySelectorAll("#dxPresets button").forEach((x) => x.classList.remove("on")); dxRebuild(); });
  $("dxCrt").addEventListener("change", () => $("dxStage").classList.toggle("crt", $("dxCrt").checked));
  $("dxScrub").addEventListener("input", () => { dxStop(); dxShow(+$("dxScrub").value); });
  $("dxPlay").addEventListener("click", dxPlay);
  $("dxGif").addEventListener("click", () => {
    if (!DX.arts.length) return;
    const imgs = DX.arts.map((a) => { const cv = artToCanvas(a, { size: 12 }); const ctx = cv.getContext("2d"); const d = ctx.getImageData(0, 0, cv.width, cv.height); return { data: d.data, width: d.width, height: d.height }; });
    const gif = Gif.fromImages(imgs, { delay: Math.round(100 / dxSettings().fps), maxColors: 64 });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([gif], { type: "image/gif" })); a.download = "director.gif"; a.click();
    toast("director.gif — " + DX.arts.length + " frames");
  });
  $("dxWebm").addEventListener("click", async () => {
    if (!DX.arts.length) return;
    try {
      const first = artToCanvas(DX.arts[0], { size: 12 });
      const cv = document.createElement("canvas"); cv.width = first.width; cv.height = first.height;
      const ctx = cv.getContext("2d");
      const fps = dxSettings().fps;
      const stream = cv.captureStream(fps);
      const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm" });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      const done = new Promise((res) => { rec.onstop = res; });
      rec.start();
      for (let k = 0; k < DX.arts.length; k++) {
        const f = artToCanvas(DX.arts[k], { size: 12 });
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(f, 0, 0);
        await new Promise((r) => setTimeout(r, 1000 / fps));
      }
      rec.stop(); await done;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(parts, { type: "video/webm" })); a.download = "director.webm"; a.click();
      toast("director.webm — " + DX.arts.length + " frames @ " + fps + " fps");
    } catch (e) { toast("webm recording not available here (" + (e.message || e) + ") — use export gif"); }
  });
  $("dxCast").addEventListener("click", () => {
    if (!DX.arts.length) return;
    const fps = dxSettings().fps;
    const plain = DX.arts.map((a) => codec.stripAnsi(a));
    const firstLines = plain[0].split("\n");
    const header = { version: 2, width: Math.max.apply(null, firstLines.map((l) => [...l].length)), height: firstLines.length, timestamp: Math.floor(Date.now() / 1000), title: "ditherlab director" };
    const lines = [JSON.stringify(header), JSON.stringify([0, "o", "\u001b[?25l\u001b[2J"])];
    plain.forEach((f, i) => lines.push(JSON.stringify([+(i / fps).toFixed(3), "o", "\u001b[H" + f.replace(/\n/g, "\r\n") + "\r\n"])));
    copyText(lines.join("\n"), $("dxCast"), "copied!");
  });

  // ------------------------------------------------ command palette (Ctrl+K)
  const PAL_ACTIONS = [];
  function palAction(label, k, run) { PAL_ACTIONS.push({ label, k, run }); }
  for (const t of ["art", "compare", "image", "scene", "3d", "decode", "banner", "diagram", "director", "themes"]) palAction("Go to " + t, "tab", () => document.querySelector('#tabs button[data-tab="' + t + '"]').click());
  for (const m of codec.MODES) palAction("Mode: " + m, "mode", () => { setS("mode", m); });
  for (const a of core.ALGORITHMS) palAction("Algorithm: " + a, "alg", () => { setS("alg", a); });
  palAction("Toggle light / dark", "theme", () => $("themeBtn").click());
  palAction("Copy art", "copy", () => $("copyBtn") && $("copyBtn").click());
  palAction("Copy CLI command", "copy", () => $("copyCli") && $("copyCli").click());
  let palSel = 0, palShown = [];
  function palRender(q) {
    q = q.toLowerCase();
    palShown = PAL_ACTIONS.filter((a) => a.label.toLowerCase().includes(q)).slice(0, 12);
    palSel = Math.min(palSel, Math.max(0, palShown.length - 1));
    $("palList").innerHTML = palShown.map((a, i) => '<div class="item' + (i === palSel ? " sel" : "") + '" data-i="' + i + '"><span>' + escapeHtml(a.label) + '</span><span class="k">' + a.k + "</span></div>").join("");
    for (const el of $("palList").children) el.addEventListener("click", () => { palRun(+el.dataset.i); });
  }
  function palOpen() { $("cmdk").hidden = false; $("palInput").value = ""; palSel = 0; palRender(""); $("palInput").focus(); }
  function palClose() { $("cmdk").hidden = true; }
  function palRun(i) { const a = palShown[i]; palClose(); if (a) a.run(); }
  $("palInput").addEventListener("input", () => { palSel = 0; palRender($("palInput").value); });
  $("palInput").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { palSel = Math.min(palSel + 1, palShown.length - 1); palRender($("palInput").value); e.preventDefault(); }
    else if (e.key === "ArrowUp") { palSel = Math.max(palSel - 1, 0); palRender($("palInput").value); e.preventDefault(); }
    else if (e.key === "Enter") palRun(palSel);
    else if (e.key === "Escape") palClose();
  });
  $("cmdk").addEventListener("click", (e) => { if (e.target === $("cmdk")) palClose(); });
  window.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("cmdk").hidden ? palOpen() : palClose(); } });

  // ------------------------------------------------ tabs
  for (const btn of document.querySelectorAll("#tabs button")) {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll("#tabs button").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-selected", b === btn); });
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + activeTab));
      reflectUI();
      if (activeTab === "banner") renderBanner();
      if (activeTab === "themes") renderThemes();
      schedule();
    });
  }

  // ------------------------------------------------ image / video loading
  function setImage(img, name) {
    image = img; imageName = name;
    $("filename").textContent = name + " · " + img.width + "×" + img.height;
    reflectUI(); schedule();
  }
  function loadBlob(blob, name) {
    if (!blob) return;
    if (blob.type.startsWith("video/")) { startVideo(blob, name); return; }
    if (!blob.type.startsWith("image/")) return;
    if (blob.type === "image/gif" && typeof ImageDecoder !== "undefined") { startGif(blob, name); return; }
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      stopMotion();
      const MAX = 1600, k = Math.min(1, MAX / Math.max(im.width, im.height));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
      const ctx = cv.getContext("2d"); ctx.drawImage(im, 0, 0, cv.width, cv.height);
      const d = ctx.getImageData(0, 0, cv.width, cv.height);
      setImage({ data: d.data, width: d.width, height: d.height }, name || "pasted image");
      URL.revokeObjectURL(url);
    };
    im.src = url;
  }
  function isTextFile(f) { return /\.(txt|ans|asc|nfo)$/i.test(f.name || "") || (f.type || "").startsWith("text/"); }
  $("file").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (isTextFile(f)) f.text().then(decodeFromText); else loadBlob(f, f.name);
  });
  $("useDemo").addEventListener("click", () => { stopMotion(); setImage(core.demoImage(320, 320), "demo scene"); });
  const drop = $("drop");
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
  for (const ev of ["dragover", "dragleave", "drop"]) {
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.toggle("over", ev === "dragover");
      if (ev !== "drop") return;
      const f = e.dataTransfer.files[0];
      if (!f) return;
      if (isTextFile(f)) f.text().then(decodeFromText); else loadBlob(f, f.name);
    });
  }
  function decodeFromText(t) { $("decodeIn").value = t; document.querySelector('#tabs button[data-tab="decode"]').click(); doDecode(); }
  window.addEventListener("paste", (e) => {
    if (e.target.matches("input, textarea")) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) if (it.type.startsWith("image/")) { loadBlob(it.getAsFile(), "clipboard image"); e.preventDefault(); return; }
  });

  // Motion sources: webcam, video file, animated GIF — frames flow through the same pipeline.
  const grabCanvas = document.createElement("canvas");
  function grabFrom(el, w) {
    const ctx = grabCanvas.getContext("2d");
    const vw = el.videoWidth || el.displayWidth || el.width, vh = el.videoHeight || el.displayHeight || el.height;
    if (!vw || !vh) return null;
    grabCanvas.width = w; grabCanvas.height = Math.max(1, Math.round((vh / vw) * w));
    ctx.drawImage(el, 0, 0, grabCanvas.width, grabCanvas.height);
    const d = ctx.getImageData(0, 0, grabCanvas.width, grabCanvas.height);
    return { data: d.data, width: d.width, height: d.height };
  }
  function motionLoop(getFrame, name) {
    clearTimeout(motionTimer);
    $("motion").hidden = false;
    const tick = () => {
      if (!motionSrc) return;
      if (!motionPaused) {
        const f = getFrame();
        if (f) { image = f; imageName = name; $("filename").textContent = name + " · live " + f.width + "×" + f.height; if (!inflight) renderScheduled(); }
      }
      motionTimer = setTimeout(tick, 1000 / (Number($("fps").value) || 10));
    };
    tick();
  }
  function stopMotion() {
    clearTimeout(motionTimer); motionSrc = null; motionPaused = false;
    if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
    $("cam").hidden = true; $("vid").hidden = true; $("vid").pause(); $("motion").hidden = true;
    $("camBtn").textContent = "webcam"; $("playBtn").textContent = "▶ pause";
  }
  async function startCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast("webcam not available here"); return; }
    stopMotion();
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false }); }
    catch (e) { toast("webcam blocked: " + e.message); return; }
    const v = $("cam"); v.srcObject = camStream; v.hidden = false; await v.play();
    $("camBtn").textContent = "stop";
    motionSrc = "cam";
    motionLoop(() => grabFrom(v, 320), "webcam");
  }
  function startVideo(blob, name) {
    stopMotion();
    const v = $("vid"); v.src = URL.createObjectURL(blob); v.hidden = false; v.muted = true;
    v.play().catch(() => {});
    motionSrc = "video";
    motionLoop(() => (v.readyState >= 2 ? grabFrom(v, 320) : null), name || "video");
  }
  async function startGif(blob, name) {
    stopMotion();
    try {
      const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/gif" });
      await dec.tracks.ready;
      const n = dec.tracks.selectedTrack.frameCount || 1;
      if (n <= 1) { const f = await dec.decode({ frameIndex: 0 }); setImage(grabFrom(f.image, 320), name); return; }
      let i = 0, frame = (await dec.decode({ frameIndex: 0 })).image, busy = false;
      motionSrc = "gif";
      motionLoop(() => {
        const out = grabFrom(frame, 320);
        if (!busy) { busy = true; dec.decode({ frameIndex: ++i % n }).then((r) => { frame = r.image; busy = false; }).catch(() => { busy = false; }); }
        return out;
      }, name || "gif");
    } catch (e) { toast("GIF frames unavailable: " + e.message); }
  }
  $("camBtn").addEventListener("click", () => (camStream ? stopMotion() : startCam()));
  $("playBtn").addEventListener("click", () => {
    motionPaused = !motionPaused; $("playBtn").textContent = motionPaused ? "▶ play" : "▶ pause";
    if (motionSrc === "video") { const v = $("vid"); motionPaused ? v.pause() : v.play(); }
  });

  // Record the rendered art as an animated GIF (frames straight from the preview).
  $("recBtn").addEventListener("click", async () => {
    const secs = Math.max(1, Math.min(20, Number($("recSecs").value) || 4)), fps = Math.max(1, Math.min(30, Number($("fps").value) || 10));
    const total = Math.round(secs * fps), frames = [];
    $("recBtn").classList.add("rec");
    const t0 = performance.now();
    for (let i = 0; i < total; i++) {
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + (i * 1000) / fps - performance.now())));
      const cv = artToCanvas(lastArt, { paper: S.paper, size: 12 });
      const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height);
      frames.push({ data: d.data, width: d.width, height: d.height });
      $("recBtn").textContent = "● " + (i + 1) + "/" + total;
    }
    try {
      const w = frames[0].width, h = frames[0].height;
      const same = frames.filter((f) => f.width === w && f.height === h);
      const gif = Gif.fromImages(same, { delay: Math.round(100 / fps), maxColors: 64 });
      download("ditherlab-" + S.mode + ".gif", new Blob([gif], { type: "image/gif" }));
      toast("GIF: " + same.length + " frames, " + (gif.length / 1024).toFixed(0) + " KB");
    } catch (e) { toast("GIF failed: " + e.message); }
    $("recBtn").classList.remove("rec"); $("recBtn").textContent = "● record gif";
  });

  // ------------------------------------------------ outputs
  function download(name, data, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type || "text/plain;charset=utf-8" }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function copyText(text, btn, label) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    if (btn) flash(btn, label || "copied!");
    toast(label || "copied to clipboard");
  }
  function flash(btn, label) {
    const old = btn.textContent;
    btn.textContent = label; btn.classList.add("flash");
    setTimeout(() => { btn.textContent = old; btn.classList.remove("flash"); }, 900);
  }
  let toastTimer = 0;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // The CLI line that reproduces the current settings — for humans and agents alike.
  function cliCommand() {
    const o = artOpts(), d = DEFAULTS, parts = ["ditherlab", o.mode, imageName === "demo scene" ? "--demo" : JSON.stringify(imageName)];
    parts.push("-w", o.width);
    if (o.alg !== d.alg) parts.push("-a", o.alg);
    if (o.strength !== 1) parts.push("--strength", o.strength);
    if (o.charset && o.charset !== "classic") parts.push("-c", JSON.stringify(o.charset));
    if (o.palette && (o.mode === "ansi" || o.mode === "color" || o.color)) parts.push("-p", JSON.stringify(o.palette));
    if (o.edges) parts.push("--edges");
    if (o.color) parts.push("--color");
    if (o.mode === "symbols" && S.symbolSets !== "blocks,geometric,braille") parts.push("--symbols", S.symbolSets);
    if (o.mode === "symbols" && S.mono) parts.push("--mono");
    if (o.space) parts.push("--space");
    if (S.frame) parts.push("--frame", S.frame);
    if (o.aspect !== 0.5) parts.push("--aspect", o.aspect);
    if (o.threshold !== 0.5) parts.push("--threshold", o.threshold);
    if (o.brightness) parts.push("--brightness", o.brightness);
    if (o.contrast) parts.push("--contrast", o.contrast);
    if (o.gamma !== 1) parts.push("--gamma", o.gamma);
    if (o.sharpen) parts.push("--sharpen", o.sharpen);
    if (o.blur) parts.push("--blur", o.blur);
    if (o.levels) parts.push("--levels");
    if (o.localContrast) parts.push("--clahe", o.localContrast);
    if (o.invert) parts.push("--invert");
    if (o.paper) parts.push("--paper");
    if (!o.serpentine) parts.push("--no-serpentine");
    return parts.join(" ");
  }
  $("copyArt").addEventListener("click", () => copyText(codec.stripAnsi(lastArt), $("copyArt")));
  $("autoBtn").addEventListener("click", async () => {
    const mode = S.mode === "ansi" || S.mode === "color" || S.mode === "symbols" ? "braille" : S.mode;
    $("autoBtn").classList.add("busy"); $("autoBtn").textContent = "tuning…";
    const base = {}; for (const k of ["charset", "palette", "paper", "invert", "aspect", "color", "edges", "space"]) { const o = artOpts(); if (o[k] !== undefined) base[k] = o[k]; }
    const run = () => {
      if (worker) { const id = ++workerSeq; return new Promise((res, rej) => { workerJobs.set(id, { resolve: res, reject: rej }); worker.postMessage({ id, kind: "tune", image: { data: image.data, width: image.width, height: image.height }, opts: { mode, width: S.width, base } }); }); }
      const r = Tune.tune(image, { mode, width: S.width, base }); return Promise.resolve({ best: r.best && { opts: r.best.opts, score: r.best.score }, tried: r.tried });
    };
    try {
      const r = await run();
      if (r.best) {
        const o = r.best.opts;
        Object.assign(S, { mode, alg: o.alg, contrast: o.contrast, sharpen: o.sharpen, threshold: o.threshold, strength: o.strength });
        if (o.charset) { S.charset = codec.CHARSETS[o.charset] ? o.charset : S.charset; }
        syncAll(); markPreset(null); render();
        toast("auto: best of " + r.tried + " · score " + r.best.score.toFixed(3) + " · " + o.alg + " c" + o.contrast + " s" + o.sharpen);
      }
    } catch (e) { toast("auto failed: " + e.message); }
    $("autoBtn").classList.remove("busy"); $("autoBtn").textContent = "auto ✦";
  });
  $("copyCli").addEventListener("click", () => copyText(cliCommand(), $("copyCli"), "CLI copied"));
  $("dlMenuBtn").addEventListener("click", (e) => { e.stopPropagation(); $("dlMenuBtn").parentElement.classList.toggle("open"); });
  document.addEventListener("click", () => $("dlMenuBtn").parentElement.classList.remove("open"));
  for (const b of document.querySelectorAll("#dlMenu button")) {
    b.addEventListener("click", () => {
      const kind = b.dataset.dl, base = "ditherlab-" + S.mode;
      if (kind === "txt") download(base + ".txt", codec.stripAnsi(lastArt) + "\n");
      else if (kind === "ans") download(base + ".ans", lastArt + "\n");
      else if (kind === "html") download(base + ".html", codec.toHtml(lastArt, { paper: S.paper, fontSize: 12 }), "text/html");
      else if (kind === "svg") download(base + ".svg", codec.toSvg(lastArt, { paper: S.paper, fontSize: 12 }), "image/svg+xml");
      else if (kind === "png") artToCanvas(lastArt, { paper: S.paper }).toBlob((blob) => download(base + ".png", blob));
      else if (kind === "atlas") { const a = fontAtlas(); download("font-" + a.font.replace(/\s+/g, "-").toLowerCase() + ".json", JSON.stringify(a), "application/json"); toast("atlas of " + a.font + " — install with: ditherlab font <file>"); }
    });
  }

  // Text art → canvas using the real monospace font (exported PNGs match the preview).
  function artToCanvas(text, opts) {
    const size = opts.size || 14, lines = text.split("\n"), cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    const font = size + "px " + getComputedStyle($("art")).fontFamily;
    ctx.font = font;
    const cw = ctx.measureText("█").width || size * 0.6, lh = size;
    const cols = Math.max.apply(null, lines.map((l) => [...codec.stripAnsi(l)].length).concat([1]));
    const pad = 16;
    cv.width = Math.ceil(cols * cw + pad * 2); cv.height = Math.ceil(lines.length * lh + pad * 2);
    ctx.fillStyle = opts.paper ? "#f4f1ea" : "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = font; ctx.textBaseline = "top";
    lines.forEach((line, i) => {
      let x = pad;
      for (const r of codec.parseAnsiLine(line)) {
        const chars = [...r.text];
        if (r.bg) { ctx.fillStyle = "rgb(" + r.bg.join(",") + ")"; ctx.fillRect(x, pad + i * lh, chars.length * cw, lh); }
        ctx.fillStyle = r.fg ? "rgb(" + r.fg.join(",") + ")" : opts.paper ? "#1a1a1a" : "#e8e8e8";
        chars.forEach((ch, j) => ctx.fillText(ch, x + j * cw, pad + i * lh));
        x += chars.length * cw;
      }
    });
    return cv;
  }

  $("zoom").addEventListener("input", () => { $("zoomOut").textContent = $("zoom").value; $("art").style.fontSize = $("zoom").value + "px"; drawSource(); });
  $("fitBtn").addEventListener("click", () => {
    const cols = [...codec.stripAnsi(lastArt.split("\n")[0] || "")].length || 1;
    const avail = $("stage").clientWidth - 40;
    const px = Math.max(3, Math.min(28, Math.floor(avail / (cols * 0.6))));
    $("zoom").value = px; $("zoomOut").textContent = px; $("art").style.fontSize = px + "px"; drawSource();
  });

  // ------------------------------------------------ decode
  function doDecode() {
    const src = $("decodeIn").value;
    if (!src.trim()) { $("decodeInfo").textContent = "nothing to decode"; return; }
    try {
      const r = codec.decode(src, { kind: $("decodeKind").value || undefined, paper: S.paper });
      decodedRaw = r.image; applyUndither();
      $("decodeInfo").textContent = "detected " + r.kind + " art → " + r.image.width + "×" + r.image.height + " px";
      $("dlDecoded").disabled = false; $("reencodeBtn").disabled = false;
    } catch (e) { $("decodeInfo").textContent = "error: " + e.message; }
  }
  function applyUndither() {
    if (!decodedRaw) return;
    const sigma = Number($("undither").value) / 10;
    $("unditherOut").textContent = sigma.toFixed(1);
    decoded = sigma > 0 ? core.blurRGBA(decodedRaw, sigma) : decodedRaw;
    drawTo($("decodeCanvas"), decoded);
  }
  $("decodeBtn").addEventListener("click", doDecode);
  $("decodeIn").addEventListener("input", () => { clearTimeout(pending); pending = setTimeout(doDecode, 300); });
  $("undither").addEventListener("input", applyUndither);
  $("dlDecoded").addEventListener("click", () => $("decodeCanvas").toBlob((b) => download("decoded.png", b)));
  $("reencodeBtn").addEventListener("click", () => { if (decoded) { stopMotion(); setImage(decoded, "decoded art"); document.querySelector('#tabs button[data-tab="art"]').click(); } });

  // ------------------------------------------------ banner (bitmap font, or any browser font → current mode)
  if (typeof Figlet !== "undefined") for (const n of Figlet.names()) { const o = document.createElement("option"); o.value = "figlet:" + n; o.textContent = n; $("figletFonts").appendChild(o); }
  function renderBanner() {
    const text = $("bannerText").value || " ", font = $("bannerFont").value, bitmap = font === "bitmap";
    const fig = font.startsWith("figlet:") ? font.slice(7) : null;
    $("bannerStyleRow").style.display = bitmap || font === "mono" ? "" : "none";
    $("bannerCharRow").style.display = bitmap || font === "mono" ? "" : "none";
    try {
      if (fig) {
        $("banner").textContent = Figlet.render(text, Figlet.font(fig), { width: 0 });
        $("bannerInfo").innerHTML = "FIGlet " + fig + " (" + Figlet.font(fig).height + " rows, full smushing) · <code>ditherlab figlet " + escapeHtml(JSON.stringify(text)) + " -f " + fig + "</code>";
        return;
      }
      if (bitmap || font === "mono") {
        $("banner").textContent = finish(codec.renderBanner(text, { style: $("bannerStyle").value, scale: Number($("bannerScale").value) || 1, char: $("bannerChar").value || "█", font: font === "mono" ? "mono" : undefined }));
        $("bannerInfo").innerHTML = (font === "mono" ? "8×16 mono atlas" : "5×7 bitmap font") + " · <code>ditherlab text " + escapeHtml(JSON.stringify(text)) + ($("bannerStyle").value !== "block" ? " --style " + $("bannerStyle").value : "") + (font === "mono" ? " --font mono" : "") + "</code>";
        return;
      }
      const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
      const px = 120 * (Number($("bannerScale").value) || 1);
      ctx.font = "bold " + px + "px " + font;
      const w = Math.ceil(ctx.measureText(text).width + px * 0.4), h = Math.ceil(px * 1.35);
      cv.width = w; cv.height = h;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff"; ctx.font = "bold " + px + "px " + font; ctx.textBaseline = "middle"; ctx.fillText(text, px * 0.2, h / 2);
      const d = ctx.getImageData(0, 0, w, h);
      const opts = artOpts(); opts.width = Math.min(S.width, 140);
      const art = finish(codec.render({ data: d.data, width: w, height: h }, opts));
      const pre = $("banner");
      if (/\x1b\[/.test(art)) pre.innerHTML = ansiToHtml(art); else pre.textContent = art;
      $("bannerInfo").textContent = "browser font → " + S.mode + " · " + opts.width + " cols · the banner went through the same pipeline as any image";
    } catch (e) { $("banner").textContent = "error: " + e.message; }
  }
  for (const id of ["bannerText", "bannerFont", "bannerStyle", "bannerScale", "bannerChar"]) $(id).addEventListener("input", renderBanner);
  $("copyBanner").addEventListener("click", () => copyText(codec.stripAnsi($("banner").textContent), $("copyBanner")));

  // ------------------------------------------------ themes tab
  function renderThemes() {
    const list = $("themeList"); list.innerHTML = "";
    const items = themesData.length ? themesData : Object.keys(PRESETS).map((k) => ({ name: k, settings: PRESETS[k], description: "built-in preset (serve the UI over http to load skill/themes.json)" }));
    for (const t of items) {
      const card = document.createElement("div"); card.className = "card theme-card";
      const s = t.settings || {};
      const flags = Object.keys(s).map((k) => (typeof s[k] === "boolean" ? (s[k] ? "--" + k : "") : "--" + k + " " + s[k])).filter(Boolean).join(" ");
      let html = "<div class='body'><h3><span>" + escapeHtml(t.name) + "</span><button>apply</button></h3>";
      if (t.description) html += "<div>" + escapeHtml(t.description) + "</div>";
      if (t.use_when) html += "<div><b>use when:</b> " + escapeHtml(t.use_when) + "</div>";
      html += "<code>" + escapeHtml(flags) + "</code>";
      if (t.freehand) {
        if (t.freehand.ramp) html += "<div><b>freehand ramp:</b> <code>" + escapeHtml(JSON.stringify(t.freehand.ramp)) + "</code></div>";
        if (t.freehand.strokes) html += "<div><b>strokes:</b> " + escapeHtml(t.freehand.strokes) + "</div>";
        if (t.freehand.rules && t.freehand.rules.length) html += "<ul>" + t.freehand.rules.map((r) => "<li>" + escapeHtml(r) + "</li>").join("") + "</ul>";
      }
      html += "</div>";
      card.innerHTML = html;
      card.querySelector("button").addEventListener("click", () => { applyPreset(t.name, t.settings); document.querySelector('#tabs button[data-tab="art"]').click(); });
      list.appendChild(card);
    }
  }
  $("saveThemeBtn").addEventListener("click", () => {
    const name = prompt("theme name (kebab-case):", "my-theme");
    if (!name) return;
    const desc = prompt("one-line description:", "") || "";
    const o = artOpts(), settings = {};
    for (const k of Object.keys(o)) if (o[k] !== undefined && o[k] !== DEFAULTS[k] && k !== "serpentine") settings[k] = o[k];
    if (S.frame) settings.frame = S.frame;
    const theme = { name, description: desc, use_when: "", settings, freehand: { ramp: "", strokes: "", rules: [] }, example_command: "ditherlab " + o.mode + " image.png --theme " + name };
    download(name + ".theme.json", JSON.stringify({ themes: [theme] }, null, 2), "application/json");
    toast("theme JSON downloaded — merge it into ~/.ditherlab/themes.json or skill/themes.json");
  });

  // ------------------------------------------------ theme, share link, keys, PWA
  const THEME_KEY = "ditherlab.theme";
  function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* private mode */ } }
  try { if (localStorage.getItem(THEME_KEY) === "light") setTheme("light"); } catch (e) { /* ignore */ }
  $("themeBtn").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));
  function encodeState() {
    const diff = {};
    for (const k of Object.keys(DEFAULTS)) if (S[k] !== DEFAULTS[k]) diff[k] = S[k];
    return Object.keys(diff).length ? "#" + encodeURIComponent(JSON.stringify(diff)) : "";
  }
  function decodeState() {
    if (!location.hash || location.hash.length < 3) return false;
    try { Object.assign(S, DEFAULTS, JSON.parse(decodeURIComponent(location.hash.slice(1)))); return true; } catch (e) { return false; }
  }
  $("shareBtn").addEventListener("click", () => {
    const url = location.href.split("#")[0] + encodeState();
    history.replaceState(null, "", url);
    copyText(url, null, "share link copied (settings only, not the image)");
  });
  $("resetTone").addEventListener("click", () => { for (const k of ["brightness", "contrast", "gamma", "sharpen", "blur", "invert", "paper", "levels", "localContrast"]) S[k] = DEFAULTS[k]; syncAll(); schedule(); });
  $("copyImg").addEventListener("click", async () => {
    try {
      const blob = await new Promise((res) => artToCanvas(lastArt, { paper: S.paper }).toBlob(res, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      flash($("copyImg"), "copied!"); toast("PNG copied to the clipboard");
    } catch (e) { toast("image clipboard not available here (" + (e.message || e) + ") — use download ▾ → .png"); }
  });
  $("copyMd").addEventListener("click", () => {
    const plain = codec.stripAnsi(lastArt);
    const md = "```\n" + plain + "\n```\n\n<sub>`" + cliCommand() + "` — made with [ditherlab](https://github.com/daronthedragon/ditherlab).</sub>\n";
    copyText(md, $("copyMd"), "README snippet copied");
  });
  window.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select")) return;
    if (e.key === "c" && !e.ctrlKey && !e.metaKey && activeTab === "art") $("copyArt").click();
    if (e.key === "t") $("themeBtn").click();
    if (e.key === "f") $("fitBtn").click();
    if (e.key === "d") $("useDemo").click();
  });
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  let themesReady = Promise.resolve(false);
  if (location.protocol !== "file:") {
    themesReady = fetch("../skill/themes.json").then((r) => r.json()).then((j) => {
      themesData = j.themes || []; buildPresetChips(); if (activeTab === "themes") renderThemes(); return true;
    }).catch(() => false);
  }

  // ------------------------------------------------ go
  window.__ditherlab = { render, renderImage, renderBanner, doDecode, renderCompare, render3d, renderThemes, renderScene, renderDiagram, dxRebuildNow, dxState: DX, fontAtlas, state: S, applyPreset, artOpts, cliCommand, core, codec, scene: Scene, tune: Tune, diagram: Diagram, lint: Lint, figlet: Figlet, setImage, themesReady: () => themesReady };
  decodeState();
  syncAll();
  $("art").style.fontSize = $("zoom").value + "px";
  render();
  renderBanner();
  requestAnimationFrame(() => $("fitBtn").click());
})();
