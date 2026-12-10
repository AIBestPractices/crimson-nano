/* k-nearest neighbours on standardised features, evaluation and batch approval.
   No DOM access. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;
  var CLASSES = C.classes;

  function fit(train, k) {
    var dims = train[0].f.length, mean = [], sd = [];
    for (var d = 0; d < dims; d++) {
      var m = 0, v = 0;
      train.forEach(function (e) { m += e.f[d]; });
      m /= train.length;
      train.forEach(function (e) { v += (e.f[d] - m) * (e.f[d] - m); });
      mean.push(m); sd.push(Math.sqrt(v / train.length) || 1);
    }
    var X = train.map(function (e) { return e.f.map(function (x, d) { return (x - mean[d]) / sd[d]; }); });
    return { mean: mean, sd: sd, X: X, y: train.map(function (e) { return e.label; }), k: k || C.classifier.k, train: train };
  }

  /* Distance-weighted vote of the k nearest training examples. */
  function predict(model, f) {
    var z = f.map(function (x, d) { return (x - model.mean[d]) / model.sd[d]; });
    var best = [];
    for (var i = 0; i < model.X.length; i++) {
      var xi = model.X[i], s = 0;
      for (var d = 0; d < z.length; d++) { var t = z[d] - xi[d]; s += t * t; }
      var dist = Math.sqrt(s);
      if (best.length < model.k || dist < best[best.length - 1].dist) {
        best.push({ dist: dist, label: model.y[i] });
        best.sort(function (a, b) { return a.dist - b.dist; });
        if (best.length > model.k) best.pop();
      }
    }
    var votes = {};
    best.forEach(function (b) { votes[b.label] = (votes[b.label] || 0) + 1 / (b.dist + 1e-6); });
    var label = null, top = -1;
    Object.keys(votes).forEach(function (l) { if (votes[l] > top) { top = votes[l]; label = l; } });
    return label;
  }

  function emptyConfusion() {
    var m = {};
    CLASSES.forEach(function (a) { m[a] = {}; CLASSES.forEach(function (b) { m[a][b] = 0; }); });
    return m;
  }

  function evaluate(model, test) {
    var conf = emptyConfusion(), right = 0;
    test.forEach(function (e) {
      var p = predict(model, e.f);
      conf[e.label][p]++;
      if (p === e.label) right++;
    });
    return { accuracy: right / test.length, confusion: conf, n: test.length };
  }

  var cached = null;
  /* The default model is seeded, so it is the same every time. */
  function defaultModel() {
    if (!cached) {
      var cc = C.classifier;
      var model = fit(NF.sensors.examples(cc.trainSeed, cc.trainPerClass), cc.k);
      var test = evaluate(model, NF.sensors.examples(cc.testSeed, cc.testPerClass));
      cached = { model: model, test: test };
    }
    return cached;
  }

  /* Classify every cell the chip made and decide whether the batch is approved. */
  function runBatch(sensed, totalMolds) {
    var dm = defaultModel(), cc = C.classifier;
    var conf = emptyConfusion();
    var pred = { good: 0, misshapen: 0, fused: 0 }, trueGood = 0, faultyCalledGood = 0;
    var items = sensed.map(function (s) {
      var p = predict(dm.model, s.f);
      conf[s.truth][p]++;
      pred[p]++;
      if (s.truth === 'good') trueGood++;
      if (p === 'good' && s.truth !== 'good') faultyCalledGood++;
      return { k: s.k, truth: s.truth, predicted: p, f: s.f, cell: s.cell };
    });
    var made = sensed.length;
    var goodFrac = totalMolds ? pred.good / totalMolds : 0;
    var fusedFrac = made ? pred.fused / made : 0;
    var approved = made > 0 && goodFrac >= cc.minGoodFraction && fusedFrac <= cc.maxFusedFraction;
    return {
      items: items, confusion: conf, predicted: pred, trueGood: trueGood,
      trueGoodFrac: totalMolds ? trueGood / totalMolds : 0,
      faultyCalledGood: faultyCalledGood, made: made, totalMolds: totalMolds,
      goodFrac: goodFrac, fusedFrac: fusedFrac, approved: approved,
      testAccuracy: dm.test.accuracy, testConfusion: dm.test.confusion,
      misclassified: items.filter(function (i) { return i.truth !== i.predicted; }).length
    };
  }

  NF.classifier = { fit: fit, predict: predict, evaluate: evaluate, defaultModel: defaultModel, runBatch: runBatch };
})();
