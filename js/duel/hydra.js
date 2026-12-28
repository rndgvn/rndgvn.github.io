/*
  V, the three-headed hydra. One heavy body squatting on the edge and three heads that think for themselves:
  three open ports, each with its colour, its number on the collar and its own way of being unpleasant.
    :22   whip       it draws back and snaps like a whip; parried, it drops to the ground
    :80   fire       everything in the clear: a jet along the ground in which the request can be read. Jump it
    :443  bolts      scrambled characters, one after the other; a parried one flies back
          beam       a thin line follows him, stops, and a moment later the lightning runs along it
  From the second phase two heads strike in turn, and one may dive into the edge and come out behind him or from
  another side (tunnel). In the third all three do: the handshake, SYN, SYN-ACK, ACK, from three edges.
  Then the heads hang low and pant: that is when to hit them. A head that has taken enough closes: it lies on the
  ground for a few seconds, and whatever hits it there hurts more.
  The body has a frame (Ground): x runs to the right of whoever stands on that edge, y is the height above it.
  A head has one too: the body's, or the one of the edge it has come out of (h.trip).
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, rgb } = D.ascii, F = D.figures, { clamp, lerp, rnd, angDiff } = D.util, TAU = Math.PI * 2, HALF = Math.PI / 2;
  const U = 2.4, BU = 2.7, STEP = 13.2 * U, REACH = 104, FULL = 200, HIDE = 0.45;      // REACH: from the back of a skull to its teeth; FULL: what a head can take before it closes; HIDE: one cut often finds two heads, so the scales take their part
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, out = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
  const PACE = {
    1: { idle: 0.9, rest: 1.9, wind: 0.62, stuck: 0.85, bolts: 3, boltV: 520, flame: 800 },
    2: { idle: 0.6, rest: 1.7, wind: 0.52, stuck: 0.7, bolts: 4, boltV: 580, flame: 870 },
    3: { idle: 0.4, rest: 1.6, wind: 0.44, stuck: 0.6, bolts: 5, boltV: 640, flame: 940 }
  };
  // where each head likes to be, seen with the body looking to the right: on guard, tired, lying closed (shut), and out of the way when the first, the second or the third strikes.
  // mood: how fast and how far it sways. The first never keeps still, the second is heavy, the third hardly deigns to move
  const HEADS = [
    { id: "22", color: "green", mood: [3.1, 10], root: [56, 132, 0.95], shut: 264, watch: [170, 200], tired: [214, 78], aside: [[170, 200], [92, 272], [188, 150]] },
    { id: "80", color: "amber", mood: [1.3, 17], root: [0, 148, 1.65], shut: 118, watch: [36, 352], tired: [34, 226], aside: [[0, 364], [36, 352], [86, 232]] },
    { id: "443", color: "ice", mood: [0.8, 6], root: [-58, 130, 2.3], shut: -152, watch: [-158, 268], tired: [-140, 150], aside: [[-180, 264], [-176, 268], [-30, 420]] }
  ];
  const DOES = { whip: 0, tunnel: 0, fire: 1, bolts: 2, beam: 2 }, LASTS = { whip: 0.95, tunnel: 1.7, fire: 1.35, bolts: 1.15, beam: 1.15 }, NOISE = "#%&@$?!*";

  // an edge as whoever stands on it sees it
  class Ground extends D.Side {
    constructor(A, s) { super(A, s); this.rx = -this.dx; this.ry = -this.dy; }
    p(x, y) { return this.at(this.len - x, y || 0); }
    X(q) { return this.len - this.u(q.x, q.y); }
    Y(q) { return this.h(q.x, q.y); }
    S(x) { return this.s(this.len - x); }
    way(a) { const c = Math.cos(a), s = Math.sin(a); return { x: this.rx * c + this.nx * s, y: this.ry * c + this.ny * s }; }
    angle(w) { return Math.atan2(w.x * this.nx + w.y * this.ny, w.x * this.rx + w.y * this.ry); }
  }

  // the place it guards, far behind: three racks of servers, one for each port
  const RACK = (() => {
    const d = [], dot = (x, y, c) => d.push(x, y, 0, 0, 0, 1, c, c, c, 1);
    for (let y = -230; y <= 230; y += 6) for (const x of [-112, -106, 106, 112]) dot(x, y, 220);
    for (let r = 0; r <= 10; r++) for (let x = -112; x <= 112; x += 6) { dot(x, -230 + r * 46, r % 10 ? 130 : 230); if (r < 10 && x > 6 && x < 92) for (const y of [16, 26]) dot(x, -230 + r * 46 + y, 60); }
    return { data: d, n: d.length / 10, size: 5 };
  })();

  class Hydra {
    constructor(game) {
      const A = game.arena;
      this.g = game; this.hp = this.maxHp = 2600; this.dead = this.dying = false; this.phase = 1; this.skeleton = "hydra";
      this.t = 0; this.e = new Ground(A, A.project(game.startX, A.B)); this.x = this.e.fit(this.e.X({ x: game.startX, y: A.B }), 150); this.sink = 1; this.lost = 0; this.steps = 0; this.flash = 0; this.rounds = 0;
      this.d = this.foe().x > this.x ? 1 : -1; this.turn = this.d > 0 ? 0 : 1; this.last = ""; this.plan = []; this.wave = []; this.flames = []; this.beams = [];
      this.heads = HEADS.map((o, i) => ({ id: o.id, i, o, e: this.e, x: this.x, y: -160, pitch: 1.2, turn: this.turn, side: this.turn, z: -40, jaw: 0, jawTo: 0, hot: 0, hotTo: 0, light: 0.8, load: 0, flash: 0, act: null, trip: null, down: null, open: 0, pts: [], stub: null, k: i * 2.1 }));
      for (const id of Object.keys(F.hydraParts)) void F.hydraParts[id];     // made now, not in the middle of the fight
      this.set("enter"); this.bend();
    }
    set(s) { this.state = s; this.st = 0; this.done = false; }
    goTo(s) {                                                  // for the test page: out on that edge, tired
      this.e = new Ground(this.g.arena, s); this.x = this.e.fit(this.e.X(this.g.arena.at(s)), 170); this.sink = 0; this.plan = []; this.calm();
      const k = this.foe(); this.d = k.x > this.x ? 1 : -1; this.turn = this.d > 0 ? 0 : 1; this.set("rest"); this.need = 2.4;
      for (const h of this.heads) { const q = this.pose(h, k); h.x = q.x; h.y = q.y; h.turn = h.side = this.turn; h.pitch = -0.4; }
      this.bend();
    }

    // the knight, on the edge the body sits on
    foe() { const c = this.g.knight.center(); return { c, x: this.e.X(c), y: this.e.Y(c) }; }
    // the edge he is on
    under() { const A = this.g.arena, k = this.g.knight, c = k.center(); return new Ground(A, k.mode === "edge" ? k.s : A.project(c.x, c.y)); }
    get lit() { return this.heads.filter((h) => !h.down); }
    calm() { for (const h of this.heads) { h.act = null; h.trip = null; h.e = this.e; h.down = null; h.jawTo = h.hotTo = 0; h.stub = null; } this.flames = []; this.beams = []; this.wave = []; }
    tear(e, x, n, color) { const g = this.g, p = e.p(clamp(x, 0, e.len), 3); g.fx.chips(p.x, p.y, n, e.nx, e.ny, 560, color || "violet"); g.fx.chips(p.x, p.y, n >> 1, e.nx, e.ny, 380, "dim"); g.crack(e.S(x), 1, 80); }

    // ---- every step ----
    update(dt) {
      const g = this.g, x = (this.st += dt), P = PACE[this.phase], st = this.state;
      this.t += dt; this.flash = Math.max(0, this.flash - dt * 7);
      if (this.dead) { this.fall(dt); this.bend(); return; }
      const k = this.foe(), gone = this.far(k, dt);
      if (st === "enter") {
        if (x < 0.55) this.mole(this.e, this.x, dt, 0.3 + x);
        else { if (!this.done) { this.done = true; this.tear(this.e, this.x, 34); g.sfx("burst"); g.shake(12); } this.sink = 1 - out((x - 0.55) / 0.5); }
        for (const h of this.heads) { const at = 1.05 + h.i * 0.32; if (x > at && x - dt <= at) { g.sfx(["hiss", "roar", "buzz"][h.i]); const p = h.e.p(h.x, h.y); g.fx.ring(p.x, p.y, 20, 150, 0.4, h.o.color); } h.jawTo = x > at && x < at + 0.5 ? 1 : 0; }
        if (x > 2.25) this.stand(0.5);
      } else if (st === "roar") {
        for (const h of this.heads) { h.jawTo = h.hotTo = x < 0.95 ? 1 : 0; } if (Math.random() < dt * 12 && x < 0.9) { const h = this.heads[(Math.random() * 3) | 0], p = this.maw(h); if (!h.down) g.fx.ring(p.x, p.y, 16, 170, 0.4, h.o.color); }
        if (x > 1.15) this.stand(0.2);
      } else if (st === "stance") { this.creep(k, dt); if (gone) this.leave(); else if (x > this.wait) this.choose(k); }
      else if (st === "rest") { if (Math.random() < dt * 7) { const h = this.heads[(Math.random() * 3) | 0], p = this.maw(h); if (!h.down) g.fx.chips(p.x, p.y, 1, h.e.nx, h.e.ny, 120, "dim", ".:'"); } if (x > this.need) this.stand(P.idle * 0.6); }
      else if (st === "stun") { if (x > 2.5) this.stand(P.idle * 0.5); }
      else if (st === "shut") { if (this.lit.length) this.stand(P.idle); }
      else if (st === "sink") { this.sink = Math.min(1, x / 0.42); if (!this.done) { this.done = true; g.sfx("rumble"); this.tear(this.e, this.x, 14); } if (x > 0.5) this.arrive(); }
      else if (st === "rise") {
        if (x < 0.5) this.mole(this.e, this.x, dt, 0.3 + x); else { if (!this.done) { this.done = true; this.tear(this.e, this.x, 26); g.sfx("burst"); g.shake(9); } this.sink = 1 - out((x - 0.5) / 0.42); }
        if (x > 1.05) this.stand(P.idle * 0.4);
      } else {                                                 // a round of attacks
        this.creep(k, dt * 0.6);
        for (const q of this.plan) if (!q.on && x > q.at) { const h = this.heads[DOES[q.n]]; if (h.down) q.on = true; else if (!h.act && !h.trip) { q.on = true; this.begin(h, q.n); } }
        if (this.plan.every((q) => q.on) && !this.heads.some((h) => (h.act && !h.act.late) || (h.trip && h.trip.step < 4))) { this.set("rest"); this.need = this.long ? 3.1 : P.rest; this.long = false; }
      }
      if (st !== "enter" && st !== "sink" && st !== "rise") this.sink = Math.max(0, this.sink - dt * 2.5);      // stunned half way down, it comes up again
      if (st !== "stun" && st !== "shut" && st !== "enter" && !this.lit.length) { this.plan = []; this.set("shut"); g.sfx("gate"); }
      if (Math.abs(k.x - this.x) > 46 && st !== "rest" && st !== "sink") this.d = k.x > this.x ? 1 : -1; this.turn += clamp((this.d > 0 ? 0 : 1) - this.turn, -dt * 3.4, dt * 3.4);
      for (const h of this.heads) this.head(h, k, dt);
      this.burn(dt); this.zap(dt); this.bend();
    }
    stand(wait) { this.wait = wait; this.set("stance"); }
    mole(e, x, dt, k) { const g = this.g; g.crack(e.S(x), Math.min(1, k), 90); if (Math.random() < dt * 40) { const p = e.p(clamp(x + rnd(-50, 50), 0, e.len), 2); g.fx.chips(p.x, p.y, 1, e.nx, e.ny, 250, "dim", ".:'^"); } if (!this.told || this.t - this.told > 0.7) { this.told = this.t; g.sfx("rumble"); } }
    // it drags itself toward him, one heavy step at a time
    creep(k, dt) {
      const gap = Math.abs(k.x - this.x), want = this.lit.length < 3 ? 0 : gap > 285 ? Math.min(2, gap / 285) : gap < 120 ? -0.6 : 0, x = this.e.fit(this.x + this.d * want * (62 + this.phase * 14) * dt, 140), w = x - this.x;
      this.x = x; this.steps += Math.abs(w) / 46; if (Math.floor(this.steps) !== this.stepped) { if (this.stepped != null && w) { const p = this.e.p(x + this.d * 120, 2); this.g.fx.chips(p.x, p.y, 3, this.e.nx, this.e.ny, 200, "dim", ".:'"); this.g.sfx("land"); } this.stepped = Math.floor(this.steps); }
      for (const h of this.heads) if (h.trip) h.trip.stub += w;
    }
    // has he been on another side, or a long way off, for a while?
    far(k, dt) { const u = this.under(); this.lost = u.edge !== this.e.edge || Math.abs(k.x - this.x) > 600 ? this.lost + dt : 0; return this.lost > 0.3; }
    leave() { this.lost = 0; this.set("sink"); }
    arrive() {
      this.e = this.under(); const k = this.foe(), L = this.e.len, side = k.x < L / 2 ? 1 : -1; this.x = this.e.fit(k.x + side * 265, 150); this.d = k.x > this.x ? 1 : -1; this.turn = this.d > 0 ? 0 : 1;
      for (const h of this.heads) { h.act = h.trip = h.stub = null; h.e = this.e; h.x = this.x; h.y = -170; h.turn = h.side = this.turn; if (h.down) Object.assign(h.down, { e: this.e, at: null }); } this.set("rise");
    }

    on(ev) { if (ev === "fall" && !this.dead && this.sink < 0.1) { this.plan = []; this.set("roar"); this.g.sfx("roar"); } }      // he is down: all three want to be heard

    // ---- what comes next ----
    choose(k) {
      const ph = this.phase, open = (n) => !this.heads[DOES[n]].down, all = ["whip", "fire", "bolts", "beam"].concat(ph > 1 ? ["tunnel"] : []).filter(open), wish = this.wish; this.wish = null; this.rounds++; this.long = false;
      if ((wish === "handshake" || (ph === 3 && this.rounds > (this.shaken == null ? 0 : 3))) && this.lit.length === 3) { this.handshake(); return; }
      if (!all.length) return;
      const list = [], n = ph === 1 ? 1 + (this.rounds & 1) : ph; let at = 0;                    // never the same head twice in a row, if there is another one open
      while (list.length < n) { const prev = list.length ? DOES[list[list.length - 1]] : -1, other = all.filter((q) => DOES[q] !== prev), fresh = other.filter((q) => !list.includes(q) && (list.length || q !== this.last)), from = fresh.length ? fresh : other.length ? other : all; list.push(!list.length && all.includes(wish) ? wish : from[(Math.random() * from.length) | 0]); }
      this.plan = list.map((q) => { const p = { n: q, at }; at += LASTS[q] * [1, 0.8, 0.64][ph - 1]; return p; }); const first = (this.last = list[0]);
      this.set(first);
    }
    begin(h, n) {
      const g = this.g; h.hotTo = 1;
      if (n === "tunnel") { const u = this.under(), kx = u.X(this.g.knight.center()), over = Math.random() < 0.45; this.dive(h, over ? this.facing(u, kx, 0) : { e: u, x: u.fit(kx + (u.edge === this.e.edge ? this.d : Math.random() < 0.5 ? 1 : -1) * 205, 60) }, "whip", 0, 0.62); return; }
      h.act = { n, t: 0, step: 0, sent: 0 }; g.sfx(n === "whip" ? "rattle" : n === "fire" ? "hiss" : "squeak");
    }
    // places to come out of: 0 the edge opposite to his, -1 and 1 the ones at his sides, high above his own
    facing(u, x, side, high) {
      const A = this.g.arena, ring = ["floor", "left", "ceiling", "right"], name = ring[(ring.indexOf(u.edge) + 2) % 4], far = new Ground(A, A.sOn(name, 0.5));
      if (!side) return { e: far, x: far.fit(far.X(u.p(clamp(x, 0, u.len), 0)), 60), roll: Math.PI };
      const p = u.p(side < 0 ? -58 : u.len + 58, high), e = new Ground(A, A.project(p.x, p.y)); return { e, x: e.fit(e.X(p), 14) };
    }
    handshake() {
      const u = this.under(), x = u.X(this.g.knight.center()), near = x < u.len / 2 ? -1 : 1, [ssh, http, tls] = this.heads;
      this.shaken = true; this.rounds = 0; this.plan = []; this.long = true; this.set("handshake"); this.g.sfx("roar"); this.g.fx.show("SYN / SYN-ACK / ACK", "", 1.8);
      this.dive(ssh, this.facing(u, x, near, 215), "whip", 0, 0.95); this.dive(tls, this.facing(u, x + near * -170, 0), "beam", 0.45, 0.95); this.dive(http, Object.assign(this.facing(u, x, -near, 92), { run: u }), "fire", 1.15, 0.95);
    }
    // a head goes down in front of the body and comes out somewhere else: 0 down, 1 under, 2 out, 3 there, 4 back, 5 home
    dive(h, to, act, wait, under) { h.act = null; h.hotTo = 1; h.trip = { to, act, wait, under, from: this.under(), step: 0, t: 0, stub: this.x + this.d * [150, 95, -165][h.i], x: h.x, y: h.y }; h.jawTo = 0; this.g.sfx("whoosh"); }
    travel(h, dt) {
      const g = this.g, q = h.trip, next = (n) => { q.step = n; q.t = 0; }; q.t += dt;
      if (q.step === 0) {
        const k = q.t / 0.42; h.x = lerp(q.x, q.stub, smooth(k * 1.3)); h.y = lerp(q.y, -120, k * k) + Math.sin(Math.min(1, k) * Math.PI) * 70; this.look(h, k < 0.3 ? 0.4 : -1.45, dt, 16);
        if (h.y < 30 && !q.hit) { q.hit = true; this.tear(this.e, q.stub, 14, h.o.color); g.sfx("burst"); g.shake(5); }
        if (k >= 1) { next(1); h.stub = q.stub; h.e = q.to.e; h.x = q.to.x; h.y = -130; }
      } else if (q.step === 1) {
        this.mole(q.to.e, q.to.x, dt, 0.35 + q.t); if (q.to.e.edge === this.e.edge) g.crack(this.e.S(lerp(q.stub, q.to.x, clamp(q.t / (q.under * 0.6), 0, 1))), 0.5, 40);
        if (q.t > q.under) { next(2); this.tear(q.to.e, q.to.x, 18, h.o.color); g.sfx("burst"); g.shake(6); h.jawTo = 0.7; }
      } else if (q.step === 2) { const w = this.pose(h, this.foe()); h.x = q.to.x; h.y = lerp(-130, w.y, out(q.t / 0.3)); this.look(h, w.a, dt, 12); if (q.t > 0.34) next(3); }
      else if (q.step === 3) { if (!h.act) { if (q.sent) { next(4); h.jawTo = h.hotTo = 0; } else if (q.t > q.wait) { q.sent = true; h.act = { n: q.act, t: 0, step: 0, sent: 0, away: true }; const p = this.over(h, 96); if (this.state === "handshake") g.fx.word(p.x, p.y, ["SYN", "ACK", "SYN-ACK"][h.i], "white", 1); } } }
      else if (q.step === 4) { h.y -= 900 * dt; h.x += (q.to.x - h.x) * Math.min(1, dt * 12); if (h.y < -130) { next(5); h.e = this.e; h.x = q.stub; h.y = -130; h.stub = null; this.tear(this.e, q.stub, 8, "dim"); } }
      else { const w = this.pose(h, this.foe()); this.ease(h, w.x, w.y, dt, 9); this.look(h, HALF * 0.8, dt, 9); if (q.t > 0.3) h.trip = null; }
    }

    // ---- one head ----
    // where it would like to be: { x, y, a: where it looks }
    pose(h, k) {
      const st = this.state, o = h.o, f = lerp(1, -1, this.turn), t = this.t + h.k, look = Math.atan2(h.e.Y(k.c) - h.y, h.e.X(k.c) - h.x);
      if (h.trip) { const fire = h.trip.act === "fire"; return { x: h.trip.to.x, y: fire ? 34 : 128 + Math.sin(t * 5) * 6, a: fire ? HALF : look }; }
      const busy = this.heads.find((q) => q !== h && (q.act || (q.trip && q.trip.step < 1)) && !(q.act && q.act.late)), low = st === "rest" || st === "shut", w = low ? o.tired : busy ? o.aside[busy.i] : o.watch;
      const [pace, wide] = low ? [2.2, 6] : o.mood; let x = this.x + w[0] * f + Math.sin(t * pace) * wide, y = w[1] + Math.sin(t * pace * 1.4 + 1) * wide * 0.8, a = look;
      if (low) a = this.d > 0 ? -0.42 + Math.sin(t * 5) * 0.05 : Math.PI + 0.42 + Math.sin(t * 5) * 0.05;
      if (st === "roar" || st === "enter") { y += 26; a = this.d > 0 ? 0.35 : Math.PI - 0.35; }
      if (st === "stun") { const v = this.heads.find((q) => q.down); if (v && v !== h) a = Math.atan2(v.y - h.y, v.x - h.x); }      // the other two look at the one that fell
      if (Math.cos(a) > 0) a = clamp(a, -0.5, 0.45); else a = Math.PI - clamp(angDiff(Math.PI, a), -0.5, 0.45);      // in profile a head can be told at once
      if (this.sink > 0.02) { x = lerp(x, this.x + w[0] * f * 0.4, this.sink); y = lerp(y, -190, smooth(this.sink * 1.15)); a = lerp(a, HALF, this.sink); }
      return { x, y, a };
    }
    // turns toward an angle of its frame: to the right or to the left, never upside down
    look(h, a, dt, k) {
      const c = Math.cos(a); if (Math.abs(c) > 0.16) h.side = c > 0 ? 0 : 1; else if (h.trip && h.trip.to.run) h.side = h.trip.to.x < h.e.len / 2 ? 1 : 0;
      const want = Math.atan2(Math.sin(a) * 0.913, Math.max(0.05, h.side ? -c : c)); h.turn += clamp(h.side - h.turn, -dt * 5.5, dt * 5.5); h.pitch += (want - h.pitch) * (1 - Math.exp(-dt * k));
    }
    heading(h) { return Math.atan2(Math.sin(h.pitch), Math.cos(F.hydraYaw(h.turn)) * Math.cos(h.pitch)); }
    ease(h, x, y, dt, k) { const q = 1 - Math.exp(-dt * k); h.x += (x - h.x) * q; h.y += (y - h.y) * q; }
    maw(h, r) { const a = this.heading(h); return h.e.p(h.x + Math.cos(a) * (r || REACH), h.y + Math.sin(a) * (r || REACH) - 10); }
    over(h, d) { const a = this.heading(h), p = h.e.p(h.x + Math.cos(a) * 45, h.y + Math.sin(a) * 45), n = h.trip && h.trip.step > 1 && h.trip.step < 5 ? h.trip.from : h.e; return { x: p.x + n.nx * d, y: p.y + n.ny * d }; }
    head(h, k, dt) {
      h.flash = Math.max(0, h.flash - dt * 7); h.open = Math.max(0, h.open - dt);
      h.jaw += (h.jawTo - h.jaw) * Math.min(1, dt * 14); h.hot += (h.hotTo - h.hot) * Math.min(1, dt * 9);
      const on = h.act || h.trip, busy = this.heads.some((q) => q !== h && (q.act || q.trip)), z = h.down ? -34 : on ? 2 : busy ? -58 : -34 - h.i * 6, l = h.down ? 0.85 : on ? 1.12 : busy ? 0.5 : this.state === "rest" ? 0.86 : 0.8;
      h.z += (z - h.z) * Math.min(1, dt * 8); h.light += (l - h.light) * Math.min(1, dt * 9);
      if (h.down) { this.limp(h, dt); return; }
      if (h.trip) { this.travel(h, dt); if (!h.act || !h.trip) return; }
      if (h.act) { this["do_" + h.act.n](h, h.act, k, dt); return; }
      const w = this.pose(h, k), st = this.state; if (st === "rest" || st === "shut") h.jawTo = 0.3 + Math.sin(this.t * 7 + h.k) * 0.18; else if (st === "stance" || st === "stun") h.jawTo = Math.sin(this.t * 1.7 + h.k * 3) > 0.93 ? 0.5 : 0.06;
      if (st !== "roar") h.hotTo = 0; this.ease(h, w.x, w.y, dt, st === "sink" ? 15 : st === "rise" || st === "enter" ? 7 : 6); this.look(h, w.a, dt, 8);
    }

    // :22, the whip
    do_whip(h, q, k, dt) {
      const g = this.g, P = PACE[this.phase], w = this.pose(h, k), wind = (q.wind = q.away ? P.wind * 0.75 : P.wind); q.t += dt;
      const kx = h.e.X(k.c), ky = h.e.Y(k.c), done = () => { h.act = null; h.jawTo = h.hotTo = 0; };
      if (q.step === 0) {
        const a = Math.atan2(ky - w.y, kx - w.x), b = smooth(q.t / wind) * 82; h.jawTo = smooth(q.t / wind); this.ease(h, w.x - Math.cos(a) * b, w.y - Math.sin(a) * b * 0.5 + 12, dt, 13); if (q.t < wind - 0.21) { q.at = [kx, ky]; this.look(h, Math.atan2(ky - h.y, kx - h.x) + Math.sin(q.t * 60) * 0.03, dt, 14); }
        if (q.t > wind) { const dx = q.at[0] - h.x, dy = q.at[1] - 36 - h.y, l = Math.hypot(dx, dy) || 1; Object.assign(q, { step: 1, t: 0, a: Math.atan2(dy, dx), v: 1350, run: 0, max: Math.max(70, l - REACH + 60) }); h.jawTo = 1; g.sfx("whoosh"); }
      } else if (q.step === 1) {
        q.v = Math.min(2500, q.v + 8500 * dt); const d = q.v * dt; q.run += d; h.x += Math.cos(q.a) * d; h.y += Math.sin(q.a) * d; this.look(h, q.a, dt, 60);
        const p = h.e.p(h.x + Math.cos(q.a) * REACH, h.y + Math.sin(q.a) * REACH), v = h.e.way(q.a), r = g.strike({ x: p.x, y: p.y, r: 35, dmg: 16, dx: v.x, dy: v.y, knock: 620, kind: "bite", onParry: () => { g.fx.word(p.x, p.y - 60, g.L("access denied", "accesso negato"), "green", 1.2); this.stun(h); } });
        if (r === "parry") return;
        const ground = g.arena.inside(p.x, p.y) < 12;
        if (r !== "miss" || ground || q.run > q.max) {
          h.jaw = 0.1; h.jawTo = 0; h.hotTo = 0; g.sfx("bite");
          if (r === "miss" && ground) { const e = new Ground(g.arena, g.arena.project(p.x, p.y)), o = e.p(e.X(p), 2); g.fx.chips(o.x, o.y, 14, e.nx, e.ny, 420, "green"); g.crack(e.S(e.X(p)), 0.9, 56); g.shake(7); g.sfx("clang"); q.step = 2; q.t = 0; } else { q.step = 3; q.t = 0; }
        }
      } else if (q.step === 2) { q.late = true; h.pitch += Math.sin(q.t * 40) * dt * 1.4 * smooth(q.t * 3 - 0.8); if (q.t > P.stuck) { q.step = 3; q.t = 0; } }      // its teeth are stuck in the edge
      else { q.late = true; this.ease(h, w.x, w.y, dt, 9); this.look(h, w.a, dt, 8); if (q.t > 0.32) done(); }
    }

    // :80, in the clear
    do_fire(h, q, k, dt) {
      const g = this.g, P = PACE[this.phase], wind = (q.wind = P.wind + 0.34), u = q.away ? h.trip.to.run : this.e; q.t += dt;
      if (q.away) { const w = this.pose(h, k); this.ease(h, w.x, w.y - 20 * smooth(q.t / wind), dt, 10); }
      else { const d = q.d || (q.d = this.d), gap = (k.x - this.x) * d; this.ease(h, this.x + d * clamp(gap - 245, 30, 178) - (q.ready && !q.step ? d * 26 : 0), 82, dt, q.step ? 14 : 7); this.look(h, d > 0 ? -0.1 : Math.PI + 0.1, dt, 10); }
      h.jawTo = q.step || q.ready ? 1 : 0.35; h.hotTo = q.step || q.ready ? 1 : 0.3;
      if (q.step === 0) {
        if (!q.ready && q.t > wind - 0.3) { q.ready = true; const p = this.maw(h); g.sfx("squeak"); g.fx.ring(p.x, p.y, 90, 8, 0.28, "amber"); }      // the mouth opens wide: now is the time to jump
        const p = this.maw(h), v = u.way(0); if (Math.random() < dt * 60) { const a = Math.random() * TAU, r = rnd(60, 110); g.fx.parts.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 4, vy: -Math.sin(a) * r * 4, life: 0.24, max: 0.5, c: [255, 170, 70], g: 0 }); }      // it draws breath
        if (q.t > wind) { const to = h.e.way(this.heading(h)), dir = to.x * v.x + to.y * v.y > 0 ? 1 : -1; q.step = 1; q.t = 0; q.times = (q.times || 0) + 1; this.flames.push({ e: u, x: u.X(p), dir, t: 0, v: P.flame, len: 0.36, max: q.away ? u.len + 120 : 330 + this.phase * 30, h, y0: clamp(u.Y(p), 30, 74), text: ["GET / HTTP/1.1  Host: rnd  ", "POST /knight  Cookie: none  "][(q.times - 1) & 1] }); g.sfx("burst"); g.sfx("sweep"); g.shake(6); }
      } else if (q.t > 0.52) { if (this.phase === 3 && !q.away && q.times < 2) { q.step = 0; q.ready = false; q.t = wind - 0.42; } else { q.late = true; h.jawTo = 0.2; h.hotTo = 0; if (q.t > 0.75) h.act = null; } }
    }
    // the tongues of fire on their way along an edge (this.wave: where they have got to, for the simulated player)
    burn(dt) {
      const g = this.g, k = g.knight; this.wave = [];
      for (const f of this.flames) {
        f.t += dt; const front = Math.min(f.max, f.v * f.t), back = Math.max(0, f.v * (f.t - f.len)); f.front = front; f.back = back; if (back >= f.max) { f.gone = true; if (!f.hit) { const p = f.e.p(clamp(f.x + f.dir * f.max * 0.8, 40, f.e.len - 40), 110); g.fx.word(p.x, p.y, "404", "amber", 0.9); } continue; }
        const c = k.center(), x = (f.e.X(c) - f.x) * f.dir; if (front < f.max) this.wave.push({ s: f.e.S(f.x + f.dir * front) }); if (Math.random() < dt * 50) { const p = f.e.p(clamp(f.x + f.dir * lerp(back, front, Math.random()), 0, f.e.len), 20); g.fx.chips(p.x, p.y, 1, f.e.nx, f.e.ny, 300, Math.random() < 0.5 ? "ember" : "amber", "'^*:."); }
        if (f.hit || x < back - 16 || x > front + 10 || x < -30) continue;
        const p = f.e.p(f.x + f.dir * clamp(x, 0, front), 36), v = f.e.way(f.dir > 0 ? 0 : Math.PI), r = g.strike({ x: p.x, y: p.y, r: 26, dmg: 16, dx: v.x, dy: v.y, knock: 480, kind: "fire", onParry: () => { f.gone = true; g.fx.word(p.x, p.y - 70, "403", "amber", 1.2); if (!f.h.down) this.stun(f.h); } });
        if (r !== "miss") { f.hit = true; if (r === "hit") g.fx.word(p.x, p.y - 70, "200 OK", "amber", 1.1); }
      }
      this.flames = this.flames.filter((f) => !f.gone);
    }

    // :443, scrambled
    do_bolts(h, q, k, dt) {
      const g = this.g, P = PACE[this.phase], f = lerp(1, -1, this.turn); q.t += dt; h.jawTo = clamp(q.t / 0.4, 0, 1); h.hotTo = 1;
      this.ease(h, this.x + h.o.aside[2][0] * f - (q.kick || 0) * f, h.o.aside[2][1], dt, 9); q.kick = Math.max(0, (q.kick || 0) - dt * 160); this.look(h, Math.atan2(k.y - h.y, k.x - h.x), dt, 12);
      if (q.sent < P.bolts && q.t > P.wind + q.sent * (0.24 - this.phase * 0.025)) {
        const p = this.maw(h), a = Math.atan2(k.c.y - p.y, k.c.x - p.x) + [0, 0.17, -0.17, 0.08, -0.08][q.sent]; q.sent++; q.kick = 30; g.sfx("zap"); g.shake(2);
        g.spawnShot({ hostile: true, src: "bolt", kind: "bolt", x: p.x, y: p.y, vx: Math.cos(a) * P.boltV, vy: Math.sin(a) * P.boltV, r: 16, dmg: 9, knock: 300, life: 4, draw: this.bolt });
      }
      if (q.sent >= P.bolts) { q.late = true; if (q.t > P.wind + P.bolts * 0.2 + 0.35) { h.act = null; h.jawTo = h.hotTo = 0; } }
    }
    bolt(R, s) {
      const mine = !s.hostile, l = []; for (let i = 0; i < 9; i++) { const a = i * 0.7 + s.spin * 2, r = i ? 9 : 0, c = mine ? [255, 214, 120] : [190, 244, 255]; l.push(s.x + Math.cos(a) * r - s.vx * 0.004 * i, s.y + Math.sin(a) * r - s.vy * 0.004 * i, 24, 0, 0, 1, c[0], c[1], c[2], 1); }
      R.points(l, 6); const c = R.col(s.x), r = R.row(s.y);
      for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) * 1.4 < 2.9) R.put(c + i, r + j, NOISE[(Math.random() * NOISE.length) | 0], mine ? "gold" : i || j ? "ice" : "white", 1, 4);
    }
    do_beam(h, q, k, dt) {
      const g = this.g, P = PACE[this.phase], f = lerp(1, -1, this.turn), aim = P.wind + 0.32, lock = (q.lock = aim + 0.42 - this.phase * 0.03); q.t += dt; h.jawTo = clamp(q.t / 0.5, 0, 0.8); h.hotTo = 1;
      const w = q.away ? this.pose(h, k) : { x: this.x + h.o.aside[2][0] * f, y: h.o.aside[2][1] }; this.ease(h, w.x, w.y, dt, 9);
      const p = this.maw(h), a = Math.atan2(k.c.y - p.y, k.c.x - p.x); if (q.a == null) q.a = a;
      if (q.t < aim) q.a += clamp(angDiff(a, q.a), -dt * 5, dt * 5); else if (!q.set) { q.set = true; g.sfx("tick"); }
      this.look(h, h.e.angle({ x: Math.cos(q.a), y: Math.sin(q.a) }), dt, 14); q.line = { x: p.x, y: p.y, a: q.a, set: q.set };
      if (q.t > lock && !q.shot) { q.shot = true; q.line = null; this.beams.push({ x: p.x, y: p.y, a: q.a, t: 0, h }); g.sfx("zap"); g.sfx("burst"); g.shake(9); }
      if (q.shot) { q.line = null; if (q.t > lock + 0.26 && this.phase === 3 && !q.away && !q.again) Object.assign(q, { again: true, shot: false, set: false, t: aim - 0.34 }); else if (q.t > lock + 0.3) { q.late = true; h.jawTo = h.hotTo = 0; if (q.t > lock + 0.5) h.act = null; } }
    }
    // the lightning, until it meets an edge
    zap(dt) {
      const g = this.g, A = g.arena, c = g.knight.center();
      for (const b of this.beams) {
        const vx = Math.cos(b.a), vy = Math.sin(b.a); if (!b.t) { b.len = Math.min(vx > 0 ? (A.R - b.x) / vx : vx < 0 ? (A.L - b.x) / vx : 1e9, vy > 0 ? (A.B - b.y) / vy : vy < 0 ? (A.T - b.y) / vy : 1e9); const x = b.x + vx * b.len, y = b.y + vy * b.len, n = A.at(A.project(x, y)); g.fx.chips(x, y, 16, n.nx, n.ny, 460, "ice", NOISE); g.crack(A.project(x, y), 0.9, 60); }
        b.t += dt; if (b.hit || b.t > 0.14) continue;
        const l = clamp((c.x - b.x) * vx + (c.y - b.y) * vy, 0, b.len); if (g.strike({ x: b.x + vx * l, y: b.y + vy * l, r: 15, dmg: 17, dx: vx, dy: vy, knock: 560, kind: "beam", onParry: () => { g.fx.word(c.x, c.y - 130, g.L("invalid certificate", "certificato non valido"), "ice", 1.2); if (!b.h.down) this.stun(b.h); } }) !== "miss") b.hit = true;
      }
      this.beams = this.beams.filter((b) => b.t < 0.26);
    }

    // ---- heads that fall ----
    drop(h, time, stun) {
      const away = h.trip && h.trip.step > 1 && h.trip.step < 5, u = away ? this.under() : this.e;
      h.down = { t: 0, time, stun, e: u, side: Math.cos(h.e.angle(u.way(0)) - this.heading(h)) > 0 ? 0 : Math.PI }; h.act = null; h.jawTo = 0.55; h.hotTo = h.hot = 0;
      if (away) Object.assign(h.trip, { step: 3, sent: true }); else { h.trip = h.stub = null; h.e = this.e; }      // one that has come out elsewhere stays there until it wakes up
    }
    stun(h) {
      const g = this.g; h = h || this.heads[0]; this.plan = []; this.drop(h, 2.5, true); g.sfx("clang"); g.shake(10); this.set("stun");
      for (const q of this.heads) if (q !== h && !q.down) { q.act = null; q.jawTo = q.hotTo = 0; if (q.trip) { if (q.trip.step >= 1 && q.trip.step < 4) { q.trip.step = 4; q.trip.t = 0; } else if (!q.trip.step) q.trip = null; } }
    }
    close(h) {
      const g = this.g, p = h.e.p(h.x, Math.max(30, h.y)); h.load = 0; this.drop(h, 4.8, false); g.sfx("gate"); g.sfx("thunk"); g.shake(8); g.fx.ring(p.x, p.y, 120, 12, 0.35, h.o.color);
      this.plan = this.plan.filter((q) => q.on || DOES[q.n] !== h.i);
    }
    limp(h, dt) {
      const g = this.g, q = h.down, u = q.e, p = h.e.p(h.x, h.y); q.t += dt;
      let x = u.X(p), y = u.Y(p); const low = h.trip ? 40 : 40 - this.sink * 260;
      if (!h.trip) { if (q.at == null) { q.at = u.fit(this.x + this.d * (q.stun ? clamp((x - this.x) * this.d, 110, 262) : h.o.shut), 50); q.side = q.at > this.x ? 0 : Math.PI; } x += (q.at - x) * Math.min(1, dt * 6); }
      q.v = (q.v || 0) - 2300 * dt; y += q.v * dt; if (y < low) { if (!q.hit) { q.hit = true; const o = u.p(x, 2); g.fx.chips(o.x, o.y, 12, u.nx, u.ny, 340, "dim"); g.sfx("land"); g.shake(5); } y = low; q.v = 0; }
      const n = u.p(clamp(x, 20, u.len - 20), y); h.x = h.e.X(n); h.y = h.e.Y(n); this.look(h, h.e.angle(u.way(q.side + (q.side ? 0.07 : -0.07))), dt, 9); h.jawTo = q.stun ? 0.4 + Math.sin(q.t * 9) * 0.1 : 0.5;
      if (q.t > q.time) { h.down = null; h.open = 0.9; h.jawTo = 0; g.sfx("squeak"); if (h.trip) { h.trip.step = 4; h.trip.t = 0; } }
    }

    // ---- the end: one port after the other, then the body goes under ----
    fall(dt) {
      const g = this.g, x = this.st;
      if (this.state !== "dying" && this.state !== "dead") {
        const u = this.under(), kx = u.X(g.knight.center()), near = u.edge === this.e.edge && this.sink < 0.4 && Math.abs(kx - this.x) < 430; this.plan = [];
        for (const h of this.heads) { const away = h.trip && h.trip.step > 0 && h.trip.step < 5; if (away || !near) { h.y = -140; h.x = this.x; } h.pitch = clamp(h.pitch, -1.2, 1.2); }
        this.calm(); if (!near) { this.e = u; this.sink = 1; this.x = u.fit(kx + (kx < u.len / 2 ? 1 : -1) * 240, 200); this.tear(u, this.x, 24); for (const h of this.heads) { h.e = u; h.x = this.x; h.y = -140; } }
        this.end = this.e.fit(this.x + (kx > this.x ? 1 : -1) * 40, 200); const w = this.e.p(this.end, 0), flat = this.e.edge === "floor" || this.e.edge === "ceiling";
        this.lie = flat ? (w.x / g.W < 0.5 ? 1 : -1) * (this.e.edge === "ceiling" ? -1 : 1) : this.e.edge === "left" ? -1 : 1;      // the side on which the bones will lie (tableau.js)
        this.set("dying"); this.dying = true; g.sfx("roar"); g.shake(12); this.vy = [0, 0, 0]; return;
      }
      if (this.state !== "dying") return;
      const L = this.lie, spot = [[-128, 40, L > 0 ? Math.PI : 0], [-30, 46, L > 0 ? -0.04 : Math.PI + 0.04], [84, 38, L > 0 ? 0 : Math.PI]];
      for (const h of this.heads) {
        const at = [0.55, 1.4, 0.95][h.i], s = spot[h.i]; h.jaw += ((x < at ? 1 : 0.22) - h.jaw) * Math.min(1, dt * 12); h.hot = x < at ? 1 : 0; h.z += ((h.i === 1 ? -6 : -44) - h.z) * Math.min(1, dt * 6); h.light = x < at ? 1.1 : 0.6; h.flash = Math.max(0, h.flash - dt * 7);
        if (x < at) { const t = this.t * 15 + h.k; this.ease(h, this.x + (h.o.watch[0] * 0.8 + Math.sin(t) * 46) * lerp(1, -1, this.turn), h.o.watch[1] + Math.cos(t * 0.8) * 34, dt, 12); this.look(h, HALF + Math.sin(t) * 0.9, dt, 12); if (Math.random() < dt * 9) { const p = this.maw(h, 50); g.fx.spark(p.x, p.y, 10, h.o.color, 460, { g: 700 }); h.flash = 1; } }
        else {
          this.ease(h, this.end + s[0] * L, h.y, dt, 9); this.vy[h.i] -= 2600 * dt; h.y += this.vy[h.i] * dt; this.look(h, s[2], dt, 10);
          if (h.y < s[1]) { h.y = s[1]; this.vy[h.i] = 0; if (!h.over) { h.over = true; h.dead = true; const p = this.e.p(h.x, 2), w = this.e.p(this.end + s[0] * L, 128 + h.i * 34); g.fx.chips(p.x, p.y, 16, this.e.nx, this.e.ny, 420, h.o.color); g.fx.word(w.x, w.y, ":" + h.id + g.L(" CLOSED", " CHIUSA"), h.o.color, 1.5); g.sfx("gate"); g.sfx("burst"); g.shake(10); } }
        }
      }
      if (x > 1.75) { if (!this.done) { this.done = true; g.sfx("rumble"); } this.sink = Math.max(this.sink, smooth((x - 1.75) / 0.75)); if (Math.random() < dt * 40) { const p = this.e.p(this.x + rnd(-130, 130), 2); g.fx.chips(p.x, p.y, 2, this.e.nx, this.e.ny, 260, "dim"); g.crack(this.e.S(this.x + rnd(-100, 100)), 0.6, 60); } }
      if (x > 2.55) { this.sink = 1; this.set("dead"); this.dying = false; }
    }

    // ---- shape: the necks, bent between the body (or a hole in an edge) and the skulls ----
    root(h) { const r = h.o.root, f = lerp(1, -1, this.turn); return { x: this.x + r[0] * f, y: r[1] - 24 - this.sink * 330, a: lerp(r[2], Math.PI - r[2], this.turn) }; }
    bend() {
      for (const h of this.heads) {
        const a = this.heading(h), H = { x: h.x, y: h.y }, r = this.root(h), step = STEP; h.back = null;
        if (this.dead && this.sink > 0.4) { const s = this.end + this.lie * (150 + h.i * 34); h.pts = F.hydraCurve(H, a, { x: s, y: -46 }, HALF, step); continue; }
        if (h.stub != null) { h.pts = F.hydraCurve(H, a, { x: h.trip ? h.trip.to.x : h.x, y: -70 }, HALF, step, 0.8); h.back = F.hydraCurve({ x: h.stub, y: -50 }, -HALF, r, r.a, step); continue; }
        h.pts = F.hydraCurve(H, a, r, r.a, step);
      }
    }

    // ---- being hit ----
    hittables() {
      const out = [], A = this.g.arena, c = this.g.knight.center(), add = (p, r, part, i, id) => { if (A.inside(p.x, p.y) > -8) out.push({ x: p.x, y: p.y, r, part, i, id }); };
      for (const h of this.heads) {
        if (h.y > -30) for (const d of [28, 78]) add(this.maw(h, d), d > 50 ? 30 : 36, "head", h.i, h.id);
        h.pts.forEach((p, i) => { if (i & 1 && p.y > 6) add(h.e.p(p.x, p.y), 21, "body", h.i, h.id); }); if (h.back) h.back.forEach((p, i) => { if (i & 1 && p.y > 6) add(this.e.p(p.x, p.y), 21, "body", h.i, h.id); });
      }
      // the body counts only when no head is near him: one cut, one thing understood
      if (this.sink < 0.6 && !this.dead && !out.some((q) => q.part === "head" && Math.hypot(q.x - c.x, q.y - c.y) < 126 + q.r)) for (const [x, y, r] of [[0, 72, 62], [82, 44, 44], [-82, 44, 46]]) add(this.e.p(this.x + x * this.d, y - this.sink * 200), r, "body", 3, "b");
      return out;
    }
    target() { const h = this.heads[2].y > 0 && !this.heads[2].trip ? this.heads[2] : this.lit.find((q) => q.y > 0) || this.heads[0], p = h.y > 0 ? this.maw(h, 50) : this.e.p(this.x, 70); return { x: p.x, y: p.y, r: 46, id: h.y > 0 ? h.id : "b" }; }
    eyes() { return this.heads.filter((h) => h.y > 0).map((h) => Object.assign(h.e.p(h.x + Math.cos(this.heading(h)) * 44, h.y + 16), { r: 12 })); }
    damage(n, info) {
      if (this.dead) return 0;
      const g = this.g, h = this.heads.find((q) => q.id === (info && info.id)), neck = info && info.part !== "head", open = HIDE * (!h ? (this.state === "shut" ? 1 : 0.45) : (neck ? 0.6 : 1) * (h.down ? 1.5 : this.state === "rest" || (h.act && h.act.step === 2 && h.act.n === "whip") ? 1.25 : 1)), dealt = Math.min(this.hp, Math.round(n * open));
      this.hp -= dealt; if (h) { h.flash = 1; if (!h.down) { h.load += dealt; if (h.load > FULL && this.hp > 0) this.close(h); } } else this.flash = 1;
      if (info && info.x != null) g.fx.chips(info.x, info.y, 7, this.e.nx, this.e.ny, 380, h ? h.o.color : "violet", h && h.i === 2 ? NOISE : "'^*:.");
      const q = this.hp / this.maxHp, ph = q > 0.64 ? 1 : q > 0.3 ? 2 : 3;
      if (ph > this.phase && this.hp > 0) {
        this.phase = ph; this.rounds = 0; g.sfx("phase"); g.fx.show(ph === 2 ? g.L("the heads take turns", "le teste si danno il cambio") : g.L("all ports are open", "tutte le porte sono aperte"), "", 2);
        if (this.sink < 0.1 && this.state !== "stun") { this.plan = []; for (const o of this.heads) { if (ph === 3 && o.down) { o.down = null; o.open = 0.9; } if (!o.trip && !o.down) { o.act = null; } } this.set("roar"); g.sfx("roar"); g.shake(12); }
      }
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }
    deathSpot() { const p = this.e.p(this.end == null ? this.x : this.end, 0); return { edge: this.e.edge, x: p.x, y: p.y }; }
    remap() {
      const A = this.g.arena, r = this.x / this.e.len, end = this.end == null ? null : this.end / this.e.len, was = this.x; this.e = new Ground(A, A.sOn(this.e.edge, 0.5)); this.x = this.e.fit(r * this.e.len, 140);
      if (end != null) this.end = this.e.fit(end * this.e.len, 200);
      if (this.dead) for (const h of this.heads) { h.e = this.e; h.x += this.x - was; } else { this.plan = []; this.calm(); this.sink = 0; for (const h of this.heads) { h.x = this.x; h.y = 200; } this.stand(0.6); }
      this.bend();
    }

    // ---- picture ----
    backdrop(R, g) {
      const l = [], t = g.time * (0.6 + this.phase * 0.4);
      this.heads.forEach((h, n) => {
        const at = M.chain(M.move(g.W * (0.5 + (n - 1) * 0.4), g.H * 0.47, -380), M.scale(1.3)), c = rgb(h.o.color), shut = h.down || h.dead; R.model(RACK, at, { tint: shut ? [0.05, 0.045, 0.06] : [0.1, 0.085, 0.13] });
        for (let r = 0; r < 10; r++) for (let i = 0; i < 4; i++) { const on = !shut && Math.sin(t * (2 + ((r * 7 + i * 3) % 5)) + r * 2.4 + i * 1.7 + n) > 0.1, q = on ? 0.36 : 0.06, p = M.at(at, -88 + i * 22, -230 + r * 46 + 22, 3); for (let j = 0; j < 2; j++) l.push(p[0] + j * 6, p[1], p[2], 0, 0, 1, c[0] * q, c[1] * q, c[2] * q, 1); }
      });
      R.points(l, 8);
    }
    // a layer at depth z that still lines up with the edges: { base of a frame, clip }
    layer(e, z) {
      const g = this.g, A = g.arena, v = g.outro ? g.outro.view(g.S) : { k: g.S, ox: 0, oy: 0 }, cx = (g.pw / 2 - v.ox) / v.k, cy = (g.ph / 2 - v.oy) / v.k, s = 1 - z / 1400, lx = g.lean.x * z, ly = g.lean.y * z, X = (x) => cx + (x - cx - lx) * s, Y = (y) => cy + (y - cy - ly) * s, o = e.p(0, 0);
      return { m: F.hydraBase({ x: X(o.x), y: Y(o.y) }, e.up, s), clip: [X(A.L), Y(A.T), X(A.R), Y(A.B)] };
    }
    tail() {
      const f = lerp(1, -1, this.turn), d = this.turn < 0.5 ? 1 : -1, l = [], t = this.t; let x = this.x - 118 * f, y = 36 - this.sink * 330, a = Math.PI;
      for (let i = 0; i < 9; i++) { const k = i / 8, s = 25 * (1 - k * 0.35); a = lerp(Math.PI * 1.03, Math.PI * (0.45 + Math.sin(t * 1.4) * 0.14), k * k) + Math.sin(t * 2.2 - i * 0.6) * 0.12 * k; x += Math.cos(a) * s * d; y += Math.sin(a) * s - (i < 3 ? 7 : 0); if (!this.sink) y = Math.max(15 * (1 - k * 0.5), y); l.push({ x, y, a: d > 0 ? a : Math.PI - a, roll: d > 0 ? Math.PI : 0 }); }
      return l;
    }
    draw(R) {
      const g = this.g, t = this.t, st = this.state, fade = this.crumble || 0, rage = this.phase - 1;
      if (this.sink < 1) {
        const L = this.layer(this.e, -62), v = this.heads.some((h) => h.act || h.trip) ? 0.8 : 1; const bob = Math.abs(Math.sin(this.steps * Math.PI)) * 5, breath = Math.sin(t * (st === "rest" ? 6.5 : 2.4)) * (st === "rest" ? 0.03 : 0.015);
        F.hydraBody(R, L.m, { x: this.x, y: 6 + bob - this.sink * 330, z: -62, turn: this.turn, breath, u: BU, tail: this.tail(), flash: this.flash * 0.6, fade, tint: this.dead ? [0.6, 0.6, 0.62] : [v, v, v], clip: L.clip, hot: this.dead ? 0 : rage === 1 ? 0.3 + Math.sin(t * 2.5) * 0.12 : rage === 2 ? 0.7 + Math.sin(t * 6) * 0.3 : 0 });      // a furnace: out, smouldering, burning
      }
      for (const h of this.heads) {
        const L = this.layer(h.e, h.z), q = h.light, tint = [q, q, q], o = { port: h.id, z: h.z, turn: h.turn, u: U, flash: h.flash * 0.6, fade, tint, clip: L.clip };
        if (h.back) { const B = this.layer(this.e, -46); F.hydraNeck(R, B.m, Object.assign({}, o, { pts: h.back, z: -46, turn: this.turn, tint: [0.7, 0.7, 0.7], clip: B.clip, bare: true })); }
        if (h.trip && h.trip.step === 1) { this.say(h.trip.to.e, h.trip.to.x, 74, ":" + h.id, h.o.color, Math.sin(t * 24) > -0.4 ? 1 : 0.4); continue; }
        if (h.y < -128) continue;
        const roll = (h.trip && h.trip.step < 5 && h.trip.step > 0 && h.trip.to.roll) || 0;
        F.hydraNeck(R, L.m, Object.assign({}, o, { pts: h.pts, turn: roll ? 1 - h.turn : h.turn })); const shake = h.act && h.act.step === 2 ? Math.sin(t * 60) * 1.6 : 0;
        F.hydraHead(R, L.m, Object.assign(o, { x: h.x + shake, y: h.y, pitch: h.pitch, roll, jaw: h.jaw, hot: h.hot, out: h.down || h.dead }));
        this.sign(R, h);
      }
      for (const f of this.flames) this.flame(R, f);
      for (const b of this.beams) this.bolted(R, b);
      for (const h of this.heads) if (h.act && h.act.line) { const b = h.act.line, l = g.arena; for (let i = 3; i < 170; i++) { const x = b.x + Math.cos(b.a) * i * 9, y = b.y + Math.sin(b.a) * i * 9; if (l.inside(x, y) < 0) break; if (b.set || i & 1) R.put(R.col(x), R.row(y), b.set ? "+" : ".", b.set ? "white" : "ice", b.set ? 1 : 0.75, 2); } }
    }
    say(e, x, y, w, c, a) { const p = e.p(x, y); this.g.R.word(p.x, p.y, w, c, a == null ? 1 : a); }
    // numbers on the collars, and whatever has to be known about a head at a glance
    sign(R, h) {
      const g = this.g, t = this.t; if (h.y < 0 || h.dead) return;
      const n = h.pts[1] || h, a = this.heading(h), c = h.e.p(n.x, n.y);
      if (h.down) {
        const q = h.down, left = q.time - q.t; this.say(q.e, q.e.X(h.e.p(h.x + Math.cos(a) * 50, h.y)), 104, ":" + h.id + (q.stun ? "" : g.L(" CLOSED", " CHIUSA")), left < 0.8 && Math.sin(t * 30) > 0 ? h.o.color : "dim", 1);
        const e = this.maw(h, 46); R.word(e.x, e.y, "x", "white", 0.9);
        if (q.stun) for (let i = 0; i < 4; i++) { const w = t * 5 + i * 1.571, p = q.e.X(h.e.p(h.x + Math.cos(a) * 50, h.y)); this.say(q.e, p + Math.cos(w) * 62, 128 + Math.sin(w) * 13, "*", "gold"); }
        return;
      }
      R.word(c.x, c.y, ":" + h.id, h.load > FULL * 0.66 && Math.sin(t * 18) > 0 ? "white" : h.o.color, h.light > 0.6 ? 1 : 0.6);      // it flickers when it is about to close
      if (h.open > 0) this.say(h.e, h.x + Math.cos(a) * 50, h.y + 104, g.L("OPEN", "APERTA"), h.o.color, clamp(h.open * 3, 0, 1));
      const q = h.act; if (q && !q.late && (q.step === 0 || !q.step) && !q.shot && !q.sent && Math.sin(t * 44) > -0.3) { const p = this.over(h, h.i === 1 ? 128 : 96); R.word(p.x, p.y, "!!", "ember", 1); }
    }
    flame(R, f) {
      const l = [], w = f.front - f.back, n = Math.min(900, 60 + w * 1.7) | 0; if (w <= 0) return;
      for (let i = 0; i < n; i++) {
        const k = (i + Math.random()) / n, s = f.back + w * k, x = f.x + f.dir * s; if (x < 0 || x > f.e.len) continue;
        const up = Math.pow(Math.random(), 1.5), tall = (26 + 46 * Math.sin(Math.min(1, k * 1.15) * Math.PI) * (0.65 + 0.35 * Math.sin(s * 0.055 - f.t * 30))) * Math.min(1, s / 60 + 0.45), base = lerp(f.y0 - 16, 6, clamp(s / 90, 0, 1)), y = base + up * tall, p = f.e.p(x, y), q = up + Math.abs(k - 0.6) * 0.5;
        const c = q < 0.25 ? [255, 238, 170] : q < 0.6 ? [255, 160, 44] : [232, 62, 20]; l.push(p.x, p.y, 34 - up * 10, 0, 0, 1, c[0], c[1], c[2], 1);
      }
      R.points(l, 7.5);
      const flat = f.e.edge === "floor" || f.e.edge === "ceiling", cell = (flat ? R.cellW() : R.cellH()) / this.g.S;      // the request, for anybody to read
      for (let s = Math.ceil((f.back + 24) / cell) * cell; s < f.front - 16; s += cell) { const x = f.x + f.dir * s; if (x < 0 || x > f.e.len) break; const p = f.e.p(x, 26), i = Math.round((f.front - s) / cell), text = f.text, right = f.e.rx * f.dir + f.e.ry * f.dir > 0; R.put(R.col(p.x), R.row(p.y), text[((right ? -i : i) % text.length + text.length) % text.length], "white", 1, 4); }
    }
    bolted(R, b) {
      const l = [], k = 1 - b.t / 0.26, nx = -Math.sin(b.a), ny = Math.cos(b.a), vx = Math.cos(b.a), vy = Math.sin(b.a);
      for (let j = 0; j < 4; j++) { let o = 0; for (let s = 0; s < b.len; s += 6) { o += rnd(-7, 7) - o * 0.16; const w = j ? o * 1.5 : rnd(-5, 5), c = j ? [110, 200, 255] : [240, 252, 255]; l.push(b.x + vx * s + nx * w, b.y + vy * s + ny * w, 36, 0, 0, 1, c[0] * k, c[1] * k, c[2] * k, 1); } }
      R.points(l, 4 + 7 * k); for (let s = 20; s < b.len; s += 17) if (Math.random() < 0.75) R.put(R.col(b.x + vx * s + nx * rnd(-14, 14)), R.row(b.y + vy * s + ny * rnd(-14, 14)), NOISE[(Math.random() * NOISE.length) | 0], "white", k, 2);
    }
  }
  D.registerMonster("hydra", {
    name: { en: "The three-headed hydra", it: "L'idra a tre teste" },
    hint: { en: "Hit one head until it closes: on the ground it takes more damage.", it: "Colpisci una testa finché non si chiude: a terra subisce più danni." },
    lines: { won: { en: "You closed all three ports", it: "Hai chiuso tutte e tre le porte" }, paused: { en: "The hydra listens on three ports", it: "L'idra ascolta su tre porte" }, lost: { en: "The three heads argue over who deserves the credit. Try again whenever you like.", it: "Le tre teste litigano per prendersi il merito. Riprova quando vuoi." } },
    create: (game) => new Hydra(game)
  });
  D.registerLevel({ id: "hydra", order: 5, numeral: "V", name: { en: "The three-headed hydra", it: "L'idra a tre teste" }, monster: "hydra", props: true });
})();
