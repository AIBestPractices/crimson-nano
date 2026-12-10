/* 2D canvas charts and a zoom/pan viewer. */
(function () {
  var NF = window.NF = window.NF || {};
  var FONT = '"Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';

  /* Size a canvas to its CSS box at device pixel ratio. Returns null if hidden. */
  function fit(canvas) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  /* Redraw whenever the canvas changes size (e.g. becomes visible). */
  function onResize(canvas, fn) {
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', fn); return; }
    var last = '';
    new ResizeObserver(function () {
      var k = canvas.clientWidth + 'x' + canvas.clientHeight;
      if (k !== last) { last = k; fn(); }
    }).observe(canvas);
  }

  function rafThrottle(fn) {
    var queued = false;
    return function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; fn(); });
    };
  }

  var NICE = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  function formatNm(nm) { return nm >= 1000 ? (nm / 1000) + ' µm' : nm + ' nm'; }

  function scaleBar(ctx, w, h, nmPerPx) {
    var target = Math.min(160, w * 0.25) * nmPerPx, len = NICE[0];
    for (var i = 0; i < NICE.length; i++) if (NICE[i] <= target) len = NICE[i];
    var px = len / nmPerPx, x = 14, y = h - 16;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, x - 8, y - 22, px + 16, 32, 8); ctx.fill();
    ctx.fillStyle = '#26121A';
    ctx.fillRect(x, y, px, 3);
    ctx.fillRect(x, y - 4, 2, 7); ctx.fillRect(x + px - 2, y - 4, 2, 7);
    ctx.font = '600 12px ' + FONT; ctx.textBaseline = 'bottom';
    ctx.fillText(formatNm(len), x, y - 4);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* Zoom (wheel) and pan (drag) viewer for a world measured in nm.
     opts.draw(ctx, view) draws the world; view.s = px per nm, view.x/y = screen offset of world origin. */
  function viewer(canvas, opts) {
    var world = { w: opts.worldW || 1000, h: opts.worldH || 1000 };
    var zoom = 1, cx = 0.5, cy = 0.5; // centre of view in world fractions
    var drag = null;
    var api = {};

    function view(w, h) {
      var s0 = Math.min(w / world.w, h / world.h) * 0.92;
      var s = s0 * zoom;
      return { s: s, x: w / 2 - cx * world.w * s, y: h / 2 - cy * world.h * s, w: w, h: h };
    }

    function draw() {
      var f = fit(canvas); if (!f) return;
      var ctx = f.ctx;
      ctx.clearRect(0, 0, f.w, f.h);
      var v = view(f.w, f.h);
      opts.draw(ctx, v);
      scaleBar(ctx, f.w, f.h, 1 / v.s);
    }
    var redraw = rafThrottle(draw);

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect(), v = view(r.width, r.height);
      var wx = (e.clientX - r.left - v.x) / v.s, wy = (e.clientY - r.top - v.y) / v.s;
      var nz = Math.min(40, Math.max(0.5, zoom * Math.exp(-e.deltaY * 0.0015)));
      var s0 = v.s / zoom, ns = s0 * nz;
      // keep the point under the cursor fixed
      cx = (r.width / 2 - (e.clientX - r.left - wx * ns)) / (world.w * ns);
      cy = (r.height / 2 - (e.clientY - r.top - wy * ns)) / (world.h * ns);
      zoom = nz;
      redraw();
    }, { passive: false });
    canvas.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, cx: cx, cy: cy };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var r = canvas.getBoundingClientRect(), v = view(r.width, r.height);
      cx = drag.cx - (e.clientX - drag.x) / (world.w * v.s);
      cy = drag.cy - (e.clientY - drag.y) / (world.h * v.s);
      redraw();
    });
    function end() { drag = null; canvas.classList.remove('is-dragging'); }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', function (e) {
      var step = 0.08 / zoom, used = true;
      if (e.key === 'ArrowLeft') cx -= step; else if (e.key === 'ArrowRight') cx += step;
      else if (e.key === 'ArrowUp') cy -= step; else if (e.key === 'ArrowDown') cy += step;
      else if (e.key === '+' || e.key === '=') zoom = Math.min(40, zoom * 1.25);
      else if (e.key === '-') zoom = Math.max(0.5, zoom / 1.25);
      else used = false;
      if (used) { e.preventDefault(); redraw(); }
    });
    onResize(canvas, redraw);

    api.redraw = redraw;
    api.reset = function () { zoom = 1; cx = 0.5; cy = 0.5; redraw(); };
    api.setWorld = function (w, h) { world.w = w; world.h = h; };
    return api;
  }

  function axesBox(ctx, x0, y0, x1, y1) {
    ctx.strokeStyle = '#E7C9CD'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
  }

  /* Pulse trace: two lines over time plus class ticks. */
  function trace(canvas, tr, colors) {
    var f = fit(canvas); if (!f) return;
    var ctx = f.ctx, w = f.w, h = f.h;
    ctx.clearRect(0, 0, w, h);
    var L = 46, R = 12, T = 14, B = 52;
    var x0 = L, x1 = w - R, y0 = T, y1 = h - B;
    var maxV = 0.5;
    tr.lf.forEach(function (v) { if (v > maxV) maxV = v; });
    tr.hf.forEach(function (v) { if (v > maxV) maxV = v; });
    maxV = Math.ceil(maxV * 2) / 2;
    var X = function (t) { return x0 + t / tr.tEnd * (x1 - x0); };
    var Y = function (v) { return y1 - Math.max(-0.1, v) / maxV * (y1 - y0); };

    ctx.font = '12px ' + FONT; ctx.fillStyle = '#5A4A50';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var g = 0; g <= maxV + 1e-9; g += 0.5) {
      ctx.strokeStyle = '#F5E4E6'; ctx.beginPath(); ctx.moveTo(x0, Y(g)); ctx.lineTo(x1, Y(g)); ctx.stroke();
      ctx.fillText(g.toFixed(1), x0 - 6, Y(g));
    }
    axesBox(ctx, x0, y0, x1, y1);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var t = 0; t <= tr.tEnd; t += 2) ctx.fillText(t + '', X(t), y1 + 22);
    ctx.fillText('Time (ms)', (x0 + x1) / 2, y1 + 36);
    ctx.save(); ctx.translate(12, (y0 + y1) / 2); ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle'; ctx.fillText('Current dip (relative)', 0, 0); ctx.restore();

    function line(vals, color, width) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath();
      vals.forEach(function (v, i) { var x = X(tr.t[i]), y = Y(v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    }
    line(tr.hf, colors.hf, 1.8);
    line(tr.lf, colors.lf, 2.2);

    tr.ticks.forEach(function (tk) {
      ctx.fillStyle = colors[tk.cls];
      roundRect(ctx, X(tk.t) - 9, y1 + 5, 18, 10, 3); ctx.fill();
    });
  }

  /* Simple vertical bar chart. items: [{label, value, color}] */
  function bars(canvas, items) {
    var f = fit(canvas); if (!f) return;
    var ctx = f.ctx, w = f.w, h = f.h;
    ctx.clearRect(0, 0, w, h);
    var B = 44, T = 26, max = 1;
    items.forEach(function (i) { if (i.value > max) max = i.value; });
    var slot = (w - 20) / items.length, bw = Math.min(70, slot * 0.6);
    ctx.strokeStyle = '#E7C9CD';
    ctx.beginPath(); ctx.moveTo(10, h - B); ctx.lineTo(w - 10, h - B); ctx.stroke();
    items.forEach(function (it, n) {
      var cx = 10 + slot * (n + 0.5), bh = (h - B - T) * it.value / max;
      var grad = ctx.createLinearGradient(0, h - B - bh, 0, h - B);
      grad.addColorStop(0, it.color); grad.addColorStop(1, shade(it.color, -0.25));
      ctx.fillStyle = grad;
      roundRect(ctx, cx - bw / 2, h - B - bh, bw, Math.max(bh, 0.01), Math.min(8, bh / 2)); ctx.fill();
      ctx.fillStyle = '#26121A'; ctx.font = '700 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(String(it.value), cx, h - B - bh - 4);
      ctx.font = '13px ' + FONT; ctx.fillStyle = '#5A4A50'; ctx.textBaseline = 'top';
      ctx.fillText(it.label, cx, h - B + 8);
    });
  }

  function hexRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, k) {
    var c = hexRgb(hex).map(function (v) { return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); });
    return 'rgb(' + c.join(',') + ')';
  }

  NF.charts = { fit: fit, onResize: onResize, rafThrottle: rafThrottle, viewer: viewer, scaleBar: scaleBar,
    trace: trace, bars: bars, roundRect: roundRect, hexRgb: hexRgb, shade: shade, formatNm: formatNm, FONT: FONT };
})();
