/*
  The mechanical serpent as a jointed figure for the ASCII renderer: a horned
  skull with a hinged jaw, plated barrels with a blade on each back, a scythe
  for a tail. Shared by the duel, by the page of the arena and
  by the bones left behind.

    RndDuel.figures.serpentHead(R, o)
      o: { x, y, z   the joint at the back of the skull, world units (y down)
           a         heading, radians (0 = right, y down)
           side      1: the crest is on the left of the heading, -1: on the right
           u         world units per voxel (the skull is about 60 long)
           yaw, roll turn toward the viewer, tilt around its own axis
           jaw       0..1 how far the mouth is open
           rage      0..1 how hot the eyes and throat burn
           t         seconds (tongue, tremble)
           tongue    0..1 how far the tongue is out
           flash, fade, clip, tint }
    RndDuel.figures.serpentBody(R, pts, o)
      pts: [{ x, y, z, a, side, s (size 0..1), roll, flash }], head side first
      o: { u, t, fade, clip, tint, tail: true draws the scythe after the last one }
    RndDuel.figures.bones.serpent        the skeleton it leaves (see tableau.js)
  Models: x forward, y toward the crest, z to the side.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii;
  const F = (D.figures = D.figures || {});
  const PLATE = [128, 134, 150], EDGE = [206, 208, 220], DARK = [66, 68, 82], GAP = [34, 34, 44], VOID = [5, 5, 7],
    BRASS = [186, 138, 66], HORN = [214, 196, 160], TIP = [238, 122, 52], FANG = [255, 250, 238], GUM = [150, 34, 24, 0.5], BONE = [232, 226, 210], OLD = [168, 160, 142];
  const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const ell = (x, y, z, a, b, c, rx, ry, rz) => { x = (x - a) / rx; y = (y - b) / ry; z = (z - c) / rz; return x * x + y * y + z * z <= 1; };
  const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // a horn: a cone bent along a quadratic curve a -> b -> c, radius r0 -> r1; returns 0..1 along it, or -1
  function horn(a, b, c, r0, r1, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const k = i / n, q = 1 - k; pts.push([q * q * a[0] + 2 * q * k * b[0] + k * k * c[0], q * q * a[1] + 2 * q * k * b[1] + k * k * c[1], q * q * a[2] + 2 * q * k * b[2] + k * k * c[2], lerp(r0, r1, k)]); }
    return (x, y, z) => { for (let i = 0; i <= n; i++) { const p = pts[i], dx = x - p[0], dy = y - p[1], dz = z - p[2]; if (dx * dx + dy * dy + dz * dz <= p[3] * p[3]) return i / n; } return -1; };
  }
  const box4 = (v, p) => { v = Math.abs(v); return p === 4 ? v * v * v * v : v * v * v; };

  // ---- skull ------------------------------------------------------------------------
  const wAt = (x) => (x < -6 ? lerp(16, 19, (x + 24) / 18) : x < 10 ? lerp(19, 16, (x + 6) / 16) : lerp(16, 7.5, (x - 10) / 28));
  const hAt = (x) => (x < -6 ? lerp(13, 17, (x + 24) / 18) : x < 8 ? lerp(17, 15, (x + 6) / 14) : lerp(15, 7, (x - 8) / 30));
  const bigHorn = horn([-10, 12, 11], [-26, 24, 17], [-46, 25, 25], 5.2, 0.7, 22), cheek = horn([-14, -1, 16], [-26, -3, 24], [-38, -12, 27], 3.8, 0.6, 14);
  const fang = horn([28, -1, 6.6], [32, -12, 6.8], [25, -24, 6], 3.3, 0.5, 18);
  function skull(x, y, z) {
    const az = Math.abs(z);
    let k = bigHorn(x, y, az); if (k >= 0) return k > 0.82 ? TIP : Math.floor(k * 15) % 3 === 0 ? BRASS : HORN;
    k = cheek(x, y, az); if (k >= 0) return k > 0.8 ? TIP : HORN;
    if (y < 2) { k = fang(x, y, az); if (k >= 0) return FANG; }
    // small teeth along the edge of the mouth
    if (y < -1 && y > -8 && x > -6 && x < 37) {
      const n = ((x + 60) % 6) - 3, w = wAt(x) - 2.2;
      if (Math.abs(az - w) < 1.6 && Math.abs(n) <= (y + 8) * 0.36) return FANG;
    }
    if (x < -24 || x > 38) return null;
    const w = wAt(x), h = hAt(x), brow = x > -6 && x < 15 && az > 7 && az < 18 ? 3.2 - Math.abs(x - 3) * 0.12 : 0;
    // the crest: a saw of blades down the middle
    if (az <= 1.6 && x < 20 && y > h - 2 && y <= h + 2 + 6 * (1 - (((x + 100) % 9) / 9))) return y > h + 4 ? EDGE : BRASS;
    if (y < -2 || y > h + brow) return null;
    if (box4(z / w, 3) + box4(Math.max(0, y - brow) / h, 3) > 1) return null;
    // eyes: slits under a brow that slopes toward the snout
    const top = 14 - (x + 1) * 0.52, low = 3.4 - (x - 1) * 0.10;
    if (x > -3 && x < 18 && az > w - 6 && y > low && y < top) {
      if (az > w - 2.6) return null;                                   // the socket is hollow
      return x > -1 && x < 16 && y > low + 0.6 && y < top - 0.8 ? [255, 74, 34, 1] : VOID;
    }
    if (ell(x, y, az, 35, 4.6, 5.2, 2.6, 1.7, 2.4)) return VOID;       // nostrils
    if (y <= -1) return az < w - 3 ? GUM : DARK;                       // palate
    if (y > top - 0.5 && y < top + 2.4 && x > -4 && x < 18 && az > 7) return BRASS;
    if (Math.abs(x + 12) < 1 || Math.abs(x - 19) < 1 || (Math.abs(y - 1.5) < 1 && x < 12)) return GAP;   // seams
    if (Math.abs(az - 7) < 0.8 && x > 18) return GAP;
    if (hash(Math.floor(x / 5), Math.floor(y / 5), Math.sign(z)) > 0.9) return EDGE;
    return y > h - 2.5 || az > w - 1 ? EDGE : PLATE;
  }
  // lower jaw, around its hinge: x 0..48
  const jawFang = horn([42, 0, 5], [45, 8, 5], [41, 17, 5], 2.7, 0.5, 14);
  function jaw(x, y, z) {
    const az = Math.abs(z), w = x < 8 ? 15.5 : lerp(15.5, 6, (x - 8) / 41), d = x < 10 ? lerp(8, 11, x / 10) : lerp(11, 5, (x - 10) / 39);
    if (y > -1) {
      if (jawFang(x, y, az) >= 0) return FANG;
      const n = ((x + 60) % 6) - 3;
      if (x > 6 && x < 47 && Math.abs(az - (w - 1.8)) < 1.6 && Math.abs(n) <= (5 - y) * 0.42 && y < 6) return FANG;
    }
    if (x < -2 || x > 48 || y > 0 || y < -d) return null;
    if (box4(z / w, 3) + box4(y / d, 3) > 1) return null;
    if (y >= -2 && az < w - 3) return y >= -1 ? null : GUM;            // the floor of the mouth
    if (Math.abs(x - 14) < 1 || Math.abs(x - 32) < 1) return GAP;
    return y < -d + 2 ? DARK : az > w - 1.5 ? EDGE : PLATE;
  }
  // ---- a barrel of the body: x along it, blade on its back
  function barrel(x, y, z) {
    const r = Math.hypot(y, z), R = 16.4 - (x + 8) * 0.22;             // each plate overlaps the next
    if (Math.abs(z) <= 1.8 && y > 11 && x > -13 && x < 7) {
      const top = 15 + 13 * clamp(1 - Math.abs((x + 5) / (x < -5 ? 8 : 12)), 0, 1);
      if (y <= top) return y > top - 3 ? EDGE : BRASS;
    }
    if (x < -8 || x > 7 || r > R) return x >= -11 && x <= 10 && r <= 11.5 ? GAP : null;
    if (y < -7) return ((x + 40) % 4) < 2 ? EDGE : DARK;                // belly plates
    if (Math.abs(y - 1.5) < 2 && Math.abs(z) > 10 && Math.abs(x + 1) < 3) return [255, 132, 48, 1];   // running light
    if (x < -5) return EDGE;
    if (Math.abs(y - 8) < 0.9 || x === 5) return GAP;
    return PLATE;
  }
  const sting = horn([0, 0, 0], [-26, 4, 0], [-44, 26, 0], 7, 0.8, 20);
  function tail(x, y, z) {
    if (Math.abs(z) > 3 + x * 0.02) return null;
    const k = sting(x, y, 0); if (k < 0) return null;
    return k > 0.75 ? TIP : k > 0.35 ? FANG : BRASS;
  }

  // ---- bones ------------------------------------------------------------------------
  function bareSkull(x, y, z) {
    const az = Math.abs(z);
    let k = bigHorn(x, y, az); if (k >= 0) return Math.floor(k * 15) % 3 === 0 ? OLD : BONE;
    if (y < 2 && fang(x, y, az) >= 0) return BONE;
    if (y < -1 && y > -7 && x > -6 && x < 37) { const n = ((x + 60) % 6) - 3; if (Math.abs(az - wAt(x) + 2.2) < 1.6 && Math.abs(n) <= (y + 7) * 0.4) return BONE; }
    if (x < -24 || x > 38 || y < -2) return null;
    const w = wAt(x) - 1, h = hAt(x) - 1;
    if (box4(z / w, 3) + box4(y / h, 3) > 1) return null;
    if (ell(x, y, az, 7, 6.5, w - 1, 7.5, 5, 6)) return VOID;
    if (ell(x, y, az, 34, 5, 5, 3.4, 2.4, 3)) return VOID;
    if (ell(x, y, az, -14, 5, w, 5, 5, 5)) return VOID;                 // the hollow of the temple
    if (Math.abs(z + Math.sin(x * 0.7) * 1.2) < 0.7 && y > h - 3) return OLD;   // the suture
    return hash(x, y, z) > 0.93 ? OLD : BONE;
  }
  const ribs = [];
  for (let n = 0; n < 7; n++) {
    const r = 17 - n * 1.6;
    ribs.push(cloud([-5, 5, -20, 22, -20, 20], (x, y, z) => {
      const q = Math.hypot(y, z * 1.05);
      if (ell(x, y, z, 0, r * 0.72, 0, 4.4, 3.6, 3.6)) return x === 4 || x === -4 ? OLD : BONE;                 // vertebra
      if (Math.abs(z) < 1.2 && y > r * 0.72 && y < r * 0.72 + 8 && Math.abs(x + (y - r) * 0.3) < 1.6) return BONE;   // spine of the vertebra
      if (Math.abs(q - r * 0.82) < 1.25 && y > -r * 0.86 && y < r * 0.66 && Math.abs(x - (y - r * 0.5) * 0.12) < 1.3 && Math.abs(z) > 2) return y < -r * 0.55 ? OLD : BONE;
      return null;
    }));
  }

  const P = {
    skull: cloud([-48, 40, -26, 33, -28, 28], skull),
    jaw: cloud([-3, 49, -13, 19, -17, 17], jaw),
    barrel: cloud([-14, 11, -18, 30, -18, 18], barrel),
    tail: cloud([-48, 6, -8, 30, -4, 4], tail),
    bareSkull: cloud([-48, 40, -26, 30, -28, 28], bareSkull),
    ribs
  };
  F.serpentParts = P;

  // ---- drawing -------------------------------------------------------------------------
  // the frame of a piece: heading a in the picture, crest on the given side
  function frame(x, y, z, a, side, u, yaw, roll, sx) {
    const c = Math.cos(a), s = Math.sin(a), up = side < 0 ? -1 : 1;
    // heading -> model x, crest -> model y; in world coordinates y points down
    const m = M.basis([c * u * (sx || 1), s * u * (sx || 1), 0], [s * u * up, -c * u * up, 0], [0, 0, u], [x, y, z || 0]);
    return M.chain(m, M.ry(-(yaw || 0)), M.rx(roll || 0));
  }
  F.serpentFrame = frame;

  const HEAD = 1.22;                                          // the skull is a little too large for its body, on purpose
  F.serpentHead = function (R, o) {
    const u = (o.u || 2.2) * HEAD, t = o.t || 0, rage = o.rage || 0, op = { flash: o.flash || 0, fade: o.fade || 0, clip: o.clip, tint: o.tint };
    const shiver = rage > 0.7 ? Math.sin(t * 70) * 0.012 : 0;
    const m = M.chain(frame(o.x, o.y, o.z, o.a + shiver, o.side, u, o.yaw == null ? 0.42 : o.yaw, o.roll == null ? 0.16 : o.roll), M.move(24, 0, 0));
    const open = clamp(o.jaw || 0, 0, 1.15);
    R.model(P.skull, M.mul(m, M.rz(open * 0.30)), op);
    const j = M.chain(m, M.move(-16, -3, 0), M.rz(-open * 0.62));
    R.model(P.jaw, j, op);
    // the tongue: a live cable, forked
    const out = o.tongue == null ? open * 0.6 : o.tongue;
    if (out > 0.02) {
      const list = [], L = 26 + 34 * out;
      const put = (x, y, z, c) => { const p = M.at(j, x, y, z); list.push(p[0], p[1], p[2], 0, 0, 1, c[0], c[1], c[2], 1); };
      for (let i = 0; i <= 54; i++) {
        const k = i / 54, x = 12 + L * k, y = 1 + Math.sin(t * 17 - k * 7) * 3.2 * k * out + k * 2;
        if (k < 0.78) { put(x, y, 0, [255, 86, 40]); put(x, y + 1, 0, [210, 50, 26]); }
        else { const f = (k - 0.78) * 24; put(x, y + f, f * 0.4, [255, 120, 60]); put(x, y - f, -f * 0.4, [255, 120, 60]); }
      }
      R.points(list, 1.5 * (u / 2.2), o.clip);
    }
    return { m, mouth: M.at(m, 26, -6, 0), eye: M.at(m, 8, 7, 14), top: M.at(m, 0, 20, 0) };
  };

  F.serpentBody = function (R, pts, o) {
    const u = o.u || 2.2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], s = p.s == null ? 1 : p.s;
      if (p.hide) continue;
      R.model(P.barrel, frame(p.x, p.y, p.z, p.a, p.side, u * s, p.yaw == null ? 0.22 : p.yaw, p.roll == null ? 0.2 : p.roll, 1 / Math.sqrt(s)), { flash: p.flash || 0, fade: o.fade || 0, clip: o.clip, tint: p.tint || o.tint });
    }
    if (o.tail && pts.length) {
      const p = pts[pts.length - 1];
      if (!p.hide) R.model(P.tail, M.chain(frame(p.x, p.y, p.z, p.a, p.side, u * Math.max(0.5, p.s || 1) * 1.15, 0.1, 0.1), M.move(-8, 0, 0), M.rz(Math.sin((o.t || 0) * 5) * 0.14)), { flash: p.flash || 0, fade: o.fade || 0, clip: o.clip, tint: o.tint });
    }
  };

  // what is left of it, for the closing scene (tableau.js). draw(R, m, k, o): m is the frame of the
  // edge (x along it, y away from it, world units), k = 0..1 how much has appeared.
  // The skull lies at x = 0, the rest trails along +x; top is where the blade goes in.
  (F.bones = F.bones || {}).serpent = {
    top: 58, epitaph: "HIC IACET SERPENS",
    draw(R, m, k, o) {
      o = o || {};
      const v = 2.7;
      R.model(P.bareSkull, M.chain(m, M.move(-6, 22, 4), M.scale(-v, v, v), M.ry(0.42), M.rx(0.12), M.rz(-0.06)), { fade: 1 - clamp(k * 1.6, 0, 1), clip: o.clip });
      for (let n = 0; n < ribs.length; n++) {
        const q = clamp(k * (ribs.length + 3) - n - 1, 0, 1);
        if (q > 0) R.model(ribs[n], M.chain(m, M.move(104 + n * 31, 42 - n * 3.6 + (1 - q) * 30, -6), M.scale(v * 0.92), M.ry(0.5), M.rz(Math.sin(n * 2.1) * 0.10)), { fade: 1 - q, clip: o.clip });
      }
    }
  };
})();
