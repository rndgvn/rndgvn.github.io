/*
  III, the packet swarm. Thirty-eight winged parcels that fly as one thing. Nobody leads them: the swarm is the
  foe, its health is everybody's, and it thins out as the fight goes on. Loose, it buzzes around the knight; to
  strike it packs itself into a shape, and the shape says what comes next:
    wasp    a giant wasp that swoops down sting first: parry, jump over the sting, or be somewhere else
    flood   they line up on the far side and drop one by one; a parried one flies back
    loop    a wheel that rolls back and forth until its time to live runs out: jump it
    wall    bricks that slide along the edge: jump the low ones, stay under the high ones (from the second phase)
    ping    all in one giant parcel that drops on his head and shakes the ground (from the second phase)
  Then they lie in a heap for a moment: that is when to hit them. What they spill is what packets carry, 0 and 1.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M } = D.ascii, F = D.figures, P = F.swarmParts, SHAPE = F.swarmShapes, C = SHAPE.colour, N = 38, TAU = Math.PI * 2;
  const IDLE = { 1: 1.35, 2: 1.05, 3: 0.75 }, REST = { 1: 2.4, 2: 2.1, 3: 1.8 }, GX = 38, GY = 31, PU = 1.8, WHEEL = 92, BIG = 2.2, LOW = 55;      // LOW: from the middle of the giant one to the ground
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, rnd = (a, b) => a + Math.random() * (b - a);
  const HOT = [1.7, 0.6, 0.42], GATHER = new Set(["heap", "stun", "ping", "stuck", "dying", "dead"]);      // where nobody is left out buzzing

  // the place it lives in, far behind: routers and the cables between them
  const NODE = [[-560, -190], [-330, 40], [-470, 230], [-90, -170], [-60, 200], [170, 20], [330, -210], [420, 190], [590, -20]], CABLE = [[0, 1], [1, 2], [1, 3], [1, 4], [3, 5], [4, 5], [5, 6], [5, 7], [6, 8], [7, 8], [0, 3], [2, 4]];
  const NET = (() => {
    const d = [], dot = (x, y, c) => d.push(x, y, 0, 0, 0, 1, c, c, c, 1);
    for (const [a, b] of CABLE) { const p = NODE[a], q = NODE[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let i = 0; i < l; i += 7) dot(lerp(p[0], q[0], i / l), lerp(p[1], q[1], i / l), 120); }
    for (const [x, y] of NODE) for (let i = -34; i <= 34; i += 4) for (let j = -18; j <= 18; j += 4) dot(x + i, y + j, Math.abs(i) > 28 || Math.abs(j) > 13 ? 230 : j > 4 && i % 12 === 2 ? 255 : 40);
    return { data: d, n: d.length / 10, size: 4 };
  })();

  class Swarm {
    constructor(game) {
      const A = game.arena;
      this.g = game; this.hp = this.maxHp = 1900; this.dead = this.dying = false; this.phase = 1; this.skeleton = "swarm";
      this.t = 0; this.f = new D.Side(A, A.project(game.W / 2, A.B)); this.u = this.f.len / 2; this.h = 330; this.d = 1; this.last = []; this.wave = []; this.quake = []; this.wreck = [];
      this.big = 0; this.jaw = 0; this.flash = 0; this.spin = 0; this.back = 0;
      this.p = Array.from({ length: N }, (_, i) => ({ i, x: game.W / 2 + (i - N / 2) * 46 * (i & 1 ? 1 : -1), y: A.T - 60 - Math.random() * 420, z: 0, a: 0, on: true, size: 1, jx: 0, jy: 0, hot: 0, flash: 0, slot: -1, tint: null, loose: true }));
      this.pack(SHAPE.wasp.length); this.set("enter");
    }
    set(s) { this.state = s; this.st = 0; this.done = false; this.wave = []; }
    goTo(s) { this.f = new D.Side(this.g.arena, s); this.u = this.f.fit(this.f.u(this.g.arena.at(s).x, this.g.arena.at(s).y), 170); this.big = 0; this.heap(this.u, 60); for (const q of this.p) this.goal(q, 0); for (const q of this.p) { q.x = q.tx; q.y = q.ty; } }      // for prova-boss.html

    // where the knight is, on the edge he stands on
    chase() { const g = this.g, k = g.knight, c = k.center(), A = g.arena; this.f = new D.Side(A, k.mode === "edge" ? k.s : A.project(c.x, c.y)); return this.foe(); }
    foe() { const c = this.g.knight.center(); return { c, u: this.f.fit(this.f.u(c.x, c.y), 30), h: this.f.h(c.x, c.y) }; }
    alive() { return this.p.filter((q) => q.on); }
    // hands out the places of a shape: each one to whoever is nearest, so that nobody crosses the whole swarm
    pack(n, at) {
      const free = this.alive(); for (const q of free) q.slot = -1;
      for (let k = 0; k < n && free.length; k++) {
        let b = 0; if (at) { const w = at(k), e = this.f.at(w[0], w[1]); let bd = 1e9; free.forEach((q, i) => { const d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; b = i; } }); }
        free.splice(b, 1)[0].slot = k;
      }
      free.forEach((q, i) => { q.slot = -1 - i; });                       // the others keep buzzing
    }

    update(dt) {
      const g = this.g, st = this.state, ph = this.phase;
      this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt * 7);
      for (const w of this.wreck) { w.life -= dt; w.vx -= w.nx * 1500 * dt; w.vy -= w.ny * 1500 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.a += w.s * dt; if (g.arena.inside(w.x, w.y) < 14 && w.vx * w.nx + w.vy * w.ny < 0) { w.vx *= -0.35; w.vy *= -0.35; w.s *= 0.4; } }
      this.wreck = this.wreck.filter((w) => w.life > 0);
      this.quakes(dt);
      if (this.dead) { this.fall(dt); this.fly(dt); return; }
      const x = this.st, k = st === "loose" ? this.chase() : this.foe(), f = this.f;
      if (st === "enter" || st === "roar") {
        this.d = k.u > this.u ? 1 : -1;
        const a = st === "enter" ? 1.15 : 0.45; if (x > a && !this.done) { this.done = true; g.sfx("buzz"); g.shake(8); const p = f.at(this.u, this.h); g.fx.ring(p.x, p.y, 40, 330, 0.6, "amber"); }
        if (x > a + 0.75) this.set("loose");
      } else if (st === "loose") {
        this.u += (f.fit(k.u + Math.sin(this.t * 0.8) * 150, 60) - this.u) * Math.min(1, dt * 3); this.h += (232 + Math.sin(this.t * 1.7) * 18 - this.h) * Math.min(1, dt * 3);
        if (x > IDLE[ph]) this.choose(k);
      } else if (st === "wasp") {
        if (x < this.need * 0.7) this.to = k.u;
        this.h += (285 + 34 * smooth(x / this.need) - this.h) * Math.min(1, dt * 7);
        if (x > this.need) { this.from = { u: this.u, h: this.h }; this.end = this.to + this.d * 360; this.set("swoop"); g.sfx("whoosh"); g.sfx("buzz"); }
      } else if (st === "swoop") {
        const p = clamp(x / (1.0 - ph * 0.07), 0, 1), q = 2 * p - 1, low = 3 * GY + 54;
        this.u = lerp(this.from.u, this.end, p); this.h = low + (this.from.h - low) * q * q;
        if (!this.done) { const e = f.at(this.u - this.d * 0.5 * GX, this.h - 3 * GY); if (g.strike({ x: e.x, y: e.y, r: 38, dmg: 15, dx: f.dx * this.d, dy: f.dy * this.d, knock: 640, kind: "sting", onParry: () => this.stun() }) !== "miss") this.done = true; }
        if (this.state === "swoop" && p >= 1) { this.u = f.fit(this.u, 120); if (--this.times > 0) { this.d = -this.d; this.need = 0.5; this.set("wasp"); } else this.heap(this.u, 34); }
      } else if (st === "flood") {
        if (x > 0.8 && this.left > 0 && x > 0.8 + this.sent * (0.17 - ph * 0.02)) {
          this.sent++; this.left--;
          const row = this.p.filter((q) => q.on && !q.hot && q.fall == null && q.slot >= 0), near = (q) => Math.abs(f.u(q.x, q.y) - k.u); row.sort((a, b) => near(a) - near(b));
          const q = row[Math.random() < 0.55 ? 0 : (Math.random() * Math.min(14, row.length)) | 0]; if (q) { q.hot = 0.34; g.sfx("tick"); }
        }
        if (this.left <= 0 && !this.p.some((q) => q.on && (q.hot || q.fall > 0))) this.heap(f.fit(k.u + (k.u > f.len / 2 ? -1 : 1) * 150, 120), 150);
      } else if (st === "loop") {
        if (x < 0.95) { this.spin -= this.d * dt * 16 * smooth(x / 0.9); if (x < 0.6) this.d = k.u > this.u ? 1 : -1; }
        else {
          const v = 500 + ph * 55; this.u += this.d * v * dt; this.spin -= (this.d * v * dt) / WHEEL; this.wave = [{ s: f.s(this.u) }];
          if (!this.done) { const e = f.at(this.u, WHEEL); if (g.strike({ x: e.x, y: e.y, r: 62, dmg: 14, dx: f.dx * this.d, dy: f.dy * this.d, knock: 620, kind: "loop", onParry: () => this.stun() }) !== "miss") this.done = true; }
          if (Math.random() < dt * 40) { const e = f.at(this.u, 4); g.fx.chips(e.x, e.y, 1, f.nx, f.ny, 220, "amber", "01"); }
          if (this.state === "loop" && (this.d > 0 ? this.u > f.len - 40 : this.u < 40)) { this.ttl--; this.done = false; this.d = -this.d; g.sfx("clang"); g.shake(6); if (this.ttl <= 0) this.heap(f.fit(this.u, 130), 80); }
        }
      } else if (st === "wall") {
        const w = this.w; if (x > 0.95) { if (!w.go) { w.go = true; g.sfx("sweep"); } w.u += w.d * w.v * dt; }
        const low = w.rows.findIndex((r) => !r.high); this.wave = x > 0.6 && low >= 0 ? [{ s: f.s(w.u - w.d * w.rows[low].back) }] : [];
        if (x > 0.95) for (const q of this.p) if (q.on && q.slot >= 0 && !w.hit[q.slot >= w.half ? 1 : 0]) {
          if (g.strike({ x: q.x, y: q.y, r: 17, dmg: 13, dx: f.dx * w.d, dy: f.dy * w.d, knock: 540, kind: "wall", onParry: () => this.stun() }) !== "miss") w.hit[q.slot >= w.half ? 1 : 0] = true;
          if (this.state !== "wall") break;
        }
        if (this.state === "wall" && (w.d > 0 ? w.u - w.back > f.len + 30 : w.u + w.back < -30)) this.heap(f.fit(w.u - w.d * (w.back + 60), 130), 120);
      } else if (st === "ping") {
        this.big = clamp((x - 0.5) / 0.22, 0, 1); this.jaw = smooth((x - 0.75) / 0.4);
        if (x < 1.45 - ph * 0.1) { this.u += clamp(k.u - this.u, -620 * dt, 620 * dt); this.h += (345 - this.h) * Math.min(1, dt * 6); }
        else if (x > 1.68 - ph * 0.1) {
          if (!this.down) { this.down = true; g.sfx("whoosh"); }
          this.h -= 1950 * dt; const at = f.fit(this.u, 90);
          if (this.h < 260 && !this.done) for (const o of [-46, 0, 46]) { const e = f.at(at + o, Math.max(LOW, this.h) - 26); if (g.strike({ x: e.x, y: e.y, r: 46, dmg: 18, dx: -f.nx, dy: -f.ny, knock: 480, kind: "ping", onParry: () => { g.fx.word(e.x, e.y - 150, "PONG", "gold", 1.4); this.stun(true); } }) !== "miss") { this.done = true; break; } }
          if (this.state === "ping" && this.h <= LOW) { this.h = LOW; this.jaw = 0; this.shock(); this.set("stuck"); }
        }
      } else if (st === "stuck") { if (x > REST[ph] * 0.8) this.burst(); }
      else if (st === "heap") { if (x > REST[ph]) { g.sfx("buzz"); this.set("loose"); } }
      else if (st === "stun") { if (this.big) { this.h += (LOW - this.h) * Math.min(1, dt * 9); this.jaw = 0.4 + Math.sin(x * 9) * 0.08; } if (x > 2.6) { if (this.big) this.burst(); else this.set("loose"); } }
      this.back += dt; if (this.back > 0.5) { this.back = 0; this.muster(); }
      this.fly(dt);
    }

    choose(k) {
      const g = this.g, f = this.f, ph = this.phase, all = ph === 1 ? ["wasp", "flood", "loop"] : ["wasp", "flood", "loop", "wall", "ping"], can = all.filter((q) => !this.last.includes(q)), pick = this.wish || can[(Math.random() * can.length) | 0];
      this.wish = null; this.last = [pick].concat(ph === 1 ? [] : this.last.slice(0, 1)); this.d = k.u > f.len / 2 ? 1 : -1;      // it comes from the roomier side
      if (pick === "wasp") { this.times = ph; this.need = 1.05 - ph * 0.09; this.u = f.fit(k.u - this.d * 350, 120); this.h = 285; this.to = k.u; this.pack(SHAPE.wasp.length, (i) => this.place(i)); }
      if (pick === "flood") { this.left = 7 + ph * 3; this.sent = 0; this.u = f.fit(k.u, 60); this.pack(N, (i) => this.place(i, "flood")); }
      if (pick === "loop") { this.ttl = ph === 3 ? 3 : 2; this.u = f.fit(k.u - this.d * 400, 100); this.spin = 0; this.pack(19, (i) => this.place(i, "loop")); }
      if (pick === "wall") {
        const hi = Math.random() < 0.5, rows = ph === 2 ? [{ high: hi, back: 0 }] : [{ high: hi, back: 0 }, { high: !hi, back: 400 }], from = this.d > 0 ? Math.max(40, k.u - 560) : Math.min(f.len - 40, k.u + 560);
        this.w = { d: this.d, u: from, v: 400 + ph * 40, rows, half: rows[0].high ? 12 : 9, back: rows.length > 1 ? 400 : 0, hit: [false, false] };
        this.pack(this.w.half + (rows.length > 1 ? (rows[1].high ? 12 : 9) : 0), (i) => this.place(i, "wall"));
      }
      if (pick === "ping") { this.down = false; this.big = 0; this.jaw = 0; this.pack(0); }
      this.set(pick); g.sfx(pick === "ping" ? "rumble" : pick === "loop" ? "rattle" : "hiss");
    }
    // a place of the shape in progress: along the edge, above it
    place(i, st) {
      st = st || this.state;
      if (st === "flood") { const w = Math.min(820, this.f.len - 60), n = 19, u = clamp(this.u, w / 2, this.f.len - w / 2); return [u + ((i % n) / (n - 1) - 0.5) * w, Math.min(640, this.f.deep) - 40 - ((i / n) | 0) * 42]; }
      if (st === "loop") { const n = i < 12 ? 12 : i < 18 ? 6 : 1, r = i < 12 ? 70 : i < 18 ? 33 : 0, a = (i / n) * TAU + this.spin; return [this.u + Math.cos(a) * r, WHEEL + Math.sin(a) * r, a]; }
      if (st === "wall") {
        const w = this.w, two = i >= w.half, r = w.rows[two ? 1 : 0]; if (two) i -= w.half; const c = r.high ? 2 : 3, row = (i / c) | 0;
        return [w.u - w.d * (r.back + (i % c) * 42 + (row & 1) * 12), (r.high ? 176 : 16) + row * 33];
      }
      const s = SHAPE.wasp[i]; return s ? [this.u + s.x * GX * this.d, this.h + s.y * GY] : [this.u, this.h];
    }
    heap(u, spread) { this.u = u; this.big = 0; this.h = 0; this.set("heap"); this.pack(N); for (const q of this.p) { q.jx += rnd(-1, 1) * spread * 3; q.jy += rnd(-1, 1) * spread * 3; q.fall = null; q.hot = 0; } this.g.sfx("thunk"); }
    stun(big) { const g = this.g, f = this.f, k = this.foe(); if (!big) { this.big = 0; this.u = f.fit(k.u - this.d * 90, 120); this.pack(N); for (const q of this.p) { q.jx += rnd(-600, 600); q.jy += rnd(-600, 600); q.fall = null; q.hot = 0; } } this.set("stun"); g.sfx("clang"); g.shake(10); }
    burst() { const g = this.g, e = this.f.at(this.u, this.h); this.big = 0; for (const q of this.p) { const a = Math.random() * TAU; q.x = e.x; q.y = e.y; q.size = 0.3; q.jx = Math.cos(a) * 900; q.jy = Math.sin(a) * 900; } this.pack(0); this.h = 232; g.fx.ring(e.x, e.y, 20, 220, 0.45, "amber"); g.sfx("buzz"); this.set("loose"); }
    shock() {
      const g = this.g, f = this.f; g.sfx("burst"); g.shake(18);
      for (let i = -4; i <= 4; i++) { const e = f.at(this.u + i * 26, 2); g.fx.chips(e.x, e.y, 5, f.nx, f.ny, 430, i & 1 ? "amber" : "ice", "01#"); }
      g.crack(f.s(this.u), 1, 110); for (const d of [-1, 1]) this.quake.push({ s: f.s(this.u), d, v: 700 + this.phase * 60, life: 1.1, hit: false });
    }
    // the ground it shook: a ripple to jump over, both ways
    quakes(dt) {
      const g = this.g, A = g.arena, k = g.knight;
      for (const w of this.quake) {
        w.s = A.wrap(w.s + w.d * w.v * dt); w.life -= dt; g.crack(w.s, 0.5, 44); if (Math.random() < dt * 40) { const p = A.at(w.s, 6); g.fx.chips(p.x, p.y, 1, p.nx, p.ny, 330, "ice", "01"); }
        if (w.hit || k.mode !== "edge" || Math.abs(A.gap(w.s, k.s)) > 32) continue;
        const b = A.at(k.s, 0), c = k.center(); if (g.strike({ x: c.x, y: c.y, r: 20, dmg: 10, dx: b.tx * w.d, dy: b.ty * w.d, knock: 520, kind: "quake" }) !== "miss") w.hit = true;
      }
      this.quake = this.quake.filter((w) => w.life > 0);
      if (this.state === "stuck") this.wave = this.quake.filter((w) => !w.hit);
    }
    // the swarm grows thinner with its health, and lost packets are sent again
    want() { return Math.round(lerp(29, N, this.hp / this.maxHp)); }
    muster() { if (this.big) return; const n = this.alive().length; if (n < this.want()) { const q = this.p.find((o) => !o.on); const e = this.f.at(this.u, this.h + 60); Object.assign(q, { on: true, size: 0, x: e.x, y: e.y, jx: 0, jy: 0, slot: -1, fall: null, hot: 0 }); } }

    // where a parcel is going: { tx, ty, tz, ta, k } and how it looks on the way
    goal(q, dt) {
      const f = this.f, st = this.state, t = this.t, s = q.slot; let u, h, z = 0, a = 0, k = 9, tint = null, loose = false;
      if (st === "loose" || (s < 0 && !GATHER.has(st))) {      // three rings, turning against each other
        const i = st === "loose" ? q.i : -1 - s, o = i < 18 ? 0 : i < 31 ? 1 : 2, n = [18, 13, 7][o], j = i - [0, 18, 31][o], r = [[238, 122], [154, 74], [70, 30]][o], w = (j / n) * TAU + t * [0.85, -1.15, 1.6][o], busy = st !== "loose";
        u = (busy ? f.fit(this.foe().u, 60) : this.u) + Math.cos(w) * r[0]; h = (busy ? 420 : this.h) + Math.sin(w) * r[1] + Math.sin(t * 5 + i * 2.4) * 9; z = Math.sin(w) * 70; k = 6; loose = true; a = Math.cos(w) * -0.18;
      } else if (st === "wasp" || st === "swoop" || st === "enter" || st === "roar") {
        const c = SHAPE.wasp[s] || SHAPE.wasp[0], fl = c.c === "W" ? Math.sin(t * 38) * (c.y - 1) * 0.42 : 0, sh = st === "wasp" && this.st > this.need * 0.6 ? rnd(-3, 3) : 0;
        u = this.u + c.x * GX * this.d + sh; h = this.h + (c.y + fl) * GY + sh; z = c.c === "W" ? -26 : c.c === "L" ? 10 : 0; tint = c.c === "S" && st !== "enter" && Math.sin(t * 30) > 0 ? HOT : c.tint; k = st === "swoop" ? 40 : st === "wasp" && this.st > 0.4 ? 22 : 11;
        if (st === "enter") k = 1.5 + this.st * 7;
      } else if (st === "flood") { const w = this.place(s, st); u = w[0]; h = w[1]; loose = true; if (q.hot > 0) { h -= 10; tint = HOT; } }
      else if (st === "loop") { const w = this.place(s, st); u = w[0]; h = w[1]; a = w[2] - Math.PI / 2; tint = s & 1 ? C.Y : C.B; k = this.st < 0.5 ? 10 : 60; if (this.st < 0.95) tint = Math.sin(t * 30) > 0.2 ? HOT : tint; }
      else if (st === "wall") { const w = this.place(s, st); u = w[0]; h = w[1]; k = this.st < 0.6 ? 10 : 34; tint = this.st < 0.95 && Math.sin(t * 30) > 0.2 ? HOT : null; }
      else if (st === "ping" || st === "dying") { u = this.u; h = this.h; k = 11; }
      else { // a heap: 9, 8, 7... and the whole thing breathes a little
        let i = Math.max(0, s), row = 0; while (row < 6 && i >= 9 - row) { i -= 9 - row; row++; } const n = 9 - row;
        u = this.u + (i - (n - 1) / 2) * 43 + Math.sin(row * 2.3) * 7; h = 16 + row * 31; a = Math.sin(q.i * 3.7) * 0.12; k = 10; z = (q.i % 3) * 5; if (this.dead) tint = [0.62, 0.62, 0.66];
      }
      const e = f.at(u, h); q.tx = e.x; q.ty = e.y; q.tz = z; q.ta = a; q.k = k; q.tint = tint; q.loose = loose;
    }
    fly(dt) {
      const g = this.g, f = this.f, A = g.arena, v = 560 + this.phase * 45;
      for (const q of this.p) {
        if (!q.on) continue;
        q.size = this.big ? Math.max(0, q.size - dt * 6) : Math.min(1, q.size + dt * 3); q.flash = Math.max(0, q.flash - dt * 6);
        if (q.hot > 0 && (q.hot -= dt) <= 0) { q.hot = 0; q.fall = 1; q.loose = true; g.sfx("spit"); }
        if (q.fall > 0) {                                                 // on its way down
          q.x -= f.nx * v * dt; q.y -= f.ny * v * dt; q.a = f.up; q.tint = HOT;
          const r = g.strike({ x: q.x, y: q.y, r: 17, dmg: 9, dx: -f.nx, dy: -f.ny, knock: 300, kind: "packet" });
          if (r === "parry") { q.on = false; q.fall = null; g.spawnShot({ src: "reflect", hostile: false, home: true, x: q.x, y: q.y, vx: f.nx * 780, vy: f.ny * 780, r: 17, mesh: P.pack, u: 1.9, dmg: 27, life: 3, tint: [1.5, 1.2, 0.6] }); continue; }
          if (r !== "miss") { q.fall = null; q.jx = f.nx * 420 + rnd(-300, 300); q.jy = f.ny * 420 + rnd(-300, 300); }
          else if (f.h(q.x, q.y) < 17) { const e = f.at(f.u(q.x, q.y), 17); Object.assign(q, { fall: -0.8, x: e.x, y: e.y, tint: null, loose: false }); g.fx.chips(q.x, q.y, 3, f.nx, f.ny, 240, "ice", "01"); }
          continue;
        }
        if (q.fall < 0) { q.fall += dt; if (q.fall >= 0) q.fall = null; continue; }      // it lies where it fell
        this.goal(q, dt);
        const k = 1 - Math.exp(-dt * q.k), m = 16; q.x += (q.tx - q.x) * k + q.jx * dt; q.y += (q.ty - q.y) * k + q.jy * dt; q.z += (q.tz - q.z) * k; q.jx *= Math.exp(-dt * 5); q.jy *= Math.exp(-dt * 5);
        if (this.state !== "enter" && this.state !== "swoop" && this.state !== "wall") { q.x = clamp(q.x, A.L + m, A.R - m); q.y = clamp(q.y, A.T + m, A.B - m); }
        let d = (f.up + q.ta - q.a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; q.a += d * Math.min(1, dt * (this.state === "loop" ? 60 : 10));
      }
    }

    // the end: all of it into the giant parcel, which falls and does not get up
    fall(dt) {
      const g = this.g, f = this.f;
      if (this.state !== "dying" && this.state !== "dead") {
        const k = this.chase(); this.set("dying"); this.dying = true; this.quake = []; this.end = this.f.fit(k.u + (k.u > this.f.len / 2 ? -1 : 1) * 150, 120); if (this.h < 60) this.h = 60;
        this.was = this.big; for (const q of this.p) { q.fall = null; q.hot = 0; q.slot = 0; } g.sfx("roar"); this.jaw = 0.8;
      }
      if (this.state !== "dying") return;
      const x = this.st; this.big = this.was ? 1 : clamp((x - 0.55) / 0.3, 0, 1); this.u = lerp(this.u, this.end, Math.min(1, dt * 5));
      if (x < 1.0) { this.h += (260 - this.h) * Math.min(1, dt * 6); this.jaw = 0.55 + Math.sin(x * 40) * 0.25; if (Math.random() < dt * 26) { const e = f.at(this.u + rnd(-90, 90), this.h + rnd(-60, 60)); g.fx.chips(e.x, e.y, 6, f.nx, f.ny, 420, Math.random() < 0.5 ? "ice" : "amber", "01"); g.fx.spark(e.x, e.y, 8, "ember", 460, { g: 700 }); } }
      else { this.vh = (this.vh || 0) - 2600 * dt; this.h = Math.max(LOW, this.h + this.vh * dt); this.jaw = Math.max(0, this.jaw - dt * 3); }
      if (x > 1 && this.h <= LOW && !this.done) { this.done = true; this.shock(); this.quake = []; const e = f.at(this.u, 60); g.fx.spark(e.x, e.y, 40, "ember", 620, { g: 900 }); }
      if (x > 2.1) { this.set("dead"); this.dying = false; this.h = LOW; this.big = 1; }
    }

    hittables() {
      const f = this.f, A = this.g.arena;
      if (this.big > 0.5) { const e = f.at(f.fit(this.u, 90), this.h); return [{ x: e.x, y: e.y, r: 68, part: "head", i: -1, id: 0 }]; }
      const out = [], wasp = this.state === "wasp" || this.state === "swoop";
      for (const q of this.p) if (q.on && q.size > 0.5 && A.inside(q.x, q.y) > -4) { const c = wasp && q.slot >= 0 && SHAPE.wasp[q.slot].c; out.push({ x: q.x, y: q.y, r: 23, part: c === "E" || c === "H" ? "head" : "body", i: q.i, id: 0 }); }
      return out;
    }
    target() { let x = 0, y = 0, n = 0; if (this.big > 0.5) return Object.assign(this.f.at(this.u, this.h), { r: 74, id: 0 }); for (const q of this.p) if (q.on && q.fall == null) { x += q.x; y += q.y; n++; } return n ? { x: x / n, y: y / n, r: 62, id: 0 } : Object.assign(this.f.at(this.u, this.h), { r: 60, id: 0 }); }
    eyes() {
      const f = this.f; if (this.big > 0.5) return [-1, 1].map((q) => Object.assign(f.at(this.u + q * 19 * BIG, this.h - 3 * BIG), { r: 15 }));
      const e = (this.state === "wasp" || this.state === "swoop") && this.p.find((q) => q.on && q.slot >= 0 && SHAPE.wasp[q.slot].c === "E"); return e ? [{ x: e.x, y: e.y, r: 13 }] : [];
    }
    damage(n, info) {
      if (this.dead) return 0;
      const g = this.g, f = this.f, st = this.state, open = st === "stun" ? 1.5 : st === "heap" || st === "stuck" ? 1.25 : st === "loose" ? 0.75 : 1, dealt = Math.min(this.hp, Math.round(n * open)), x = info && info.x != null ? info.x : this.g.W / 2, y = info && info.y != null ? info.y : this.g.H / 2;
      this.hp -= dealt; this.flash = 1;
      const c = g.knight.center(); g.fx.chips(x, y, 9, f.nx, f.ny, 420, "ice", "01");
      if (!this.big) for (const q of this.p) if (q.on) { const d = Math.hypot(q.x - x, q.y - y); if (d < 84) { const a = Math.atan2(q.y - c.y, q.x - c.x), v = 620 * (1 - d / 110); q.jx += Math.cos(a) * v; q.jy += Math.sin(a) * v; q.flash = 1; } }
      while (!this.big && this.alive().length > this.want()) {              // one packet lost for good
        let b = null, bd = 1e9; for (const q of this.p) if (q.on) { const d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; b = q; } }
        b.on = false; b.fall = null; this.wreck.push({ x: b.x, y: b.y, vx: f.nx * 260 + rnd(-260, 260), vy: f.ny * 260 + rnd(-260, 260), nx: f.nx, ny: f.ny, a: b.a, s: rnd(-9, 9), life: 1.5 }); if (this.wreck.length > 12) this.wreck.shift();
      }
      const q = this.hp / this.maxHp, ph = q > 0.64 ? 1 : q > 0.3 ? 2 : 3;
      if (ph > this.phase && this.hp > 0) {
        this.phase = ph; g.sfx("phase"); g.fx.show(ph === 2 ? g.L("the packets speed up", "i pacchetti accelerano") : g.L("the network is flooded", "la rete è intasata"), "", 2);
        if (!this.big) { const k = this.chase(); for (const o of this.p) { o.fall = null; o.hot = 0; } this.d = k.u > this.f.len / 2 ? 1 : -1; this.u = this.f.fit(k.u - this.d * 240, 200); this.h = 300; this.pack(SHAPE.wasp.length, (i) => this.place(i, "roar")); this.set("roar"); }
      }
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }
    deathSpot() { const e = this.f.at(this.end == null ? this.u : this.end, 0); return { edge: this.f.edge, x: e.x, y: e.y }; }
    remap(mx, my) {
      const A = this.g.arena, e = this.f.edge, r = this.u / this.f.len; this.f = new D.Side(A, A.sOn(e, 0.5)); this.u = r * this.f.len; if (this.end != null) this.end = this.f.fit(this.end, 120);
      for (const q of this.p) { q.x = mx(q.x); q.y = my(q.y); q.fall = null; q.hot = 0; } this.quake = []; this.wreck = [];
      if (!this.dead) { this.big = 0; this.h = 232; this.pack(0); this.set("loose"); }
    }

    // ---- picture ----
    backdrop(R, g) {
      const k = Math.max(g.W / 1240, 0.6) * 1.25, at = M.chain(M.move(g.W / 2, g.H * 0.47, -380), M.scale(k)); R.model(NET, at, { tint: [0.2, 0.17, 0.13] });
      const l = []; for (let i = 0; i < 26; i++) { const c = CABLE[(i * 5) % CABLE.length], p = NODE[c[0]], q = NODE[c[1]], w = (g.time * (0.16 + (i % 4) * 0.05) + i * 0.37) % 1, v = M.at(at, lerp(p[0], q[0], w), lerp(p[1], q[1], w), 2); for (let j = 0; j < 3; j++) l.push(v[0] + j * 5, v[1], v[2], 0, 0, 1, 150, 104, 50, 1); }
      R.points(l, 6);
    }
    draw(R) {
      const g = this.g, f = this.f, st = this.state, t = this.t, fade = this.crumble || 0, busy = st === "wasp" || st === "swoop";
      for (const w of this.wreck) F.parcel(R, { x: w.x, y: w.y, z: 20, a: w.a, u: 1.7, out: true, tint: [0.6, 0.6, 0.62], fade: 1 - clamp(w.life / 0.5, 0, 1) });
      if (this.big < 1) for (const q of this.p) {
        if (!q.on || q.size <= 0.05) continue;
        const still = st === "heap" || st === "stun" || this.dead, u = (q.loose ? 1.6 : PU) * (0.25 + 0.75 * q.size);
        F.parcel(R, { x: q.x, y: q.y, z: q.z, a: q.a, u, loose: q.loose && !still, flap: ((t * 17 + q.i * 0.37) | 0) & 1, out: st === "stun" || this.dead, turn: busy ? 0.3 * this.d : q.loose ? Math.sin(t * 1.1 + q.i) * 0.35 : 0.24, tip: 0.16, flash: q.flash * 0.7, tint: q.tint, fade });
      }
      if (this.big > 0) {
        const hover = st === "ping", tr = st === "stuck" && this.st > REST[this.phase] * 0.55 ? Math.sin(t * 60) * 2 : 0, e = f.at(f.fit(this.u, 90) + tr, this.h);
        F.bigParcel(R, { x: e.x, y: e.y, z: 0, a: f.up + (st === "dying" ? Math.sin(t * 34) * 0.08 * (this.h > LOW ? 1 : 0) : 0), u: BIG * (0.4 + 0.6 * this.big), jaw: this.jaw, turn: hover ? Math.sin(t * 3) * 0.14 : 0.26, tip: hover ? -0.1 : 0.12, out: st === "stun" || this.dead, flash: this.flash * 0.7, fade: Math.max(fade, 0.7 * (1 - this.big)), tint: this.dead ? [0.72, 0.7, 0.7] : hover && !this.down && Math.sin(t * 34) > 0.3 ? [1.25, 0.86, 0.78] : null });
        if (hover && !this.down) { const w = 96; for (let o = -w; o <= w; o += 9) { const p = f.at(f.fit(this.u, 90) + o, 6); R.put(R.col(p.x), R.row(p.y), Math.abs(o) > w - 12 ? "+" : f.edge === "left" || f.edge === "right" ? "|" : "=", Math.sin(t * 26) > 0 ? "ember" : "amber", 0.95, 2); } }
      }
      for (const q of this.p) if (q.on && (q.hot > 0 || q.fall > 0)) { const p = f.at(f.u(q.x, q.y), 8); R.put(R.col(p.x), R.row(p.y), "v^<>"[{ floor: 0, ceiling: 1, left: 2, right: 3 }[f.edge]], "ember", 1, 2); R.put(R.col(p.x) - 1, R.row(p.y), "[", "ember", 0.8, 2); R.put(R.col(p.x) + 1, R.row(p.y), "]", "ember", 0.8, 2); }
      const say = (u, h, w, c) => { const e = f.at(u, h); R.word(e.x, e.y, w, c, 1); };
      if (st === "wasp") say(this.u + this.d * 90, this.h + 150, "!!", "ember");
      if (st === "flood" && this.st < 0.9) say(this.u, Math.min(640, f.deep) - 150, "SYN FLOOD", "ember");
      if (st === "loop") say(this.u, 214, "TTL " + this.ttl, this.st < 0.95 ? "ember" : "gold");
      if (st === "wall" && this.st < 0.95) say(this.w.u + this.w.d * 40, 262, "FIREWALL", "ember");
      if (st === "ping" && this.big > 0.4) say(this.u, this.h + 118, "PING", "ember");
      if (st === "stun") for (let i = 0; i < 4; i++) { const a = t * 5 + i * 1.571; say(this.u + Math.cos(a) * 70, (this.big ? 190 : 165) + Math.sin(a) * 14, "*", "gold"); }
      for (const w of this.quake) for (let i = -2; i <= 2; i++) for (let h = 0; h < 62 * (1 - Math.abs(i) / 3); h += 9) { const p = g.arena.at(w.s + i * 11, h); R.put(R.col(p.x), R.row(p.y), "01"[Math.random() * 2 | 0], h > 40 ? "white" : "ice", Math.min(1, w.life * 3), 2); }
    }
  }
  D.registerMonster("swarm", {
    name: { en: "The packet swarm", it: "Lo sciame di pacchetti" },
    hint: { en: "The shape they take tells you what is coming.", it: "La forma che prendono ti dice cosa sta per arrivare." },
    lines: { won: { en: "You scattered the swarm", it: "Hai disperso lo sciame" }, paused: { en: "The swarm hums and waits", it: "Lo sciame ronza e aspetta" }, lost: { en: "The packets fly off to be delivered elsewhere. Try again whenever you like.", it: "I pacchetti vanno a farsi consegnare altrove. Riprova quando vuoi." } },
    create: (game) => new Swarm(game)
  });
  D.registerLevel({ id: "swarm", order: 3, numeral: "III", name: { en: "The packet swarm", it: "Lo sciame di pacchetti" }, monster: "swarm", props: true });
})();
