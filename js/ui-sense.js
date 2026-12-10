/* Step 3: Sense every cell (NanoSense). */
(function () {
  var NF = window.NF;
  var C = NF.config, U = NF.ui, $ = U.$;
  var view, lastData = null, running = false, t0 = 0, frozenT = 6;
  var S = NF.scenes.SENSOR;

  function data() { return NF.state.sense.data; }
  function cellColor(cls) {
    return cls === 'good' ? C.colors.cellGood : cls === 'misshapen' ? C.colors.cellMisshapen : C.colors.cellFused;
  }

  /* The cells this chip made, flowing along the channel past the electrodes. */
  function overlay(ctx, project) {
    var d = data(); if (!d || !d.sensed.length) return;
    var t = running ? (performance.now() - t0) / 1000 : frozenT;
    var gap = 38, speed = 34, list = d.sensed, total = Math.max(S.len + 60, list.length * gap);
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var x = ((t * speed - i * gap) % total + total) % total - 30;
      if (x < -10 || x > S.len + 10) continue;
      items.push({ s: list[i], x: x, d: project(x, S.cy, 7).d });
    }
    items.sort(function (a, b) { return b.d - a.d; });
    var e0 = S.electrodes[0], e1 = S.electrodes[1];
    items.forEach(function (it) {
      var s = it.s, cell = s.cell, r = 8 * Math.sqrt(Math.max(0.3, Math.min(1.6, cell.areaRatio)));
      var near = Math.abs(it.x - e0) < 12 || Math.abs(it.x - e1) < 12;
      var alpha = Math.min(1, Math.max(0, (it.x + 10) / 20), Math.max(0, (S.len + 10 - it.x) / 20));
      var o = { color: cellColor(s.truth), dimple: s.truth === 'good' || (s.truth === 'misshapen' && !cell.dimpleClosed),
        tilt: 0.25, spin: Math.PI / 2, ring: near ? C.colors.gold : null, alpha: alpha, floorZ: 0.3 };
      var p;
      if (s.truth === 'fused') {
        NF.three.drawCell(ctx, project, [it.x - r * 0.75, S.cy, 7], r * 0.95, o);
        p = NF.three.drawCell(ctx, project, [it.x + r * 0.75, S.cy, 7], r * 0.95, o);
      } else {
        p = NF.three.drawCell(ctx, project, [it.x, S.cy, 7], r, o);
      }
      if (near) {
        var lp = project(it.x, S.cy, 7 + r * 2.2);
        var bg = s.truth === 'good' ? C.colors.good : s.truth === 'misshapen' ? '#8A5A10' : C.colors.bad;
        NF.three.label(ctx, C.classLabels[s.truth], lp.x, lp.y, bg);
      }
    });
  }

  function loop() {
    if (!running) return;
    view.drawNow();
    requestAnimationFrame(loop);
  }
  function start() {
    if (running || U.reducedMotion.matches || !data() || !data().sensed.length) { view.redraw(); return; }
    running = true; t0 = performance.now() - frozenT * 1000;
    requestAnimationFrame(loop);
  }
  function stop() {
    if (running) frozenT = (performance.now() - t0) / 1000;
    running = false;
  }

  function drawCharts() {
    var d = data(); if (!d) return;
    if (d.trace) {
      NF.charts.trace($('sense-trace'), d.trace, {
        lf: '#D81E37', hf: '#3E7CB1', good: C.colors.cellGood, misshapen: C.colors.cellMisshapen, fused: C.colors.cellFused
      });
    }
    var c = d.report.counts;
    NF.charts.bars($('sense-bars'), [
      { label: 'Good', value: c.good, color: C.colors.good },
      { label: 'Misshapen', value: c.misshapen, color: C.colors.warn },
      { label: 'Fused', value: c.fused, color: C.colors.bad },
      { label: 'Never opened', value: c.missing, color: '#8C7F84' }
    ]);
  }

  function init() {
    view = U.registerView('sense-3d', NF.three.view($('sense-3d'), NF.scenes.sensor, { yaw: -0.35, pitch: 0.7, zoom: 1.1, fitWide: true, overlay: overlay }));
    NF.charts.onResize($('sense-trace'), drawCharts);
    NF.charts.onResize($('sense-bars'), drawCharts);
    if (U.reducedMotion.addEventListener) U.reducedMotion.addEventListener('change', function () { stop(); view.redraw(); });
  }

  function render() {
    var d = data();
    if (!d) return;
    var none = d.sensed.length === 0;
    $('sense-empty').hidden = !none;
    $('sense-content').hidden = none;
    if (d !== lastData) {
      lastData = d; drawCharts(); view.redraw();
      // the data often arrives after the page was shown: start the animation now
      if (NF.currentPage === 'sense') start();
    }
  }

  NF.pages.sense = { init: init, render: render,
    onShow: function () { start(); drawCharts(); },
    onHide: stop };
})();
