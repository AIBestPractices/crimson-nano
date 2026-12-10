/* Shared UI helpers + Step 1: Design the mold. */
(function () {
  var NF = window.NF = window.NF || {};
  var C = NF.config;

  /* ---------- helpers used by every page ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tile(value, label, cls) {
    return '<div class="tile tilt' + (cls ? ' ' + cls : '') + '"><span class="tile-value">' + value + '</span><span class="tile-label">' + label + '</span></div>';
  }
  function fmt(n, d) { return Number(n).toLocaleString('en-GB', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function visible(el) { return !!(el && el.offsetParent !== null && el.clientWidth > 0); }
  var reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* Accessible tabs: click or arrow keys; onChange(panelId) after switching. */
  function tabs(list, onChange) {
    var buttons = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(btn, focus) {
      buttons.forEach(function (b) {
        var on = b === btn;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        $(b.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) btn.focus();
      if (onChange) onChange(btn.getAttribute('aria-controls'));
    }
    buttons.forEach(function (b, i) {
      b.addEventListener('click', function () { select(b); });
      b.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = buttons[(i + 1) % buttons.length];
        if (e.key === 'ArrowLeft') n = buttons[(i - 1 + buttons.length) % buttons.length];
        if (e.key === 'Home') n = buttons[0];
        if (e.key === 'End') n = buttons[buttons.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
    return { select: function (panelId) { buttons.forEach(function (b) { if (b.getAttribute('aria-controls') === panelId) select(b); }); } };
  }

  /* "Reset view" buttons: data-reset="canvas-id". */
  var resetters = {};
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-reset]');
    if (b && resetters[b.getAttribute('data-reset')]) resetters[b.getAttribute('data-reset')].reset();
  });
  function registerView(id, v) { resetters[id] = v; return v; }

  NF.ui = { $: $, esc: esc, tile: tile, fmt: fmt, pct: pct, tabs: tabs, visible: visible,
    registerView: registerView, reducedMotion: reducedMotion };
  NF.pages = NF.pages || {};

  /* ---------- Step 1: Design ---------- */
  var view3d, viewTop, lastKey = '';

  function describe(design) {
    return design.diameter + ' nm cells, ' + design.hole + '% dimple, ' + design.spacing + ' nm apart, ' + design.perRow + ' x ' + design.perRow;
  }

  function buildControls() {
    var box = $('design-controls');
    box.innerHTML = C.paramOrder.map(function (k) {
      var p = C.params[k], unit = p.unit ? ' ' + p.unit : '';
      return '<div class="control">' +
        '<div class="control-row"><label for="p-' + k + '">' + esc(p.label) + '</label>' +
        '<span class="num"><input type="number" id="p-' + k + '-num" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" aria-label="' + esc(p.label) + (p.unit ? ' in ' + (p.unit === '%' ? 'percent' : p.unit) : '') + '">' + esc(p.unit) + '</span></div>' +
        '<input type="range" id="p-' + k + '" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" aria-describedby="p-' + k + '-help">' +
        '<p class="hint" id="p-' + k + '-help">' + p.min + unit + ' to ' + p.max + unit + '. ' + esc(p.help) + '</p></div>';
    }).join('');
    C.paramOrder.forEach(function (k) {
      var range = $('p-' + k), num = $('p-' + k + '-num');
      range.addEventListener('input', function () {
        var patch = {}; patch[k] = range.value; NF.store.setDesign(patch);
        num.value = NF.state.design[k];
      });
      num.addEventListener('change', function () {
        var patch = {}; patch[k] = num.value; NF.store.setDesign(patch);
        num.value = NF.state.design[k]; range.value = NF.state.design[k];
      });
    });
    $('design-reset').addEventListener('click', function () { NF.store.resetDesign(); });
  }

  function drawTop(ctx, v) {
    var L = NF.geometry.layout(NF.state.design);
    ctx.save();
    ctx.translate(v.x, v.y); ctx.scale(v.s, v.s);
    ctx.fillStyle = '#FFF1F2';
    ctx.strokeStyle = '#E8C3C8'; ctx.lineWidth = 2 / v.s;
    ctx.fillRect(0, 0, L.width, L.height); ctx.strokeRect(0, 0, L.width, L.height);
    ctx.beginPath();
    L.cavities.forEach(function (c) {
      ctx.moveTo(c.x + L.R, c.y); ctx.arc(c.x, c.y, L.R, 0, Math.PI * 2);
      if (L.r > 0) { ctx.moveTo(c.x + L.r, c.y); ctx.arc(c.x, c.y, L.r, 0, Math.PI * 2, true); }
    });
    ctx.fillStyle = '#C8102E';
    ctx.fill('evenodd');
    ctx.restore();
  }

  function init() {
    buildControls();
    tabs(document.querySelector('[data-tabs="design-views"]'));
    view3d = registerView('design-3d', NF.three.view($('design-3d'), function () { return NF.scenes.designMold(NF.state.design); }, { yaw: -0.5, pitch: 0.95 }));
    viewTop = registerView('design-top', NF.charts.viewer($('design-top'), { draw: drawTop }));
  }

  function render() {
    var d = NF.state.design;
    C.paramOrder.forEach(function (k) {
      var range = $('p-' + k), num = $('p-' + k + '-num');
      if (String(range.value) !== String(d[k])) range.value = d[k];
      if (document.activeElement !== num) num.value = d[k];
    });
    var m = NF.geometry.metrics(d);
    $('design-metrics').innerHTML = [
      tile(m.count, 'Molds on this patch (' + m.perRow + ' x ' + m.perRow + ')'),
      tile(fmt(m.pitch) + ' nm', 'Distance mold to mold'),
      tile('1/' + m.sizeFraction, 'Size vs a red blood cell'),
      tile(fmt(m.surfaceFactor, 1) + ' x', 'Surface for its volume, vs a red cell'),
      tile(fmt(m.patchUm, 1) + ' x ' + fmt(m.patchUm, 1) + ' µm', 'Patch size'),
      tile(fmt(m.coverage * 100, 0) + '%', 'Area covered by molds')
    ].join('');
    var w = NF.geometry.warnings(d);
    $('design-warnings').innerHTML = w.length
      ? '<div class="warning"><h3>Hard to fabricate:</h3><ul>' + w.map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('') + '</ul></div>'
      : '<p class="ok-note">No warnings: this design is within easy reach of electron-beam lithography.</p>';

    var key = JSON.stringify(d);
    if (key !== lastKey) {
      lastKey = key;
      var L = NF.geometry.layout(d);
      viewTop.setWorld(L.width, L.height);
      view3d.rebuild();
    }
    viewTop.redraw();
  }

  NF.pages.design = { init: init, render: render, describe: describe };
})();
