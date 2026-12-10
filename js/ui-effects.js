/* Visual effects: floating 3D blood cells in the header, halftone parallax,
   card tilt, and the animated hero chip. Everything stops for reduced motion. */
(function () {
  var NF = window.NF;
  var C = NF.config, U = NF.ui, $ = U.$;
  var reduced = function () { return U.reducedMotion.matches; };
  var finePointer = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };

  /* ---------- header: drifting biconcave discs ---------- */
  var header = { cells: [], running: false };
  function seedHeader() {
    var R = NF.sensors.rng(42);
    header.cells = [];
    for (var i = 0; i < 22; i++) {
      var z = 0.25 + 0.75 * R();
      header.cells.push({ x: R(), y: R(), z: z, a: R() * 6.28, squash: 0.45 + 0.5 * R(), spin: (R() - 0.5) * 0.25, vx: 0.004 + 0.012 * z, phase: R() * 6.28 });
    }
    header.cells.sort(function (a, b) { return a.z - b.z; });
  }
  function drawHeader(t) {
    var f = NF.charts.fit($('header-cells')); if (!f) return;
    var ctx = f.ctx;
    ctx.clearRect(0, 0, f.w, f.h);
    header.cells.forEach(function (c) {
      var x = ((c.x + t * c.vx * 0.06) % 1.1) * (f.w + 80) - 40;
      var y = c.y * f.h + Math.sin(t * 0.4 + c.phase) * 6 * c.z;
      var r = 9 + c.z * 24;
      var squash = c.squash + Math.sin(t * 0.3 + c.phase) * 0.12;
      NF.three.paintCell(ctx, x, y, r, r * Math.min(1, Math.max(0.2, squash)), c.a + t * c.spin, { color: c.z > 0.6 ? '#F2475E' : '#E0304A', alpha: 0.2 + 0.55 * c.z });
    });
  }
  function headerLoop(now) {
    if (!header.running) return;
    drawHeader(now / 1000);
    requestAnimationFrame(headerLoop);
  }
  function startHeader() {
    if (reduced()) { header.running = false; drawHeader(8); return; }
    if (!header.running) { header.running = true; requestAnimationFrame(headerLoop); }
  }

  /* ---------- background parallax (mouse + scroll) ---------- */
  var par = { mx: 0, my: 0, queued: false };
  function applyParallax() {
    par.queued = false;
    var s = document.documentElement.style, sy = window.scrollY || 0;
    if (reduced()) { ['--ax', '--ay', '--bx', '--by'].forEach(function (k) { s.setProperty(k, '0px'); }); return; }
    s.setProperty('--ax', (par.mx * -14).toFixed(1) + 'px');
    s.setProperty('--ay', ((par.my * -10 - sy * 0.05) % 60).toFixed(1) + 'px');
    s.setProperty('--bx', (par.mx * -30).toFixed(1) + 'px');
    s.setProperty('--by', ((par.my * -20 - sy * 0.12) % 72).toFixed(1) + 'px');
  }
  function queueParallax() { if (!par.queued) { par.queued = true; requestAnimationFrame(applyParallax); } }

  /* ---------- card tilt toward the pointer (hover devices only) ---------- */
  var tilted = null;
  function onTiltMove(e) {
    if (reduced() || !finePointer.matches) return;
    var el = e.target.closest && e.target.closest('.tilt');
    if (tilted && tilted !== el) { tilted.style.transform = ''; tilted = null; }
    if (!el) return;
    tilted = el;
    var r = el.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = 'perspective(700px) rotateX(' + (-y * 12).toFixed(2) + 'deg) rotateY(' + (x * 14).toFixed(2) + 'deg) translateY(-2px)';
  }

  /* ---------- hero: animated chip ---------- */
  var H = NF.scenes.HERO;
  var hero = { view: null, running: false, cells: [], base: null, last: null, mouse: { x: 0, y: 0 }, visible: true, t: 0 };
  var PERIOD = 9.5;

  function spawn(c, now, R) {
    c.mold = H.molds[Math.floor(R() * H.molds.length)];
    c.faulty = R() < 0.12;
    c.start = now;
    c.spin = R() * 6.28;
    c.lane = (R() - 0.5) * 6;
  }

  function cellState(c, t) {
    var p = (t - c.start) / PERIOD, m = c.mold, ease = function (x) { return x * x * (3 - 2 * x); };
    var plateZ = H.plateZ;
    if (p < 0.18) {
      var q = p / 0.18;
      return { x: m[0], y: m[1], z: plateZ + 0.6 + ease(q) * 11, tilt: Math.sin(Math.PI * q) * 1.15, alpha: Math.min(1, q * 4) };
    }
    if (p < 0.38) {
      var g = ease((p - 0.18) / 0.2);
      return { x: m[0] + (100 - m[0]) * g, y: m[1] + (H.channelY + c.lane - m[1]) * g, z: plateZ + 11.6 - g * 6, tilt: 0, alpha: 1 };
    }
    var k = (p - 0.38) / 0.62;
    var x = 100 + k * (H.end - 100);
    return { x: x, y: H.channelY + c.lane + Math.sin(k * 9 + c.spin) * 0.8, z: 8.6, tilt: 0.12 * Math.sin(k * 7 + c.spin), alpha: Math.min(1, (1 - k) * 6) };
  }

  function heroOverlay(ctx, project) {
    var t = hero.t, items = [];
    hero.cells.forEach(function (c) {
      var s = cellState(c, t);
      var pr = project(s.x, s.y, s.z);
      items.push({ c: c, s: s, d: pr.d });
    });
    items.sort(function (a, b) { return b.d - a.d; });
    items.forEach(function (it) {
      var c = it.c, s = it.s;
      var flagged = c.faulty && s.x >= H.electrodes[0] - 4;
      NF.three.drawCell(ctx, project, [s.x, s.y, s.z], 4.3, {
        color: c.faulty ? C.colors.cellFaulty : C.colors.cellGood, tilt: s.tilt, spin: c.spin, alpha: s.alpha,
        ring: flagged ? C.colors.gold : null, floorZ: s.x > 98 ? 0.2 : H.plateZ, thick: 0.3
      });
    });
  }

  function heroFrame(now) {
    if (!hero.running) return;
    var t = now / 1000;
    hero.t = t;
    var R = hero.R;
    // respawn finished cells but keep each one's place in the cycle, so they stay spread out
    hero.cells.forEach(function (c) {
      var laps = Math.floor((t - c.start) / PERIOD);
      if (laps >= 1) { var keep = c.start + laps * PERIOD; spawn(c, t, R); c.start = keep; }
    });
    var cam = hero.view.cam;
    // keep what the user dragged, add a gentle sway and mouse follow
    if (hero.last) { hero.base.yaw += cam.yaw - hero.last.yaw; hero.base.pitch += cam.pitch - hero.last.pitch; }
    hero.base.pitch = Math.min(1.3, Math.max(0.3, hero.base.pitch));
    var sway = hero.view.dragging ? 0 : 1;
    cam.yaw = hero.base.yaw + sway * (Math.sin(t * 0.23) * 0.12 + hero.mouse.x * 0.12);
    cam.pitch = hero.base.pitch + sway * (Math.sin(t * 0.31) * 0.04 + hero.mouse.y * 0.06);
    hero.last = { yaw: cam.yaw, pitch: cam.pitch };
    hero.view.drawNow();
    requestAnimationFrame(heroFrame);
  }

  function initHero() {
    var START = { yaw: -0.42, pitch: 0.82 };
    hero.view = U.registerView('hero-canvas', NF.three.view($('hero-canvas'), NF.scenes.heroChip, {
      yaw: START.yaw, pitch: START.pitch, zoom: 1.2, transparent: true, fitWide: true, overlay: heroOverlay,
      onReset: function () { hero.base = { yaw: START.yaw, pitch: START.pitch }; hero.last = null; }
    }));
    hero.base = { yaw: START.yaw, pitch: START.pitch };
    hero.R = NF.sensors.rng(2012);
    for (var i = 0; i < 14; i++) {
      var c = {};
      spawn(c, 0, hero.R);
      c.start = -PERIOD * (i / 14);
      hero.cells.push(c);
    }
    hero.t = performance.now() / 1000;
    hero.cells.forEach(function (c) { c.start += hero.t; });
    window.addEventListener('pointermove', function (e) {
      hero.mouse.x = (e.clientX / window.innerWidth - 0.5) * 2;
      hero.mouse.y = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        hero.visible = entries[0].isIntersecting;
        if (hero.visible) startHero(); else stopHero();
      }).observe($('hero-canvas'));
    }
  }

  function startHero() {
    if (!hero.view) return;
    if (reduced()) { hero.running = false; hero.view.redraw(); return; }
    if (!hero.running && hero.visible && NF.currentPage === 'home') { hero.running = true; requestAnimationFrame(heroFrame); }
  }
  function stopHero() { hero.running = false; }

  function init() {
    seedHeader();
    startHeader();
    NF.charts.onResize($('header-cells'), function () { if (!header.running) drawHeader(8); });
    window.addEventListener('pointermove', function (e) {
      par.mx = e.clientX / window.innerWidth - 0.5; par.my = e.clientY / window.innerHeight - 0.5;
      queueParallax();
    }, { passive: true });
    window.addEventListener('scroll', queueParallax, { passive: true });
    document.addEventListener('pointermove', onTiltMove, { passive: true });
    document.addEventListener('pointerleave', function () { if (tilted) { tilted.style.transform = ''; tilted = null; } });
    initHero();
    if (U.reducedMotion.addEventListener) {
      U.reducedMotion.addEventListener('change', function () {
        header.running = false; startHeader(); applyParallax();
        stopHero(); startHero();
      });
    }
  }

  NF.effects = { init: init, startHero: startHero, stopHero: stopHero };
})();
