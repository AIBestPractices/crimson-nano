/* Step 4: Identify each cell and approve or reject the batch. */
(function () {
  var NF = window.NF;
  var C = NF.config, U = NF.ui, $ = U.$;
  var view, lastData = null;
  var CLS = C.classes;

  function data() { return NF.state.id.data; }
  function cellColor(cls) {
    return cls === 'good' ? C.colors.cellGood : cls === 'misshapen' ? C.colors.cellMisshapen : C.colors.cellFused;
  }

  /* Points, drop lines, axis labels: drawn after the axes polygons. */
  function overlay(ctx, project) {
    var d = data(); if (!d) return;
    var pos = NF.scenes.scatterPos, A = NF.scenes.SCATTER, sprites = [];
    var train = NF.classifier.defaultModel().model.train;
    train.forEach(function (e) {
      var p = pos(e.f), s = project(p[0], p[1], p[2]);
      sprites.push({ d: s.d, draw: function () {
        ctx.fillStyle = NF.three.css(cellColor(e.label), 1, 0.22);
        ctx.beginPath(); ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2); ctx.fill();
      } });
    });
    d.batch.items.forEach(function (it) {
      var p = pos(it.f), s = project(p[0], p[1], p[2]), fl = project(p[0], p[1], 0);
      var wrong = it.truth !== it.predicted;
      sprites.push({ d: s.d - 0.01, draw: function () {
        ctx.strokeStyle = 'rgba(90, 74, 80, 0.45)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(fl.x, fl.y); ctx.stroke();
        ctx.fillStyle = 'rgba(90, 74, 80, 0.35)';
        ctx.beginPath(); ctx.ellipse(fl.x, fl.y, 3, 1.5, 0, 0, Math.PI * 2); ctx.fill();
        var r = 6.5 * s.f, base = cellColor(it.truth);
        var g = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.4, r * 0.1, s.x, s.y, r);
        g.addColorStop(0, NF.three.css(base, 1.7)); g.addColorStop(0.5, NF.three.css(base, 1)); g.addColorStop(1, NF.three.css(base, 0.55));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
        if (wrong) {
          ctx.strokeStyle = '#26121A'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(s.x, s.y, r + 3.5, 0, Math.PI * 2); ctx.stroke();
        }
      } });
    });
    sprites.sort(function (a, b) { return b.d - a.d; });
    sprites.forEach(function (s) { s.draw(); });

    ctx.font = '600 12px ' + NF.charts.FONT; ctx.fillStyle = '#26121A'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    function txt(t, x, y, z) { var p = project(x, y, z); ctx.fillText(t, p.x, p.y); }
    txt('Size signal →', A.X * 0.6, -12, 0);
    txt('Inside signal →', -14, A.Y * 0.6, 0);
    txt('Length ↑', 0, 0, A.Z * 1.14);
    ctx.font = '11px ' + NF.charts.FONT; ctx.fillStyle = '#5A4A50';
    [0, 1, 2].forEach(function (v) { txt(String(v), (v - A.x[0]) / (A.x[1] - A.x[0]) * A.X, -5, 0); });
    [1, 1.5].forEach(function (v) { txt(String(v), -6, (v - A.y[0]) / (A.y[1] - A.y[0]) * A.Y, 0); });
    [1, 2].forEach(function (v) { txt(String(v), -6, 0, (v - A.z[0]) / (A.z[1] - A.z[0]) * A.Z); });
  }

  function verdict(d) {
    var b = d.batch, el = $('id-verdict');
    if (!b.made) {
      el.className = 'verdict is-empty';
      el.innerHTML = '<p><strong>Nothing to sort.</strong> No molds opened, so the chip made no cells. Go back to Fabricate and raise the dose.</p>';
      return;
    }
    if (b.approved) {
      el.className = 'verdict is-approved';
      el.innerHTML = '<span class="verdict-icon" aria-hidden="true">✓</span><p><strong>Batch approved.</strong> The classifier found ' + U.pct(b.goodFrac) +
        ' good cells. In this simulation, this artificial blood could be given to a patient and would carry oxygen to the brain.</p>';
    } else {
      var fused = b.predicted.fused;
      el.className = 'verdict is-rejected';
      el.innerHTML = '<span class="verdict-icon" aria-hidden="true">✕</span><p><strong>Batch rejected.</strong> Only ' + U.pct(b.goodFrac) +
        ' of the molds made cells the classifier calls good' +
        (fused ? ', and ' + fused + ' fused ' + (fused === 1 ? 'cell' : 'cells') + ' could block the brain\'s smallest vessels' : '') +
        '. Go back and improve the design or the dose.</p>';
    }
  }

  function confusion(b) {
    var html = '<caption>Rows: what the cell really is. Columns: what the classifier said.</caption><thead><tr><td></td>' +
      CLS.map(function (c) { return '<th scope="col">Said ' + C.classLabels[c].toLowerCase() + '</th>'; }).join('') + '</tr></thead><tbody>';
    CLS.forEach(function (truth) {
      html += '<tr><th scope="row">Really ' + C.classLabels[truth].toLowerCase() + '</th>';
      CLS.forEach(function (said) {
        var n = b.confusion[truth][said];
        var danger = said === 'good' && truth !== 'good' && n > 0;
        var cls = truth === said ? 'diag' : danger ? 'danger' : '';
        html += '<td class="' + cls + '">' + n + (danger ? '<span>(danger)</span>' : '') + '</td>';
      });
      html += '</tr>';
    });
    $('id-confusion').innerHTML = html + '</tbody>';
  }

  function explain(d) {
    var b = d.batch, r = d.report, el = $('id-explain');
    if (!b.made) { el.innerHTML = '<p>Nothing to sort: the chip made no cells.</p>'; return; }
    var right = b.made - b.misclassified;
    if (r.counts.good === r.total && b.misclassified === 0) {
      el.innerHTML = '<p><strong>A perfect batch.</strong> Every mold made a good cell and the classifier agreed on all ' + b.made +
        '. Try a failure on purpose in step 2 (fuse the cells, close the dimples or under-expose) and come back to see the classifier at work.</p>';
      return;
    }
    var parts = ['<p><strong>What went wrong:</strong> ' + U.esc(r.summary) + '</p>'];
    parts.push('<p>The classifier got ' + right + ' of ' + b.made + ' cells right. ' +
      (b.faultyCalledGood
        ? '<strong>' + b.faultyCalledGood + ' faulty ' + (b.faultyCalledGood === 1 ? 'cell' : 'cells') + ' slipped through as good</strong>: ' + (b.faultyCalledGood === 1 ? 'its signals sit' : 'their signals sit') + ' close to the good cluster, so the nearest neighbours vote "good".'
        : 'No faulty cell slipped through as good.') + '</p>');
    if (r.counts.fused) parts.push('<p>Fused pairs are easy to spot: about twice the size, twice the length and a double peak.</p>');
    if (r.counts.dimpleClosed) parts.push('<p>Cells with closed dimples look almost the right size. Only the inside signal gives them away, which is why one signal is not enough.</p>');
    if (r.counts.missing) parts.push('<p>' + r.counts.missing + ' molds never opened, so those cells were never made. They still count against the batch.</p>');
    el.innerHTML = parts.join('');
  }

  function init() {
    view = U.registerView('id-scatter', NF.three.view($('id-scatter'), NF.scenes.scatterAxes, { yaw: 0.42, pitch: 0.42, zoom: 1, overlay: overlay }));
  }

  function render() {
    var d = data();
    if (!d) return;
    if (d === lastData) return;
    lastData = d;
    var b = d.batch;
    verdict(d);
    var tot = b.totalMolds;
    $('id-tiles').innerHTML = [
      U.tile(U.pct(b.goodFrac), 'Good cells, as the classifier sees it (' + b.predicted.good + ' of ' + tot + ' molds)', b.approved ? 'is-good' : ''),
      U.tile(U.pct(b.trueGoodFrac), 'Good cells, true answer (' + b.trueGood + ' of ' + tot + ')'),
      U.tile(b.faultyCalledGood, 'Faulty cells wrongly called good: they would reach a patient', b.faultyCalledGood > 0 ? 'is-bad' : 'is-good'),
      U.tile(U.pct(b.testAccuracy), 'Classifier accuracy on ' + (C.classifier.testPerClass * 3) + ' test examples')
    ].join('');
    confusion(b);
    explain(d);
    view.redraw();
  }

  NF.pages.identify = { init: init, render: render, onShow: function () { view.redraw(); } };
})();
