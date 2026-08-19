/* ditherlab web UI — a thin, stateful skin over the shared core. No deps. */
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const core = DitherCore, codec = ArtCodec;

  // ------------------------------------------------ state
  const DEFAULTS = {
    mode: "braille", width: 100, aspect: 0.5, alg: "floyd-steinberg", strength: 1, threshold: 0.5,
    serpentine: true, charset: "classic", customCharset: "", palette: "", autoN: 8,
    edges: false, space: false, brightness: 0, contrast: 0, gamma: 1, sharpen: 0, blur: 0,
    invert: false, paper: false,
  };
  const S = Object.assign({}, DEFAULTS);     // settings
  let image = core.demoImage(320, 320);      // current source (RGBA)
  let imageName = "demo scene";
  let lastArt = "", decoded = null, decodedRaw = null, activeTab = "art", view = "art";
  let camStream = null, camTimer = 0;

  // ------------------------------------------------ presets
  const PRESETS = {
    "braille photo": { mode: "braille", alg: "floyd-steinberg", width: 110, contrast: 0.15, sharpen: 0.6 },
    "classic ascii": { mode: "ascii", charset: "classic", alg: "atkinson", width: 90, contrast: 0.1 },
    "dense ramp": { mode: "ascii", charset: "dense", alg: "none", width: 110, contrast: 0.1, sharpen: 0.4 },
    "1-bit mac": { mode: "quadrant", alg: "atkinson", width: 90, threshold: 0.5 },
    "newsprint": { mode: "half", alg: "halftone8", width: 100 },
    "blue noise": { mode: "braille", alg: "bluenoise", width: 100 },
    "hilbert": { mode: "half", alg: "riemersma", width: 100 },
    "game boy": { mode: "ansi", palette: "gb", alg: "bayer4", width: 90 },
    "pico-8": { mode: "ansi", palette: "pico8", alg: "floyd-steinberg", width: 90 },
    "c64": { mode: "ansi", palette: "c64", alg: "atkinson", width: 90 },
    "truecolor": { mode: "ansi", palette: "", width: 100 },
    "color ascii": { mode: "color", charset: "classic", palette: "", width: 100, contrast: 0.1 },
    "sketch": { mode: "edge", threshold: 0.18, width: 100, blur: 0.6 },
    "sketch + shade": { mode: "ascii", edges: true, charset: "classic", alg: "atkinson", width: 100 },
    "amber crt": { mode: "color", palette: "amber", charset: "blocks", width: 100 },
  };

  // ------------------------------------------------ populate controls
  const opt = (sel, value, label) => { const o = document.createElement("option"); o.value = value; o.textContent = label || value; sel.appendChild(o); };
  codec.MODES.forEach((m) => opt($("mode"), m));
  core.ALGORITHMS.forEach((a) => opt($("alg"), a));
  Object.keys(codec.CHARSETS).forEach((c) => opt($("charset"), c, c + "  " + codec.CHARSETS[c].trim().slice(0, 12)));
  opt($("palette"), "", "truecolor (no palette)");
  Object.keys(core.PALETTES).forEach((p) => opt($("palette"), p, p + " (" + core.PALETTES[p].length + ")"));
  opt($("palette"), "auto", "auto — median cut from image");
  codec.BANNER_STYLES.forEach((s) => opt($("bannerStyle"), s));
  Object.keys(PRESETS).forEach((name) => {
    const b = document.createElement("button");
    b.textContent = name; b.dataset.preset = name;
    b.addEventListener("click", () => applyPreset(name));
    $("presets").appendChild(b);
  });

  // ------------------------------------------------ settings ⇄ controls
  const BIND = {
    mode: ["mode", "value"], width: ["width", "num"], aspect: ["aspect", "num100"], alg: ["alg", "value"],
    strength: ["strength", "num100"], threshold: ["threshold", "num100"], serpentine: ["serpentine", "bool"],
    charset: ["charset", "value"], customCharset: ["customCharset", "value"], palette: ["palette", "value"],
    autoN: ["autoN", "num"], edges: ["edges", "bool"], space: ["space", "bool"],
    brightness: ["brightness", "num100"], contrast: ["contrast", "num100"], gamma: ["gamma", "num100"],
    sharpen: ["sharpen", "num100"], blur: ["blur", "num10"], invert: ["invert", "bool"], paper: ["paper", "bool"],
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
    else if (kind === "value") el.value = S[key];
    else el.value = Math.round(S[key] * SCALE[kind]);
    const out = $(id + "Out");
    if (out) out.textContent = fmt(key, S[key]);
  }
  function fmt(key, v) {
    if (key === "width" || key === "autoN") return String(v);
    if (key === "gamma" || key === "sharpen" || key === "blur") return Number(v).toFixed(1);
    return Number(v).toFixed(2);
  }
  function syncAll() { for (const k of Object.keys(BIND)) writeControl(k); reflectUI(); }

  for (const key of Object.keys(BIND)) {
    $(BIND[key][0]).addEventListener("input", () => {
      S[key] = readControl(key);
      const out = $(BIND[key][0] + "Out");
      if (out) out.textContent = fmt(key, S[key]);
      markPreset(null);
      reflectUI();
      schedule();
    });
  }

  // Show only the controls that matter for the current mode.
  function reflectUI() {
    const m = S.mode;
    const usesCharset = m === "ascii" || m === "blocks" || m === "color";
    const usesPalette = m === "ansi" || m === "color" || activeTab === "image";
    const usesDither = m !== "edge";
    $("charsetRow").style.display = usesCharset ? "" : "none";
    $("paletteRow").style.display = usesPalette ? "" : "none";
    $("autoNRow").style.display = S.palette === "auto" ? "" : "none";
    $("edges").parentElement.style.display = m === "ascii" || m === "color" || m === "blocks" ? "" : "none";
    $("space").parentElement.style.display = m === "braille" ? "" : "none";
    $("strength").parentElement.style.display = usesDither ? "" : "none";
    $("serpentine").parentElement.style.display = usesDither ? "" : "none";
    $("thresholdOut").parentElement.querySelector("output").textContent = fmt("threshold", S.threshold);
    $("modeDesc").textContent = codec.MODE_INFO[m];
    // palette swatches
    const sw = $("swatches"); sw.innerHTML = "";
    if (S.palette) {
      try {
        const pal = core.resolvePalette(paletteSpec(), image);
        pal.forEach((c) => { const s = document.createElement("span"); s.style.background = "rgb(" + c.join(",") + ")"; sw.appendChild(s); });
      } catch (e) { /* ignore */ }
    }
  }
  function paletteSpec() { return S.palette === "auto" ? "auto:" + S.autoN : S.palette || undefined; }

  function applyPreset(name) {
    Object.assign(S, DEFAULTS, PRESETS[name]);
    syncAll(); markPreset(name); schedule();
  }
  function markPreset(name) {
    document.querySelectorAll("#presets button").forEach((b) => b.classList.toggle("active", b.dataset.preset === name));
  }

  // ------------------------------------------------ render options
  function artOpts() {
    return {
      mode: S.mode, width: S.width, aspect: S.aspect, alg: S.alg, strength: S.strength, threshold: S.threshold,
      serpentine: S.serpentine,
      charset: [...S.customCharset].length >= 2 ? S.customCharset : S.charset,
      palette: paletteSpec(), edges: S.edges, space: S.space,
      brightness: S.brightness, contrast: S.contrast, gamma: S.gamma, sharpen: S.sharpen, blur: S.blur,
      invert: S.invert, paper: S.paper,
    };
  }

  // ------------------------------------------------ render: text art
  let pending = 0;
  function schedule() { clearTimeout(pending); pending = setTimeout(render, 16); }
  function render() {
    if (activeTab === "image") { renderImage(); return; }
    if (activeTab !== "art") return;
    const opts = artOpts();
    const t0 = performance.now();
    let text;
    try { text = codec.render(image, opts); }
    catch (e) { $("art").textContent = "error: " + e.message; return; }
    lastArt = text;
    const pre = $("art");
    pre.classList.toggle("paper", opts.paper);
    pre.classList.toggle("blocky", opts.mode === "ansi" || opts.mode === "half" || opts.mode === "quadrant" || opts.mode === "sextant");
    if (opts.mode === "ansi" || opts.mode === "color") pre.innerHTML = ansiToHtml(text);
    else pre.textContent = text;
    const lines = text.split("\n");
    const cols = [...codec.stripAnsi(lines[0] || "")].length;
    $("artInfo").innerHTML =
      cols + "×" + lines.length + " chars · " + (performance.now() - t0).toFixed(0) + " ms · " +
      "<code>" + escapeHtml(cliCommand()) + "</code>";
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
    if (view === "art") { cv.hidden = true; return; }
    cv.hidden = false;
    const w = Math.max(1, pre.scrollWidth - 32), h = Math.max(1, pre.scrollHeight - 32);
    cv.width = image.width; cv.height = image.height;
    cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    $("stage").classList.toggle("split", view === "split");
    pre.style.visibility = view === "source" ? "hidden" : "visible";
  }
  for (const [id, v] of [["viewArt", "art"], ["viewSrc", "source"], ["viewSplit", "split"]]) {
    $(id).addEventListener("click", () => {
      view = v;
      ["viewArt", "viewSrc", "viewSplit"].forEach((x) => $(x).classList.toggle("active", x === id));
      drawSource();
    });
  }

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
    const out = core.ditherRGB(src, { alg: opts.alg, palette: opts.palette || "bw", strength: opts.strength, serpentine: opts.serpentine });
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
    const k = Math.max(1, Math.min(16, Number($("pxScale").value) || 1));
    const c = $("ditherCanvas");
    if (k === 1) { c.toBlob((b) => download("ditherlab.png", b)); return; }
    const big = document.createElement("canvas");
    big.width = c.width * k; big.height = c.height * k;
    const ctx = big.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, big.width, big.height);
    big.toBlob((b) => download("ditherlab@" + k + "x.png", b));
  });

  // ------------------------------------------------ tabs
  for (const btn of document.querySelectorAll("#tabs button")) {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll("#tabs button").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-selected", b === btn); });
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + activeTab));
      reflectUI();
      if (activeTab === "banner") renderBanner();
      schedule();
    });
  }

  // ------------------------------------------------ image loading
  function setImage(img, name) {
    image = img; imageName = name;
    $("filename").textContent = name + " · " + img.width + "×" + img.height;
    reflectUI(); schedule();
  }
  function loadBlob(blob, name) {
    if (!blob || !blob.type.startsWith("image/")) return;
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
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
  $("file").addEventListener("change", (e) => loadBlob(e.target.files[0], e.target.files[0] && e.target.files[0].name));
  $("useDemo").addEventListener("click", () => { stopCam(); setImage(core.demoImage(320, 320), "demo scene"); });
  const drop = $("drop");
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
  for (const ev of ["dragover", "dragleave", "drop"]) {
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.toggle("over", ev === "dragover");
      if (ev !== "drop") return;
      const f = e.dataTransfer.files[0];
      if (!f) return;
      if (f.type.startsWith("image/")) loadBlob(f, f.name);
      else if (/\.(txt|ans|asc|nfo)$/i.test(f.name) || f.type.startsWith("text/")) {
        f.text().then((t) => { $("decodeIn").value = t; document.querySelector('#tabs button[data-tab="decode"]').click(); doDecode(); });
      }
    });
  }
  window.addEventListener("paste", (e) => {
    if (e.target === $("decodeIn") || e.target === $("bannerText") || e.target === $("customCharset")) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) if (it.type.startsWith("image/")) { loadBlob(it.getAsFile(), "clipboard image"); e.preventDefault(); return; }
  });

  // ------------------------------------------------ webcam
  async function startCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast("webcam not available here"); return; }
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    } catch (e) { toast("webcam blocked: " + e.message); return; }
    const v = $("cam"); v.srcObject = camStream; v.hidden = false; await v.play();
    $("camShot").hidden = false; $("camBtn").textContent = "stop";
    const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    const tick = () => {
      if (!camStream) return;
      cv.width = 320; cv.height = Math.round((v.videoHeight / v.videoWidth) * 320) || 240;
      ctx.drawImage(v, 0, 0, cv.width, cv.height);
      const d = ctx.getImageData(0, 0, cv.width, cv.height);
      image = { data: d.data, width: d.width, height: d.height }; imageName = "webcam";
      $("filename").textContent = "webcam · live";
      render();
      camTimer = setTimeout(tick, 120);
    };
    tick();
  }
  function stopCam() {
    if (!camStream) return;
    clearTimeout(camTimer);
    camStream.getTracks().forEach((t) => t.stop()); camStream = null;
    $("cam").hidden = true; $("camShot").hidden = true; $("camBtn").textContent = "webcam";
  }
  $("camBtn").addEventListener("click", () => (camStream ? stopCam() : startCam()));
  $("camShot").addEventListener("click", () => { const snap = image; stopCam(); setImage(snap, "webcam frame"); });

  // ------------------------------------------------ outputs
  function download(name, data, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type || "text/plain;charset=utf-8" }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function copyText(text, btn, label) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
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
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 1600);
  }

  // The CLI line that reproduces the current settings — for humans and agents alike.
  function cliCommand() {
    const o = artOpts(), d = DEFAULTS, parts = ["ditherlab", o.mode, imageName === "demo scene" ? "--demo" : JSON.stringify(imageName)];
    parts.push("-w", o.width);
    if (o.alg !== d.alg) parts.push("-a", o.alg);
    if (o.strength !== 1) parts.push("--strength", o.strength);
    if ((o.mode === "ascii" || o.mode === "color") && o.charset !== "classic") parts.push("-c", JSON.stringify(o.charset));
    if (o.palette && (o.mode === "ansi" || o.mode === "color")) parts.push("-p", o.palette);
    if (o.edges) parts.push("--edges");
    if (o.space) parts.push("--space");
    if (o.aspect !== 0.5) parts.push("--aspect", o.aspect);
    if (o.threshold !== 0.5) parts.push("--threshold", o.threshold);
    if (o.brightness) parts.push("--brightness", o.brightness);
    if (o.contrast) parts.push("--contrast", o.contrast);
    if (o.gamma !== 1) parts.push("--gamma", o.gamma);
    if (o.sharpen) parts.push("--sharpen", o.sharpen);
    if (o.blur) parts.push("--blur", o.blur);
    if (o.invert) parts.push("--invert");
    if (o.paper) parts.push("--paper");
    if (!o.serpentine) parts.push("--no-serpentine");
    return parts.join(" ");
  }

  $("copyArt").addEventListener("click", () => copyText(codec.stripAnsi(lastArt), $("copyArt")));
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
    });
  }

  // Text art → canvas using the real monospace font (so exported PNGs match the preview).
  function artToCanvas(text, opts) {
    const size = 14, lines = text.split("\n"), cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    ctx.font = size + "px " + getComputedStyle($("art")).fontFamily;
    const cw = ctx.measureText("█").width || size * 0.6, lh = size;
    const cols = Math.max.apply(null, lines.map((l) => [...codec.stripAnsi(l)].length).concat([1]));
    const pad = 16;
    cv.width = Math.ceil(cols * cw + pad * 2); cv.height = Math.ceil(lines.length * lh + pad * 2);
    ctx.fillStyle = opts.paper ? "#f4f1ea" : "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = size + "px " + getComputedStyle($("art")).fontFamily; ctx.textBaseline = "top";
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

  // zoom + fit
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
  $("reencodeBtn").addEventListener("click", () => {
    if (!decoded) return;
    setImage(decoded, "decoded art");
    document.querySelector('#tabs button[data-tab="art"]').click();
  });

  // ------------------------------------------------ banner
  function renderBanner() {
    try {
      $("banner").textContent = codec.renderBanner($("bannerText").value || " ", {
        style: $("bannerStyle").value, scale: Number($("bannerScale").value) || 1, char: $("bannerChar").value || "█",
      });
    } catch (e) { $("banner").textContent = "error: " + e.message; }
  }
  for (const id of ["bannerText", "bannerStyle", "bannerScale", "bannerChar"]) $(id).addEventListener("input", renderBanner);
  $("copyBanner").addEventListener("click", () => copyText($("banner").textContent, $("copyBanner")));

  // ------------------------------------------------ theme, share link, keys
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
    try { Object.assign(S, DEFAULTS, JSON.parse(decodeURIComponent(location.hash.slice(1)))); return true; }
    catch (e) { return false; }
  }
  $("shareBtn").addEventListener("click", () => {
    const url = location.href.split("#")[0] + encodeState();
    history.replaceState(null, "", url);
    copyText(url, null, "share link copied (settings only, not the image)");
  });
  $("resetTone").addEventListener("click", () => {
    for (const k of ["brightness", "contrast", "gamma", "sharpen", "blur", "invert", "paper"]) S[k] = DEFAULTS[k];
    syncAll(); schedule();
  });
  window.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select")) return;
    if (e.key === "c" && !e.ctrlKey && !e.metaKey && activeTab === "art") $("copyArt").click();
    if (e.key === "t") $("themeBtn").click();
    if (e.key === "f") $("fitBtn").click();
    if (e.key === "d") $("useDemo").click();
  });

  // ------------------------------------------------ go
  window.__ditherlab = { render, renderImage, renderBanner, doDecode, state: S, applyPreset, artOpts, cliCommand, core, codec };
  decodeState();
  syncAll();
  $("art").style.fontSize = $("zoom").value + "px";
  render();
  renderBanner();
  requestAnimationFrame(() => $("fitBtn").click());
})();
