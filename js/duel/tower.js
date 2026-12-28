/*
  IV, the siege tower. A building on wheels that has come to knock the knight down. Its fight can be read in its height: three storeys,
  slow and heavy; then two, faster; then the ground floor alone, frantic. The weak point is the crown, up there with the fire: arrows
  and jumps reach it, the sword only when the tower bends its knees, which it does after every blow and most of all after a parry.
    ram      the mouth opens, the ram glows and shoots out: jump it, step back, or parry
    bridge   the drawbridge slams down in front and a ripple runs through the ground both ways: jump
    arrows   volleys of three from the slits, which flare up before each one: jump, or parry one and it flies back
    barrels  burning, thrown from the top: marks on the ground show where they will land
    charge   smoke, then it runs down the whole edge, ram first, and crashes at the end (from the second phase)
    hop      two leaps with a twist and then a bigger one, which shakes the ground (third phase)
  When he goes to another side of the screen it folds up, sinks into the edge and rises next to him.
  Everything is worked out in the frame of one edge (D.Side): u along it, h above it.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, F = D.figures, P = F.towerParts, U = 1.9, YAW = 0.38, DEEP = -75, TAU = Math.PI * 2;
  const PHASE = {
    1: { idle: 1.1, rest: 2.3, speed: 135, ram: 0.85, reach: 92, thrusts: 1, bridge: 0.75, slams: 1, ripple: 640, volleys: 2, barrels: 3 },
    2: { idle: 0.85, rest: 2.0, speed: 205, ram: 0.68, reach: 100, thrusts: 1, bridge: 0.6, slams: 1, ripple: 700, volleys: 3, barrels: 4, charge: 0.95, run: 660 },
    3: { idle: 0.55, rest: 1.7, speed: 300, ram: 0.54, reach: 100, thrusts: 2, bridge: 0.48, slams: 2, ripple: 760, volleys: 3, barrels: 5, charge: 0.75, run: 800 }
  };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, out = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3), rnd = (a, b) => a + Math.random() * (b - a);

  // the place it comes from, far behind: the walls of a castle under siege
  const CASTLE = (() => {
    const merlon = (x, n, w) => (((x % n) + n) % n) < w;
    const shape = (x, y) => {                                           // which building is at this point, 0 the sky
      if (Math.abs(x - 74) < 13 && y < 58) return 2;
      if (y >= 58 && y < 86 && Math.abs(x - 74) < (86 - y) * 0.62) return 3;
      if (Math.abs(x + 82) < (y > 60 ? 21 : 17) && (y < 70 || (y < 77 && merlon(x + 82 - 3, 12, 7)))) return 4;
      if (y < 34 || (y < 40 && merlon(x, 13, 8))) return Math.abs(x - 6) < 11 && y < 22 - Math.pow(Math.abs(x - 6) / 11, 3) * 9 ? 6 : 5;
      if (Math.abs(x + 12) < 26 && (y < 60 || (y < 66 && merlon(x + 12 - 3, 13, 7)))) return 7;
      return 0;
    };
    const lit = [[74, 40], [-88, 50], [-74, 34], [-24, 50], [-2, 50], [44, 18], [-46, 18]];
    return cloud([-132, 132, 0, 88, 0, 0], (x, y) => {
      const s = shape(x, y); if (!s) return null;
      if (lit.some((w) => Math.abs(x - w[0]) < 2 && Math.abs(y - w[1]) < 4)) return [255, 190, 110, 1];
      if (s === 6) return x % 4 === 0 || y % 6 === 0 ? [150, 146, 140, 1] : [0, 0, 0, 1];
      const edge = shape(x - 1, y) !== s || shape(x + 1, y) !== s || shape(x, y + 1) !== s, c = edge ? 235 : (Math.floor(y / 4) * 3 + x) % 9 === 0 || y % 4 === 0 ? 66 : 34;
      return [c, c * 0.96, c * 0.9, 1];
    });
  })();

  class Tower {
    constructor(game) {
      const A = game.arena;
      this.g = game; this.hp = this.maxHp = 2600; this.dead = this.dying = false; this.phase = 1; this.skeleton = "tower";
      this.f = new D.Side(A, A.project(game.startX, A.B)); this.u = this.f.fit(this.f.u(game.startX, A.B), 100); this.d = this.foe().u > this.u ? 1 : -1;
      this.t = 0; this.v = 0; this.wheel = 0; this.twist = 0; this.sway = 0; this.sv = 0; this.floors = 2; this.gap = 0; this.flash = 0; this.away = 0;
      this.pose = { knees: 1, lean: 0, open: 0, bridge: 0, ram: -2, rage: 0, fire: 1, yaw: YAW };      // what the attacks play with, see go()
      this.last = []; this.wave = []; this.quake = []; this.wreck = []; this.smoke = []; this.blaze = [];
      this.h = -this.tall(); this.set("enter"); game.sfx("rumble");
    }
    set(s) { this.state = s; this.st = 0; this.done = this.shot = false; this.sent = 0; }
    tall() { return (150 + this.floors * 30) * U; }
    goTo(s) { const A = this.g.arena, p = A.at(s); this.f = new D.Side(A, s); this.u = this.f.fit(this.f.u(p.x, p.y), 110); this.h = this.v = 0; this.d = this.foe().u > this.u ? 1 : -1; this.twist = 0; this.set("rest"); this.st = -2; }      // for the tests: out, quiet, vulnerable

    // ---- where things are ----
    foe() { const c = this.g.knight.center(); return { c, u: this.f.u(c.x, c.y), h: this.f.h(c.x, c.y) }; }
    shape() {
      const p = this.f.at(this.u, this.h), o = this.pose, w = this.twist, q = w - Math.floor(w);      // half a turn: it shows its front, and comes out looking the other way
      return { x: p.x, y: p.y, z: DEEP, a: this.f.up, dir: Math.round(w) % 2 ? this.d : -this.d, u: U, yaw: lerp(o.yaw, Math.PI / 2, smooth(1 - Math.abs(2 * q - 1))), floors: this.floors, gap: this.gap,
        knees: o.knees, lean: o.lean, open: o.open, bridge: o.bridge, ram: o.ram, sway: this.sway, wheel: this.wheel, rock: Math.sin(this.wheel * 3) * Math.min(1, Math.abs(this.v) / 200) * 0.02 };
    }
    joints() { return this.J || (this.J = F.towerPose(this.shape())); }
    at(m, x, y, z) { const p = M.at(m, x, y, z || 0); return { x: p[0], y: p[1] }; }
    head() { return this.at(this.joints().ram, 20, -3); }

    // ---- moving ----
    // every part of the pose goes toward a value at its own pace: { name: [value, pace] }
    go(o, dt) { for (const n in o) this.pose[n] += (o[n][0] - this.pose[n]) * (1 - Math.exp(-dt * o[n][1])); this.J = null; }
    settle(dt) { this.h += clamp(-this.h, -900 * dt, 900 * dt); this.J = null; }
    roll(du) { const to = this.f.fit(this.u + du, 96); this.wheel += ((to - this.u) * this.d) / (19 * U); this.u = to; this.J = null; }
    drive(to, v, dt) { const dv = clamp(clamp((to - this.u) * 4, -v, v) - this.v, -760 * dt, 760 * dt); this.v += dv; this.sv -= dv * this.d * 0.003; this.roll(this.v * dt); }
    look(k) { if (this.twist <= 0 && (k.u - this.u) * this.d < -30) { this.d = -this.d; this.twist = 1; this.g.sfx("gate"); } }
    puff(u, h, n, vu) { for (let i = 0; i < n; i++) this.smoke.push({ u: u + rnd(-14, 14), h: h + rnd(-8, 8), vu: (vu || 0) + rnd(-30, 30), vh: rnd(30, 90), r: rnd(9, 17), life: rnd(0.5, 1), q: Math.random() }); if (this.smoke.length > 46) this.smoke.splice(0, this.smoke.length - 46); }
    chips(u, n, v, c, set) { const f = this.f, e = f.at(u, 3); this.g.fx.chips(e.x, e.y, n, f.nx, f.ny, v, c, set); }
    planks(m, w, y0, y1, n, v) {                                         // a part of it goes to pieces
      const f = this.f; for (let i = 0; i < n; i++) { const p = this.at(m, rnd(-w, w), rnd(y0, y1), 0), a = rnd(-1, 1); this.wreck.push({ x: p.x, y: p.y, vx: f.nx * rnd(0.1, 1) * v + f.dx * a * v, vy: f.ny * rnd(0.1, 1) * v + f.dy * a * v, nx: f.nx, ny: f.ny, a: rnd(0, 6), s: rnd(-9, 9), b: rnd(-0.6, 0.6), life: rnd(0.9, 1.7), part: i % 5 ? "plank" : "timber" }); }
      if (this.wreck.length > 46) this.wreck.splice(0, this.wreck.length - 46);
    }

    update(dt) {
      const g = this.g, A = g.arena; this.t += dt; this.st += dt; this.J = null;
      this.flash = Math.max(0, this.flash - dt * 7); this.twist = Math.max(0, this.twist - dt * (this.state === "hop" ? 4 : 2.8));
      this.sv += (-this.sway * 90 - this.sv * 4.5) * dt; this.sway = clamp(this.sway + this.sv * dt, -0.2, 0.2);      // the upper storeys bend like a whip
      if (this.gap > 0 && (this.hang -= dt) < 0) { this.gv += 620 * dt; this.gap -= this.gv * dt; if (this.gap <= 0) { this.gap = 0; this.pose.knees = 0.8; g.sfx("thunk"); g.shake(12); const p = this.at(this.joints().face, 0, 36); this.puff(this.f.u(p.x, p.y), this.f.h(p.x, p.y), 8); } }
      for (const w of this.wreck) { w.life -= dt; w.vx -= w.nx * 1500 * dt; w.vy -= w.ny * 1500 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.a += w.s * dt; if (A.inside(w.x, w.y) < 9 && w.vx * w.nx + w.vy * w.ny < 0) { w.vx *= -0.32; w.vy *= -0.32; w.s *= 0.4; } }
      this.wreck = this.wreck.filter((w) => w.life > 0);
      for (const s of this.smoke) { s.life -= dt; s.u += s.vu * dt; s.h += s.vh * dt; s.r += dt * 16; } this.smoke = this.smoke.filter((s) => s.life > 0);
      for (const b of this.blaze) b.life -= dt; this.blaze = this.blaze.filter((b) => b.life > 0);
      this.ripples(dt); this.wave = this.quake.filter((w) => !w.hit);
      if (this.dead) this.fall(dt); else this["on_" + this.state](dt, this.foe(), PHASE[this.phase]);
    }

    // it comes up out of the edge, storey after storey
    climb(k) { const f = this.f; this.h = -this.tall() * (1 - out(k)); if (Math.random() < 0.3) this.chips(this.u + rnd(-80, 80), 2, 420, Math.random() < 0.4 ? "amber" : "dim"); this.g.crack(f.s(this.u), 0.8, 90); }
    on_enter(dt) {
      const x = this.st, g = this.g; if (x < 1.1) { this.climb(x / 1.1); g.shake(4); } else this.h = 0;
      this.go({ knees: [x > 0.8 ? 0 : 1, 6], open: [x > 1.15 && x < 1.8 ? 1 : 0, 10], rage: [x > 1.15 ? 1 : 0, 9] }, dt);
      if (x > 1.15 && !this.done) this.roar();
      if (x > 2) this.set("roll");
    }
    roar() { const g = this.g, p = this.at(this.joints().face, 0, 0); this.done = true; this.sv += 0.8; g.sfx("gate"); g.sfx("roar"); g.shake(12); g.fx.ring(p.x, p.y, 60, 360, 0.6, "ember"); this.puff(this.f.u(p.x, p.y), this.f.h(p.x, p.y), 8, this.d * 60); }
    on_roar(dt) { if (!this.done) this.roar(); this.settle(dt); this.go({ knees: [0, 7], lean: [-0.05, 8], open: [this.st < 0.8 ? 1 : 0, 10], rage: [1, 9], bridge: [0, 9], ram: [-2, 9] }, dt); this.drive(this.u, 1, dt); if (this.st > 1.1) this.set("roll"); }

    on_roll(dt, k, q) {
      const K = this.g.knight, away = K.mode === "edge" && this.g.arena.at(K.s).edge !== this.f.edge;
      this.go({ knees: [0, 6], lean: [0, 6], open: [0.12 + 0.12 * Math.sin(this.t * (3 + 4 * this.phase)), 12], bridge: [0, 6], ram: [-2, 6], rage: [0, 6], fire: [1, 4], yaw: [YAW, 6] }, dt);
      this.look(k); this.drive(k.u - this.d * 165, q.speed, dt);
      if ((this.away = away ? this.away + dt : 0) > 0.28) { this.set("sink"); this.g.sfx("gate"); return; }
      if (this.st > q.idle && this.twist <= 0) this.choose(k, q);
    }
    // folded up, under the edge, and out again on his side
    on_sink(dt) {
      const x = this.st, A = this.g.arena, K = this.g.knight; this.go({ knees: [1, 14], bridge: [0, 14], open: [0, 14], ram: [-2, 20] }, dt); this.h = -this.tall() * smooth(x / 0.4); this.g.crack(this.f.s(this.u), 0.8, 90);
      if (Math.random() < dt * 30) this.chips(this.u + rnd(-80, 80), 3, 340, "dim");
      if (x < 0.42) return;
      const c = K.center(); this.f = new D.Side(A, K.mode === "edge" ? K.s : A.project(c.x, c.y)); const f = this.f, u = f.fit(f.u(c.x, c.y), 0), w = u > f.len / 2 ? -1 : 1;
      this.u = f.fit(u + w * 205, 100); this.d = -w; this.v = 0; this.twist = 0; this.quake = []; this.set("rise"); this.g.sfx("rumble");
    }
    on_rise(dt) { this.climb(this.st / 0.5); this.go({ knees: [this.st > 0.3 ? 0 : 1, 9] }, dt); if (this.st > 0.55) { this.h = 0; this.g.sfx("thunk"); this.g.shake(7); this.set("roll"); this.st = 0.4; } }

    choose(k, q) {
      const g = this.g, high = k.h > 240, far = Math.abs(k.u - this.u), w = { ram: high ? 0 : 3, bridge: high ? 0 : 2.4, arrows: high ? 3 : 1.8, barrels: high ? 3 : 1.8 };
      if (this.phase > 1) w.charge = high ? 0.4 : far > 260 ? 3.4 : 2.2; if (this.phase > 2) w.hop = high ? 0.6 : 3;
      for (const l of this.last) w[l] = 0;
      let pick = this.wish && w[this.wish] != null ? this.wish : null, sum = 0; for (const n in w) sum += w[n];
      if (!pick) { let r = Math.random() * sum; for (const n in w) if (w[n] > 0) { pick = n; if ((r -= w[n]) <= 0) break; } }
      this.wish = null; this.last = [pick].concat(this.last.slice(0, this.phase > 1 ? 1 : 0));
      this.wind = q[pick] || 0; this.times = { ram: q.thrusts, bridge: q.slams, hop: 3 }[pick] || 1; this.from = this.u; this.set(pick);
      g.sfx({ ram: "gate", bridge: "rattle", arrows: "tick", barrels: "hiss", charge: "rumble", hop: "gate" }[pick]);
    }
    // a blow of its own body reaches for him; a parry brings it to its knees
    blow(p, r, dmg, x, y, kind, knock) { if (this.done) return; if (this.g.strike({ x: p.x, y: p.y, r, dmg, dx: x, dy: y, knock, kind, onParry: () => this.stun() }) !== "miss") this.done = true; }

    on_ram(dt, k, q) {
      const s = this.st - this.wind, f = this.f, g = this.g;
      if (s < 0) {
        if (s < -0.25) this.look(k);
        this.drive(k.u - this.d * 185, q.speed * 1.3, dt); this.go({ open: [1, 8], bridge: [0.7, 9], ram: [-14, 10], rage: [1, 6], lean: [-0.06, 6], knees: [0, 8], yaw: [0.26, 6] }, dt); return;
      }
      if (!this.shot) { this.shot = true; this.v = 0; this.sv += 1; g.sfx("whoosh"); g.sfx("thunk"); g.shake(6); }
      const w = clamp(s / 0.13, 0, 1), o = this.pose; o.ram = lerp(-14, q.reach, w); o.lean = lerp(-0.06, 0.05, w); o.yaw = lerp(0.26, 0.5, w); this.J = null;      // it turns a shoulder, so that the ram passes in front of him
      if (s < 0.18) this.blow(this.head(), 30, 13, f.dx * this.d, f.dy * this.d, "ram", 640);
      if (this.state === "ram" && s > 0.45) { if (--this.times > 0) { this.wind = 0.42; this.set("ram"); g.sfx("gate"); } else this.set("rest"); }
    }

    on_bridge(dt, k, q) {
      const s = (this.st - this.wind) / 0.15, f = this.f, g = this.g, o = this.pose;
      if (s < 0) {
        if (this.wind - this.st > 0.25) this.look(k);
        this.drive(k.u - this.d * 160, q.speed * 1.3, dt); this.go({ bridge: [0.12 + 0.05 * Math.sin(this.st * 60), 14], open: [0.3, 8], ram: [-2, 10], rage: [1, 6], lean: [-0.11, 6], knees: [0, 8], yaw: [0.3, 6] }, dt); return;
      }
      if (s < 1) {
        o.bridge = lerp(0.12, 1, s * s); o.lean = lerp(-0.11, 0.14, s * s); this.v = 0; this.J = null;
        for (const x of [26, 42, 56]) this.blow(this.at(this.joints().bridge, x, 0), 26, 13, f.dx * this.d * 0.6 - f.nx * 0.8, f.dy * this.d * 0.6 - f.ny * 0.8, "bridge", 520);
      } else if (!this.shot) { this.shot = true; o.bridge = 1; this.J = null; const p = this.at(this.joints().bridge, 52, 0); this.slam(f.u(p.x, p.y), 1.2); }
      if (this.state === "bridge" && s > 3) { if (--this.times > 0) { this.wind = 0.5; this.set("bridge"); g.sfx("rattle"); } else this.set("rest"); }
    }
    // something heavy hits the ground at u: a ripple runs both ways
    slam(u, life) {
      const g = this.g, f = this.f; u = f.fit(u, 0); this.sv += 0.9; g.sfx("burst"); g.shake(15); g.crack(f.s(u), 1, 90);
      for (let i = -2; i <= 2; i++) this.chips(u + i * 30, 5, 420, i & 1 ? "amber" : "dim"); this.puff(u, 10, 6);
      for (const d of [-1, 1]) this.quake.push({ s: f.s(u), d, v: PHASE[this.phase].ripple, life, hit: false });
    }
    ripples(dt) {
      const g = this.g, A = g.arena, K = g.knight;
      for (const w of this.quake) {
        w.s = A.wrap(w.s + w.d * w.v * dt); w.life -= dt; g.crack(w.s, 0.5, 44); if (Math.random() < dt * 40) { const p = A.at(w.s, 6); g.fx.chips(p.x, p.y, 1, p.nx, p.ny, 330, "dim", "/\\|=#"); }
        if (w.hit || K.mode !== "edge" || Math.abs(A.gap(w.s, K.s)) > 30) continue;
        const b = A.at(K.s, 0), c = K.center(); if (g.strike({ x: c.x, y: c.y, r: 20, dmg: 9, dx: b.tx * w.d, dy: b.ty * w.d, knock: 480, kind: "ripple" }) !== "miss") w.hit = true;
      }
      this.quake = this.quake.filter((w) => w.life > 0);
    }

    on_arrows(dt, k, q) {
      // one volley for each jump: it keeps the time of a skipping rope
      const g = this.g, f = this.f, every = 0.85, next = 0.75 + this.sent * every, more = this.sent < q.volleys; this.look(k); this.drive(k.u - this.d * 190, q.speed * 0.7, dt);
      this.go({ open: [0.1, 8], bridge: [0, 8], ram: [-2, 8], rage: [more && next - this.st < 0.35 ? 1 : 0, 14], lean: [-0.04, 6], knees: [0, 8] }, dt);
      if (more && next - this.st > 0.2) this.aim = { u: k.u, h: g.knight.mode === "air" ? 74 : k.h };      // it takes aim a moment before, and at his feet if he is in the air
      if (more && this.st > next) {
        this.sent++; const J = this.joints(), s = J.floors[J.floors.length - 1], from = (x) => (s ? this.at(s.m, x * 18, 13, 24) : this.at(J.face, 2 + x * 15, 17, 24)), o = from(0), du = this.aim.u - f.u(o.x, o.y), up = Math.atan2(this.aim.h - f.h(o.x, o.y), Math.abs(du)), w = du < 0 ? -1 : 1, v = 520 + this.phase * 40;
        for (const i of [-1, 0, 1]) { const p = from(i * w * this.d), a = up + i * 0.15, vu = Math.cos(a) * v * w, vh = Math.sin(a) * v; g.spawnShot({ src: "bolt", kind: "arrow", hostile: true, face: true, mesh: P.bolt, u: 1.7, x: p.x, y: p.y, vx: f.dx * vu + f.nx * vh, vy: f.dy * vu + f.ny * vh, r: 13, dmg: 8, knock: 260, life: 3, trail: "ember" }); }
        g.sfx("loose"); this.sv -= 0.4;
      }
      if (!more && this.st > next - every + 0.35) this.set("rest");
    }

    on_barrels(dt, k, q) {
      const g = this.g, f = this.f, n = q.barrels, G = 1500, T = 1.05; this.look(k); this.drive(k.u - this.d * 190, q.speed * 0.7, dt);
      this.go({ open: [0.1, 8], bridge: [0, 8], ram: [-2, 8], fire: [1.6, 5], rage: [0.5, 5], knees: [Math.sin(this.st * 20) > 0.4 && this.sent ? 0.25 : 0, 14] }, dt);
      if (this.sent < n && this.st > 0.7 + this.sent * 0.19) {
        const i = this.sent++, p = this.at(this.joints().crown, 8, 34), to = f.fit(k.u + [0, 1, -1, 2, -2][i] * 118, 36), vu = (to - f.u(p.x, p.y)) / T, vh = (16 - f.h(p.x, p.y)) / T + (G * T) / 2;
        g.spawnShot({ src: "barrel", kind: "barrel", hostile: true, mesh: P.barrel, u: 1.7, x: p.x, y: p.y, vx: f.dx * vu + f.nx * vh, vy: f.dy * vu + f.ny * vh, r: 17, dmg: 10, knock: 420, life: 4, to, f, trail: "amber",
          steer: (s, h) => { if (!s.hostile) return; s.vx -= f.nx * G * h; s.vy -= f.ny * G * h; if (f.h(s.x, s.y) < 20 && s.vx * f.nx + s.vy * f.ny < 0) this.blast(s); } });
        g.sfx("whoosh"); this.sv -= 0.2; this.puff(f.u(p.x, p.y), f.h(p.x, p.y), 2);
      }
      if (this.sent >= n && this.st > 1.15 + n * 0.19) this.set("rest");
    }
    blast(s) {
      const g = this.g, f = s.f, u = f.u(s.x, s.y), e = f.at(u, 26), c = g.knight.center(), l = Math.hypot(c.x - e.x, c.y - e.y) || 1; s.dead = true; g.sfx("burst"); g.shake(6); g.crack(f.s(u), 0.9, 50);
      g.fx.chips(e.x, e.y, 9, f.nx, f.ny, 430, "amber"); g.fx.spark(e.x, e.y, 14, "ember", 460, { g: 600 }); this.blaze.push({ f, u, life: 0.75, q: Math.random() * 9 });
      g.strike({ x: e.x, y: e.y, r: 40, dmg: 9, dx: (c.x - e.x) / l, dy: (c.y - e.y) / l, knock: 460, kind: "blast" });
    }

    // it backs off, its wheels turning in place, and then nothing stops it until the edge ends
    on_charge(dt, k, q) {
      const x = this.st, f = this.f, g = this.g;
      if (x < this.wind) {
        if (x < 0.3) this.look(k);
        this.drive(this.from - this.d * 80, 150, dt); this.wheel += dt * 20 * smooth(x / this.wind);
        this.go({ open: [1, 8], bridge: [0.7, 8], ram: [24, 6], rage: [1, 6], lean: [0.07, 6], knees: [0, 8], yaw: [0.26, 6] }, dt);
        if (Math.random() < dt * 34) this.puff(this.u - this.d * 70, 14, 1, -this.d * 130); if (Math.random() < dt * 30) this.chips(this.u - this.d * rnd(20, 60), 1, 260, "dim"); return;
      }
      if (!this.shot) { this.shot = true; this.sv -= 1; g.sfx("roar"); g.shake(8); }
      this.v = clamp(this.v + this.d * 2600 * dt, -q.run, q.run); this.roll(this.v * dt); this.go({ lean: [0.03, 5] }, dt);
      const p = this.head(); this.blow(p, 36, 15, f.dx * this.d, f.dy * this.d, "charge", 660); if (this.state !== "charge") return;
      if (!this.done) this.wave.push({ s: f.s(f.u(p.x, p.y)) });
      if (Math.random() < dt * 40) this.puff(this.u - this.d * 70, 12, 1, -this.d * 60); if (Math.random() < dt * 50) this.chips(this.u, 1, 300, "amber");
      if (this.d > 0 ? this.u >= f.len - 97 : this.u <= 97) {
        this.v = 0; this.sv += 2; this.set("crash"); g.sfx("burst"); g.sfx("clang"); g.shake(20); g.crack(f.s(this.u + this.d * 150), 1, 120); this.planks(this.joints().cart, 30, 30, 60, 7, 420); this.chips(this.u + this.d * 110, 14, 480, "amber"); this.puff(this.u + this.d * 90, 40, 8);
      }
    }

    on_hop(dt, k) {
      const x = this.st, last = this.times < 2, C = last ? 0.5 : 0.34, T = 0.5, f = this.f;      // hop, hop, slam
      if (x < C) { this.go({ knees: [0.8, 16], bridge: [0, 12], open: [0.1, 9], ram: [-2, 12], rage: [1, 8], lean: [0, 8] }, dt); this.v = 0; this.from = this.u; this.to = f.fit(this.u + clamp(k.u - this.u, -270, 270), 100); return; }
      if (!this.shot) { this.shot = true; this.twist = 2; this.g.sfx("jump"); this.g.sfx("whoosh"); this.puff(this.u, 8, 5); }
      const p = clamp((x - C) / T, 0, 1); this.u = lerp(this.from, this.to, p); this.h = 4 * (last ? 200 : 150) * p * (1 - p); this.wheel += dt * 14; this.go({ knees: [0, 14] }, dt);
      if (p > 0.5) this.blow(f.at(this.u, this.h + 34), 50, 12, -f.nx, -f.ny, "hop", 460);
      if (this.state !== "hop" || p < 1) return;
      this.h = 0; this.twist = 0; this.pose.knees = 0.9; this.times--;
      if (last) { this.slam(this.u, 0.8); this.set("rest"); } else { this.g.sfx("thunk"); this.g.shake(8); this.g.crack(f.s(this.u), 0.7, 70); this.puff(this.u, 8, 5); this.set("hop"); }
    }

    // ---- its weak moments ----
    on_rest(dt, k, q) {
      this.drive(this.u, 1, dt); this.go({ knees: [0.5 + 0.05 * Math.sin(this.st * 6), 5], lean: [0.13, 5], open: [0.2 + 0.16 * Math.sin(this.st * 6), 9], bridge: [0.96, 6], ram: [-2, 3], rage: [0, 6], fire: [1, 4], yaw: [YAW, 5] }, dt);
      if (Math.random() < dt * 5) this.puff(this.u + this.d * 50, 100, 1, this.d * 50); if (this.st > q.rest) this.set("roll");
    }
    on_crash(dt, k, q) { this.go({ knees: [1, 9], lean: [0.27, 8], open: [0.1, 9], bridge: [1, 9], ram: [-2, 5], rage: [0, 8], fire: [0.7, 4], yaw: [YAW, 5] }, dt); if (this.st > q.rest * 1.35) this.set("roll"); }
    on_stun(dt) { this.settle(dt); this.drive(this.u, 1, dt); this.go({ knees: [1, 10], lean: [0.27 + 0.02 * Math.sin(this.st * 7), 6], open: [0.35, 9], bridge: [1, 9], ram: [-2, 4], rage: [0, 12], fire: [0.55, 4], yaw: [YAW, 5] }, dt); if (this.st > 2.5) this.set("roll"); }
    stun() { const g = this.g; this.v = 0; this.sv -= 2.4; this.pose.lean = -0.14; this.set("stun"); g.sfx("clang"); g.sfx("gate"); g.shake(12); this.puff(this.u, 20, 8); }

    // a storey blows up and what was above it hangs in the air for a moment, as in cartoons
    lose() {
      const g = this.g, J = this.joints(), s = J.floors[0]; if (!s) return;
      const p = this.at(s.m, 0, 16); this.planks(s.m, 30, 2, 30, 20, 560); this.puff(this.f.u(p.x, p.y), this.f.h(p.x, p.y), 12); g.fx.spark(p.x, p.y, 34, "ember", 620, { g: 700 }); g.fx.ring(p.x, p.y, 30, 260, 0.5, "amber");
      this.gap += s.part === "slit" ? 28 : 32; this.gv = 0; this.hang = 0.26; this.floors--; this.J = null; g.sfx("burst"); g.shake(18);
    }
    damage(n, info) {
      if (this.dead) return 0;
      const g = this.g, st = this.state, open = st === "stun" ? 1.5 : st === "rest" || st === "crash" ? 1.25 : 1, head = !info || info.part === "head", dealt = Math.min(this.hp, Math.round(n * open * (head ? 1 : 0.85)));
      this.hp -= dealt; this.flash = 1; this.hit = head ? "crown" : info.i; this.sv += 0.25;
      if (info && info.x != null) g.fx.chips(info.x, info.y, 7, this.f.nx, this.f.ny, 360, head ? "amber" : "dim", "/\\|=#'");
      const q = this.hp / this.maxHp, ph = q > 0.64 ? 1 : q > 0.3 ? 2 : 3;
      if (ph > this.phase && this.hp > 0) {
        this.phase = ph; g.sfx("phase"); g.fx.show(ph === 2 ? g.L("one floor down", "un piano in meno") : g.L("only the ground floor is left", "resta solo il pianterreno"), "", 2);
        while (this.floors > 3 - ph) this.lose();
        if (st !== "sink" && st !== "rise" && st !== "enter" && st !== "hop") { this.v = 0; this.set("roar"); }
      }
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }

    // ---- the end: it cracks, goes to pieces storey by storey, and the crown is thrown at his feet ----
    fall(dt) {
      const g = this.g, x = this.st, K = g.knight, c = K.center();
      if (this.state !== "dying" && this.state !== "dead") {
        const f = new D.Side(g.arena, K.mode === "edge" ? K.s : g.arena.project(c.x, c.y)), u = f.fit(f.u(c.x, c.y), 0), e = f.fit(u + (u > f.len / 2 ? -1 : 1) * 165, 120);
        this.grave = { f, u: e }; this.set("dying"); this.dying = true; this.quake = []; this.next = 0.5; g.sfx("roar"); g.sfx("gate"); this.top = null; return;
      }
      if (this.state !== "dying") return;
      if (!this.top) {
        this.settle(dt); this.go({ lean: [0.1 + 0.05 * Math.sin(x * 38), 9], open: [0.6, 9], knees: [0.3, 5], rage: [Math.sin(x * 50) > 0 ? 1 : 0, 30], bridge: [0.8, 8], ram: [-2, 9], fire: [1.5, 5] }, dt);
        if (Math.random() < dt * 24) { const p = this.at(this.joints().face, rnd(-34, 34), rnd(-30, 60)); g.fx.spark(p.x, p.y, 8, "ember", 460, { g: 700 }); g.fx.chips(p.x, p.y, 5, this.f.nx, this.f.ny, 380, "amber"); }
        if (x < this.next) return;
        if (this.floors > 0) { this.lose(); this.next = x + 0.24; return; }
        const J = this.joints(), p = this.at(J.crown, 0, 16); this.planks(J.cart, 36, 10, 50, 18, 520); this.planks(J.face, 32, 0, 34, 20, 640); this.puff(this.u, 40, 14); g.sfx("burst"); g.shake(20); g.fx.ring(p.x, p.y, 40, 320, 0.5, "ember");
        this.top = { x: p.x, y: p.y, a: this.f.up, k: 0 }; return;
      }
      const o = this.top; if (o.k < 1) { o.k = Math.min(1, o.k + dt / 0.55); if (o.k >= 1) { const e = this.grave.f; this.f = e; this.u = this.grave.u; this.set("dying"); this.st = 1.4; for (let i = -2; i <= 2; i++) this.chips(this.u + i * 34, 6, 400, i & 1 ? "amber" : "dim"); this.puff(this.u, 12, 12); g.sfx("burst"); g.sfx("thunk"); g.shake(16); g.crack(e.s(this.u), 1, 110); } }
      else if (x > 2.1) { this.set("dead"); this.dying = false; }
    }
    deathSpot() { const q = this.grave || { f: this.f, u: this.u }, e = q.f.at(q.u, 0); return { edge: q.f.edge, x: e.x, y: e.y }; }
    // the frame in which the closing scene draws the bones: the remains lie in the same place, so that one turns into the other
    heap() { const p = this.deathSpot(), e = p.edge, flat = e === "floor" || e === "ceiling", side = flat ? (p.x < this.g.W / 2 ? 1 : -1) * (e === "ceiling" ? -1 : 1) : e === "left" ? -1 : 1; return { side, a: this.grave.f.up, m: M.chain(M.move(p.x, p.y, 0), M.rz(this.grave.f.up), M.scale(side, -1, 1)) }; }

    // ---- what can be hit ----
    hittables() {
      if (this.top) return [];
      const J = this.joints(), A = this.g.arena, L = [], add = (m, x, y, r, i, part) => { const p = this.at(m, x, y); if (A.inside(p.x, p.y) > -8) L.push({ x: p.x, y: p.y, r, part: part || "body", i, id: 0 }); };
      for (const s of [-19, 19]) { add(J.cart, s, 21, 40, "cart"); add(J.face, s, 16, 38, "face"); J.floors.forEach((f, i) => add(f.m, s * 0.8, 14, 34, i)); add(J.crown, s, 16, 36, "crown", "head"); }
      if (this.pose.ram > 30) add(J.ram, 14, 0, 26, "ram");
      return L;
    }
    target() { if (this.top) return Object.assign(this.deathSpot(), { r: 40, id: 0 }); return Object.assign(this.at(this.joints().crown, 0, 14), { r: 62, id: 0 }); }
    eyes() { if (this.top || this.h < -60) return []; return [-13, 17].map((x) => Object.assign(this.at(this.joints().face, x, 17, 24), { r: 15 })); }
    remap(mx, my) {
      const A = this.g.arena, move = (q) => { const r = q.u / q.f.len; q.f = new D.Side(A, A.sOn(q.f.edge, 0.5)); q.u = q.f.fit(r * q.f.len, 100); };
      move(this); if (this.grave) move(this.grave); this.J = null; this.quake = []; this.wreck = []; this.smoke = []; this.blaze = []; this.v = 0; for (const s of this.g.shots) if (s.src === "barrel") s.dead = true;      // their arc belongs to the old edge
      if (this.top) { this.top.x = mx(this.top.x); this.top.y = my(this.top.y); }
      if (!this.dead) { this.h = 0; this.twist = 0; this.set("roll"); }
    }

    // ---- picture ----
    backdrop(R, g) {
      const k = Math.max(g.W / 1240, 0.6), at = M.chain(M.move(g.W / 2, g.H * 0.86, -380), M.scale(5.9 * k, -5.9 * k, 1)); R.model(CASTLE, at, { tint: [0.17, 0.15, 0.13] });
      const l = []; for (let i = 0; i < 4; i++) { const w = (g.time * 0.11 + i * 0.27) % 1, d = i & 1 ? -1 : 1; for (let j = 0; j < 9; j++) { const q = w - j * 0.006, x = d * (q * 250 - 125), y = 52 + (i % 3) * 9 + 150 * q * (1 - q), v = M.at(at, x, y, 2), c = (1 - j / 9) * 0.5; if (q > 0) l.push(v[0], v[1], v[2], 0, 0, 1, 210 * c, 92 * c, 34 * c, 1); } }
      R.points(l, 7);
    }
    draw(R) {
      const g = this.g, f = this.f, st = this.state, t = this.t, fade = this.crumble || 0, say = (u, h, w, c) => { const e = f.at(u, h); R.word(e.x, e.y, w, c, 1); };
      for (const w of this.wreck) R.model(P[w.part], M.chain(M.move(w.x, w.y, 8), M.rz(w.a), M.ry(w.b), M.scale(w.part === "plank" ? 2 : 1.3)), { fade: Math.max(fade, 1 - clamp(w.life / 0.4, 0, 1)) });
      for (const s of this.smoke) this.drawSmoke(R, s, fade);
      if (this.top) { this.drawTop(R, fade); return; }
      if (this.h > -this.tall() + 4) {
        const o = this.shape(), q = 24 / 1400; o.x += (o.x - g.W / 2) * q; o.y += (o.y - g.H / 2) * q;      // the wheels stand a little behind him: this puts them back on the ground
        F.tower(R, Object.assign(o, { t, fire: this.pose.fire, rage: this.pose.rage, wind: Math.min(1, Math.abs(this.v) / 400), flash: this.flash * 0.6, hit: this.hit, fade }));
      }
      for (const b of this.blaze) for (const i of [-1, 0, 1]) { const e = b.f.at(b.u + i * 17, 0), k = Math.min(1, b.life * 2.4) * (i ? 0.75 : 1.15); R.model(P.flame, M.chain(M.move(e.x, e.y, 10), M.rz(b.f.up), M.scale(1.7 * Math.min(1, k), -1.7 * k * (1 + 0.25 * Math.sin(t * 19 + i * 2 + b.q)), 1.7)), { fade }); }
      this.marks(R, st, t);
      if (st === "stun") { const p = this.at(this.joints().crown, 0, 30), u = f.u(p.x, p.y), h = f.h(p.x, p.y); for (let i = 0; i < 4; i++) { const a = t * 5 + i * 1.571; say(u + Math.cos(a) * 74, h + 44 + Math.sin(a) * 14, "*", "gold"); } }
      if ((st === "ram" || st === "charge") && !this.shot) { const wall = f.edge === "left" || f.edge === "right", e = f.at(this.u, this.tall() * (wall ? 0.55 : 1) + (wall ? 0 : 64)); R.word(e.x, e.y - (wall ? 122 : 0), st === "ram" ? g.L("KNOCK KNOCK", "TOC TOC") : g.L("OPEN UP!", "APRITE!"), "ember", 1); }
      for (const w of this.quake) for (let i = -2; i <= 2; i++) for (let h = 0; h < 64 * (1 - Math.abs(i) / 3); h += 8) { const p = g.arena.at(w.s + i * 11, h); R.put(R.col(p.x), R.row(p.y), "/\\|#"[(Math.random() * 4) | 0], h > 40 ? "white" : i ? "amber" : "gold", Math.min(1, w.life * 3), 2); }
    }
    // signs on the ground: where something is about to land, or to pass
    marks(R, st, t) {
      const g = this.g, f = this.f, on = Math.sin(t * 26) > 0, put = (q, u, c, col, a) => { const p = q.at(u, 8); R.put(R.col(p.x), R.row(p.y), c, col, a == null ? 1 : a, 2); }, down = "v^<>"[{ floor: 0, ceiling: 1, left: 2, right: 3 }[f.edge]], line = f.edge === "left" || f.edge === "right" ? "|" : "=";
      for (const s of g.shots) if (s.src === "barrel" && s.hostile) for (let o = -36; o <= 36; o += 6) put(s.f, s.to + o, Math.abs(o) > 34 ? "+" : Math.abs(o) < 3 ? down : line, on ? "ember" : "amber", 0.95);
      if (st === "hop" && this.to != null) for (let o = -70; o <= 70; o += 7) put(f, this.to + o, Math.abs(o) > 65 ? "+" : line, on ? "ember" : "amber", 0.95);
      if (st === "bridge" && !this.shot) { const w = this.u + this.d * 172; for (let o = -84; o <= 14; o += 7) put(f, w + this.d * o, line, on ? "ember" : "amber", 0.9); }
      if (st === "charge" && !this.shot) { const x = f.dx * this.d, y = f.dy * this.d, c = x > 0.5 ? ">" : x < -0.5 ? "<" : y > 0 ? "v" : "^"; for (let i = 0; i < 40; i++) { const u = this.u + this.d * (110 + i * 26); if (u < 0 || u > f.len) break; put(f, u, c, (i + Math.floor(t * 18)) % 4 ? "amber" : "ember", 0.9); } }
    }
    drawSmoke(R, s, fade) {
      const e = this.f.at(s.u, s.h), g = this.g, cw = R.cellW() / g.S, ch = R.cellH() / g.S, k = clamp(s.life * 1.6, 0, 1) * (1 - fade);
      for (let y = -s.r; y <= s.r; y += ch) for (let x = -s.r; x <= s.r; x += cw) { const d = Math.hypot(x, y) / s.r; if (d < 1) R.put(R.col(e.x + x), R.row(e.y + y), "%o*:.'"[clamp(Math.floor(d * 3 + (1 - k) * 3 + Math.sin(x * 7.3 + y * 3.1 + s.q * 50)), 0, 5)], k > 0.5 ? "dim" : "faint", k * (1 - d * 0.5), 1); }
    }
    // the crown on its way down, tumbling, and then the heap it has become
    drawTop(R, fade) {
      const o = this.top, q = this.heap(), k = o.k, e = M.at(F.bones.tower.crown(q.m), 0, 16, 0), n = this.grave.f, z = Math.sin(k * Math.PI) * 150;
      if (k < 1) { let a = q.a - o.a; a -= Math.round(a / TAU) * TAU; R.model(P.crown, M.chain(M.move(lerp(o.x, e[0], k) + n.nx * z, lerp(o.y, e[1], k) + n.ny * z, lerp(DEEP, e[2], k)), M.rz(o.a + a * k - q.side * TAU * smooth(k)), M.scale(q.side * lerp(U, 2.1, k), -lerp(U, 2.1, k), 2), M.ry(-0.3), M.move(0, -16, 0)), { fade }); }
      else F.bones.tower.draw(R, q.m, this.state === "dead" ? 1 : clamp(0.3 + (this.st - 1.4) * 1.6, 0, 1), { live: true, fade });
    }
  }

  D.registerMonster("tower", {
    name: { en: "The siege tower", it: "La torre d'assedio" },
    hint: { en: "Parry the ram and it falls to its knees: then go for the top.", it: "Para l'ariete e cadrà in ginocchio: allora colpisci la cima." },
    lines: { won: { en: "You brought the tower down", it: "Hai abbattuto la torre" }, paused: { en: "The tower creaks and waits", it: "La torre scricchiola e aspetta" }, lost: { en: "The tower rolls off to knock on another door. Try again whenever you like.", it: "La torre va a bussare a un'altra porta. Riprova quando vuoi." } },
    create: (game) => new Tower(game)
  });
  D.registerLevel({ id: "tower", order: 4, numeral: "IV", name: { en: "The siege tower", it: "La torre d'assedio" }, monster: "tower", props: true });
})();
