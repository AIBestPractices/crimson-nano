/* A tiny 3D renderer (no libraries) and every 3D scene on the site.
   World units: nm for chip scenes, arbitrary units for illustrations. z is up.
   Flat-shaded polygons, painter's algorithm, orbit camera. */
(function () {
  var NF = window.NF = window.NF || {};
  var CH = function () { return NF.charts; };

  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  var LIGHT = norm([-0.35, -0.5, 0.85]);

  var colorCache = {};
  function rgb(c) {
    if (Array.isArray(c)) return c;
    if (colorCache[c]) return colorCache[c];
    var n = parseInt(c.slice(1), 16);
    return (colorCache[c] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  function css(c, k, a) {
    var v = rgb(c);
    var r = Math.min(255, Math.round(v[0] * k)), g = Math.min(255, Math.round(v[1] * k)), b = Math.min(255, Math.round(v[2] * k));
    return a == null || a >= 1 ? 'rgb(' + r + ',' + g + ',' + b + ')' : 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function mix(c1, c2, t) {
    var a = rgb(c1), b = rgb(c2);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  /* ---------- geometry helpers ---------- */
  function poly(pts, color, o) {
    o = o || {};
    return { p: pts, c: color, a: o.alpha == null ? 1 : o.alpha, layer: o.layer || 0, line: !!o.line, width: o.width || 1, stroke: o.stroke !== false };
  }
  function quad(a, b, c, d, color, o) { return poly([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]], color, o); }
  function line(a, b, color, o) { o = Object.assign({ line: true }, o || {}); return poly([a[0], a[1], a[2], b[0], b[1], b[2]], color, o); }

  /* A box with five faces (no bottom). */
  function box(x, y, z, w, d, h, color, o) {
    var X = x + w, Y = y + d, Z = z + h;
    return [
      quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], color, o),
      quad([x, y, z], [X, y, z], [X, y, Z], [x, y, Z], color, o),
      quad([X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z], color, o),
      quad([X, Y, z], [x, Y, z], [x, Y, Z], [X, Y, Z], color, o),
      quad([x, Y, z], [x, y, z], [x, y, Z], [x, Y, Z], color, o)
    ];
  }

  /* A flat disc facing up. */
  function disc(cx, cy, z, r, color, o) {
    var n = (o && o.segments) || 28, pts = [];
    for (var i = 0; i < n; i++) { var t = i / n * Math.PI * 2; pts.push(cx + r * Math.cos(t), cy + r * Math.sin(t), z); }
    return poly(pts, color, o);
  }

  /* A slab of resist with holes: closed cells form the top, walls only where closed meets open.
     Runs of closed cells in each row merge into one top face. Outside the grid counts as open. */
  function moldFromGrid(cols, rows, cell, isOpen, o) {
    var h = o.h, polys = [];
    var closed = function (i, j) { return i >= 0 && j >= 0 && i < cols && j < rows && !isOpen(i, j); };
    var W = cols * cell, H = rows * cell, base = o.base || h * 0.8;
    polys.push(quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], o.floor, { layer: 0 }));
    polys.push(quad([0, 0, -base], [W, 0, -base], [W, 0, 0], [0, 0, 0], o.side, { layer: 0 }));
    polys.push(quad([W, 0, -base], [W, H, -base], [W, H, 0], [W, 0, 0], o.side, { layer: 0 }));
    polys.push(quad([W, H, -base], [0, H, -base], [0, H, 0], [W, H, 0], o.side, { layer: 0 }));
    polys.push(quad([0, H, -base], [0, 0, -base], [0, 0, 0], [0, H, 0], o.side, { layer: 0 }));
    var i, j, s;
    for (j = 0; j < rows; j++) {
      // top faces
      for (i = 0; i < cols; i++) {
        if (!closed(i, j)) continue;
        s = i; while (i + 1 < cols && closed(i + 1, j)) i++;
        polys.push(quad([s * cell, j * cell, h], [(i + 1) * cell, j * cell, h], [(i + 1) * cell, (j + 1) * cell, h], [s * cell, (j + 1) * cell, h], o.top, { layer: 2 }));
      }
      // walls facing -y and +y
      [[-1, j * cell], [1, (j + 1) * cell]].forEach(function (side) {
        for (var a = 0; a < cols; a++) {
          if (!(closed(a, j) && !closed(a, j + side[0]))) continue;
          var b = a; while (b + 1 < cols && closed(b + 1, j) && !closed(b + 1, j + side[0])) b++;
          polys.push(quad([a * cell, side[1], 0], [(b + 1) * cell, side[1], 0], [(b + 1) * cell, side[1], h], [a * cell, side[1], h], o.wall, { layer: 1 }));
          a = b;
        }
      });
    }
    for (i = 0; i < cols; i++) {
      [[-1, i * cell], [1, (i + 1) * cell]].forEach(function (side) {
        for (var a = 0; a < rows; a++) {
          if (!(closed(i, a) && !closed(i + side[0], a))) continue;
          var b = a; while (b + 1 < rows && closed(i, b + 1) && !closed(i + side[0], b + 1)) b++;
          polys.push(quad([side[1], a * cell, 0], [side[1], (b + 1) * cell, 0], [side[1], (b + 1) * cell, h], [side[1], a * cell, h], o.wall, { layer: 1 }));
          a = b;
        }
      });
    }
    return polys;
  }

  /* Pre-compute flat shading: brightness = 0.45 + 0.55 |normal . light|. */
  function prepare(polys) {
    polys.forEach(function (q) {
      var p = q.p;
      if (q.line) { q.fill = css(q.c, 1, q.a); return; }
      var ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
      var k = p.length >= 9 ? 6 : 3;
      var vx = p[k] - p[0], vy = p[k + 1] - p[1], vz = p[k + 2] - p[2];
      var n = norm([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
      var b = 0.45 + 0.55 * Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      q.fill = css(q.c, b, q.a);
      q.s = new Float32Array(p.length / 3 * 2);
    });
    return polys;
  }

  function bounds(polys) {
    var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    polys.forEach(function (q) {
      for (var i = 0; i < q.p.length; i += 3) for (var d = 0; d < 3; d++) {
        if (q.p[i + d] < mn[d]) mn[d] = q.p[i + d];
        if (q.p[i + d] > mx[d]) mx[d] = q.p[i + d];
      }
    });
    return { min: mn, max: mx };
  }

  /* ---------- camera and projection ---------- */
  function projector(cam, b, w, h, o) {
    var c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    var span = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], (b.max[2] - b.min[2]) * 1.5) || 1;
    var D = 2.6 * span;
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var s = cam.zoom * Math.min(w, h * (o.fitWide ? 1.75 : 1.25)) / (span * 1.42);
    var ox = w / 2, oy = h / 2 + (o.lift || 0) * h;
    function project(x, y, z) {
      if (Array.isArray(x)) { z = x[2]; y = x[1]; x = x[0]; }
      x -= c[0]; y -= c[1]; z -= c[2];
      var xr = x * cy - y * sy, yr = x * sy + y * cy;
      var up = yr * sp + z * cp, depth = yr * cp - z * sp;
      var f = D / (D + depth);
      return { x: ox + xr * f * s, y: oy - up * f * s, d: depth, f: f };
    }
    project.scale = s; project.span = span;
    return project;
  }

  /* ---------- the view: canvas + scene + interaction ---------- */
  function view(canvas, build, o) {
    o = o || {};
    var start = { yaw: o.yaw == null ? -0.55 : o.yaw, pitch: o.pitch == null ? 0.85 : o.pitch, zoom: o.zoom || 1 };
    var cam = { yaw: start.yaw, pitch: start.pitch, zoom: start.zoom };
    var scene = null, api = { cam: cam, dragging: false };
    var drag = null;

    function clampCam() {
      cam.pitch = Math.min(1.45, Math.max(0.15, cam.pitch));
      cam.zoom = Math.min(6, Math.max(0.4, cam.zoom));
    }

    function draw() {
      var f = CH().fit(canvas);
      if (!f) return;
      if (!scene) {
        var built = build();
        scene = { polys: prepare(built.polys || built), bounds: built.bounds };
        if (!scene.bounds) scene.bounds = bounds(scene.polys);
      }
      var ctx = f.ctx, w = f.w, h = f.h;
      ctx.clearRect(0, 0, w, h);
      if (!o.transparent) {
        var g = ctx.createRadialGradient(w * 0.5, h * 0.35, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
        g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#FBE9EA');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      var project = projector(cam, scene.bounds, w, h, o);
      var list = scene.polys;
      for (var n = 0; n < list.length; n++) {
        var q = list[n], p = q.p, d = 0, m = p.length / 3;
        if (!q.s) q.s = new Float32Array(m * 2);
        for (var i = 0; i < m; i++) {
          var r = project(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
          q.s[i * 2] = r.x; q.s[i * 2 + 1] = r.y; d += r.d;
        }
        q.depth = d / m;
      }
      var sorted = list.slice().sort(function (a, b) { return a.layer - b.layer || b.depth - a.depth; });
      ctx.lineJoin = 'round';
      for (n = 0; n < sorted.length; n++) {
        q = sorted[n];
        var s = q.s;
        ctx.beginPath();
        ctx.moveTo(s[0], s[1]);
        for (i = 2; i < s.length; i += 2) ctx.lineTo(s[i], s[i + 1]);
        if (q.line) {
          ctx.strokeStyle = q.fill; ctx.lineWidth = q.width; ctx.stroke();
        } else {
          ctx.closePath();
          ctx.fillStyle = q.fill; ctx.fill();
          if (q.stroke && q.a >= 1) { ctx.strokeStyle = q.fill; ctx.lineWidth = 0.6; ctx.stroke(); }
        }
      }
      if (o.overlay) o.overlay(ctx, project, project.scale, api, w, h);
    }

    var redraw = CH().rafThrottle(draw);
    api.redraw = redraw;
    api.drawNow = draw;
    api.rebuild = function () { scene = null; redraw(); };
    api.reset = function () { cam.yaw = start.yaw; cam.pitch = start.pitch; cam.zoom = start.zoom; redraw(); if (o.onReset) o.onReset(); };

    canvas.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY };
      api.dragging = true;
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      cam.yaw -= (e.clientX - drag.x) * 0.008;
      cam.pitch += (e.clientY - drag.y) * 0.006;
      drag.x = e.clientX; drag.y = e.clientY;
      clampCam(); redraw();
    });
    function end() { drag = null; api.dragging = false; canvas.classList.remove('is-dragging'); }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.zoom *= Math.exp(-e.deltaY * 0.0012);
      clampCam(); redraw();
    }, { passive: false });
    canvas.addEventListener('keydown', function (e) {
      var used = true;
      if (e.key === 'ArrowLeft') cam.yaw += 0.1;
      else if (e.key === 'ArrowRight') cam.yaw -= 0.1;
      else if (e.key === 'ArrowUp') cam.pitch += 0.06;
      else if (e.key === 'ArrowDown') cam.pitch -= 0.06;
      else if (e.key === '+' || e.key === '=') cam.zoom *= 1.15;
      else if (e.key === '-') cam.zoom /= 1.15;
      else used = false;
      if (used) { e.preventDefault(); clampCam(); redraw(); }
    });
    CH().onResize(canvas, redraw);
    return api;
  }

  /* ---------- painting artificial red blood cells ---------- */

  /* Paint a shaded disc given its screen centre, ellipse axes and angle. */
  function paintCell(ctx, x, y, major, minor, angle, o) {
    var base = o.color, alpha = o.alpha == null ? 1 : o.alpha;
    minor = Math.max(minor, major * 0.06);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y); ctx.rotate(angle); ctx.scale(major, minor);
    var g = ctx.createRadialGradient(-0.32, -0.38, 0.05, 0, 0, 1.05);
    g.addColorStop(0, css(base, 1.55)); g.addColorStop(0.45, css(base, 1)); g.addColorStop(1, css(base, 0.62));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    if (o.dimple !== false) {
      var d = ctx.createRadialGradient(0.04, 0.08, 0, 0.04, 0.08, 0.5);
      d.addColorStop(0, css(base, 0.45, 0.9)); d.addColorStop(0.7, css(base, 0.7, 0.35)); d.addColorStop(1, css(base, 0.8, 0));
      ctx.fillStyle = d;
      ctx.beginPath(); ctx.arc(0.04, 0.08, 0.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 0.07;
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath(); ctx.arc(0, 0, 0.9, Math.PI * 0.95, Math.PI * 1.75); ctx.stroke();
    if (o.ring) {
      ctx.lineWidth = 0.12; ctx.strokeStyle = o.ring;
      ctx.beginPath(); ctx.arc(0, 0, 1.3, 0, Math.PI * 2); ctx.stroke();
    }
    if (o.outline) {
      ctx.lineWidth = 0.14; ctx.strokeStyle = o.outline;
      ctx.beginPath(); ctx.arc(0, 0, 1.22, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  /* Ellipse of a projected disc from two projected radius vectors (conjugate semi-diameters). */
  function ellipseOf(a, b) {
    var sxx = a[0] * a[0] + b[0] * b[0], syy = a[1] * a[1] + b[1] * b[1], sxy = a[0] * a[1] + b[0] * b[1];
    var tr = sxx + syy, det = sxx * syy - sxy * sxy;
    var disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    return { major: Math.sqrt(tr / 2 + disc), minor: Math.sqrt(Math.max(0, tr / 2 - disc)), angle: 0.5 * Math.atan2(2 * sxy, sxx - syy) };
  }

  /* Draw a cell in 3D: centre c, in-plane radius vectors u and v, thickness along the normal. */
  function drawCell(ctx, project, c, r, o) {
    o = o || {};
    var tilt = o.tilt || 0, spin = o.spin || 0;
    var cs = Math.cos(spin), sn = Math.sin(spin), ct = Math.cos(tilt), st = Math.sin(tilt);
    var u = [r * cs, r * sn, 0];
    var v = [-r * sn * ct, r * cs * ct, r * st];
    var n = [sn * st, -cs * st, ct];
    var thick = (o.thick == null ? 0.28 : o.thick) * r;
    var pc = project(c[0], c[1], c[2]);
    var pu = project(c[0] + u[0], c[1] + u[1], c[2] + u[2]);
    var pv = project(c[0] + v[0], c[1] + v[1], c[2] + v[2]);
    var e = ellipseOf([pu.x - pc.x, pu.y - pc.y], [pv.x - pc.x, pv.y - pc.y]);
    var pb = project(c[0] - n[0] * thick, c[1] - n[1] * thick, c[2] - n[2] * thick);
    // soft shadow and thickness
    if (o.shadow !== false) {
      var ps = project(c[0], c[1], o.floorZ == null ? c[2] - thick * 1.2 : o.floorZ);
      ctx.save(); ctx.globalAlpha = 0.18 * (o.alpha == null ? 1 : o.alpha);
      ctx.fillStyle = '#3a0a12';
      ctx.beginPath(); ctx.ellipse(ps.x, ps.y, e.major * 1.05, Math.max(1, e.minor * 1.05), e.angle, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.save(); ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.fillStyle = css(o.color, 0.55);
    ctx.beginPath(); ctx.ellipse(pb.x, pb.y, e.major, Math.max(0.5, e.minor), e.angle, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    paintCell(ctx, pc.x, pc.y, e.major, e.minor, e.angle, o);
    return { x: pc.x, y: pc.y, d: pc.d, major: e.major, minor: e.minor };
  }

  /* Small text label in a rounded pill. */
  function label(ctx, text, x, y, bg, fg) {
    ctx.save();
    ctx.font = '600 12px ' + CH().FONT;
    var w = ctx.measureText(text).width + 12;
    ctx.fillStyle = bg;
    CH().roundRect(ctx, x - w / 2, y - 10, w, 20, 10); ctx.fill();
    ctx.fillStyle = fg || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  /* ---------- scenes ---------- */
  var COL = function () { return NF.config.colors; };
  var MOLD_STYLE = function () {
    return { top: '#FFF7F8', wall: '#C9283E', floor: '#A8122B', side: '#EBD5D8' };
  };

  /* Design: resist slab with molds as crimson hollows (rasterised coarsely). */
  function designMold(design) {
    var L = NF.geometry.layout(design);
    var cols = Math.min(190, Math.max(80, Math.round(L.width / 30)));
    var cell = L.width / cols;
    var ras = NF.geometry.rasterise(L, cell);
    var h = L.width * 0.035;
    return moldFromGrid(ras.w, ras.h, cell, function (i, j) { return ras.data[j * ras.w + i] === 1; },
      Object.assign({ h: h }, MOLD_STYLE()));
  }

  /* Fabricated mold: as it really opened. A coarse cell counts as open if any
     simulation pixel inside it opened, so thin bridges between fused molds stay visible. */
  function fabMold(sim) {
    var W = sim.layout.width, cols = Math.min(190, sim.w), cell = W / cols;
    var px = sim.px, w = sim.w, h = sim.h;
    var rows = Math.round(sim.layout.height / cell);
    var grid = new Uint8Array(cols * rows);
    for (var y = 0; y < h; y++) {
      var j = Math.min(rows - 1, Math.floor((y + 0.5) * px / cell));
      for (var x = 0; x < w; x++) {
        if (sim.open[y * w + x]) grid[j * cols + Math.min(cols - 1, Math.floor((x + 0.5) * px / cell))] = 1;
      }
    }
    return moldFromGrid(cols, rows, cell, function (i, j) { return grid[j * cols + i] === 1; },
      Object.assign({ h: W * 0.035 }, MOLD_STYLE()));
  }

  /* Energy landscape: dose x energy as height, glass plane at the threshold. */
  function energy(sim) {
    var S = 90, W = sim.layout.width, H = sim.layout.height, thr = NF.config.litho.threshold;
    var vals = new Float32Array(S * S), maxV = 0;
    // each sample is the highest energy in its block of simulation pixels, so a peak
    // rises above the glass plane exactly where some part of that block opened
    for (var y = 0; y < sim.h; y++) {
      var jj = Math.min(S - 1, Math.floor(y / sim.h * S)), row = y * sim.w;
      for (var x = 0; x < sim.w; x++) {
        var k = jj * S + Math.min(S - 1, Math.floor(x / sim.w * S)), e = sim.energy[row + x];
        if (e > vals[k]) vals[k] = e;
      }
    }
    for (var n = 0; n < S * S; n++) { vals[n] *= sim.dose; if (vals[n] > maxV) maxV = vals[n]; }
    var j, i;
    var Z = W * 0.1 / Math.max(1, maxV);
    var polys = [];
    polys.push(quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], '#F3E1E3', { layer: 0 }));
    var X = function (i) { return (i + 0.5) / S * W; }, Y = function (j) { return (j + 0.5) / S * H; };
    for (j = 0; j < S - 1; j++) for (i = 0; i < S - 1; i++) {
      var a = vals[j * S + i], b = vals[j * S + i + 1], c = vals[(j + 1) * S + i + 1], d = vals[(j + 1) * S + i];
      var avg = (a + b + c + d) / 4;
      var col = avg >= thr ? mix('#E0213B', '#7E0819', Math.min(1, (avg - thr) / 0.8)) : mix('#FCF3F4', '#EDB7BE', Math.min(1, avg / thr));
      polys.push(quad([X(i), Y(j), a * Z], [X(i + 1), Y(j), b * Z], [X(i + 1), Y(j + 1), c * Z], [X(i), Y(j + 1), d * Z], col, { layer: 1 }));
    }
    var T = 12, zt = thr * Z;
    for (j = 0; j < T; j++) for (i = 0; i < T; i++) {
      polys.push(quad([i / T * W, j / T * H, zt], [(i + 1) / T * W, j / T * H, zt], [(i + 1) / T * W, (j + 1) / T * H, zt], [i / T * W, (j + 1) / T * H, zt],
        '#BFE0F5', { layer: 1, alpha: 0.30, stroke: false }));
    }
    return { polys: polys, bounds: { min: [0, 0, 0], max: [W, H, Z * 1.2] } };
  }

  /* A plain chip plate on which the cast cells lie. */
  function plate(sim) {
    var W = sim.layout.width, H = sim.layout.height, t = W * 0.03;
    return { polys: box(0, 0, -t, W, H, t, '#F7E9EB'), bounds: { min: [0, 0, -t], max: [W, H, W * 0.05] } };
  }

  /* Sensor close-up: dark chip, glass channel, two pairs of gold electrodes. */
  var SENSOR = { len: 300, cy: 50, chW: 24, electrodes: [125, 185] };
  function sensor() {
    var polys = [], G = COL().gold;
    polys = polys.concat(box(0, 0, -8, SENSOR.len, 100, 8, '#2B1A21', { layer: 0 }));
    SENSOR.electrodes.forEach(function (x) {
      polys = polys.concat(box(x - 5, 6, 0, 10, 36, 2.2, G, { layer: 1 }));
      polys = polys.concat(box(x - 5, 58, 0, 10, 36, 2.2, G, { layer: 1 }));
      polys = polys.concat(box(x - 12, 2, 0, 24, 10, 2.8, G, { layer: 1 }));
      polys = polys.concat(box(x - 12, 88, 0, 24, 10, 2.8, G, { layer: 1 }));
    });
    var y0 = SENSOR.cy - SENSOR.chW / 2;
    polys = polys.concat(box(0, y0 - 3, 0, SENSOR.len, 3, 13, '#D9ECF7', { layer: 3, alpha: 0.35 }));
    polys = polys.concat(box(0, y0 + SENSOR.chW, 0, SENSOR.len, 3, 13, '#D9ECF7', { layer: 3, alpha: 0.35 }));
    polys.push(quad([0, y0, 0.2], [SENSOR.len, y0, 0.2], [SENSOR.len, y0 + SENSOR.chW, 0.2], [0, y0 + SENSOR.chW, 0.2], '#3A2730', { layer: 0 }));
    polys.push(quad([0, y0 - 3, 13], [SENSOR.len, y0 - 3, 13], [SENSOR.len, y0 + SENSOR.chW + 3, 13], [0, y0 + SENSOR.chW + 3, 13], '#E6F3FB', { layer: 4, alpha: 0.16, stroke: false }));
    return { polys: polys, bounds: { min: [0, 0, -8], max: [SENSOR.len, 100, 20] } };
  }

  /* Scatter plot axes: x = size, y = inside signal, z = length. */
  var SCATTER = { x: [0, 2.6], y: [0.6, 1.8], z: [0, 2.6], X: 100, Y: 100, Z: 80 };
  function scatterAxes() {
    var polys = [], S = SCATTER, grid = '#E7C3C8';
    polys.push(quad([0, 0, 0], [S.X, 0, 0], [S.X, S.Y, 0], [0, S.Y, 0], '#FFFFFF', { layer: 0, alpha: 0.7, stroke: false }));
    for (var i = 0; i <= 5; i++) {
      var t = i / 5;
      polys.push(line([t * S.X, 0, 0], [t * S.X, S.Y, 0], grid, { layer: 1 }));
      polys.push(line([0, t * S.Y, 0], [S.X, t * S.Y, 0], grid, { layer: 1 }));
    }
    polys.push(line([0, 0, 0], [S.X * 1.05, 0, 0], '#5A4A50', { layer: 1, width: 1.6 }));
    polys.push(line([0, 0, 0], [0, S.Y * 1.05, 0], '#5A4A50', { layer: 1, width: 1.6 }));
    polys.push(line([0, 0, 0], [0, 0, S.Z * 1.05], '#5A4A50', { layer: 1, width: 1.6 }));
    for (i = 1; i <= 4; i++) polys.push(line([0, 0, i / 4 * S.Z], [3, 0, i / 4 * S.Z], '#5A4A50', { layer: 1, width: 1.2 }));
    return { polys: polys, bounds: { min: [0, 0, 0], max: [S.X, S.Y, S.Z] } };
  }
  function scatterPos(f) {
    var S = SCATTER;
    var cl = function (v, r, L) { return Math.max(0, Math.min(1, (v - r[0]) / (r[1] - r[0]))) * L; };
    return [cl(f[0], S.x, S.X), cl(f[2], S.y, S.Y), cl(f[1], S.z, S.Z)];
  }

  /* Hero chip: resist plate with a 4 x 8 grid of donut molds, gold electrodes, glass channel. */
  var HERO = { molds: [], channelY: 55, plateZ: 3, electrodes: [150, 180], end: 214 };
  for (var row = 0; row < 4; row++) for (var col = 0; col < 8; col++) {
    HERO.molds.push([16 + col * 10.6, 21 + row * 22.6 + (row === 1 ? -3 : row === 2 ? 3 : 0)]);
  }
  function heroChip() {
    var polys = [], G = COL().gold;
    polys = polys.concat(box(0, 0, -10, 222, 110, 10, '#2B1A21', { layer: 0 }));
    polys = polys.concat(box(10, 10, 0, 86, 90, HERO.plateZ, '#F7EDEE', { layer: 1 }));
    HERO.molds.forEach(function (m) {
      polys.push(disc(m[0], m[1], HERO.plateZ + 0.01, 4.2, '#A3142C', { layer: 2, segments: 24 }));
      polys.push(disc(m[0], m[1], HERO.plateZ + 0.02, 1.7, '#EFD9DC', { layer: 3, segments: 16 }));
    });
    HERO.electrodes.forEach(function (x) {
      polys = polys.concat(box(x - 4, 16, 0, 8, 31, 1.6, G, { layer: 1 }));
      polys = polys.concat(box(x - 4, 63, 0, 8, 31, 1.6, G, { layer: 1 }));
      polys = polys.concat(box(x - 9, 8, 0, 18, 9, 2.2, G, { layer: 1 }));
      polys = polys.concat(box(x - 9, 93, 0, 18, 9, 2.2, G, { layer: 1 }));
    });
    var y0 = HERO.channelY - 8;
    polys.push(quad([98, y0, 0.1], [220, y0, 0.1], [220, y0 + 16, 0.1], [98, y0 + 16, 0.1], '#3B2630', { layer: 1 }));
    polys = polys.concat(box(98, y0 - 2, 0, 122, 2, 11, '#DCEFFA', { layer: 4, alpha: 0.4 }));
    polys = polys.concat(box(98, y0 + 16, 0, 122, 2, 11, '#DCEFFA', { layer: 4, alpha: 0.4 }));
    polys.push(quad([98, y0 - 2, 11], [220, y0 - 2, 11], [220, y0 + 18, 11], [98, y0 + 18, 11], '#EAF6FD', { layer: 5, alpha: 0.18, stroke: false }));
    return { polys: polys, bounds: { min: [0, 0, -10], max: [222, 110, 16] } };
  }

  NF.three = { view: view, box: box, disc: disc, quad: quad, line: line, moldFromGrid: moldFromGrid,
    drawCell: drawCell, paintCell: paintCell, ellipseOf: ellipseOf, label: label, css: css, mix: mix };
  NF.scenes = { designMold: designMold, fabMold: fabMold, energy: energy, plate: plate, sensor: sensor,
    scatterAxes: scatterAxes, scatterPos: scatterPos, heroChip: heroChip,
    SENSOR: SENSOR, SCATTER: SCATTER, HERO: HERO };
})();
