/*
  II, the clockwork demon. It does everything on the beat, and the beat can be read on its face: three ticks, one
  hop each, and when the long hand is back at twelve the bell rings and it strikes. The first hop takes it away
  from him or over his head, the last one to where the blow it has in mind starts from: near for the pendulum,
  far for the rest.
    sweep     the long hand grows, burns and swings along the ground like a pendulum: jump, step back or parry.
              From the second phase it swings back too, one step closer each time
    dash      low on its hooves, mouth open, through the knight: jump or parry. From the second phase it turns
              round and does it again
    gears     it opens its mouth and spits a fan of them; a parried one flies back
    blades    second phase: both hands leave the dial, cross the arena, one low and one high, and come back.
              Jump the low one, stay under the high one, or send it back in its face
    midnight  third phase: the hours light up one by one, then twelve strokes run along the edge, three at a time:
              jump them in rhythm. It stands still all the while, and a parried stroke goes back to it
    warp      too far away: it vanishes and comes out beside him, already counting
  After every blow it has to be wound up again: that is the moment to hit it. With its mouth open the dial is its weak
  point; while it counts, mouth shut, a blow rings on metal and does little (SHELL). The dial tells the phase too: day, dusk, night.

  It works in the frame of one flat edge (D.Side: u along it, h above it) and leaps over the corners to follow him.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M } = D.ascii, F = D.figures, P = F.daemonParts, { clamp, lerp, angDiff } = D.util, TAU = Math.PI * 2;
  const U = 2.2, MID = 68 * U, SHORT = 27, LONG = 114, SIDE = 112, LOW = 56, HIGH = 204, BACK = -45;
  const FROM = { sweep: 185, dash: 345, gears: 330, blades: 290, midnight: 240 }, OVER = { 1: 0.3, 2: 0.45, 3: 0.6 };      // how far from him each blow starts; how often it jumps over him
  // MID: from its hooves to the middle of the dial; SHORT, LONG: the long hand, in voxels; BACK: it stands behind the knight
  const BEAT = { 1: 0.56, 2: 0.47, 3: 0.4 }, WIND = { 1: 1.7, 2: 1.4, 3: 1.15 }, HOUR = { 1: 4, 2: 4.6, 3: TAU }, LOOK = { 1: "day", 2: "dusk", 3: "night" }, QUARTER = [3, 6, 9, 0];
  const SHELL = { walk: 0.55, warp: 0.55, change: 0.55, midnight: 0.6, rest: 1.25, stun: 1.5 };      // what a blow is worth; 0.8 in the middle of an attack
  const FIXED = new Set(["sweep", "dash", "blades", "stun"]);      // where it does not turn to look at him
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

  class Daemon {
    constructor(game) {
      const A = game.arena;
      this.g = game; this.hp = this.maxHp = 2100; this.dead = this.dying = false; this.phase = 1; this.skeleton = "daemon";
      this.f = new D.Side(A, A.project(game.startX, A.B)); this.u = this.f.fit(this.f.u(game.startX, A.B), SIDE); this.h = 640; this.v = 0; this.d = 1; this.a = this.f.up; this.p = this.f.at(this.u, this.h);
      Object.assign(this, { t: 0, flash: 0, fade: 0, crouch: 0, lean: 0, jaw: 0, ring: 0, key: 0, minute: 0, hour: HOUR[1], reach: SHORT, hot: false, look: "day", lamps: [], air: null, away: [], toll: [], wave: [], last: "", next: "", mind: "sweep", since: 0, beat: 0, bt: 0 });
      this.set("enter");
    }
    set(s) { this.state = s; this.st = 0; this.done = false; }
    goTo(s) { this.f = new D.Side(this.g.arena, s); const at = this.g.arena.at(s); this.u = this.f.fit(this.f.u(at.x, at.y), SIDE); this.air = null; this.h = 0; this.fade = 0; this.rest(4); this.travel(0); }      // for prova-boss.html

    // ---- where things are ----
    // a point of its body: so much ahead of its hooves, so much above them
    spot(ahead, up) { const nx = Math.sin(this.a), ny = -Math.cos(this.a); return { x: this.p.x + ny * this.d * ahead + nx * up, y: this.p.y - nx * this.d * ahead + ny * up }; }
    heart() { return this.spot(Math.sin(this.lean) * 34 * U, (34 * (1 - 0.45 * this.crouch) + 34 * Math.cos(this.lean)) * U); }
    // the knight: on his edge, or still on this one while he jumps and climbs above it
    foe() {
      const K = this.g.knight, c = K.center(), A = this.g.arena, here = K.mode !== "edge" && this.f.h(c.x, c.y) < 430, f = here ? this.f : new D.Side(A, K.mode === "edge" ? K.s : A.project(c.x, c.y));
      const same = f.edge === this.f.edge, u = f.fit(f.u(c.x, c.y), 20), du = u - this.u;
      return { c, f, same, u, h: f.h(c.x, c.y), du, far: same ? Math.abs(du) : 1e4 };
    }
    leap(f, u, time, high) { const e = f.at(u, 0); this.f = f; this.h = 0; this.air = { x0: this.p.x, y0: this.p.y, a0: this.a, x1: e.x, y1: e.y, a1: this.a + angDiff(f.up, this.a), u, k: 0, time, high }; }
    travel(dt) {
      const q = this.air;
      if (!q) { this.a = this.f.up; this.p = this.f.at(this.u, this.h); return; }
      q.k = Math.min(1, q.k + dt / q.time); const e = smooth(q.k), lift = q.high * 4 * q.k * (1 - q.k);
      this.a = lerp(q.a0, q.a1, e); this.p = { x: lerp(q.x0, q.x1, e) + Math.sin(this.a) * lift, y: lerp(q.y0, q.y1, e) - Math.cos(this.a) * lift }; this.u = this.f.fit(this.f.u(this.p.x, this.p.y), SIDE);
      if (q.k >= 1) { this.u = q.u; this.air = null; this.crouch = 0.6; this.dust(5, 200); }
    }
    // one hop for each tick: away from him or over his head first, then to where the blow it has in mind starts from
    hop(k) {
      const B = BEAT[this.phase], n = this.beat, want = lerp(320, FROM[this.mind], (n - 1) / 2), room = (u) => u > SIDE - 1 && u < this.f.len - SIDE + 1;
      if (k.same) {
        const way = k.du < 0 ? -1 : 1, near = k.u - way * want, over = k.u + way * want, u = this.f.fit(clamp(n < 3 && (n === 1 && Math.random() < OVER[this.phase] || !room(near)) && room(over) ? over : near, this.u - 520, this.u + 520), SIDE);
        this.leap(this.f, u, B * 0.66, 34 + Math.abs(u - this.u) * 0.16); return;
      }
      const way = k.u >= k.f.u(this.p.x, this.p.y) ? 1 : -1, u = k.f.fit(k.u - way * 190, SIDE), e = k.f.at(u, 0);
      if (Math.hypot(e.x - this.p.x, e.y - this.p.y) < 640) this.leap(k.f, u, B * 0.85, 110);      // over the corner onto his edge
      else if (n > 1) this.strike(k);                           // too far for a leap: it warps, without waiting for the bell
      else this.leap(this.f, this.u, B * 0.62, 40);
    }
    dust(n, v, color) { const f = this.f, e = f.at(this.u, 3); this.g.fx.chips(e.x, e.y, n, f.nx, f.ny, v, color || "dim"); }

    update(dt) {
      const e = 1 - Math.exp(-dt * 13);
      this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt * 8); this.ring = Math.max(0, this.ring - dt * 1.7);
      this.travel(dt);
      if (this.dead) { this.fall(dt); return; }
      const k = this.foe(); this.pose = [0.08, 0, 0];           // crouch, lean, jaw: each state asks for its own
      if (!FIXED.has(this.state) && k.same && Math.abs(k.du) > 20) this.d = k.du < 0 ? -1 : 1;
      this["on_" + this.state](this.st, k, dt);
      if (this.air) this.pose[0] = 0;
      this.crouch += (this.pose[0] - this.crouch) * e; this.lean += (this.pose[1] - this.lean) * e; this.jaw += (this.pose[2] - this.jaw) * e;
      this.hour += (HOUR[this.phase] - this.hour) * Math.min(1, dt * 3); if (this.state !== "sweep") this.reach += (SHORT - this.reach) * e;
      this.fling(dt); this.peal(dt);
      this.wave = this.toll.filter((w) => !w.hit && !w.back).concat(this.away.filter((b) => b.lane === LOW && b.t > -0.12 && !b.back).map((b) => ({ s: this.f.s(b.u) })));
    }

    // ---- the beat ----
    on_enter(x, k, dt) {                                       // it drops from the ceiling, gets up and rings
      if (this.h > 0) { this.st = 0; this.v += 2600 * dt; this.h = Math.max(0, this.h - this.v * dt); if (!this.h) { this.crouch = 1; this.dust(24, 520, "amber"); this.g.crack(this.f.s(this.u), 1, 120); this.g.shake(16); this.g.sfx("burst"); } return; }
      this.pose = x < 0.4 ? [0.8, 0.1, 0] : [0, -0.16, 1];
      if (x > 0.4 && !this.done) { this.done = true; this.bell(); this.g.sfx("roar"); }
      if (x > 1.15) this.count(0);
    }
    count(n) { this.beat = n; this.bt = 0; this.lamps = QUARTER.slice(0, n); this.hot = false; this.mind = this.next || this.choose(); this.set("walk"); }
    bell() { const q = this.heart(); this.ring = 1; this.g.sfx("bell"); this.g.fx.ring(q.x, q.y, 60, 210, 0.35, "gold"); }
    on_walk(x, k, dt) {
      const B = BEAT[this.phase]; this.bt += dt; this.minute = (this.beat + smooth((this.bt / B - 0.7) / 0.3)) * (TAU / 4);
      if (this.beat === 3) this.pose = [0.25, -0.1, 0.25];
      if (this.bt < B) return;
      this.bt -= B; this.beat++; this.lamps = QUARTER.slice(0, this.beat);
      if (this.beat < 4) { this.g.sfx(this.beat % 2 ? "tick" : "tock"); this.hop(k); } else { this.minute = 0; this.bell(); this.strike(k); }
    }
    choose() {
      const ph = this.phase, w = { sweep: 3, dash: 2.4, gears: 1.8, blades: ph > 1 ? 2 : 0, midnight: ph > 2 && this.since > 3 ? 5 : 0 }; if (w[this.last]) w[this.last] *= 0.2;
      let r = Math.random() * Object.values(w).reduce((a, b) => a + b); for (const n in w) if ((r -= w[n]) < 0) return n; return "sweep";
    }
    strike(k) {
      let pick = !k.same || k.far > 720 ? "warp" : k.h > 240 && this.mind !== "blades" ? "gears" : this.mind === "sweep" && k.far > 330 ? "dash" : this.mind;
      if (this.wish && (this.wish === "warp" || (FROM[this.wish] && k.same))) { pick = this.wish; this.wish = null; }      // the tests ask for one
      if (pick === this.next) this.next = "";
      this.since = pick === "midnight" ? 0 : this.since + 1; if (pick !== "warp") this.last = pick;
      this.act = { i: 0, way: k.du < 0 ? -1 : 1, hit: false }; if (k.same) this.d = this.act.way;
      this.set(pick);
    }
    // wound up again: x is how long it takes, and how long it can be hit
    rest(x) { this.need = x || WIND[this.phase]; this.from = ((this.minute % TAU) + TAU) % TAU; this.hot = false; this.lamps = []; this.h = 0; this.set("rest"); }
    on_rest(x, k, dt) {
      this.pose = [0.45, 0.08 + Math.sin(x * 10) * 0.05, 0.22 + Math.sin(x * 8) * 0.16]; this.key += dt * 10; this.minute = lerp(this.from, -TAU, smooth(x / this.need));
      if (Math.floor(x / 0.36) !== Math.floor((x - dt) / 0.36)) this.g.sfx("rattle");
      if (x > this.need) this.count(0);
    }
    stun() { this.air = null; this.h = 0; this.hot = false; this.lamps = []; this.away = []; this.set("stun"); this.g.sfx("clang"); this.g.shake(10); }
    on_stun(x) { const w = Math.max(0, 1 - x / 2.5); this.pose = [0.35, Math.sin(x * 9) * 0.3 * w, 0.55]; this.minute = Math.PI + Math.sin(x * 6) * 0.9 * w; if (x > 2.5) { if (this.due) this.change(); else this.count(0); } }
    // a phase begins: it rings, the light on the dial changes and the hour hand moves on
    change() { this.due = false; this.away = []; this.lamps = []; this.hot = false; this.h = 0; this.next = this.phase === 2 ? "blades" : "midnight"; this.set("change"); this.g.sfx("roar"); }
    on_change(x, k, dt) {
      this.pose = [0, -0.2, 1]; this.ring = 1; this.minute = x * 14; this.g.shake(4); if (Math.random() < dt * 5) this.bell();
      if (x > 0.45 && !this.done) { this.done = true; this.look = LOOK[this.phase]; this.flash = 1; const q = this.heart(); this.g.fx.ring(q.x, q.y, 40, 420, 0.7, this.phase === 3 ? "violet" : "amber"); }
      if (x > 1) this.count(2);
    }

    // ---- what it does when the bell rings ----
    blow(x, y, r, dmg, kind, knock, o) { const c = this.g.knight.center(), q = this.heart(), l = Math.hypot(c.x - q.x, c.y - q.y) || 1; return this.g.strike(Object.assign({ x, y, r, dmg, kind, knock, dx: (c.x - q.x) / l, dy: (c.y - q.y) / l, onParry: () => this.stun() }, o)); }
    on_sweep(x, k, dt) {
      const g = this.g, f = this.f, w = this.act, ph = this.phase, wind = w.i ? 0.52 - ph * 0.04 : 0.38, q = (x - wind) / (0.36 - ph * 0.03), s = w.i % 2 ? 1 - smooth(q) : smooth(q), a = Math.PI - this.d * (Math.PI / 2) * (1 - 2 * s);      // s: 0 behind it, 1 in front of it
      this.hot = true; this.pose = [0.22, q < 0 ? -0.12 : 0.1, 0.5];
      if (q < 0) { if (!w.i) { this.reach = lerp(SHORT, LONG, smooth(x / 0.26)); this.minute = this.d * (Math.PI / 2) * smooth(x / 0.26); } else if (!this.done) { this.done = true; g.sfx("tock"); if (k.far > 130) this.leap(f, f.fit(this.u + this.d * 96, SIDE), 0.32, 22); } return; }
      this.minute = a; if (!w.go) { w.go = true; g.sfx("sweep"); }
      const top = (34 * (1 - 0.45 * this.crouch) + 34) * U, at = (l) => f.at(this.u - Math.sin(a) * l, top + Math.cos(a) * l), l = LONG * U, down = -Math.cos(a) * l - top;
      if (down > 0 && Math.random() < dt * 90) { const e = f.at(this.u - Math.sin(a) * (top / -Math.cos(a)), 4); g.fx.spark(e.x, e.y, 5, "ember", 420, { g: 700 }); g.crack(f.s(f.u(e.x, e.y)), 0.55, 40); }
      if (!w.hit && s > 0.06 && s < 0.93) for (const n of [0.4, 0.68, 0.95]) { const e = at(l * n); if (this.blow(e.x, e.y, 26, 13, "hand", 560) !== "miss") { w.hit = true; break; } }
      if (this.state !== "sweep" || q < 1) return;
      if (w.i + 1 < ph && k.same) { w.i++; w.hit = w.go = false; this.st = 0; this.done = false; return; }
      this.reach = lerp(LONG, SHORT, smooth((q - 1) / 0.5)); if (q > 1.5) this.rest();
    }
    on_dash(x, k, dt) {
      const g = this.g, f = this.f, w = this.act, ph = this.phase; this.pose = w.on ? [0.85, 0.34, 0.55 + Math.sin(x * 40) * 0.35] : [0.95, -0.22, 0.15];
      if (!w.on) {                                              // it paws the ground
        this.u = f.fit(this.u - w.way * 70 * dt, SIDE); if (Math.random() < dt * 40) this.dust(2, 260); if (Math.floor(x / 0.14) !== Math.floor((x - dt) / 0.14)) g.sfx("land");
        if (x > (w.i ? 0.34 : 0.46)) { w.on = true; w.to = f.fit(k.same ? k.u + w.way * 250 : this.u + w.way * 400, SIDE); g.sfx("whoosh"); }
        return;
      }
      this.u += w.way * (950 + ph * 70) * dt; this.h = Math.abs(Math.sin(x * 21)) * 12;
      const e = this.spot(24, 88), h = this.spot(78, 70); if (Math.random() < dt * 60) this.dust(1, 300, "amber");
      if (!w.hit) for (const [p, r] of [[e, 58], [h, 34]]) if (this.blow(p.x, p.y, r, 14, "dash", 640, { dx: f.dx * w.way, dy: f.dy * w.way }) !== "miss") { w.hit = true; break; }
      if (this.state !== "dash" || (w.to - this.u) * w.way > 0) return;
      this.u = w.to; this.h = 0; this.dust(8, 380); g.shake(5); g.sfx("thunk");
      if (++w.i < ph && k.same) { w.on = w.hit = false; w.way = k.du < 0 ? -1 : 1; this.d = w.way; this.st = 0; } else this.rest();
    }
    on_gears(x, k) {
      const g = this.g, w = this.act, ph = this.phase; this.pose = [0.2, -0.14, 1]; this.minute = x * 3;
      if (w.i < (ph > 1 ? 2 : 1) && x > 0.38 + w.i * 0.55) {
        const n = (ph > 2 ? 4 : 3) - w.i, m = this.spot(14, MID - 40), a0 = Math.atan2(k.c.y - m.y, k.c.x - m.x), v = 450 + ph * 45; w.i++; g.sfx("spit"); g.sfx("tink");
        for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * 0.27; g.spawnShot({ src: "gear", kind: "gear", x: m.x + Math.cos(a) * 30, y: m.y + Math.sin(a) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 22, mesh: P.gear, u: 2.3, dmg: 9, hostile: true, life: 3.2 }); }
      }
      if (x > (ph > 1 ? 1.25 : 0.7)) this.rest();
    }
    on_warp(x, k, dt) {
      const g = this.g, w = this.act; this.minute -= dt * 30; this.fade = x < 0.3 ? x / 0.3 : x < 0.62 ? 1 : 1 - (x - 0.62) / 0.2;
      if (x > 0.3 && !w.to) { const u = k.f.fit(k.u + (k.u > k.f.len / 2 ? -1 : 1) * 200, SIDE), e = k.f.at(u, MID); w.to = { f: k.f, u }; g.fx.ring(e.x, e.y, 190, 20, 0.36, "ember"); g.sfx("rattle"); }      // on the roomier side, and the place shows first
      if (x > 0.62 && !this.done) { this.done = true; this.air = null; this.f = w.to.f; this.u = w.to.u; this.travel(0); g.sfx("zap"); }
      if (x > 0.84) { this.fade = 0; this.count(2); }
    }

    // both hands leave the dial and come back: one along the ground, one over his head
    on_blades(x, k, dt) {
      const w = this.act, f = this.f;
      if (x < 0.62) { this.hot = true; this.minute += dt * 30; this.hour -= dt * 24; this.pose = [0.35, -0.12, 0.2]; if (!w.lanes) { w.lanes = Math.random() < 0.6 ? [LOW, HIGH] : [HIGH, LOW]; w.len = clamp(this.d > 0 ? f.len - 20 - this.u : this.u - 20, 160, 640); this.g.sfx("rattle"); } return; }
      this.pose = [0.12, -0.14, 0.75 + Math.sin(x * 22) * 0.25];      // it laughs
      if (!this.done) { this.done = true; const gap = 0.86 - this.phase * 0.06; this.away = w.lanes.map((lane, i) => ({ i, lane, t: -i * gap, a: 0, u: this.u, h: MID, way: this.d, len: w.len, hit: [] })); }
      else if (!this.away.length) this.rest();
    }
    fling(dt) {
      if (!this.away.length) return;
      const g = this.g, f = this.f, T = 1.86 - this.phase * 0.12;
      for (const b of this.away) {
        b.a += dt * 25; b.t += dt; if (b.t < 0) continue;
        if (!b.on) { b.on = true; g.sfx("whoosh"); }
        if (b.back) {                                           // sent back: it lands in its own face
          b.back.k += dt / 0.26; b.u = lerp(b.back.u, this.u, b.back.k); b.h = lerp(b.back.h, MID, b.back.k);
          if (b.back.k >= 1) { const q = this.heart(); this.stun(); g.dealDamage({ src: "reflect", dmg: 44, x: q.x, y: q.y, part: "head", i: 0, id: 0 }); return; }
          continue;
        }
        const q = b.t / T, home = q > 0.5; if (q >= 1) { b.gone = true; g.sfx("tink"); continue; }
        b.u = this.u + b.way * b.len * Math.sin(Math.PI * q); b.h = lerp(MID, b.lane, smooth(Math.min(b.t, T - b.t) / 0.14));
        const e = f.at(b.u, b.h), s = b.way * (home ? -1 : 1);
        if (!b.hit[+home] && this.blow(e.x, e.y, 30, 10, "blade", 480, { dx: f.dx * s, dy: f.dy * s, onParry: () => { b.back = { u: b.u, h: b.h, k: 0 }; } }) !== "miss") b.hit[+home] = true;
      }
      this.away = this.away.filter((b) => !b.gone);
    }

    // the hours light up one by one; then twelve strokes, three at a time
    on_midnight(x, k, dt) {
      const g = this.g, w = this.act, lit = clamp(Math.floor((x - 0.35) / 0.1), 0, 12); this.minute *= 1 - Math.min(1, dt * 9); this.pose = [0.5, 0, w.t0 ? 0.6 : 0.1];
      if (!w.t0) { if (lit > (w.lit || 0)) { w.lit = lit; this.lamps = Array.from({ length: lit }, (_, i) => (i + 1) % 12); g.sfx(lit % 2 ? "tick" : "tock"); } if (lit === 12) w.t0 = x + 0.4; return; }
      if (w.i < 12 && x > w.t0 + Math.floor(w.i / 3) * 0.96 + (w.i % 3) * 0.08) {
        if (w.i % 3) g.sfx("tink"); else { this.bell(); this.crouch = 0.9; g.shake(5); }
        for (const d of [-1, 1]) this.toll.push({ s: this.f.s(this.u), d, v: 640, life: 1.6, set: Math.floor(w.i / 3), hit: false });
        w.i++; this.lamps.pop(); w.end = x + 0.75;
      }
      if (w.i >= 12 && x > w.end) this.rest(WIND[3] * 1.5);
    }
    peal(dt) {
      const g = this.g, A = g.arena, K = g.knight;
      for (const w of this.toll) {
        w.s = A.wrap(w.s + w.d * w.v * dt); w.life -= dt; g.crack(w.s, 0.3, 26);
        if (w.back) { if (Math.abs(A.gap(w.s, this.f.s(this.u))) < 60) { w.life = 0; const q = this.heart(); this.stun(); g.dealDamage({ src: "reflect", dmg: 40, x: q.x, y: q.y, part: "head", i: 0, id: 0 }); } continue; }
        if (w.hit || K.mode !== "edge" || Math.abs(A.gap(w.s, K.s)) > 30) continue;
        const b = A.at(K.s, 0), c = K.center(), r = this.blow(c.x, c.y, 20, 7, "stroke", 440, { dx: b.tx * w.d, dy: b.ty * w.d, onParry: () => { w.back = true; w.d = -w.d; w.v = 1050; w.life = 2; } });
        if (r !== "miss") for (const o of this.toll) if (o !== w && o.set === w.set && Math.abs(A.gap(o.s, w.s)) < 160) o.hit = true;      // three strokes, one blow
        if (r !== "miss" && r !== "parry") w.hit = true;
      }
      this.toll = this.toll.filter((w) => w.life > 0);
    }

    // ---- the end: it goes mad, comes apart, and the clock drops on its chin ----
    fall(dt) {
      const g = this.g, x = this.st;
      if (this.state !== "dying" && this.state !== "dead") {
        const k = this.foe(), u = k.f.fit(k.u + (k.u > k.f.len / 2 ? -1 : 1) * 190, 130), e = k.f.at(u, 0), near = k.same && k.far > 120 && k.far < 260;
        this.set("dying"); this.dying = true; this.fade = 0; this.away = []; this.toll = []; this.wave = []; this.lamps = []; this.hot = false; this.h = 0; this.look = "dazed"; this.reach = SHORT; g.sfx("roar");
        this.leap(k.f, near ? this.u : u, near ? 0.3 : clamp(Math.hypot(e.x - this.p.x, e.y - this.p.y) / 1500, 0.35, 0.6), 80); this.end = near ? this.u : u; return;
      }
      if (this.state !== "dying") return;
      if (x < 1) {
        this.ring = 1; this.minute -= dt * 40; this.hour += dt * 23; this.key += dt * 30; this.jaw = 0.5 + Math.sin(x * 34) * 0.5; this.lean = Math.sin(x * 17) * 0.22 * x; this.crouch += (0.5 - this.crouch) * dt * 5; const q = this.heart();
        if (Math.floor(x / 0.11) !== Math.floor((x - dt) / 0.11)) g.sfx(Math.random() < 0.3 ? "bell" : "rattle");
        if (Math.random() < dt * 30) g.fx.spark(q.x + (Math.random() - 0.5) * 150, q.y + (Math.random() - 0.5) * 150, 8, Math.random() < 0.5 ? "gold" : "ember", 480, { g: 900 });
      } else if (!this.apart) { this.apart = true; const q = this.heart(); g.sfx("burst"); g.sfx("bell"); g.shake(18); this.flash = 1; g.fx.ring(q.x, q.y, 30, 330, 0.6, "gold"); g.fx.spark(q.x, q.y, 50, "ember", 700, { g: 900 }); }
      if (x > 1.34 && !this.done) { this.done = true; g.sfx("thunk"); g.shake(14); this.dust(26, 520, "amber"); g.crack(this.f.s(this.u), 1, 150); }
      if (x > 2.05) { this.set("dead"); this.dying = false; }
    }
    deathSpot() { const e = this.f.at(this.end == null ? this.u : this.end, 0); return { edge: this.f.edge, x: e.x, y: e.y }; }

    // ---- for the engine ----
    hittables() { if (this.fade > 0.55) return []; const a = this.heart(), b = this.spot(0, 36); return [{ x: a.x, y: a.y, r: 84, part: this.jaw > 0.45 ? "head" : "body", i: 0, id: 0 }, { x: b.x, y: b.y, r: 38, part: "body", i: 1, id: 0 }]; }
    target() { const a = this.heart(); return { x: a.x, y: a.y, r: 80 }; }
    eyes() { if (!this.body || this.fade > 0.5 || this.apart) return []; return [-1, 1].map((q) => { const e = M.at(this.body, q * 14, 10, 4); return { x: e[0], y: e[1], r: 19 }; }); }
    damage(n) {
      if (this.dead) return 0;
      const g = this.g, worth = SHELL[this.state] || 0.8, dealt = Math.min(this.hp, Math.max(1, Math.round(n * worth)));
      this.hp -= dealt; this.flash = worth < 1 ? 0.5 : 1; if (worth < 0.7) g.sfx("tink");
      const q = this.hp / this.maxHp, ph = q > 0.64 ? 1 : q > 0.3 ? 2 : 3;
      if (ph > this.phase && this.hp > 0) { this.phase = ph; g.sfx("phase"); g.fx.show(ph === 2 ? g.L("it's getting late", "si fa tardi") : g.L("it's midnight", "è mezzanotte"), "", 2); if (this.state === "stun") this.due = true; else this.change(); }
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }
    remap() {
      const A = this.g.arena, r = this.u / this.f.len; this.f = new D.Side(A, A.sOn(this.f.edge, 0.5)); this.u = this.f.fit(r * this.f.len, SIDE); if (this.end != null) this.end = this.u;
      this.air = null; this.h = 0; this.toll = []; this.away = []; this.travel(0); if (!this.dead) { this.fade = 0; this.rest(); }
    }

    // ---- picture ----
    backdrop(R, g) {
      const at = M.chain(M.move(g.W / 2, g.H * 0.5, -380), M.scale(7.6, -7.6, 7.6)), lit = this.state === "midnight" ? this.lamps : [], hand = (a, l, w) => R.model(P.glow, M.chain(at, M.rz(Math.PI / 2 - a), M.scale(l / 62, w, 1)), { tint: [0.15, 0.12, 0.08] });
      R.model(P.sky.ring, at, { tint: [0.17, 0.16, 0.18] }); if (!this.dead) { hand(this.minute, 32, 0.4); hand(this.hour, 20, 0.5); }
      P.sky.hours.forEach((m, h) => { const a = (h * TAU) / 12, on = lit.includes(h); R.model(m, M.chain(at, M.move(Math.sin(a) * 38, Math.cos(a) * 38, 0), M.scale(on ? 0.92 : 0.8)), { tint: on ? [0.95, 0.62, 0.4] : [0.22, 0.2, 0.22] }); });
    }
    draw(R) {
      const g = this.g, A = g.arena, f = this.f, st = this.state, t = this.t, fade = Math.max(this.fade, this.crumble || 0), say = (h, w, c) => { const e = this.spot(0, h); R.word(e.x, e.y, w, c, 1); };
      if (this.apart) {                                         // its pieces fly to where the closing scene will find them
        const k = clamp((this.st - 1) / 0.5, 0, 1), over = st === "dead" ? 1 : k, e = this.deathSpot(), flat = f.edge === "floor" || f.edge === "ceiling", side = flat ? (e.x < g.W / 2 ? 1 : -1) * (f.edge === "ceiling" ? -1 : 1) : f.edge === "left" ? -1 : 1;
        F.daemonWreck(R, M.chain(M.move(e.x, e.y, 0), M.rz(f.up), M.scale(side, -1, 1)), (i, p) => i ? { x: -p[1] * (1 - over), y: (MID - p[2]) * (1 - over) + 260 * over * (1 - over), a: (1 - over) * 9 * (i % 2 ? 1 : -1), fade, flash: this.flash * 0.6 } : { u: lerp(U, p[6], over), y: (MID - p[2]) * (1 - Math.min(1, over * 1.5) ** 2), fade, flash: this.flash * 0.6 });
        return;
      }
      if (fade < 1) {
        const k = 1 - BACK / 1400, cx = g.W / 2, cy = g.H / 2, X = (x) => cx + (x - cx) * k, Y = (y) => cy + (y - cy) * k;      // further back, and drawn larger by as much: it stays where it is
        this.body = F.daemon(R, {
          x: X(this.p.x), y: Y(this.p.y), z: BACK, u: U * k, clip: [X(A.L - 1), Y(A.T - 1), X(A.R + 1), Y(A.B + 1)], up: { x: Math.sin(this.a), y: -Math.cos(this.a) }, dir: -this.d, t, look: st === "stun" ? "dazed" : this.look, crouch: this.crouch, lean: this.lean, jaw: this.jaw,
          ring: this.ring, hour: this.hour, minute: this.minute, reach: this.reach, noLong: this.away.some((b) => !b.i), noShort: this.away.some((b) => b.i && b.t >= 0), hot: this.hot, lamps: this.lamps, key: this.key, flash: this.flash * 0.7, fade
        }).body;
      }
      for (const b of this.away) if (b.t >= 0) {
        const e = f.at(b.u, b.h), l = 52; R.model(P.blade, M.chain(M.move(e.x, e.y, 24), M.rz(b.a), M.scale((2 * l) / 62, 2.3, 2.2), M.move(-31, 0, 0)), {});
        const dots = []; for (let i = 0; i < 26; i++) { const a = b.a - i * 0.055, q = 1 - i / 26; for (const s of [0, Math.PI]) dots.push(e.x + Math.cos(a + s) * l, e.y + Math.sin(a + s) * l, 22, 0, 0, 1, 255 * q, 120 * q, 30 * q, 1); } R.points(dots, 4);
      }
      for (const w of this.toll) if (!w.hit) { const e = A.at(w.s, 0), v = 2.1, q = clamp(w.life * 3, 0, 1); R.model(P.stroke, M.basis([e.tx * w.d * v, e.ty * w.d * v, 0], [e.nx * v, e.ny * v, 0], [0, 0, v], [e.x, e.y, 14]), { fade: 1 - q, tint: w.back ? [1.2, 1.2, 0.9] : null }); }
      if (st === "blades" && !this.done && this.act.lanes) for (const [i, h] of this.act.lanes.entries()) for (let o = 60; o < this.act.len; o += 26) { const e = f.at(this.u + this.d * o, h); R.put(R.col(e.x), R.row(e.y), f.edge === "left" || f.edge === "right" ? ":" : "-", i ? "amber" : "ember", Math.sin(t * 24 - o * 0.04) > -0.2 ? 1 : 0.4, 2); }      // the way they will take
      if (this.dead) return;
      if (st === "walk" && this.beat) say(352, ["", "I", "II", "III"][Math.min(3, this.beat)], this.beat === 3 ? "ember" : "gold");
      if (st === "midnight") say(352, "XII", Math.sin(t * 16) > 0 ? "ember" : "gold");
      if ((st === "sweep" || st === "dash" || st === "gears") && this.st < 0.4 && !this.act.i || (st === "blades" && !this.done)) say(352, "!!", "ember");
      if (st === "stun") for (let i = 0; i < 4; i++) { const q = t * 5 + i * 1.571, e = this.spot(Math.cos(q) * 78, 348 + Math.sin(q) * 16); R.word(e.x, e.y, "*", "gold", 1); }
    }
  }
  D.registerMonster("daemon", {
    name: { en: "The clockwork demon", it: "Il demone delle ore" },
    hint: { en: "Count to three: then the bell rings and the demon strikes.", it: "Conta fino a tre: poi suona la campana e il demone colpisce." },
    lines: { won: { en: "You stopped the demon", it: "Hai fermato il demone" }, paused: { en: "The demon counts the seconds", it: "Il demone conta i secondi" }, lost: { en: "The demon goes back to counting. Try again whenever you like.", it: "Il demone torna a contare. Riprova quando vuoi." } },
    create: (game) => new Daemon(game)
  });
  D.registerLevel({ id: "daemon", order: 2, numeral: "II", name: { en: "The clockwork demon", it: "Il demone delle ore" }, monster: "daemon", props: true });
})();
