/* What each mold cast: one record per cell. No DOM access. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  /* Label connected open regions (4-connectivity, iterative stack). */
  function label(open, w, h) {
    var labels = new Int32Array(w * h);
    var areas = [0];
    var stack = new Int32Array(w * h);
    var next = 0;
    for (var start = 0; start < open.length; start++) {
      if (!open[start] || labels[start]) continue;
      next++;
      var area = 0, sp = 0;
      stack[sp++] = start; labels[start] = next;
      while (sp > 0) {
        var p = stack[--sp];
        area++;
        var x = p % w;
        if (x > 0 && open[p - 1] && !labels[p - 1]) { labels[p - 1] = next; stack[sp++] = p - 1; }
        if (x < w - 1 && open[p + 1] && !labels[p + 1]) { labels[p + 1] = next; stack[sp++] = p + 1; }
        if (p >= w && open[p - w] && !labels[p - w]) { labels[p - w] = next; stack[sp++] = p - w; }
        if (p < open.length - w && open[p + w] && !labels[p + w]) { labels[p + w] = next; stack[sp++] = p + w; }
      }
      areas.push(area);
    }
    return { labels: labels, count: next, areas: areas };
  }

  /* Region bounding boxes (in pixels), for measuring fused groups. */
  function boxes(lab, w) {
    var b = [];
    for (var n = 0; n <= lab.count; n++) b.push([Infinity, -Infinity, Infinity, -Infinity]);
    for (var p = 0; p < lab.labels.length; p++) {
      var l = lab.labels[p];
      if (!l) continue;
      var x = p % w, y = (p / w) | 0, bb = b[l];
      if (x < bb[0]) bb[0] = x; if (x > bb[1]) bb[1] = x;
      if (y < bb[2]) bb[2] = y; if (y > bb[3]) bb[3] = y;
    }
    return b;
  }

  /* Measure the outer width of a cell along the row through its centre,
     with sub-pixel interpolation of where dose x energy crosses the threshold. */
  function measureWidth(sim, c, hasDimple) {
    var L = sim.layout, px = sim.px, w = sim.w, thr = C.litho.threshold;
    var j = Math.min(sim.h - 1, Math.max(0, Math.floor(c.y / px)));
    var row = j * w, E = sim.energy, dose = sim.dose;
    function v(i) { return dose * E[row + i]; }
    var off = hasDimple ? (L.R + L.r) / 2 : 0;
    var iR = Math.min(w - 1, Math.floor((c.x + off) / px));
    var iL = Math.max(0, Math.floor((c.x - off) / px));
    if (v(iR) < thr || v(iL) < thr) return 0;
    var i = iR;
    while (i < w - 1 && v(i + 1) >= thr) i++;
    var right = (i + 0.5) * px + (i < w - 1 ? px * (v(i) - thr) / (v(i) - v(i + 1)) : 0);
    i = iL;
    while (i > 0 && v(i - 1) >= thr) i--;
    var left = (i + 0.5) * px - (i > 0 ? px * (v(i) - thr) / (v(i) - v(i - 1)) : 0);
    return right - left;
  }

  function pct(x) { return Math.round(x * 100); }

  function summarise(counts, total, yieldFrac) {
    if (counts.missing === total) return 'No molds opened: the dose is far too low, so the chip makes no cells.';
    if (counts.good === total) return 'Every mold came out right: all ' + total + ' cells are good.';
    var parts = [];
    if (counts.fused) parts.push({ lead: 'Molds merged', text: counts.fused + ' cells come out fused' });
    if (counts.dimpleClosed) parts.push({ lead: 'Dimples closed', text: counts.dimpleClosed + ' cells come out flat' });
    if (counts.missing) parts.push({ lead: 'Under-exposed', text: counts.missing + (counts.missing === 1 ? ' mold never opened' : ' molds never opened') });
    var otherMis = counts.misshapen - counts.dimpleClosed;
    if (otherMis) parts.push({ lead: 'Wrong size', text: otherMis + ' cells come out the wrong size' });
    var s = parts[0].lead + ': ' + parts.map(function (p) { return p.text; }).join(', ') + '.';
    return s + ' Only ' + pct(yieldFrac) + '% are usable.';
  }

  /* One record per mold: good / misshapen / fused / missing. */
  function analyse(sim) {
    var L = sim.layout, px = sim.px, w = sim.w, h = sim.h;
    var lab = label(sim.open, w, h);
    var bbox = boxes(lab, w);
    var hasDimple = L.r >= C.defects.dimpleMinPixels * px;
    var off = hasDimple ? (L.R + L.r) / 2 : 0;

    // which region each cavity's sample point falls in
    var regionOf = L.cavities.map(function (c) {
      var i = Math.min(w - 1, Math.floor((c.x + off) / px));
      var j = Math.min(h - 1, Math.floor(c.y / px));
      return lab.labels[j * w + i];
    });
    var sharers = {};
    regionOf.forEach(function (l) { if (l) sharers[l] = (sharers[l] || 0) + 1; });

    var counts = { good: 0, misshapen: 0, fused: 0, missing: 0, dimpleClosed: 0 };
    var goodDiameters = [];
    var cells = L.cavities.map(function (c, k) {
      var region = regionOf[k];
      var designedPx = sim.raster.counts[k] || 1;
      var cell = { k: k, row: c.row, col: c.col, x: c.x, y: c.y, region: region,
        cls: 'missing', areaRatio: 0, widthRatio: 0, dimpleOpen: false, hasDimple: hasDimple, dimpleClosed: false };
      if (!region) { counts.missing++; return cell; }

      var n = sharers[region];
      cell.areaRatio = lab.areas[region] / n / designedPx;
      var ci = Math.min(w - 1, Math.floor(c.x / px)), cj = Math.min(h - 1, Math.floor(c.y / px));
      var centreOpen = sim.open[cj * w + ci] === 1;
      cell.dimpleOpen = hasDimple && !centreOpen;
      cell.dimpleClosed = hasDimple && centreOpen;

      if (n > 1) {
        cell.cls = 'fused';
        cell.groupSize = n;
        // width of the pair: two cells end to end
        cell.widthRatio = (L.pitch + L.design.diameter) / L.design.diameter;
        var bb = bbox[region];
        cell.groupWidth = (bb[1] - bb[0] + 1) * px;
      } else {
        var width = measureWidth(sim, c, hasDimple);
        cell.widthRatio = width / L.design.diameter;
        cell.measuredDiameter = width;
        if (Math.abs(cell.areaRatio - 1) > C.defects.areaTolerance || cell.dimpleClosed) {
          cell.cls = 'misshapen';
        } else {
          cell.cls = 'good';
          goodDiameters.push(width);
        }
      }
      counts[cell.cls]++;
      if (cell.cls === 'misshapen' && cell.dimpleClosed) counts.dimpleClosed++;
      return cell;
    });

    var total = cells.length;
    var yieldFrac = counts.good / total;
    var meanD = goodDiameters.length
      ? goodDiameters.reduce(function (a, b) { return a + b; }, 0) / goodDiameters.length : null;
    var quality = counts.good === total ? 'good' : (yieldFrac >= C.defects.degradedYield ? 'degraded' : 'failed');

    return {
      cells: cells, counts: counts, total: total, made: total - counts.missing,
      yield: yieldFrac, meanDiameter: meanD, designedDiameter: L.design.diameter,
      quality: quality, summary: summarise(counts, total, yieldFrac),
      labels: lab.labels, regionCount: lab.count, px: px, hasDimple: hasDimple
    };
  }

  NF.defects = { label: label, analyse: analyse, measureWidth: measureWidth };
})();
