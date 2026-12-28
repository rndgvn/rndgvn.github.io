/*
  The arena and what surfaces in it.

  Arena: the screen edges as one closed path, a rectangle with rounded
  corners, measured by s (world units along the path, clockwise on screen):
  floor (running left), bottom-left corner, left wall (up), ceiling (right),
  right wall (down), back to the floor. Anything that walks the edges (the
  knight, the monsters) moves along s, so corners carry it round by themselves.
    at(s, off)      -> {x, y, nx, ny (inward normal), tx, ty (tangent), edge, flat}
    project(x, y)   -> s of the nearest point on the path
    wrap(s), gap(a, b) (signed shortest distance from a to b along the path)
    edgeAt(x, y)    -> the edge nearest to a point
  Side: one flat edge seen as a floor, whatever it is on the screen (u along it, h above it).

  World: moving platforms and ladders that assemble piece by piece, drift and
  fade after a while. Platforms carry the knight; ladders can be climbed.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, { clamp, rnd } = D.util;
  const TAU = Math.PI * 2, HALF = Math.PI / 2;

  class Arena {
    set(W, H, pad) {
      this.W = W; this.H = H; this.pad = pad;
      this.L = pad; this.T = pad; this.R = W - pad; this.B = H - pad;
      const rc = (this.rc = Math.min(58, (this.R - this.L) / 4, (this.B - this.T) / 4));
      const w = this.R - this.L - 2 * rc, h = this.B - this.T - 2 * rc, q = HALF * rc;
      this.parts = [
        { line: true, edge: "floor", len: w, x0: this.R - rc, y0: this.B, dx: -1, dy: 0 },
        { line: false, edges: ["floor", "left"], len: q, cx: this.L + rc, cy: this.B - rc, a0: HALF },
        { line: true, edge: "left", len: h, x0: this.L, y0: this.B - rc, dx: 0, dy: -1 },
        { line: false, edges: ["left", "ceiling"], len: q, cx: this.L + rc, cy: this.T + rc, a0: Math.PI },
        { line: true, edge: "ceiling", len: w, x0: this.L + rc, y0: this.T, dx: 1, dy: 0 },
        { line: false, edges: ["ceiling", "right"], len: q, cx: this.R - rc, cy: this.T + rc, a0: -HALF },
        { line: true, edge: "right", len: h, x0: this.R, y0: this.T + rc, dx: 0, dy: 1 },
        { line: false, edges: ["right", "floor"], len: q, cx: this.R - rc, cy: this.B - rc, a0: 0 }
      ];
      let s = 0;
      for (const p of this.parts) { p.s0 = s; s += p.len; }
      this.P = s;
    }
    wrap(s) { const P = this.P; return ((s % P) + P) % P; }
    gap(a, b) { let d = this.wrap(b - a); if (d > this.P / 2) d -= this.P; return d; }
    part(s) {
      for (const p of this.parts) if (s < p.s0 + p.len) return p;
      return this.parts[this.parts.length - 1];
    }
    at(s, off) {
      off = off || 0;
      s = this.wrap(s);
      const p = this.part(s), u = s - p.s0;
      if (p.line) {
        const nx = -p.dy, ny = p.dx;
        return { x: p.x0 + p.dx * u + nx * off, y: p.y0 + p.dy * u + ny * off, nx, ny, tx: p.dx, ty: p.dy, edge: p.edge, flat: true };
      }
      const th = p.a0 + u / this.rc, c = Math.cos(th), sn = Math.sin(th), r = Math.max(1, this.rc - off);
      return { x: p.cx + c * r, y: p.cy + sn * r, nx: -c, ny: -sn, tx: -sn, ty: c, edge: u < p.len / 2 ? p.edges[0] : p.edges[1], flat: false };
    }
    project(x, y) {
      let best = 0, bd = Infinity;
      for (const p of this.parts) {
        let u, px, py;
        if (p.line) {
          u = clamp((x - p.x0) * p.dx + (y - p.y0) * p.dy, 0, p.len);
          px = p.x0 + p.dx * u; py = p.y0 + p.dy * u;
        } else {
          let d = Math.atan2(y - p.cy, x - p.cx) - (p.a0 + HALF / 2);
          d = ((d % TAU) + TAU + Math.PI) % TAU - Math.PI;
          d = clamp(d + HALF / 2, 0, HALF);
          u = d * this.rc;
          px = p.cx + Math.cos(p.a0 + d) * this.rc; py = p.cy + Math.sin(p.a0 + d) * this.rc;
        }
        const dd = (px - x) * (px - x) + (py - y) * (py - y);
        if (dd < bd) { bd = dd; best = p.s0 + u; }
      }
      return best;
    }
    // s on a flat edge at screen fraction f (floor/ceiling: f of the width; walls: f of the height)
    sOn(edge, f) {
      const p = this.parts.find((q) => q.line && q.edge === edge);
      f = clamp(f, 0, 1);
      if (edge === "floor") return p.s0 + p.len * (1 - f);
      if (edge === "left") return p.s0 + p.len * (1 - f);
      return p.s0 + p.len * f;
    }
    edgeAt(x, y) {
      const d = { floor: this.B - y, ceiling: y - this.T, left: x - this.L, right: this.R - x };
      let e = "floor";
      for (const k in d) if (d[k] < d[e]) e = k;
      return e;
    }
    inside(x, y) { return Math.min(x - this.L, this.R - x, y - this.T, this.B - y); }
  }

  // The frame of one flat edge: u runs along it, h is the height above it. What a foe does in u and h it does on all four sides.
  class Side {
    constructor(arena, s) {
      s = arena.wrap(s); let p = arena.part(s);
      if (!p.line) { const e = s - p.s0 < p.len / 2 ? p.edges[0] : p.edges[1]; p = arena.parts.find((q) => q.line && q.edge === e); }
      const flat = p.edge === "floor" || p.edge === "ceiling";
      Object.assign(this, { x0: p.x0, y0: p.y0, dx: p.dx, dy: p.dy, nx: -p.dy, ny: p.dx, len: p.len, s0: p.s0, edge: p.edge, deep: flat ? arena.B - arena.T : arena.R - arena.L });
      this.up = Math.atan2(this.nx, -this.ny);               // the turn that makes a figure stand on it
    }
    at(u, h) { h = h || 0; return { x: this.x0 + this.dx * u + this.nx * h, y: this.y0 + this.dy * u + this.ny * h }; }
    u(x, y) { return (x - this.x0) * this.dx + (y - this.y0) * this.dy; }
    h(x, y) { return (x - this.x0) * this.nx + (y - this.y0) * this.ny; }
    fit(u, m) { m = Math.min(m || 0, this.len / 2); return clamp(u, m, this.len - m); }
    s(u) { return this.s0 + clamp(u, 0, this.len); }
  }

  // ---- what platforms and ladders are made of: one piece each, repeated -------------
  const STEEL = [150, 150, 170], DARK = [70, 70, 86], BRASS = [190, 146, 74], EDGE = [222, 220, 230];
  const PIECE = 20, RUNG = 24;
  const PLANK = cloud([0, 9, -7, 0, -9, 9], (x, y, z) => {
    if (y >= -1) return (x === 4 && Math.abs(z) < 7) ? DARK : EDGE;
    if (y >= -4 && Math.abs(z) > 6) return STEEL;
    if (Math.abs(z) <= 1.5 && y >= -7) return (x + 20) % 5 === 0 ? BRASS : DARK;
    return null;
  });
  const CAP = cloud([-3, 3, -8, 1, -10, 10], (x, y, z) => (Math.abs(x) <= 2 ? (Math.abs(y + 3) < 1 ? DARK : BRASS) : null));
  const STEP = cloud([-12, 12, -6, 6, -3, 3], (x, y, z) => {
    const ax = Math.abs(x);
    if (ax >= 9.5 && ax <= 11.5 && Math.abs(z) <= 1.6) return y === 0 ? BRASS : STEEL;
    if (ax < 10 && y * y + z * z <= 2.6) return EDGE;
    return null;
  });
  D.pieces = { PLANK, CAP, STEP };

  let uid = 0;
  class Prop {
    constructor(o) {
      Object.assign(this, { age: 0, life: 18, ax: 0, ay: 0, per: 9, ph: 0 }, o);
      this.id = ++uid;
      this.place(0);
      this.px = this.x; this.py = this.y; this.vx = 0; this.vy = 0;
    }
    place(age) {
      const a = (TAU * age) / this.per + this.ph;
      this.x = this.bx + this.ax * Math.sin(a);
      this.y = this.by + this.ay * Math.sin(a * 0.5 + 0.7);
    }
    update(dt) {
      this.age += dt;
      this.px = this.x; this.py = this.y;
      this.place(this.age);
      this.vx = (this.x - this.px) / dt;
      this.vy = (this.y - this.py) / dt;
    }
    get solid() { return this.age > 0.4 && this.age < this.life - 0.12; }
    get fading() { return this.life - this.age < 1.8; }
  }

  class World {
    constructor(game) { this.g = game; this.props = []; this.next = 2.4; this.enabled = true; }
    clear() { this.props = []; this.next = 2.4; }
    remap(mx, my) {
      for (const p of this.props) { p.bx = mx(p.bx); p.by = my(p.by); p.place(p.age); }
    }
    update(dt) {
      for (const p of this.props) p.update(dt);
      this.props = this.props.filter((p) => p.age < p.life);
      if (!this.enabled) return;
      this.next -= dt;
      if (this.next <= 0) { this.spawn(); this.next = rnd(4.5, 7.5); }
    }
    count(kind) { return this.props.filter((p) => p.kind === kind).length; }
    freeX(w, avoidKnight) {
      const A = this.g.arena, k = this.g.knight;
      for (let tries = 0; tries < 16; tries++) {
        const x = rnd(A.L + 130, A.R - 130 - w);
        if (avoidKnight && k && Math.abs(x + w / 2 - k.x) < w / 2 + 90) continue;
        if (this.props.some((p) => x < p.bx + p.w + 130 && x + w + 130 > p.bx)) continue;
        return x;
      }
      return null;
    }
    spawn(kind) {
      const A = this.g.arena, H = A.B - A.T, wide = A.R - A.L;
      const plats = this.count("plat"), ladders = this.count("ladder"), room = Math.max(1, Math.floor(wide / 480));
      const opts = [];
      if (plats < room) opts.push("jump", "jump");
      if (plats < room && ladders < 2) opts.push("pair");
      if (ladders < 1) opts.push("tall");
      if (!opts.length) return null;
      kind = kind || opts[(Math.random() * opts.length) | 0];
      const life = rnd(17, 24), per = rnd(8, 12), ph = Math.random() * TAU;
      if (kind === "jump") {
        const w = PIECE * (Math.random() < 0.5 ? 11 : 13), x = this.freeX(w, true);
        if (x == null) return null;
        return this.add(new Prop({ kind: "plat", bx: x, by: A.B - 172, w, h: 15, ax: rnd(40, 120), ay: rnd(0, 18), per, ph, life }));
      }
      if (kind === "pair") {
        const w = PIECE * 12, x = this.freeX(w + 60, true);
        if (x == null) return null;
        const top = A.B - RUNG * Math.round(clamp(H * rnd(0.42, 0.52), 260, 420) / RUNG), amp = rnd(20, 70);
        const left = Math.random() < 0.5;
        this.add(new Prop({ kind: "plat", bx: x + (left ? 40 : 0), by: top, w, h: 15, ax: amp, ay: 0, per, ph, life }));
        return this.add(new Prop({ kind: "ladder", bx: left ? x : x + w - 6, by: top, w: 46, h: A.B - top - 1, ax: amp, ay: 0, per, ph, life }));
      }
      const x = this.freeX(46, true);
      if (x == null) return null;
      return this.add(new Prop({ kind: "ladder", bx: x, by: A.T + 1, w: 46, h: RUNG * Math.floor((H - 215) / RUNG), ax: rnd(70, 190), ay: 0, per: per + 3, ph, life }));
    }
    add(p) { this.props.push(p); return p; }

    draw(R) {
      for (const p of this.props) {
        const k = clamp(p.age / 0.6, 0, 1), end = clamp((p.life - p.age) / 0.5, 0, 1);       // pieces fall into place, then dissolve
        const blink = p.fading && Math.sin(p.age * 26) < -0.35 ? 0.55 : 0, tint = p.fading ? [1, 0.86, 0.7] : null;
        if (p.kind === "plat") {
          const n = Math.round(p.w / PIECE);
          for (let i = 0; i < n; i++) {
            const f = Math.max(blink, 1 - clamp(k * n * 1.3 - Math.abs(i - (n - 1) / 2) * 1.6, 0, 1), 1 - end);
            if (f < 1) R.model(PLANK, M.chain(M.move(p.x + i * PIECE, p.y + (1 - k) * 14 * ((i % 2) - 0.5), 0), M.scale(2, -2, 2)), { fade: f, tint });
          }
          if (k >= 1) for (const x of [p.x, p.x + p.w]) R.model(CAP, M.chain(M.move(x, p.y, 0), M.scale(2, -2, 2)), { fade: Math.max(blink, 1 - end), tint });
        } else {
          const n = Math.ceil(p.h / RUNG);
          for (let i = 0; i < n; i++) {
            const f = Math.max(blink, 1 - clamp(k * n * 1.2 - i, 0, 1), 1 - end);
            if (f < 1) R.model(STEP, M.chain(M.move(p.x + p.w / 2, p.y + (i + 0.5) * RUNG, -14), M.scale(2, -2, 2)), { fade: f, tint });
          }
        }
      }
    }
  }

  D.Arena = Arena;
  D.Side = Side;
  D.World = World;
  D.Prop = Prop;
})();
