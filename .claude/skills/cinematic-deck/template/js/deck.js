/* Deck · runtime. Project-independent: do not put slide content here.
 *
 * Navigation with steps · camera tween between slide states · directional enter/leave · masked word reveals (.split) ·
 * count-up numbers ([data-count]) · shared-element moves between slides ([data-flip]) · labels pinned to 3D points ([data-anchor]) ·
 * source popovers · overview · presenter window · pointer parallax · swipe · reduced motion.
 *
 * URL: #6 opens slide 6, #6.2 its third step · ?motion=reduce | ?motion=full · ?presenter=1
 */
(function () {
  'use strict';
  var DK = window.DK, U = DK.util, clamp = U.clamp, lerp = U.lerp;
  var META = DK.META || {}, SOURCES = DK.SOURCES || {}, KIND = DK.KIND || {};
  function $(id) { return document.getElementById(id); }
  function qsa(root, sel) { return [].slice.call(root.querySelectorAll(sel)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var Q = location.search || '';
  var PRESENTER = /[?&]presenter/.test(Q);
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (/[?&]motion=reduce/.test(Q)) REDUCED = true;
  if (/[?&]motion=full/.test(Q)) REDUCED = false;
  var HAS_SOURCES = Object.keys(SOURCES).length > 0;

  var EASE = DK.ease = {
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },   /* camera moves */
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
    expo: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },                         /* counters, things that land */
    soft: function (t) { return t * t * t * (t * (6 * t - 15) + 10); }
  };

  var deckEl = $('deck'), slides = qsa(deckEl, '.slide'), N = slides.length;
  var EMPTY = { pose: {}, steps: [{}] };
  var defs = slides.map(function (s) { var d = (DK.SLIDES || {})[s.getAttribute('data-key')] || EMPTY; if (!d.steps || !d.steps.length) d.steps = [{}]; if (!d.pose) d.pose = {}; return d; });
  var titles = slides.map(function (s) { return s.getAttribute('data-title') || ''; });
  var stepsOf = slides.map(function (s, i) { return Math.max(1, +(s.getAttribute('data-steps') || 1), defs[i].steps.length); });
  var deck = DK.deck = { cur: -1, step: 0, n: N, reduced: REDUCED, stepsOf: stepsOf };
  if (REDUCED) document.documentElement.classList.add('reduced');

  /* ---------- sync channel (deck <-> presenter window) ---------- */
  var chan = null, peer = null;
  try { chan = new BroadcastChannel(META.id || 'deck'); } catch (e) { chan = null; }
  function send(msg) {
    msg.dk = 1;
    if (chan) chan.postMessage(msg);
    var w = PRESENTER ? window.opener : peer;
    if (w && !w.closed) { try { w.postMessage(msg, '*'); } catch (e) { /* ignore */ } }
  }
  var lastMsg = '', navStamp = 0;
  function onMsg(m) {
    if (!m || !m.dk) return;
    if (m.type === 'nav') { if (m.id === navStamp) return; navStamp = m.id; }
    var sig = JSON.stringify(m); if (sig === lastMsg && m.type !== 'nav') return; lastMsg = sig;
    if (PRESENTER) { if (m.type === 'state') presenter.render(m.cur, m.step); }
    else if (m.type === 'nav') { if (m.cmd === 'next') next(); else if (m.cmd === 'prev') prev(); else if (m.cmd === 'go') go(m.cur, m.step || 0); }
    else if (m.type === 'hello') send({ type: 'state', cur: deck.cur, step: deck.step });
  }
  if (chan) chan.onmessage = function (e) { onMsg(e.data); };
  window.addEventListener('message', function (e) { onMsg(e.data); });

  /* ---------- source chips ---------- */
  function sourcesOn(slide) {
    var ids = [];
    qsa(slide, '[data-src]').forEach(function (n) { n.getAttribute('data-src').split(/\s+/).forEach(function (id) { if (id && SOURCES[id] && ids.indexOf(id) < 0) ids.push(id); }); });
    return ids;
  }
  function buildChips() {
    qsa(document, 'i.r[data-src]').forEach(function (n) {
      n.innerHTML = n.getAttribute('data-src').split(/\s+/).map(function (id) {
        var s = SOURCES[id]; if (!s) return '';
        return '<button type="button" class="chip k-' + s.kind + '" data-id="' + id + '" aria-haspopup="dialog" aria-label="' + esc((KIND[s.kind] || s.kind) + ' ' + id + ': ' + s.title) + '">[' + id + ']</button>';
      }).join('');
    });
  }
  function sourceHtml(id) {
    var s = SOURCES[id], h = '<div class="pop-item k-' + s.kind + '">';
    h += '<p class="pop-kind"><span class="pop-id">[' + id + ']</span>' + esc(KIND[s.kind] || s.kind) + (s.kind === 'assumption' ? ' · not a measured fact' : '') + '</p>';
    h += '<p class="pop-title">' + esc(s.title) + '</p>';
    if (s.rel) h += '<p class="pop-rel">' + esc(s.rel) + '</p>';
    if (s.calc) h += '<p class="pop-calc">' + esc(s.calc) + '</p>';
    if (s.note) h += '<p class="pop-note">' + esc(s.note) + '</p>';
    if (s.where) h += '<p class="pop-where">' + esc(s.where) + '</p>';
    if (s.url) h += '<p class="pop-where"><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.url.replace(/^https?:\/\//, '').slice(0, 64)) + '</a></p>';
    return h + '</div>';
  }

  /* =====================================================================
   * Presenter window: notes, sources of the slide, what comes next, timer
   * ===================================================================== */
  var presenter = {
    t0: null,
    init: function () {
      document.documentElement.classList.add('is-presenter');
      $('viewport').hidden = true;
      var p = $('presenter'); p.hidden = false;
      p.innerHTML = '<header><span class="brand">' + (META.brand || 'Deck') + ' · presenter</span><span class="p-time"><b id="pTimer">00:00</b><button type="button" id="pReset">reset</button><span id="pClock"></span></span></header>' +
        '<main><section class="p-now"><p class="p-count" id="pCount"></p><h1 id="pTitle"></h1><p class="p-step" id="pStep"></p><div class="p-notes" id="pNotes"></div></section>' +
        '<aside><div class="p-next"><p class="p-lab">Next</p><p id="pNext"></p></div><div class="p-src"><p class="p-lab">Sources on this slide</p><div id="pSrc"></div></div></aside></main>' +
        '<footer><button type="button" id="pPrev">← Back</button><button type="button" id="pNextBtn">Next →</button><span>Arrow keys and space work here too. Keep the deck window on the projector.</span></footer>';
      $('pPrev').onclick = function () { nav('prev'); }; $('pNextBtn').onclick = function () { nav('next'); };
      $('pReset').onclick = function () { presenter.t0 = Date.now(); };
      document.addEventListener('keydown', function (e) {
        if (['ArrowRight', ' ', 'PageDown', 'Enter'].indexOf(e.key) >= 0) { e.preventDefault(); nav('next'); }
        else if (['ArrowLeft', 'PageUp', 'Backspace'].indexOf(e.key) >= 0) { e.preventDefault(); nav('prev'); }
      });
      setInterval(function () {
        var d = new Date(); $('pClock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
        if (presenter.t0) { var s = Math.floor((Date.now() - presenter.t0) / 1000); $('pTimer').textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
      }, 500);
      var h = /#(\d+)(?:\.(\d+))?/.exec(location.hash);
      presenter.render(h ? +h[1] - 1 : 0, h && h[2] ? +h[2] : 0);
      send({ type: 'hello' });
    },
    render: function (cur, step) {
      cur = clamp(cur, 0, N - 1);
      $('pCount').textContent = pad(cur + 1) + ' / ' + pad(N);
      $('pTitle').textContent = titles[cur];
      $('pStep').textContent = stepsOf[cur] > 1 ? 'Step ' + (step + 1) + ' of ' + stepsOf[cur] : 'Single step';
      var notes = slides[cur].querySelector('.notes');
      $('pNotes').innerHTML = notes ? notes.innerHTML : '';
      $('pNext').textContent = step < stepsOf[cur] - 1 ? 'Next step on this slide' : cur < N - 1 ? pad(cur + 2) + ' · ' + titles[cur + 1] : 'End of deck';
      $('pSrc').innerHTML = sourcesOn(slides[cur]).map(sourceHtml).join('') || '<p class="p-none">No numbers on this slide.</p>';
    }
  };
  function nav(cmd) { if (!presenter.t0) presenter.t0 = Date.now(); send({ type: 'nav', cmd: cmd, id: Date.now() + Math.random() }); }
  if (PRESENTER) { buildChips(); presenter.init(); return; }

  /* =====================================================================
   * Deck window
   * ===================================================================== */
  buildChips();

  /* ---------- masked word reveal: <h1 class="title split">…</h1> ---------- */
  function splitWords(el) {
    var i = 0;
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.nodeValue.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'), wi = document.createElement('span');
            w.className = 'w'; wi.className = 'wi'; wi.textContent = p; wi.style.setProperty('--w', i++);
            w.appendChild(wi); frag.appendChild(w);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR' && n.tagName !== 'BUTTON' && !n.classList.contains('r')) walk(n);
      });
    })(el);
  }
  qsa(deckEl, '.split').forEach(splitWords);

  slides.forEach(function (s, i) { if (defs[i].build) defs[i].build(s); });

  var stage = DK.Stage ? DK.Stage.init($('stage3d')) : null;
  if (!stage && $('nogl')) $('nogl').hidden = false;
  deck.stage = stage;

  /* ---------- fit 1920 x 1080 into the window ---------- */
  var scale = 1;
  function fit() {
    var vw = window.innerWidth, vh = window.innerHeight;
    scale = Math.min(vw / 1920, vh / 1080); deck.scale = scale;
    deckEl.style.transform = 'translate(' + Math.round((vw - 1920 * scale) / 2) + 'px,' + Math.round((vh - 1080 * scale) / 2) + 'px) scale(' + scale + ')';
    if (stage) { var dpr = Math.min(window.devicePixelRatio || 1, 2); stage.resize(Math.max(320, Math.round(1920 * scale * dpr)), Math.max(180, Math.round(1080 * scale * dpr))); }
  }
  window.addEventListener('resize', fit); fit();
  /* the stage must never scroll (browsers without overflow: clip can still scroll a hidden box to a focused element) */
  deckEl.addEventListener('scroll', function () { deckEl.scrollLeft = 0; deckEl.scrollTop = 0; });

  /* ---------- state and tween ---------- */
  var BASE = DK.BASE || {}, KEYS = Object.keys(BASE);
  function resolve(i, step) {
    var d = defs[i], out = {}, k, st = d.steps[Math.min(step, d.steps.length - 1)] || {};
    for (k in BASE) out[k] = BASE[k];
    for (k in d.pose) out[k] = d.pose[k];
    for (k in st) out[k] = st[k];
    return out;
  }
  function copy(o) { var c = {}; for (var i = 0; i < KEYS.length; i++) c[KEYS[i]] = o[KEYS[i]]; return c; }
  var from = copy(BASE), to = copy(BASE), shown = copy(BASE), tw = { t0: 0, dur: 0, ease: EASE.inOut, arc: 0 };
  var now = 0, tSlide = 0, tStep = 0, live = {}, ticked = null;   /* ticked = state after the slide's own motion */
  /* A long camera move gets more time. `_dur`, `_ease`, `_arc` in a pose or a step override the defaults. */
  function retarget(base) {
    from = copy(shown); to = resolve(deck.cur, deck.step);
    if ('az' in to) { var d = (to.az - from.az) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; to.az = from.az + d; }
    var def = defs[deck.cur], st = def.steps[Math.min(deck.step, def.steps.length - 1)] || {};
    var travel = 0;
    if ('dist' in to) {
      travel = Math.abs(Math.log(Math.max(0.01, to.dist) / Math.max(0.01, from.dist))) +
        Math.sqrt(Math.pow(to.tx - from.tx, 2) + Math.pow(to.ty - from.ty, 2) + Math.pow(to.tz - from.tz, 2)) / Math.max(from.dist, to.dist, 0.01) +
        Math.abs(to.az - from.az) / 120;
    }
    var dur = st._dur != null ? st._dur : def.pose._dur != null && base > 0.9 ? def.pose._dur : base * (1 + 0.35 * Math.min(2, travel));
    tw.t0 = now; tw.dur = REDUCED ? 0 : dur;
    tw.ease = EASE[st._ease || def.pose._ease] || EASE.inOut;
    tw.arc = st._arc != null ? st._arc : (base > 0.9 && def.pose._arc) || 0;
  }

  /* ---------- steps ---------- */
  var anchored = [];
  function isShown(e) {
    for (var n = e; n && n !== deckEl; n = n.parentNode) {
      if (n.hasAttribute && (n.hasAttribute('data-at') || n.hasAttribute('data-only') || n.hasAttribute('data-until')) && !n.classList.contains('on')) return false;
    }
    return true;
  }
  function markSteps() {
    var s = slides[deck.cur], st = deck.step;
    s.setAttribute('data-step', st);
    qsa(s, '[data-at]').forEach(function (e) { e.classList.toggle('on', st >= +e.getAttribute('data-at')); });
    qsa(s, '[data-only]').forEach(function (e) { e.classList.toggle('on', st === +e.getAttribute('data-only')); });
    qsa(s, '[data-until]').forEach(function (e) { e.classList.toggle('on', st < +e.getAttribute('data-until')); });
  }
  function applyStep() { markSteps(); armCounters(); }
  function ctxOf() { return { deck: deck, el: slides[deck.cur], step: deck.step, t: REDUCED ? (defs[deck.cur].stillT || 6) : now - tSlide, ts: 0, dt: 0, still: REDUCED, stage: stage }; }
  function setStep(st, quiet) {
    st = clamp(st, 0, stepsOf[deck.cur] - 1);
    if (st === deck.step && !quiet) return;
    deck.step = st; tStep = now; applyStep(); retarget(0.85);
    var d = defs[deck.cur]; if (d.step) d.step(ctxOf());
    chrome(); closePop(true);
  }
  deck.setStep = setStep;

  /* ---------- count-up numbers: <span data-count>1,026</span> (the text is the final value) ---------- */
  var counters = qsa(deckEl, '[data-count]').map(function (el) {
    var txt = el.textContent.trim(), attr = el.getAttribute('data-count');
    var sep = /\d,\d{3}/.test(txt) ? ',' : /\d['’]\d{3}/.test(txt) ? '’' : /\d \d{3}|\d \d{3}/.test(txt) ? ' ' : '';
    var clean = txt.replace(/[^\d.\-]/g, ''), dec = clean.indexOf('.') >= 0 ? clean.length - clean.indexOf('.') - 1 : 0;
    return { el: el, slide: slides.indexOf(el.closest('.slide')), to: attr ? +attr : parseFloat(clean), from: +(el.getAttribute('data-from') || 0), dec: dec, sep: sep, final: txt, armed: false, done: true, t0: 0, dur: +(el.getAttribute('data-dur') || 1.5) };
  });
  function fmt(c, v) {
    var s = Math.abs(v).toFixed(c.dec), p = s.split('.');
    if (c.sep) p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, c.sep);
    return (v < 0 ? '−' : '') + p.join('.');
  }
  function armCounters() {
    counters.forEach(function (c) {
      if (c.slide !== deck.cur) return;
      var vis = isShown(c.el), host = c.el.closest('[data-flip]');
      if (vis && !c.armed) {
        c.armed = true;
        if (REDUCED || (host && host._flipped)) { c.done = true; c.el.textContent = c.final; return; }
        var d = parseFloat(getComputedStyle(c.el).getPropertyValue('--d')) || 0;
        c.t0 = now + 0.35 + d * 0.09; c.done = false; c.el.textContent = fmt(c, c.from);
      } else if (!vis && c.armed) { c.armed = false; c.done = true; c.el.textContent = c.final; }
    });
  }
  function resetCounters(i) { counters.forEach(function (c) { if (c.slide === i) { c.armed = false; c.done = true; c.el.textContent = c.final; } }); }
  function tickCounters() {
    for (var i = 0; i < counters.length; i++) {
      var c = counters[i]; if (c.done) continue;
      var p = clamp((now - c.t0) / c.dur, 0, 1);
      if (p >= 1) { c.done = true; c.el.textContent = c.final; } else c.el.textContent = fmt(c, lerp(c.from, c.to, EASE.out(p)));
    }
  }

  /* ---------- shared elements: the same data-flip id on two slides travels between them ---------- */
  var ghosts = [];
  var LOOK = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'color', 'textAlign', 'whiteSpace', 'textTransform', 'fontVariantNumeric', 'backgroundColor', 'borderRadius', 'padding', 'boxSizing'];
  function copyLook(src, dst) {
    var cs = getComputedStyle(src), i;
    for (i = 0; i < LOOK.length; i++) dst.style[LOOK[i]] = cs[LOOK[i]];
    dst.removeAttribute('id'); dst.removeAttribute('data-flip'); dst.removeAttribute('data-count');
    for (i = 0; i < src.children.length && i < dst.children.length; i++) copyLook(src.children[i], dst.children[i]);
  }
  function flipCollect(slide) {
    var m = {};
    qsa(slide, '[data-flip]').forEach(function (e) { if (isShown(e)) m[e.getAttribute('data-flip')] = { el: e, r: e.getBoundingClientRect(), color: getComputedStyle(e).color }; });
    return m;
  }
  function endGhost(rec) {
    if (rec.g.parentNode) rec.g.parentNode.removeChild(rec.g);
    rec.e.style.visibility = ''; rec.o.style.visibility = '';
    var i = ghosts.indexOf(rec); if (i >= 0) ghosts.splice(i, 1);
  }
  function clearGhosts() { ghosts.slice().forEach(function (r) { r.anim.onfinish = null; r.anim.cancel(); endGhost(r); }); }
  function flipPlay(olds, slide) {
    var dr = deckEl.getBoundingClientRect();
    qsa(slide, '[data-flip]').forEach(function (e) {
      e._flipped = false;
      var o = olds[e.getAttribute('data-flip')]; if (!o || !isShown(e) || !e.animate) return;
      var r = e.getBoundingClientRect(); if (!r.width || !o.r.width) return;
      var g = e.cloneNode(true); copyLook(e, g);
      g.className = 'flip-ghost';
      g.style.left = ((r.left - dr.left) / scale) + 'px'; g.style.top = ((r.top - dr.top) / scale) + 'px';
      g.style.width = (r.width / scale) + 'px'; g.style.height = (r.height / scale) + 'px';
      deckEl.appendChild(g);
      e._flipped = true; e.style.visibility = 'hidden'; o.el.style.visibility = 'hidden';
      var k = o.r.height / r.height;
      var rec = { g: g, e: e, o: o.el };
      rec.anim = g.animate([
        { transform: 'translate(' + ((o.r.left - r.left) / scale) + 'px,' + ((o.r.top - r.top) / scale) + 'px) scale(' + k + ')', color: o.color },
        { transform: 'none', color: getComputedStyle(e).color }
      ], { duration: 950, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' });
      rec.anim.onfinish = function () { endGhost(rec); };
      ghosts.push(rec);
    });
  }

  /* ---------- go ---------- */
  var leaveTimer = null;
  function go(i, st) {
    i = clamp(i, 0, N - 1);
    if (i === deck.cur) return setStep(st || 0);
    var old = deck.cur, olds = {};
    clearGhosts();
    if (old >= 0) {
      if (!REDUCED) olds = flipCollect(slides[old]);
      var os = slides[old];
      qsa(deckEl, '.slide.leaving').forEach(function (s) { s.classList.remove('leaving'); });
      os.classList.remove('active'); os.classList.add('leaving');
      clearTimeout(leaveTimer); leaveTimer = setTimeout(function () { os.classList.remove('leaving'); }, 560);
      if (defs[old].leave) defs[old].leave(ctxOf());
      if (ticked) shown = copy(ticked);
      resetCounters(old);
    }
    deckEl.style.setProperty('--dir', i >= old ? 1 : -1);
    deck.cur = i; deck.step = clamp(st || 0, 0, stepsOf[i] - 1);
    var s = slides[i]; s.classList.remove('leaving'); s.classList.add('active');
    deckEl.setAttribute('data-slide', i + 1);
    deckEl.setAttribute('data-key', s.getAttribute('data-key'));
    anchored = qsa(s, '[data-anchor]');
    tSlide = now; tStep = now;
    markSteps();                                            /* first, so flipPlay knows what is shown at this step */
    if (old >= 0 && !REDUCED) flipPlay(olds, s);
    armCounters(); retarget(old < 0 ? 0 : 0.95);
    var d = defs[i], c = ctxOf(); if (d.enter) d.enter(c); if (d.step) d.step(c);
    chrome(); closePop(true); closeOverview();
  }
  deck.go = go;
  function next() { if (deck.step < stepsOf[deck.cur] - 1) setStep(deck.step + 1); else if (deck.cur < N - 1) go(deck.cur + 1, 0); hideHint(); }
  function prev() { if (deck.step > 0) setStep(deck.step - 1); else if (deck.cur > 0) go(deck.cur - 1, stepsOf[deck.cur - 1] - 1); hideHint(); }
  deck.next = next; deck.prev = prev;

  /* ---------- chrome: dots, counter, hash ---------- */
  var dots = $('dots');
  slides.forEach(function (s, i) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'dot'; b.title = pad(i + 1) + ' · ' + titles[i];
    b.setAttribute('aria-label', 'Slide ' + (i + 1) + ': ' + titles[i]);
    b.addEventListener('click', function (e) { e.stopPropagation(); go(i, 0); });
    dots.appendChild(b);
  });
  function chrome() {
    qsa(dots, '.dot').forEach(function (d, i) { d.classList.toggle('on', i === deck.cur); d.classList.toggle('seen', i < deck.cur); if (i === deck.cur) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
    var st = stepsOf[deck.cur] > 1 ? ' · ' + (deck.step + 1) + '/' + stepsOf[deck.cur] : '';
    $('count').textContent = pad(deck.cur + 1) + ' / ' + pad(N) + st;
    try { history.replaceState(null, '', '#' + (deck.cur + 1) + (deck.step ? '.' + deck.step : '')); } catch (e) { /* file:// */ }
    send({ type: 'state', cur: deck.cur, step: deck.step });
  }
  var hint = $('hint');
  if (hint) hint.textContent = '→ next · ← back · Esc overview' + (HAS_SOURCES ? ' · S sources' : '') + ' · P presenter · F fullscreen';
  function hideHint() { if (hint) hint.classList.add('gone'); }
  $('btnPrev').addEventListener('click', function (e) { e.stopPropagation(); prev(); });
  $('btnNext').addEventListener('click', function (e) { e.stopPropagation(); next(); });
  $('btnOver').addEventListener('click', function (e) { e.stopPropagation(); toggleOverview(); });

  /* ---------- source popover ---------- */
  var pop = $('pop'), popBtn = null, popPinned = false, popTimer = null;
  function openPop(btn, ids, pinned) {
    ids = ids.filter(function (id) { return SOURCES[id]; }); if (!ids.length) return;
    clearTimeout(popTimer);
    popBtn = btn; popPinned = !!pinned;
    pop.innerHTML = ids.map(sourceHtml).join('') + (pinned ? '<button type="button" class="pop-close" aria-label="Close">×</button>' : '');
    pop.hidden = false; pop.classList.toggle('pinned', popPinned);
    var dr = deckEl.getBoundingClientRect(), r = btn.getBoundingClientRect();
    var x = (r.left + r.width / 2 - dr.left) / scale, yTop = (r.top - dr.top) / scale, yBot = (r.bottom - dr.top) / scale;
    var w = 560, h = pop.offsetHeight;
    pop.style.left = clamp(x - w / 2, 24, 1920 - w - 24) + 'px';
    pop.style.top = (yBot + 14 + h < 1060 ? yBot + 14 : Math.max(16, yTop - h - 14)) + 'px';
    qsa(deckEl, '.chip[aria-expanded]').forEach(function (c) { c.removeAttribute('aria-expanded'); });
    btn.setAttribute('aria-expanded', 'true');
  }
  function closePop(force) {
    if (popPinned && !force) return;
    clearTimeout(popTimer); pop.hidden = true; popPinned = false;
    if (popBtn) popBtn.removeAttribute('aria-expanded'); popBtn = null;
  }
  function chipIds(btn) { return btn.hasAttribute('data-src-open') ? [btn.getAttribute('data-src-open')] : [btn.getAttribute('data-id')]; }
  deckEl.addEventListener('pointerover', function (e) {
    var c = e.target.closest && e.target.closest('.chip, [data-src-open]');
    if (c && !popPinned) { clearTimeout(popTimer); popTimer = setTimeout(function () { openPop(c, chipIds(c), false); }, 90); }
    else if (e.target.closest && e.target.closest('.pop')) clearTimeout(popTimer);
  });
  deckEl.addEventListener('pointerout', function (e) {
    var c = e.target.closest && e.target.closest('.chip, [data-src-open], .pop');
    if (c && !popPinned) { clearTimeout(popTimer); popTimer = setTimeout(function () { closePop(); }, 260); }
  });
  deckEl.addEventListener('focusin', function (e) { var c = e.target.closest && e.target.closest('.chip'); if (c && !popPinned) openPop(c, chipIds(c), false); });
  deckEl.addEventListener('focusout', function (e) { if (e.target.closest && e.target.closest('.chip') && !popPinned) closePop(); });

  /* ---------- overview ---------- */
  var over = $('overview'), overSel = 0;
  over.innerHTML = '<p class="ov-title">Slides</p><div class="ov-grid">' + slides.map(function (s, i) {
    var n = sourcesOn(s).length;
    return '<button type="button" class="ov-card" data-i="' + i + '"><span class="ov-n mono">' + pad(i + 1) + '</span><span class="ov-t">' + esc(titles[i]) + '</span><span class="ov-s mono">' + (stepsOf[i] > 1 ? stepsOf[i] + ' steps' : '1 step') + (HAS_SOURCES ? ' · ' + n + (n === 1 ? ' source' : ' sources') : '') + '</span></button>';
  }).join('') + '</div><p class="ov-hint mono">Enter to open · Esc to close</p>';
  function markOver() { qsa(over, '.ov-card').forEach(function (c, i) { c.classList.toggle('sel', i === overSel); c.classList.toggle('cur', i === deck.cur); }); }
  function toggleOverview() { if (over.hidden) { overSel = deck.cur; markOver(); over.hidden = false; closePop(true); var c = over.querySelector('.ov-card.sel'); if (c) c.focus(); } else closeOverview(); }
  function closeOverview() { over.hidden = true; }
  over.addEventListener('click', function (e) { e.stopPropagation(); var c = e.target.closest('.ov-card'); if (c) go(+c.getAttribute('data-i'), 0); else closeOverview(); });

  /* ---------- full source list ---------- */
  var srcPanel = $('sources');
  if (HAS_SOURCES) {
    srcPanel.innerHTML = '<div class="src-inner"><p class="ov-title">Sources, evidence and assumptions</p>' + Object.keys(KIND).map(function (k) {
      var ids = Object.keys(SOURCES).filter(function (id) { return SOURCES[id].kind === k; });
      return ids.length ? '<p class="src-group">' + esc(KIND[k]) + '</p><div class="src-cols">' + ids.map(sourceHtml).join('') + '</div>' : '';
    }).join('') + '</div><p class="ov-hint mono">S or Esc to close</p>';
  }
  function toggleSources() { if (!HAS_SOURCES) return; srcPanel.hidden = !srcPanel.hidden; closePop(true); }
  srcPanel.addEventListener('click', function (e) { e.stopPropagation(); if (e.target === srcPanel) srcPanel.hidden = true; });

  /* ---------- input ---------- */
  deckEl.addEventListener('click', function (e) {
    var t = e.target;
    var chip = t.closest('.chip, [data-src-open]');
    if (chip) { e.stopPropagation(); if (popPinned && popBtn === chip) closePop(true); else openPop(chip, chipIds(chip), true); return; }
    if (t.closest('.pop-close')) { closePop(true); return; }
    if (t.closest('.pop')) return;
    if (popPinned) { closePop(true); return; }
    var jump = t.closest('[data-step-to]');                               /* <button data-step-to="2"> or data-step-to="toggle:1:2" */
    if (jump) {
      var v = jump.getAttribute('data-step-to'), m = /^toggle:(\d+):(\d+)$/.exec(v);
      setStep(m ? (deck.step === +m[2] ? +m[1] : +m[2]) : +v); hideHint(); return;
    }
    if (t.closest('button, a, input, select, textarea, iframe, video, .overview, .sources, [data-no-nav]')) return;
    if (window.getSelection && String(window.getSelection())) return;
    var dr = deckEl.getBoundingClientRect(), x = (e.clientX - dr.left) / dr.width;
    if (x < 0.16) prev(); else next();
  });
  /* a mouse click must not leave focus on a button, or Space would press it again instead of advancing */
  document.addEventListener('click', function (e) {
    var a = document.activeElement;
    if (e.detail > 0 && a && a.tagName === 'BUTTON' && !a.closest('.overview')) a.blur();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key, onBtn = e.target && /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (!over.hidden) {
      if (k === 'Escape') closeOverview();
      else if (k === 'ArrowRight') { overSel = Math.min(N - 1, overSel + 1); markOver(); }
      else if (k === 'ArrowLeft') { overSel = Math.max(0, overSel - 1); markOver(); }
      else if (k === 'ArrowDown') { overSel = Math.min(N - 1, overSel + 5); markOver(); }
      else if (k === 'ArrowUp') { overSel = Math.max(0, overSel - 5); markOver(); }
      else if (k === 'Enter' || k === ' ') go(overSel, 0);
      else return;
      e.preventDefault(); return;
    }
    if (k === 'Escape') { if (!pop.hidden) closePop(true); else if (!srcPanel.hidden) srcPanel.hidden = true; else toggleOverview(); e.preventDefault(); return; }
    if (!srcPanel.hidden) { if (k === 's' || k === 'S') toggleSources(); return; }
    if ((k === ' ' || k === 'Enter') && onBtn) return;
    if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'Enter') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'Backspace') { prev(); e.preventDefault(); }
    else if (k === 'ArrowDown') { go(Math.min(N - 1, deck.cur + 1), 0); hideHint(); e.preventDefault(); }
    else if (k === 'ArrowUp') { go(Math.max(0, deck.cur - 1), 0); hideHint(); e.preventDefault(); }
    else if (k === 'Home') go(0, 0);
    else if (k === 'End') go(N - 1, 0);
    else if (k === 's' || k === 'S') toggleSources();
    else if (k === 'o' || k === 'O') toggleOverview();
    else if (k === 'f' || k === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); }
    else if (k === 'p' || k === 'P') { peer = window.open(location.pathname + '?presenter=1#' + (deck.cur + 1) + (deck.step ? '.' + deck.step : ''), (META.id || 'deck') + '-presenter', 'width=1180,height=780'); }
  });
  window.addEventListener('hashchange', function () { var h = /#(\d+)(?:\.(\d+))?/.exec(location.hash); if (h && (+h[1] - 1 !== deck.cur || +(h[2] || 0) !== deck.step)) go(+h[1] - 1, +(h[2] || 0)); });
  /* swipe on touch screens */
  var touch = null;
  deckEl.addEventListener('touchstart', function (e) { if (e.touches.length === 1) touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  deckEl.addEventListener('touchend', function (e) {
    if (!touch) return;
    var dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y; touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { e.preventDefault(); if (dx < 0) next(); else prev(); }
  });
  /* pointer parallax: the camera leans a little towards the pointer */
  var par = { x: 0, y: 0, tx: 0, ty: 0 }, PAR = REDUCED ? 0 : (META.parallax == null ? 1 : META.parallax);
  if (PAR > 0) {
    window.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') return; par.tx = (e.clientX / window.innerWidth) * 2 - 1; par.ty = (e.clientY / window.innerHeight) * 2 - 1; });
    document.addEventListener('pointerleave', function () { par.tx = 0; par.ty = 0; });
  }

  /* ---------- frame loop ---------- */
  var SWAY = META.sway == null ? 1 : META.sway;
  var last = performance.now() / 1000, T0 = last;
  function frame(ms) {
    now = ms / 1000;
    var dt = Math.min(0.05, Math.max(0, now - last)); last = now;
    var p = tw.dur > 0 ? clamp((now - tw.t0) / tw.dur, 0, 1) : 1, e = tw.ease(p), i, k;
    for (i = 0; i < KEYS.length; i++) { k = KEYS[i]; shown[k] = lerp(from[k], to[k], e); }
    if (tw.arc && p < 1) shown.dist += Math.sin(Math.PI * p) * tw.arc;      /* pull back in the middle of a long move */
    var d = defs[deck.cur], out = copy(shown);
    live = {};
    var c = { deck: deck, el: slides[deck.cur], step: deck.step, dt: dt, still: REDUCED, stage: stage, t: REDUCED ? (d.stillT || 6) : now - tSlide, ts: REDUCED ? 99 : now - tStep };
    if (d.tick) d.tick(c, out, live);
    ticked = copy(out);
    tickCounters();
    if (!REDUCED && 'az' in out) {
      /* ambient sway and pointer parallax: added after the tween, never baked into it */
      out.az += Math.sin((now - T0) * 0.21) * 1.2 * SWAY; out.el += Math.sin((now - T0) * 0.17) * 0.3 * SWAY;
      par.x += (par.tx - par.x) * Math.min(1, dt * 3); par.y += (par.ty - par.y) * Math.min(1, dt * 3);
      out.az -= par.x * 2.2 * PAR; out.el += par.y * 1.1 * PAR;
    }
    if (stage) {
      live.still = REDUCED;
      stage.apply(out, live, REDUCED ? (d.stillT || 6) : now - T0, REDUCED ? 0.05 : dt);
      stage.render();
      for (i = 0; i < anchored.length; i++) {
        var a = anchored[i], q = stage.project(a.getAttribute('data-anchor'), out);
        if (q) {
          a.style.transform = 'translate(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px)';
          var off = q.behind || q.x < 80 || q.x > 1840 || q.y < 20 || q.y > 1060;
          if (off !== a._off) { a._off = off; a.classList.toggle('offstage', off); }
        }
      }
    }
    requestAnimationFrame(frame);
  }

  var h0 = /#(\d+)(?:\.(\d+))?/.exec(location.hash);
  now = performance.now() / 1000;
  go(h0 ? +h0[1] - 1 : 0, h0 && h0[2] ? +h0[2] : 0);
  requestAnimationFrame(frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { deckEl.classList.add('ready'); }); else deckEl.classList.add('ready');
})();
