/* Impedance-cytometry model: features per cell, training examples, pulse trace.
   No DOM access. All signals are simulated. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  /* Small seeded random generator (mulberry32): same seed, same numbers. */
  function rng(seed) {
    var a = seed >>> 0;
    var next = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.gauss = function (mean, sd) {
      var u = 0, v = 0;
      while (u === 0) u = next();
      while (v === 0) v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    next.uniform = function (lo, hi) { return lo + (hi - lo) * next(); };
    return next;
  }

  /* Features for every cell the chip made (missing molds make no cell).
     [size, length, inside, doublePeak], 1.0 = a perfect cell of this design. */
  function measure(report) {
    var S = C.sensors, R = rng(S.seed);
    var out = [];
    report.cells.forEach(function (c) {
      if (c.cls === 'missing') return;
      var size, length, inside = 1, dbl = 0;
      if (c.cls === 'fused') {
        size = 2 * c.areaRatio; length = c.widthRatio; dbl = 1;
      } else {
        size = c.areaRatio; length = c.widthRatio;
        if (c.cls === 'misshapen' && c.dimpleClosed) inside = S.closedInside;
      }
      out.push({
        k: c.k, truth: c.cls, cell: c,
        f: [R.gauss(size, S.noise), R.gauss(length, S.noise), R.gauss(inside, S.noise), R.gauss(dbl, S.doubleNoise)]
      });
    });
    return out;
  }

  /* Synthetic labelled examples, perClass of each class. */
  function examples(seed, perClass) {
    var R = rng(seed), list = [];
    for (var n = 0; n < perClass; n++) {
      list.push({ label: 'good', f: [R.gauss(1, 0.07), R.gauss(1, 0.05), R.gauss(1, 0.07), R.gauss(0, 0.18)] });

      list.push({ label: 'fused', f: [2 * R.uniform(0.85, 1.15), R.gauss(2, 0.15), 1 + R.uniform(0, 0.35), R.gauss(1, 0.18)] });

      var kind = Math.floor(R() * 3), f;
      if (kind === 0) {        // too small
        f = [R.uniform(0.55, 0.77), R.uniform(0.75, 0.90), R.gauss(1, 0.07), R.gauss(0, 0.18)];
      } else if (kind === 1) { // too big
        f = [R.uniform(1.22, 1.52), R.uniform(1.10, 1.22), R.gauss(1, 0.07), R.gauss(0, 0.18)];
      } else {                 // dimple closed
        f = [R.uniform(1.15, 1.35), R.gauss(1, 0.05), R.gauss(C.sensors.closedInside, 0.06), R.gauss(0, 0.18)];
      }
      list.push({ label: 'misshapen', f: f });
    }
    return list;
  }

  /* Low- and high-frequency current blips for the first few cells (time in ms). */
  function trace(sensed, count) {
    count = Math.min(count || C.sensors.traceCells, sensed.length);
    var R = rng(C.sensors.seed + 1);
    var spacing = 1.0, sigma = 0.15, tEnd = count * spacing + 0.5;
    var steps = Math.max(200, Math.round(tEnd * 90));
    var t = [], lf = [], hf = [], ticks = [];
    var bumps = [];
    for (var i = 0; i < count; i++) {
      var s = sensed[i], t0 = 0.75 + i * spacing;
      var size = Math.max(0, s.f[0]), inside = Math.max(0, s.f[2]);
      var w = sigma * Math.max(0.5, Math.min(1.6, s.f[1]));
      if (s.truth === 'fused') {
        bumps.push({ t: t0 - 0.17, a: size / 2, b: size / 2 * inside * 0.6, w: w * 0.55 });
        bumps.push({ t: t0 + 0.17, a: size / 2, b: size / 2 * inside * 0.6, w: w * 0.55 });
      } else {
        bumps.push({ t: t0, a: size, b: size * inside * 0.6, w: w });
      }
      ticks.push({ t: t0, cls: s.truth });
    }
    for (var n = 0; n <= steps; n++) {
      var tt = n / steps * tEnd, a = 0, b = 0;
      for (var m = 0; m < bumps.length; m++) {
        var d = (tt - bumps[m].t) / bumps[m].w;
        if (d > -5 && d < 5) { var g = Math.exp(-0.5 * d * d); a += bumps[m].a * g; b += bumps[m].b * g; }
      }
      t.push(tt);
      lf.push(a + R.gauss(0, 0.012));
      hf.push(b + R.gauss(0, 0.012));
    }
    return { t: t, lf: lf, hf: hf, ticks: ticks, tEnd: tEnd };
  }

  NF.sensors = { rng: rng, measure: measure, examples: examples, trace: trace };
})();
