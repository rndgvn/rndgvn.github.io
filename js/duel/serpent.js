/*
  Level I: the mechanical serpent.
  It is almost never out of sight: it stands reared out of an edge within reach of
  the knight, bites, gets its fangs stuck, and dives only to come out elsewhere.
    bite     the head recoils, eyes flare, then it strikes; a miss leaves the fangs
             in the ground, which is the moment to cut it
    plunge   from its stance it arches over and dives: the whole body goes by
    pounce   it leaps out of the edge and comes down where the knight stands
    leaps    three arches in a row, passing over him
    erupt    the ground cracks under his feet, then opens
    slam     it falls flat along the edge and sends a wave through the ground: jump
    spit     nuts and bolts; a parry sends them back
    sting    from the second phase, the scythe of the tail comes up behind him
  Health thresholds at 62% and 28% make it faster and less patient.

  Everything is worked out in the frame of one flat edge, so it fights the same
  way on the floor, on the walls and under the ceiling: u runs along the edge,
  h is the height above it.
  This file is also the example to follow for new monsters (see core.js).
*/
(function () {
  "use strict";
  const D = window.RndDuel, F = D.figures, { M, cloud } = D.ascii, { clamp, lerp, rnd, angDiff } = D.util;
  const U = 2.3, SEG = 26, GAP = 14.2 * U, REACH = 128;       // REACH: from the joint of the skull to its teeth
  const PHASE = {
    1: { wind: 0.52, wait: [0.40, 0.70], bites: 2, stuck: 1.15, speed: 1120, dive: 0.62, nuts: 3, nutV: 560 },
    2: { wind: 0.42, wait: [0.25, 0.50], bites: 3, stuck: 0.95, speed: 1260, dive: 0.48, nuts: 5, nutV: 640 },
    3: { wind: 0.34, wait: [0.12, 0.32], bites: 3, stuck: 0.80, speed: 1420, dive: 0.36, nuts: 6, nutV: 720 }
  };
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, out = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

  // the machine it belongs to: a wheel, turning behind the fight
  const WHEEL = cloud([-46, 46, -46, 46, -2, 2], (x, y, z) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), tooth = Math.cos(a * 14) > 0.1 ? 45 : 39;
    if (r > tooth || (r < 31 && r > 12 && Math.abs(Math.sin(a * 2.5)) > 0.16 * (20 / r)) || r < 5) return null;
    return Math.abs(r - 35) < 1.2 ? [90, 80, 60] : [150, 140, 120];
  });

  class Serpent {
    constructor(game) {
      this.g = game;
      const A = game.arena;
      this.maxHp = this.hp = 1500;
      this.dead = false; this.dying = false;
      this.skeleton = "serpent";
      this.phase = 1;
      this.t = 0;
      this.f = this.frameAt(A.project(game.startX, A.B));      // the edge it fights on
      this.hole = this.toU(game.startX, A.B);
      this.sgn = 1;
      this.H = { x: game.startX, y: A.B + 200, a: -Math.PI / 2 };
      this.kv = { x: 0, y: 0 }; this.kp = null;
      this.mode = "neck"; this.trail = []; this.head = 0;
      this.pts = [];
      this.flash = new Float32Array(SEG + 1);
      this.jaw = 0; this.rage = 0; this.tongue = 0; this.sink = 1;
      this.coil = { k: 0, u: 0 };
      this.sting = null; this.wave = []; this.last = [];
      this.bites = 2;
      this.enter();
    }

    // ---- the frame of an edge ----
    frameAt(s) {
      const A = this.g.arena, p = A.part(A.wrap(s));
      if (p.line) return p;
      const u = A.wrap(s) - p.s0, e = u < p.len / 2 ? p.edges[0] : p.edges[1];
      return A.parts.find((q) => q.line && q.edge === e);
    }
    at(u, h) { const f = this.f; return { x: f.x0 + f.dx * u - f.dy * h, y: f.y0 + f.dy * u + f.dx * h }; }
    toU(x, y) { const f = this.f; return (x - f.x0) * f.dx + (y - f.y0) * f.dy; }
    toH(x, y) { const f = this.f; return -(x - f.x0) * f.dy + (y - f.y0) * f.dx; }
    dir(du, dh) { const f = this.f; return Math.atan2(f.dy * du + f.dx * dh, f.dx * du - f.dy * dh); }   // a direction of the frame, as an angle on screen
    fit(u, m) { return clamp(u, m == null ? 40 : m, this.f.len - (m == null ? 40 : m)); }
    s(u) { return this.f.s0 + this.fit(u, 0); }
    get side() { return -this.sgn; }                           // where the crest goes when it moves along sgn

    knight() {
      const k = this.g.knight, c = k.center();
      return { k, c, u: this.toU(c.x, c.y), h: this.toH(c.x, c.y) };
    }
    // moves the fight to the edge nearest to the knight
    chase() {
      const A = this.g.arena, k = this.g.knight, c = k.center();
      const f = k.mode === "edge" ? this.frameAt(k.s) : A.parts.find((q) => q.line && q.edge === (A.inside(c.x, c.y) > 230 ? "floor" : A.edgeAt(c.x, c.y)));
      if (f) this.f = f;
      return this.knight();
    }

    set(state) { this.state = state; this.st = 0; }
    say(name) { this.g.sfx(name); }

    // ---- the little serpent's entrance, at its real size ----
    enter() {
      this.sgn = this.knight().u > this.hole ? 1 : -1;
      this.set("rise"); this.roarAfter = true;
      this.H = Object.assign(this.at(this.hole, -140), { a: this.dir(0, 1) });
      this.burst(this.hole, 26);
      this.say("burst");
      this.layout();
    }
    burst(u, n) {
      const p = this.at(this.fit(u, 0), 4), f = this.f;
      this.g.fx.chips(p.x, p.y, n, -f.dy, f.dx, 620, "amber");
      this.g.fx.chips(p.x, p.y, n, -f.dy, f.dx, 440, "dim");
      this.g.crack(this.s(u), 1, 90);
      this.g.shake(8);
    }

    // ---- choosing ----
    next() {
      const ki = this.chase(), P = PHASE[this.phase], high = ki.h > 260;
      const w = { stance: 4, pounce: high ? 1 : 2.2, leaps: 1.1, erupt: high || ki.k.mode !== "edge" ? 0 : this.phase > 1 ? 1.8 : 0.9 };
      const l = this.last;
      if (l[0]) w[l[0]] *= l[0] === l[1] ? 0 : 0.35;
      let sum = 0, pick = "stance";
      for (const k in w) sum += w[k];
      let r = Math.random() * sum;
      for (const k in w) { r -= w[k]; if (r <= 0) { pick = k; break; } }
      this.last = [pick, l[0]];
      this.plan = pick;
      const len = this.f.len, away = (d) => {                  // a hole at distance d from him, on the roomier side
        const a = ki.u - d, b = ki.u + d, okA = a > 90, okB = b < len - 90;
        const side = okA && okB ? (Math.random() < 0.5 ? a : b) : okA ? a : okB ? b : ki.u > len / 2 ? 90 : len - 90;
        return this.fit(side, 60);
      };
      if (pick === "stance") this.hole = away(rnd(225, 300));
      else if (pick === "pounce") this.hole = away(rnd(330, 460));
      else if (pick === "leaps") { this.sgn = ki.u > len / 2 ? -1 : 1; this.hole = this.fit(ki.u - this.sgn * 420, 60); if (Math.abs(this.hole - ki.u) < 200) this.hole = this.sgn > 0 ? 60 : len - 60; }
      else this.hole = this.fit(ki.u, 70);
      if (pick !== "leaps") this.sgn = ki.u >= this.hole ? 1 : -1;
      this.set("under");
      this.need = pick === "erupt" ? 0.95 - this.phase * 0.08 : P.dive * rnd(0.85, 1.15);
      this.mode = "none";
    }

    // ---- every step ----
    update(dt) {
      const g = this.g, P = PHASE[this.phase], st = this.state;
      this.t += dt; this.st += dt;
      for (let i = 0; i <= SEG; i++) if (this.flash[i] > 0) this.flash[i] = Math.max(0, this.flash[i] - dt * 7);
      const c = g.knight.center();
      if (this.kp) { const q = 1 - Math.exp(-dt * 12); this.kv.x += ((c.x - this.kp.x) / dt - this.kv.x) * q; this.kv.y += ((c.y - this.kp.y) / dt - this.kv.y) * q; }
      this.kp = c;
      this.jaw = Math.max(this.jawTo || 0, this.jaw - dt * 5);
      this.rage += (((this.phase - 1) * 0.3 + (this.hot ? 1 : 0)) - this.rage) * Math.min(1, dt * 10);
      this.tongue += ((this.flick ? 1 : 0) - this.tongue) * Math.min(1, dt * 9);
      this.moveWaves(dt);
      if (this.dead) { this.fall(dt); this.layout(); return; }
      this.moveSting(dt);
      const coilUp = this.mode === "neck" && st !== "rise" && st !== "erupt";
      this.coil.k = clamp(this.coil.k + (coilUp ? dt * 1.7 : -dt * 2.6), 0, 1);
      this["on_" + st](dt, P);
      this.layout();
      // it tears the edge open wherever it goes through
      if (Math.random() < dt * 26) for (const q of this.pts) if (Math.abs(q.h) < 18 && q.on) { const p = this.at(q.u, 2); g.fx.chips(p.x, p.y, 1, -this.f.dy, this.f.dx, 260, "dim"); g.crack(this.s(q.u), 0.55, 56); }
    }

    // underground, on its way to the next hole: the edge gives it away
    on_under(dt) {
      const left = this.need - this.st, g = this.g;
      if (this.plan === "erupt") {
        const ki = this.knight();
        if (left > 0.34) this.hole = this.fit(this.hole + clamp(ki.u - this.hole, -620 * dt, 620 * dt), 60);
      }
      if (left < 0.5) {
        if (!this.told) { this.told = true; this.say("rumble"); }
        g.crack(this.s(this.hole), 0.35 + (0.5 - left) * 1.2, this.plan === "erupt" ? 100 : 70);
        if (Math.random() < dt * 40) { const p = this.at(this.hole + rnd(-40, 40), 2); g.fx.chips(p.x, p.y, 1, -this.f.dy, this.f.dx, 240, "dim", ".:'^"); }
      }
      if (left > 0) return;
      this.told = false;
      this.burst(this.hole, 18); this.say("burst");
      if (this.plan === "stance") {
        this.mode = "neck"; this.set("rise"); this.bites = PHASE[this.phase].bites;
        this.H = Object.assign(this.at(this.hole, -140), { a: this.dir(0, 1) });
      } else if (this.plan === "erupt") {
        this.mode = "neck"; this.set("erupt"); this.bites = 1;
        this.H = Object.assign(this.at(this.hole, -140), { a: this.dir(0, 1) });
      } else this.leap();
    }

    // where the head likes to be when it is only watching
    perch() {
      const b = Math.sin(this.t * 2.3) * 16, q = Math.sin(this.t * 1.4) * 20, ki = this.knight();
      const h = clamp(236 + b + clamp((ki.h - 140) * 0.35, 0, 90), 150, (this.f.edge === "left" || this.f.edge === "right" ? this.g.W : this.g.H) * 0.55);
      return { u: this.hole + this.sgn * (8 + q), h };
    }
    face(u, h) {                                              // heading from a point of the frame toward the knight
      const ki = this.knight();
      return this.dir(ki.u - u, ki.h - h);
    }
    ease(u, h, a, dt, k) {                                     // drifts the head toward a pose
      const p = this.at(u, h), q = 1 - Math.exp(-dt * (k || 9));
      this.H.x += (p.x - this.H.x) * q; this.H.y += (p.y - this.H.y) * q;
      this.H.a += angDiff(a, this.H.a) * q;
    }
    // the angle of a head that looks at him with its chin up
    gaze(p) { const a = this.face(p.u, p.h); return a; }

    on_rise(dt) {
      const p = this.perch(), k = out(this.st / 0.5);
      const w = this.at(p.u, lerp(-140, p.h + 26 * Math.sin(Math.min(1, this.st / 0.5) * Math.PI), k));
      this.H.x = w.x; this.H.y = w.y;
      this.H.a += angDiff(k < 0.55 ? this.dir(0.05 * this.sgn, 1) : this.gaze(p), this.H.a) * Math.min(1, dt * 11);
      if (!this.roarAfter && this.st < 0.22) this.g.strike(Object.assign({ r: 26, dmg: 9, knock: 520, kind: "rise", dx: -this.f.dy, dy: this.f.dx }, this.teeth(40)));
      if (this.st >= 0.62) {
        if (this.roarAfter) { this.roarAfter = false; this.set("roar"); this.say("roar"); this.g.shake(12); }
        else this.idle();
      }
    }
    on_roar(dt) {
      const p = this.perch();
      this.jawTo = this.st < 0.95 ? 1.1 : 0; this.hot = true; this.flick = true;
      this.ease(p.u, p.h + 34, this.gaze(p) + Math.sin(this.st * 46) * 0.03 - 0.12 * this.side, dt, 10);
      if (this.st < 0.8 && Math.random() < dt * 14) { const q = this.teeth(); this.g.fx.ring(q.x, q.y, 20, 190, 0.4, "ember"); }
      if (this.st > 1.15) { this.jawTo = 0; this.hot = false; this.flick = false; this.idle(); }
    }
    idle() {
      const P = PHASE[this.phase];
      this.set("stance"); this.wait = rnd(P.wait[0], P.wait[1]);
    }
    on_stance(dt, P) {
      const ki = this.knight(), p = this.perch();
      if (Math.abs(ki.u - this.hole) > 30) this.sgn = ki.u >= this.hole ? 1 : -1;
      this.flick = Math.sin(this.t * 3.1) > 0.2;
      this.ease(p.u, p.h, this.gaze(p), dt, 7);
      if (this.phase > 1 && !this.sting && this.g.mode === "play" && Math.random() < dt * (this.phase === 2 ? 0.45 : 0.8)) this.startSting(ki);
      if (this.sore > 190) { this.sore = 0; this.plunge(); return; }
      if (this.st < this.wait) return;
      this.flick = false;
      const far = Math.hypot(ki.u - this.hole, ki.h - p.h * 0.5);
      if (this.bites <= 0 || this.frameAt(this.g.knight.mode === "edge" ? this.g.knight.s : this.s(ki.u)) !== this.f) { this.plunge(); return; }
      this.bites--;
      if (far > 520 || (ki.h > 330 && Math.random() < 0.7)) { this.set("spitUp"); this.say("hiss"); }
      else if (ki.k.mode === "edge" && Math.random() < 0.24 + this.phase * 0.05) { this.set("slamUp"); this.say("hiss"); }
      else { this.set("wind"); this.say("rattle"); }
    }

    // ---- the bite ----
    teeth(d) { d = d == null ? REACH : d; return { x: this.H.x + Math.cos(this.H.a) * d, y: this.H.y + Math.sin(this.H.a) * d }; }
    on_wind(dt, P) {
      const p = this.perch(), k = smooth(this.st / P.wind);
      this.hot = true; this.jawTo = k;
      this.ease(p.u - this.sgn * 74 * k, p.h + 18 * k, this.gaze(p), dt, 14);
      if (this.st < P.wind) return;
      const c = this.g.knight.center(), lead = 0.07;
      const x = c.x + clamp(this.kv.x, -430, 430) * lead, y = c.y + clamp(this.kv.y, -430, 430) * lead * 0.4;
      const dx = x - this.H.x, dy = y - this.H.y, l = Math.hypot(dx, dy) || 1;
      this.go = { x: dx / l, y: dy / l, max: clamp(l - REACH + 84, 120, 560), v: 1500, d: 0 };
      this.H.a = Math.atan2(dy, dx);
      this.set("bite"); this.say("whoosh");
    }
    on_bite(dt) {
      const q = this.go, g = this.g;
      q.v = Math.min(2500, q.v + 9000 * dt);
      const d = q.v * dt; q.d += d;
      this.H.x += q.x * d; this.H.y += q.y * d;
      this.jawTo = 1.1;
      const t = this.teeth(), r = g.strike({
        x: t.x, y: t.y, r: 46, dmg: 15, dx: q.x, dy: q.y, knock: 640, kind: "bite",
        onParry: () => this.stun(), onBlock: () => { this.snap(); this.back(0.3); }, onHit: () => { this.snap(); this.back(0.36); }
      });
      if (r !== "miss") return;
      const h = this.toH(t.x, t.y);
      if (h < 8 || q.d >= q.max) {
        this.snap();
        if (h < 44) {                                          // fangs in the ground
          const f = this.f, p = this.at(this.toU(t.x, t.y), 0);
          g.fx.chips(p.x, p.y, 16, -f.dy, f.dx, 420, "amber"); g.crack(this.s(this.toU(t.x, t.y)), 0.9, 60); g.shake(9);
          this.say("clang");
          this.set("stuck");
        } else this.back(0.34);
      }
    }
    snap() { this.jawTo = 0; this.jaw = 0.12; this.hot = false; this.say("bite"); }
    on_stuck(dt, P) {
      this.hot = false;
      this.H.a += Math.sin(this.st * 38) * dt * 0.7 * smooth((this.st - 0.35) / 0.3);          // it pulls, and pulls
      if (this.st >= P.stuck) { const p = this.at(this.toU(this.teeth().x, this.teeth().y), 0); this.g.fx.chips(p.x, p.y, 9, -this.f.dy, this.f.dx, 330, "dim"); this.back(0.3); }
    }
    back(d) { this.from = { x: this.H.x, y: this.H.y }; this.set("recoil"); this.dur = d; }
    on_recoil(dt) {
      const p = this.perch(), w = this.at(p.u, p.h), k = smooth(this.st / this.dur);
      this.H.x = lerp(this.from.x, w.x, k); this.H.y = lerp(this.from.y, w.y, k);
      this.H.a += angDiff(this.gaze(p), this.H.a) * Math.min(1, dt * 10);
      if (this.st >= this.dur) this.idle();
    }
    // parried: it drops its jaw on the ground and lies there
    stun() {
      this.set("stun"); this.hot = false; this.jawTo = 0; this.jaw = 0.9; this.bites = 0;
      if (this.mode === "train") { this.go = null; this.path = null; this.sag = 1; }
      this.say("clang"); this.g.shake(10);
    }
    on_stun(dt) {
      const u = this.toU(this.H.x, this.H.y), h = this.toH(this.H.x, this.H.y);
      if (this.mode === "train") this.sag = Math.max(0.24, this.sag - dt * 2.6);
      const p = this.at(this.fit(u, 60), Math.max(46, h - 760 * dt * Math.min(1, this.st * 5)));
      if (this.mode === "neck") { this.H.x = p.x; this.H.y = p.y; }
      this.H.a += angDiff(this.dir(this.sgn, -0.16), this.H.a) * Math.min(1, dt * 7);
      this.jawTo = 0.35 + Math.sin(this.st * 9) * 0.06; this.flick = true;
      if (this.st >= 2.0) { this.jawTo = 0; this.flick = false; if (this.mode === "neck") this.back(0.4); else { this.sag = 1; this.sinkAway(); } }
    }

    // ---- flat along the edge, and the wave ----
    on_slamUp(dt, P) {
      const k = smooth(this.st / 0.5), p = this.perch();
      this.hot = true; this.jawTo = 0.6 * k;
      this.ease(this.hole - this.sgn * 30, p.h + 120 * k, this.dir(this.sgn * 0.6, 0.8), dt, 11);
      if (this.st > P.wind + 0.12) { this.from = { u: this.toU(this.H.x, this.H.y), h: this.toH(this.H.x, this.H.y), a: this.H.a }; this.set("slam"); this.say("whoosh"); }
    }
    on_slam(dt) {
      const k = clamp(this.st / 0.2, 0, 1), e = k * k, th = lerp(Math.PI * 0.56, 0.03, e), len = 330;
      const p = this.at(this.hole + this.sgn * Math.cos(th) * len, 40 + Math.sin(th) * len * 0.95);
      this.H.x = p.x; this.H.y = p.y; this.H.a = this.dir(this.sgn * Math.cos(th - 0.5 * (1 - e)), Math.sin(th - 1.1 * (1 - e)) * 0.4 - 0.04);
      const t = this.teeth(60);
      this.g.strike({ x: t.x, y: t.y, r: 50, dmg: 15, dx: this.f.dy, dy: -this.f.dx, knock: 480, kind: "slam", onParry: () => this.stun() });
      if (this.state !== "slam" || k < 1) return;
      this.jawTo = 0; this.hot = false;
      this.say("burst"); this.g.shake(16);
      const u = this.hole + this.sgn * (len + 90);
      for (let i = 0; i < 6; i++) { const q = this.at(this.hole + this.sgn * i * 80, 2); this.g.fx.chips(q.x, q.y, 6, -this.f.dy, this.f.dx, 380, i % 2 ? "amber" : "dim"); }
      this.wave.push({ s: this.s(u), d: this.sgn, v: 760 + this.phase * 70, life: 1.5, h: 78, hit: false }, { s: this.s(this.hole), d: -this.sgn, v: 760 + this.phase * 70, life: 1.5, h: 78, hit: false });
      this.set("flat");
    }
    on_flat(dt, P) {
      this.H.a += Math.sin(this.st * 30) * dt * 0.3;
      if (this.st >= P.stuck + 0.1) this.back(0.42);
    }
    moveWaves(dt) {
      const A = this.g.arena, k = this.g.knight;
      for (const w of this.wave) {
        w.s = A.wrap(w.s + w.d * w.v * dt); w.life -= dt;
        if (Math.random() < dt * 40) { const p = A.at(w.s, 6); this.g.fx.chips(p.x, p.y, 1, p.nx, p.ny, 330, "dim"); }
        if (w.hit || k.mode === "ladder" || k.mode === "plat" || k.mode === "ledge") continue;
        const ks = A.project(k.x, k.y), b = A.at(ks, 0), high = (k.x - b.x) * b.nx + (k.y - b.y) * b.ny;
        if (Math.abs(A.gap(w.s, ks)) < 34 && high < w.h * 0.8) {
          const c = k.center();
          if (this.g.strike({ x: c.x, y: c.y, r: 20, dmg: 11, dx: b.tx * w.d, dy: b.ty * w.d, knock: 560, kind: "wave" }) !== "miss") w.hit = true;
        }
      }
      this.wave = this.wave.filter((w) => w.life > 0);
    }

    // ---- nuts and bolts ----
    on_spitUp(dt, P) {
      const p = this.perch(), k = smooth(this.st / 0.4);
      this.hot = true; this.jawTo = clamp((this.st - 0.25) / 0.25, 0, 1);
      this.ease(p.u - this.sgn * 34 * k, p.h + 60 * k, this.gaze({ u: p.u, h: p.h + 60 }), dt, 11);
      if (this.st < P.wind + 0.16) return;
      const t = this.teeth(110), c = this.g.knight.center(), a0 = Math.atan2(c.y - t.y, c.x - t.x);
      for (let i = 0; i < P.nuts; i++) {
        const a = a0 + (i - (P.nuts - 1) / 2) * 0.17;
        this.g.spawnShot({ hostile: true, src: "nut", kind: "nut", x: t.x, y: t.y, vx: Math.cos(a) * P.nutV, vy: Math.sin(a) * P.nutV, r: 15, dmg: 8, knock: 300, life: 4, trail: "ember" });
      }
      this.say("spit"); this.jaw = 1; this.jawTo = 0; this.hot = false;
      this.g.shake(4);
      this.back(0.4);
    }

    // ---- the tail, behind him ----
    startSting(ki) {
      const u = this.fit(ki.u + this.sgn * rnd(120, 170), 50);
      if (Math.abs(u - this.hole) < 190) return;
      this.sting = { u, t: 0, k: 0, d: -this.sgn, a: 0, hit: false };
      this.say("rumble");
    }
    moveSting(dt) {
      const q = this.sting; if (!q) return;
      q.t += dt;
      const up = 0.62, hold = 0.42, cut = 0.16, rest = 0.7;
      if (q.t < up) { this.g.crack(this.f.s0 + q.u, 0.3 + q.t, 50); q.k = 0; }
      else if (q.t < up + hold) { if (!q.k) { const p = this.at(q.u, 0); this.g.fx.chips(p.x, p.y, 12, -this.f.dy, this.f.dx, 420, "amber"); this.say("burst"); } q.k = out((q.t - up) / 0.24); q.a = -0.25 * smooth((q.t - up) / hold); }
      else if (q.t < up + hold + cut) {
        const k = (q.t - up - hold) / cut; q.a = lerp(-0.25, 1.35, k * k);
        const tip = this.stingAt(1.06), r = this.g.strike({ x: tip.x, y: tip.y, r: 46, dmg: 13, dx: this.f.dx * q.d, dy: this.f.dy * q.d, knock: 520, kind: "sting" });
        if (r !== "miss") q.hit = true;
      } else if (q.t < up + hold + cut + rest) { if (!q.down) { q.down = true; this.say("clang"); this.g.shake(6); const p = this.stingAt(1.1); this.g.fx.chips(p.x, p.y, 10, -this.f.dy, this.f.dx, 330, "dim"); } q.a = 1.35; }
      else { q.k -= dt * 3; if (q.k <= 0) this.sting = null; }
    }
    // a point along the tail: 0 at the hole, 1 at the root of the scythe
    stingAt(k) {
      const q = this.sting, L = 190 * q.k, n = 8; let u = q.u, h = -10, a = 0;
      for (let i = 0; i < n * k; i++) { a = q.a * ((i + 1) / n) * 1.25; u += q.d * Math.sin(a) * (L / n); h += Math.cos(a) * (L / n); }
      return Object.assign(this.at(u, h), { u, h, th: a });
    }

    // ---- through the air: the head draws a path, the body follows it ----
    travel(path, v) {                                          // path: control points of a cubic, in frame coordinates
      const n = 44, list = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n, q = 1 - k, b = [q * q * q, 3 * q * q * k, 3 * q * k * k, k * k * k];
        list.push(this.at(b[0] * path[0][0] + b[1] * path[1][0] + b[2] * path[2][0] + b[3] * path[3][0], b[0] * path[0][1] + b[1] * path[1][1] + b[2] * path[2][1] + b[3] * path[3][1]));
      }
      this.path = list; this.pi = 0; this.v = v; this.mode = "train"; this.sag = 1;
    }
    // a trail that comes straight up from below a hole
    seed(u) {
      this.trail = [];
      for (let d = SEG * GAP + 120; d >= 0; d -= 30) { const p = this.at(u, -60 - d); this.trail.push(p); }
    }
    leap() {
      const P = PHASE[this.phase], ki = this.knight(), len = this.f.len;
      let to, apex;
      if (this.plan === "pounce") { to = this.fit(ki.u + this.toLead() * 0.35, 50); apex = clamp(ki.h + 190, 270, 430); this.left = 0; }
      else { if (this.left == null || this.left <= 0) this.left = 3; to = this.hole + this.sgn * rnd(330, 400); apex = rnd(210, 280); this.left--; if (to < 50 || to > len - 50) { to = this.fit(to, 50); this.left = 0; } }
      if (Math.abs(to - this.hole) < 150) to = this.fit(this.hole + this.sgn * 200, 50);
      this.sgn = to > this.hole ? 1 : -1;
      const s = this.sgn, h = apex / 0.75;
      this.seed(this.hole);
      this.H = Object.assign(this.at(this.hole, -60), { a: this.dir(0, 1) });
      this.travel([[this.hole, -60], [this.hole + s * 30, h], [to - s * 50, h], [to, -70]], P.speed);
      this.land = to; this.set("fly"); this.say("whoosh");
    }
    toLead() { const f = this.f; return clamp(this.kv.x * f.dx + this.kv.y * f.dy, -430, 430); }
    // out of its stance and over his head
    plunge() {
      const ki = this.knight(), u = this.toU(this.H.x, this.H.y), h = this.toH(this.H.x, this.H.y), P = PHASE[this.phase];
      let to = this.fit(ki.u + this.sgn * rnd(40, 190), 50);
      if (Math.abs(to - this.hole) < 220) to = this.fit(this.hole + this.sgn * 300, 50);
      if (Math.abs(to - this.hole) < 120) { this.sgn *= -1; to = this.fit(this.hole + this.sgn * 300, 50); }
      const s = this.sgn;
      this.trail = this.neckLine().reverse();
      this.hot = true; this.jaw = 0.8;
      this.travel([[u, h], [u + s * 90, h + 170], [to - s * 40, Math.max(h, 260) + 60], [to, -70]], P.speed * 0.94);
      this.land = to; this.left = 0; this.plan = "plunge"; this.set("fly"); this.say("hiss");
    }
    on_fly(dt, P) {
      const g = this.g, was = this.toH(this.H.x, this.H.y);
      if (this.path) {
        let d = this.v * dt;
        while (d > 0 && this.pi < this.path.length - 1) {
          const q = this.path[this.pi + 1], l = Math.hypot(q.x - this.H.x, q.y - this.H.y);
          if (l > d) { this.H.x += ((q.x - this.H.x) / l) * d; this.H.y += ((q.y - this.H.y) / l) * d; d = 0; }
          else { this.H.x = q.x; this.H.y = q.y; this.pi++; d -= l; }
        }
        const a = this.path[Math.max(0, this.pi - 1)], b = this.path[Math.min(this.path.length - 1, this.pi + 2)];
        this.H.a += angDiff(Math.atan2(b.y - a.y, b.x - a.x), this.H.a) * Math.min(1, dt * 24);
        if (this.pi >= this.path.length - 1) { this.path = null; this.down = 0; }
        const h = this.toH(this.H.x, this.H.y), t = this.teeth(96);
        this.jawTo = h > 60 ? 0.95 : 0; this.hot = true;
        g.strike({ x: t.x, y: t.y, r: 52, dmg: 16, dx: Math.cos(this.H.a), dy: Math.sin(this.H.a), knock: 640, kind: "pounce", onParry: () => this.stun(), onHit: () => this.say("bite") });
        if (this.state !== "fly") return;
        if (was > 0 && h <= 0) { this.burst(this.land, 18); this.say("burst"); }
        else if (this.pi > 20) g.crack(this.s(this.land), 0.5, 60);                              // where it is going to land
      } else {
        // the head is under: the rest of the body is still going by
        this.jawTo = 0; this.hot = false;
        const d = this.v * dt, p = this.at(this.land, 0), a = this.dir(0, -1);
        this.H.x += Math.cos(a) * d; this.H.y += Math.sin(a) * d; this.H.a = a; this.down += d;
        if (this.left > 0 && this.down > 430) { this.hole = this.fit(this.land + this.sgn * 70, 50); this.leap(); return; }
        if (this.down > SEG * GAP + 60) { this.left = 0; this.next(); return; }
        if (Math.random() < dt * 30) g.fx.chips(p.x, p.y, 1, -this.f.dy, this.f.dx, 280, "amber");
      }
      const e = this.trail[this.trail.length - 1];
      if (!e || Math.hypot(e.x - this.H.x, e.y - this.H.y) > 9) { this.trail.push({ x: this.H.x, y: this.H.y }); if (this.trail.length > 260) this.trail.splice(0, this.trail.length - 260); }
    }
    sinkAway() { this.path = null; this.v = 1300; this.land = this.fit(this.toU(this.H.x, this.H.y), 40); const p = this.at(this.land, 0); this.H.x = p.x; this.H.y = p.y; this.down = 0; this.left = 0; this.set("fly"); }

    // ---- straight up from under his feet ----
    on_erupt(dt) {
      const k = out(this.st / 0.3), h = lerp(-140, 330, k), p = this.at(this.hole, h);
      this.H.x = p.x; this.H.y = p.y; this.H.a = this.dir(0.02 * this.sgn, 1); this.jawTo = 1; this.hot = true;
      if (this.st < 0.26) this.g.strike(Object.assign({ r: 54, dmg: 16, dx: -this.f.dy, dy: this.f.dx, knock: 900, kind: "erupt", onParry: () => this.stun() }, this.teeth(80)));
      if (this.state === "erupt" && this.st > 0.55) { this.jawTo = 0; this.hot = false; const ki = this.knight(); this.sgn = ki.u >= this.hole ? 1 : -1; this.back(0.4); }
    }

    // ---- the end ----
    fall(dt) {
      const g = this.g;
      if (this.state !== "dying" && this.state !== "dead") {
        this.set("dying"); this.dying = true; this.sting = null; this.jawTo = 0; this.jaw = 1; this.hot = false; this.flick = false;
        if (this.mode === "none") { this.mode = "neck"; this.H = Object.assign(this.at(this.hole, 60), { a: this.dir(this.sgn, 0) }); }
        this.sag = 1; this.path = null; this.say("roar");
        const h = this.toH(this.H.x, this.H.y);
        if (h < 20) { const p = this.at(this.fit(this.toU(this.H.x, this.H.y), 120), 60); this.H.x = p.x; this.H.y = p.y; }
      }
      this.coil.k = Math.max(0, this.coil.k - dt * 1.4);
      if (this.state !== "dying") return;
      const u = this.toU(this.H.x, this.H.y), h = this.toH(this.H.x, this.H.y), k = this.st;
      const flail = Math.max(0, 1 - k / 1.0);
      this.H.a += angDiff(this.dir(this.sgn, k < 0.9 ? 0.5 * Math.sin(k * 17) : -0.05), this.H.a) * Math.min(1, dt * 9);
      this.vh = (this.vh || 240) - 1500 * dt;
      const nh = Math.max(44, h + this.vh * dt);
      const p = this.at(this.fit(u + this.sgn * 60 * flail * dt, 110), nh); this.H.x = p.x; this.H.y = p.y;
      if (nh <= 44 && !this.thud && k > 0.3) { this.thud = true; this.say("burst"); g.shake(18); this.burst(u, 16); }
      if (this.mode === "train") this.sag = Math.max(0.14, this.sag - dt * 1.1);
      if (Math.random() < dt * 20) { const on = this.pts.filter((q) => q.on); if (on.length) { const q = on[(Math.random() * on.length) | 0]; g.fx.spark(q.x, q.y, 14, Math.random() < 0.5 ? "ember" : "gold", 520, { g: 900 }); g.fx.ring(q.x, q.y, 6, 70, 0.3, "ember"); this.flash[q.i] = 1; g.sfx("hit"); } }
      if (k > 1.9) { this.set("dead"); this.dying = false; this.jaw = 0.5; }
    }

    // ---- shape of the body ----
    neckLine() {
      const H = this.H, e = this.at(this.hole, 0), n = { x: -this.f.dy, y: this.f.dx }, d = Math.hypot(H.x - e.x, H.y - e.y);
      const a = clamp(d * 0.45, 30, 190), b = clamp(d * 0.62, 50, 260), sway = Math.sin(this.t * 2.0) * 16;
      const p0 = { x: H.x, y: H.y }, p1 = { x: H.x - Math.cos(H.a) * a, y: H.y - Math.sin(H.a) * a };
      const p2 = this.at(this.hole - this.sgn * (26 + sway), b), p3 = { x: e.x - n.x * 60, y: e.y - n.y * 60 }, out = [];
      for (let i = 0; i <= 30; i++) { const k = i / 30, q = 1 - k, w = [q * q * q, 3 * q * q * k, 3 * q * k * k, k * k * k]; out.push({ x: w[0] * p0.x + w[1] * p1.x + w[2] * p2.x + w[3] * p3.x, y: w[0] * p0.y + w[1] * p1.y + w[2] * p2.y + w[3] * p3.y }); }
      for (let i = 1; i <= 30; i++) out.push({ x: p3.x - n.x * i * 32, y: p3.y - n.y * i * 32 });
      return out;
    }
    layout() {
      const pts = this.pts, H = this.H;
      if (this.mode === "none") { pts.length = 0; return; }
      // a polyline from the back of the skull to the tail
      let line;
      if (this.mode === "neck") line = this.neckLine();
      else { line = [{ x: H.x, y: H.y }]; for (let i = this.trail.length - 1; i >= 0; i--) line.push(this.trail[i]); }
      pts.length = SEG;
      let j = 0, acc = 0, l = 0;
      const step = (i) => Math.hypot(line[i + 1].x - line[i].x, line[i + 1].y - line[i].y);
      l = line.length > 1 ? step(0) : 1;
      for (let i = 0; i < SEG; i++) {
        const b = 8 + i * GAP, p = pts[i] || (pts[i] = {});
        while (j < line.length - 2 && acc + l < b) { acc += l; j++; l = step(j); }
        const k = l > 0 ? (b - acc) / l : 0, q = line[j], r = line[j + 1] || q;
        p.x = lerp(q.x, r.x, k); p.y = lerp(q.y, r.y, k); p.i = i + 1;
        p.u = this.toU(p.x, p.y); p.h = this.toH(p.x, p.y);
        if (this.sag < 1 && this.mode === "train" && p.h > 0) { p.h = Math.max(34, p.h * this.sag); const w = this.at(p.u, p.h); p.x = w.x; p.y = w.y; }
        p.s = i < 16 ? 1 : 1 - (i - 15) * 0.045;
        p.z = Math.sin(i * 0.55 + this.t * 1.6) * 16 - 6;
        p.on = p.h > -30; p.hide = p.h < -44; p.side = this.side;
        p.roll = 0.2 + Math.sin(i * 0.5 + this.t * 2) * 0.12; p.flash = this.flash[i + 1];
      }
      for (let i = 0; i < SEG; i++) { const a = i ? pts[i - 1] : H, b = pts[i + 1] || pts[i]; pts[i].a = Math.atan2(a.y - b.y, a.x - b.x); }
    }
    // the loop of body that comes up behind the stance
    coilPts() {
      const c = this.coil, k = smooth(c.k); if (k <= 0) return [];
      const back = -this.sgn, r = 118, u0 = this.hole + back * 235, room = back < 0 ? u0 - r > 10 : u0 + r < this.f.len - 10;
      if (!room) return [];
      const list = [], n = 11, slide = (this.t * 0.55) % 1;
      for (let i = 0; i < n; i++) {
        const q = (i + slide) / n, th = Math.PI * q, h = Math.sin(th) * 168 * k - 34 + Math.sin(this.t * 2 + q * 3) * 4, u = u0 + Math.cos(th) * r * -back, p = this.at(u, h);
        const du = -Math.sin(th) * r * -back, dh = Math.cos(th) * 168 * k;
        list.push({ x: p.x, y: p.y, z: -26 + q * 20, a: this.dir(-du, -dh), side: back, s: 0.92, roll: 0.2, h, hide: h < -40, i: 100 + i, flash: this.coilFlash > this.t ? 0.8 : 0 });
      }
      return list;
    }

    // ---- being hit ----
    target() { const p = this.teeth(66); return { x: p.x, y: p.y, r: 56 }; }
    eyes() { const c = Math.cos(this.H.a), s = Math.sin(this.H.a), q = this.side; return this.mode === "none" ? [] : [{ x: this.H.x + c * 86 + s * q * 26, y: this.H.y + s * 86 - c * q * 26, r: 15 }]; }
    hittables() {
      const out = [];
      if (this.mode === "none") return out;
      for (const d of [40, 104]) { const p = this.teeth(d); if (this.toH(p.x, p.y) > -6) out.push({ x: p.x, y: p.y, r: d > 60 ? 40 : 50, part: "head", i: 0 }); }
      for (const p of this.pts) if (p.h > 4) out.push({ x: p.x, y: p.y, r: 36 * p.s, part: "body", i: p.i });
      if (!this.dead) for (const p of this.coilPts()) if (p.h > 10) out.push({ x: p.x, y: p.y, r: 34, part: "body", i: p.i });
      if (this.sting && this.sting.k > 0.6) for (const k of [0.5, 1]) { const p = this.stingAt(k); out.push({ x: p.x, y: p.y, r: 30, part: "body", i: 200 }); }
      return out;
    }
    damage(n, info) {
      if (this.dead) return 0;
      const open = this.state === "stun" ? 1.5 : this.state === "stuck" || this.state === "flat" ? 1.25 : 1;
      const dealt = Math.min(this.hp, Math.round(n * open * (info && info.part === "body" ? 0.65 : 1)));
      this.hp -= dealt;
      if (open === 1 && this.mode === "neck") this.sore = (this.sore || 0) + dealt;      // cut too often in its stance, it goes elsewhere
      const i = info && info.i != null ? info.i : 0;
      if (i >= 100) this.coilFlash = this.t + 0.09;
      else for (let j = Math.max(0, i - 1); j <= Math.min(SEG, i + 1); j++) this.flash[j] = 1;
      const q = this.hp / this.maxHp, ph = q > 0.62 ? 1 : q > 0.28 ? 2 : 3;
      if (ph > this.phase && this.hp > 0) {
        this.phase = ph;
        this.g.sfx("phase");
        this.g.fx.show(ph === 2 ? this.g.L("it's getting angry", "si sta arrabbiando") : this.g.L("it has lost its patience", "ha perso la pazienza"), "", 2);
        if (this.mode === "neck" && this.state !== "stun" && this.state !== "erupt") { this.set("roar"); this.say("roar"); this.bites = PHASE[ph].bites; }
      }
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }
    deathSpot() {
      const A = this.g.arena, p = this.teeth(60), at = A.at(this.s(this.toU(p.x, p.y)), 0);
      return { edge: this.f.edge, x: at.x, y: at.y };
    }
    remap(mx, my) {
      const A = this.g.arena, e = this.f.edge, r = this.hole / this.f.len;
      this.f = A.parts.find((q) => q.line && q.edge === e); this.hole = this.fit(r * this.f.len);
      this.sting = null; this.wave = []; this.trail = [];
      if (this.dead) { const p = this.at(this.hole, 44); this.H.x = p.x; this.H.y = p.y; this.mode = "neck"; } else { this.kp = null; this.next(); }
      this.layout();
    }

    // ---- picture ----
    backdrop(R, g) {
      const t = g.time;
      for (const [x, y, s, w] of [[0.24, 0.42, 6.4, 0.05], [0.73, 0.30, 4.4, -0.0727]])
        R.model(WHEEL, M.chain(M.move(g.W * x, g.H * y, -380), M.rz(t * w * 2), M.ry(0.25), M.scale(s)), { tint: [0.115, 0.105, 0.095] });
    }
    draw(R) {
      const t = this.t, H = this.H, st = this.state, fade = this.crumble || 0;
      if (this.sting && this.sting.k > 0.02) {
        const q = this.sting, l = [];
        for (let i = 0; i < 6; i++) { const p = this.stingAt((i + 0.6) / 6), v = this.dir(q.d * Math.sin(p.th), Math.cos(p.th)); l.unshift({ x: p.x, y: p.y, z: 14, a: v + Math.PI, side: q.d, s: 0.62 - i * 0.05, roll: 0.2, hide: p.h < -30 }); }
        // the scythe hangs from the first of the list, so draw it with its own heading
        F.serpentBody(R, l, { u: U, t });
        const e = this.stingAt(1), v = this.dir(q.d * Math.sin(e.th), Math.cos(e.th));
        R.model(F.serpentParts.tail, M.chain(F.serpentFrame(e.x, e.y, 14, v + Math.PI, q.d, U * 1.25, 0.1, 0), M.rz(-0.15)), {});
      }
      F.serpentBody(R, this.coilPts(), { u: U, t, fade });
      for (const w of this.wave) this.drawWave(R, w);
      if (this.mode === "none") return;
      F.serpentBody(R, this.pts, { u: U, t, fade, tail: true });
      const tremble = st === "stuck" ? Math.sin(t * 60) * 1.6 : 0;
      F.serpentHead(R, { x: H.x + tremble, y: H.y, z: 6, a: H.a, side: this.side, u: U, t, jaw: this.jaw, rage: this.rage, tongue: Math.max(this.tongue, this.jaw * 0.5), flash: this.flash[0], fade, tint: this.dead ? [0.7, 0.68, 0.66] : this.hot ? [1.12, 1, 0.94] : null });
      // warnings, readable from the corner of the eye
      if (st === "wind" || st === "spitUp" || st === "slamUp") { const p = this.teeth(40), n = { x: -this.f.dy, y: this.f.dx }; if (Math.sin(t * 44) > -0.3) R.word(p.x + n.x * 96, p.y + n.y * 96, st === "slamUp" ? "vvv" : "!!", "ember", 1); }
      if (st === "stun" || st === "stuck") for (let i = 0; i < 4; i++) { const a = t * 5 + i * 1.571, p = this.teeth(40), n = { x: -this.f.dy, y: this.f.dx }; R.word(p.x + n.x * 86 + Math.cos(a) * 58, p.y + n.y * 86 + Math.sin(a) * 16, st === "stun" ? "*" : "+", "gold", st === "stun" ? 1 : 0.55); }
    }
    drawWave(R, w) {
      const A = this.g.arena, k = Math.min(1, w.life * 3), dy = R.cellH() / this.g.S;
      for (let i = -3; i <= 3; i++) {
        const top = w.h * k * (1 - Math.abs(i) / 3.8);
        for (let h = 0; h < top; h += dy) { const p = A.at(w.s + i * 11, h); R.put(R.col(p.x), R.row(p.y), "#%*^"[Math.floor(Math.random() * 4)], h > top - dy * 1.5 ? "gold" : "amber", 1, 2); }
      }
    }
  }

  D.registerMonster("serpent", {
    name: { en: "The mechanical serpent", it: "Il serpente meccanico" },
    hint: { en: "Wait until it bites the ground: that is when it can be hurt the most.", it: "Aspetta che morda il terreno: è allora che lo si ferisce di più." },
    lines: {
      won: { en: "You beat the serpent", it: "Hai battuto il serpente" },
      paused: { en: "The serpent waits", it: "Il serpente attende" },
      lost: { en: "The serpent goes back underground. Try again whenever you like.", it: "Il serpente torna sottoterra. Riprova quando vuoi." }
    },
    create: (game, level) => new Serpent(game, level)
  });
  D.registerLevel({
    id: "serpent", order: 1, numeral: "I",
    name: { en: "The mechanical serpent", it: "Il serpente meccanico" },
    monster: "serpent", props: true
  });
  D.Serpent = Serpent;
})();
