/*
  The clockwork demon as a figure for the ASCII renderer: an alarm clock twice as tall as a man. The dial is its
  face, and the lower third of the clock is a jaw that drops; two bells carry the horns, with the hammer between
  them; goat legs, a pointed tail, a key in its back; the hands of the clock are its blades.
  Three colours: ivory (the dial), brass (bells, key, hooves; dark on the ring), red (horns, legs, tail). What burns, hurts.
    RndDuel.figures.daemon(R, o)
      o: { x, y feet, z, up {x, y} away from the edge, dir 1 | -1 where it looks (1: right, for whoever stands on that edge),
           u world units per voxel, t, look "day" | "dusk" | "night" | "dazed" | "dead", crouch 0..1, lean (radians, forward), yaw, jaw 0..1,
           ring 0..1 (the hammer beats), hour, minute (radians from 12, clockwise), reach (length of the long hand in voxels, 27 at rest),
           noLong, noShort (that hand is away), hot (the long hand burns), lamps [hours that are lit], key (its turn, radians), flash, fade, tint, clip }
    RndDuel.figures.daemonParts         the models, for what it throws and for the clock in the sky
    RndDuel.figures.daemonWreck(R, m, how)   its remains, in the frame of an edge; how(i) says how each one is drawn
    RndDuel.figures.bones.daemon        the same, for the closing scene
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, F = (D.figures = D.figures || {}), TAU = Math.PI * 2;
  const FANG = [255, 253, 246], INK = [16, 12, 12], VOID = [4, 3, 4], BRASS = [240, 176, 74], RIM = [120, 80, 36], IRON = [128, 88, 48], SIDE = [74, 50, 30], RED = [206, 44, 30], DARK = [104, 20, 16], STEEL = [170, 176, 194], BLUE = [58, 108, 226],
    EYE = [255, 64, 18, 1], HOT = [255, 128, 34, 1], CORE = [255, 226, 150, 1], GOLD = [255, 196, 84, 1], PALE = [255, 246, 220, 1];
  const RO = 42, RI = 36, HIP = 34, LEG = 34;                 // the ring, the dial, from the middle of the dial to the hips, the legs
  const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // a limb: a cone bent along a -> b -> c, radius r0 -> r1; gives 0..1 along it, or -1
  function limb(a, b, c, r0, r1, n) {
    const p = []; for (let i = 0; i <= n; i++) { const k = i / n, q = 1 - k; p.push([q * q * a[0] + 2 * q * k * b[0] + k * k * c[0], q * q * a[1] + 2 * q * k * b[1] + k * k * c[1], lerp(r0, r1, k)]); }
    return (x, y, z) => { for (let i = 0; i <= n; i++) { const q = p[i], dx = x - q[0], dy = y - q[1]; if (dx * dx + dy * dy + z * z <= q[2] * q[2]) return i / n; } return -1; };
  }

  // ---- the clock ----
  // the mouth is a saw across the dial; the clock splits along it, all the way through the ring
  const TOOTH = 16, LIP = 24, SLIT = 4.6, saw = (x) => (TOOTH / 4 - Math.abs(((x + TOOTH * 9) % TOOTH) - TOOTH / 2)) * 1.7;
  const seam = (x) => { const ax = Math.min(LIP, Math.abs(x)); return -14 + ax * ax * 0.011 + (ax < LIP ? saw(x) : 0); };
  const cut = (x, y, upper) => { const g = Math.abs(x) < LIP ? SLIT : 0.8; return upper ? y < seam(x) + g : y > seam(x) - g; };      // outside this half
  const band = (upper) => (x, y, z) => {
    const r = Math.hypot(x, y); if (r > RO || r < RI || cut(x, y, upper)) return null;
    const q = (r - (RO + RI) / 2) / ((RO - RI) / 2), top = 9 * Math.sqrt(Math.max(0, 1 - q * q * 0.8)); return z > top ? null : z < -1 ? SIDE : IRON;
  };
  // the light of the day goes with its health: ivory, then the night comes down from the top, then all of it is dark
  // the dead dial: cracks that run from where the sword goes in
  const CRACK = [[[1, 24], [8, 29], [13, 23], [23, 28]], [[-1, 24], [-7, 28], [-11, 25]]];
  const cracked = (x, y) => CRACK.some((l) => l.some((p, i) => { const q = l[i + 1]; if (!q) return false; const dx = q[0] - p[0], dy = q[1] - p[1], k = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - p[0] - dx * k, y - p[1] - dy * k) < 1.35; }));
  const LOOK = { day: { face: [244, 234, 206], mark: INK }, dusk: { face: [244, 228, 208], above: [80, 70, 150], mark: INK }, night: { face: [40, 36, 66], mark: [150, 104, 60] }, dazed: { face: [244, 234, 206], mark: INK }, dead: { face: [226, 216, 190], mark: INK } };
  const dial = (name, upper) => (x, y, z) => {
    const r = Math.hypot(x, y), ax = Math.abs(x), L = LOOK[name]; if (r > RI || cut(x, y, upper)) return null;
    if (z < 2 || r > RI - 1.4) return VOID;
    if (name === "dazed" || name === "dead") {                 // crosses for eyes
      if (upper && Math.abs(ax - 13.5) < 8 && Math.abs(y - 8) < 8 && Math.abs(Math.abs(ax - 13.5) - Math.abs(y - 8)) < 2.4) return INK;
      if (name === "dead" && upper && cracked(x, y)) return VOID;
    } else {
      const top = 8 + ax * 0.66, low = 1 + ax * 0.2;           // the eyes: wedges that slope toward the nose
      if (upper && ax > 2.5 && ax < 26 && r < 33 && y < top && y > low) return ax > 5.5 && ax < 24 && r < 31 && y < top - 2.6 && y > low + 1.3 ? EYE : INK;
    }
    const n = (Math.atan2(x, y) / TAU) * 12 + 12, h = Math.round(n) % 12, off = Math.abs(n - Math.round(n)) * (TAU / 12) * r, big = h % 3 === 0;
    if (big && r > 25 && off < 3.1) return L.mark;             // four hours are enough to say what it is
    if (ax < LIP && Math.abs(y - seam(x) + saw(x)) < 10.5) return FANG;
    return y > 12 && L.above || L.face;
  };
  const two = (f, z0, z1) => [cloud([-RO, RO, -RO, RO, z0, z1], f(true)), cloud([-RO, RO, -RO, RO, z0, z1], f(false))];
  const throat = cloud([-34, 34, -36, 8, -6, -4], (x, y) => (Math.hypot(x, y) < 35 ? (Math.abs(x) < 21 ? [214, 40, 22] : VOID) : null));

  // ---- what hangs on it ----
  const horn = limb([0, 0], [18, 5], [13, 32], 5.6, 0.7, 26), thigh = limb([-3, 2], [8, -4], [9, -14], 8, 5.2, 14), shin = limb([9, -14], [8, -21], [3, -27], 5.2, 3.6, 12), whip = limb([0, 0], [36, -12], [50, 4], 3.6, 2.4, 30);
  const hand = (edge, core, tip) => (x, y) => {
    const w = x < 28 ? 2 : x < 40 ? 2 + (x - 28) * 0.36 : (62 - x) * 0.29; if (Math.abs(y) > w + 0.4) return null;
    return Math.abs(y) < w - 1.6 ? core : x > 40 ? tip : edge;
  };
  const lamp = (big) => cloud([-4, 4, big ? 25 : 28, 34, 3, 5], (x, y) => (Math.abs(x) < (big ? 3.4 : 2.6) ? GOLD : null));
  const P = {
    ring: two(band, -12, 9), throat, lamp: [lamp(false), lamp(true)],
    bell: cloud([-15, 15, -5, 14, -15, 15], (x, y, z) => { const q = Math.hypot(x, z); if (y < 0) return y > -6 && q < 2.6 ? STEEL : null; if (y < 3) return q < 15.4 ? RIM : null; return Math.hypot(q, y * 1.02) < 14 ? BRASS : null; }),
    horn: cloud([-6, 26, -6, 34, -6, 6], (x, y, z) => { const k = horn(x, y, z); return k < 0 ? null : (k * 5) % 1 < 0.22 ? DARK : RED; }),
    hammer: cloud([-7, 7, 0, 18, -4, 4], (x, y, z) => (y > 10 ? STEEL : Math.abs(x) < 1.8 && Math.abs(z) < 1.8 ? STEEL : null)),
    hand: cloud([0, 62, -6, 6, 0, 2], hand(BLUE, BLUE, BLUE)), glow: cloud([0, 62, -6, 6, 0, 2], hand(PALE, PALE, PALE)), blade: cloud([0, 62, -6, 6, 0, 2], hand(HOT, CORE, HOT)),
    hub: cloud([-5, 5, -5, 5, 0, 3], (x, y) => (Math.hypot(x, y) < 5 ? BRASS : null)),
    leg: cloud([-12, 19, -LEG, 11, -8, 8], (x, y, z) => {
      if (y < -25) { const w = lerp(4.8, 8, (-25 - y) / 9), e = Math.abs(x - 4); return e < w && Math.abs(z) < 5.5 ? (e < 1.2 && y < -28 ? VOID : BRASS) : null; }      // cloven
      return thigh(x, y, z) >= 0 || shin(x, y, z) >= 0 ? (y < -11 && y > -15 ? DARK : RED) : null;
    }),
    tail: cloud([-4, 62, -14, 26, -4, 4], (x, y, z) => {
      if (Math.abs(z) < 2 && y > 2 && y < 23) { const w = y < 9 ? (y - 2) * 1.35 : (23 - y) * 0.68; if (Math.abs(x - 50) < w) return RED; }      // the arrowhead
      const k = whip(x, y, z); return k < 0 ? null : (k * 9) % 1 < 0.2 ? DARK : RED;
    }),
    key: cloud([0, 28, -17, 17, -2, 2], (x, y) => { if (x < 12) return Math.abs(y) < 2.6 ? STEEL : null; const r = Math.hypot(x - 18, Math.abs(y) - 8.5); return r < 8.6 && r > 3.4 ? BRASS : null; }),
    gear: cloud([-12, 12, -12, 12, -2, 2], (x, y) => { const r = Math.hypot(x, y); if (r < 3.6 || r > 12) return null; return r < 8.6 || ((Math.atan2(y, x) / TAU) * 8 + 8) % 1 < 0.55 ? (r < 6 ? RIM : BRASS) : null; })
  };
  for (const name in LOOK) P[name] = two((upper) => dial(name, upper), 0, 3);
  // a stroke of the bell, running along the edge
  P.stroke = cloud([-4, 12, 0, 30, -3, 3], (x, y) => { const r = Math.hypot(x + 9, y - 12); return r > 15 && r < 20.4 ? (r > 18.6 ? HOT : GOLD) : null; });
  // the clock in the sky behind the fight: a ring and twelve numerals
  const ROMAN = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"], WIDE = { I: 3.4, V: 8, X: 8 };
  const letter = { I: (x) => Math.abs(x) < 1, V: (x, y) => Math.abs(Math.abs(x) - (y + 5) * 0.31) < 1.1, X: (x, y) => Math.abs(Math.abs(x) - Math.abs(y) * 0.6) < 1.1 };
  P.sky = {
    ring: cloud([-50, 50, -50, 50, 0, 1], (x, y) => { const r = Math.hypot(x, y), m = (Math.atan2(y, x) / TAU) * 60 + 60; return r > 48 && r < 50 || (r > 45.4 && r < 48 && Math.abs(m - Math.round(m)) < 0.1) ? BRASS : null; }),
    hours: ROMAN.map((w) => { const all = [...w].reduce((n, c) => n + WIDE[c], 0); return cloud([-15, 15, -5, 5, 0, 1], (x, y) => { let at = -all / 2; for (const c of w) { if (letter[c](x - at - WIDE[c] / 2, y)) return BRASS; at += WIDE[c]; } return null; }); })
  };
  F.daemonParts = P;
  const bellAt = (q, shake) => M.chain(M.move(q * 25, 39, -2), M.rz(-q * (0.57 + shake))), hornAt = (q) => M.chain(M.move(q * 31.5, 48, -10), M.scale(q, 1, 1));

  F.daemon = function (R, o) {
    const u = o.u || 2.2, n = o.up, d = o.dir < 0 ? -1 : 1, t = o.t || 0, look = o.look || "day", ring = o.ring || 0, drop = -11 * clamp(o.jaw || 0, 0, 1), c = o.crouch || 0, T = o.tint || [1, 1, 1];
    const op = { flash: o.flash || 0, fade: o.fade || 0, tint: o.tint, clip: o.clip }, dye = (k) => Object.assign({}, op, { tint: [T[0] * k, T[1] * k, T[2] * k] });
    const leg = LEG * (1 - 0.45 * c), base = M.basis([-n.y * u, n.x * u, 0], [n.x * u, n.y * u, 0], [0, 0, u], [o.x, o.y, o.z || 0]);
    const body = M.chain(base, M.move(0, leg, 0), M.rz(-d * (o.lean || 0)), M.move(0, HIP, 0), M.ry(d * (o.yaw == null ? 0.28 : o.yaw))), chin = M.chain(body, M.move(0, drop, 0));
    for (const q of [-1, 1]) R.model(P.leg, M.chain(base, M.move(q * 18, leg, -13), M.scale(q * (1 + 0.3 * c), leg / LEG, 1)), op);
    R.model(P.tail, M.chain(body, M.move(-d * 24, -30, -16), M.scale(-d, 1, 1), M.rz(Math.sin(t * 2.6) * 0.18)), op);
    R.model(P.key, M.chain(body, M.move(-d * 39, 15, -5), M.scale(-d, 1, 1), M.rx(o.key || 0)), op);
    R.model(P.throat, body, dye(-drop / 11));
    R.model(P.ring[0], body, op); R.model(P[look][0], body, op); R.model(P.ring[1], chin, op); R.model(P[look][1], chin, op);
    for (const q of [-1, 1]) { R.model(P.bell, M.mul(body, bellAt(q, Math.sin(t * 70) * 0.07 * ring)), op); R.model(P.horn, M.mul(body, hornAt(q)), op); }
    R.model(P.hammer, M.chain(body, M.move(0, 41, 0), M.rz(Math.sin(t * 62) * 0.62 * ring)), op);
    for (const h of o.lamps || []) R.model(P.lamp[h % 3 ? 0 : 1], M.chain(h > 3 && h < 9 ? chin : body, M.rz((-h * TAU) / 12)), op);
    const cold = look === "night" ? P.glow : P.hand, l = o.reach || 27, hold = (m, a, l, w, z) => R.model(m, M.chain(body, M.move(0, 0, z), M.rz(Math.PI / 2 - a), M.scale(l / 62, w, 1)), op);
    if (!o.noShort) hold(cold, o.hour || 0, 17, 0.9, 11);
    if (!o.noLong) hold(o.hot ? P.blade : cold, o.minute || 0, l, clamp(l / 36, 0.82, 1.6), 15);
    R.model(P.hub, M.chain(body, M.move(0, 0, 18)), op);
    return { body };
  };

  // ---- what is left of it: [models, x along the edge, y above it, z, turn, yaw, size]; the clock is sunk to its teeth, its bells slipped aside ----
  const slipped = (q) => [[P.bell, M.mul(M.rz(-q * 0.27), bellAt(q, 0))], [P.horn, M.mul(M.rz(-q * 0.27), hornAt(q))]];
  const LEFT = [
    [[[P.ring[0]], [P.dead[0]], [P.ring[1]], [P.dead[1]], [P.hub, M.move(0, 0, 4)], ...slipped(-1), ...slipped(1)], 0, 30, 0, 0.1, 0.26, 1.85],
    [[[P.key]], -138, -8, 8, 1.42, 0.5, 2.3], [[[P.glow]], 146, -14, 6, 1.4, 0, 1.9], [[[P.gear]], 194, 16, 8, 0.2, 0.3, 2.5], [[[P.leg]], 252, 60, 0, 0.12, 0.2, 1.85], [[[P.gear]], 300, 12, 10, 0.1, 0.5, 1.7]
  ];
  F.daemonWreck = function (R, m, how) {
    LEFT.forEach((p, i) => { const q = how(i, p), at = M.chain(m, M.move(p[1] + (q.x || 0), p[2] + (q.y || 0), p[3]), M.scale(q.u || p[6]), M.rz(p[4] + (q.a || 0)), M.ry(p[5])); for (const [mesh, own] of p[0]) R.model(mesh, own ? M.mul(at, own) : at, q); });
  };
  (F.bones = F.bones || {}).daemon = {
    top: 106, epitaph: "TEMPUS FUGIT",
    draw(R, m, k, o) { F.daemonWreck(R, m, (i) => ({ fade: 1 - clamp(k * 4 - i * 0.5, 0, 1), clip: o && o.clip })); }
  };
})();
