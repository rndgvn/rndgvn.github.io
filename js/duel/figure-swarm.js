/*
  The packet swarm as figures for the ASCII renderer. The packets are parcels: a cardboard box, a strip
  of tape, two red eyes and a pair of wings. Packed together they lose the wings and become bricks of
  something larger; pressed into one they are the giant parcel, which has teeth.
    RndDuel.figures.parcel(R, o)     o: { x, y, z, a (radians: which way is up for it, 0 = up on the screen), turn, tip,
                                          u world units per voxel, loose (wings and eyes), flap 0 | 1, out (asleep), flash, fade, tint, clip }
    RndDuel.figures.bigParcel(R, o)  the same, one large box: o.jaw 0..1 how far the lid is open, o.out crosses for eyes
    RndDuel.figures.swarmShapes      the shapes the parcels can take: lists of { x, y, c } in parcel-sized steps
    RndDuel.figures.bones.swarm      what is left of them
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, F = (D.figures = D.figures || {});
  const KRAFT = [214, 154, 84], SIDE = [150, 100, 54], EDGE = [92, 60, 34], TAPE = [255, 240, 204], EYE = [255, 64, 34, 1], VOID = [8, 6, 6], WING = [190, 226, 246], FANG = [255, 250, 238], GUM = [150, 34, 24], INK = [44, 40, 62], PAPER = [236, 240, 248];
  const box = (x, y, z, face) => {
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    if (ax > 11 || ay > 8 || az > 8) return null;
    if (z === 8 && face) { const top = 2.4 + ax * 0.32, low = -1.4 + ax * 0.12; if (ax > 3 && ax < 9 && y < top && y > low) return face === 1 ? EYE : Math.abs((ax - 6) * 0.55) - Math.abs(y - 1.4) < 0.7 && Math.abs((ax - 6) * 0.55) - Math.abs(y - 1.4) > -0.9 ? VOID : KRAFT; }
    if (ax < 2.6) return TAPE;
    if (z === 8 && (ax === 11 || ay === 8)) return EDGE;
    return z === 8 || y === 8 ? KRAFT : SIDE;
  };
  const winged = (up) => (x, y, z) => {
    const c = box(x, y, z, 1); if (c) return c;
    if (Math.abs(z) > 1) return null;
    const ax = Math.abs(x), wx = ax - (up ? 10 : 15), wy = y - (up ? 15 : 7);
    return (wx * wx) / (up ? 22 : 40) + (wy * wy) / (up ? 52 : 12) <= 1 ? WING : null;
  };

  // ---- the giant one: 78 x 58 voxels, a lid that is a jaw ----
  const W = 39, H = 25, Z = 30;
  function body(dead) {
    return (x, y, z) => {
      const ax = Math.abs(x), az = Math.abs(z);
      if (ax > W || y > 12 || y < -H || az > Z) return null;
      if (ax < W - 3 && az < Z - 3 && y > -H + 4) return null;              // hollow
      if (y > 7 && z > Z - 3 && ax < W - 2 && y > 12 - Math.abs(((x + 80) % 10) - 5) * 1.2) return null;
      if (z >= Z - 2) {
        if (y > 7) return FANG;                                             // the lower teeth, cut in the edge
        const top = 1.5 + ax * 0.2, low = -8 + ax * 0.1;                     // eyes: large slits that slope toward the tape
        if (ax > 9 && ax < 29 && y < top && y > low) { if (dead) { const u = (ax - 19) * 0.52, v = y + 1.6; return Math.abs(Math.abs(u) - Math.abs(v)) < 1.25 ? VOID : KRAFT; } return ax > 10.5 && ax < 27.5 && y < top - 1.4 && y > low + 1.2 ? EYE : EDGE; }
        if (x > 12 && x < 33 && y > -21 && y < -12) return (y === -14 || y === -15 || y === -18) && x > 14 && x < 30 - ((y + 40) % 3) * 3 ? INK : PAPER;      // the address
      }
      if (ax < 5) return TAPE;
      if ((ax > W - 2 && z > Z - 2) || (y < -H + 2 && z > Z - 2)) return EDGE;
      return z > Z - 3 ? KRAFT : SIDE;
    };
  }
  // the lid turns on its back edge: z from 0 (hinge) to 2Z (front), its teeth hang from the front
  const lid = (x, y, z) => {
    const ax = Math.abs(x);
    if (ax > W + 1 || z < 0 || z > Z * 2 + 1) return null;
    if (y >= 0 && y <= 6) { if (ax < W - 2 && z > 3 && z < Z * 2 - 2 && y < 3) return y === 2 ? GUM : null; return ax < 5 ? TAPE : z > Z * 2 - 1 || ax > W - 1 ? (y > 4 ? EDGE : KRAFT) : y > 4 ? KRAFT : SIDE; }
    if (y < 0 && y > -8 && z > Z * 2 - 3 && ax < W - 1) return y > -8 + Math.abs(((x + 85) % 10) - 5) * 1.5 ? FANG : null;
    return null;
  };
  const P = {
    pack: cloud([-11, 11, -8, 8, -8, 8], (x, y, z) => box(x, y, z, 0)), dead: cloud([-11, 11, -8, 8, -8, 8], (x, y, z) => box(x, y, z, 2)),
    up: cloud([-17, 17, -8, 23, -8, 8], winged(true)), down: cloud([-22, 22, -8, 12, -8, 8], winged(false)),
    big: cloud([-W, W, -H, 12, -Z, Z], body(false)), bigDead: cloud([-W, W, -H, 12, -Z, Z], body(true)), lid: cloud([-W - 1, W + 1, -8, 6, 0, Z * 2 + 1], lid),
    flapHalf: cloud([0, 12, -1, 1, -8, 8], (x, y, z) => (Math.abs(y) < 1 ? (Math.abs(z) > 7 || x > 11 ? EDGE : KRAFT) : null))
  };
  F.swarmParts = P;
  const turned = (o, u) => M.chain(M.move(o.x, o.y, o.z || 0), M.rz(o.a || 0), M.scale(u, -u, u), M.ry(o.turn || 0), M.rx(o.tip || 0));
  F.parcel = function (R, o) { R.model(o.out ? P.dead : o.loose ? (o.flap ? P.down : P.up) : P.pack, turned(o, o.u || 2), o); };
  F.bigParcel = function (R, o) {
    const m = turned(o, o.u || 2);
    R.model(o.out ? P.bigDead : P.big, m, o);
    R.model(P.lid, M.chain(m, M.move(0, 13, -Z), M.rx(-(o.jaw || 0) * 0.75)), o);
  };

  // ---- shapes, drawn like pixels: one letter is one parcel, the first ones listed are the last to be missed ----
  const COLOUR = { Y: [1.25, 1.12, 0.5], B: [0.3, 0.32, 0.42], T: [0.62, 0.5, 0.5], H: [1.2, 0.98, 0.56], E: [1.7, 0.42, 0.3], W: [1.12, 1.5, 2.5], S: [1.6, 0.62, 0.28], L: [0.34, 0.34, 0.42] };
  const draw = (rows, order) => { const out = []; for (const want of order) rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === want) out.push({ x: i - (r.length - 1) / 2, y: (rows.length - 1) / 2 - j, c: want, tint: COLOUR[want] }); }); return out; };
  F.swarmShapes = {
    // a wasp seen from the side: it looks along +x, the tail curls forward under it
    wasp: draw([
      "..WWW......",
      ".WWWW...L..",
      "....TT.HH..",
      ".YB.TTTHEH.",
      "YBYBTT.HH..",
      "BYBY.L.....",
      ".BYBSS....."], "SEHTYWBL"),
    colour: COLOUR
  };

  (F.bones = F.bones || {}).swarm = {
    top: 103, epitaph: "RETURN TO SENDER",
    draw(R, m, k, o) {
      const q = (i) => ({ fade: 1 - Math.max(0, Math.min(1, k * 4 - i * 0.5)), clip: o && o.clip }), v = 2;
      const at = (part, x, y, z, a, i, turn, s) => R.model(P[part], M.chain(m, M.move(x, y, z), M.scale((s || 1) * v), M.rz(a), M.ry(turn == null ? 0.3 : turn)), q(i));
      const big = M.chain(m, M.move(0, 55, 0), M.scale(2.2), M.ry(0.26), M.rx(0.12)); R.model(P.bigDead, big, q(0)); R.model(P.lid, M.chain(big, M.move(0, 13, -30)), q(0));
      at("dead", 128, 17, 12, 0.02, 2, 0.5); at("dead", 170, 18, -16, -0.06, 3, -0.3); at("dead", 146, 51, -4, 0.22, 3, 0.2); at("pack", 222, 17, 6, 0.04, 4, 0.7); at("dead", 268, 17, -8, 1.52, 5, 0.2);
      at("dead", -122, 17, 16, -0.05, 4, -0.2);
    }
  };
})();
