/* Deck · choreography.
 * DK.BASE is the full state of the 3D world: every number the stage understands, with its resting value.
 * A slide lists only what differs from BASE, per step:
 *
 *   DK.SLIDES.key = {
 *     pose:  { ... },              state for the whole slide (camera + what is visible)
 *     steps: [ {}, { ... } ],      per step, on top of pose. One entry per step, at least [{}].
 *     stillT: 6,                   the moment (seconds) a looping slide rests on when motion is reduced
 *     build(el)                    once at start: create SVG, cache elements
 *     enter(ctx) step(ctx) leave(ctx)
 *     tick(ctx, state, live)       every frame. ctx.t = seconds on this slide, ctx.ts = seconds on this step.
 *                                  Change `state` for motion on top of the tween (drift, orbit, following something).
 *                                  Set `live.x` for values the stage reads directly (see stage.js).
 *   };
 *
 * Optional in a pose or a step: _dur (seconds), _ease ('inOut' | 'out' | 'expo' | 'soft'), _arc (pull the camera back by this much mid-move).
 * The key must match data-key on the <section>. Slide order is the order of the sections in index.html.
 */
(function () {
  'use strict';
  var DK = window.DK, U = DK.util, clamp = U.clamp, lerp = U.lerp, smooth = U.smooth;
  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag), k;
    for (k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function $(id) { return document.getElementById(id); }
  DK.svg = el;

  DK.BASE = {
    /* camera: orbit (az, el in degrees, dist) around a target (tx, ty, tz); sx, sy shift the picture on screen (fraction of the stage) */
    tx: 0, ty: 1.05, tz: 0, dist: 9, az: -20, el: 10, fov: 28, sx: 0, sy: 0, fogN: 16, fogF: 52,
    /* look: room and grid visibility, drawing style (0 lit solid, 1 wireframe diagram), glow strength */
    room: 1, grid: 1, wire: 0, glow: 0.6,
    /* hero: visibility, position, activity, the two output channels, exploded view */
    hero: 1, heroX: 0, power: 1, outA: 0, outB: 0, open: 0,
    /* props */
    src: 0, srcFlow: 1, dst: 0, dstFlow: 0, warm: 0, cloud: 0, toPath: 0,
    field: 0, count: 0, ring: 0
  };
  var F = DK.FIELD || { x: 14, z: 26 };
  var S = DK.SLIDES = {};

  /* ============ 1 · title: slow push-in on the hero ============ */
  S.title = {
    pose: { az: -32, el: 9, dist: 8.4, ty: 1.1, sx: 0.24, power: 0.9, outA: 0.5, outB: 0.6, glow: 1, grid: 0.8 },
    steps: [{}],
    tick: function (ctx, s) { var t = Math.min(ctx.t, 24); s.dist -= t * 0.022; s.az += t * 0.12; }
  };

  /* ============ 2 · waste: a cloud appears, then gathers into a pipe ============ */
  S.waste = {
    pose: { az: -14, el: 7, dist: 10.5, tx: 0.1, ty: 1.8, sx: 0.2, outA: 1, outB: 0.3, cloud: 1, glow: 1 },
    steps: [
      {},
      { glow: 0.6 },
      { toPath: 1, dst: 1, dstFlow: 1, warm: 0.85, az: 6, dist: 16, tx: 2.4, ty: 1.7, sx: 0.16 }
    ]
  };

  /* ============ 3 · proof: the scene steps aside for a chart ============ */
  S.proof = {
    pose: { az: 8, el: 6, dist: 25, fov: 24, tx: 2.4, ty: 1.2, sy: -0.27, wire: 0.5, outA: 1, outB: 0.5, dst: 1, dstFlow: 1, warm: 1, glow: 0.5, grid: 0.6 },
    steps: [{}, { az: 14 }],
    build: function () {
      var g = $('chartProof'), M = DK.SERIES.months, TR = DK.SERIES.trend, i;
      var x0 = 60, x1 = 820, base = 250, cw = 44, gap = (x1 - x0 - 12 * cw) / 11, max = Math.max.apply(null, M);
      /* monthly bars: grow with a stagger through style="--i" */
      el('line', { x1: x0, x2: x1, y1: base + 0.5, y2: base + 0.5, class: 'ax' }, g);
      for (i = 0; i < 12; i++) {
        var h = M[i] / max * 190, x = x0 + i * (cw + gap);
        el('rect', { x: x, y: base - h, width: cw, height: h, class: 'bar' + (i === 0 ? ' is-a' : i === 6 ? ' low' : ''), style: '--i:' + i }, g);
        el('text', { x: x + cw / 2, y: base + 24, class: 'tick mid' }, g, 'JFMAMJJASOND'[i]);
      }
      el('text', { x: x0 + cw + 12, y: base - 190 + 16, class: 'lab is-a' }, g, 'January: 82');
      el('text', { x: x0 + 6 * (cw + gap) + cw / 2, y: base - 34, class: 'cap mid' }, g, 'July: 8');
      /* trend line: draws itself on step 1 */
      var X = function (yr) { return x0 + (yr - 2019) / 11 * (x1 - x0); }, Y = function (v) { return 470 - v / 4 * 150; };
      var d = TR.map(function (p, k) { return (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' ');
      var grp = el('g', { 'data-at': 1 }, g);
      el('line', { x1: x0, x2: x1, y1: 470.5, y2: 470.5, class: 'ax' }, grp);
      el('path', { d: d, class: 'line', pathLength: 1 }, grp);
      TR.forEach(function (p, k) {
        el('circle', { cx: X(p[0]), cy: Y(p[1]), r: 6, class: 'pt', style: '--i:' + k }, grp);
        el('text', { x: X(p[0]), y: 494, class: 'tick mid' }, grp, p[0]);
      });
      el('text', { x: X(2030) - 14, y: Y(4.0) - 14, class: 'lab is-a end' }, grp, '4.0');
      el('text', { x: x0, y: 330, class: 'cap' }, grp, 'demand per year, example units');
    }
  };

  /* ============ 4 · idea: diagram style, labels pinned to the scene ============ */
  S.idea = {
    pose: { az: 0, el: 6, dist: 20, fov: 24, tx: 0.3, ty: 1.6, sy: -0.07, wire: 1, outA: 1, outB: 1, glow: 0.5, grid: 0.45, src: 1, dst: 1, dstFlow: 1, warm: 0.9 },
    steps: [{}]
  };

  /* ============ 5 · inside: exploded view, a scripted loop drives the modules ============ */
  var JOBS = [{ dur: 3.2, pause: -1 }, { dur: 4.6, pause: 0.55 }, { dur: 5.4, pause: 0.4 }, { dur: 7.5, pause: 0.66 }, { dur: 3.8, pause: 0.3 }, { dur: 4.2, pause: 0.8 }];
  var layerBuf = [0, 0, 0, 0, 0, 0];
  S.inside = {
    pose: { az: -46, el: 9, dist: 10.5, ty: 1.4, tz: 0.5, sx: -0.2, sy: -0.13, wire: 0.55, outA: 0.7, outB: 0.9, open: 1, glow: 0.6, grid: 0.7 },
    steps: [{}],
    stillT: 2.4,
    build: function (root) {
      this.rows = [].slice.call(root.querySelectorAll('.job'));
      this.fills = this.rows.map(function (r) { return r.querySelector('.jbar i'); });
    },
    tick: function (ctx, s, live) {
      /* each job runs, some pause once, all finish and start again: progress comes from time, never from a CSS animation */
      for (var i = 0; i < 6; i++) {
        var J = JOBS[i], hold = J.pause >= 0 ? 1.3 : 0, cyc = J.dur + hold + 1.1, u = (ctx.t + i * 0.9) % cyc, p, st = 'run';
        var tp = J.pause >= 0 ? J.pause * J.dur : Infinity;
        if (u < tp) p = u / J.dur; else if (u < tp + hold) { p = J.pause; st = 'paused'; } else if (u < J.dur + hold) p = (u - hold) / J.dur; else { p = 1; st = 'done'; }
        var row = this.rows[i];
        this.fills[i].style.transform = 'scaleX(' + p.toFixed(3) + ')';
        if (row._st !== st) { row._st = st; row.setAttribute('data-st', st); }          /* touch the DOM only when something changes */
        layerBuf[5 - i] = st === 'run' ? 0.75 + 0.25 * Math.sin(ctx.t * 3 + i) : st === 'paused' ? 0.3 : 0.06;
      }
      live.layers = layerBuf;
    }
  };

  /* ============ 6 · scale: pull back until the hero is one of many ============ */
  S.scale = {
    pose: { az: 8, el: 42, dist: 58, tx: F.x + 2.5, ty: 0, tz: F.z, sx: 0.2, sy: -0.03, fogN: 200, fogF: 600, room: 0, hero: 0, field: 1, wire: 1, outA: 0.6, glow: 0, _dur: 1.8 },
    steps: [{ count: 10, ring: 1 }, { count: 50, ring: 1 }, { count: 250 }, { count: 800 }],
    build: function (root) {
      this.g = [].slice.call(root.querySelectorAll('.g-steps span')); this.count = $('gCount');
      this.units = $('gUnits'); this.share = $('gShare');
    },
    step: function (ctx) { this.g.forEach(function (e, i) { e.classList.toggle('on', i === ctx.step); e.classList.toggle('seen', i < ctx.step); }); },
    enter: function (ctx) { this.step(ctx); },
    tick: function (ctx, s) {
      /* the numbers follow the tweened state, so text and picture can never disagree */
      var n = Math.round(s.count);
      if (n !== this.n) {
        this.n = n;
        this.count.textContent = String(n);
        this.units.textContent = (960 * n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        this.share.textContent = (n / 800 * 100).toFixed(n < 80 ? 1 : 0) + '%';
      }
      if (!ctx.still) s.az += Math.sin(ctx.t * 0.16) * 5;
    }
  };

  /* ============ 7 · close: the whole system, a slow orbit that settles ============ */
  S.close = {
    pose: { az: -22, el: 8, dist: 16.5, tx: 2.4, ty: 1.4, sx: 0.18, sy: -0.03, wire: 0.12, outA: 1, outB: 1, glow: 1, dst: 1, dstFlow: 1, warm: 1, _dur: 1.8 },
    steps: [{}],
    tick: function (ctx, s) { if (!ctx.still) s.az += 12 * (1 - Math.exp(-ctx.t / 7)); }
  };
})();
