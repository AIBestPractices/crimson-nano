/* Step 2: Fabricate the mold (NanoPrint). */
(function () {
  var NF = window.NF;
  var C = NF.config, U = NF.ui, $ = U.$;
  var views = {}, lastData = null, energyImg = null, cellsImg = null, presetKey = null;
  function settingsKey() { return JSON.stringify([NF.state.design, NF.state.dose]); }

  var PRESETS = {
    fuse: { design: { spacing: 50 }, dose: 1.5,
      text: 'Fuse the cells: back-scattered electrons open the walls between molds, so neighbouring cells come out joined.' },
    dimple: { design: { hole: 5 }, dose: 1.2,
      text: 'Close the dimples: electrons from the whole ring expose the tiny centre, so the dimple closes and cells come out flat.' },
    under: { design: {}, dose: 0.7,
      text: 'Under-expose: molds at the edge of the grid get the least back-scattered energy, so some never open and others come out too small.' },
    'default': { design: {}, dose: 1.0, text: '' }
  };

  function data() { return NF.state.fab.data; }

  function cellColor(cls) {
    return cls === 'good' ? C.colors.cellGood : cls === 'misshapen' ? C.colors.cellMisshapen : C.colors.cellFused;
  }

  /* Draw every cast cell lying on the chip as a 3D donut. */
  function drawCells(ctx, project) {
    var d = data(); if (!d) return;
    var L = d.sim.layout, items = [];
    d.report.cells.forEach(function (c) {
      if (c.cls === 'missing') return;
      var r = L.R * Math.sqrt(Math.max(0.05, Math.min(2.2, c.areaRatio))) * 0.92;
      var p = project(c.x, c.y, 0);
      items.push({ c: c, r: r, d: p.d });
    });
    items.sort(function (a, b) { return b.d - a.d; });
    items.forEach(function (it) {
      var c = it.c;
      NF.three.drawCell(ctx, project, [c.x, c.y, it.r * 0.3], it.r, {
        color: cellColor(c.cls), dimple: c.cls === 'good' || (c.cls === 'misshapen' && !c.dimpleClosed),
        spin: (c.k * 1.7) % 6.28, floorZ: 0, thick: 0.3
      });
    });
  }

  /* Offscreen images for the 2D maps (one pixel per simulation pixel). */
  function buildImages(d) {
    var sim = d.sim, w = sim.w, h = sim.h, thr = C.litho.threshold;
    var a = document.createElement('canvas'); a.width = w; a.height = h;
    var b = document.createElement('canvas'); b.width = w; b.height = h;
    var ia = a.getContext('2d').createImageData(w, h), ib = b.getContext('2d').createImageData(w, h);
    var A = ia.data, B = ib.data;
    var regionCls = {};
    d.report.cells.forEach(function (c) { if (c.region) regionCls[c.region] = c.cls; });
    var COLS = { good: [31, 122, 90], misshapen: [208, 138, 34], fused: [198, 45, 58] };
    var bgRGB = [255, 241, 242];
    for (var n = 0; n < w * h; n++) {
      var v = sim.dose * sim.energy[n], o = n * 4, col;
      if (sim.open[n]) {
        var t = Math.min(1, (v - thr) / 0.9);
        col = [216 - 106 * t, 30 - 24 * t, 55 - 35 * t];
      } else {
        var s = Math.min(1, v / thr);
        col = [255 - 13 * s, 246 - 80 * s, 245 - 69 * s];
      }
      A[o] = col[0]; A[o + 1] = col[1]; A[o + 2] = col[2]; A[o + 3] = 255;
      var cb = sim.open[n] ? (COLS[regionCls[d.report.labels[n]]] || [150, 140, 144]) : bgRGB;
      B[o] = cb[0]; B[o + 1] = cb[1]; B[o + 2] = cb[2]; B[o + 3] = 255;
    }
    a.getContext('2d').putImageData(ia, 0, 0);
    b.getContext('2d').putImageData(ib, 0, 0);
    energyImg = a; cellsImg = b;
  }

  function drawImage(getImg, extra) {
    return function (ctx, v) {
      var d = data(), img = getImg();
      if (!d || !img) return;
      var px = d.sim.px;
      ctx.save();
      ctx.imageSmoothingEnabled = v.s * px < 3;
      ctx.drawImage(img, v.x, v.y, img.width * px * v.s, img.height * px * v.s);
      if (extra) extra(ctx, v, d);
      ctx.restore();
    };
  }

  function missingCircles(ctx, v, d) {
    var L = d.sim.layout;
    ctx.setLineDash([5, 4]); ctx.strokeStyle = '#5A4A50'; ctx.lineWidth = 1.5;
    d.report.cells.forEach(function (c) {
      if (c.cls !== 'missing') return;
      ctx.beginPath(); ctx.arc(v.x + c.x * v.s, v.y + c.y * v.s, L.R * v.s, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  function empty() { return { polys: [], bounds: { min: [0, 0, 0], max: [1, 1, 1] } }; }

  function applyPreset(name) {
    var p = PRESETS[name];
    NF.store.batch(function () {
      NF.store.setDesign(Object.assign(NF.store.defaultDesign(), p.design));
      NF.store.setDose(p.dose);
    });
    ['fab-energy3d', 'fab-mold3d', 'fab-cells3d', 'fab-energy2d', 'fab-cells2d'].forEach(function (id) { views[id].reset(); });
    var ex = $('preset-explain');
    ex.textContent = p.text; ex.hidden = !p.text;
    presetKey = p.text ? settingsKey() : null;
  }

  function init() {
    var range = $('dose-range'), out = $('dose-value');
    range.addEventListener('input', function () { out.value = Number(range.value).toFixed(2); });
    range.addEventListener('change', function () { $('preset-explain').hidden = true; NF.store.setDose(range.value); });
    var L = C.litho;
    $('litho-constants').innerHTML = [
      U.tile(L.alpha + ' nm', 'alpha: forward scattering'),
      U.tile(L.beta + ' nm', 'beta: back scattering'),
      U.tile(L.eta, 'eta: back / forward ratio'),
      U.tile(L.threshold, 'Threshold (dose x energy)')
    ].join('');
    $('presets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (b) applyPreset(b.getAttribute('data-preset'));
    });
    U.tabs(document.querySelector('[data-tabs="fab-views"]'));

    var V = NF.three.view;
    views['fab-energy3d'] = V($('fab-energy3d'), function () { return data() ? NF.scenes.energy(data().sim) : empty(); }, { yaw: -0.6, pitch: 0.72, zoom: 1.05 });
    views['fab-mold3d'] = V($('fab-mold3d'), function () { return data() ? NF.scenes.fabMold(data().sim) : empty(); }, { yaw: -0.5, pitch: 0.95 });
    views['fab-cells3d'] = V($('fab-cells3d'), function () { return data() ? NF.scenes.plate(data().sim) : empty(); }, { yaw: -0.5, pitch: 0.95, overlay: drawCells });
    views['fab-energy2d'] = NF.charts.viewer($('fab-energy2d'), { draw: drawImage(function () { return energyImg; }) });
    views['fab-cells2d'] = NF.charts.viewer($('fab-cells2d'), { draw: drawImage(function () { return cellsImg; }, missingCircles) });
    Object.keys(views).forEach(function (id) { U.registerView(id, views[id]); });
  }

  function render() {
    var range = $('dose-range');
    if (document.activeElement !== range) { range.value = NF.state.dose; $('dose-value').value = NF.state.dose.toFixed(2); }
    // a preset's explanation only applies while its settings are unchanged
    if (presetKey && presetKey !== settingsKey()) { presetKey = null; $('preset-explain').hidden = true; }
    var d = data();
    var sum = $('fab-summary');
    if (!d) {
      sum.className = 'result-line q-stale';
      sum.textContent = 'Simulating the exposure for the current design and dose...';
      $('fab-tiles').innerHTML = '';
      return;
    }
    var r = d.report;
    sum.className = 'result-line q-' + r.quality;
    sum.textContent = r.summary;
    var tiles = [
      U.tile(r.counts.good + ' of ' + r.total, 'Good cells', r.counts.good === r.total ? 'is-good' : ''),
      U.tile(r.counts.misshapen, 'Misshapen' + (r.counts.dimpleClosed ? ' (' + r.counts.dimpleClosed + ' with closed dimples)' : ''), r.counts.misshapen ? 'is-warn' : ''),
      U.tile(r.counts.fused, 'Fused', r.counts.fused ? 'is-bad' : ''),
      U.tile(r.counts.missing, 'Molds that never opened', r.counts.missing ? 'is-bad' : ''),
      U.tile(r.meanDiameter ? U.fmt(r.meanDiameter) + ' nm' : 'None', 'Measured diameter of good cells (designed ' + U.fmt(r.designedDiameter) + ' nm)'),
      U.tile(r.px + ' nm', 'Simulation pixel')
    ];
    $('fab-tiles').innerHTML = tiles.join('');

    if (d !== lastData) {
      lastData = d;
      buildImages(d);
      views['fab-energy2d'].setWorld(d.sim.layout.width, d.sim.layout.height);
      views['fab-cells2d'].setWorld(d.sim.layout.width, d.sim.layout.height);
      Object.keys(views).forEach(function (id) { if (views[id].rebuild) views[id].rebuild(); else views[id].redraw(); });
    }
  }

  function setBusy(on) { $('fab-busy').hidden = !on; }

  NF.pages.fabricate = { init: init, render: render, setBusy: setBusy };
})();
