/*
  The three-headed hydra as a figure for the ASCII renderer: one squat scaled body with claws and a tail,
  and three long necks, each with a dragon's head of its own colour. The heads are the ports 22, 80 and 443:
    22   green, a narrow snout and one long blade of a crest swept back
    80   amber, a heavy jaw, bull's horns that point ahead and a mane of flames
    443  ice blue, armoured: a slit for eyes, a horn on the nose, a crown of plates behind the head
  Everything is drawn in a frame that stands on an edge: x to the right, y up, z toward the viewer, world units.
    RndDuel.figures.hydraBase(p, up, k)      that frame, at a point p of the edge; up: the turn of the edge (Side.up), k: its scale
    RndDuel.figures.hydraHead(R, base, o)    o: { port, x, y, z: the joint at the back of the skull, turn 0 (looks right) .. 1 (left),
                                             pitch (radians, up is positive), roll, jaw 0..1, hot 0..1 (light in the throat), out (asleep),
                                             u world units per voxel, flash, fade, tint, clip }
    RndDuel.figures.hydraNeck(R, base, o)    o: { port, pts: from hydraCurve, z, turn, bare (no collar), u, flash, fade, tint, clip }
    RndDuel.figures.hydraBody(R, base, o)    o: { x, y, z, turn, breath, hot (light in the belly), tail (points), u, flash, fade, tint, clip }
    RndDuel.figures.hydraCurve(H, a, S, b, step)   a neck from the skull (H, heading a) to the shoulder (S, leaving it toward b)
    RndDuel.figures.bones.hydra              what is left of it
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, F = (D.figures = D.figures || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;
  const SCALE = [88, 68, 138], DEEP = [44, 34, 76], RIM = [164, 136, 222], BELLY = [214, 198, 222], GAP = [9, 7, 16], CLAW = [255, 240, 208], VOID = [4, 4, 7], FANG = [255, 252, 242], IRON = [150, 152, 168], BONE = [198, 192, 176], OLD = [128, 122, 108];
  const PORT = {
    22: { skin: [74, 196, 104], dark: [30, 98, 54], pale: [196, 250, 176], glow: [214, 255, 96, 1], fire: [120, 255, 90, 1], gum: [24, 70, 34], neck: [44, 124, 70], shade: [22, 66, 38], belly: [150, 206, 146] },
    80: { skin: [240, 150, 46], dark: [148, 68, 22], pale: [255, 224, 150], glow: [255, 232, 120, 1], fire: [255, 104, 26, 1], gum: [104, 30, 14], neck: [168, 88, 32], shade: [92, 42, 18], belly: [230, 186, 120] },
    443: { skin: [122, 178, 232], dark: [52, 88, 142], pale: [224, 242, 255], glow: [176, 250, 255, 1], fire: [110, 226, 255, 1], gum: [30, 50, 92], neck: [70, 112, 172], shade: [36, 60, 104], belly: [184, 208, 232] },
    none: { skin: RIM, pale: BELLY, neck: SCALE, shade: DEEP, belly: BELLY, edge: RIM }      // the tail
  };

  // ---- small geometry ----
  const ell = (x, y, z, a, b, c, rx, ry, rz) => { x = (x - a) / rx; y = (y - b) / ry; z = (z - c) / rz; return x * x + y * y + z * z <= 1; };
  // a line through points, as a table over whole numbers
  const table = (pts, x0, x1) => { const t = []; for (let x = x0; x <= x1; x++) { let v = pts[0][1]; for (let i = 1; i < pts.length; i++) if (x >= pts[i - 1][0]) v = lerp(pts[i - 1][1], pts[i][1], clamp((x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]), 0, 1)); t.push(v); } return (x) => t[clamp(Math.round(x), x0, x1) - x0]; };
  // a horn, a claw, a limb: a cone bent along a -> b -> c, radius r0 -> r1. Tells how far along it a point is, or -1
  function cone(a, b, c, r0, r1, n) {
    const p = []; n = n || 16;
    for (let i = 0; i <= n; i++) { const k = i / n, q = 1 - k; p.push([0, 1, 2].map((j) => q * q * a[j] + 2 * q * k * b[j] + k * k * c[j]).concat(lerp(r0, r1, k))); }
    const lo = [0, 1, 2].map((j) => Math.min(...p.map((v) => v[j] - v[3]))), hi = [0, 1, 2].map((j) => Math.max(...p.map((v) => v[j] + v[3])));
    return (x, y, z) => { if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) return -1; for (let i = 0; i <= n; i++) { const v = p[i], dx = x - v[0], dy = y - v[1], dz = z - v[2]; if (dx * dx + dy * dy + dz * dz <= v[3] * v[3]) return i / n; } return -1; };
  }

  // ---- heads: x toward the snout, y up, the joint of the neck at 0; the mouth is cut at y = -3 ----
  // each shape: the outline of the skull from above and from the side, its eye, and what only that head has
  const HEAD = {
    22: {
      len: 55, deep: 7, top: [[-8, 7], [0, 13], [10, 16], [17, 15], [24, 11], [36, 7], [48, 6], [52, 7], [55, 3]], wide: [[-8, 7], [2, 13], [14, 14], [24, 9.5], [36, 7], [48, 6.5], [55, 3.5]],
      eye: (x, y) => x > 11 && x < 24 && y > 3 + (24 - x) * 0.06 && y < 12.5 - (x - 11) * 0.5,
      own: (() => {
        const spur = cone([0, -4, 11], [-10, -9, 17], [-24, -10, 19], 4, 0.8);
        return (x, y, az, q) => {
          if (az <= 2 && x < 18 && x > -40) { const k = (18 - x) / 58, top = 14 + k * 27, low = 10 + k * 25 - (1 - k) * 6 * k * 4; if (y <= top && y >= low) return y > top - 3 || k > 0.86 ? q.pale : (Math.floor((x + 60) / 7) & 1 ? q.skin : q.dark); }
          return spur(x, y, az) >= 0 ? q.pale : null;
        };
      })()
    },
    80: {
      len: 50, deep: 12, top: [[-8, 11], [0, 17], [12, 19], [22, 17], [27, 12], [38, 11], [44, 13], [48, 11], [50, 6]], wide: [[-8, 11], [4, 17], [16, 18], [26, 13], [38, 11.5], [47, 10.5], [50, 7]],
      eye: (x, y) => x > 13 && x < 26 && y > 4 && y < 13.5 - Math.max(0, x - 17) * 0.62,
      own: (() => {
        const horn = cone([4, 15, 12], [-4, 40, 27], [26, 47, 22], 6, 0.9, 22), mane = [[-6, 14, 5], [-9, 5, 9], [-8, -5, 10], [-2, 20, 0]].map((v, i) => cone(v, [v[0] - 14, v[1] + 5 - i * 1.5, v[2] + 3], [v[0] - 27, v[1] + [15, 5, -5, 24][i], v[2] + 4], 5.4, 0.8));
        return (x, y, az, q, z) => {
          let k = horn(x, y, az); if (k >= 0) return q.gum === VOID && z > 0 && k > 0.5 + (x & 1) * 0.05 ? null : k > 0.86 ? FANG : Math.floor(k * 13) & 1 ? CLAW : [196, 160, 110];
          for (const m of mane) { k = m(x, y, az); if (k >= 0) return k > 0.45 ? [255, 92, 28] : q.skin; }
          return null;
        };
      })()
    },
    443: {
      len: 51, deep: 9, top: [[-8, 13], [2, 17], [18, 17], [19, 14], [32, 13], [33, 10], [46, 9.5], [51, 5]], wide: [[-8, 13], [2, 16], [19, 16], [20, 12.5], [32, 11.5], [33, 9], [47, 8], [51, 5]],
      eye: (x, y) => x > 8 && x < 30 && y > 5.2 && y < 9.4,
      own: (() => {
        const nose = cone([38, 8, 0], [44, 17, 0], [50, 31, 0], 4.2, 0.8);
        return (x, y, az, q) => {
          if (nose(x, y, az) >= 0) return q.pale;
          // the crown: a fan of plates behind the skull, leaning back, with points along its rim
          const lean = x + 4 + (Math.hypot(y, az) - 12) * 0.42; if (Math.abs(lean) > 2) return null;
          const r = Math.hypot(y - 4, az), a = Math.atan2(az, y - 4), t = (a / 0.52) % 1, ray = Math.abs(t - 0.5) * 2;
          if (a > 2.2 || r < 12) return null;
          return r < 22 ? (ray > 0.8 ? q.dark : q.skin) : r < 25 ? q.pale : r < 25 + 11 * (1 - ray * 1.25) ? q.pale : null;
        };
      })()
    }
  };
  const TOOTH = 8;
  function skull(id, bare) {
    const h = HEAD[id], q = bare ? { skin: BONE, dark: OLD, pale: BONE, gum: VOID } : PORT[id], top = table(h.top, -8, h.len), wide = table(h.wide, -8, h.len);
    return (x, y, z) => {
      const az = Math.abs(z), own = h.own(x, y, az, q, z); if (own) return bare && own !== q.dark ? BONE : own;
      if (x < -8 || x > h.len) return null;
      const T = top(x), W = wide(x);
      if (y < -3) {
        const n = ((x + 80) % TOOTH) - TOOTH / 2, big = x > h.len - TOOTH - 5, long = big ? 11 : 7;
        if (x > 12 && x < h.len - 2 && Math.abs(az - W + 2.6) < 2 && Math.abs(n) <= (y + 3 + long) * (big ? 0.34 : 0.42)) return FANG;
        return x < 9 && y > -10 && az < W - 2 && ell(x, y, az, 1, -3, 0, 9, 7, W) ? q.dark : null;
      }
      if (y > T || Math.pow(az / W, 3) + Math.pow(Math.max(0, y) / T, 3) > 1) return null;
      if (bare) return ell(x, y, az, 19, 7.5, W - 5, 8.5, 6, 8) || ell(x, y, az, h.len - 4, T * 0.6, 4.6, 5, 3.4, 3) ? VOID : y < -1 && az < W - 2.6 ? VOID : y > T - 2 || Math.abs(x + 1) < 1 ? OLD : BONE;      // two pits for eyes, two for the nose
      if (h.eye(x, y) && az > W - 7) return az > W - 3.4 ? null : VOID;             // the socket: the light in it is a part of its own
      if (az > W - 7 && (h.eye(x - 2.4, y) || h.eye(x + 2.4, y) || h.eye(x, y + 2.8) || h.eye(x, y - 2.8))) return VOID;
      if (y < -1) return az < W - 2.6 ? q.gum : q.pale;
      if (ell(x, y, az, h.len - 4, T * 0.62, wide(h.len - 4) * 0.62, 2.6, 2, 2.6)) return VOID;      // nostrils
      if (h.eye(x, y - 5.4)) return q.dark;                                           // a brow over it
      if (id === "443" && (Math.abs(x - 19) < 1.2 || Math.abs(x - 33) < 1.2)) return GAP;
      return y > T - 3.4 ? q.dark : y < 2 ? q.pale : q.skin;
    };
  }
  // lower jaw, around its hinge (8, -4 in the skull)
  function jaw(id, bare) {
    const h = HEAD[id], q = bare ? { skin: BONE, dark: OLD, pale: BONE, gum: VOID } : PORT[id], wide = table(h.wide, -8, h.len), L = h.len - 10;
    return (x, y, z) => {
      const az = Math.abs(z), W = wide(x + 8) - 1.6, d = lerp(h.deep, h.deep * 0.62, clamp(x / L, 0, 1));
      if (y > -1) { const n = ((x + 84) % TOOTH) - TOOTH / 2, big = x > L - 9, long = big ? (id === "80" ? 13 : 9) : 6; if (x > 6 && x < L - 1 && Math.abs(az - W + 2.2) < 2 && Math.abs(n) <= (long - y) * (big ? 0.34 : 0.42)) return FANG; }
      if (x < -4 || x > L || y > 0 || y < -d || Math.pow(az / W, 3) + Math.pow(-y / d, 3) > 1) return null;
      if (y > -2 && az < W - 2.4) return y > -1 ? null : q.gum;
      return y > -2 ? q.pale : y < -d + 2.4 ? q.dark : q.skin;
    };
  }
  const eyes = (id) => { const h = HEAD[id], wide = table(h.wide, -8, h.len); return (x, y, z) => { const az = Math.abs(z), W = wide(x); return h.eye(x, y) && az > W - 4.6 && az < W - 2 ? PORT[id].glow : null; }; };

  // ---- a piece of neck: x toward the head, the fin on +y, the belly on -y ----
  const ring = (q) => (x, y, z) => {
    const r = Math.hypot(y, z), R = 9.8 - (x + 7) * 0.17, az = Math.abs(z);
    if (az <= 1.8 && y > 7 && x > -8 && x < 8) { const top = 9 + 11 * (1 - Math.abs(x + 2) / (x < -2 ? 6.5 : 10)); if (y <= top) return y > top - 3 ? q.pale : q.skin; }
    if (r > R || x < -7 || x > 7) return x > -10 && x < 10 && r < 7.6 ? GAP : null;
    if (x > 4) return GAP;
    if (y < -3) return q.belly;
    return x < -3.5 ? q.edge || q.skin : y > 3 ? q.shade : q.neck;          // the edge of each scale lies over the next
  };

  // ---- the body: x ahead, feet at y = 0. Few large pieces, each darker where it meets the next, or it turns into a stain ----
  const HAUNCH = [-20, 21, 21], arm = [[22, 38, 20], [41, 31, 28], [38, 15, 28]], wrist = [[38, 15, 28], [36, 9, 28], [40, 4, 28]], leg = [cone(...arm, 9.5, 7), cone(...wrist, 7, 6)], halo = cone(...arm, 12.5, 10);      // halo: the dark round the arm
  const root = cone([-34, 17, 0], [-52, 14, 0], [-66, 13, 0], 15, 8), stump = [[20, 38, 30, 53], [0, 42, 0, 59], [-20, 38, -31, 52]].map((v) => cone([v[0], v[1], 0], [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2, 0], [v[2], v[3], 0], 14, 11.5));
  const FEET = [[41, 28, 12], [-8, 29, 16]], claws = [[52, 28], [4, 29]].map(([x, z]) => [-7, 0, 7].map((k) => cone([x - 4, 5, z + k], [x + 5, 8, z + k * 1.3], [x + 13, 0, z + k * 1.45], 3.6, 0.9)));
  // broad plates that overlap downward: a light edge, a dark line under it
  const plates = (x, y) => { const j = Math.floor((y + 98) / 14), lx = ((x + (j & 1) * 10 + 320) % 20) - 10, ly = y + 98 - j * 14 - Math.abs(lx) * 0.6; return ly < 0.6 ? DEEP : ly < 3.6 ? RIM : SCALE; };
  function body(x, y, z) {
    const az = Math.abs(z);
    for (const c of claws) for (const k of c) if (y < 12 && k(x, y, az) >= 0) return CLAW;
    if (y >= 0) for (const f of FEET) if (ell(x, y, az, f[0], 3, f[1], f[2], 8, 9)) return y < 2 ? DEEP : y > 5 ? RIM : SCALE;
    if (leg[1](x, y, az) >= 0) return y > 14 ? DEEP : x > 39 ? RIM : SCALE;
    if (leg[0](x, y, az) >= 0) return RIM;
    if (ell(x, y, az, HAUNCH[0], HAUNCH[1], HAUNCH[2], 20, 21, 14)) { const r = Math.hypot((x - HAUNCH[0]) / 20, (y - HAUNCH[1]) / 21); return r > 0.94 ? DEEP : r > 0.5 ? SCALE : r > 0.36 ? DEEP : RIM; }
    for (const s of stump) { const k = s(x, y, az); if (k >= 0) return k > 0.9 ? GAP : k > 0.62 ? RIM : SCALE; }
    if (az <= 2.4 && x < -24 && x > -62) { const n = ((x + 122) % 14) - 7, top = 45 - (-24 - x) * 0.74 + 16 - Math.abs(n) * 2.1; if (y <= top && y > 14) return y > top - 4 ? CLAW : RIM; }
    if (y < 0) return null;
    const chest = ell(x, y, z, 19, 30, 0, 23, 28, 21);
    if (!chest && !ell(x, y, z, -8, 26, 0, 38, 26, 26)) return root(x, y, z) >= 0 ? plates(x, y + 4) : null;
    if (az > 8 && (halo(x, y, az) >= 0 || ((x - HAUNCH[0]) / 23) ** 2 + ((y - HAUNCH[1]) / 24) ** 2 <= 1)) return DEEP;
    return chest && x > 20 && az < 15 && y < 52 ? ((y + 2) % 10 < 2.6 ? DEEP : BELLY) : plates(x, y);
  }

  // every model is made the first time it is needed: a page that only shows the bones makes only those
  const P = (F.hydraParts = {}), part = (name, box, f) => Object.defineProperty(P, name, { configurable: true, enumerable: true, get() { const v = cloud(box, f()); Object.defineProperty(P, name, { value: v }); return v; } });
  for (const id of ["22", "80", "443"]) {
    const L = HEAD[id].len, box = [-44, L, -16, 50, -34, 34], low = [-4, L - 10, -14, 14, -18, 18];
    part("skull" + id, box, () => skull(id)); part("jaw" + id, low, () => jaw(id)); part("eyes" + id, [4, 32, 0, 16, -18, 18], () => eyes(id));
    part("bareSkull" + id, box, () => skull(id, true)); part("bareJaw" + id, low, () => jaw(id, true));
  }
  for (const id of ["22", "80", "443", "none"]) part("ring" + id, [-9, 9, -11, 21, -11, 11], () => ring(PORT[id]));
  part("body", [-66, 66, -2, 74, -42, 42], () => body);
  part("core", [24, 44, 6, 54, -15, 15], () => (x, y, z) => (body(x, y, z) === BELLY ? [255, 92, 56, 1] : null));
  part("tip", [-6, 30, -14, 14, -2, 2], () => (x, y) => { const w = x < 6 ? 5 + x * 0.6 : (30 - x) * 0.42; return Math.abs(y) <= Math.max(0, w) || (x < 8 && Math.abs(y) < 13 - Math.abs(x - 2) * 1.6) ? (Math.abs(y) < 1.4 ? RIM : BELLY) : null; });
  part("collar", [-3, 3, -14, 14, -14, 14], () => (x, y, z) => { const r = Math.hypot(y, z); return r < 10 || r > 13.4 ? null : Math.abs(x) > 1.6 ? OLD : IRON; });
  part("throat", [-7, 9, -5, 5, -6, 6], () => (x, y, z) => ell(x, y, z, 0, 0, 0, 9, 4.6, 6) ? [255, 255, 255, 1] : null);
  part("vertebra", [-8, 8, -12, 16, -12, 12], () => (x, y, z) => ell(x, y, z, 0, 0, 0, 7, 6.4, 6.4) ? (Math.abs(x) > 5 ? OLD : BONE) : Math.abs(z) < 2 && y > 3 && y < 15 && Math.abs(x + y * 0.3 - 2) < 3 ? BONE : Math.abs(y - 1) < 2.2 && Math.abs(z) < 12 - Math.abs(x) && Math.abs(x) < 3 ? OLD : null);

  // ---- drawing ----
  F.hydraBase = (p, up, k) => M.chain(M.move(p.x, p.y, 0), M.rz(up || 0), M.scale(k || 1, -(k || 1), 1));
  const yawOf = (F.hydraYaw = (turn) => lerp(0.42, Math.PI - 0.42, turn));      // never quite in profile: a little toward the viewer
  const op = (o, tint) => ({ flash: o.flash || 0, fade: o.fade || 0, clip: o.clip, tint: tint || o.tint });

  F.hydraHead = function (R, base, o) {
    const id = o.port, u = o.u || 2.4, open = clamp(o.jaw || 0, 0, 1), g = op(o), dim = o.tint || [1, 1, 1];
    const m = M.chain(base, M.move(o.x, o.y, o.z || 0), M.ry(-yawOf(o.turn || 0)), M.rz(o.pitch || 0), M.rx(o.roll || 0), M.scale(u));
    const up = M.mul(m, M.rz(open * 0.24)), low = M.chain(m, M.move(8, -4, 0), M.rz(-open * 0.62));
    R.model(P["skull" + id], up, g); R.model(P["jaw" + id], low, g);
    if (!o.out) { const b = 0.85 + 0.5 * (o.hot || 0); R.model(P["eyes" + id], up, op(o, dim.map((c) => Math.max(c, 0.75) * b))); }
    if (o.hot > 0.04 && open > 0.1) { const c = PORT[id].fire, k = o.hot; R.model(P.throat, M.chain(m, M.move(20, -4 - open * 5, 0), M.scale(1.3 + k * 0.5, 0.5 + open * 1.1, 1.3)), op(o, [c[0] / 255 * k, c[1] / 255 * k, c[2] / 255 * k])); }
  };
  // the curve of a neck, cut in pieces of equal length: the more it stretches, the more comes out of the body
  F.hydraCurve = function (H, a, S, b, step, stiff) {
    const d = Math.hypot(H.x - S.x, H.y - S.y), la = clamp(d * 0.42, 26, 130) * (stiff || 1), lb = clamp(d * 0.6, 40, 190), q1 = { x: H.x - Math.cos(a) * la, y: H.y - Math.sin(a) * la }, q2 = { x: S.x + Math.cos(b) * lb, y: S.y + Math.sin(b) * lb };
    const line = [], out = [], N = 36;
    for (let i = 0; i <= N; i++) { const k = i / N, q = 1 - k, w = [q * q * q, 3 * q * q * k, 3 * q * k * k, k * k * k]; line.push({ x: w[0] * H.x + w[1] * q1.x + w[2] * q2.x + w[3] * S.x, y: w[0] * H.y + w[1] * q1.y + w[2] * q2.y + w[3] * S.y }); }
    let need = step * 0.35, run = 0;
    for (let i = 0; i < N; i++) { const p = line[i], q = line[i + 1], l = Math.hypot(q.x - p.x, q.y - p.y) || 1e-6; while (run + l >= need) { const k = (need - run) / l; out.push({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), a: Math.atan2(p.y - q.y, p.x - q.x) }); need += step; } run += l; }
    return out;
  };
  F.hydraNeck = function (R, base, o) {
    const u = o.u || 2.4, n = o.pts.length, g = op(o), roll = lerp(-0.42, 0.42 - Math.PI, o.turn || 0);
    o.pts.forEach((p, i) => {
      const s = u * (0.84 + 0.36 * clamp((i + 6 - n) / 6, 0, 1)), m = M.chain(base, M.move(p.x, p.y, o.z || 0), M.rz(p.a), M.rx(roll), M.scale(s * 1.04, s, s * 0.8));
      R.model(P["ring" + o.port], m, g);
      if (i === 1 && !o.bare) R.model(P.collar, m, g);
    });
  };
  F.hydraBody = function (R, base, o) {
    const u = o.u || 2.4, g = op(o), b = o.breath || 0, m = M.chain(base, M.move(o.x, o.y || 0, o.z || 0), M.scale(u, u, u * 0.5), M.ry(-lerp(0.68, Math.PI - 0.68, o.turn || 0)), M.scale(1, 1 + b, 1 + b));
    R.model(P.body, m, g);
    if (o.hot) R.model(P.core, M.chain(m, M.move(0.8, 0, 0)), op(o, [o.hot, o.hot, o.hot]));
    const t = o.tail || [];
    t.forEach((p, i) => { const s = u * lerp(0.92, 0.34, i / Math.max(1, t.length - 1)); R.model(P.ringnone, M.chain(base, M.move(p.x, p.y, (o.z || 0) - 16), M.rz(p.a), M.rx(p.roll || 0), M.scale(s * 1.1, s, s * 0.6)), op(o, (o.tint || [1, 1, 1]).map((c) => c * 0.9))); });
    if (t.length) { const p = t[t.length - 1]; R.model(P.tip, M.chain(base, M.move(p.x, p.y, (o.z || 0) - 16), M.rz(p.a), M.scale(u * 0.8)), g); }
  };

  (F.bones = F.bones || {}).hydra = {
    top: 98, epitaph: "ALL PORTS CLOSED", wide: [-216, 236],      // three skulls, or it was not a hydra
    draw(R, m, k, o) {
      const q = (i) => ({ fade: 1 - clamp(k * 4 - i * 0.4, 0, 1), clip: o && o.clip });
      const head = (id, x, y, z, yaw, pitch, open, u, i) => { const at = M.chain(m, M.move(x, y, z), M.ry(-yaw), M.rz(pitch), M.scale(u)); R.model(P["bareSkull" + id], at, q(i)); R.model(P["bareJaw" + id], M.chain(at, M.move(8, -4, 0), M.rz(-open)), q(i)); };
      head("80", -38, 52, -8, 0.46, 0.38, 0.74, 2.5, 0); head("22", -84, 34, -84, 2.72, 0.32, 0.62, 1.8, 1); head("443", 102, 35, -84, 0.42, 0.3, 0.6, 1.8, 1);
      for (let i = 0; i < 6; i++) R.model(P.vertebra, M.chain(m, M.move(282 + i * 33, 17 + Math.sin(i * 1.7) * 2, -20 + (i & 1) * 14), M.scale(2.1 - i * 0.15), M.ry(0.5), M.rz(Math.sin(i * 2.3) * 0.3)), q(2 + i * 0.4));
      R.model(P.collar, M.chain(m, M.move(318, 27, 12), M.scale(2), M.ry(1.05), M.rz(0.2)), q(2));
      const p = M.at(m, 318, 27, 0); if (k >= 1) R.word(p[0], p[1], ":443", "dim", 0.8);
    }
  };
})();
