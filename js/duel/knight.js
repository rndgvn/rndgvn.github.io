/*
  The knight. Five ways of being somewhere:
    edge    standing on the arena path (floor, walls, ceiling, corners); s along it
    plat    standing on a platform (on top, or hanging under it upside down)
    ladder  climbing a ladder, always upright
    ledge   hanging from the end of a platform, about to pull himself up
    air     flying, pulled by gravity toward the surface he left
  Moving keys keep the direction they had when pressed, so holding one key
  carries him round a corner and on along the next surface.
  Drawn by figure-knight.js.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { clamp, angDiff, approach } = D.util;
  const TAU = Math.PI * 2;
  const K = {
    u: 2,                                                    // world units per voxel of the figure
    run: 430, accel: 4200, decel: 5200, airAccel: 2800,
    jump: 1010, gravity: 2500, fall: 1500, climb: 280,
    height: 134, chest: 74, stride: 120,
    cut: { wind: 0.045, active: 0.185, total: 0.32 },
    thrust: { wind: 0.08, active: 0.23, total: 0.42 },
    bow: { full: 0.75, cool: 0.22, speed: [1100, 2150], dmg: [8, 34] },
    parry: 0.17, parryRearm: 0.34, inv: 0.9, hang: 116
  };
  D.KNIGHT = K;

  const INTENT = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

  class Knight {
    constructor(game) { this.g = game; this.keys = {}; this.keyT = {}; this.order = []; this.reset(game.arena.W / 2); }

    reset(x) {
      const A = this.g.arena;
      this.mode = "edge";
      this.s = A.project(x, A.B);
      const at = A.at(this.s);
      this.x = at.x; this.y = at.y;
      this.frameAng = 0; this.ang = 0;
      this.vs = 0; this.vx = 0; this.vy = 0; this.gx = 0; this.gy = 1;
      this.hp = this.maxHp = 100;
      this.inv = 0; this.facing = 1; this.aimA = 0; this.glint = 0;
      this.swing = null; this.bow = null; this.cool = 0; this.latch = false; this.guard = 0;
      this.nextCut = 0; this.chain = 0;
      this.walk = 0; this.t = 0; this.airJumps = 0; this.jumpQ = 0; this.ladderCool = 0; this.climbV = 0; this.swingQ = 0;
      this.plat = null; this.pu = 0; this.lad = null; this.lv = 0; this.grabT = -9; this.ladderExitT = -9; this.ledge = null; this.ledgeCool = 0;
      this.shieldT = -9; this.parryUntil = -9; this.wind = 0;
      this.dead = false; this.edgeName = at.edge;
      this.keys = {}; this.keyT = {}; this.order = [];
    }

    // ---- frame ----
    upVec(a) { a = a == null ? this.ang : a; return { x: Math.sin(a), y: -Math.cos(a) }; }
    rightVec(a) { a = a == null ? this.frameAng : a; return { x: Math.cos(a), y: Math.sin(a) }; }
    center() { const u = this.upVec(); return { x: this.x + u.x * K.chest, y: this.y + u.y * K.chest }; }
    airborne() { return this.mode === "air"; }

    // ---- input ----
    signFor(a) {
      const v = INTENT[a]; if (!v) return 0;
      const r = this.rightVec();
      const d = v[0] * r.x + v[1] * r.y;
      if (Math.abs(d) > 0.35) return Math.sign(d);
      if (a === "left") return -1;
      if (a === "right") return 1;
      return 0;
    }
    refreshSigns() { for (const a in this.keys) if (!this.keys[a]) this.keys[a] = this.signFor(a); }
    key(a, down) {
      if (a === "jump") { if (down) this.jumpQ = 0.13; return; }
      if (!INTENT[a]) return;
      this.order = this.order.filter((q) => q !== a);
      if (down) { this.keys[a] = this.signFor(a); this.keyT[a] = this.g.time; this.order.push(a); }
      else delete this.keys[a];
    }
    held(a) { return a in this.keys; }
    moveSign() {
      for (let i = this.order.length - 1; i >= 0; i--) { const s = this.keys[this.order[i]]; if (s) return s; }
      return 0;
    }
    speedMul() {
      let m = this.g.mod("run", 1);
      if (this.bow) m *= 0.5; else if (this.shieldUp()) m *= 0.55;
      if (this.swing) m *= 0.75;
      return m;
    }

    // mouse buttons arrive here already resolved to "sword" or "shield"
    button(which, down) {
      const inp = this.g.input, now = this.g.time, other = which === "sword" ? "shield" : "sword";
      if (down) {
        if (this.dead || this.latch) return;
        if (inp.btn[other] && now - inp.btnT[other] <= D.CONTROLS.chord / 1000) { this.drawBow(); return; }
        if (this.bow) return;
        if (which === "sword") this.startSwing();
        else this.raiseShield(now);
      } else {
        if (this.bow) { this.loose(); this.latch = true; }
        if (!inp.btn.sword && !inp.btn.shield) this.latch = false;
      }
    }
    raiseShield(now) {
      if (now - this.shieldT >= K.parryRearm) this.parryUntil = now + this.g.mod("parryWindow", K.parry);
      this.shieldT = now;
      this.g.emit("shieldUp", {});
    }
    busy() { return this.mode === "ladder" || this.mode === "ledge"; }
    shieldUp() {
      return !!(this.g.input.btn.shield && !this.swing && !this.bow && !this.latch && !this.dead && !this.busy());
    }
    parryOpen() { return this.shieldUp() && this.g.time <= this.parryUntil; }

    // two cuts and a thrust, as long as they follow one another
    startSwing() {
      if (this.busy()) return;
      if (this.swing || this.cool > 0) { this.swingQ = 0.22; return; }   // a click a little early still counts
      this.swingQ = 0;
      const n = this.chain > 0 ? this.nextCut : 0, w = n === 2 ? K.thrust : K.cut;
      this.swing = { t: 0, n, w, aim: this.aimLocal(), aimW: this.aimA, hit: new Set() };
      this.nextCut = (n + 1) % 3;
      if (this.mode === "edge" || this.mode === "plat") {     // he steps into the blow
        const v = Math.cos(this.swing.aim) > 0.25 ? (n === 2 ? 560 : 250) : 0;
        this.vs = clamp(this.vs + this.facing * v, -K.run * 1.5, K.run * 1.5);
      }
      this.g.sfx(n === 2 ? "whoosh" : "swing");
      this.g.emit("swing", { n });
    }
    drawBow() {
      if (this.swing && this.swing.t < 0.15 && !this.swing.hit.size) { this.swing = null; this.nextCut = 0; }   // it was a chord, not a cut
      if (this.swing || this.cool > 0 || this.busy()) return;
      this.bow = { t: 0, draw: 0, full: false };
      this.g.sfx("draw");
      this.g.emit("bowDraw", {});
    }
    loose() {
      const b = this.bow; this.bow = null; this.cool = K.bow.cool;
      const p = b.draw, c = this.center(), a = this.aimA;
      const sp = K.bow.speed[0] + (K.bow.speed[1] - K.bow.speed[0]) * p;
      const s = this.g.spawnShot({
        src: "arrow", hostile: false, x: c.x + Math.cos(a) * 60, y: c.y + Math.sin(a) * 60, power: p,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 9, dmg: K.bow.dmg[0] + (K.bow.dmg[1] - K.bow.dmg[0]) * p, life: 2.2
      });
      this.g.sfx("loose");
      this.g.emit("arrow", { power: p, shot: s });
    }

    // where the pointer is, in his own frame: 0 straight ahead, PI/2 above his head
    aimLocal() {
      const u = this.upVec(), r = this.rightVec(this.ang), c = Math.cos(this.aimA), s = Math.sin(this.aimA);
      return clamp(Math.atan2(c * u.x + s * u.y, (c * r.x + s * r.y) * this.facing), -1.6, 2);
    }

    // ---- update ----
    update(dt) {
      const g = this.g;
      this.t += dt;
      if (this.inv > 0) this.inv -= dt;
      if (this.cool > 0) this.cool -= dt;
      if (this.jumpQ > 0) this.jumpQ -= dt;
      if (this.glint > 0) this.glint = Math.max(0, this.glint - dt * 5);
      if (this.chain > 0 && !this.swing) this.chain -= dt;
      if (this.swingQ > 0) { this.swingQ -= dt; if (!this.swing && this.cool <= 0 && !this.bow && !this.dead) this.startSwing(); }
      if (this.ladderCool > 0) this.ladderCool -= dt;
      if (this.ledgeCool > 0) this.ledgeCool -= dt;
      if (this.dead) {
        this.ang += angDiff(this.frameAng, this.ang) * Math.min(1, dt * 8);
        if (this.mode === "air") this.airStep(dt);
        return;
      }
      const c = this.center(), aim = g.aimWorld();
      const ax = aim.x - c.x, ay = aim.y - c.y;
      if (Math.hypot(ax, ay) > 10) this.aimA = Math.atan2(ay, ax);
      const r = this.rightVec(this.ang), side = ax * r.x + ay * r.y;
      if (Math.abs(side) > 16 && !this.swing) this.facing = side > 0 ? 1 : -1;

      if (this.swing) {
        const s = this.swing;
        s.t += dt;
        if (s.t >= s.w.wind && s.t <= s.w.active) g.swordSweep(this, s);
        if (this.swing && s.t >= s.w.total) { this.swing = null; this.cool = s.n === 2 ? 0.09 : 0.015; this.chain = 0.42; }
      }
      if (this.bow) {
        this.bow.t += dt;
        this.bow.draw = clamp((this.bow.t * g.mod("draw", 1)) / K.bow.full, 0, 1);
        if (this.bow.draw >= 1 && !this.bow.full) { this.bow.full = true; g.sfx("drawn"); }
      }
      this.guard = approach(this.guard, this.shieldUp() ? 1 : 0, dt * 14);

      if (this.mode === "edge") this.edgeStep(dt);
      else if (this.mode === "air") this.airStep(dt);
      else if (this.mode === "plat") this.platStep(dt);
      else if (this.mode === "ladder") this.ladderStep(dt);
      else if (this.mode === "ledge") this.ledgeStep(dt);

      this.ang += angDiff(this.frameAng, this.ang) * Math.min(1, dt * 14);
      const sp = this.mode === "ladder" ? this.climbV * 0.8 * this.facing : this.mode === "air" ? 0 : this.vs;
      this.walk += (dt * sp * this.facing) / K.stride;
      const up = this.upVec(), rise = this.mode === "air" ? this.vx * up.x + this.vy * up.y : 0;
      this.wind += (clamp((this.vs * this.facing) / K.run, -0.4, 1.4) + clamp(-rise / 900, 0, 1.6) - this.wind) * Math.min(1, dt * 9);
    }

    friction() { return this.swing ? K.decel * 0.32 : K.decel; }

    edgeStep(dt) {
      const A = this.g.arena, sign = this.moveSign(), over = Math.abs(this.vs) > K.run;
      this.vs = approach(this.vs, sign * K.run * this.speedMul(), (sign && !over ? K.accel : this.friction()) * dt);
      this.s = A.wrap(this.s - this.vs * dt);
      const at = A.at(this.s);
      this.x = at.x; this.y = at.y;
      this.frameAng = Math.atan2(at.nx, -at.ny);
      if (at.edge !== this.edgeName) {
        const from = this.edgeName;
        this.edgeName = at.edge;
        this.refreshSigns();
        this.g.stats.edges.add(at.edge);
        this.g.emit("wrap", { from, to: at.edge });
      }
      if (this.jumpQ > 0) { this.jumpQ = 0; this.leap(0, 0); return; }
      this.tryLadder();
    }

    gravityFromUp(up) {
      if (Math.abs(up.x) > Math.abs(up.y)) { this.gx = -Math.sign(up.x); this.gy = 0; }
      else { this.gx = 0; this.gy = -Math.sign(up.y) || 1; }
      this.frameAng = Math.atan2(-this.gx, this.gy);
    }

    leap(pvx, pvy) {
      const up = this.upVec(this.frameAng), r = this.rightVec(), j = K.jump * this.g.mod("jump", 1);
      const vs = this.vs;
      this.gravityFromUp(up);
      this.vx = up.x * j + r.x * vs + pvx;
      this.vy = up.y * j + r.y * vs + pvy;
      this.mode = "air"; this.plat = null; this.lad = null;
      this.airJumps = this.g.mod("airJumps", 0);
      this.g.fx.chips(this.x, this.y, 4, up.x, up.y, 200, "dim", ".:'");
      this.g.emit("jump", {});
      this.g.sfx("jump");
    }

    toAir(pvx, pvy) {
      const r = this.rightVec();
      this.vx = r.x * this.vs + (pvx || 0); this.vy = r.y * this.vs + (pvy || 0);
      this.gravityFromUp(this.upVec(this.frameAng));
      this.mode = "air"; this.plat = null; this.lad = null;
      this.airJumps = this.g.mod("airJumps", 0);
    }

    // a downward cut that lands throws him back up
    pogo(sw) {
      const down = Math.cos(sw.aimW) * this.gx + Math.sin(sw.aimW) * this.gy;
      if (down < 0.45 || this.mode !== "air") return;
      const v = this.vx * this.gx + this.vy * this.gy, j = 860;
      this.vx += this.gx * (-j - v); this.vy += this.gy * (-j - v);
      this.airJumps = this.g.mod("airJumps", 0);
      this.g.emit("pogo", {});
    }

    airStep(dt) {
      const gx = this.gx, gy = this.gy;
      if (!this.dead && this.jumpQ > 0 && this.airJumps > 0) {
        this.jumpQ = 0; this.airJumps--;
        const along = this.vx * -gx + this.vy * -gy, j = K.jump * 0.86;
        this.vx += -gx * (j - along); this.vy += -gy * (j - along);
        this.g.fx.spark(this.x, this.y, 14, "dim", 260);
        this.g.emit("jump", { air: true });
        this.g.sfx("jump2");
      }
      this.vx += gx * K.gravity * dt;
      this.vy += gy * K.gravity * dt;
      const r = this.rightVec(), sign = this.dead ? 0 : this.moveSign();
      const vr = this.vx * r.x + this.vy * r.y;
      const nv = approach(vr, sign * K.run * 0.95 * this.speedMul(), (sign ? K.airAccel : 520) * dt);
      this.vx += r.x * (nv - vr); this.vy += r.y * (nv - vr);
      const vg = this.vx * gx + this.vy * gy;
      if (vg > K.fall) { this.vx -= gx * (vg - K.fall); this.vy -= gy * (vg - K.fall); }
      const px = this.x, py = this.y;
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.vs = nv;
      if (this.landPlatform(px, py)) return;
      if (this.touchArena()) return;
      if (!this.dead && !this.tryLadder()) this.tryLedge(nv, vg);
    }

    touchArena() {
      const A = this.g.arena, up = { x: -this.gx, y: -this.gy };
      const pts = [
        [this.x, this.y],
        [this.x + up.x * K.chest, this.y + up.y * K.chest],
        [this.x + up.x * (K.height - 14), this.y + up.y * (K.height - 14)]
      ];
      for (const [x, y] of pts) {
        let ex = null, ey = null;
        if (y >= A.B) { ex = x; ey = A.B; }
        else if (y <= A.T) { ex = x; ey = A.T; }
        else if (x <= A.L) { ex = A.L; ey = y; }
        else if (x >= A.R) { ex = A.R; ey = y; }
        if (ex != null) { this.attach(A.project(ex, ey)); return true; }
      }
      // the body catches a wall it brushes against
      const cx = pts[1][0], cy = pts[1][1], m = 24;
      if (cx - m <= A.L) { this.attach(A.project(A.L, cy)); return true; }
      if (cx + m >= A.R) { this.attach(A.project(A.R, cy)); return true; }
      if (cy - m <= A.T) { this.attach(A.project(cx, A.T)); return true; }
      if (cy + m >= A.B) { this.attach(A.project(cx, A.B)); return true; }
      return false;
    }

    attach(s) {
      const A = this.g.arena, at = A.at(s);
      const r = { x: -at.tx, y: -at.ty };
      this.vs = clamp(this.vx * r.x + this.vy * r.y, -K.run, K.run);
      this.mode = "edge"; this.s = s; this.x = at.x; this.y = at.y;
      this.frameAng = Math.atan2(at.nx, -at.ny);
      const changed = at.edge !== this.edgeName;
      this.edgeName = at.edge;
      this.plat = null; this.lad = null;
      this.refreshSigns();
      this.g.stats.edges.add(at.edge);
      this.g.fx.chips(at.x, at.y, 3, at.nx, at.ny, 150, "dim", ".:'");
      this.g.emit("land", { edge: at.edge });
      if (changed) this.g.emit("wrap", { to: at.edge });
      this.g.sfx("land");
    }

    landPlatform(px, py) {
      if (this.gx !== 0 || this.dead) return false;
      const top = this.gy > 0;
      for (const p of this.g.world.props) {
        if (p.kind !== "plat" || !p.solid) continue;
        const fy = top ? p.y : p.y + p.h, fyPrev = top ? p.py : p.py + p.h;
        const before = (py - fyPrev) * this.gy, after = (this.y - fy) * this.gy;
        if (before <= 1 && after >= 0 && (this.vy - p.vy) * this.gy >= 0 && this.x >= p.x - 10 && this.x <= p.x + p.w + 10) {
          this.mode = "plat"; this.plat = p; this.pu = this.x - p.x; this.y = fy;
          this.frameAng = top ? 0 : Math.PI;
          const r = this.rightVec();
          this.vs = clamp((this.vx - p.vx) * r.x, -K.run, K.run);
          this.g.emit("land", { plat: true });
          this.g.sfx("land");
          return true;
        }
      }
      return false;
    }

    platStep(dt) {
      const p = this.plat;
      if (!p || !p.solid) { this.toAir(p ? p.vx : 0, p ? p.vy : 0); return; }
      const top = this.gy > 0, sign = this.moveSign();
      this.vs = approach(this.vs, sign * K.run * this.speedMul(), (sign ? K.accel : this.friction()) * dt);
      this.frameAng = top ? 0 : Math.PI;
      this.pu += this.vs * this.rightVec().x * dt;
      this.x = p.x + this.pu; this.y = top ? p.y : p.y + p.h;
      if (this.jumpQ > 0) { this.jumpQ = 0; this.leap(p.vx, p.vy); return; }
      if (this.pu < -10 || this.pu > p.w + 10) { this.toAir(p.vx, p.vy); this.ledgeCool = 0.35; return; }
      this.tryLadder();
    }

    // the end of a platform within reach of his hands: he takes hold of it
    tryLedge(nv, vg) {
      if (this.ledgeCool > 0 || this.gy <= 0 || this.gx !== 0 || vg < -260 || this.swing || this.bow) return false;
      const hands = this.y - K.hang;
      for (const p of this.g.world.props) {
        if (p.kind !== "plat" || !p.solid || Math.abs(hands - p.y) > 26) continue;
        for (const side of [-1, 1]) {
          const ex = side < 0 ? p.x : p.x + p.w, d = (this.x - ex) * side;
          if (d < -6 || d > 44) continue;
          if (nv * side > 60) continue;                       // moving away from it
          this.mode = "ledge"; this.ledge = { p, side, t: 0, up: 0 };
          this.vx = this.vy = 0; this.vs = 0; this.facing = -side; this.frameAng = 0;
          this.g.sfx("grab"); this.g.emit("climb", { ledge: true });
          return true;
        }
      }
      return false;
    }
    ledgeStep(dt) {
      const l = this.ledge, p = l.p;
      if (!p.solid) { this.mode = "air"; this.ledge = null; this.vx = p.vx; this.vy = 0; this.ledgeCool = 0.3; return; }
      l.t += dt; this.facing = -l.side;
      const ex = l.side < 0 ? p.x : p.x + p.w;
      const want = this.held("up") || this.jumpQ > 0 || this.held(l.side < 0 ? "right" : "left");
      if (l.up > 0 || (want && l.t > 0.12)) { l.up += dt / 0.26; this.jumpQ = 0; }
      else if (this.held("down")) { this.mode = "air"; this.ledge = null; this.vx = p.vx; this.vy = 60; this.ledgeCool = 0.35; return; }
      const k = clamp(l.up, 0, 1), e = k * k * (3 - 2 * k);
      this.x = ex + l.side * 20 * (1 - e) - l.side * 24 * e;
      this.y = p.y + K.hang * (1 - Math.min(1, e * 1.15));
      if (k >= 1) {
        this.mode = "plat"; this.plat = p; this.ledge = null; this.pu = this.x - p.x; this.y = p.y; this.vs = 0; this.gx = 0; this.gy = 1;
        this.g.emit("land", { plat: true });
      }
    }

    tryLadder() {
      if (this.ladderCool > 0 || (!this.held("up") && !this.held("down"))) return false;
      // only a fresh press grabs again after leaving a ladder
      const pressed = Math.max(this.held("up") ? this.keyT.up : -9, this.held("down") ? this.keyT.down : -9);
      if (pressed <= this.ladderExitT) return false;
      const c = this.center();
      for (const L of this.g.world.props) {
        if (L.kind !== "ladder" || !L.solid) continue;
        const mx = L.x + L.w / 2;
        if (Math.abs(c.x - mx) > L.w / 2 + 26) continue;
        if (c.y < L.y - 40 || c.y > L.y + L.h + 40) continue;
        if (this.mode === "edge" && this.edgeName === "floor" && this.held("down") && !this.held("up")) continue;
        this.mode = "ladder"; this.lad = L; this.plat = null; this.swing = null; this.bow = null;
        this.lv = clamp(L.y + L.h - (c.y + K.chest), 0, L.h - 30);
        this.vs = 0; this.vx = 0; this.vy = 0; this.gx = 0; this.gy = 1; this.frameAng = 0;
        this.grabT = this.g.time;
        this.x = mx; this.y = L.y + L.h - this.lv;
        this.g.emit("climb", {});
        this.g.sfx("grab");
        return true;
      }
      return false;
    }

    leaveLadder() { this.lad = null; this.ladderExitT = this.g.time; }

    ladderStep(dt) {
      const L = this.lad, A = this.g.arena;
      if (!L || !L.solid) { this.leaveLadder(); this.vs = 0; this.toAir(L ? L.vx : 0, 0); this.ladderCool = 0.3; return; }
      const dir = (this.held("up") ? 1 : 0) - (this.held("down") ? 1 : 0);
      this.climbV = dir * K.climb;
      this.lv += this.climbV * dt;
      const topLv = L.h - 30;
      this.frameAng = 0;
      if (this.lv >= topLv) {
        this.lv = topLv;
        if (dir > 0) {
          for (const p of this.g.world.props) {
            if (p.kind !== "plat" || !p.solid) continue;
            if (Math.abs(p.y - L.y) > 60) continue;
            const mx = L.x + L.w / 2;
            if (mx < p.x - 60 || mx > p.x + p.w + 60) continue;
            this.mode = "plat"; this.plat = p; this.leaveLadder();
            this.pu = clamp(mx - p.x, 20, p.w - 20); this.x = p.x + this.pu; this.y = p.y; this.vs = 0;
            this.gx = 0; this.gy = 1;
            this.g.emit("land", { plat: true });
            this.g.sfx("land");
            return;
          }
          if (L.y - A.T < 60) {
            this.leaveLadder();
            this.vx = 0; this.vy = 0;
            this.attach(A.project(L.x + L.w / 2, A.T));
            this.g.emit("ceiling", {});
            return;
          }
        }
      }
      if (this.lv <= 0) {
        this.lv = 0;
        if (dir < 0 && A.B - (L.y + L.h) < 60) { this.leaveLadder(); this.vx = 0; this.vy = 0; this.attach(A.project(L.x + L.w / 2, A.B)); return; }
      }
      this.x = L.x + L.w / 2; this.y = L.y + L.h - this.lv;
      const sideKey = ["left", "right"].find((a) => this.held(a) && this.keyT[a] > this.grabT);
      if (this.jumpQ > 0 || sideKey) {
        const sx = sideKey ? (sideKey === "left" ? -1 : 1) : (this.held("right") ? 1 : 0) - (this.held("left") ? 1 : 0);
        const jumping = this.jumpQ > 0;
        this.jumpQ = 0;
        this.mode = "air"; this.leaveLadder(); this.gx = 0; this.gy = 1; this.frameAng = 0;
        this.vx = sx * (jumping ? 390 : 260) + L.vx; this.vy = jumping ? -K.jump * 0.8 : -130;
        this.vs = this.vx; this.ladderCool = 0.3; this.airJumps = this.g.mod("airJumps", 0);
        if (jumping) { this.g.emit("jump", {}); this.g.sfx("jump"); }
      }
    }

    hurt(dmg, dx, dy, knock, kind) {
      if (this.dead) return;
      this.hp = Math.max(0, this.hp - dmg);
      this.inv = kind === "block" ? 0.28 : K.inv;
      if (this.swing && kind === "hit") this.swing = null;
      if (kind === "hit") { this.bow = null; this.nextCut = 0; }
      knock *= this.g.mod("knock", 1);
      if (knock > 0 && kind === "block" && this.mode === "edge") {
        const r = this.rightVec(); this.vs = clamp((dx * r.x + dy * r.y) * knock * 2, -K.run, K.run);   // pushed back, feet on the ground
      } else if (knock > 0 && !this.busy()) {
        const up = this.upVec(this.frameAng);
        this.vs = 0;
        this.gravityFromUp(up);
        this.vx = dx * knock + up.x * knock * 0.62;
        this.vy = dy * knock + up.y * knock * 0.62;
        this.mode = "air"; this.plat = null;
        this.airJumps = this.g.mod("airJumps", 0);
      } else if (this.mode === "ledge" && kind === "hit") { this.mode = "air"; this.ledge = null; this.ledgeCool = 0.5; }
      if (this.hp <= 0) {
        this.dead = true; this.swing = null; this.bow = null;
        if (this.mode === "ladder" || this.mode === "ledge") { this.mode = "air"; this.lad = this.ledge = null; }
        this.g.emit("fall", {});
        this.g.onKnightDown();
      }
    }
    heal(n) { if (!this.dead) this.hp = Math.min(this.maxHp, this.hp + n); }

    remap(mx, my) {
      const A = this.g.arena;
      if (this.mode === "edge") {
        const nx = mx(this.x), ny = my(this.y);
        this.s = A.project(nx, ny);
        const at = A.at(this.s);
        this.x = at.x; this.y = at.y;
      } else if (this.mode === "air") {
        this.x = clamp(mx(this.x), A.L + 6, A.R - 6); this.y = clamp(my(this.y), A.T + 6, A.B - 6);
      }
    }

    // what the figure needs to know
    look() {
      const up = this.upVec(), aim = this.aimLocal();
      const pose = this.dead ? (this.mode === "air" ? "air" : "fallen") : this.mode === "ladder" ? "climb" : this.mode === "ledge" ? "ledge" : this.mode === "air" ? "air" : Math.abs(this.vs) > 50 && !(this.swing && this.swing.n === 2) ? "run" : "idle";
      return {
        x: this.x, y: this.y, ang: this.ang, facing: this.facing, u: K.u, pose, t: this.t, walk: this.walk, wind: this.wind,
        vy: clamp((this.vx * up.x + this.vy * up.y) / 900, -1, 1), aim,
        swing: this.swing ? { k: this.swing.t / this.swing.w.total, n: this.swing.n, aim: this.swing.aim } : null,
        guard: this.guard, guardAim: aim, bow: this.bow ? { draw: this.bow.draw } : null,
        flash: this.inv > 0 && !this.dead && Math.floor(this.inv * 16) % 2 === 0 ? 0.55 : 0,
        glint: Math.max(this.glint, this.guard > 0.6 && this.g.time <= this.parryUntil ? 0.45 : 0),
        crown: this.g.has("turnips"), sword: this.g.mesh("sword"), arrow: this.g.mesh("arrow"), shield: this.g.mesh("shield"), reach: this.g.mod("reach", 1)
      };
    }
    draw(R) {
      const i = D.figures.knight(R, this.look());
      this.handAt = i.hand; this.tipAt = i.tip;
      if (i.string) R.points(i.string, 1.6);
    }
  }

  D.Knight = Knight;
})();
