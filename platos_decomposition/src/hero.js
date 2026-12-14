/* Plato's Basis: hero concept animation. Canvas 2-D, no dependencies (KaTeX is used for formulas when present).
 *
 * The film is a pure function of time: render(t) draws the frame for t in [0, TOTAL). Nothing accumulates
 * between frames, so scrubbing, looping and frame-by-frame tests are deterministic.
 *
 * The geometry is an illustrative 3-D toy, built to obey the real definitions:
 *   - every model m has a private frame F_m; along the path A -> B -> C the maps are exact, R_AB = F_B F_A^-1
 *   - the closing edge carries the loop's holonomy H = rot(n, theta), so the round trip returns F_A H
 *   - a loop's footprint is (H - I)^T (H - I) = 2 (1 - cos theta) (I - n n^T): flat along n, wide across it
 *   - L_hol = sum_gamma w_gamma footprint_gamma, and its eigenvectors give the split shown in act 5.
 * The spectrum in act 5 is measured data passed in as opts.spectrum; it is not part of the toy.
 */
(function (global) {
  "use strict";

  const TAU = Math.PI * 2;
  const W = 960, H = 540, TOTAL = 92;
  const SLOW = 1.5; // playback runs at 1/SLOW of story time, so every beat lasts 1.5x as long on screen

  // ------------------------------------------------------------------ vectors
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.sqrt(dot(a, a));
  const norm = (a) => mul(a, 1 / (len(a) || 1));
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const perp = (u, n) => sub(u, mul(n, dot(u, n)));
  const bez = (a, c, b, u) => add(add(mul(a, (1 - u) * (1 - u)), mul(c, 2 * (1 - u) * u)), mul(b, u * u));
  const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  const matVec = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];

  // ------------------------------------------------------------------ timing
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const seg = (t, a, b) => clamp01((t - a) / (b - a));
  const smooth = (x) => x * x * (3 - 2 * x);
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const outBack = (x) => (x <= 0 ? 0 : 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2));
  const bell = (t, a, b, f) => smooth(seg(t, a, a + f)) * (1 - smooth(seg(t, b - f, b)));
  const smoothstep = (a, b, x) => smooth(seg(x, a, b));
  /** Piecewise value track: holds the first/last value outside the keys, eases between neighbours. */
  function track(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
        return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
      }
    }
    return keys[keys.length - 1][1];
  }

  // ------------------------------------------------------------------ quaternions [w, x, y, z]
  const qAxis = (axis, ang) => {
    const n = norm(axis), s = Math.sin(ang / 2);
    return [Math.cos(ang / 2), n[0] * s, n[1] * s, n[2] * s];
  };
  const qMul = (a, b) => [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
  const qConj = (q) => [q[0], -q[1], -q[2], -q[3]];
  const qRot = (q, v) => {
    const u = [q[1], q[2], q[3]];
    const t = mul(cross(u, v), 2);
    return add(add(v, mul(t, q[0])), cross(u, t));
  };
  const qSlerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b;
    if (d < 0) { d = -d; bb = b.map((x) => -x); }
    if (d > 0.9995) {
      const r = a.map((x, i) => x + (bb[i] - x) * t);
      const l = Math.hypot(r[0], r[1], r[2], r[3]);
      return r.map((x) => x / l);
    }
    const th = Math.acos(d), s = Math.sin(th);
    const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((x, i) => wa * x + wb * bb[i]);
  };

  /** Eigen-decomposition of a symmetric 3x3 matrix (cyclic Jacobi). Values ascending, vectors as rows. */
  function symEig3(A) {
    const a = A.map((r) => r.slice());
    const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 24; sweep++) {
      if (a[0][1] * a[0][1] + a[0][2] * a[0][2] + a[1][2] * a[1][2] < 1e-18) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const tt = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(tt * tt + 1), s = tt * c;
        for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
      }
    }
    const idx = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
    return { values: idx.map((i) => a[i][i]), vectors: idx.map((i) => [v[0][i], v[1][i], v[2][i]]) };
  }

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (r) => {
    let u = 0;
    while (!u) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
  };

  // ------------------------------------------------------------------ colour
  const RGB = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a <= 0 ? 0 : a >= 1 ? 1 : a.toFixed(3)})`;
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const C = {
    cyan: RGB("#38bdf8"), cyanHi: RGB("#bae6fd"), orange: RGB("#f97316"), orangeHi: RGB("#fdba74"),
    ink: RGB("#e2e8f0"), white: RGB("#f8fafc"), muted: RGB("#94a3b8"), faint: RGB("#64748b"),
    node: RGB("#eef2ff"), nodeRing: RGB("#a5b4fc"), indigo: RGB("#818cf8"), grid: RGB("#5b6f9c"), dust: RGB("#93c5fd"),
    bg: RGB("#05080f"), amber: RGB("#fbbf24"), green: RGB("#34d399"), rose: RGB("#fb7185"), violet: RGB("#c4b5fd"),
  };
  const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const TINTS = ["#a5b4fc", "#f9a8d4", "#bef264", "#e2e8f0"].map(RGB);
  const dispColor = (d) => mixc(C.cyan, C.orange, smoothstep(0.3, 0.88, d));
  const SANS = '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
  const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif';

  // ------------------------------------------------------------------ story
  // Act boundaries in story seconds. Every word on screen (titles, captions, formulas, labels) lives in
  // blog/hero_text.md; scripts/build_hero_text.py compiles it into src/hero_text.js (window.PLATO_HERO_TEXT).
  const ACT_TIMES = [[0, 11], [11, 21], [21, 35], [35, 48], [48, 59], [59, 71], [71, TOTAL]];
  /** Representative still for each act, used when motion is reduced. */
  const KEYFRAMES = [9.6, 18.6, 33.8, 46.4, 57.2, 69.0, 88.6];

  const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  function loadText(given) {
    const T = given || global.PLATO_HERO_TEXT;
    if (!T) throw new Error("PlatoHero: no text loaded. Include src/hero_text.js (built from blog/hero_text.md) before src/hero.js.");
    if (T.acts.length !== ACT_TIMES.length) throw new Error(`PlatoHero: hero_text has ${T.acts.length} acts; the film has ${ACT_TIMES.length}.`);
    const L = T.labels;
    return {
      acts: T.acts.map((a, i) => ({ t0: ACT_TIMES[i][0], t1: ACT_TIMES[i][1], label: a.label, kicker: a.kicker, title: a.title })),
      captions: T.captions,
      formulas: T.formulas,
      aria: T.aria,
      L,
      models: L.models.split(",").map((x) => x.trim()),
      /** A label with {placeholders} filled in. */
      fmt: (key, vals) => L[key].replace(/\{(\w+)\}/g, (m, k) => (vals && k in vals ? vals[k] : m)),
      /** "Name | note" -> [name, note] */
      rung: (key) => { const [a, b = ""] = L[key].split("|"); return [a.trim(), b.trim()]; },
    };
  }

  // ------------------------------------------------------------------ scene
  const CLOUD_SCALE = 0.7, CENTRAL_SCALE = 0.8, RB = 0.62, GD = 0.5;
  const C0 = [0, 3.45, 0.9];

  function buildScene() {
    const r = rng(11);
    const randUnit = () => norm([gauss(r), gauss(r), gauss(r)]);

    const nodes = [
      { key: "A", name: "Qwen2.5", p: [0.0, 0.35, -1.7] },
      { key: "B", name: "SmolLM2", p: [-2.7, 0.0, 1.0] },
      { key: "C", name: "Granite-3.1", p: [2.4, 0.15, 1.3] },
      { key: "D", name: "OLMo-2", p: [3.7, 0.55, -1.5] },
      { key: "E", name: "R1-Distill", p: [-3.8, 0.45, -1.4] },
    ];
    const A = nodes[0].p;
    const ACC = add(A, [0, 1.75, 0]);

    // Private frames. The path A -> B -> C is exact by construction (gauge choice): F_B = R_AB F_A, F_C = R_BC F_B.
    const FA = qAxis([0.3, 1, 0.2], 0.5);
    const FB = qMul(qAxis([1, 0.4, -0.3], 1.9), FA);
    const FC = qMul(qAxis([-0.2, 0.5, 1], 2.1), FB);
    const F = [FA, FB, FC, qAxis([0.7, -0.2, 0.6], 2.6), qAxis([-0.5, 0.8, -0.4], 1.4)];

    // The shared flat direction (world), the featured loop's holonomy axis and angle (A's coordinates).
    const pW = norm([0.32, 1, 0.22]);
    const pL = qRot(qConj(FA), pW);
    const nL = norm(add(pL, mul(randUnit(), 0.08)));
    const theta = 0.9;
    const h = qAxis(nL, theta);
    const FAh = qMul(FA, h);
    const u0L = norm(cross(nL, qRot(qConj(FA), [0, 0, 1])));

    // The prompts: four clusters, so orientation is readable. Each model adds a private distortion.
    const NP = 88;
    const CL = [[0.85, 0.15, 0.1], [-0.55, 0.7, -0.2], [-0.3, -0.65, 0.6], [0.05, -0.25, -0.9]];
    const X = [], XC = [];
    for (let i = 0; i < NP; i++) {
      const c = i % 4;
      XC.push(c);
      X.push(add(CL[c], [gauss(r) * 0.16, gauss(r) * 0.16, gauss(r) * 0.16]));
    }
    const cloudLocal = nodes.map((_, m) => {
      const sh = [0, 1, 2].map(() => [0, 1, 2].map(() => gauss(r) * (m === 0 ? 0.04 : 0.1)));
      return X.map((x) => mul(add(add(x, matVec(sh, x)), [gauss(r) * 0.05, gauss(r) * 0.05, gauss(r) * 0.05]), CLOUD_SCALE));
    });
    const cloudWorld = nodes.map((n, m) => cloudLocal[m].map((v) => add(n.p, qRot(F[m], v))));
    const launch = (m, i) => 4.0 + 0.32 * m + 1.25 * (i / NP);
    const lastLaunch = X.map((_, i) => launch(nodes.length - 1, i));
    const centralPos = (i, t) => add(C0, mul(rotY(X[i], 0.35 * t), CENTRAL_SCALE));

    // A bouquet of directions (Fibonacci sphere).
    const NB = 200;
    const U = [];
    for (let i = 0; i < NB; i++) {
      const y = 1 - (2 * (i + 0.5)) / NB, rr = Math.sqrt(1 - y * y), ph = i * 2.399963229728653;
      U.push([Math.cos(ph) * rr, y, Math.sin(ph) * rr]);
    }
    const DISP = U.map((u) => len(perp(u, nL))); // |(H - I)u| / (2 sin(theta/2)), in [0, 1]

    // Edges: gently bowed curves between waypoints.
    const edgePoint = (i, j, s) => {
      const a = nodes[i].p, b = nodes[j].p;
      const p = lerp3(a, b, s);
      p[1] += Math.sin(Math.PI * s) * 0.085 * len(sub(b, a));
      return p;
    };
    const edges = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const pts = [];
        for (let k = 0; k <= 24; k++) pts.push(edgePoint(i, j, k / 24));
        edges.push({ i, j, key: i + "-" + j, pts });
      }
    }
    edges.sort((e1, e2) => (e1.j < 3 ? 0 : 1) - (e2.j < 3 ? 0 : 1)); // A-B, A-C, B-C draw first

    // Every triangle's holonomy: an axis near the shared flat direction, its own angle and weight.
    const ORDER = [[0, 1, 2], [1, 3, 4], [0, 2, 3], [1, 2, 4], [0, 1, 4], [2, 3, 4], [0, 1, 3], [1, 2, 3], [0, 2, 4], [0, 3, 4]];
    const OFFS = [0, 1.1, 2.1, 3.0, 3.8, 4.5, 5.15, 5.75, 6.3];
    const tris = ORDER.map((tn, k) => {
      const nLk = k === 0 ? nL : norm(add(pL, mul(randUnit(), 0.3 + 0.15 * r())));
      const th = k === 0 ? theta : 0.55 + 0.7 * r();
      const cen = mul(add(add(nodes[tn[0]].p, nodes[tn[1]].p), nodes[tn[2]].p), 1 / 3);
      const launchT = k === 0 ? 36.05 : 37.4 + OFFS[k - 1];
      return {
        nodes: tn,
        nW: qRot(FA, nLk),
        th,
        mag: 2 * Math.sin(th / 2),
        w: 0.7 + 0.6 * r(),
        start: k === 0 ? A : add(cen, [0, 0.35, 0]),
        launch: launchT,
        pop0: k === 0 ? 35.85 : launchT - 0.05,
        flight0: k === 0 ? 36.3 : launchT + 0.25,
        flight1: k === 0 ? 37.2 : launchT + 1.15,
      };
    });
    const wsum = tris.reduce((s, x) => s + x.w, 0);
    tris.forEach((x) => (x.w /= wsum));

    const footprint = (M, n, c) => {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += c * ((i === j ? 1 : 0) - n[i] * n[j]);
    };
    const accum = (t) => {
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const x of tris) {
        const a = smooth(seg(t, x.flight1 - 0.05, x.flight1 + 0.35));
        if (a > 0) footprint(M, x.nW, a * x.w * 2 * (1 - Math.cos(x.th)));
      }
      return M;
    };
    const Lfinal = symEig3(accum(TOTAL));
    const G = 0.92 / Math.sqrt(Lfinal.values[2]);

    const dust = [];
    for (let i = 0; i < 230; i++) {
      dust.push({
        p: [(r() - 0.5) * 17, -1.2 + r() * 5, -6.5 + r() * 11.5],
        ph: r() * TAU, sp: 0.15 + r() * 0.35, a: 0.08 + r() * 0.22, s: 0.6 + r() * 1.1,
      });
    }

    // The flat axis of the final L_hol, and a face-on view of the curved plane (acts 5-7).
    const e0 = Lfinal.vectors[0].slice();
    if (dot(e0, pW) < 0) for (let i = 0; i < 3; i++) e0[i] = -e0[i];
    const yawE = Math.atan2(e0[0], e0[2]), pitchE = Math.asin(e0[1]);
    const fFace = mul(e0, -1), rFace = norm(cross(fFace, [0, 1, 0])), uFace = cross(rFace, fFace);

    // Act 6: twelve prompts read out by every model. Along V_Platonic the readings agree; along V_curved they scatter.
    const PATH = [4, 1, 0, 2, 3];
    const S_LEVELS = [0.04, 0.11, 0.18, 0.33, 0.4, 0.47, 0.61, 0.68, 0.75, 0.86, 0.92, 0.98];
    const cons = S_LEVELS.map((lvl, k) => {
      const ang = r() * TAU, rad = 0.25 + 0.55 * Math.sqrt(r());
      return { s: lvl, cl: Math.floor(k / 3), g: [Math.cos(ang) * rad, Math.sin(ang) * rad] };
    });
    const readP = nodes.map(() => cons.map((c) => c.s + gauss(r) * 0.006));
    const readC = nodes.map(() => {
      const phi = r() * TAU, sx = 0.7 + 0.6 * r(), sy = 0.7 + 0.6 * r(), shr = (r() - 0.5) * 0.8;
      return cons.map((c) => {
        const x0 = sx * c.g[0] + shr * c.g[1], y0 = sy * c.g[1];
        let x = Math.cos(phi) * x0 - Math.sin(phi) * y0 + gauss(r) * 0.12;
        let y = Math.sin(phi) * x0 + Math.cos(phi) * y0 + gauss(r) * 0.12;
        const l = Math.hypot(x, y);
        if (l > 0.92) { x *= 0.92 / l; y *= 0.92 / l; }
        return [x, y];
      });
    });

    // Act 7: A's V_curved readings on a lattice, and B's after the best rotation:
    // B = stretch(bend(A)) + private noise. Undo the stretch (GL), then the bend (RBF); the noise stays.
    const LIN = [[1.3, 0.32], [0.32, 0.7]];
    const bend2 = (g) => {
      const a = 0.62 * Math.exp(-(g[0] * g[0] + g[1] * g[1]) / 0.45);
      return [Math.cos(a) * g[0] - Math.sin(a) * g[1], Math.sin(a) * g[0] + Math.cos(a) * g[1]];
    };
    const lat = [];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        const g = [-0.8 + 0.32 * i, -0.8 + 0.32 * j];
        const e = [gauss(r) * 0.085, gauss(r) * 0.085];
        const b = bend2(g);
        lat.push({
          g,
          p0: [LIN[0][0] * b[0] + LIN[0][1] * b[1] + e[0], LIN[1][0] * b[0] + LIN[1][1] * b[1] + e[1]],
          p1: [b[0] + e[0], b[1] + e[1]],
          p2: [g[0] + e[0], g[1] + e[1]],
        });
      }
    }

    const camKeys = [
      // [t, target, distance, yaw, pitch, screen-x shift]
      [0, [0, 0.6, 0], 15.5, -0.5, 0.72, 0],
      [6, [0, 0.85, 0], 9.9, -0.16, 0.5, 0],
      [11, [0, 0.7, 0], 9.5, 0.02, 0.48, 0],
      [12.6, [-1.3, 0.45, -0.3], 8.0, -0.06, 0.48, 0],
      [15.3, [-1.3, 0.45, -0.3], 7.8, 0.0, 0.48, 0],
      [16.8, [0.0, 0.45, 0.9], 8.2, 0.06, 0.5, 0],
      [20.4, [0.0, 0.45, 0.7], 8.6, 0.1, 0.52, 0],
      [22.4, [-0.1, 0.5, 0.15], 7.6, 0.02, 0.56, 0],
      [30.8, [-0.1, 0.5, 0.15], 7.6, -0.1, 0.56, 0],
      [32.4, add(A, [0, 0.05, 0]), 3.3, -0.12, 0.34, 0],
      [35.0, add(A, [0, 0.05, 0]), 3.3, 0.12, 0.34, 0],
      [36.8, [0, 1.05, -0.5], 10.6, 0.0, 0.6, 0],
      [47.4, [0, 1.05, -0.5], 10.2, 0.16, 0.58, 0],
      [49.6, ACC, 3.9, 0.06, 0.3, 0],
      [53.4, ACC, 3.9, -0.1, 0.3, 0],
      [54.4, ACC, 4.0, -0.14, 0.3, -235],
      [58.2, ACC, 4.0, -0.2, 0.3, -235],
      [60.8, [-0.1, 1.55, -0.1], 9.6, 0.0, 0.1, 0],
      [70.2, [-0.1, 1.55, -0.1], 9.3, 0.12, 0.1, 0],
      [73.0, ACC, 3.9, yawE, pitchE, -160, 22],
      [TOTAL, ACC, 4.1, yawE + 0.05, pitchE, -160, 22],
    ];

    return {
      nodes, A, ACC, F, FAh, pW, nL, u0L, theta, h, NP, X, XC, cloudLocal, cloudWorld, launch, lastLaunch, centralPos,
      U, DISP, edges, edgePoint, tris, accum, G, dust, camKeys,
      e0, facePlane: [rFace, uFace], PATH, cons, readP, readC, lat,
    };
  }

  function surfY(x, z, t) {
    return -1.05 +
      0.32 * Math.sin(0.75 * x + 0.18 * t) * Math.cos(0.62 * z - 0.13 * t) +
      0.18 * Math.sin(1.15 * z + 0.55 * x + 0.21 * t + 1.3) +
      0.1 * Math.cos(1.7 * x - 0.9 * z - 0.16 * t);
  }

  function camAt(keys, t) {
    let i = 0;
    while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
    const k0 = keys[i], k1 = keys[i + 1];
    const u = smooth(seg(t, k0[0], k1[0]));
    const target = lerp3(k0[1], k1[1], u);
    const dist = Math.exp(lerp(Math.log(k0[2]), Math.log(k1[2]), u));
    const yaw = lerp(k0[3], k1[3], u) + 0.045 * Math.sin(t * 0.31);
    const pitch = lerp(k0[4], k1[4], u);
    const cp = Math.cos(pitch);
    const pos = add(target, [dist * cp * Math.sin(yaw), dist * Math.sin(pitch), dist * cp * Math.cos(yaw)]);
    const f = norm(sub(target, pos)), rr = norm(cross(f, [0, 1, 0])), up = cross(rr, f);
    return { pos, f, r: rr, up, sx: lerp(k0[5], k1[5], u), sy: lerp(k0[6] || 0, k1[6] || 0, u), F: 560 };
  }

  function project(cam, p) {
    const d = sub(p, cam.pos);
    const z = dot(d, cam.f);
    if (z < 0.2) return null;
    const s = cam.F / z;
    return { x: W / 2 + cam.sx + dot(d, cam.r) * s, y: H / 2 + cam.sy - dot(d, cam.up) * s, s, z };
  }

  const ICON_PAUSE = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="2" width="3.6" height="12" rx="1" fill="currentColor"/><rect x="9.4" y="2" width="3.6" height="12" rx="1" fill="currentColor"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z" fill="currentColor"/></svg>';

  // ------------------------------------------------------------------ mount
  function mount(root, opts) {
    opts = opts || {};
    const S = buildScene();
    const TX = loadText(opts.text), Lb = TX.L;
    const ACTS = TX.acts, CAPTIONS = TX.captions, FORMULAS = TX.formulas;
    const spectrum = opts.spectrum || null;
    const ladder = opts.ladder || null;

    root.classList.add("hero-anim");
    root.innerHTML =
      `<div class="ha-stage" role="img" aria-label="${esc(TX.aria)}">` +
      '<canvas></canvas>' +
      '<div class="ha-head"><div class="ha-kicker"></div><div class="ha-title"></div></div>' +
      '<div class="ha-formula"></div>' +
      '<div class="ha-caption"></div>' +
      "</div>" +
      '<div class="ha-bar">' +
      `<button class="ha-play" type="button" aria-label="Pause animation">${ICON_PAUSE}</button>` +
      `<div class="ha-chapters" role="slider" tabindex="0" aria-label="Animation timeline, seconds" aria-valuemin="0" aria-valuemax="${TOTAL}" aria-valuenow="0">` +
      ACTS.map((a, i) => `<div class="ha-chap" data-i="${i}" style="flex:${a.t1 - a.t0} 1 0"><div class="ha-track"><div class="ha-fill"></div></div><div class="ha-lbl">${esc(a.label)}</div></div>`).join("") +
      "</div>" +
      `<div class="ha-note">${esc(Lb.note)}</div>` +
      "</div>";

    const stage = root.querySelector(".ha-stage");
    const canvas = root.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const elKicker = root.querySelector(".ha-kicker");
    const elTitle = root.querySelector(".ha-title");
    const elHead = root.querySelector(".ha-head");
    const elFormula = root.querySelector(".ha-formula");
    const elCaption = root.querySelector(".ha-caption");
    const btn = root.querySelector(".ha-play");
    const bar = root.querySelector(".ha-chapters");
    const chaps = Array.from(root.querySelectorAll(".ha-chap"));
    const fills = Array.from(root.querySelectorAll(".ha-fill"));

    let scale = 1;
    const bg = ctx.createRadialGradient(480, 230, 30, 480, 270, 640);
    bg.addColorStop(0, "#0e1730");
    bg.addColorStop(0.55, "#080d1a");
    bg.addColorStop(1, "#04060c");

    const sprites = {};
    function sprite(rgb) {
      const key = rgb.join(",");
      if (sprites[key]) return sprites[key];
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d");
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, css(rgb, 1));
      gr.addColorStop(0.22, css(rgb, 0.45));
      gr.addColorStop(1, css(rgb, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return (sprites[key] = c);
    }

    // --------------------------------------------------------------- drawing helpers
    const clampR = (r) => (r < 0.7 ? 0.7 : r > 3.4 ? 3.4 : r);
    function dotAt(x, y, r, fill) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function glow(x, y, r, rgb, a) {
      if (a <= 0.003 || r <= 0.5) return;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(sprite(rgb), x - r, y - r, 2 * r, 2 * r);
      ctx.globalAlpha = 1;
    }
    function seg2(q0, q1, stroke, w) {
      if (!q0 || !q1) return;
      ctx.beginPath();
      ctx.moveTo(q0.x, q0.y);
      ctx.lineTo(q1.x, q1.y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = w;
      ctx.stroke();
    }
    /** Stroke a 3-D polyline, optionally only its first `frac` of length (by samples). */
    function poly3(P, pts, rgb, a, w, frac) {
      if (a <= 0.003) return;
      const n = pts.length - 1, f = (frac == null ? 1 : frac) * n;
      if (f <= 0) return;
      const full = Math.floor(f), rem = f - full;
      ctx.beginPath();
      let on = false;
      const put = (p) => {
        const q = P(p);
        if (!q) { on = false; return; }
        if (on) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); on = true; }
      };
      for (let i = 0; i <= Math.min(full, n); i++) put(pts[i]);
      if (full < n && rem > 0) put(lerp3(pts[full], pts[full + 1], rem));
      ctx.strokeStyle = css(rgb, a);
      ctx.lineWidth = w;
      ctx.stroke();
    }
    function circle3(P, c, b1, b2, r, steps) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * TAU;
        const q = P(add(c, add(mul(b1, Math.cos(ang) * r), mul(b2, Math.sin(ang) * r))));
        if (!q) return false;
        if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
      }
      ctx.closePath();
      return true;
    }
    const basis = (n) => {
      const b1 = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      return [b1, cross(n, b1)];
    };
    function mathLabel(x, y, main, subscript, fill, size, align) {
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      const f1 = `italic 600 ${size}px ${SERIF}`, f2 = `italic 500 ${(size * 0.66).toFixed(1)}px ${SERIF}`;
      ctx.font = f1;
      const w1 = ctx.measureText(main).width;
      ctx.font = f2;
      const w2 = ctx.measureText(subscript).width;
      const x0 = align === "left" ? x : align === "right" ? x - (w1 + w2 + 1) : x - (w1 + w2 + 1) / 2;
      ctx.fillStyle = fill;
      ctx.font = f1;
      ctx.fillText(main, x0, y);
      ctx.font = f2;
      ctx.fillText(subscript, x0 + w1 + 1, y + size * 0.3);
      return w1 + w2 + 1;
    }
    function text(x, y, s, fill, font, align) {
      ctx.font = font;
      ctx.textAlign = align || "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = fill;
      ctx.fillText(s, x, y);
      ctx.textAlign = "left";
    }
    function arrow3(P, base, dir, length, rgb, a, dashed) {
      if (a <= 0.01) return;
      const q0 = P(base), q1 = P(add(base, mul(dir, length)));
      if (!q0 || !q1) return;
      ctx.setLineDash(dashed ? [4, 4] : []);
      seg2(q0, q1, css(rgb, a), dashed ? 1.4 : 2.6);
      ctx.setLineDash([]);
      const ang = Math.atan2(q1.y - q0.y, q1.x - q0.x), hs = dashed ? 6 : 8.5;
      ctx.beginPath();
      ctx.moveTo(q1.x + Math.cos(ang) * 2, q1.y + Math.sin(ang) * 2);
      ctx.lineTo(q1.x - Math.cos(ang - 0.45) * hs, q1.y - Math.sin(ang - 0.45) * hs);
      ctx.lineTo(q1.x - Math.cos(ang + 0.45) * hs, q1.y - Math.sin(ang + 0.45) * hs);
      ctx.closePath();
      ctx.fillStyle = css(rgb, a);
      ctx.fill();
    }
    /** Arc around axis n at centre c, starting at direction u, sweeping `ang` (right-handed about n). */
    function arc3(P, c, n, u, radius, ang, rgb, a, w) {
      if (a <= 0.01 || ang <= 0.001) return null;
      const v = cross(n, u);
      ctx.beginPath();
      let last = null, on = false;
      const steps = Math.max(8, Math.ceil(ang * 18));
      for (let i = 0; i <= steps; i++) {
        const ph = (ang * i) / steps;
        const q = P(add(c, mul(add(mul(u, Math.cos(ph)), mul(v, Math.sin(ph))), radius)));
        if (!q) continue;
        if (on) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); on = true; }
        last = q;
      }
      ctx.strokeStyle = css(rgb, a);
      ctx.lineWidth = w;
      ctx.stroke();
      return P(add(c, mul(add(mul(u, Math.cos(ang / 2)), mul(v, Math.sin(ang / 2))), radius * 1.22))) || last;
    }

    // --------------------------------------------------------------- scene layers
    const GX = 30, GZ = 22, X0 = -8, X1 = 8, Z0 = -6.5, Z1 = 5;
    function drawTerrain(t, P, k) {
      const grid = [];
      for (let j = 0; j <= GZ; j++) {
        const z = Z0 + ((Z1 - Z0) * j) / GZ, row = [];
        for (let i = 0; i <= GX; i++) {
          const x = X0 + ((X1 - X0) * i) / GX;
          row.push(P([x, surfY(x, z, t), z]));
        }
        grid.push(row);
      }
      ctx.lineWidth = 1;
      const strokeLine = (pts) => {
        let on = false, zs = 0, cnt = 0;
        ctx.beginPath();
        for (const q of pts) {
          if (!q) { on = false; continue; }
          if (on) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); on = true; }
          zs += q.z;
          cnt++;
        }
        if (!cnt) return;
        const fog = clamp01(1 - (zs / cnt - 5) / 15);
        ctx.strokeStyle = css(C.grid, 0.26 * fog * k);
        ctx.stroke();
      };
      for (const row of grid) strokeLine(row);
      for (let i = 0; i <= GX; i++) strokeLine(grid.map((row) => row[i]));
    }

    function drawDust(t, P) {
      ctx.globalCompositeOperation = "lighter";
      for (const d of S.dust) {
        const pos = [
          d.p[0] + 0.25 * Math.sin(t * d.sp + d.ph),
          d.p[1] + 0.18 * Math.sin(t * d.sp * 0.8 + d.ph * 1.7),
          d.p[2] + 0.25 * Math.cos(t * d.sp * 0.9 + d.ph),
        ];
        const q = P(pos);
        if (!q) continue;
        const a = d.a * (0.6 + 0.4 * Math.sin(t * 1.3 + d.ph * 3));
        dotAt(q.x, q.y, Math.max(0.4, Math.min(2.2, (d.s * q.s) / 60)), css(C.dust, a));
      }
      ctx.globalCompositeOperation = "source-over";
    }

    function drawPins(t, P, nodeP, appear) {
      ctx.setLineDash([2, 4]);
      S.nodes.forEach((n, m) => {
        const a = clamp01(appear[m]) * 0.5, q = nodeP[m];
        if (!q || a <= 0) return;
        const qg = P([n.p[0], surfY(n.p[0], n.p[2], t), n.p[2]]);
        if (!qg) return;
        seg2(q, qg, css(C.muted, 0.35 * a), 1);
        ctx.beginPath();
        ctx.ellipse(qg.x, qg.y, 0.22 * qg.s, 0.08 * qg.s, 0, 0, TAU);
        ctx.strokeStyle = css(C.nodeRing, 0.45 * a);
        ctx.stroke();
      });
      ctx.setLineDash([]);
    }

    function edgeSamples(i, j) {
      const e = S.edges.find((x) => (x.i === i && x.j === j) || (x.i === j && x.j === i));
      return e.i === i ? e.pts : e.pts.slice().reverse();
    }
    function fillTri(P, tri, rgb, a) {
      if (a <= 0.003) return;
      const [i, j, k] = tri;
      const pts = edgeSamples(i, j).concat(edgeSamples(j, k), edgeSamples(k, i));
      ctx.beginPath();
      let on = false;
      for (const p of pts) {
        const q = P(p);
        if (!q) return;
        if (on) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); on = true; }
      }
      ctx.closePath();
      ctx.fillStyle = css(rgb, a);
      ctx.fill();
    }

    function drawEdges(t, P, hl) {
      if (t < 11) return;
      S.edges.forEach((e, idx) => {
        const drawn = t < 13 ? ease(seg(t, 11 + 0.09 * idx, 11.8 + 0.09 * idx)) : 1;
        if (drawn <= 0) return;
        const abc = e.j < 3;
        const base = track(t, [
          [11, 0.34], [21, 0.34], [22, abc ? 0.5 : 0.1], [34.6, abc ? 0.5 : 0.1], [35.6, 0.26],
          [48.4, 0.26], [49.4, 0.07], [58.6, 0.07], [60.4, 0.12], [70.4, 0.12], [71.6, 0.02],
        ]);
        const h = hl[e.key] || 0;
        poly3(P, e.pts, mixc(C.muted, C.cyanHi, h), base + (0.85 - base) * h, 1.1 + 1.2 * h, drawn);
      });
    }

    function drawEdgeLabels(t, P, hl) {
      const out = 1 - smooth(seg(t, 31.2, 32.0));
      if (t < 12.3 || out <= 0.01) return;
      ctx.shadowColor = "rgba(2,6,23,0.9)";
      ctx.shadowBlur = 6;
      for (const [i, j, name, t0, dy] of [[0, 1, "AB", 12.4, 0.12], [1, 2, "BC", 15.5, -0.3], [2, 0, "CA", 28.4, 0.12]]) {
        const vis = out * smooth(seg(t, t0, t0 + 0.6));
        if (vis <= 0.01) continue;
        const q = P(add(S.edgePoint(i, j, 0.5), [0, dy, 0]));
        if (!q) continue;
        const h = hl[i < j ? i + "-" + j : j + "-" + i] || 0;
        mathLabel(q.x, q.y, "R", name, css(mixc(C.muted, C.cyanHi, h), vis * (0.7 + 0.3 * h)), 15 + 2 * h);
      }
      ctx.shadowBlur = 0;
    }

    function drawClouds(t, P) {
      if (t < 2.8) return;
      ctx.globalCompositeOperation = "lighter";
      if (t < 8) {
        const cIn = smooth(seg(t, 2.8, 3.7));
        for (let i = 0; i < S.NP; i++) {
          const a = cIn * (1 - smooth(seg(t, S.lastLaunch[i], S.lastLaunch[i] + 0.4)));
          if (a <= 0) continue;
          const q = P(S.centralPos(i, t));
          if (q) dotAt(q.x, q.y, clampR(0.03 * q.s), css(TINTS[S.XC[i]], 0.9 * a));
        }
        const lv = bell(t, 3.0, 6.4, 0.4);
        const ql = P(add(C0, [0, 0.95, 0]));
        if (ql && lv > 0) {
          ctx.globalCompositeOperation = "source-over";
          text(ql.x, ql.y, Lb.prompts, css(C.muted, 0.9 * lv), `600 12px ${SANS}`);
          ctx.globalCompositeOperation = "lighter";
        }
      }
      const vis = track(t, [[20.8, 1], [22.2, 0.14], [59, 0.14], [60.4, 0.05]]);
      for (let m = 0; m < S.nodes.length; m++) {
        if (m === 0 && t >= 21) continue; // A's cloud becomes the bouquet
        for (let i = 0; i < S.NP; i++) {
          const launch = S.launch(m, i), land = launch + 1.25;
          if (t < launch) continue;
          const target = S.cloudWorld[m][i], tint = TINTS[S.XC[i]];
          let pos = target;
          if (t < land) {
            const u = ease(seg(t, launch, land));
            const src = S.centralPos(i, launch);
            const ctl = add(lerp3(src, target, 0.5), [0, 1.3, 0]);
            pos = bez(src, ctl, target, u);
            for (let k = 1; k <= 3; k++) {
              const uk = u - 0.045 * k;
              if (uk <= 0) break;
              const qk = P(bez(src, ctl, target, uk));
              if (qk) dotAt(qk.x, qk.y, clampR(0.022 * qk.s) * (1 - k * 0.2), css(tint, 0.32 * (1 - k * 0.25)));
            }
          }
          const q = P(pos);
          if (q) dotAt(q.x, q.y, clampR(0.03 * q.s), css(tint, 0.85 * vis));
        }
      }
      ctx.globalCompositeOperation = "source-over";
    }

    function drawTriads(t, P, appear) {
      const vis = bell(t, 7.4, 22.2, 0.8);
      if (vis <= 0) return;
      S.nodes.forEach((n, m) => {
        if (m === 0 && t > 21.6) return;
        const q0 = P(n.p);
        if (!q0) return;
        for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
          const q1 = P(add(n.p, qRot(S.F[m], mul(e, 0.72))));
          seg2(q0, q1, css(C.muted, 0.36 * vis * clamp01(appear[m])), 1);
          if (q1) dotAt(q1.x, q1.y, 1.5, css(C.muted, 0.5 * vis));
        }
      });
    }

    function drawTransportGhost(t, P) {
      if (t < 12.4 || t > 19.8) return;
      let c, q;
      if (t < 15.0) {
        const s = ease(seg(t, 12.6, 15.0));
        c = S.edgePoint(0, 1, s);
        q = qSlerp(S.F[0], S.F[1], s);
      } else if (t < 15.7) {
        c = S.nodes[1].p;
        q = S.F[1];
      } else {
        const s = ease(seg(t, 15.7, 18.1));
        c = S.edgePoint(1, 2, s);
        q = qSlerp(S.F[1], S.F[2], s);
      }
      const a = bell(t, 12.4, 19.8, 0.4);
      const tB = bell(t, 15.0, 16.4, 0.3), tC = bell(t, 18.1, 19.8, 0.3);
      ctx.globalCompositeOperation = "lighter";
      const qc = P(c);
      if (qc) glow(qc.x, qc.y, 0.9 * qc.s, C.cyan, 0.22 * a);
      for (let i = 0; i < S.NP; i++) {
        const pos = add(c, qRot(q, S.cloudLocal[0][i]));
        const qp = P(pos);
        if (!qp) continue;
        if (tB > 0 || tC > 0) seg2(qp, P(S.cloudWorld[tB > 0 ? 1 : 2][i]), css(C.white, 0.55 * Math.max(tB, tC)), 1);
        dotAt(qp.x, qp.y, clampR(0.034 * qp.s), css(mixc(TINTS[S.XC[i]], C.white, 0.35), 0.95 * a));
      }
      ctx.globalCompositeOperation = "source-over";
    }

    function drawNodes(nodeP, appear, emph) {
      ctx.globalCompositeOperation = "lighter";
      S.nodes.forEach((n, m) => {
        const q = nodeP[m], a = Math.max(0, appear[m]) * emph[m];
        if (q && a > 0) glow(q.x, q.y, 0.8 * q.s * Math.max(0, appear[m]), C.indigo, 0.42 * a);
      });
      ctx.globalCompositeOperation = "source-over";
      S.nodes.forEach((n, m) => {
        const q = nodeP[m], ap = Math.max(0, appear[m]), a = clamp01(ap) * emph[m];
        if (!q || a <= 0) return;
        dotAt(q.x, q.y, Math.max(2.2, 0.075 * q.s * ap), css(C.node, a));
        ctx.beginPath();
        ctx.arc(q.x, q.y, Math.max(4, 0.15 * q.s * ap), 0, TAU);
        ctx.strokeStyle = css(C.nodeRing, 0.65 * a);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      });
    }

    function drawNodeLabels(t, nodeP, appear, emph) {
      const hideA = track(t, [[31.6, 0], [32.4, 1], [35, 1], [36, 0]]);
      const close = track(t, [[48.6, 0], [49.4, 1], [58.4, 1], [59.4, 0], [70.8, 0], [71.8, 1]]);
      const lift = track(t, [[4.5, 0.3], [6.5, 0.86], [34.6, 0.86], [35.6, 0.3], [59.6, 0.3], [60.8, 0.74]]);
      ctx.shadowColor = "rgba(2,6,23,0.95)";
      ctx.shadowBlur = 7;
      S.nodes.forEach((n, m) => {
        const q = nodeP[m];
        const a = clamp01(appear[m]) * emph[m] * (1 - close) * (m === 0 ? 1 - hideA : 1);
        if (!q || a <= 0.02) return;
        const y = q.y + Math.max(17, lift * q.s + 12);
        const fl = `italic 700 14px ${SERIF}`, fn = `600 11.5px ${SANS}`;
        ctx.font = fl;
        const lw = ctx.measureText(n.key).width;
        ctx.font = fn;
        const name = TX.models[m] || n.name;
        const nw = ctx.measureText(name).width;
        const x0 = q.x - (lw + 6 + nw) / 2;
        text(x0, y, n.key, css(C.white, a), fl, "left");
        text(x0 + lw + 6, y, name, css(C.muted, a), fn, "left");
      });
      ctx.shadowBlur = 0;
    }

    function bouquetPose(t) {
      const N = S.nodes, F = S.F;
      if (t < 22.6) return { c: N[0].p, q: F[0] };
      if (t < 25.3) { const s = ease(seg(t, 22.6, 25.3)); return { c: S.edgePoint(0, 1, s), q: qSlerp(F[0], F[1], s) }; }
      if (t < 25.6) return { c: N[1].p, q: F[1] };
      if (t < 28.3) { const s = ease(seg(t, 25.6, 28.3)); return { c: S.edgePoint(1, 2, s), q: qSlerp(F[1], F[2], s) }; }
      if (t < 28.6) return { c: N[2].p, q: F[2] };
      if (t < 31.3) { const s = ease(seg(t, 28.6, 31.3)); return { c: S.edgePoint(2, 0, s), q: qSlerp(F[2], S.FAh, s) }; }
      return { c: N[0].p, q: S.FAh };
    }

    function drawGhostBouquet(P, center, q, a) {
      if (a <= 0.01) return;
      for (let i = 0; i < S.U.length; i++) {
        const qp = P(add(center, mul(qRot(q, S.U[i]), RB)));
        if (qp) dotAt(qp.x, qp.y, clampR(0.022 * qp.s), css(C.muted, a));
      }
    }

    function drawBouquet(t, P) {
      if (t < 21 || t > 36.4) return;
      const A = S.A, FA = S.F[0];
      const pose = bouquetPose(t);
      const morph = ease(seg(t, 21.0, 22.4));
      const colorize = smooth(seg(t, 31.5, 33.0));
      const flat = ease(seg(t, 35.0, 36.0));
      const fadeOut = 1 - smooth(seg(t, 35.9, 36.3));
      const diskR = GD * 2 * Math.sin(S.theta / 2);

      ctx.globalCompositeOperation = "lighter";
      drawGhostBouquet(P, A, FA, 0.3 * track(t, [[22.3, 0], [22.7, 1], [35.0, 1], [35.6, 0]]));
      drawGhostBouquet(P, S.nodes[1].p, S.F[1], 0.24 * bell(t, 22.8, 26.0, 0.4));
      drawGhostBouquet(P, S.nodes[2].p, S.F[2], 0.24 * bell(t, 25.8, 29.0, 0.4));

      // tethers from where each direction started to where it came back
      const grow = ease(seg(t, 31.5, 32.8));
      const ta = track(t, [[31.4, 0], [31.6, 1], [34.8, 1], [35.3, 0]]);
      if (ta > 0.01) {
        for (let i = 0; i < S.U.length; i += 1) {
          const from = add(A, mul(qRot(FA, S.U[i]), RB));
          const to = add(A, mul(qRot(S.FAh, S.U[i]), RB));
          const d = S.DISP[i];
          seg2(P(from), P(lerp3(from, to, grow)), css(dispColor(d), ta * (0.15 + 0.6 * d)), 1);
        }
      }

      const qc = P(pose.c);
      if (qc && fadeOut > 0) {
        glow(qc.x, qc.y, RB * 1.4 * qc.s, C.indigo, 0.18 * morph * fadeOut * (1 - flat));
        ctx.globalCompositeOperation = "source-over";
        ctx.beginPath();
        ctx.arc(qc.x, qc.y, RB * qc.s, 0, TAU);
        ctx.strokeStyle = css(C.muted, 0.14 * morph * (1 - flat));
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalCompositeOperation = "lighter";
      }
      for (let i = 0; i < S.U.length; i++) {
        const ret = add(pose.c, mul(qRot(pose.q, S.U[i]), RB));
        let pos = ret, col = C.ink;
        if (morph < 1) {
          if (i < S.NP) {
            pos = lerp3(add(A, qRot(FA, S.cloudLocal[0][i])), ret, morph);
            col = mixc(TINTS[S.XC[i]], C.ink, morph);
          } else {
            pos = add(pose.c, mul(sub(ret, pose.c), morph));
          }
        }
        if (colorize > 0) col = mixc(C.ink, dispColor(S.DISP[i]), colorize);
        if (flat > 0) pos = lerp3(pos, add(A, qRot(FA, mul(perp(S.U[i], S.nL), diskR))), flat);
        if (i % 7 === 0 && qc && flat < 0.5) seg2(qc, P(pos), css(col, 0.1 * morph * (1 - 2 * flat)), 1);
        const q = P(pos);
        if (!q) continue;
        const aa = (i < S.NP ? 1 : morph) * fadeOut * (1 - 0.35 * track(t, [[32.2, 0], [32.9, 1], [34.9, 1], [35.4, 0]]));
        dotAt(q.x, q.y, clampR(0.03 * q.s), css(col, 0.9 * aa));
      }
      ctx.globalCompositeOperation = "source-over";
    }

    function drawHolonomyMarks(t, P) {
      const av = track(t, [[32.2, 0], [32.9, 1], [34.9, 1], [35.4, 0]]);
      if (av <= 0.01) return;
      const A = S.A, FA = S.F[0];
      const nW = qRot(FA, S.nL), uW = qRot(FA, S.u0L);
      const qa = P(add(A, mul(nW, RB * 1.5))), qb = P(add(A, mul(nW, -RB * 1.5)));
      ctx.setLineDash([5, 4]);
      seg2(qa, qb, css(C.cyan, 0.95 * av), 2);
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = "lighter";
      if (qa) glow(qa.x, qa.y, 14, C.cyan, 0.8 * av);
      ctx.globalCompositeOperation = "source-over";
      ctx.shadowColor = "rgba(2,6,23,0.95)";
      ctx.shadowBlur = 6;
      if (qa) text(qa.x + 12, qa.y - 4, Lb.axis_home, css(C.cyan, av), `600 12.5px ${SANS}`, "left");
      // the twist of a direction across the axis
      const sweep = S.theta * ease(seg(t, 32.6, 33.6));
      const R = RB * 1.25;
      arrow3(P, A, uW, R, C.orangeHi, 0.7 * av, true);
      arrow3(P, A, qRot(S.FAh, S.u0L), R, C.orange, av, false);
      arc3(P, A, nW, uW, R * 0.82, sweep, C.bg, 0.75 * av, 7);
      const lab = arc3(P, A, nW, uW, R * 0.82, sweep, C.orange, 0.95 * av, 3);
      if (lab && sweep > 0.3) text(lab.x, lab.y + 7, "θ", css(C.orangeHi, av), `italic 700 22px ${SERIF}`);
      ctx.shadowBlur = 0;
    }

    function drawDisk(P, c, n, r, a) {
      if (a <= 0.01 || r <= 0.002) return;
      const [b1, b2] = basis(n);
      if (circle3(P, c, b1, b2, r, 40)) {
        ctx.fillStyle = css(C.orange, 0.2 * a);
        ctx.fill();
        ctx.strokeStyle = css(C.orangeHi, 0.9 * a);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (circle3(P, c, b1, b2, r * 0.55, 28)) {
        ctx.strokeStyle = css(C.orangeHi, 0.35 * a);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      seg2(P(add(c, mul(n, r * 0.5))), P(add(c, mul(n, -r * 0.5))), css(C.cyan, 0.95 * a), 1.8);
    }

    function act4Flashes(t) {
      const out = [];
      for (let k = 1; k < S.tris.length; k++) {
        const L = S.tris[k].launch, fl = bell(t, L - 0.75, L + 0.45, 0.22);
        if (fl > 0) out.push({ k, fl });
      }
      return out;
    }

    function drawGlyphs(t, P, flashes) {
      if (t < 35.8 || t > 46) return;
      ctx.globalCompositeOperation = "lighter";
      for (const { k } of flashes) {
        const L = S.tris[k].launch, c = seg(t, L - 0.75, L - 0.05);
        if (c <= 0 || c >= 1) continue;
        const [a, b, d] = S.tris[k].nodes, order = [a, b, d, a];
        for (let j = 0; j < 6; j++) {
          const cj = c - j * 0.025;
          if (cj < 0) break;
          const lf = cj * 3, leg = Math.min(2, Math.floor(lf));
          const q = P(S.edgePoint(order[leg], order[leg + 1], lf - leg));
          if (q) glow(q.x, q.y, (0.34 - j * 0.045) * q.s, C.orangeHi, 0.85 - j * 0.13);
        }
      }
      ctx.globalCompositeOperation = "source-over";
      S.tris.forEach((tri, k) => {
        if (t < tri.pop0 || t > tri.flight1 + 0.35) return;
        const pop = k === 0 ? smooth(seg(t, 35.85, 36.25)) : outBack(seg(t, tri.pop0, tri.pop0 + 0.3));
        const fu = ease(seg(t, tri.flight0, tri.flight1));
        const ctl = add(lerp3(tri.start, S.ACC, 0.5), [0, 1.1, 0]);
        const center = fu > 0 ? bez(tri.start, ctl, S.ACC, fu) : tri.start;
        const merge = smooth(seg(t, tri.flight1 - 0.05, tri.flight1 + 0.3));
        drawDisk(P, center, tri.nW, GD * tri.mag * Math.max(0, pop) * (1 - 0.5 * merge), clamp01(pop) * (1 - merge));
      });
    }

    function drawAccumulator(t, P) {
      if (t < 36.9 || t > 59.8) return null;
      const M = S.accum(t);
      const eig = symEig3(M);
      const r = eig.values.map((l) => S.G * Math.sqrt(Math.max(0, l)) + 0.012);
      const e = eig.vectors;
      if (dot(e[0], S.pW) < 0) e[0] = mul(e[0], -1);
      const out = { M, eig, r };
      const vis = track(t, [[36.9, 0], [37.3, 1], [58.4, 1], [59.6, 0]]);
      const c = S.ACC, qc = P(c);
      if (!qc || vis <= 0.01) return out;
      const split = smooth(seg(t, 49.0, 50.4));

      // silhouette: the projected ellipse spanned by the three principal semi-axes
      let a11 = 0, a12 = 0, a22 = 0;
      for (let i = 0; i < 3; i++) {
        const q = P(add(c, mul(e[i], r[i])));
        if (!q) continue;
        const x = q.x - qc.x, y = q.y - qc.y;
        a11 += x * x; a12 += x * y; a22 += y * y;
      }
      const tr = (a11 + a22) / 2, dd = Math.sqrt(((a11 - a22) / 2) ** 2 + a12 * a12);
      const s1 = Math.sqrt(tr + dd), s2 = Math.sqrt(Math.max(0, tr - dd)), ang = 0.5 * Math.atan2(2 * a12, a11 - a22);
      const grd = ctx.createRadialGradient(qc.x, qc.y, 0, qc.x, qc.y, Math.max(1, s1));
      grd.addColorStop(0, css(C.orangeHi, 0.3 * vis * (1 - 0.5 * split)));
      grd.addColorStop(1, css(C.orange, 0.05 * vis));
      ctx.beginPath();
      ctx.ellipse(qc.x, qc.y, Math.max(0.5, s1), Math.max(0.5, s2), ang, 0, TAU);
      ctx.fillStyle = grd;
      ctx.fill();

      const ell = (i, j, a, fill) => {
        if (!circle3(P, c, mul(e[i], r[i]), mul(e[j], r[j]), 1, 48)) return;
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = css(C.orangeHi, a);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      };
      ell(0, 1, 0.4 * vis * (1 - 0.6 * split));
      ell(0, 2, 0.4 * vis * (1 - 0.6 * split));
      ell(1, 2, 0.8 * vis, split > 0 ? css(C.orange, 0.22 * split * vis) : null);

      ctx.globalCompositeOperation = "lighter";
      glow(qc.x, qc.y, s1 * 1.3, C.orange, 0.12 * vis);
      ctx.globalCompositeOperation = "source-over";

      const lv = vis * track(t, [[37.2, 0], [37.8, 1], [48.6, 1], [49.4, 0]]);
      if (lv > 0.01) {
        ctx.shadowColor = "rgba(2,6,23,0.95)";
        ctx.shadowBlur = 6;
        const lx = qc.x + Math.max(s1, 18) + 16;
        mathLabel(lx, qc.y - 2, "L", "hol", css(C.white, lv), 20, "left");
        const arrived = S.tris.filter((x) => t >= x.flight1).length;
        text(lx, qc.y + 18, TX.fmt("loops_summed", { n: arrived, total: S.tris.length }), css(C.muted, 0.9 * lv), `600 11.5px ${SANS}`, "left");
        ctx.shadowBlur = 0;
      }
      return out;
    }

    function drawDecomposition(t, P, cam, acc) {
      if (!acc || t < 48.8) return;
      const g = ease(seg(t, 49.0, 50.4));
      const fade = track(t, [[58.4, 1], [59.4, 0]]);
      const e0 = acc.eig.vectors[0], c = S.ACC;
      const AX = 1.3 * g;
      const qa = P(add(c, mul(e0, AX))), qb = P(add(c, mul(e0, -AX)));
      seg2(qa, qb, css(C.cyan, 0.18 * fade), 7);
      seg2(qa, qb, css(C.cyan, 0.95 * fade), 2.6);
      ctx.globalCompositeOperation = "lighter";
      if (qa) glow(qa.x, qa.y, 16, C.cyan, 0.9 * fade * g);
      if (qb) glow(qb.x, qb.y, 12, C.cyan, 0.6 * fade * g);
      ctx.globalCompositeOperation = "source-over";

      const [b1, b2] = [acc.eig.vectors[1], acc.eig.vectors[2]];
      ctx.setLineDash([5, 5]);
      if (circle3(P, c, b1, b2, 1.1 * g, 64)) {
        ctx.fillStyle = css(C.orange, 0.07 * g * fade);
        ctx.fill();
        ctx.strokeStyle = css(C.orange, 0.6 * g * fade);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // the bouquet again, coloured by how much the loops move each direction (Rayleigh quotient)
      const bv = bell(t, 50.6, 58.6, 0.7) * fade;
      if (bv > 0.01) {
        const spin = qAxis(e0, 0.4 * (t - 50.6));
        const lmax = acc.eig.values[2];
        ctx.globalCompositeOperation = "lighter";
        for (const u of S.U) {
          const d = qRot(spin, u);
          const rq = dot(d, matVec(acc.M, d)) / lmax;
          const q = P(add(c, mul(d, 1.08)));
          if (q) dotAt(q.x, q.y, clampR(0.026 * q.s), css(mixc(C.cyan, C.orange, smoothstep(0.08, 0.6, rq)), 0.85 * bv));
        }
        ctx.globalCompositeOperation = "source-over";
      }

      const lv = fade * track(t, [[50.0, 0], [50.6, 1], [53.3, 1], [53.9, 0]]);
      if (lv > 0.01) {
        ctx.shadowColor = "rgba(2,6,23,0.95)";
        ctx.shadowBlur = 7;
        if (qa) {
          const w = mathLabel(qa.x + 16, qa.y - 2, "V", "Platonic", css(C.cyan, lv), 19, "left");
          text(qa.x + 16, qa.y + 16, Lb.platonic_hint, css(C.cyanHi, 0.85 * lv), `500 11.5px ${SANS}`, "left");
          void w;
        }
        const side = norm(perp(cam.r, e0));
        const qs = P(add(c, mul(side, 1.12 * g)));
        if (qs) {
          mathLabel(qs.x + 12, qs.y + 22, "V", "curved", css(C.orangeHi, lv), 19, "left");
          text(qs.x + 12, qs.y + 40, Lb.curved_hint, css(C.orangeHi, 0.8 * lv), `500 11.5px ${SANS}`, "left");
        }
        ctx.shadowBlur = 0;
      }
    }

    function drawFlashes(t, P) {
      const ring = (p, t0, rgb, label, lift) => {
        const u = seg(t, t0, t0 + 0.9), lv = bell(t, t0, t0 + 1.8, 0.25);
        if (lv <= 0.01) return;
        const q = P(p);
        if (!q) return;
        if (u > 0 && u < 1) {
          ctx.beginPath();
          ctx.arc(q.x, q.y, (0.15 + 0.75 * ease(u)) * q.s, 0, TAU);
          ctx.strokeStyle = css(rgb, 0.9 * (1 - u));
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.shadowColor = "rgba(2,6,23,0.95)";
        ctx.shadowBlur = 6;
        text(q.x, q.y - lift * q.s - 8, label, css(rgb, lv), `700 12.5px ${SANS}`);
        ctx.shadowBlur = 0;
      };
      const N = S.nodes;
      ring(N[1].p, 15.0, C.cyanHi, Lb.lines_up, 0.75);
      ring(N[2].p, 18.1, C.cyanHi, Lb.lines_up, 0.75);
      ring(N[1].p, 25.3, C.cyanHi, Lb.exact, RB + 0.2);
      ring(N[2].p, 28.3, C.cyanHi, Lb.exact, RB + 0.2);
      ring(N[0].p, 31.3, C.orange, Lb.no_close, RB + 0.2);
    }

    // --------------------------------------------------------------- act 6: the flat core is a consensus
    const CONS_Y0 = 1.25, CONS_YS = 1.85, CONS_TOP = 3.3, DISK_R = 0.62;
    const DISK_N = norm([0, 0.5, 1]), DISK_B1 = [1, 0, 0], DISK_B2 = cross(DISK_N, DISK_B1);
    function drawConsensus(t, P) {
      if (t < 60 || t > 71.4) return;
      const out = 1 - smooth(seg(t, 70.2, 71.2));
      const N = S.nodes, PATH = S.PATH, K = S.cons.length;
      const tickW = (m, k) => [N[m].p[0], CONS_Y0 + CONS_YS * S.readP[m][k], N[m].p[2]];
      const diskW = (m, k) => {
        const c = S.readC[m][k];
        return add(N[m].p, add(mul(DISK_B1, c[0] * DISK_R), mul(DISK_B2, c[1] * DISK_R)));
      };

      // V_curved readings: one disk per model, threads between the same prompt tangle
      const dv = out * smooth(seg(t, 64.6, 65.4));
      if (dv > 0.01) {
        for (const m of PATH) {
          if (circle3(P, N[m].p, DISK_B1, DISK_B2, DISK_R, 40)) {
            ctx.fillStyle = css(C.orange, 0.08 * dv);
            ctx.fill();
            ctx.strokeStyle = css(C.orangeHi, 0.5 * dv);
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
        }
        for (let sg = 0; sg < PATH.length - 1; sg++) {
          const f = ease(seg(t, 65.6 + 0.35 * sg, 66.4 + 0.35 * sg));
          if (f <= 0) continue;
          for (let k = 0; k < K; k++) {
            const pa = diskW(PATH[sg], k), pb = diskW(PATH[sg + 1], k);
            seg2(P(pa), P(lerp3(pa, pb, f)), css(mixc(TINTS[S.cons[k].cl], C.orange, 0.55), 0.42 * dv), 1);
          }
        }
        ctx.globalCompositeOperation = "lighter";
        for (const m of PATH) {
          for (let k = 0; k < K; k++) {
            const q = P(diskW(m, k)), kv = dv * smooth(seg(t, 64.9 + 0.05 * k, 65.4 + 0.05 * k));
            if (q) dotAt(q.x, q.y, clampR(0.035 * q.s), css(TINTS[S.cons[k].cl], 0.95 * kv));
          }
        }
        ctx.globalCompositeOperation = "source-over";
      }

      // V_Platonic readings: one ruler per model, each prompt a tick at its reading
      PATH.forEach((m, idx) => {
        const rise = out * ease(seg(t, 60.4 + 0.15 * idx, 61.6 + 0.15 * idx));
        if (rise <= 0) return;
        const p = N[m].p, q0 = P(p), q1 = P([p[0], lerp(p[1], CONS_TOP, rise), p[2]]);
        seg2(q0, q1, css(C.cyan, 0.2 * out), 5);
        seg2(q0, q1, css(C.cyan, 0.85 * out), 1.6);
        ctx.globalCompositeOperation = "lighter";
        if (q1) glow(q1.x, q1.y, 12, C.cyan, 0.7 * rise);
        ctx.globalCompositeOperation = "source-over";
      });
      // the same prompt sits at the same height in every model, so the threads run level
      for (let sg = 0; sg < PATH.length - 1; sg++) {
        const f = ease(seg(t, 62.6 + 0.35 * sg, 63.4 + 0.35 * sg));
        if (f <= 0) continue;
        for (let k = 0; k < K; k++) {
          const pa = tickW(PATH[sg], k), pb = tickW(PATH[sg + 1], k);
          seg2(P(pa), P(lerp3(pa, pb, f)), css(mixc(TINTS[S.cons[k].cl], C.cyan, 0.45), 0.55 * out), 1.1);
        }
      }
      for (const m of PATH) {
        for (let k = 0; k < K; k++) {
          const kv = out * smooth(seg(t, 61.4 + 0.07 * k, 61.9 + 0.07 * k));
          const q = P(tickW(m, k));
          if (!q || kv <= 0.01) continue;
          seg2({ x: q.x - 7, y: q.y }, { x: q.x + 7, y: q.y }, css(TINTS[S.cons[k].cl], kv), 2.2);
        }
      }

      ctx.shadowColor = "rgba(2,6,23,0.95)";
      ctx.shadowBlur = 7;
      const lv1 = out * smooth(seg(t, 63.4, 64.0));
      const qa = P([N[0].p[0], CONS_TOP, N[0].p[2]]);
      if (qa && lv1 > 0.01) {
        mathLabel(qa.x + 14, qa.y + 4, "V", "Platonic", css(C.cyan, lv1), 18, "left");
        text(qa.x + 14, qa.y + 22, Lb.consensus_hint, css(C.cyanHi, 0.9 * lv1), `500 11.5px ${SANS}`, "left");
      }
      const lv2 = out * smooth(seg(t, 66.6, 67.2));
      const qd = P(add(N[0].p, mul(DISK_B1, DISK_R + 0.1)));
      if (qd && lv2 > 0.01) {
        mathLabel(qd.x + 8, qd.y + 4, "V", "curved", css(C.orangeHi, lv2), 18, "left");
        text(qd.x + 8, qd.y + 22, Lb.disagree_hint, css(C.orangeHi, 0.85 * lv2), `500 11.5px ${SANS}`, "left");
      }
      ctx.shadowBlur = 0;
    }

    // --------------------------------------------------------------- act 7: inside V_curved
    // The toy shows the mechanism; the measured proportions come from opts.ladder (drawLadderPanel).
    const LADDER = { rot: [74.4, 75.8], gl: [75.8, 79.2], rbf: [79.2, 82.4], priv: [82.4, 85.6] };
    function drawCurvedStage(t, P) {
      const st = smooth(seg(t, 71.8, 72.8));
      if (st <= 0.01) return;
      const c = S.ACC, ex = S.facePlane[0], ey = S.facePlane[1];
      const Q = (v) => P(add(c, add(mul(ex, v[0]), mul(ey, v[1]))));
      const RING = 1.2;

      // the curved plane, seen face-on
      ctx.setLineDash([5, 5]);
      if (circle3(P, c, ex, ey, RING, 80)) {
        ctx.fillStyle = css(C.orange, 0.05 * st);
        ctx.fill();
        ctx.strokeStyle = css(C.orange, 0.55 * st);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.shadowColor = "rgba(2,6,23,0.95)";
      ctx.shadowBlur = 6;
      const qr = Q([-RING * 0.74, RING * 0.74]);
      if (qr) mathLabel(qr.x - 4, qr.y - 4, "V", "curved", css(C.orangeHi, 0.9 * st), 18, "right");

      // V_Platonic points straight at the viewer: a single bright point
      const qc = P(c);
      ctx.globalCompositeOperation = "lighter";
      if (qc) glow(qc.x, qc.y, 18, C.cyan, 0.9 * st);
      ctx.globalCompositeOperation = "source-over";
      if (qc) dotAt(qc.x, qc.y, 3.2, css(C.cyanHi, st));
      const lc = bell(t, 72.6, 76.0, 0.4);
      if (qc && lc > 0.01) {
        mathLabel(qc.x + 12, qc.y - 9, "V", "Platonic", css(C.cyan, lc), 14, "left");
        text(qc.x + 12, qc.y + 8, Lb.endon_hint, css(C.cyanHi, 0.85 * lc), `500 10.5px ${SANS}`, "left");
      }

      const aA = st * smooth(seg(t, 72.8, 73.8));
      const aB = st * smooth(seg(t, 74.0, 75.0));
      const aT = st * smooth(seg(t, 74.6, 75.2));
      const m1 = ease(seg(t, 75.8, 78.2)), m2 = ease(seg(t, 79.2, 81.6)), pv = smooth(seg(t, 82.4, 83.2));
      const L = S.lat;
      const qA = L.map((x) => Q(x.g));
      const qB = L.map((x) => Q(lerp2(lerp2(x.p0, x.p1, m1), x.p2, m2)));
      const id = (i, j) => i * 6 + j;
      const lattice = (qs, rgb, a, w) => {
        if (a <= 0.01) return;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 6; j++) {
            const q = qs[id(i, j)];
            if (!q) continue;
            for (const nb of [i < 5 ? qs[id(i + 1, j)] : null, j < 5 ? qs[id(i, j + 1)] : null]) {
              if (!nb) continue;
              ctx.moveTo(q.x, q.y);
              ctx.lineTo(nb.x, nb.y);
            }
          }
        }
        ctx.strokeStyle = css(rgb, a);
        ctx.lineWidth = w;
        ctx.stroke();
      };
      ctx.shadowBlur = 0;
      lattice(qA, C.orange, 0.32 * aA, 1);
      lattice(qB, C.violet, 0.5 * aB, 1.2);
      if (aT > 0.01) {
        for (let k = 0; k < L.length; k++) seg2(qB[k], qA[k], css(mixc(C.white, C.rose, pv), aT * (0.35 + 0.5 * pv)), 1 + 0.8 * pv);
      }
      const pulse = (rgb, a, size) => {
        if (a <= 0.01) return;
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < qB.length; k++) if (qB[k]) glow(qB[k].x, qB[k].y, size, rgb, a * (0.75 + 0.25 * Math.sin(t * 6 + k)));
        ctx.globalCompositeOperation = "source-over";
      };
      pulse(C.amber, 0.5 * aB * bell(t, LADDER.gl[0], LADDER.gl[1] - 0.6, 0.4), 12);
      pulse(C.green, 0.5 * aB * bell(t, LADDER.rbf[0], LADDER.rbf[1] - 0.6, 0.4), 12);
      pulse(C.rose, 0.42 * aB * pv, 9);
      for (const q of qA) if (q) dotAt(q.x, q.y, 3, css(C.orangeHi, 0.95 * aA));
      for (const q of qB) if (q) dotAt(q.x, q.y, 3, css(C.violet, 0.95 * aB));

      ctx.shadowColor = "rgba(2,6,23,0.95)";
      ctx.shadowBlur = 6;
      const la = qA[id(5, 5)], lb = qB[id(5, 0)];
      if (la && aA > 0.01) text(la.x + 10, la.y - 8, "A", css(C.orangeHi, aA), `italic 700 16px ${SERIF}`, "left");
      if (lb && aB > 0.01) text(lb.x + 10, lb.y + 16, "B", css(C.violet, aB), `italic 700 16px ${SERIF}`, "left");
      ctx.shadowBlur = 0;
    }

    function drawLadderPanel(t) {
      if (!ladder) return;
      const vis = smooth(seg(t, 74.2, 74.9));
      if (vis <= 0.01) return;
      const x0 = 560 + 50 * (1 - ease(seg(t, 74.2, 74.9))), y0 = 100, w = 372, h = 330;
      const cv = ladder.curved, pl = ladder.platonic;
      ctx.globalAlpha = vis;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 12); else ctx.rect(x0, y0, w, h);
      ctx.fillStyle = "rgba(10,16,32,0.9)";
      ctx.fill();
      ctx.strokeStyle = "rgba(51,65,85,0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();
      text(x0 + 18, y0 + 25, Lb.ladder_kicker, css(C.cyan, 1), `700 10.5px ${SANS}`, "left");
      text(x0 + 18, y0 + 44, Lb.ladder_title, css(C.ink, 1), `600 12px ${SANS}`, "left");

      const rows = [
        [...TX.rung("rung_rotation"), cv.rot, C.cyan, LADDER.rot, "shared"],
        [...TX.rung("rung_stretch"), cv.gl, C.amber, LADDER.gl, "shared"],
        [...TX.rung("rung_bend"), cv.rbf, C.green, LADDER.rbf, "shared"],
        [...TX.rung("rung_private"), cv.priv, C.rose, LADDER.priv, "private"],
      ];
      // stacked bar, filled rung by rung
      const bx = x0 + 18, bw = w - 36, by = y0 + 58, bh = 22;
      const bar = (y, hh, parts, fill) => {
        ctx.fillStyle = "rgba(30,41,59,0.9)";
        ctx.fillRect(bx, y, bw, hh);
        let x = bx;
        parts.forEach(([v, rgb], i) => {
          const ww = (bw * v * fill[i]) / 100;
          if (ww > 0.2) {
            ctx.fillStyle = css(rgb, 0.92);
            ctx.fillRect(x, y, ww, hh);
          }
          x += (bw * v) / 100;
        });
      };
      const fills = rows.map((r) => ease(seg(t, r[4][0] + 0.2, r[4][0] + 1.8)));
      bar(by, bh, rows.map((r) => [r[2], r[3]]), fills);
      // bracket: what is shared vs private
      const sharedEnd = bx + (bw * (cv.rot + cv.gl + cv.rbf)) / 100;
      const bv = smooth(seg(t, 84.2, 84.8));
      if (bv > 0.01) {
        ctx.strokeStyle = css(C.ink, 0.6 * bv);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, by + bh + 5); ctx.lineTo(bx, by + bh + 9); ctx.lineTo(sharedEnd - 2, by + bh + 9); ctx.lineTo(sharedEnd - 2, by + bh + 5);
        ctx.moveTo(sharedEnd + 2, by + bh + 5); ctx.lineTo(sharedEnd + 2, by + bh + 9); ctx.lineTo(bx + bw, by + bh + 9); ctx.lineTo(bx + bw, by + bh + 5);
        ctx.stroke();
        text((bx + sharedEnd) / 2, by + bh + 22, TX.fmt("shared_total", { pct: Math.round(cv.rot + cv.gl + cv.rbf) }), css(C.ink, bv), `600 11px ${SANS}`);
        text((sharedEnd + bx + bw) / 2, by + bh + 22, TX.fmt("private_total", { pct: Math.round(cv.priv) }), css(C.rose, bv), `600 11px ${SANS}`);
      }

      rows.forEach(([name, sub, v, rgb, win], i) => {
        const y = y0 + 126 + i * 30;
        const started = t >= win[0], active = t >= win[0] && t < win[1];
        const a = started ? (active ? 1 : 0.8) : 0.35;
        if (active) {
          ctx.fillStyle = css(rgb, 0.12);
          ctx.fillRect(x0 + 10, y - 17, w - 20, 26);
        }
        ctx.fillStyle = css(rgb, a);
        ctx.fillRect(x0 + 18, y - 9, 10, 10);
        text(x0 + 36, y, name, css(C.white, a), `600 12.5px ${SANS}`, "left");
        ctx.font = `600 12.5px ${SANS}`;
        const nw = ctx.measureText(name).width;
        text(x0 + 42 + nw, y, sub, css(C.muted, a), `500 10.5px ${SANS}`, "left");
        text(x0 + w - 18, y, started ? `${v.toFixed(0)}%` : "·", css(started ? rgb : C.muted, a), `700 13px ${SANS}`, "right");
      });

      // the flat core, for comparison
      const pv = smooth(seg(t, 85.8, 86.4));
      if (pv > 0.01) {
        ctx.globalAlpha = vis * pv;
        const y = y0 + 262;
        const lw = mathLabel(x0 + 18, y, "V", "Platonic", css(C.cyan, 1), 13, "left");
        text(x0 + 24 + lw, y, Lb.compare_band, css(C.cyan, 1), `600 11.5px ${SANS}`, "left");
        const f = ease(seg(t, 86.0, 87.4));
        bar(y + 8, 12, [[pl.rot, C.cyan], [pl.gl, C.amber], [pl.rbf, C.green], [pl.priv, C.rose]], [f, f, f, f]);
        text(x0 + w - 18, y, TX.fmt("compare_rotation", { pct: Math.round(pl.rot) }), css(C.cyanHi, 1), `600 11px ${SANS}`, "right");
        text(x0 + 18, y0 + h - 14, Lb.ladder_footnote, css(C.muted, 1), `500 10.5px ${SANS}`, "left");
        ctx.globalAlpha = vis;
      }
      ctx.globalAlpha = 1;
    }


    function drawSpectrum(t) {
      if (!spectrum) return;
      const vis = bell(t, 53.6, 58.6, 0.6);
      if (vis <= 0.01) return;
      const ev = spectrum.eigenvalues, nm = spectrum.null_median || null;
      const slide = 1 - ease(seg(t, 53.6, 54.4));
      const x0 = 540 + 60 * slide, y0 = 96, w = 388, h = 300;
      ctx.globalAlpha = vis;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x0, y0, w, h, 12) : ctx.rect(x0, y0, w, h);
      ctx.fillStyle = "rgba(10,16,32,0.9)";
      ctx.fill();
      ctx.strokeStyle = "rgba(51,65,85,0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();
      text(x0 + 18, y0 + 26, Lb.spectrum_kicker, css(C.cyan, 1), `700 10.5px ${SANS}`, "left");
      text(x0 + 18, y0 + 45, Lb.spectrum_models, css(C.ink, 1), `600 12px ${SANS}`, "left");

      const px = x0 + 46, py = y0 + 64, pw = w - 64, ph = h - 122;
      const LO = -6, HI = 3;
      const yOf = (v) => py + ph - ((Math.log10(Math.max(v, Math.pow(10, LO))) - LO) / (HI - LO)) * ph;
      for (const [e, lab] of [[-6, "10⁻⁶"], [-4, "10⁻⁴"], [-2, "10⁻²"], [0, "1"], [2, "10²"]]) {
        const y = yOf(Math.pow(10, e));
        seg2({ x: px, y }, { x: px + pw, y }, "rgba(51,65,85,0.55)", 1);
        text(px - 8, y + 4, lab, css(C.muted, 1), `500 10.5px ${SANS}`, "right");
      }
      const n = ev.length, bw = pw / n;
      const thrOn = smooth(seg(t, 55.5, 56.0));
      for (let i = 0; i < n; i++) {
        const gI = ease(seg(t, 54.1 + i * 0.022, 54.5 + i * 0.022));
        if (gI <= 0) continue;
        const yTop = lerp(py + ph, yOf(ev[i]), gI);
        const rc = smooth(seg(t, 55.9 + i * 0.012, 56.2 + i * 0.012));
        const target = ev[i] <= 0.1 ? C.cyan : C.orange;
        ctx.fillStyle = css(mixc(C.faint, target, rc), 0.95);
        ctx.fillRect(px + i * bw + 0.6, yTop, Math.max(1, bw - 1.2), py + ph - yTop);
      }
      if (nm) {
        const nv = smooth(seg(t, 55.0, 55.6));
        if (nv > 0.01) {
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const x = px + (i + 0.5) * bw, y = yOf(nm[i]);
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
          ctx.strokeStyle = css(C.ink, 0.75 * nv);
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.setLineDash([]);
          text(px + pw, yOf(nm[n - 1]) - 8, Lb.spectrum_null, css(C.ink, 0.8 * nv), `500 10px ${SANS}`, "right");
        }
      }
      if (thrOn > 0.01) {
        const y = yOf(0.1);
        ctx.setLineDash([6, 4]);
        seg2({ x: px, y }, { x: px + pw * thrOn, y }, css(C.cyanHi, 0.9 * thrOn), 1.3);
        ctx.setLineDash([]);
        text(px + pw * thrOn, y - 6, "λ = 0.1", css(C.cyanHi, thrOn), `600 10.5px ${SANS}`, "right");
      }
      text(px + pw / 2, py + ph + 16, TX.fmt("spectrum_axis", { k: spectrum.eigenvalues.length }), css(C.faint, 1), `500 10px ${SANS}`);
      const sv = smooth(seg(t, 56.6, 57.1));
      if (sv > 0.01) {
        text(x0 + 18, y0 + h - 16, TX.fmt("spectrum_flat", { flat: spectrum.flat }), css(C.cyan, sv), `700 14px ${SANS}`, "left");
        text(x0 + 168, y0 + h - 16, TX.fmt("spectrum_var", { pct: Math.round(spectrum.flat_var * 100) }), css(C.cyanHi, sv), `600 12px ${SANS}`, "left");
        text(x0 + w - 18, y0 + h - 16, TX.fmt("spectrum_nullcount", { null: spectrum.null_flat }), css(C.muted, sv), `600 12px ${SANS}`, "right");
      }
      ctx.globalAlpha = 1;
    }

    // --------------------------------------------------------------- frame
    function render(t) {
      const cam = camAt(S.camKeys, t);
      const P = (p) => project(cam, p);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const nodeP = S.nodes.map((n) => P(n.p));
      const appear = S.nodes.map((_, m) => (t < 11 ? outBack(seg(t, 0.8 + 0.45 * m, 1.5 + 0.45 * m)) : 1));
      const focus = track(t, [[21, 0], [22, 1], [34.6, 1], [35.6, 0]]);
      const close5 = track(t, [[48.5, 0], [49.6, 1], [58.4, 1], [59.6, 0]]);
      const hide7 = track(t, [[71, 0], [72.4, 1]]);
      const emph = S.nodes.map((_, m) => (1 - (m > 2 ? 0.6 : 0) * focus) * (1 - 0.5 * close5) * (1 - 0.97 * hide7));
      const flashes = act4Flashes(t);

      const hl = {};
      const put = (i, j, v) => {
        const key = i < j ? i + "-" + j : j + "-" + i;
        hl[key] = Math.max(hl[key] || 0, v);
      };
      put(0, 1, Math.max(bell(t, 12.5, 15.4, 0.3), bell(t, 22.5, 25.6, 0.3)));
      put(1, 2, Math.max(bell(t, 15.6, 18.5, 0.3), bell(t, 25.5, 28.6, 0.3)));
      put(2, 0, bell(t, 28.5, 31.6, 0.3));
      for (const { k, fl } of flashes) {
        const [a, b, c] = S.tris[k].nodes;
        put(a, b, fl); put(b, c, fl); put(c, a, fl);
      }

      drawTerrain(t, P, 1 - 0.65 * hide7);
      drawDust(t, P);
      drawPins(t, P, nodeP, appear);
      for (const { k, fl } of flashes) fillTri(P, S.tris[k].nodes, C.orange, 0.1 * fl);
      drawEdges(t, P, hl);
      drawEdgeLabels(t, P, hl);
      drawClouds(t, P);
      drawTriads(t, P, appear);
      drawTransportGhost(t, P);
      drawNodes(nodeP, appear, emph);
      drawBouquet(t, P);
      drawHolonomyMarks(t, P);
      drawGlyphs(t, P, flashes);
      const acc = drawAccumulator(t, P);
      drawDecomposition(t, P, cam, acc);
      drawConsensus(t, P);
      drawCurvedStage(t, P);
      drawFlashes(t, P);
      drawNodeLabels(t, nodeP, appear, emph);
      drawSpectrum(t);
      drawLadderPanel(t);

      const fade = Math.max(1 - smooth(seg(t, 0, 1.2)), smooth(seg(t, TOTAL - 0.6, TOTAL)));
      if (fade > 0.002) {
        ctx.globalAlpha = fade;
        ctx.fillStyle = css(C.bg, 1);
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    // --------------------------------------------------------------- overlay
    const shown = { act: -1, cap: -1, f: -1, katex: false };
    const texCache = {};
    const restart = (el) => {
      el.classList.remove("ha-in");
      void el.offsetWidth;
      el.classList.add("ha-in");
    };
    const lastIdx = (list, t) => {
      let k = 0;
      for (let i = 0; i < list.length; i++) if (t >= list[i][0]) k = i;
      return k;
    };
    const actAt = (t) => {
      for (let i = 0; i < ACTS.length; i++) if (t < ACTS[i].t1) return i;
      return ACTS.length - 1;
    };
    function updateOverlay(t) {
      const ai = actAt(t);
      if (ai !== shown.act) {
        elKicker.textContent = ACTS[ai].kicker;
        elTitle.innerHTML = ACTS[ai].title;
        chaps.forEach((c, i) => c.classList.toggle("active", i === ai));
        restart(elHead);
        shown.act = ai;
      }
      const ci = lastIdx(CAPTIONS, t);
      if (ci !== shown.cap) {
        elCaption.innerHTML = CAPTIONS[ci][1];
        restart(elCaption);
        shown.cap = ci;
      }
      const fi = lastIdx(FORMULAS, t), hasK = !!(global.katex && global.katex.renderToString);
      if (fi !== shown.f || hasK !== shown.katex) {
        if (hasK) {
          const tex = FORMULAS[fi][1];
          if (!texCache[tex]) texCache[tex] = global.katex.renderToString(tex, { throwOnError: false, displayMode: false });
          elFormula.innerHTML = texCache[tex];
        } else {
          elFormula.textContent = FORMULAS[fi][2];
        }
        if (fi !== shown.f) restart(elFormula);
        shown.f = fi;
        shown.katex = hasK;
      }
      fills.forEach((f, i) => (f.style.width = (100 * seg(t, ACTS[i].t0, ACTS[i].t1)).toFixed(2) + "%"));
      bar.setAttribute("aria-valuenow", t.toFixed(1));
    }

    // --------------------------------------------------------------- playback
    const reduce = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    let t = opts.t != null ? ((+opts.t % TOTAL) + TOTAL) % TOTAL : reduce ? KEYFRAMES[0] : 0;
    let playing = opts.autoplay !== false && !reduce;
    let inView = true, raf = 0, last = 0, dirty = true;
    const katexDeadline = performance.now() + 15000;

    function frame(now) {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (playing) {
        t += dt / SLOW;
        if (t >= TOTAL) t -= TOTAL;
        dirty = true;
      }
      if (dirty) {
        render(t);
        dirty = false;
      }
      updateOverlay(t);
      const waitingForKatex = !global.katex && now < katexDeadline;
      if (inView && !document.hidden && (playing || waitingForKatex)) raf = requestAnimationFrame(frame);
      else last = 0;
    }
    function kick() {
      if (!raf && inView && !document.hidden) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    }
    function seek(nt) {
      t = ((nt % TOTAL) + TOTAL) % TOTAL;
      dirty = true;
      kick();
    }
    function setPlaying(p) {
      playing = p;
      btn.innerHTML = p ? ICON_PAUSE : ICON_PLAY;
      btn.setAttribute("aria-label", p ? "Pause animation" : "Play animation");
      kick();
    }
    setPlaying(playing);

    btn.addEventListener("click", () => setPlaying(!playing));

    function tFromX(clientX) {
      for (let i = 0; i < chaps.length; i++) {
        const r = chaps[i].getBoundingClientRect();
        if (clientX <= r.right + 2.5 || i === chaps.length - 1) {
          const a = ACTS[i];
          return a.t0 + (a.t1 - a.t0) * clamp01((clientX - r.left) / r.width);
        }
      }
      return 0;
    }
    let dragging = false, wasPlaying = false;
    bar.addEventListener("pointerdown", (e) => {
      const lbl = e.target.closest(".ha-lbl");
      if (lbl) {
        const i = +lbl.parentElement.dataset.i;
        seek(reduce ? KEYFRAMES[i] : ACTS[i].t0 + 0.001);
        return;
      }
      dragging = true;
      wasPlaying = playing;
      playing = false;
      bar.setPointerCapture(e.pointerId);
      seek(tFromX(e.clientX));
    });
    bar.addEventListener("pointermove", (e) => { if (dragging) seek(tFromX(e.clientX)); });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      setPlaying(wasPlaying);
    };
    bar.addEventListener("pointerup", endDrag);
    bar.addEventListener("pointercancel", endDrag);
    bar.addEventListener("keydown", (e) => {
      const ai = actAt(t);
      if (e.key === "ArrowRight") seek(ACTS[(ai + 1) % ACTS.length].t0 + 0.001);
      else if (e.key === "ArrowLeft") seek(t - ACTS[ai].t0 > 1.2 ? ACTS[ai].t0 + 0.001 : ACTS[(ai + ACTS.length - 1) % ACTS.length].t0 + 0.001);
      else if (e.key === " " || e.key === "Enter") setPlaying(!playing);
      else return;
      e.preventDefault();
    });

    function resize() {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(((rect.width * 9) / 16) * dpr));
      scale = canvas.width / W;
      dirty = true;
      kick();
    }
    if (global.ResizeObserver) new ResizeObserver(resize).observe(stage);
    else global.addEventListener("resize", resize);
    resize();

    if (global.IntersectionObserver) {
      new IntersectionObserver((entries) => {
        inView = entries[entries.length - 1].isIntersecting;
        kick();
      }, { threshold: 0.05 }).observe(root);
    }
    document.addEventListener("visibilitychange", kick);

    return {
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      seek,
      get time() { return t; },
      duration: TOTAL * SLOW,
    };
  }

  global.PlatoHero = { mount, duration: TOTAL * SLOW };
})(window);
