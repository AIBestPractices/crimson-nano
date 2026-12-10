/* Electron-beam exposure (double-Gaussian proximity effect) and development.
   No DOM access. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  function gaussKernel(sigma) {
    var radius = Math.max(1, Math.ceil(C.litho.kernelSigmas * sigma));
    var k = new Float32Array(2 * radius + 1), sum = 0;
    for (var i = -radius; i <= radius; i++) {
      var v = Math.exp(-(i * i) / (2 * sigma * sigma));
      k[i + radius] = v; sum += v;
    }
    for (var n = 0; n < k.length; n++) k[n] /= sum;
    return { k: k, radius: radius };
  }

  /* Separable Gaussian blur. Outside the grid counts as unexposed (zero). */
  function blur(src, w, h, sigma) {
    if (sigma <= 0) return Float32Array.from(src);
    var K = gaussKernel(sigma), k = K.k, rad = K.radius;
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    var x, y, t, s, row;
    for (y = 0; y < h; y++) {
      row = y * w;
      for (x = 0; x < w; x++) {
        s = 0;
        var t0 = Math.max(-rad, -x), t1 = Math.min(rad, w - 1 - x);
        for (t = t0; t <= t1; t++) s += src[row + x + t] * k[t + rad];
        tmp[row + x] = s;
      }
    }
    for (y = 0; y < h; y++) {
      var u0 = Math.max(-rad, -y), u1 = Math.min(rad, h - 1 - y);
      for (x = 0; x < w; x++) {
        s = 0;
        for (t = u0; t <= u1; t++) s += tmp[(y + t) * w + x] * k[t + rad];
        out[y * w + x] = s;
      }
    }
    return out;
  }

  /* Box-average down by an integer factor (missing pixels at the edge count as zero). */
  function downsample(src, w, h, f) {
    var cw = Math.ceil(w / f), ch = Math.ceil(h / f);
    var out = new Float32Array(cw * ch);
    for (var y = 0; y < h; y++) {
      var cy = (y / f) | 0;
      for (var x = 0; x < w; x++) {
        var v = src[y * w + x];
        if (v) out[cy * cw + ((x / f) | 0)] += v;
      }
    }
    var inv = 1 / (f * f);
    for (var n = 0; n < out.length; n++) out[n] *= inv;
    return { data: out, w: cw, h: ch };
  }

  /* Bilinear upsample from a coarse grid back to w x h. */
  function upsample(coarse, w, h, f) {
    var cw = coarse.w, ch = coarse.h, cd = coarse.data;
    var out = new Float32Array(w * h);
    var xi0 = new Int32Array(w), xi1 = new Int32Array(w), xt = new Float32Array(w);
    for (var x = 0; x < w; x++) {
      var u = (x + 0.5) / f - 0.5;
      u = Math.min(cw - 1, Math.max(0, u));
      xi0[x] = Math.floor(u); xi1[x] = Math.min(cw - 1, xi0[x] + 1); xt[x] = u - xi0[x];
    }
    for (var y = 0; y < h; y++) {
      var v = (y + 0.5) / f - 0.5;
      v = Math.min(ch - 1, Math.max(0, v));
      var y0 = Math.floor(v), y1 = Math.min(ch - 1, y0 + 1), yt = v - y0;
      var r0 = y0 * cw, r1 = y1 * cw;
      for (x = 0; x < w; x++) {
        var a = cd[r0 + xi0[x]] + (cd[r0 + xi1[x]] - cd[r0 + xi0[x]]) * xt[x];
        var b = cd[r1 + xi0[x]] + (cd[r1 + xi1[x]] - cd[r1 + xi0[x]]) * xt[x];
        out[y * w + x] = a + (b - a) * yt;
      }
    }
    return out;
  }

  /* energy = (blur(mask, alpha) + eta * blur(mask, beta)) / (1 + eta)
     The inside of a very large pad receives 1.0 at nominal dose. */
  function expose(raster) {
    var L = C.litho, w = raster.w, h = raster.h, px = raster.px;
    var mask = new Float32Array(raster.data);
    var fwd = blur(mask, w, h, L.alpha / px);
    var f = L.backDownsample;
    var coarse = downsample(mask, w, h, f);
    coarse.data = blur(coarse.data, coarse.w, coarse.h, L.beta / (px * f));
    var back = upsample(coarse, w, h, f);
    var energy = new Float32Array(w * h), norm = 1 / (1 + L.eta);
    for (var n = 0; n < energy.length; n++) energy[n] = (fwd[n] + L.eta * back[n]) * norm;
    return energy;
  }

  /* Positive resist: a pixel opens if dose x energy >= threshold. */
  function develop(energy, dose) {
    var open = new Uint8Array(energy.length), thr = C.litho.threshold;
    for (var n = 0; n < energy.length; n++) open[n] = dose * energy[n] >= thr ? 1 : 0;
    return open;
  }

  /* The exposure only depends on the design, so cache it: a dose change only re-develops. */
  var cache = { key: null, value: null };

  function simulate(design, dose) {
    var key = JSON.stringify(design);
    var base;
    if (cache.key === key) {
      base = cache.value;
    } else {
      var L = NF.geometry.layout(design);
      var px = NF.geometry.pixelSize(L);
      var raster = NF.geometry.rasterise(L, px);
      base = { layout: L, px: px, raster: raster, energy: expose(raster) };
      cache.key = key; cache.value = base;
    }
    return { layout: base.layout, px: base.px, raster: base.raster, energy: base.energy,
      dose: dose, open: develop(base.energy, dose), w: base.raster.w, h: base.raster.h };
  }

  NF.litho = { gaussKernel: gaussKernel, blur: blur, downsample: downsample, upsample: upsample,
    expose: expose, develop: develop, simulate: simulate };
})();
