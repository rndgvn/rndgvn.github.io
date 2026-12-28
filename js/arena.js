/*
  The page of the arena (arena.html). The game is js/duel/: this file loads it, shows what
  RndDuel.progress() says and opens the duels. From the top of the page:
    stage     the next foe, alive, with the knight in front of it
    shelf     a trophy for each foe: bronze, gold (beaten without a scratch) or a dark shape
    the rest  statistics, items (the knight beside them wears what is put on him), controls, starting over
  It takes a mouse, a wide window and WebGL2. Where one is missing the page keeps its note (.arena__no)
  and no file of the game is loaded.
  A new foe needs its place on the shelf (parts/arena.html), a pose in Foes() and a trophy in PIECE.

  Everything is drawn with characters by js/duel/ascii.js. The stage has a renderer of its own; the shelf
  and the armoury share a hidden one, copied on small 2D canvases: browsers allow few WebGL contexts.
*/
(function () {
  "use strict";
  // The same file is also the worker that builds the models of the figures away from the page (see "models" below)
  if (typeof document === "undefined") {
    self.window = self;
    self.onmessage = (e) => {
      if (e.data.files) { self.importScripts(...e.data.files); return; }
      let m = self.RndDuel.figures; for (const k of e.data.path) m = m[k];
      const data = new Float32Array(m.data); self.postMessage({ id: e.data.id, data, n: m.n }, [data.buffer]);
    };
    return;
  }

  const w = window, d = document, root = d.documentElement;
  const box = d.querySelector("[data-arena]"), no = d.querySelector(".arena__no"), me = d.currentScript && d.currentScript.src;
  if (!box || !no || !me || !w.matchMedia) return;
  const V = (me.match(/\?[^#]*/) || [""])[0], BASE = me.replace(/\?.*$/, "").replace(/[^\/]*$/, "");      // the page's ?v= goes on to the files of the game
  const WIDE = w.matchMedia("(min-width: 900px)"), MOUSE = w.matchMedia("(hover: hover) and (pointer: fine)"), REDUCE = w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q, el) => (el || box).querySelector(q), sin = Math.sin, cos = Math.cos, PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, noise = (a, b) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // every text in both languages at once: the flags of the menu only change a class
  const T = (en, it) => ({ en: String(en), it: String(it == null ? en : it) }), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const two = (t) => (t.en === t.it ? esc(t.en) : '<span class="en">' + esc(t.en) + '</span><span class="it" lang="it">' + esc(t.it) + "</span>");
  const fill = (el, html) => { if (el && el._html !== html) { el._html = html; el.innerHTML = html; } };
  const small = (t) => T(t.en.replace(/^./, (c) => c.toLowerCase()), t.it.replace(/^./, (c) => c.toLowerCase()));
  const grouped = (n, dot) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, dot), number = (n) => T(grouped(n, ","), grouped(n, "."));
  const clock = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, "0"); return h ? h + ":" + String(m).padStart(2, "0") + ":" + q : m + ":" + q; };
  const times = (n) => T(n === 1 ? "once" : n === 2 ? "twice" : n + " times", n === 1 ? "una volta" : n + " volte"), o = (f) => (/^(La |L'idra)/.test(f.name.it) ? "a" : "o");      // o: Italian needs to know who is a she

  let D = null, P = null, stage = null, shelf = null, make = null, broken = "", asked = false, able = null, away = false, stale = false;      // away: a duel is open

  // ---- can it run here? ----
  function draws() {
    if (able == null) try { const g = d.createElement("canvas").getContext("webgl2"), x = g && g.getExtension("WEBGL_lose_context"); able = !!g; if (x) x.loseContext(); } catch (e) { able = false; }
    return able;
  }
  function decide() {
    const why = !MOUSE.matches ? "mouse" : !WIDE.matches ? "narrow" : broken || (draws() ? "" : "webgl");
    box.hidden = !!why; no.hidden = !why; no.classList.toggle("is-on", !!why);
    for (const p of no.querySelectorAll("[data-why]")) p.hidden = p.dataset.why !== why;
    if (why) return;
    if (D) lay(); else if (!asked) load();
  }
  function fail(why) { broken = why; decide(); }
  function load() {
    asked = true;
    const s = d.createElement("script");
    s.src = BASE + "duel/index.js" + V;
    s.onload = () => w.RndDuelBoot.load((game) => (game && game.progress ? open(game) : fail("load")));
    s.onerror = () => fail("load");
    d.head.appendChild(s);
  }
  for (const q of [WIDE, MOUSE]) if (q.addEventListener) q.addEventListener("change", decide);
  decide();

  // ---- models ----
  // The figures are clouds of points, worked out the first time they are needed. The large ones take a quarter of a
  // second each, and the page would stop: a worker makes them and hands them over. Where there are no workers (a page
  // opened from the disk) they are made here, one at a time, when the browser is idle and nobody is scrolling.
  const jobs = [], idle = w.requestIdleCallback ? (f) => w.requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(() => f({ timeRemaining: () => 8 }), 24);
  let busy = false, moved = -1e4;
  w.addEventListener("scroll", () => { moved = performance.now(); }, { passive: true });
  function work(left) {
    if (performance.now() - moved < 160) { setTimeout(() => idle(work), 120); return; }
    try { do jobs.shift()(); while (jobs.length && left.timeRemaining() > 7); } finally { busy = jobs.length > 0; if (busy) idle(work); }
  }
  function later(job) { jobs.push(job); if (!busy) { busy = true; idle(work); } }
  function Models() {
    const list = [], ids = new Map(), waiting = new Map(), here = (mesh) => new Promise((ok) => later(() => { void mesh.data; ok(); }));
    const walk = (o, path) => { for (const k of Object.keys(o)) { const v = o[k]; if (!v || typeof v !== "object") continue; if ("ready" in v) { ids.set(v, list.length); list.push({ mesh: v, path: path.concat(k) }); } else if (!("data" in v)) walk(v, path.concat(k)); } };
    for (const k of Object.keys(D.figures)) if (/Parts$/.test(k)) walk(D.figures[k], [k]);
    let hand = null;
    try {
      hand = new Worker(me);
      hand.postMessage({ files: [...d.querySelectorAll("script[src]")].map((s) => s.src).filter((s) => /\/duel\/(ascii|figure-[\w-]+)\.js/.test(s)) });
      hand.onmessage = (e) => {
        const { mesh } = list[e.data.id], p = waiting.get(mesh), fix = (value) => ({ value });
        if (!mesh.ready) try { Object.defineProperties(mesh, { data: fix(e.data.data), n: fix(e.data.n), ready: fix(true) }); } catch (err) { void mesh.data; }
        waiting.delete(mesh); if (p) p.ok();
      };
      hand.onerror = (e) => { e.preventDefault(); hand = null; const left = [...waiting]; waiting.clear(); for (const [mesh, p] of left) here(mesh).then(p.ok); };
    } catch (e) { hand = null; }
    const one = (mesh) => {
      const id = ids.get(mesh); if (!hand || id == null) return here(mesh);
      let p = waiting.get(mesh); if (!p) { p = {}; p.done = new Promise((ok) => { p.ok = ok; }); waiting.set(mesh, p); hand.postMessage({ id, path: list[id].path }); }
      return p.done;
    };
    // the rest of the game, so that a duel opens at once; then the worker goes home
    one.rest = () => Promise.all(list.filter((q) => !q.mesh.ready).map((q) => one(q.mesh))).then(() => { if (hand) hand.terminate(); hand = null; later(function rest() { if (D.ascii.work(5)) later(rest); }); });
    return one;
  }
  // which models a picture still needs: it is drawn once on nothing, and they are written down
  function needs(draw) {
    const list = new Set(), nop = () => 0;
    draw({ model: (m) => list.add(m), points: nop, put: nop, text: nop, word: nop, col: nop, row: nop, cellW: () => 8, cellH: () => 8, cols: 1, rows: 1 });
    return [...list].filter((m) => m && m.ready === false);
  }
  // if one picture cannot be made, the others go on
  async function prepare(draw, done) { try { await Promise.all(needs(draw).map(make)); done(); } catch (e) { if (w.console) console.warn("arena: " + e.message); } }
  // the graphics card may forget everything (a driver that restarts): then the renderer is made again
  const revive = (cv, opts, then) => cv.addEventListener("webglcontextrestored", () => { const R = D.ascii.create(cv, opts); if (R) then(R); });

  // ---- the foes alive ----
  // Each one stands on y = 0 around x = 0 and looks to the left, where the knight is. s: { t, hot 0..1 (the pointer is
  // on the button that starts the fight), at(z) }: at(z) says where to put, and how large, what stands at depth z.
  // Each one tells where its eyes are, for the item that puts googly ones on them
  function Foes() {
    const { M } = D.ascii, F = D.figures, STEEL = [0.78, 0.78, 0.8];
    const HEADS = [
      { id: "22", color: "green", pace: 3.1, wide: 8, root: [56, 108, 0.95], x: -158, y: 152, z: 6, pitch: -0.3 },
      { id: "80", color: "amber", pace: 1.3, wide: 13, root: [0, 124, 1.65], x: -48, y: 284, z: -18, pitch: -0.42 },
      { id: "443", color: "ice", pace: 0.8, wide: 6, root: [-58, 106, 2.3], x: 142, y: 226, z: -48, pitch: -0.25 }
    ];
    return {
      serpent: { left: 335, right: 285, draw(R, s) {
        const U = 2.7, t = s.t, a = PI - 0.16 + s.look * 0.12, H = { x: -96 + 5 * sin(t) - 10 * s.hot, y: -268 + 6 * sin(t * 1.5) }, hole = 34;
        // a stretch of the body further back, out of the ground and in again
        const loop = [], neck = []; for (let i = 0; i < 9; i++) { const q = PI * (1.06 - i * 0.14); loop.push({ x: 178 + cos(q) * 66, y: 4 - sin(q) * (92 + 3 * sin(t * 1.5 + 1)), z: -30, a: Math.atan2(-cos(q), -sin(q)), side: -1, s: 0.86, roll: 0.2 }); }
        const p = [[H.x, H.y], [H.x + cos(a - PI) * 120, H.y + sin(a - PI) * 120 - 10], [hole + 62 + 5 * sin(t * 1.1), -150], [hole, 70]], line = [];
        for (let i = 0; i <= 40; i++) { const k = i / 40, q = 1 - k; line.push([0, 1].map((j) => q * q * q * p[0][j] + 3 * q * q * k * p[1][j] + 3 * q * k * k * p[2][j] + k * k * k * p[3][j])); }
        for (let i = 0, j = 0, run = 0, l = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]); i < 16; i++) {
          const to = (4 + i * 14.2) * U; while (j < 39 && run + l < to) { run += l; j++; l = Math.hypot(line[j + 1][0] - line[j][0], line[j + 1][1] - line[j][1]); }
          if (run + l < to) break;
          const k = (to - run) / l, A = line[j], B = line[j + 1]; neck.push({ x: lerp(A[0], B[0], k), y: lerp(A[1], B[1], k), a: Math.atan2(A[1] - B[1], A[0] - B[0]), side: -1, z: sin(i * 0.6 + t * 1.5) * 12, roll: 0.2 + sin(i * 0.5 + t * 2) * 0.12, s: 1 });
        }
        F.serpentBody(R, loop, { u: U, t, tint: STEEL }); F.serpentBody(R, neck, { u: U, t });
        const q = F.serpentHead(R, { x: H.x, y: H.y, z: 6, a, side: -1, u: U, t, jaw: 0.08 + 0.05 * sin(t * 0.7) + s.hot * 0.9, rage: 0.3 + s.hot * 0.6, tongue: Math.max(s.hot * 0.5, sin(t * 2.2) > 0.2 ? 0.7 : 0.1) });
        return [{ x: q.eye[0], y: q.eye[1] - 4, r: 17 }];
      } },
      // the clock is right: it shows the time of whoever is looking, and its face turns dark in the evening
      daemon: { left: 290, right: 205, draw(R, s) {
        const t = s.t, b = s.at(-45), now = new Date(), h = now.getHours(), m = now.getMinutes() + now.getSeconds() / 60, tick = Math.max(0, 1 - (now.getMilliseconds() / 1000) * 7);
        const q = F.daemon(R, { x: b.x, y: b.y, z: -45, u: 2.7 * b.k, up: { x: 0, y: -1 }, dir: -1, t, look: h >= 7 && h < 18 ? "day" : h >= 18 && h < 23 ? "dusk" : "night", crouch: 0.05 + 0.04 * sin(t * 1.6), lean: 0.03 * sin(t) + s.hot * 0.06, yaw: 0.28 + s.look * 0.1, jaw: 0.07 + 0.03 * sin(t * 1.6) + s.hot * 0.6, ring: s.hot + (now.getSeconds() % 15 ? 0 : tick * 0.5), hour: ((h % 12) + m / 60) / 12 * TAU, minute: (m / 60) * TAU, key: t });
        const p = M.at(q.body, 0, 9, 4); return [{ x: p[0], y: p[1], r: 23 }];
      } },
      swarm: { left: 330, right: 270, draw(R, s) {
        const t = s.t, eyes = [], v = 2.25;
        F.swarmShapes.wasp.forEach((q, i) => {
          const x = -q.x * 47 * (1 + 0.02 * sin(t * 2)), y = -(208 + q.y * 39 + 6 * sin(t * 2 + q.x * 0.5) + (q.c === "W" ? 9 * sin(t * (13 + s.hot * 9)) : 0));
          F.parcel(R, { x, y, z: ((i % 3) - 1) * 8, a: 0.05 * sin(t * 3 + i), u: v, turn: -0.3 + s.look * 0.12, tip: 0.16, tint: q.c === "E" || s.hot < 0.02 ? q.tint : q.tint.map((c, j) => c * (1 + s.hot * [0.35, -0.1, -0.15][j])) });
          if (q.c === "E") eyes.push({ x, y, r: 16 });
        });
        for (let i = 0; i < 7; i++) { const a = t * (0.5 + s.hot * 0.5) + i * 0.9; F.parcel(R, { x: cos(a) * 250 + 10, y: -206 + sin(a * 1.7 + i) * 165, z: -40 + 60 * sin(a), a: 0.2 * sin(a * 3), u: 1.6, loose: true, flap: ((t * 15 + i * 0.37) | 0) & 1, turn: sin(a) * 0.4, tip: 0.16 }); }
        return eyes;
      } },
      tower: { left: 262, right: 128, draw(R, s) {
        const t = s.t, b = s.at(-24);
        const J = F.tower(R, { x: b.x, y: b.y, z: -75, a: 0, dir: -1, u: 1.92, yaw: 0.38 + s.look * 0.06, floors: 2, open: 0.12 + 0.07 * sin(t * 1.3) + s.hot * 0.7, bridge: 0, ram: -2 + s.hot * 44, wheel: 0, lean: 0.01 * sin(t), sway: 0.05 * sin(t * 0.9), fire: 1 + s.hot * 0.3, rage: s.hot, t, wind: 0.2 });
        const p = M.at(J.face, 2, 17, 24); return [{ x: p[0], y: p[1], r: 17 }];
      } },
      hydra: { left: 345, right: 292, draw(R, s) {
        const t = s.t, U = 2.25, eyes = [], tail = [], b = s.at(-62); let x = 118, y = 30;
        for (let i = 0; i < 9; i++) { const k = i / 8, l = 25 * (1 - k * 0.35), a = lerp(PI * 1.03, PI * (0.45 + sin(t * 1.4) * 0.14), k * k) + sin(t * 2.2 - i * 0.6) * 0.12 * k; x -= cos(a) * l; y = Math.max(15 * (1 - k * 0.5), y + sin(a) * l - (i < 3 ? 7 : 0)); tail.push({ x, y, a: PI - a, roll: 0 }); }
        F.hydraBody(R, F.hydraBase(b, 0, b.k), { x: 0, y: 6, z: -62, turn: 1, breath: 0.018 * sin(t * 2.4), u: 2.55, tail, hot: s.hot * 0.7 });
        HEADS.forEach((h, i) => {
          const q = t + i * 2.1, hx = h.x + sin(q * h.pace) * h.wide - s.hot * 14, hy = h.y + sin(q * h.pace * 1.4 + 1) * h.wide * 0.8, pitch = h.pitch - s.look * 0.16, head = Math.atan2(sin(pitch), cos(F.hydraYaw(1)) * cos(pitch)), g = s.at(h.z), base = F.hydraBase(g, 0, g.k);
          const pts = F.hydraCurve({ x: hx, y: hy }, head, { x: -h.root[0], y: h.root[1] }, PI - h.root[2], 13.2 * U), o = { port: h.id, z: h.z, turn: 1, u: U };
          F.hydraNeck(R, base, Object.assign({ pts }, o)); F.hydraHead(R, base, Object.assign({ x: hx, y: hy, pitch, jaw: clamp(0.06 + (sin(q * 0.9) > 0.9 ? 0.25 : 0) + s.hot, 0, 1), hot: s.hot }, o));
          R.word(pts[1].x, -pts[1].y, ":" + h.id, h.color, 1); eyes.push({ x: hx + cos(head) * 42, y: -hy - 14, r: 12 });
        });
        return eyes;
      } }
    };
  }

  // where each of those places touches the ground, and how tall it is, in the units of the game
  const PLACE = { serpent: [690, 705], daemon: [735, 780], swarm: [690, 640], tower: [593, 600], hydra: [623, 600] };
  // the place each foe lives in, faint and far behind it. The foe itself knows how to draw it: it is asked, on an arena that does nothing
  function haunt(kind) {
    const nop = () => {}, A = new D.Arena(), W = 1240, H = 690; A.set(W, H, 17);
    const c = { x: 440, y: 599 }, quiet = new Proxy({ parts: [] }, { get: (o, k) => (k in o ? o[k] : nop) });
    const g = { arena: A, W, H, S: 1, pw: W, ph: H, time: 0, startX: W * 0.7, mode: "play", round: 1, lean: { x: 0, y: 0 }, knight: { x: 440, y: 673, ang: 0, mode: "edge", s: A.project(440, 673), center: () => c, upVec: () => ({ x: 0, y: -1 }) }, fx: quiet, shots: [], stats: {}, reduce: true, L: (en) => en, sfx: nop, shake: nop, crack: nop, announce: nop, emit: nop, has: () => false, mod: (n, b) => b, strike: () => "miss", spawnShot: nop };
    try { const m = D.registry.monsters[kind].create(g, D.registry.levels.find((l) => l.monster === kind)); return m.backdrop ? (R, t) => { g.time = t; m.backdrop(R, g); } : null; } catch (e) { return null; }
  }

  // ---- the stage ----
  function Stage() {
    const el = $(".arena__stage"), cv = $(".arena__cv"), card = $(".arena__card"), go = $(".arena__fight"), opts = { cell: 8 };
    let R = D.ascii.create(cv, opts); if (!R) return null;
    const { M } = D.ascii, F = D.figures, foes = Foes(), dust = Array.from({ length: 46 }, (_, i) => ({ x: noise(i, 1), y: noise(i, 2), z: 0.3 + 0.7 * noise(i, 3), ch: ".,'`:"[(noise(i, 4) * 5) | 0] }));
    const rest = { left: 232, right: 300, high: 290, draw(R, s) {      // nobody left to fight: he stands on what remains of the last one
      const kind = P.foes[P.foes.length - 1].kind, b = F.bones[kind], dim = { __proto__: R, model: (m, at, o) => R.model(m, at, Object.assign({}, o, { grey: 1, tint: [0.74, 0.55, 0.36] })), word() {} };
      b.draw(dim, M.scale(1, -1, 1), 1, {}); F.knight(R, Object.assign({ x: -4, y: 8 - b.top, u: 2, facing: -1, pose: "plant", yaw: 0.26 + s.look * 0.2, t: s.t }, wear())); return [];
    } };
    let W = 0, H = 0, S = 1, ox = 0, oy = 0, mid = 0, raf = 0, last = 0, t = 1.3, hot = 0, want = 0, seen = false, act = null, back = null, look = 0, lx = 0, ly = 0, px = 0.5, py = 0.5;

    function lay() {
      if (!act || !el.clientHeight) return;
      W = root.clientWidth; H = el.clientHeight; opts.cell = clamp(H / 62, 7, 12); R.resize(W, H);
      const from = card.offsetLeft + card.offsetWidth + 28, room = W - from, wide = act.left + act.right, row = R.cellH();      // nothing stands under the words
      oy = (Math.floor(H / row) - 3.5) * row; el.style.setProperty("--ground", H - oy + row / 2 + "px");
      S = Math.min((oy - 4) / (act.high || 430), (room - 8) / wide);
      ox = from + (room - wide * S) / 2 + act.left * S; mid = ((from + W) / 2 - ox) / S;
    }
    function draw() {
      if (!W) return;                                        // the window is too narrow and nothing has a size yet
      R.begin({ k: S, ox, oy, leanX: lx, leanY: ly, clip: [-1e5, -1e5, 1e5, 1] });
      const g = R.row(0), cx = (W / 2 - ox) / S, cy = (H / 2 - oy) / S, at = (z) => { const k = 1 - z / 1400; return { x: cx - (cx + lx * z) * k, y: cy - (cy + ly * z) * k, k }; };
      for (const p of dust) R.put(Math.floor(((p.x + lx * 0.12 * p.z + 1) % 1) * R.cols), Math.floor(p.y * g), p.ch, "faint", 0.6 * p.z, 1);
      // the ground: the same line the game has on its four edges, and the rubble under it
      for (let c = 0; c < R.cols; c++) for (let r = 0; r < 4; r++) { const q = noise(c, r + 7); if (!r) R.put(c, g, q > 0.93 ? "+" : "=", "dim", 0.75, 1); else if (q < 0.86) R.put(c, g + r, "#%=:;.,"[Math.min(6, Math.floor(q * 4) + (r > 1 ? 2 : 0))], "faint", 0.55 - r * 0.15, 1); }
      if (back) back(R, t);
      const s = { t, hot, look, at }, eyes = act.draw(R, s), on = wear();
      if (act !== rest) F.knight(R, Object.assign({ x: 56 - act.left, y: 0, facing: 1, u: 2.25, pose: "idle", t, aim: 0.12 + look * 0.3, guard: hot, guardAim: 0.3 }, on));
      const g8 = D.registry.items.googly; if (on.googly && g8 && g8.draw && eyes.length) g8.draw(R, null, { time: t, monster: { eyes: () => eyes } });
      R.end();
    }
    // about thirty pictures a second, and only while somebody can see them
    const on = () => seen && !away && !d.hidden && act && !R.lost && !box.hidden;
    function frame(now) {
      raf = 0; if (!on()) return;
      if (now - last < 31) { raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(0.08, (now - last) / 1000), k = 1 - Math.exp(-dt * 5); last = now; t += dt;
      hot += (want - hot) * (1 - Math.exp(-dt * 8)); if (hot < 0.004 && !want) hot = 0;
      look += (clamp((0.55 - py) * 1.6, -1, 1) - look) * k; lx += ((px - 0.5) * -0.4 - lx) * k; ly += ((py - 0.5) * -0.16 - ly) * k;
      draw(); raf = requestAnimationFrame(frame);
    }
    function run() { if (!REDUCE && !raf && on()) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    const heat = (v) => () => { want = v; };
    go.addEventListener("pointerenter", heat(1)); go.addEventListener("pointerleave", heat(0)); go.addEventListener("focus", () => { if (go.matches(":focus-visible")) want = 1; }); go.addEventListener("blur", heat(0));
    w.addEventListener("pointermove", (e) => { px = e.clientX / w.innerWidth; py = clamp((e.clientY - el.getBoundingClientRect().top) / Math.max(1, H), 0, 1); }, { passive: true });
    d.addEventListener("visibilitychange", run); revive(cv, opts, (fresh) => { R = fresh; again(); });
    if (w.IntersectionObserver) new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; run(); }).observe(el); else seen = true;

    let kind = "";
    const again = () => { lay(); if (act) draw(); run(); };
    return {
      // the foe to show; when its models are there the picture fades in
      show(next) {
        if (next === kind) { if (act && !raf) draw(); run(); return; }
        kind = next; act = null; back = null; el.classList.remove("is-ready");
        const one = next === "rest" ? rest : foes[next] || { left: 230, right: 230, draw: () => [] }, s = { t: 1, hot: 0.5, look: 0, at: () => ({ x: 0, y: 0, k: 1 }) }, home = next === "rest" ? P.foes[P.foes.length - 1].kind : next, far = haunt(home);
        const whole = (R) => { one.draw(R, s); F.knight(R, Object.assign({ x: 0, y: 0, pose: "idle", t: 1 }, wear())); };
        prepare(whole, () => { if (kind !== next) return; act = one; el.classList.add("is-ready"); again(); });
        if (far) prepare((R) => far(R, 1), () => { if (kind !== next) return; back = place(far, ...(PLACE[home] || [690, 640])); if (act && !raf) draw(); });
      },
      lay: again,
      draw() { if (act && !raf) draw(); },
      calm() { want = 0; }
    };
    // the arena of the game (1240 x 690) made to fit behind the figures. It is 380 units further away: its foot stands on
    // the line of the ground as it is seen from here
    function place(far, foot, tall) {
      return (R, t) => {
        const k = 1 + 380 / 1400, cx = (W / 2 - ox) / S, cy = (H / 2 - oy) / S, low = cy - (cy - 380 * ly) * k, q = (oy / S / tall) * k, x = cx + (mid - cx) * k - 620 * q, y = low - foot * q, m = M.chain(M.move(x, y), M.scale(q, q, 1)), clip = [-1e5, -1e5, 1e5, low - (R.cellH() / S) * k * 0.55];      // the line itself stays whole
        far({ __proto__: R, model: (a, b, o) => R.model(a, M.mul(m, b), Object.assign({}, o, { clip })), points(l, size) { const c = l.slice(); for (let i = 0; i < c.length; i += 10) { c[i] = c[i] * q + x; c[i + 1] = c[i + 1] * q + y; } R.points(c, size * q, clip); } }, t);
      };
    }
  }

  // what the knight has on: the items that change how he looks
  function wear() {
    const o = {}; if (!P) return o;
    for (const it of P.items) if (it.worn) { const def = D.registry.items[it.id] || {}, m = def.mesh || {}; if (m.sword) o.sword = m.sword; if (m.shield) o.shield = m.shield; if (def.mods && def.mods.reach) o.reach = def.mods.reach(1); if (it.id === "turnips") o.crown = true; if (it.id === "googly") o.googly = true; }
    return o;
  }

  // ---- the shelf ----
  function Shelf() {
    const { M, cloud } = D.ascii, F = D.figures, c = M.chain, m = M.move, s = M.scale, opts = { cell: 7 };
    let R = D.ascii.create(d.createElement("canvas"), opts); if (!R) return null;
    const BRONZE = [1.08, 0.78, 0.48], GOLD = [1.52, 1.12, 0.48], DARK = [0.15, 0.14, 0.135], NEXT = [0.25, 0.215, 0.18], WOOD = [0.68, 0.47, 0.32], PLANK = [0.6, 0.42, 0.29];
    // plinth, shelf and what holds a piece up
    const L = [206, 206, 206], N = [150, 150, 150], K = [70, 70, 70], P1 = [255, 255, 255], slab = (x, y, z, a, y0, y1, b) => Math.abs(x) <= a && Math.abs(z) <= b && y >= y0 && y <= y1;
    const plinth = cloud([-36, 36, 0, 33, -26, 26], (x, y, z) => {
      if (z > 17 && slab(x, y, z, 14, 11, 25, 20)) return slab(x, y, z, 12, 13, 23, 20) ? K : P1;      // the plate with the numeral
      if (slab(x, y, z, 35, 0, 4, 25)) return y > 2 ? L : N;
      if (slab(x, y, z, 31, 5, 8, 22)) return y > 7 ? L : N;
      if (slab(x, y, z, 26, 9, 27, 18)) return N;
      return slab(x, y, z, 31, 28, 32, 22) ? (y > 30 ? L : N) : null;
    });
    const plank = cloud([0, 40, -9, 0, -34, 34], (x, y) => (y > -2 ? L : y < -7 ? K : N)), pole = cloud([-3, 3, 0, 30, -3, 3], (x, y, z) => (Math.hypot(x, z) < 3 ? N : null));
    // the body of a chess rook, under the crown of the tower
    const stem = cloud([-32, 32, 0, 48, -32, 32], (x, y, z) => { const r = y < 6 ? 27 : y < 9 ? 23 : y < 38 ? 13.5 + Math.pow(Math.abs(y - 25) / 16, 2) * 7 : y < 42 ? 25 : 20 + (y - 42); return Math.hypot(x, z) <= r ? (y === 5 || y === 8 || y === 41 ? L : N) : null; });
    const skulls = (R, at, list, o) => { const P = F.hydraParts; for (const [id, x, y, z, yaw, pitch, open, u] of list) { const h = c(at, m(x, y, z), M.ry(-yaw), M.rz(pitch), s(u)); R.model(P["bareSkull" + id], h, o); R.model(P["bareJaw" + id], c(h, m(8, -4, 0), M.rz(-open)), o); } };
    // what is left of each foe, on top of the plinth: at is its frame (y up), yaw how it is turned when nobody touches it
    const PIECE = {
      serpent: { yaw: -0.7, draw(R, at, o) { R.model(pole, c(at, s(1.25)), o); R.model(F.serpentParts.bareSkull, c(at, m(2, 52, 0), M.rz(-0.1), s(2.15)), o); } },
      daemon: { yaw: -0.3, draw(R, at, o) { const Q = F.daemonParts, b = c(at, m(0, 63, 0), s(1.42)); for (const q of [Q.ring[0], Q.dead[0], Q.ring[1], Q.dead[1]]) R.model(q, b, o); R.model(Q.hub, c(b, m(0, 0, 4)), o); for (const q of [-1, 1]) { R.model(Q.bell, c(b, m(q * 25, 39, -2), M.rz(-q * 0.57)), o); R.model(Q.horn, c(b, m(q * 31.5, 48, -10), s(q, 1, 1)), o); } } },
      swarm: { yaw: -0.42, draw(R, at, o) { const Q = F.swarmParts, b = c(at, m(0, 47, 0), s(1.85)); R.model(Q.bigDead, b, o); R.model(Q.lid, c(b, m(0, 13, -30)), o); } },
      tower: { yaw: -0.45, draw(R, at, o) { R.model(stem, c(at, s(1.5)), o); R.model(F.towerParts.rook, c(at, m(0, 70, 0), s(1.5)), o); } },
      hydra: { yaw: 0, draw(R, at, o) { skulls(R, at, [["80", -13, 72, -8, 0.9, 0.28, 0.7, 1.8], ["22", -38, 27, 6, 2.65, 0.22, 0.6, 1.4], ["443", 38, 27, 6, 0.48, 0.22, 0.6, 1.4]], o); } }
    };
    const slots = [...box.querySelectorAll(".arena__foe")].map((el) => ({ el, cv: $("canvas", el), kind: "", turn: 0, spin: false, glow: 0, light: 0, first: false, last: false, ready: false }));
    const man = { cv: $(".arena__knight"), turn: 0, spin: false, glow: 0, light: 0, ready: false };
    let tw = 240, th = 270, kw = 290, kh = 420, k = 1, foot = 0, row = 7, big = 8, v = 1.25, raf = 0, last = 0;      // v: size of a voxel of the plinth

    function lay() {
      const hall = $(".arena__shelf").clientWidth, n = w.innerWidth < 1100 ? 3 : 5, dpr = Math.min(2, w.devicePixelRatio || 1); if (!hall) return;
      // each picture is a whole number of characters wide: side by side they are one shelf
      const want = Math.min(290, hall / n), cell = Math.max(6, Math.round((want / (28 + 6 * dpr)) * dpr)), cw = Math.max(4, Math.round(cell * 0.6));
      row = cell / dpr; big = (2 * cw) / dpr; const rows = Math.round((want * 1.14) / row);
      tw = Math.floor(want / big) * big; th = rows * row; kw = Math.round((want * (n > 3 ? 1.18 : 1)) / big) * big; kh = Math.round((kw * 1.44) / row) * row;
      opts.cell = row; R.resize(Math.max(tw, kw), Math.max(th, kh), dpr);
      // the numerals are large characters, two rows high: the plates are where those rows are
      k = th / 268; const m = Math.max(2, Math.round((22.5 * k) / row)); let f = rows - Math.round((16 * k) / row); if ((f - m) % 2 === 0) f--;
      foot = f * row; v = (m * row) / (18 * k);
      for (const q of slots) { q.el.style.setProperty("--w", tw + "px"); size(q.cv, tw, th, dpr); }
      size(man.cv, kw, kh, dpr);
      slots.forEach((q, i) => { q.first = !i || slots[i - 1].el.offsetTop !== q.el.offsetTop; q.last = !slots[i + 1] || slots[i + 1].el.offsetTop !== q.el.offsetTop; });
    }
    function size(cv, a, b, dpr) { cv.width = Math.round(a * dpr); cv.height = Math.round(b * dpr); cv.style.width = a + "px"; cv.style.height = b + "px"; }
    const copy = (cv) => { const x = cv.getContext("2d"); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(R.canvas, 0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height); };
    const top = (a) => c(m(0, -33 * v, 0), s(1, -1, 1), M.ry(a)), stand = (tint) => R.model(plinth, s(v, -v, v), { grey: 1, tint });
    // a word of large characters sits exactly in the middle of its plate
    const middle = (width, word) => (Math.round(width / 2 / big - word.length / 2) + word.length / 2) * big;
    function piece(R, q, f) {
      const gold = f.clean > 0, tone = !f.beaten ? (f.open ? NEXT : DARK) : gold ? GOLD : BRONZE, lit = 1 + 0.16 * q.light;
      PIECE[q.kind].draw(R, top(PIECE[q.kind].yaw + q.turn), { grey: 1, tint: tone.map((v) => v * lit), flash: q.glow * 0.9 });
    }
    function draw(q) {
      const f = P.foes.find((x) => x.kind === q.kind), half = tw / 2 / k; if (!f || !q.ready) return;
      R.begin({ k, ox: middle(tw, f.numeral), oy: foot });
      const clip = [q.first ? 10 - half : -1e5, -1e5, q.last ? half - 10 : 1e5, 1e5];
      for (let x = -4; x < 4; x++) R.model(plank, c(m(x * 40, 0, 0), s(1, -1, 1)), { grey: 1, tint: PLANK, clip });
      stand(f.open ? WOOD : WOOD.map((q) => q * 0.62));
      piece(R, q, f);
      R.word(0, -18 * v, f.numeral, f.beaten ? "gold" : f.open ? "amber" : "faint", 1);
      R.end(); copy(q.cv);
    }
    function knight() {
      if (!man.ready) return;
      const z = Math.min(kh / 238, kw / 168), rows = Math.round(kh / row), h = Math.round((18 * v * z) / row), f = (rows - 1 - h) % 2 ? rows - 1 : rows - 2, y = (h * row) / z / (18 * v);      // y: the plinth, stretched a little so that its plate falls on a row
      R.begin({ k: z, ox: middle(kw - 24, "rnd"), oy: f * row });
      const at = M.ry(-0.3 + man.turn), mine = { __proto__: R, model: (mesh, b, o) => R.model(mesh, M.mul(at, b), o) };
      R.model(plinth, s(v, -v * y, v), { grey: 1, tint: WOOD }); F.knight(mine, Object.assign({ x: 0, y: -33 * v * y, u: 2, facing: 1, pose: "idle", t: 1.3 + man.turn, aim: 0.1 }, wear()));
      R.word(0, -18 * v * y, "rnd", "amber", 1);
      R.end(); copy(man.cv);
    }
    // a trophy turns while the pointer is on it, and goes back to its place by the shorter way
    function step(q, dt) {
      const was = q.turn + q.light + q.glow, to = q.spin ? 1 : 0;
      if (q.spin) q.turn += dt * 0.9; else { const home = Math.round(q.turn / TAU) * TAU; q.turn += (home - q.turn) * (1 - Math.exp(-dt * 4)); if (Math.abs(home - q.turn) < 0.004) q.turn = 0; }
      q.light = Math.abs(to - q.light) < 0.01 ? to : q.light + (to - q.light) * (1 - Math.exp(-dt * 8)); q.glow = q.glow > 0.004 ? q.glow * Math.exp(-dt * 1.4) : 0;
      return q.spin || Math.abs(was - q.turn - q.light - q.glow) > 1e-5;
    }
    function frame(now) {
      raf = 0; if (d.hidden || away || R.lost) return;
      if (now - last < 31) { raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(0.08, (now - last) / 1000); last = now; let busy = false;
      for (const q of slots) if (step(q, dt)) { busy = true; draw(q); }
      if (step(man, dt)) { busy = true; knight(); }
      if (busy) raf = requestAnimationFrame(frame);
    }
    const run = () => { if (!REDUCE && !raf) { last = performance.now() - 33; raf = requestAnimationFrame(frame); } };
    for (const [q, el] of [...slots.map((q) => [q, q.el]), [man, man.cv]]) for (const [ev, v] of [["pointerenter", true], ["pointerleave", false], ["focusin", true], ["focusout", false]]) el.addEventListener(ev, () => { if (REDUCE) return; q.spin = v; run(); });
    d.addEventListener("visibilitychange", () => { if (!d.hidden) run(); });
    const dressed = (R) => F.knight(R, Object.assign({ x: 0, y: 0, pose: "idle" }, wear())), all = () => { slots.forEach(draw); knight(); };
    revive(R.canvas, opts, (fresh) => { R = fresh; lay(); all(); });

    return {
      // everything in order: the trophies one after the other, then the knight of the armoury
      open() {
        lay();
        const list = slots.map((q) => { q.kind = q.el.dataset.foe; const p = PIECE[q.kind]; return p && prepare((R) => { R.model(plank); R.model(plinth); p.draw(R, M.id(), {}); }, () => { q.ready = true; draw(q); }); });
        return Promise.all(list.concat(prepare(dressed, () => { man.ready = true; knight(); })));
      },
      lay() { lay(); all(); },
      draw: all,
      dress() { return prepare(dressed, knight); },
      calm() { for (const q of slots.concat(man)) q.spin = false; run(); },
      light(kinds) { if (REDUCE) return; for (const q of slots) if (kinds.includes(q.kind)) q.glow = 1; run(); }
    };
  }

  // ---- words ----
  function write() {
    const foes = P.foes, next = foes[P.next], beaten = foes.filter((f) => f.beaten).length, gold = foes.filter((f) => f.clean > 0).length, more = 40 * (P.round - 1);
    fill($(".arena__kicker"), two(P.done ? T("you beat all five", "li hai battuti tutti e cinque") : !P.fought ? T("your first foe", "il primo avversario") : P.round > 1 ? T("next foe, round " + P.round, "il prossimo, giro " + P.round) : T("next foe", "il prossimo avversario")));
    fill($(".arena__name"), P.done ? two(T("Nobody left to fight", "Non è rimasto nessuno")) : "<b>" + next.numeral + "</b>" + two(next.name));
    fill($(".arena__hint"), two(P.done ? T("If you wake them again they come back tougher, with more health. The trophies stay.", "Se li risvegli tornano più resistenti, con più vita. I trofei restano.") : next.hint));
    fill($(".arena__fight"), two(P.done ? T("Wake them again", "Risvegliali") : T("Fight", "Combatti")));
    const tough = $(".arena__tough"); tough.hidden = P.done || P.round < 2; if (!tough.hidden) fill(tough, two(T("In this round they have " + more + "% more health than in the first.", "In questo giro hanno " + (/^8/.test(more) ? "l'" : "il ") + more + "% di vita in più rispetto al primo.")));

    fill($("#trophies .arena__count"), two(T(beaten + " of " + foes.length, beaten + " su " + foes.length)));
    fill($(".arena__note--trophies"), two(gold === foes.length ? T("All gold: you beat every one of them without a scratch.", "Tutti d'oro: li hai battuti tutti senza un graffio.") : !beaten ? T("Beat a foe, and what is left of it ends up on this shelf. Beat it without a scratch, and it turns to gold.", "Batti un avversario, e quello che ne resta finisce su questa mensola. Se lo batti senza un graffio, diventa d'oro.") : T("Beat a foe without a scratch and its trophy turns to gold.", "Batti un avversario senza un graffio e il suo trofeo diventa d'oro.")));
    foes.forEach((f, i) => {
      const el = $('.arena__foe[data-foe="' + f.kind + '"]'); if (!el) return;
      const mine = i === P.next && !P.done, p = [], b = $(".arena__again", el);
      el.classList.toggle("is-beaten", f.beaten); el.classList.toggle("is-clean", f.clean > 0); el.classList.toggle("is-locked", !f.open); el.classList.toggle("is-next", mine);
      fill($("h3", el), "<b>" + f.numeral + "</b> " + two(f.name));
      if (f.beaten) {
        p.push('<p class="arena__epitaph">' + esc(f.epitaph) + "</p>");
        const n = times(f.won); p.push("<p>" + two(f.won ? T("beaten " + n.en, "battut" + o(f) + " " + n.it) : T("beaten", "battut" + o(f))) + "</p>");
        if (f.best) p.push("<p>" + two(T("best time " + clock(f.best), "tempo migliore " + clock(f.best))) + "</p>");
        if (f.clean) { const q = times(f.clean); p.push("<p><em>" + two(T("without a scratch" + (f.clean > 1 ? ", " + q.en : ""), "senza un graffio" + (f.clean > 1 ? ", " + q.it : ""))) + "</em></p>"); }
        if (mine && P.round > 1) p.push("<p>" + two(T("next in round " + P.round, (o(f) === "a" ? "la prossima" : "il prossimo") + " del giro " + P.round)) + "</p>");
      } else if (f.open) p.push("<p>" + two(f.lost ? T("Not beaten yet: it has won " + times(f.lost).en + ".", "Non ancora battut" + o(f) + ": ha vinto " + times(f.lost).it + ".") : T("Not beaten yet. It's the next one.", "Non ancora battut" + o(f) + (o(f) === "a" ? ". È la prossima." : ". È il prossimo."))) + "</p>");
      else { const q = small(foes[i - 1].name); p.push("<p>" + two(T("First you have to beat " + q.en + ".", "Prima devi battere " + q.it + ".")) + "</p>"); }
      fill($(".arena__facts", el), p.join(""));
      b.hidden = !f.open; const who = small(f.name);
      if (f.open) fill(b, two(f.beaten ? T("fight it again", "sfidal" + o(f) + " di nuovo") : T("fight", "combatti")) + '<span class="vh">: ' + two(who) + "</span>");
    });

    const n = P.total, zero = !P.fought && !n.time, rows = [[T("duels won", "duelli vinti"), number(n.won)], [T("duels lost", "duelli persi"), number(n.lost)], [T("won without a scratch", "vinti senza un graffio"), number(n.clean)], [T("parries", "parate"), number(n.parries)], [T("damage dealt", "danni inflitti"), number(n.damage)], [T("most hits in a row", "colpi di fila, al massimo"), number(n.streak)], [T("time spent fighting", "tempo passato a combattere"), T(clock(n.time))], [T("round", "giro"), number(P.round)]];
    fill($(".arena__stats"), rows.map(([a, b]) => "<div><dt>" + two(a) + "</dt><dd>" + two(b) + "</dd></div>").join("")); $(".arena__stats").classList.toggle("is-zero", zero);
    const note = $(".arena__note--stats"); note.hidden = !zero; fill(note, two(T("All zeros for now: they start counting with your first duel.", "Per ora sono tutti zeri: si comincia a contare dal primo duello.")));

    const own = P.items.filter((i) => i.owned).length, arms = $(".arena__arms");
    fill($("#armoury .arena__count"), two(T(own + " of " + P.items.length, own + " su " + P.items.length)));
    fill($(".arena__note--arms"), two(own ? T("You win them by fighting in particular ways. Click one to put it away or take it out: the knight wears it here and in the duels.", "Si vincono combattendo in modi particolari. Cliccane uno per riporlo o riprenderlo: il cavaliere lo porta qui e nei duelli.") : T("Nothing yet. You win items by fighting in particular ways: here is how.", "Ancora niente. Gli oggetti si vincono combattendo in modi particolari: ecco come.")));
    fill(arms, P.items.map((it) => it.owned
      ? '<li><button type="button" class="arena__arm" data-item="' + it.id + '"><b aria-hidden="true"><i>' + esc(it.glyph) + "</i></b><span><strong>" + two(it.name) + '</strong><small><span class="arena__away">' + two(T("put away. ", "da parte. ")) + "</span>" + two(it.desc) + "</small></span></button></li>"
      : '<li class="is-locked"><b aria-hidden="true">?</b><span><strong aria-hidden="true">' + "#".repeat(Math.min(18, it.name.en.length)) + "</strong><small>" + two(it.hint) + "</small></span></li>").join(""));
    for (const it of P.items) { const b = it.owned && $('[data-item="' + it.id + '"]', arms); if (b) b.setAttribute("aria-pressed", String(it.worn)); }

    $(".arena__forget").hidden = zero && !own; if (!zero) fill($(".arena__done"), "");
  }

  // ---- a duel, and what it changed ----
  function duel(opts, from) {
    away = true; stage.calm(); shelf.calm();
    const old = P, g = D.start(Object.assign({ from, onEnd: () => back(old) }, opts));
    if (!g) { away = false; fail("webgl"); }
  }
  const show = () => { stage.show(P.done ? "rest" : P.foes[P.next].kind); shelf.draw(); shelf.dress(); };
  function back(old) {
    away = false; P = D.progress(); write(); if (stale) lay();
    const won = P.foes.filter((f, i) => (f.beaten && !old.foes[i].beaten) || (f.clean > 0 && !old.foes[i].clean)).map((f) => f.kind);
    stage.calm(); shelf.calm(); show();
    if (!won.length || box.hidden) return;
    const el = $('.arena__foe[data-foe="' + won[0] + '"]');
    el.scrollIntoView({ block: "center", behavior: REDUCE ? "auto" : "smooth" });
    if (REDUCE) return;
    for (const q of won) { const li = $('.arena__foe[data-foe="' + q + '"]'); li.classList.remove("is-new"); void li.offsetWidth; li.classList.add("is-new"); }
    setTimeout(() => shelf.light(won), 500);
  }

  // while a duel is open the page behind it waits
  function lay() { stale = away || box.hidden; if (stale || !stage || !shelf) return; stage.lay(); shelf.lay(); }

  function open(game) {
    D = game; P = D.progress();
    if (box.hidden) { D = null; asked = false; return; }      // the window has become too narrow in the meantime
    make = Models(); stage = Stage(); shelf = stage && Shelf();
    if (!stage || !shelf) return fail("webgl");
    write();
    fill($(".arena__keys"), D.keyRows().map(([keys, what]) => "<div><dt>" + keys.map((k) => "<kbd>" + two(k) + "</kbd>").join(" ") + "</dt><dd>" + two(what) + "</dd></div>").join(""));
    stage.show(P.done ? "rest" : P.foes[P.next].kind);
    shelf.open().then(() => { box.classList.add("is-ready"); make.rest(); });
    // the real typeface may arrive after the first pictures
    if (d.fonts && d.fonts.load) d.fonts.load('600 20px "IBM Plex Mono"').then(() => { stage.draw(); shelf.draw(); }, () => {});

    $(".arena__fight").addEventListener("click", (e) => duel(P.done ? { again: true } : { level: P.next }, e.currentTarget));
    box.addEventListener("click", (e) => {
      const again = e.target.closest(".arena__again"), arm = e.target.closest(".arena__arm"), ask = $(".arena__ask");
      if (again) duel({ level: P.foes.findIndex((f) => f.kind === again.closest(".arena__foe").dataset.foe) }, again);
      else if (arm) { D.wear(arm.dataset.item, arm.getAttribute("aria-pressed") !== "true"); P = D.progress(); write(); shelf.dress(); stage.draw(); }
      else if (e.target.closest(".arena__forget")) { ask.hidden = false; $(".arena__keep").focus(); }
      else if (e.target.closest(".arena__keep")) { ask.hidden = true; $(".arena__forget").focus(); }
      else if (e.target.closest(".arena__sure")) { D.forget(); ask.hidden = true; P = D.progress(); write(); show(); fill($(".arena__done"), two(T("Done: everything starts from zero again.", "Fatto: si riparte da zero."))); $(".arena__done").focus({ preventScroll: true }); }
    });
    $(".arena__ask").addEventListener("keydown", (e) => { if (e.key === "Escape") $(".arena__keep").click(); });
    // the same page open twice: what is won in the other one is seen here too
    w.addEventListener("storage", (e) => { if (away || (e.key && !/^rnd-duel-/.test(e.key))) return; P = D.progress(); write(); show(); });
    let wait = 0; w.addEventListener("resize", () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(lay); });
  }
})();
