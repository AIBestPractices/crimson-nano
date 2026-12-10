/* Crimson Nano tests. Run in the browser (tests.html) or in Node: node tests/tests.js */
(function () {
  var isNode = typeof document === 'undefined';
  if (isNode) {
    global.window = global;
    var fs = require('fs'), path = require('path'), vm = require('vm');
    ['config', 'state', 'geometry', 'lithography', 'defects', 'sensors', 'classifier'].forEach(function (f) {
      var file = path.join(__dirname, '..', 'js', f + '.js');
      vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
    });
  }
  var NF = window.NF;

  // run a single test with --only=N (Node) or ?only=N (browser)
  var onlyArg = isNode
    ? (process.argv.filter(function (a) { return a.indexOf('--only=') === 0; })[0] || '').slice(7)
    : (/[?&]only=(\d+)/.exec(location.search) || [])[1];
  var only = onlyArg ? Number(onlyArg) : null;

  var results = [];
  function test(name, fn) {
    if (only && parseInt(name, 10) !== only) return;
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, msg: e && e.message ? e.message : String(e) }); }
  }
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
  function near(a, b, tol, msg) { assert(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' +/- ' + tol + ', got ' + a); }

  function design(patch) { return Object.assign(NF.store.defaultDesign(), patch || {}); }
  function fab(patch, dose) { return NF.defects.analyse(NF.litho.simulate(design(patch), dose)); }

  test('1. Default metrics: 36 molds, pitch 1300 nm', function () {
    var m = NF.geometry.metrics(design());
    assert(m.count === 36, 'count ' + m.count);
    assert(m.pitch === 1300, 'pitch ' + m.pitch);
  });

  test('2. Layout places molds on a square grid at the right pitch', function () {
    var L = NF.geometry.layout(design());
    assert(L.cavities.length === 36);
    var a = L.cavities[0], b = L.cavities[1], c = L.cavities[6];
    near(a.x, 600 + 500, 1e-9, 'first x');
    near(b.x - a.x, 1300, 1e-9, 'row pitch');
    near(c.y - a.y, 1300, 1e-9, 'column pitch');
    near(c.x, a.x, 1e-9, 'aligned columns');
  });

  test('3. Rasterised donut has an empty centre and a filled ring', function () {
    var L = NF.geometry.layout(design({ perRow: 3 }));
    var ras = NF.geometry.rasterise(L, 10), c = L.cavities[0];
    var at = function (x, y) { return ras.data[Math.floor(y / 10) * ras.w + Math.floor(x / 10)]; };
    assert(at(c.x + 2, c.y + 2) === 0, 'centre should be empty');
    assert(at(c.x + (L.R + L.r) / 2, c.y) === 1, 'ring should be filled');
    assert(at(c.x + L.R + 50, c.y) === 0, 'outside should be empty');
  });

  test('4. Warnings appear for spacing 60 nm and not for the default design', function () {
    assert(NF.geometry.warnings(design()).length === 0, 'default has warnings');
    var w = NF.geometry.warnings(design({ spacing: 60 }));
    assert(w.some(function (x) { return x.key === 'spacing'; }), 'no spacing warning');
  });

  test('5. A large uniform pad receives energy close to 1.0 at its centre', function () {
    var w = 800, h = 800, data = new Uint8Array(w * h).fill(1);
    var E = NF.litho.expose({ w: w, h: h, px: 10, data: data });
    near(E[400 * w + 400], 1.0, 0.03, 'pad centre');
  });

  test('6. Gaussian blur preserves total energy', function () {
    var w = 101, h = 101, src = new Float32Array(w * h);
    for (var y = 45; y < 56; y++) for (var x = 45; x < 56; x++) src[y * w + x] = 1;
    var out = NF.litho.blur(src, w, h, 4);
    var a = 0, b = 0;
    for (var n = 0; n < src.length; n++) { a += src[n]; b += out[n]; }
    near(b, a, a * 1e-4, 'sum');
  });

  test('7. Default design at dose 1.0 makes only good cells, diameter within 40 nm of 1000', function () {
    var r = fab({}, 1.0);
    assert(r.counts.good === 36, 'good ' + r.counts.good);
    near(r.meanDiameter, 1000, 40, 'mean diameter');
  });

  test('8. Spacing 50 nm at dose 1.5 produces fused cells', function () {
    var r = fab({ spacing: 50 }, 1.5);
    assert(r.counts.fused > 0, 'fused ' + r.counts.fused);
  });

  test('9. Hole 5 % at dose 1.2 produces misshapen cells (closed dimples)', function () {
    var r = fab({ hole: 5 }, 1.2);
    assert(r.counts.misshapen > 0 && r.counts.dimpleClosed > 0, 'misshapen ' + r.counts.misshapen);
  });

  test('10. Dose 0.7 leaves some, but not all, molds closed, with the corner mold affected', function () {
    var r = fab({}, 0.7);
    assert(r.counts.missing > 0 && r.counts.missing < r.total, 'missing ' + r.counts.missing);
    assert(r.cells[0].cls !== 'good', 'corner is ' + r.cells[0].cls);
  });

  test('11. A higher dose makes bigger cells', function () {
    var a = fab({}, 1.0).meanDiameter, b = fab({}, 1.4).meanDiameter;
    assert(b > a + 5, a + ' -> ' + b);
  });

  test('12. Connected-component labelling counts separate blobs correctly', function () {
    var w = 10, h = 6, open = new Uint8Array(w * h);
    [[1, 1], [2, 1], [1, 2], [5, 1], [5, 2], [5, 3], [8, 4], [7, 4], [3, 3]].forEach(function (p) { open[p[1] * w + p[0]] = 1; });
    // (2,1) and (3,3) are not 4-connected; diagonal does not count
    var lab = NF.defects.label(open, w, h);
    assert(lab.count === 4, 'count ' + lab.count);
  });

  test('13. Seeded training data is identical for the same seed', function () {
    var a = NF.sensors.examples(7, 20), b = NF.sensors.examples(7, 20), c = NF.sensors.examples(8, 20);
    assert(JSON.stringify(a) === JSON.stringify(b), 'same seed differs');
    assert(JSON.stringify(a) !== JSON.stringify(c), 'different seeds match');
  });

  test('14. kNN separates two obvious clusters', function () {
    var R = NF.sensors.rng(3), train = [];
    for (var i = 0; i < 30; i++) {
      train.push({ label: 'good', f: [R.gauss(0, 0.2), R.gauss(0, 0.2)] });
      train.push({ label: 'fused', f: [R.gauss(5, 0.2), R.gauss(5, 0.2)] });
    }
    var m = NF.classifier.fit(train, 5);
    assert(NF.classifier.predict(m, [0.1, -0.1]) === 'good');
    assert(NF.classifier.predict(m, [4.8, 5.2]) === 'fused');
  });

  test('15. Default batch approved, fused batch rejected, check accuracy above 90 %', function () {
    var def = fab({}, 1.0);
    var a = NF.classifier.runBatch(NF.sensors.measure(def), def.total);
    assert(a.approved, 'default rejected: ' + Math.round(a.goodFrac * 100) + '% good');
    var fu = fab({ spacing: 50 }, 1.5);
    var b = NF.classifier.runBatch(NF.sensors.measure(fu), fu.total);
    assert(!b.approved, 'fused approved');
    assert(a.testAccuracy > 0.9, 'accuracy ' + a.testAccuracy);
  });

  test('16. Changing the design marks fabrication as out of date', function () {
    NF.store.setResult('fab', { fake: true });
    NF.store.setResult('sense', { fake: true });
    assert(NF.state.fab.status === 'ok');
    NF.store.setDesign({ spacing: 400 });
    assert(NF.state.fab.status === 'stale' && NF.state.fab.data === null, 'fab ' + NF.state.fab.status);
    assert(NF.state.sense.status === 'stale' && NF.state.sense.data === null, 'sense ' + NF.state.sense.status);
    NF.store.resetDesign();
  });

  var passed = results.filter(function (r) { return r.ok; }).length;
  var lines = results.map(function (r) { return (r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' - ' + r.msg); });
  lines.push(passed + ' of ' + results.length + ' tests passed');

  if (isNode) {
    console.log(lines.join('\n'));
    process.exitCode = passed === results.length ? 0 : 1;
  } else {
    var out = document.getElementById('results');
    results.forEach(function (r, i) {
      var li = document.createElement('li');
      li.className = r.ok ? 'pass' : 'fail';
      li.textContent = lines[i];
      out.appendChild(li);
    });
    var sum = document.getElementById('summary');
    sum.textContent = lines[lines.length - 1];
    sum.className = passed === results.length ? 'pass' : 'fail';
  }
})();
