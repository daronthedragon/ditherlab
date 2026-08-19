/* ditherlab render worker — keeps the UI thread free during video/webcam. */
"use strict";
importScripts("../src/core.js", "../src/font5x7.js", "../src/font8x16.js", "../src/symbols.js", "../src/artcodec.js", "../src/scene.js", "../src/tune.js");
self.onmessage = (e) => {
  const { id, kind, image, opts } = e.data;
  try {
    if (kind === "render") {
      const text = ArtCodec.render(image, opts);
      self.postMessage({ id, text });
    } else if (kind === "render3d") {
      const img = DitherCore.render3d(opts.scene);
      const text = ArtCodec.render(img, opts);
      self.postMessage({ id, text, image: img }, [img.data.buffer]);
    } else if (kind === "tune") {
      const r = DitherTune.tune(image, opts);
      self.postMessage({ id, best: r.best && { opts: r.best.opts, score: r.best.score }, top: (r.top || []).map((t) => ({ opts: t.opts, score: t.score })), tried: r.tried });
    } else if (kind === "dither") {
      const out = DitherCore.ditherRGB(image, opts);
      self.postMessage({ id, image: { data: out.data, width: out.width, height: out.height }, palette: out.palette }, [out.data.buffer]);
    }
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
