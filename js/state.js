/* Shared state and "out of date" logic. No DOM access. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  function defaultDesign() {
    var d = {};
    C.paramOrder.forEach(function (k) { d[k] = C.params[k].def; });
    return d;
  }

  function clampParam(key, value) {
    var p = C.params[key];
    var v = Number(value);
    if (!isFinite(v)) v = p.def;
    v = Math.min(p.max, Math.max(p.min, v));
    v = p.min + Math.round((v - p.min) / p.step) * p.step;
    return Math.round(v * 1000) / 1000;
  }

  function clampDose(value) {
    var d = C.dose, v = Number(value);
    if (!isFinite(v)) v = d.def;
    v = Math.min(d.max, Math.max(d.min, v));
    return Math.round(Math.round(v / d.step) * d.step * 100) / 100;
  }

  function isDefault(design) {
    var def = defaultDesign();
    return C.paramOrder.every(function (k) { return design[k] === def[k]; });
  }

  var STEPS = ['fab', 'sense', 'id'];

  var state = {
    design: defaultDesign(),
    dose: C.dose.def,
    designTouched: false,
    fab: { status: 'none', data: null },
    sense: { status: 'none', data: null },
    id: { status: 'none', data: null }
  };

  var listeners = [];
  var batchDepth = 0;
  var pending = false;

  function emit() {
    if (batchDepth > 0) { pending = true; return; }
    pending = false;
    listeners.slice().forEach(function (fn) { fn(state); });
  }

  /* Mark `step` and every later step out of date. Never keeps a stale result. */
  function invalidateFrom(step) {
    var start = STEPS.indexOf(step);
    for (var i = start; i < STEPS.length; i++) {
      var s = state[STEPS[i]];
      if (s.status === 'ok') s.status = 'stale';
      s.data = null;
    }
  }

  NF.state = state;
  NF.store = {
    STEPS: STEPS,
    defaultDesign: defaultDesign,
    clampParam: clampParam,
    clampDose: clampDose,
    isDefault: isDefault,

    setDesign: function (patch) {
      var changed = false;
      Object.keys(patch).forEach(function (k) {
        if (!C.params[k]) return;
        var v = clampParam(k, patch[k]);
        if (state.design[k] !== v) { state.design[k] = v; changed = true; }
      });
      if (!changed) return false;
      state.designTouched = !isDefault(state.design);
      invalidateFrom('fab');
      emit();
      return true;
    },

    resetDesign: function () {
      return this.setDesign(defaultDesign());
    },

    setDose: function (dose) {
      var v = clampDose(dose);
      if (v === state.dose) return false;
      state.dose = v;
      invalidateFrom('fab');
      emit();
      return true;
    },

    setResult: function (step, data) {
      state[step].data = data;
      state[step].status = 'ok';
      emit();
    },

    invalidateFrom: function (step) { invalidateFrom(step); emit(); },

    /* Run fn with change notifications held back; listeners fire once at the end. */
    batch: function (fn) {
      batchDepth++;
      try { return fn(); }
      finally {
        batchDepth--;
        if (batchDepth === 0 && pending) emit();
      }
    },

    onChange: function (fn) { listeners.push(fn); }
  };
})();
