/* Navigation, compute pipeline, progress bar and summary panel. */
(function () {
  var NF = window.NF;
  var S = NF.state, U = NF.ui, $ = U.$;
  var PAGES = ['home', 'design', 'fabricate', 'sense', 'identify', 'learn'];
  var STEP_OF_PAGE = { fabricate: 'fab', sense: 'sense', identify: 'id' };

  /* ---------- compute pipeline: recompute whatever is missing, in order ---------- */
  NF.pipeline = {
    ensureFab: function () {
      if (!S.fab.data) {
        var sim = NF.litho.simulate(S.design, S.dose);
        NF.store.setResult('fab', { sim: sim, report: NF.defects.analyse(sim), dose: S.dose });
      }
      return S.fab.data;
    },
    ensureSense: function () {
      var fab = this.ensureFab();
      if (!S.sense.data) {
        var sensed = NF.sensors.measure(fab.report);
        NF.store.setResult('sense', { sensed: sensed, report: fab.report, trace: sensed.length ? NF.sensors.trace(sensed) : null });
      }
      return S.sense.data;
    },
    ensureId: function () {
      var sense = this.ensureSense();
      if (!S.id.data) {
        NF.store.setResult('id', { batch: NF.classifier.runBatch(sense.sensed, sense.report.total), report: sense.report });
      }
      return S.id.data;
    }
  };
  var ENSURE = { fab: 'ensureFab', sense: 'ensureSense', id: 'ensureId' };

  var computing = false;
  function computeIfNeeded(page) {
    var step = STEP_OF_PAGE[page];
    if (!step || S[step].status === 'ok' || computing) return;
    computing = true;
    var slowFab = !S.fab.data;
    if (slowFab && page === 'fabricate') NF.pages.fabricate.setBusy(true);
    document.body.classList.add('is-computing');
    // let the browser paint the overlay first
    setTimeout(function () {
      try {
        // nested recomputation, one redraw at the end
        NF.store.batch(function () { NF.pipeline[ENSURE[step]](); });
      } finally {
        computing = false;
        NF.pages.fabricate.setBusy(false);
        document.body.classList.remove('is-computing');
        scheduleRender();
      }
    }, slowFab ? 40 : 0);
  }

  /* ---------- header progress + summary panel ---------- */
  var STATUS_TEXT = { ok: 'Done', stale: 'Out of date', none: 'Not run' };
  function renderStatus() {
    var d = document;
    var ds = d.querySelector('[data-status="design"]');
    ds.textContent = S.designTouched ? 'Custom' : 'Default';
    ds.setAttribute('data-state', S.designTouched ? 'custom' : 'ok');
    ['fab', 'sense', 'id'].forEach(function (k) {
      var el = d.querySelector('[data-status="' + k + '"]');
      el.textContent = STATUS_TEXT[S[k].status];
      el.setAttribute('data-state', S[k].status);
    });
  }

  function badge(text, kind) { return '<span class="badge badge-' + kind + '">' + U.esc(text) + '</span>'; }

  function renderSummary() {
    $('sum-design').innerHTML = U.esc(NF.pages.design.describe(S.design)) + ' ' + badge(S.designTouched ? 'Custom' : 'Default', S.designTouched ? 'warn' : 'muted');
    $('sum-dose').textContent = S.dose.toFixed(2) + ' x nominal';
    var mold = $('sum-mold');
    if (S.fab.data) {
      var q = S.fab.data.report.quality;
      mold.innerHTML = badge(q === 'good' ? 'All good' : q === 'degraded' ? 'Some faults' : 'Failed', q === 'good' ? 'ok' : q === 'degraded' ? 'warn' : 'bad') + ' ' + U.esc(S.fab.data.report.summary);
    } else {
      mold.innerHTML = S.fab.status === 'stale' ? badge('Out of date', 'warn') + ' Mold not made yet for these settings.' : 'Mold not made yet';
    }
    var batch = $('sum-batch');
    if (S.id.data) {
      batch.innerHTML = S.id.data.batch.approved ? badge('Batch approved', 'ok') : badge('Batch rejected', 'bad');
    } else {
      batch.textContent = S.id.status === 'stale' ? 'Out of date: sort the cells again in step 4.' : 'Not sorted yet';
    }
    var later = ['fabricate', 'sense', 'identify'].indexOf(NF.currentPage) >= 0;
    $('summary-note').hidden = !(later && !S.designTouched);
  }

  /* ---------- rendering, coalesced to one per frame ---------- */
  var queued = false;
  function scheduleRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; renderAll(); });
  }
  function renderAll() {
    renderStatus();
    renderSummary();
    var p = NF.currentPage, page = NF.pages[p];
    if (page && page.render) page.render();
    computeIfNeeded(p);
  }

  /* ---------- navigation (URL hash) ---------- */
  function pageFromHash() {
    var h = (location.hash || '').replace('#', '');
    return PAGES.indexOf(h) >= 0 ? h : 'home';
  }

  function show(page, focus) {
    var prev = NF.currentPage;
    if (prev === page) return;
    if (prev && NF.pages[prev] && NF.pages[prev].onHide) NF.pages[prev].onHide();
    NF.currentPage = page;
    var isHome = page === 'home';
    document.querySelectorAll('[data-page]').forEach(function (el) {
      var on = el.getAttribute('data-page') === page;
      el.hidden = !on;
      el.classList.remove('is-entering');
      if (on && prev && !U.reducedMotion.matches) { void el.offsetWidth; el.classList.add('is-entering'); }
    });
    $('workspace').hidden = isHome;
    $('workspace').classList.toggle('has-summary', ['design', 'fabricate', 'sense', 'identify'].indexOf(page) >= 0);
    $('summary').hidden = !$('workspace').classList.contains('has-summary');
    document.querySelectorAll('.step-pill').forEach(function (a) {
      if (a.getAttribute('data-step') === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var titles = { home: 'Crimson Nano: a chip that molds artificial red blood cells', design: 'Design the mold', fabricate: 'Fabricate the mold', sense: 'Sense every cell', identify: 'Identify and approve', learn: 'Learn how it works' };
    document.title = page === 'home' ? titles.home : titles[page] + ' | Crimson Nano';
    if (isHome) NF.effects.startHero(); else NF.effects.stopHero();
    if (prev) {
      window.scrollTo(0, 0);
      if (focus !== false) {
        var h1 = document.querySelector('[data-page="' + page + '"] h1');
        if (h1) h1.focus({ preventScroll: true });
      }
    }
    renderAll();
    if (NF.pages[page] && NF.pages[page].onShow) NF.pages[page].onShow();
  }

  function init() {
    NF.pages.design.init();
    NF.pages.fabricate.init();
    NF.pages.sense.init();
    NF.pages.identify.init();
    NF.effects.init();
    NF.store.onChange(scheduleRender);
    $('skip-link').addEventListener('click', function (e) {
      e.preventDefault();
      var h1 = document.querySelector('[data-page="' + NF.currentPage + '"] h1');
      (h1 || $('main')).focus();
    });
    // the page ids only make the links work without JavaScript; with the router running,
    // remove them so the browser does not jump past the header to the matching section
    document.querySelectorAll('section[data-page][id]').forEach(function (el) { el.removeAttribute('id'); });
    window.addEventListener('hashchange', function () { show(pageFromHash()); });
    show(pageFromHash(), false);
  }

  init();
})();
