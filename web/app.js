/* ditherlab web UI — wires the shared core to the controls. No deps. */
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const core = DitherCore, codec = ArtCodec;

  // ------------------------------------------------ state
  let image = core.demoImage(320, 320);
  let decoded = null;

  // ------------------------------------------------ populate selects
  for (const a of core.ALGORITHMS) {
    const o = document.createElement("option");
    o.value = o.textContent = a;
    if (a === "floyd-steinberg") o.selected = true;
    $("alg").appendChild(o);
  }
  for (const c of Object.keys(codec.CHARSETS)) {
    const o = document.createElement("option");
    o.value = o.textContent = c;
    $("charset").appendChild(o);
  }
  {
    const none = document.createElement("option");
    none.value = ""; none.textContent = "truecolor (none)";
    $("palette").appendChild(none);
    for (const p of Object.keys(core.PALETTES)) {
      const o = document.createElement("option");
      o.value = o.textContent = p;
      $("palette").appendChild(o);
    }
  }

  // ------------------------------------------------ options
  function artOpts() {
    return {
      mode: $("mode").value,
      width: Number($("width").value),
      alg: $("alg").value,
      charset: $("customCharset").value.length >= 2 ? $("customCharset").value : $("charset").value,
      palette: $("palette").value || undefined,
      brightness: Number($("brightness").value) / 100,
      contrast: Number($("contrast").value) / 100,
      gamma: Number($("gamma").value) / 100,
      threshold: Number($("threshold").value) / 100,
      invert: $("invert").checked,
      paper: $("paper").checked,
    };
  }

  // ------------------------------------------------ ANSI → HTML (for preview)
  const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  function ansiToHtml(text) {
    let html = "", fg = null, bg = null, buf = "";
    const flush = () => {
      if (!buf) return;
      const style =
        (fg ? "color:rgb(" + fg + ");" : "") + (bg ? "background:rgb(" + bg + ");" : "");
      html += style ? '<span style="' + style + '">' + escapeHtml(buf) + "</span>" : escapeHtml(buf);
      buf = "";
    };
    const re = /\x1b\[([0-9;]*)m/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      buf += text.slice(last, m.index); flush();
      last = re.lastIndex;
      const ps = m[1] === "" ? [0] : m[1].split(";").map(Number);
      for (let j = 0; j < ps.length; j++) {
        if (ps[j] === 0) { fg = bg = null; }
        else if (ps[j] === 38 && ps[j + 1] === 2) { fg = ps.slice(j + 2, j + 5).join(","); j += 4; }
        else if (ps[j] === 48 && ps[j + 1] === 2) { bg = ps.slice(j + 2, j + 5).join(","); j += 4; }
      }
    }
    buf += text.slice(last); flush();
    return html;
  }

  // ------------------------------------------------ render: text art
  let raf = 0;
  function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }

  function render() {
    const opts = artOpts();
    $("charsetGroup").style.display = opts.mode === "ascii" ? "" : "none";
    $("paletteGroup").style.display = opts.mode === "ansi" || activeTab === "image" ? "" : "none";
    $("dlAnsi").hidden = opts.mode !== "ansi";
    const t0 = performance.now();
    let text;
    try {
      text = codec.render(image, opts);
    } catch (e) {
      $("art").textContent = "error: " + e.message;
      return;
    }
    lastArt = text;
    const pre = $("art");
    pre.classList.toggle("paper", opts.paper);
    if (opts.mode === "ansi") pre.innerHTML = ansiToHtml(text);
    else pre.textContent = text;
    const lines = text.split("\n");
    $("artInfo").textContent =
      lines[0].replace(/\x1b\[[0-9;]*m/g, "").length + "×" + lines.length +
      " chars · " + (performance.now() - t0).toFixed(0) + "ms";
    if (activeTab === "image") renderImage();
  }
  let lastArt = "";

  // ------------------------------------------------ render: dithered image
  function renderImage() {
    const opts = artOpts();
    const pw = Math.max(8, Math.min(4096, Number($("pxWidth").value) || 256));
    let src = core.resampleRGBA(image, pw, Math.round((image.height / image.width) * pw));
    if (opts.brightness || opts.contrast || opts.gamma !== 1 || opts.invert) {
      src = codec.imageFromGray(core.adjustGray(core.toGray(src), opts));
    }
    const out = core.ditherRGB(src, { alg: opts.alg, palette: opts.palette || "bw" });
    drawTo($("ditherCanvas"), out);
    $("imgInfo").textContent = out.width + "×" + out.height + " px · palette " + (opts.palette || "bw");
  }

  function drawTo(canvas, img) {
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    const zoom = Math.max(1, Math.floor(640 / img.width));
    canvas.style.width = img.width * zoom + "px";
  }

  // ------------------------------------------------ tabs
  let activeTab = "art";
  for (const btn of document.querySelectorAll("#tabs button")) {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + activeTab));
      if (activeTab === "image") renderImage();
      $("paletteGroup").style.display = $("mode").value === "ansi" || activeTab === "image" ? "" : "none";
    });
  }

  // ------------------------------------------------ image loading
  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const MAX = 1600;
        const k = Math.min(1, MAX / Math.max(im.width, im.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        const ctx = cv.getContext("2d");
        ctx.drawImage(im, 0, 0, cv.width, cv.height);
        const d = ctx.getImageData(0, 0, cv.width, cv.height);
        image = { data: d.data, width: d.width, height: d.height };
        $("filename").textContent = file.name + " (" + im.width + "×" + im.height + ")";
        schedule();
      };
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  $("file").addEventListener("change", (e) => loadFile(e.target.files[0]));
  $("useDemo").addEventListener("click", () => {
    image = core.demoImage(320, 320);
    $("filename").textContent = "no image — using demo scene";
    schedule();
  });
  const drop = $("drop");
  for (const ev of ["dragover", "dragleave", "drop"]) {
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.toggle("over", ev === "dragover");
      if (ev === "drop") loadFile(e.dataTransfer.files[0]);
    });
  }

  // ------------------------------------------------ outputs
  function download(name, data, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: type || "text/plain" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function flash(btn, label) {
    const old = btn.textContent;
    btn.textContent = label; btn.classList.add("flash");
    setTimeout(() => { btn.textContent = old; btn.classList.remove("flash"); }, 900);
  }
  $("copyArt").addEventListener("click", async () => {
    const plain = $("mode").value === "ansi" ? codec.stripAnsi(lastArt) : lastArt;
    try {
      await navigator.clipboard.writeText(plain);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = plain; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
    }
    flash($("copyArt"), "copied!");
  });
  $("dlTxt").addEventListener("click", () =>
    download("ditherlab-" + $("mode").value + ".txt",
      ($("mode").value === "ansi" ? codec.stripAnsi(lastArt) : lastArt) + "\n"));
  $("dlAnsi").addEventListener("click", () => download("ditherlab.ans", lastArt + "\n"));
  $("dlPng").addEventListener("click", () =>
    $("ditherCanvas").toBlob((b) => download("ditherlab.png", b, "image/png")));

  // ------------------------------------------------ decode
  $("decodeBtn").addEventListener("click", () => {
    const src = $("decodeIn").value;
    if (!src.trim()) { $("decodeInfo").textContent = "nothing to decode"; return; }
    try {
      const r = codec.decode(src, { paper: $("paper").checked });
      decoded = r.image;
      drawTo($("decodeCanvas"), decoded);
      $("decodeInfo").textContent = "detected " + r.kind + " art → " + decoded.width + "×" + decoded.height + " px";
      $("dlDecoded").disabled = false;
      $("reencodeBtn").disabled = false;
    } catch (e) {
      $("decodeInfo").textContent = "error: " + e.message;
    }
  });
  $("dlDecoded").addEventListener("click", () =>
    $("decodeCanvas").toBlob((b) => download("decoded.png", b, "image/png")));
  $("reencodeBtn").addEventListener("click", () => {
    if (!decoded) return;
    image = decoded;
    $("filename").textContent = "decoded art (" + decoded.width + "×" + decoded.height + ")";
    document.querySelector('#tabs button[data-tab="art"]').click();
    schedule();
  });

  // ------------------------------------------------ control wiring
  const outputs = {
    width: (v) => v, brightness: (v) => v / 100, contrast: (v) => v / 100,
    gamma: (v) => (v / 100).toFixed(1), threshold: (v) => (v / 100).toFixed(2), zoom: (v) => v,
  };
  for (const id of ["mode", "alg", "width", "charset", "customCharset", "palette",
    "brightness", "contrast", "gamma", "threshold", "invert", "paper"]) {
    $(id).addEventListener("input", () => {
      if (outputs[id]) $(id + "Out").textContent = outputs[id]($(id).value);
      schedule();
    });
  }
  $("zoom").addEventListener("input", () => {
    $("zoomOut").textContent = $("zoom").value;
    $("art").style.fontSize = $("zoom").value + "px";
  });
  $("pxWidth").addEventListener("input", () => { if (activeTab === "image") renderImage(); });

  // ------------------------------------------------ go
  $("art").style.fontSize = $("zoom").value + "px";
  render();
})();
