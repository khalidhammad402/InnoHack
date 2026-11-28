/* Deck · persistent WebGL stage.
 * One world, one camera, on screen for the whole talk. Slides never build or destroy 3D objects: they only change a flat list of
 * numbers (DK.BASE in slides.js) and the runtime tweens between them.
 *
 *   DK.Stage.init(canvas) -> stage | null      (null = no WebGL; the deck still works)
 *   stage.apply(state, live, t, dt)            state = tweened numbers, live = per-frame overrides from a slide's tick()
 *   stage.render()
 *   stage.project(name, state) -> {x, y, behind}   world anchor -> stage pixels (1920 x 1080), for [data-anchor] labels
 *
 * PART 1 (kit) is reusable as it is. PART 2 (world) is the demo scene: replace it with the subject of your deck.
 * Colours are read from the CSS variables in css/deck.css, so the palette is defined once.
 */
(function () {
  'use strict';
  var T = window.THREE, DK = window.DK = window.DK || {};
  var DEG = Math.PI / 180;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  DK.util = { clamp: clamp, lerp: lerp, smooth: smooth };
  if (!T) { DK.Stage = { init: function () { return null; } }; return; }

  /* =====================================================================
   * PART 1 · KIT
   * ===================================================================== */
  var COL = DK.COL = {};
  function cssColor(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return new T.Color(v || fallback);
  }
  function readPalette() {
    COL.bg = cssColor('--bg', '#0b0c0b'); COL.ink = cssColor('--ink', '#f8f4ea');
    COL.brand = cssColor('--brand', '#935a30'); COL.accent = cssColor('--accent', '#ffb35d');
    COL.hot = cssColor('--accent-hot', '#ff8a3c'); COL.accent2 = cssColor('--accent2', '#7fd6d8');
    COL.neg = cssColor('--neg', '#d9796f');
    COL.body = COL.bg.clone().offsetHSL(0, 0, 0.045);      /* solid surfaces: the background, a little lighter */
    COL.body2 = COL.bg.clone().offsetHSL(0, 0, 0.075);
    COL.dim = COL.bg.clone().offsetHSL(0, 0, 0.12);         /* unlit lamps, dark windows */
    COL.edge = COL.brand.clone().multiplyScalar(0.8);       /* edge colour in "solid" drawing style */
  }

  /* fat lines: width in stage pixels, scaled with the canvas */
  var lineMats = [];
  function lineMat(color, lw, opacity, dashed) {
    var m = new T.LineMaterial({ color: color, linewidth: lw, transparent: true, opacity: opacity == null ? 1 : opacity, dashed: !!dashed, dashSize: 0.12, gapSize: 0.1 });
    m.userData.lw = lw; m.userData.base = m.opacity;
    lineMats.push(m);
    return m;
  }
  function solid(color) { return new T.MeshLambertMaterial({ color: color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); }
  function unlit(color, opacity, additive) {
    return new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity == null ? 1 : opacity, blending: additive ? T.AdditiveBlending : T.NormalBlending, depthWrite: false });
  }

  /* line-segment builder: boxes, rings and paths drawn as edges */
  function Segs() { this.p = []; }
  Segs.prototype.seg = function (a, b, c, d, e, f) { this.p.push(a, b, c, d, e, f); return this; };
  Segs.prototype.box = function (cx, cy, cz, w, h, d) {
    var x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2, s = this;
    [[y0, z0], [y0, z1], [y1, z0], [y1, z1]].forEach(function (q) { s.seg(x0, q[0], q[1], x1, q[0], q[1]); });
    [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].forEach(function (q) { s.seg(q[0], y0, q[1], q[0], y1, q[1]); });
    [[x0, y0], [x0, y1], [x1, y0], [x1, y1]].forEach(function (q) { s.seg(q[0], q[1], z0, q[0], q[1], z1); });
    return this;
  };
  Segs.prototype.ring = function (cx, cy, cz, rx, n, rz) {
    rz = rz == null ? rx : rz;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
      this.seg(cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz, cx + Math.cos(b) * rx, cy, cz + Math.sin(b) * rz);
    }
    return this;
  };
  Segs.prototype.path = function (pts) {
    for (var i = 0; i < pts.length - 1; i++) this.seg(pts[i][0], pts[i][1], pts[i][2], pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]);
    return this;
  };
  Segs.prototype.build = function (mat) {
    var g = new T.LineSegmentsGeometry(); g.setPositions(this.p);
    var l = new T.LineSegments2(g, mat); l.frustumCulled = false;
    if (mat.dashed) l.computeLineDistances();
    return l;
  };
  function boxMesh(w, h, d, mat, x, y, z) { var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }
  function plane(w, h, mat, x, y, z) { var m = new T.Mesh(new T.PlaneGeometry(w, h), mat); m.position.set(x, y, z); return m; }

  /* sprite textures drawn on a canvas: soft glow, hard dot, square packet */
  var TEX = {};
  function dotTexture(soft, square) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    if (square) {
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(8, 8, 112, 112);
      g.fillStyle = '#fff'; g.fillRect(34, 34, 60, 60);
    } else {
      var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(soft ? 0.18 : 0.42, soft ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,1)');
      gr.addColorStop(0.5, soft ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.25)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
    return new T.CanvasTexture(c);
  }
  /* additive glow sprite: the cheap stand-in for bloom */
  function glow(color, size, opacity) {
    var m = new T.SpriteMaterial({ map: TEX.soft, color: color, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    var s = new T.Sprite(m); s.scale.set(size, size, 1);
    return s;
  }

  /* Prop: a group whose every material fades together. One Prop per thing a slide can switch on. */
  function Prop() { this.g = new T.Group(); this.mats = []; this.a = -1; }
  Prop.prototype.m = function (mat) { mat.userData.base = mat.opacity; mat.userData.wasT = mat.transparent; this.mats.push(mat); return mat; };
  Prop.prototype.add = function (o) { this.g.add(o); return o; };
  Prop.prototype.alpha = function (a) {
    this.g.visible = a > 0.01;
    if (Math.abs(a - this.a) < 0.0005) return;
    this.a = a;
    for (var i = 0; i < this.mats.length; i++) {
      var m = this.mats[i];
      m.opacity = m.userData.base * a;
      m.transparent = m.userData.wasT || a < 0.995;
    }
  };

  /* polyline with rounded corners -> curve; tube along it; lights that travel along it */
  function roundPath(pts, r) {
    var cp = new T.CurvePath(), v = pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); });
    var prev = v[0].clone();
    for (var i = 1; i < v.length; i++) {
      if (i < v.length - 1) {
        var inDir = v[i].clone().sub(v[i - 1]).normalize(), outDir = v[i + 1].clone().sub(v[i]).normalize();
        var rr = Math.min(r, v[i].distanceTo(v[i - 1]) / 2, v[i].distanceTo(v[i + 1]) / 2);
        var a = v[i].clone().addScaledVector(inDir, -rr), b = v[i].clone().addScaledVector(outDir, rr);
        cp.add(new T.LineCurve3(prev, a)); cp.add(new T.QuadraticBezierCurve3(a, v[i].clone(), b)); prev = b;
      } else cp.add(new T.LineCurve3(prev, v[i].clone()));
    }
    return cp;
  }
  function curveOf(pts, r) { return roundPath(pts, r == null ? 0.14 : r); }
  function arc(a, c, b) { return new T.QuadraticBezierCurve3(new T.Vector3(a[0], a[1], a[2]), new T.Vector3(c[0], c[1], c[2]), new T.Vector3(b[0], b[1], b[2])); }
  function tube(pts, radius, mat) {
    var curve = roundPath(pts, 0.14);
    return new T.Mesh(new T.TubeGeometry(curve, Math.max(8, pts.length * 14), radius, 10, false), mat);
  }
  function curveLine(curve, n, mat) {
    var pts = curve.getPoints(n), p = [], i;
    for (i = 0; i < pts.length; i++) p.push(pts[i].x, pts[i].y, pts[i].z);
    var g = new T.LineGeometry(); g.setPositions(p);
    var l = new T.Line2(g, mat); l.frustumCulled = false; if (mat.dashed) l.computeLineDistances();
    return l;
  }
  function Flow(curve, n, color, size, square) {
    this.curve = curve; this.n = n; this.g = new T.Group(); this.sprites = [];
    this.len = curve.getLength();
    this.mat = new T.SpriteMaterial({ map: square ? TEX.square : TEX.soft, color: color, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    for (var i = 0; i < n; i++) { var s = new T.Sprite(this.mat); s.scale.set(size, size, 1); this.sprites.push(s); this.g.add(s); }
    this.size = size; this.tmp = new T.Vector3();
  }
  Flow.prototype.update = function (t, intensity, speed, camPos) {
    this.g.visible = intensity > 0.01;
    if (!this.g.visible) return;
    this.mat.opacity = Math.min(1, intensity);
    for (var i = 0; i < this.n; i++) {
      var u = (t * speed / this.len + i / this.n) % 1; if (u < 0) u += 1;
      var s = this.sprites[i];
      this.curve.getPointAt(u, s.position);
      if (camPos) { this.tmp.copy(camPos).sub(s.position).normalize(); s.position.addScaledVector(this.tmp, 0.09); }   /* lift off the tube, towards the camera */
      var f = Math.min(1, u * 8, (1 - u) * 8) * this.size;                                                              /* fade in and out at the ends */
      s.scale.set(f, f, 1);
    }
  };
  /* seeded random: the scene must look the same on every load */
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  DK.kit = { lineMat: lineMat, solid: solid, unlit: unlit, Segs: Segs, boxMesh: boxMesh, plane: plane, glow: glow, Prop: Prop, curveOf: curveOf, arc: arc, tube: tube, curveLine: curveLine, Flow: Flow, mulberry: mulberry };

  /* =====================================================================
   * PART 2 · WORLD (demo scene: a stack of six modules, a source, a destination, a far field of sites)
   * Replace these builders with the subject of your deck. Keep the pattern:
   *   build once -> expose handles on S -> drive everything from numbers in S.apply().
   * ===================================================================== */
  var LAYERS = 6;
  function buildHero() {
    var H = { g: new T.Group(), layers: [] };
    H.matBody = solid(COL.body2); H.matBase = solid(COL.body);
    H.edgeFrame = lineMat(COL.ink, 1.6, 0.9); H.edgeLayer = lineMat(COL.ink, 1.0, 0.5);
    var g = H.g;
    g.add(boxMesh(1.5, 0.12, 1.5, H.matBase, 0, 0.06, 0));
    g.add(new Segs().box(0, 0.06, 0, 1.5, 0.12, 1.5).box(0, 1.08, 0, 1.3, 1.84, 1.3).build(H.edgeFrame));
    var W = 1.1, Hh = 0.17, D = 1.1, geo = new T.BoxGeometry(W, Hh, D);
    var barGeo = new T.PlaneGeometry(1, 0.03); barGeo.translate(0.5, 0, 0);
    var lampGeo = new T.PlaneGeometry(0.14, 0.05);
    for (var i = 0; i < LAYERS; i++) {
      var m = { g: new T.Group(), y: 0.34 + 0.29 * i, act: 0 };
      m.g.position.set(0, m.y, 0);
      m.g.add(new T.Mesh(geo, H.matBody));
      m.g.add(new Segs().box(0, 0, 0, W, Hh, D).build(H.edgeLayer));
      m.track = unlit(COL.dim, 1); m.g.add(plane(0.62, 0.03, m.track, -0.12, 0, D / 2 + 0.002));
      m.bar = new T.Mesh(barGeo, unlit(COL.accent2, 1)); m.bar.position.set(-0.43, 0, D / 2 + 0.003); m.g.add(m.bar);
      m.lamp = new T.Mesh(lampGeo, unlit(COL.accent, 0, true)); m.lamp.position.set(W / 2 - 0.14, 0, D / 2 + 0.003); m.g.add(m.lamp);
      H.layers.push(m); g.add(m.g);
    }
    /* light traces on the front posts: channel B left, channel A right */
    H.traceB = lineMat(COL.accent2, 2.4, 0); H.traceA = lineMat(COL.accent, 2.4, 0);
    g.add(new Segs().seg(-0.65, 0.16, 0.65, -0.65, 2.0, 0.65).build(H.traceB));
    g.add(new Segs().seg(0.65, 0.16, 0.65, 0.65, 2.0, 0.65).build(H.traceA));
    H.flowB = new Flow(curveOf([[-0.65, 0.16, 0.66], [-0.65, 2.0, 0.66]], 0), 3, COL.accent2, 0.18);
    H.flowA = new Flow(curveOf([[0.65, 0.16, 0.66], [0.65, 2.0, 0.66]], 0), 3, COL.accent, 0.22);
    g.add(H.flowB.g); g.add(H.flowA.g);
    H.glowA = glow(COL.hot, 5, 0); H.glowA.position.set(0.2, 1.1, 0.2); g.add(H.glowA);
    H.glowB = glow(COL.accent2, 2.8, 0); H.glowB.position.set(-0.5, 1.2, 0.6); g.add(H.glowB);
    return H;
  }

  var PATH_OUT = [[0.3, 2.0, -0.3], [0.3, 2.5, -0.3], [3.5, 2.5, -0.3], [3.5, 0.85, -0.3], [3.9, 0.85, -0.3]];
  var PATH_IN = [[-0.66, 1.2, 0.2], [-4.2, 1.2, 0.2]];
  function buildProps(S) {
    /* destination: a block whose windows light up with `warm`, fed by a pipe */
    var p = S.dst = new Prop(), body = p.m(solid(COL.body));
    p.add(boxMesh(2.0, 1.7, 1.6, body, 4.9, 0.85, -0.5));
    p.add(boxMesh(1.0, 2.7, 1.0, body, 5.6, 1.35, -1.5));
    p.add(new Segs().box(4.9, 0.85, -0.5, 2.0, 1.7, 1.6).box(5.6, 1.35, -1.5, 1.0, 2.7, 1.0).build(p.m(lineMat(COL.ink, 1.3, 0.8))));
    S.winMats = [0, 1, 2, 3].map(function () { return p.m(unlit(COL.dim, 1)); });
    var wg = new T.PlaneGeometry(0.17, 0.28);
    for (var c = 0; c < 5; c++) for (var r = 0; r < 3; r++) { var w = new T.Mesh(wg, S.winMats[(c * 7 + r * 3) % 4]); w.position.set(4.22 + c * 0.34, 0.34 + r * 0.46, 0.304); p.add(w); }
    S.dstGlow = glow(COL.hot, 5.5, 0); S.dstGlow.position.set(4.9, 1.0, 0.5); p.add(S.dstGlow);
    S.pipeMat = p.m(new T.MeshLambertMaterial({ color: COL.brand.clone().multiplyScalar(0.4), emissive: COL.hot, emissiveIntensity: 0 }));
    p.add(tube(PATH_OUT, 0.035, S.pipeMat));
    S.outCurve = curveOf(PATH_OUT);
    S.flowOut = new Flow(S.outCurve, 6, COL.accent, 0.3); p.add(S.flowOut.g);

    /* source: a small cluster that sends packets into the hero */
    var q = S.src = new Prop(), sb = q.m(solid(COL.body)), se = q.m(lineMat(COL.accent2, 1.4, 0.9));
    var sg = S.srcG = new T.Group(); sg.position.set(-4.6, 1.2, 0.2); q.add(sg);
    [[0, 0, 0, 0.3], [0.36, 0.22, 0.1, 0.17], [-0.34, 0.2, -0.12, 0.17], [0.1, -0.36, 0.3, 0.17], [-0.14, 0.42, 0.28, 0.17], [0.3, -0.2, -0.34, 0.17]].forEach(function (c) {
      sg.add(boxMesh(c[3], c[3], c[3], sb, c[0], c[1], c[2])); sg.add(new Segs().box(c[0], c[1], c[2], c[3], c[3], c[3]).build(se));
    });
    q.add(new Segs().path(PATH_IN).build(q.m(lineMat(COL.accent2, 2.0, 0.85))));
    S.flowIn = new Flow(curveOf(PATH_IN.slice().reverse(), 0), 5, COL.accent2, 0.26, true); q.add(S.flowIn.g);
  }

  /* particles: rise from the hero as a cloud, or gather along the pipe (toPath) */
  function buildCloud(S) {
    var N = 300, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), rnd = mulberry(7), seeds = [];
    for (var i = 0; i < N; i++) seeds.push({ x: rnd() * 2 - 1, z: rnd() * 2 - 1, ph: rnd(), sp: 0.5 + rnd() * 0.7, w: rnd() * 6.28, u: rnd(), j: rnd() * 2 - 1, k: rnd() * 2 - 1 });
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
    S.cloudMat = new T.PointsMaterial({ map: TEX.soft, size: 0.5, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    S.cloud = new T.Points(g, S.cloudMat); S.cloud.frustumCulled = false;
    S.cloudSeeds = seeds; S.cloudT = 0;
  }
  var tmpV = new T.Vector3();
  function updateCloud(S, s, dt) {
    var amt = s.cloud; S.cloud.visible = amt > 0.01;
    if (!S.cloud.visible) return;
    if (S.still) S.cloudT = 14; else S.cloudT += dt;
    var pos = S.cloud.geometry.attributes.position.array, col = S.cloud.geometry.attributes.color.array, seeds = S.cloudSeeds;
    var k = smooth(s.toPath), c = COL.hot;
    for (var i = 0; i < seeds.length; i++) {
      var q = seeds[i], life = (S.cloudT * 0.085 * q.sp + q.ph) % 1;
      var h = life * 3.2 * (0.4 + 0.6 * amt), spread = 0.3 + life * 1.5;
      var x = q.x * 0.4 * spread + Math.sin(S.cloudT * 0.5 + q.w) * 0.16 * life + s.heroX;
      var y = 2.05 + h, z = q.z * 0.4 * spread + Math.cos(S.cloudT * 0.4 + q.w) * 0.14 * life;
      var a = Math.sin(Math.PI * Math.min(1, life * 1.15)) * (0.5 + 0.5 * q.u) * amt * 0.3;
      if (k > 0) {
        S.outCurve.getPointAt(q.u, tmpV);
        x = lerp(x, tmpV.x + q.j * 0.05, k); y = lerp(y, tmpV.y + q.k * 0.05, k); z = lerp(z, tmpV.z, k);
        a = lerp(a, 0.22 * amt, k);
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      col[i * 3] = c.r * a; col[i * 3 + 1] = c.g * a; col[i * 3 + 2] = c.b * a;
    }
    S.cloudMat.size = lerp(1.7, 0.6, k);
    S.cloud.geometry.attributes.position.needsUpdate = true; S.cloud.geometry.attributes.color.needsUpdate = true;
  }

  /* far field: a region with up to 800 sites, revealed in a fixed order by `count`. The "this scales" shot. */
  var FX = 14, FZ = 26, FRX = 13, FRZ = 8;
  DK.FIELD = { x: FX, z: FZ };
  function buildField(S) {
    var p = S.field = new Prop(), rnd = mulberry(42), i;
    function inside(x, z) { var dx = (x - FX) / FRX, dz = (z - FZ) / FRZ; return dx * dx + dz * dz < 1; }
    p.add(new Segs().ring(FX, 0.02, FZ, FRX, 96, FRZ).build(p.m(lineMat(COL.brand, 1.6, 0.9))));
    var dots = [], x, z;
    for (z = FZ - FRZ; z < FZ + FRZ; z += 0.55) for (x = FX - FRX; x < FX + FRX; x += 0.55) if (inside(x, z)) dots.push(x, 0.03, z);
    var dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(dots, 3));
    p.add(new T.Points(dg, p.m(new T.PointsMaterial({ map: TEX.dot, color: COL.brand, size: 0.3, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false, fog: false }))));
    function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) / 1.15; }
    var hubs = [];
    while (hubs.length < 10) { var hx = FX + (rnd() * 2 - 1) * FRX * 0.8, hz = FZ + (rnd() * 2 - 1) * FRZ * 0.8; if (inside(hx, hz)) hubs.push([hx, hz, 2 + rnd() * 8]); }
    function place(h, sig) {
      for (var n = 0; n < 60; n++) { var px = h[0] + gauss() * sig * 1.4, pz = h[1] + gauss() * sig; if (inside(px, pz)) return [px, pz]; }
      return [h[0], h[1]];
    }
    var sites = [];
    for (i = 0; i < 10; i++) sites.push([hubs[i][0], hubs[i][1]]);                 /* the first ten are the hubs themselves */
    for (i = 0; i < 40; i++) sites.push(place(hubs[i % 10], 0.5));
    while (sites.length < 800) sites.push(rnd() < 0.2 ? place([FX, FZ, 1], 6) : place(hubs[Math.floor(rnd() * 10)], 1.6));
    S.sites = sites;
    var stems = [], base = [], tops = [];
    sites.forEach(function (q) { stems.push(q[0], 0.05, q[1], q[0], 0.7, q[1]); base.push(q[0], 0.08, q[1]); tops.push(q[0], 0.7, q[1]); });
    var sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(stems, 3));
    S.siteStems = new T.LineSegments(sg, p.m(new T.LineBasicMaterial({ color: COL.ink, transparent: true, opacity: 0.55, fog: false }))); p.add(S.siteStems);
    var bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(base, 3));
    S.siteBase = new T.Points(bg, p.m(new T.PointsMaterial({ map: TEX.soft, color: COL.accent, size: 2.4, sizeAttenuation: true, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, fog: false }))); p.add(S.siteBase);
    var tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(tops, 3));
    S.siteTop = new T.Points(tg, p.m(new T.PointsMaterial({ map: TEX.dot, color: COL.accent2, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false, fog: false }))); p.add(S.siteTop);
    [S.siteStems, S.siteBase, S.siteTop].forEach(function (o) { o.frustumCulled = false; });
    var rs = new Segs(); for (i = 0; i < 10; i++) rs.ring(sites[i][0], 0.06, sites[i][1], 0.8, 32);
    S.ringMat = lineMat(COL.accent, 1.6, 0.9); S.rings = rs.build(S.ringMat); p.add(S.rings);
  }

  /* room: floor with a soft pool of light, grid, back wall, two hairlines, a warm wash */
  function buildRoom(S, scene) {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    var gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, '#' + COL.bg.clone().offsetHSL(0, 0, 0.075).getHexString());
    gr.addColorStop(0.35, '#' + COL.bg.clone().offsetHSL(0, 0, 0.035).getHexString());
    gr.addColorStop(1, '#' + COL.bg.getHexString());
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    S.floorMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, opacity: 1, fog: false, depthWrite: false });
    S.floor = new T.Mesh(new T.PlaneGeometry(44, 44), S.floorMat); S.floor.rotation.x = -Math.PI / 2; S.floor.position.y = -0.004; S.floor.renderOrder = -2; scene.add(S.floor);
    var gp = [], x;
    for (x = -14; x <= 14.001; x += 1) gp.push(x, 0, -3, x, 0, 14, -14, 0, x < -3 ? -3 : x, 14, 0, x < -3 ? -3 : x);
    var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(gp, 3));
    S.gridMat = new T.LineBasicMaterial({ color: COL.bg.clone().offsetHSL(0, 0, 0.12), transparent: true, opacity: 0.7 });
    S.grid = new T.LineSegments(gg, S.gridMat); S.grid.renderOrder = -1; scene.add(S.grid);
    S.wallMat = new T.MeshBasicMaterial({ color: COL.bg.clone().offsetHSL(0, 0, 0.012), transparent: true, opacity: 1 });
    S.wall = new T.Mesh(new T.PlaneGeometry(60, 9), S.wallMat); S.wall.position.set(0, 4.5, -3.02); S.wall.renderOrder = -3; scene.add(S.wall);
    S.hairMat = lineMat(COL.brand.clone().multiplyScalar(0.5), 1.2, 0.45);
    S.hair = new Segs().seg(-30, 0.01, -3, 30, 0.01, -3).seg(-30, 2.7, -3, 30, 2.7, -3).seg(-30, 2.78, -3, 30, 2.78, -3).build(S.hairMat); scene.add(S.hair);
    S.wash = glow(COL.brand, 12, 0.3); S.wash.position.set(-1.5, 2.2, -2.9); S.wash.material.depthTest = false; S.wash.renderOrder = -2.5; scene.add(S.wash);
  }

  /* =====================================================================
   * init: renderer, lights, camera rig, apply()
   * ===================================================================== */
  function init(canvas) {
    var renderer;
    try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
    catch (err) { return null; }
    if (!renderer || !renderer.getContext()) return null;
    readPalette();
    renderer.setClearColor(COL.bg, 1);
    TEX.soft = dotTexture(true); TEX.dot = dotTexture(false); TEX.square = dotTexture(false, true);

    var S = { renderer: renderer }, scene = S.scene = new T.Scene();
    scene.fog = new T.Fog(COL.bg, 14, 46);
    var cam = S.cam = new T.PerspectiveCamera(28, 16 / 9, 0.1, 600);
    S.hemi = new T.HemisphereLight(0x9a9690, 0x070707, 0.6); scene.add(S.hemi);
    S.key = new T.DirectionalLight(COL.accent.clone().lerp(new T.Color(0xffffff), 0.6), 0.95); S.key.position.set(4, 6, 6); scene.add(S.key);
    S.rim = new T.DirectionalLight(COL.accent2.clone().lerp(new T.Color(0xffffff), 0.4), 0.4); S.rim.position.set(-6, 3, -4); scene.add(S.rim);

    buildRoom(S, scene);
    S.hero = buildHero(); scene.add(S.hero.g);
    buildProps(S); buildCloud(S); buildField(S);
    [S.dst, S.src, S.field].forEach(function (p) { scene.add(p.g); p.alpha(0); });
    scene.add(S.cloud);

    var W = 1920, H = 1080, px = 1;
    S.resize = function (w, h) {
      W = w; H = h; px = h / 1080;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      for (var i = 0; i < lineMats.length; i++) { lineMats[i].resolution.set(w, h); lineMats[i].linewidth = lineMats[i].userData.lw * px * (lineMats[i].userData.k || 1); }
    };
    function setLw(m, k) { m.userData.k = k; m.linewidth = m.userData.lw * px * k; }
    var camPos = cam.position, cA = new T.Color();

    S.apply = function (s, live, t, dt) {
      live = live || {};
      S.still = !!live.still;
      var Hr = S.hero, i, m;

      /* camera: orbit around a target. sx/sy shift the picture on screen without changing perspective. */
      var az = s.az * DEG, el = s.el * DEG, ce = Math.cos(el);
      cam.position.set(s.tx + s.dist * ce * Math.sin(az), s.ty + s.dist * Math.sin(el), s.tz + s.dist * ce * Math.cos(az));
      cam.lookAt(s.tx, s.ty, s.tz); cam.fov = s.fov;
      cam.setViewOffset(W, H, -s.sx * W, s.sy * H, W, H);
      cam.updateMatrixWorld();
      scene.fog.near = s.fogN; scene.fog.far = s.fogF;

      /* room */
      var room = s.room;
      S.floorMat.opacity = room; S.floor.visible = room > 0.01;
      S.gridMat.opacity = 0.7 * room * s.grid; S.grid.visible = room * s.grid > 0.01;
      S.wallMat.opacity = room; S.wall.visible = room > 0.01;
      S.hairMat.opacity = 0.45 * room; S.hair.visible = room > 0.01;
      S.wash.material.opacity = 0.3 * room * (1 - 0.5 * s.wire);

      /* drawing style: lit solid (wire 0) <-> bright wireframe diagram (wire 1) */
      var w = s.wire;
      S.key.intensity = lerp(0.95, 0.12, w); S.hemi.intensity = lerp(0.6, 0.22, w); S.rim.intensity = lerp(0.4, 0.08, w);
      cA.copy(COL.edge).lerp(COL.ink, w);
      Hr.edgeFrame.color.copy(cA); Hr.edgeFrame.opacity = lerp(0.75, 1, w); setLw(Hr.edgeFrame, lerp(0.85, 1.2, w));
      Hr.edgeLayer.color.copy(cA); Hr.edgeLayer.opacity = lerp(0.42, 0.7, w);

      /* hero: activity per layer, exploded view. `ha` fades the whole object: everything that can appear must be able to fade. */
      var ha = s.hero; Hr.g.visible = ha > 0.01;
      Hr.matBody.opacity = Hr.matBase.opacity = ha; Hr.matBody.transparent = Hr.matBase.transparent = ha < 0.995;
      Hr.edgeFrame.opacity *= ha * (1 - 0.55 * smooth(s.open)); Hr.edgeLayer.opacity *= ha;
      Hr.g.position.x = s.heroX;
      var open = smooth(s.open), layers = live.layers;
      for (i = 0; i < LAYERS; i++) {
        m = Hr.layers[i];
        var act;
        if (layers) act = layers[i];
        else { var n = Math.sin(t * (0.5 + (i * 37 % 11) * 0.09) + i * 2.4); act = s.power * (0.5 + 0.5 * smooth(n * 1.6 + 0.5)); }
        m.act += (act - m.act) * Math.min(1, dt * 7);                        /* follow, do not jump */
        m.g.position.y = lerp(m.y, 0.34 + 0.44 * i, open);
        m.g.position.z = open * (0.7 + 0.08 * i);
        m.bar.scale.x = Math.max(0.001, 0.62 * m.act);
        m.bar.material.opacity = clamp(0.25 + m.act, 0, 1) * (s.power > 0.02 || layers ? 1 : 0) * ha;
        m.lamp.material.opacity = m.act * s.outA * 0.95 * ha;
        m.track.opacity = ha;
      }
      var pulse = 0.82 + 0.18 * Math.sin(t * 2.2);
      Hr.traceB.opacity = s.outB * 0.9 * ha; Hr.traceA.opacity = s.outA * 0.95 * pulse * ha;
      Hr.flowB.update(t, s.outB * ha, 0.7, camPos); Hr.flowA.update(t, s.outA * ha, 0.55, camPos);
      Hr.glowA.material.opacity = s.outA * s.glow * 0.34 * pulse * ha; Hr.glowB.material.opacity = s.outB * s.glow * 0.1 * ha;

      /* props */
      S.dst.alpha(s.dst); S.src.alpha(s.src);
      var warm = live.warm != null ? live.warm : s.warm;
      for (i = 0; i < 4; i++) S.winMats[i].color.copy(COL.dim).lerp(COL.accent, smooth((warm - i * 0.2) / 0.4));
      S.dstGlow.material.opacity = s.dst * warm * 0.22;
      S.pipeMat.emissiveIntensity = 0.12 + 0.75 * s.dstFlow;
      S.flowOut.update(t, s.dstFlow * s.dst, 0.9, camPos);
      S.srcG.rotation.y = t * 0.25; S.srcG.rotation.x = Math.sin(t * 0.2) * 0.2;
      S.flowIn.update(t, s.srcFlow * s.src, 1.1, camPos);

      updateCloud(S, s, dt);

      /* far field */
      S.field.alpha(s.field);
      if (s.field > 0.01) {
        var cnt = Math.round(clamp(s.count, 0, S.sites.length));
        S.siteStems.geometry.setDrawRange(0, cnt * 2); S.siteBase.geometry.setDrawRange(0, cnt); S.siteTop.geometry.setDrawRange(0, cnt);
        S.siteBase.material.size = lerp(3.4, 1.7, clamp(cnt / 500, 0, 1));
        S.ringMat.opacity = s.ring * s.field * 0.9; S.rings.visible = s.ring > 0.01;
      }
    };

    S.render = function () { renderer.render(scene, cam); };

    /* named anchors for HTML labels */
    var v = new T.Vector3();
    var anchors = {
      heroTop: function (s) { return v.set(s.heroX, 2.85, 0); },
      src: function () { return v.set(-4.6, 2.0, 0.2); },
      dst: function () { return v.set(5.1, 3.0, -1.0); },
      pipe: function () { return v.set(1.9, 2.7, -0.3); }
    };
    S.project = function (name, s) {
      var mm;
      if ((mm = /^layer(\d)$/.exec(name))) { S.hero.layers[+mm[1]].g.getWorldPosition(v); v.x += 0.58; v.z += 0.55; }
      else if ((mm = /^site(\d)$/.exec(name))) { var q = S.sites[+mm[1]]; v.set(q[0], 0.9, q[1]); }
      else if (anchors[name]) anchors[name](s);
      else return null;
      v.project(cam);
      return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080, behind: v.z > 1 };
    };
    return S;
  }

  DK.Stage = { init: init };
})();
