/* Mold layout, metrics, warnings and rasterisation. No DOM access. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  /* Positions of every donut-shaped cavity (all in nm). */
  function layout(design) {
    var R = design.diameter / 2;
    var r = R * design.hole / 100;
    var pitch = design.diameter + design.spacing;
    var N = design.perRow;
    var margin = C.marginNm;
    var size = 2 * margin + (N - 1) * pitch + design.diameter;
    var cavities = [];
    for (var i = 0; i < N; i++) {
      for (var j = 0; j < N; j++) {
        cavities.push({
          k: i * N + j, row: i, col: j,
          x: margin + R + j * pitch,
          y: margin + R + i * pitch
        });
      }
    }
    return { design: design, R: R, r: r, pitch: pitch, N: N, margin: margin,
      width: size, height: size, cavities: cavities };
  }

  function metrics(design) {
    var L = layout(design);
    var patch = (L.N - 1) * L.pitch + design.diameter;
    var ringArea = Math.PI * (L.R * L.R - L.r * L.r);
    var ratio = C.rbcDiameterNm / design.diameter;
    return {
      count: L.N * L.N,
      perRow: L.N,
      pitch: L.pitch,
      sizeFraction: Math.round(ratio),            // the cell is 1 / this of a red blood cell
      surfaceFactor: ratio,                       // surface-to-volume vs a red blood cell
      patchUm: patch / 1000,
      coverage: L.N * L.N * ringArea / (patch * patch)
    };
  }

  function warnings(design) {
    var W = C.warnings;
    var R = design.diameter / 2;
    var r = R * design.hole / 100;
    var list = [];
    if (design.spacing < W.minSpacing) {
      list.push({ key: 'spacing', text: 'Molds can merge. Scattered electrons expose the narrow space between them, making fused pairs.' });
    }
    if (r > 0 && r < W.minHole) {
      list.push({ key: 'hole', text: 'The dimple may close up during exposure, giving flat discs.' });
    }
    if (R - r < W.minRing) {
      list.push({ key: 'ring', text: 'The ring is very thin. It may break or not develop.' });
    }
    if (design.diameter > W.maxDiameter) {
      list.push({ key: 'diameter', text: 'Large for artificial blood. Smaller cells swap oxygen faster.' });
    }
    return list;
  }

  /* Simulation pixel size: at least 10 nm, and the grid stays under ~2.5 million pixels. */
  function pixelSize(L) {
    return Math.max(C.litho.minPixelNm, Math.ceil(Math.sqrt(L.width * L.height / C.litho.maxPixels)));
  }

  /* 1 where a pixel centre lies inside a ring (r <= distance <= R), else 0. */
  function rasterise(L, px) {
    var w = Math.ceil(L.width / px), h = Math.ceil(L.height / px);
    var data = new Uint8Array(w * h);
    var owner = new Int32Array(w * h).fill(-1);
    var counts = new Array(L.cavities.length).fill(0);
    var R2 = L.R * L.R, r2 = L.r * L.r;
    L.cavities.forEach(function (c) {
      var i0 = Math.max(0, Math.floor((c.x - L.R) / px) - 1), i1 = Math.min(w - 1, Math.ceil((c.x + L.R) / px) + 1);
      var j0 = Math.max(0, Math.floor((c.y - L.R) / px) - 1), j1 = Math.min(h - 1, Math.ceil((c.y + L.R) / px) + 1);
      for (var j = j0; j <= j1; j++) {
        var dy = (j + 0.5) * px - c.y;
        for (var i = i0; i <= i1; i++) {
          var dx = (i + 0.5) * px - c.x;
          var d2 = dx * dx + dy * dy;
          if (d2 <= R2 && d2 >= r2) {
            var idx = j * w + i;
            if (!data[idx]) { data[idx] = 1; owner[idx] = c.k; counts[c.k]++; }
          }
        }
      }
    });
    return { w: w, h: h, px: px, data: data, owner: owner, counts: counts };
  }

  NF.geometry = { layout: layout, metrics: metrics, warnings: warnings,
    pixelSize: pixelSize, rasterise: rasterise };
})();
