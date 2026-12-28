/*
  The knight as a jointed figure: the same armour as the one on the home page
  (js/knight.js), cut into parts that move, for the ASCII renderer.

    RndDuel.figures.knight(R, o)
    o: { x, y        feet, world units (y down)
         ang         angle of the surface he stands on (0 = floor)
         facing      1 or -1
         turn        optional 0..1: how far he has turned toward the viewer
         u           world units per voxel (he is 75 voxels tall, plume included)
         pose        idle | run | air | climb | ledge | fallen | plant | hang
         t, walk     seconds; phase of the stride (1 = a full cycle)
         vy          -1..1, rising or falling (air)
         aim         where he looks, in his own frame: 0 ahead, PI/2 up
         swing       { k: 0..1, n: 0|1|2, aim } | null     n: which cut
         guard       0..1 shield raised, guardAim
         bow         { draw: 0..1 } | null
         crouch      0..1 knees bent (idle: about to jump; plant: just landed), bowed: how low his head is
         yaw         how he is turned, only for plant
         sword, arrow, shield   other models in their place
         flash, fade, reach (length of the blade, 1 = as forged), tint, crown, wind }
  hang: he dangles from his own sword, by one hand. Everything hangs from THAT HAND, so x, y are the hand and not the
  feet; the sword is ahead of him or above, the body and the head on the other side.
         limbs       where every part is: see LIMP. What is missing hangs still. tableau.js works them out from his weight
    RndDuel.figures.parts / morph        a pose taken to pieces, and the way from one pose to another
  Returns { hand, tip, shield, string }: points in the world, for effects.
  Frame used inside: x forward, y up, z toward the viewer, in voxels.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii;
  const F = (D.figures = D.figures || {});

  const STEEL = [150, 150, 172], LITE = [214, 213, 230], DARK = [80, 79, 98], MAIL = [58, 57, 74], VOID = [5, 5, 7],
    IVORY = [244, 240, 230], AMBER = [232, 184, 96], BRASS = [190, 146, 74], CAPE = [112, 76, 84], HEM = [186, 142, 74], LEATHER = [120, 88, 62];
  const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const ell = (x, y, z, a, b, c, rx, ry, rz) => { x = (x - a) / rx; y = (y - b) / ry; z = (z - c) / rz; return x * x + y * y + z * z <= 1; };

  // ---- parts, each around its own joint ----------------------------------------
  function helm(x, y, z) {                                   // joint: the neck
    y += 45;
    const ax = Math.abs(x);
    if (y >= 46 && y <= 67) {
      if (ell(ax, y, z, 8.8, 57, 0, 1.8, 2.5, 2.5)) return BRASS;
      const low = y < 52 ? (52 - y) * 0.25 : 0;
      if (ell(x, Math.max(y, 55), z - low, 0, 55, 0, 8.7, 11, 9.2)) {
        if (z >= 4) {
          const eye = y >= 55 && ax <= 6.5 && y <= 57 + ax * 0.25, slit = y < 56 && ax <= 1.2 + (52 - y) * 0.12;
          if (eye && z <= 7 && z >= 6 && ax >= 1.5 && ax <= 6) return [255, 190, 80, 1];
          if (eye || slit) return z >= 6 ? null : VOID;
          if ((y >= 54 && ax <= 7.5 && y <= 58.4 + ax * 0.25) || (y < 56 && ax <= 2.4 + (52 - y) * 0.12)) return BRASS;
        }
        if (ax <= 1 && z > 0 && y > 58) return AMBER;
        return y > 60 ? STEEL : LITE;
      }
    }
    const cr = Math.sqrt((y - 57) * (y - 57) + z * z), a = Math.atan2(y - 57, -z);
    if (ax <= 2 && cr > 7 && a > -0.7 && a < 1.95) {
      const len = 14.5 + 3.4 * Math.cos(a * 1.1) + (hash(0, Math.round(a * 9), 1) - 0.5) * 1.5;
      if (cr <= len) return cr > len - 3.2 ? IVORY : AMBER;
    }
    return null;
  }
  function chest(x, y, z) {                                  // joint: the waist
    y += 29;
    const ax = Math.abs(x);
    for (let i = 0; i < 3; i++) if (y >= 41 - i * 3 && ell(ax, y, z, 13.5 + i * 0.5, 41 - i * 3, 0, 5.8 - i * 0.5, 5.4, 6.8 - i * 0.5)) return y === 41 - i * 3 ? (i ? DARK : BRASS) : i ? STEEL : LITE;
    if (y >= 43 && y <= 46 && x * x / 64 + z * z / 56 <= 1) return y === 46 ? BRASS : DARK;
    if (y >= 29 && y <= 44) {
      const hw = 9 + (y - 29) * 0.2 - (y > 41 ? (y - 41) * 1.2 : 0), dp = 6 + Math.sin(((y - 29) / 15) * 3.1) * 1.8;
      if (x * x / (hw * hw) + z * z / (dp * dp) <= 1) {
        if (y <= 31) return z > 0 && ax <= 2 ? AMBER : LEATHER;
        if (z > 0 && ax < 1) return LITE;
        return z > 0 && Math.abs(ax - (y - 31) * 0.55) < 0.7 ? DARK : STEEL;
      }
      if (z > 0 && ax < 1 && z <= dp + 1 && y > 32 && y < 42) return LITE;
    }
    return null;
  }
  // when an arm is raised its shoulder plate goes with it: the trunk without the one at x > 0, and that plate alone
  const plate = (x, y, z) => { for (let i = 0; i < 3; i++) if (y >= -i * 3 && ell(x, y, z, 0, -i * 3, 0, 5.8 - i * 0.5, 5.4, 6.8 - i * 0.5)) return y === -i * 3 ? (i ? DARK : BRASS) : i ? STEEL : LITE; return null; };
  function trunk(x, y, z) { const Y = y + 29; for (let i = 0; i < 3; i++) if (x > 0 && Y >= 41 - i * 3 && ell(x, Y, z, 13.5 + i * 0.5, 41 - i * 3, 0, 5.8 - i * 0.5, 5.4, 6.8 - i * 0.5) && !(x * x / 90 + z * z / 56 <= 1)) return null; return chest(x, y, z); }
  function skirt(x, y, z) {                                  // joint: the waist
    y += 29;
    if (y < 19 || y > 29) return null;
    const f = 9.2 + (29 - y) * 0.28;
    if (x * x / (f * f) + z * z / 49 <= 1) return (y - 20) % 3 === 0 ? DARK : STEEL;
    return null;
  }
  const bone = (len, r0, r1) => (x, y, z) => {               // a limb hanging down from its joint
    if (y > r0 || y < -len - r1) return false;
    const k = Math.min(1, Math.max(0, -y / len)), r = r0 + (r1 - r0) * k, dy = y + len * k;
    return x * x + dy * dy + z * z <= r * r;
  };
  const upArm = bone(11, 3.1, 2.8), foreArm = bone(12, 3, 3), thighB = bone(13, 3.9, 3.5), shinB = bone(11, 3.5, 2.9);
  const P = {
    helm: cloud([-11, 11, -1, 31, -20, 13], helm),
    chest: cloud([-20, 20, 0, 18, -9, 10], chest),
    trunk: cloud([-20, 20, 0, 18, -9, 10], trunk),
    pauldron: cloud([-7, 7, -9, 7, -8, 8], plate),
    skirt: cloud([-13, 13, -10, 0, -8, 8], skirt),
    upArm: cloud([-5, 5, -16, 4, -5, 5], (x, y, z) => ell(x, y, z, 0, -11, 0, 3.7, 3.5, 3.7) ? (Math.abs(x) < 1.4 ? BRASS : LITE) : upArm(x, y, z) ? MAIL : null),
    foreArm: cloud([-5, 5, -17, 4, -5, 5], (x, y, z) => ell(x, y, z, 0, -13, 0, 3.1, 3, 3.1) ? DARK : foreArm(x, y, z) ? (y < -7 && y > -10 ? BRASS : STEEL) : null),
    thigh: cloud([-5, 5, -18, 4, -5, 6], (x, y, z) => ell(x, y, z, 0, -13, 1, 3.9, 3.3, 4.2) ? LITE : thighB(x, y, z) ? MAIL : null),
    shin: cloud([-5, 5, -14, 4, -5, 5], (x, y, z) => shinB(x, y, z) ? (Math.abs(x) < 1 && z > 0 ? LITE : STEEL) : null),
    boot: cloud([-5, 5, -4, 3, -6, 10], (x, y, z) => ell(x, Math.max(y, -3), z, 0, -3, 2, 3.9, 4.6, 6.8) ? (y === -4 ? DARK : z > 5 && y > -2 ? LITE : STEEL) : null),
    sword: cloud([-7, 7, -9, 42, -2, 2], (x, y, z) => {      // joint: the grip, blade along +y
      const ax = Math.abs(x), az = Math.abs(z);
      if (y >= 3 && y <= 4 && ax <= 6 && az <= 1) return ax >= 5 ? AMBER : BRASS;
      if (y < 3 && y >= -5 && ax + az <= 1.6) return LEATHER;
      if (y < -5 && ax + az <= 2.4) return AMBER;
      if (y > 4 && az <= (ax < 1 ? 1 : 0.5) && ax <= Math.min(2.4, (42 - y) * 0.45)) return ax < 1 ? (y < 30 ? AMBER : LITE) : IVORY;
      return null;
    }),
    shield: cloud([-11, 11, -19, 13, -4, 3], (x, y, z) => {  // joint: its centre, face toward +z
      const w = y > 0 ? 10 : 10 * Math.sqrt(Math.max(0, 1 - (y * y) / 340)), zs = 1 - Math.round(x * x * 0.035);
      if (y > 12 || y < -18 || Math.abs(x) > w || (z !== zs && z !== zs - 1)) return null;
      if (Math.abs(x) > w - 1.8 || y >= 11) return BRASS;
      if (Math.abs(x) + Math.abs(y - 1) <= 4.5) return AMBER;
      return (x < 0) === (y > 1) ? DARK : IVORY;
    }),
    bow: cloud([-9, 14, -24, 24, -1, 1], (x, y, z) => {      // joint: the grip, arrow along +x
      const r = Math.hypot(x + 12, y), a = Math.abs(Math.atan2(y, x + 12));
      if (a < 1.12 && Math.abs(r - 20) < (a < 0.2 ? 1.9 : 1.3)) return a > 1.0 || a < 0.2 ? BRASS : LEATHER;
      return null;
    }),
    arrow: cloud([-16, 18, -3, 3, -1, 1], (x, y, z) => {     // joint: its middle, flying along +x
      const ay = Math.abs(y);
      if (x > 12) return ay <= (18 - x) * 0.5 ? AMBER : null;
      if (x < -10 && ay === Math.round((-10 - x) * 0.5) && z === 0) return IVORY;
      return ay + Math.abs(z) <= 0.5 ? IVORY : null;
    }),
    crown: cloud([-10, 10, 20, 32, -10, 10], (x, y, z) => {  // three turnips, worn with great dignity
      for (let i = -1; i <= 1; i++) {
        if (ell(x, y, z, i * 6, 24, 1, 3.2, 3, 3.2)) return [236, 214, 232];
        if (y > 26 && y < 31 && Math.abs(x - i * 6 - (y - 26) * (((x + y) & 1) ? 0.5 : -0.5)) < 1 && Math.abs(z - 1) < 1) return [120, 210, 130];
      }
      return null;
    })
  };
  // for the arm he hangs by: plates where the others have mail, or it would be lost against the black, and a closed fist
  P.armUp = cloud([-5, 5, -16, 4, -5, 5], (x, y, z) => ell(x, y, z, 0, -11, 0, 3.7, 3.5, 3.7) ? (Math.abs(x) < 1.4 ? BRASS : LITE) : upArm(x, y, z) ? (y === -5 || y === -1 ? DARK : STEEL) : null);
  P.fist = cloud([-5, 5, -4, 4, -5, 5], (x, y, z) => ell(x, y, z, 0, 0, 0, 4.6, 3.9, 4.4) ? (Math.abs(y) === 1 && z > 1 && x < 2 ? DARK : LITE) : null);
  // the cape: five bands, each hanging from the one above
  const CB = 9;
  P.cape = Array.from({ length: 5 }, (_, n) => cloud([-19, 19, -CB, 0, -2, 9], (x, y, z) => {
    const Y = n * CB - y, w = 11 + Y * 0.14, ax = Math.abs(x);
    if (ax > w) return null;
    const zz = Math.sin(x * 0.75) * 1.1 + x * x * 0.018;
    if (z > zz + 1 || z < zz - 0.6) return null;
    if (n > 2 && hash(Math.floor(x / 2), Math.floor(Y / 3), 5) < (Y - 30) * 0.05) return null;
    return ax > w - 1.4 || (n === 4 && y < -6) ? HEM : CAPE;
  }));
  // the same without its bright hem, for when it hangs behind him: a line of gold there looks like one more leg
  P.plain = P.cape.map((c) => D.ascii.recolour(c, (d) => { for (let i = 0; i < d.length; i += 10) { const k = d[i + 6] / d[i + 7]; if (k > 1.2 && d[i + 7] / d[i + 8] > 1.5) { const l = d[i + 6] / HEM[0]; for (let c = 0; c < 3; c++) d[i + 6 + c] = CAPE[c] * l; } } }));
  // the light left by a cut: a crescent whose bright edge is at angle 0
  P.slash = cloud([-46, 60, -60, 14, 0, 0], (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    if (a > 0.02 || a < -2.3) return null;
    const k = -a / 2.3, w = 13 * (1 - k) + 1.2;
    if (r > 58 || r < 58 - w) return null;
    return r > 57 - w * 0.35 ? [255, 250, 236, 1] : [232, 184, 96, 1];
  });

  // ---- joints ------------------------------------------------------------------------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k) => [a[0] + b[0] * (k == null ? 1 : k), a[1] + b[1] * (k == null ? 1 : k), a[2] + b[2] * (k == null ? 1 : k)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]) || 1e-6;
  const unit = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, out = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

  // a part that hangs along -y, laid from p toward q, its front turned toward f
  function along(p, q, f) {
    const y = unit(sub(p, q)); let z = add(f, y, -dot(f, y)); z = unit(z);
    return M.basis(cross(y, z), y, z, p);
  }
  // two bones of length a and b from p to q, bending toward pole
  function reach(p, q, a, b, pole) {
    const d = sub(q, p), l = clamp(len(d), Math.abs(a - b) + 0.5, a + b - 0.05), n = unit(d);
    const h = (a * a - b * b + l * l) / (2 * l), s = Math.sqrt(Math.max(0, a * a - h * h));
    const v = unit(add(pole, n, -dot(pole, n)));
    return { mid: add(add(p, n, h), v, s), end: add(p, n, l), bend: v };
  }
  function limb(R, root, first, second, p, q, a, b, pole, front, o) {
    const j = reach(p, q, a, b, pole);
    R.model(first, M.mul(root, along(p, j.mid, front || pole)), o);
    R.model(second, M.mul(root, along(j.mid, j.end, front || pole)), o);
    return j;
  }

  const YAW = 0.86;                                          // three quarters, looking ahead

  // ---- hanging by one hand ---------------------------------------------------------------
  // Built from the hand downward, because everything hangs from it. An angle is a turn in the picture: 0 = straight down
  // (trunk and helm: upright), > 0 = the lower end goes toward the sword. A flex is a bend of the joint itself, forward for
  // the hip and the elbow, backward for the knee, whichever way he is turned.
  // LIMP is how a body hangs from one arm when nothing moves: the shoulder pulled up under the hand, the trunk tilted because
  // the weight wants to be below that shoulder, the helm and the other arm falling away from it, the legs loose, one knee bent.
  const LIMP = {
    arm: 0.15, reach: 1, trunk: 0.48, yaw: 0.6, head: 0.17, headYaw: -0.1, nod: 0.08, hips: 0.1, hipsYaw: 0.1,
    near: 0.24, nearLow: 0.08, nearFlex: 0.6, nearKnee: 1.05, far: -0.05, farLow: -0.1, farFlex: 0.06, farKnee: 0.22, toe: 0.85,
    free: -0.22, freeLow: -0.1, freeFlex: 0.1, freeElbow: 0.3, both: 0, cape: [0.24, 0.05, -0.02, -0.03, -0.03], blade: Math.PI / 2
  };
  const LONG = 1.25, A = 11 * LONG, B = 12.5 * LONG;         // the arm that carries him is stretched
  const facing = (y) => [Math.sin(y), 0, Math.cos(y)];
  // l further on from p: a bone that hangs, bent forward by flex, then swung by a in the picture
  function to(p, a, front, flex, l) { const c = Math.cos(flex), n = Math.sin(flex), x = front[0] * n, ca = Math.cos(a), sa = Math.sin(a); return add(p, [x * ca + c * sa, x * sa - c * ca, front[2] * n], l); }
  function hanging(R, o) {
    const u = o.u || 1.7, f = o.facing < 0 ? -1 : 1, h = Object.assign({}, LIMP, o.limbs), opt = { flash: o.flash || 0, fade: o.fade || 0, tint: o.tint, clip: o.clip };
    const root = M.chain(M.move(o.x, o.y, o.z || 0), M.rz(o.ang || 0), M.scale(f * u, -u, u)), put = (m, part, q) => R.model(part, M.mul(root, m), q || opt);
    // the wide parts are a little darker than the limbs in front of them, so that arms and legs read apart
    const T = o.tint || [1, 1, 1], shade = (k) => Object.assign({}, opt, { tint: [T[0] * k, T[1] * k, T[2] * k] });

    const front = facing(h.yaw), sh = to([0, 0, 0], h.arm, front, 0, (A + B) * h.reach), hold = M.rz(h.blade - Math.PI / 2);
    const body = M.chain(M.move(sh[0], sh[1], sh[2]), M.rz(h.trunk), M.ry(h.yaw), M.move(-12.5, -14, 0));
    put(body, P.trunk, shade(0.68));
    const headM = M.chain(body, M.move(-1.5, 17, 0), M.rz(h.head), M.ry(h.headYaw), M.rx(h.nod));
    put(headM, P.helm); if (o.crown) put(headM, P.crown);

    // hips and legs follow their own weight, not the trunk
    const w = M.at(body, 0, 0, 0), hipYaw = h.yaw + h.hipsYaw, ahead = facing(hipYaw), hips = M.chain(M.move(w[0], w[1], w[2]), M.rz(h.hips), M.ry(hipYaw));
    put(hips, P.skirt, shade(0.8));
    const face = (p, q) => { const d = unit(sub(q, p)), n = add(ahead, d, -dot(ahead, d)); return len(n) < 0.05 ? [0, 1, 0] : unit(n); };
    const leg = (x, a, b, flex, knee) => {
      const p = M.at(hips, x, -2, 0), k = to(p, a, ahead, flex, 13), e = to(k, b, ahead, flex - knee, 11), t = to(e, b, ahead, flex - knee, 1);
      put(along(p, k, face(p, k)), P.thigh); put(along(k, e, face(k, e)), P.shin); put(M.mul(along(e, t, face(e, t)), M.rx(h.toe)), P.boot);
    };
    leg(5.2, h.near, h.nearLow, h.nearFlex, h.nearKnee); leg(-5.2, h.far, h.farLow, h.farFlex, h.farKnee);

    // the other arm hangs loose; both: 1..0, that hand on the hilt too, just below the first
    const s2 = M.at(body, -13, 11, 1), e2 = to(s2, h.free, front, h.freeFlex, 11), h2 = to(e2, h.freeLow, front, h.freeFlex + h.freeElbow, 12.5);
    if (h.both > 0.01) {
      const at = M.at(hold, 0, -3, 0), j = reach(s2, mix(h2, at, ease(h.both)), 11, 12.5, mix(sub(e2, mix(s2, h2, 0.5)), [-0.6, -0.8, 0.5], h.both));
      put(along(s2, j.mid, front), P.upArm); put(along(j.mid, j.end, front), P.foreArm);
    } else { put(along(s2, e2, front), P.upArm); put(along(e2, h2, front), P.foreArm); }
    // the arm that carries him, its shoulder plate pulled up with it
    const j = reach(sh, [0, 0, 0], A, B, [-0.9, -0.2, 0.4]), up = unit(sub(j.mid, sh));
    put(M.mul(along(sh, j.mid, front), M.scale(1, LONG, 1)), P.armUp); put(M.mul(along(j.mid, j.end, front), M.scale(1, LONG, 1)), P.foreArm);
    put(along(add(sh, up, 1), sh, front), P.pauldron);
    put(hold, P.fist); put(M.mul(hold, M.move(0, 4.5, 0)), o.sword || P.sword);      // he holds it by the end of the hilt

    // the cape falls from the lower shoulder, in the shade
    let p = M.at(body, -9, 15, -8); const dim = shade(0.75);
    for (let i = 0; i < 5; i++) {
      const m = M.chain(M.move(p[0], p[1], p[2]), M.rz(h.cape[i]), M.ry(h.yaw), M.scale(0.6, 1, 1));
      put(m, P.plain[i], dim); p = M.at(m, 0, -CB, 0);
    }
    return { hand: M.at(root, 0, 0, 0) };
  }
  F.LIMP = LIMP;

  // ---- from one pose to another ----------------------------------------------------------
  // parts(draw, swords): what a figure is made of, whatever its pose: part -> [mesh, matrix, options] for each time it is used.
  // morph(R, a, b, k, dx, dy): the pose between two of them, part by part; the first one moved by dx, dy
  const SAME = new Map([[P.trunk, P.chest], [P.armUp, P.upArm]]); P.plain.forEach((m, i) => SAME.set(m, P.cape[i]));
  F.parts = function (draw, swords) {
    const got = new Map();
    draw({ model(mesh, m, q) { const k = swords.includes(mesh) ? "sword" : SAME.get(mesh) || mesh; if (!got.has(k)) got.set(k, []); got.get(k).push([mesh, m, q]); } });
    return got;
  };
  const axis = (m, i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]];
  function halfway(a, b, k, dx, dy) {
    const la = [0, 1, 2].map((i) => len(axis(a, i))), lb = [0, 1, 2].map((i) => len(axis(b, i))), ya = unit(axis(a, 1)), za = unit(axis(a, 2));
    const y = unit(mix(ya, unit(axis(b, 1)), k)); let z = mix(za, unit(axis(b, 2)), k); z = unit(add(z, y, -dot(z, y)));
    const x = cross(y, z), hand = dot(cross(ya, za), axis(a, 0)) < 0 ? -1 : 1, l = (i) => lerp(la[i], lb[i], k);
    return M.basis([x[0] * l(0) * hand, x[1] * l(0) * hand, x[2] * l(0) * hand], [y[0] * l(1), y[1] * l(1), y[2] * l(1)], [z[0] * l(2), z[1] * l(2), z[2] * l(2)], mix([a[12] + dx, a[13] + dy, a[14]], [b[12], b[13], b[14]], k));
  }
  F.morph = function (R, a, b, k, dx, dy) {
    const W = [1, 1, 1], tint = (p, q) => Object.assign({}, q, { tint: mix(p.tint || W, q.tint || W, k) });
    for (const [key, to] of b) { const from = a.get(key) || []; to.forEach((q, i) => { if (from[i]) R.model(q[0], halfway(from[i][1], q[1], k, dx || 0, dy || 0), tint(from[i][2], q[2])); else if (k > 0.5) R.model(q[0], q[1], q[2]); }); }
    for (const [key, from] of a) from.slice((b.get(key) || []).length).forEach((q) => { if (k < 0.5) R.model(q[0], M.mul(M.move(dx || 0, dy || 0, 0), q[1]), q[2]); });
  };

  F.knight = function (R, o) {
    if (o.pose === "hang") return hanging(R, o);
    const u = o.u || 1.7, t = o.t || 0, pose = o.pose || "idle", f = o.facing < 0 ? -1 : 1;
    const opt = { flash: o.flash || 0, fade: o.fade || 0, tint: o.tint, clip: o.clip };
    let root = M.chain(M.move(o.x, o.y, o.z || 0), M.rz(o.ang || 0), M.scale(f * u, -u, u));
    if (pose === "fallen") root = M.chain(root, M.move(-24, 7, 0), M.rz(1.5), M.move(0, -6, 0));

    // ---- the body
    let hip = 27, lean = 0, yaw = YAW, twist = 0, nod = 0, sway = 0, footF, footB;
    const ph = (o.walk || 0) * Math.PI * 2, sw = o.swing;
    const step = (p) => {                                    // a foot through one stride: planted, then lifted
      p = ((p % 1) + 1) % 1;
      return p < 0.5 ? [lerp(15, -15, p / 0.5), 0] : [lerp(-15, 15, ease((p - 0.5) / 0.5)), 9 * Math.sin((p - 0.5) * 2 * Math.PI)];
    };
    const near = [-2.4, 0, 4.9], far = [2.4, 0, -4.9], low = o.crouch || 0;
    if (pose === "run") {
      const a = step(o.walk || 0), b = step((o.walk || 0) + 0.5);
      hip = 25.6 + Math.abs(Math.sin(ph)) * 1.6; lean = 0.2;
      footF = [near[0] + a[0], a[1], near[2]]; footB = [far[0] + b[0], b[1], far[2]];
      twist = Math.sin(ph) * 0.16; sway = 1;
    } else if (pose === "air") {
      const v = o.vy || 0;
      hip = 28; lean = 0.1 + v * 0.06;
      footF = [near[0] + 9, 9 - v * 5, near[2]]; footB = [far[0] - 11, 5 + v * 4, far[2]];
    } else if (pose === "climb") {
      yaw = Math.PI - 0.25; const s = Math.sin(ph);
      footF = [4.6, 5 + s * 5, 1]; footB = [-4.6, 5 - s * 5, 1];
    } else if (pose === "ledge") {
      yaw = Math.PI - 0.75; footF = [2, 1, 3]; footB = [-3, 3, -3]; hip = 27;
    } else if (pose === "plant") {
      yaw = o.yaw == null ? 0.42 : o.yaw; footF = [-5.4 * Math.cos(yaw), 0, 5.4 * Math.sin(yaw)]; footB = [5.4 * Math.cos(yaw), 0, -5.4 * Math.sin(yaw)];
      hip = 27 + Math.sin(t * 1.6) * 0.25 * (1 - low);
      // he landed on his feet: the knees give, one leg slides back
      hip -= 14 * low; lean = 0.34 * low; footF = add(footF, facing(yaw), 7 * low); footB = add(footB, [Math.sin(yaw) * -13 * low, 3 * low, Math.cos(yaw) * -13 * low]);
    } else if (pose === "fallen") {
      footF = [near[0] + 8, 4, near[2]]; footB = [far[0] + 1, 0, far[2]]; nod = -0.25;
    } else {
      hip = 26.6 + Math.sin(t * 2.1) * 0.35;
      footF = [near[0] - 6, 0, near[2]]; footB = [far[0] + 6, 0, far[2]];
      if (low) { hip -= 9.5 * low; lean += 0.42 * low; nod += 0.35 * low; footF[0] -= 3 * low; footB[0] += 2 * low; }      // about to jump
    }
    if (o.guard > 0.05 && pose !== "climb") { hip -= 1.6 * o.guard; if (pose === "idle") { footF[0] -= 2 * o.guard; footB[0] += 3 * o.guard; } }

    // ---- the cut in progress
    const aim = clamp(o.aim || 0, -1.5, 1.9);
    let sA = null, hA = 0, hR = 16, cut = null;
    if (sw) {
      const k = sw.k, a0 = clamp(sw.aim, -1.4, 1.9);
      if (sw.n === 2) {                                      // thrust
        const e = k < 0.22 ? -out(k / 0.22) * 0.5 : k < 0.45 ? lerp(-0.5, 1, out((k - 0.22) / 0.23)) : lerp(1, 0.55, (k - 0.45) / 0.55);
        sA = a0; hA = a0; hR = 12 + 10 * e; lean += 0.22 * Math.max(0, e); twist = 0.55 * e;
        footB[0] += 8 * Math.max(0, e); footF[0] -= 5 * Math.max(0, e);
        cut = { thrust: true, k: clamp((k - 0.22) / 0.5, 0, 1) };
      } else {
        const dir = sw.n === 1 ? 1 : -1, from = a0 - dir * 2.15, to = a0 + dir * 1.15;
        const e = k < 0.16 ? 0 : k < 0.52 ? out((k - 0.16) / 0.36) : 1;
        sA = lerp(from, to, e) + (k > 0.52 ? dir * (k - 0.52) * 0.35 : 0); hA = sA - dir * 0.5; hR = 17;
        twist = lerp(-0.45, 0.5, e); lean += 0.12 * e;
        cut = { a: sA, dir, k: clamp((k - 0.16) / 0.6, 0, 1), on: k > 0.16 && k < 0.8 };
      }
    }
    const body = M.chain(M.move(0, hip + 2, 0), M.rz(-lean), M.ry(yaw + twist));
    const legs = M.chain(M.move(0, hip + 2, 0), M.rz(-lean * 0.4), M.ry(yaw + twist * 0.3));
    const put = (m, part) => R.model(part, M.mul(root, m), opt);
    put(body, P.chest); put(legs, P.skirt);
    const look = clamp(aim * 0.55 + nod, -0.6, 0.75) - (o.bowed || 0);        // the helm follows the eyes
    const headM = M.chain(body, M.move(0, 17, 0), M.ry(-(twist + (pose === "climb" ? 0 : 0)) * 0.8 - (pose === "plant" ? 0 : 0.12)), M.rx(-look));
    put(headM, P.helm);
    if (o.crown) put(headM, P.crown);

    // ---- the cape, a chain that lags behind
    if (P.cape) {
      const w = o.wind || 0, back = pose === "climb" ? 0.1 : 0.16;
      let m = M.chain(body, M.move(0, 15, -8));
      for (let i = 0; i < 5; i++) {
        const flap = Math.sin(t * (sway ? 11 : 2.4) - i * 0.9) * (sway ? 0.10 : 0.035) * (i + 1) * 0.6;
        m = M.mul(m, M.rx(i === 0 ? back + w * 0.55 : w * 0.24 + flap - (i > 2 ? 0.04 : 0)));
        put(m, P.cape[i]);
        m = M.mul(m, M.move(0, -CB, 0));
      }
    }

    // ---- legs
    const hipN = M.at(legs, -5.2, -2, 0), hipF = M.at(legs, 5.2, -2, 0), ahead = pose === "climb" ? [0, 0, -1] : pose === "plant" ? [Math.sin(yaw), 0, Math.cos(yaw)] : [0.94, 0, 0.34];
    const leg = (h, foot, lift) => {
      const ankle = [foot[0], foot[1] + 4, foot[2]];
      const j = limb(R, root, P.thigh, P.shin, h, ankle, 13, 11, add(ahead, [0, 0.25, 0]), ahead, opt);
      const tilt = lift ? clamp(foot[1] / 9, 0, 1) * 0.5 : 0;
      R.model(P.boot, M.chain(root, M.basis(cross([0, 1, 0], ahead), [0, 1, 0], ahead, j.end), M.rx(tilt)), opt);
    };
    leg(hipF, footB, pose !== "climb"); leg(hipN, footF, pose !== "climb");

    // ---- arms, sword, shield, bow
    const shN = M.at(body, -13, 11, 1), shF = M.at(body, 13, 11, 1), v = [0, 0, 1];
    const blade = o.reach || 1, swordAt = (h, a, tilt) => {                        // blade in the picture plane, at angle a
      const y = unit([Math.cos(a), Math.sin(a), tilt || 0]), z = unit(add(v, y, -dot(v, y)));
      return M.chain(M.basis(cross(y, z), y, z, h), M.scale(1, blade, 1));
    };
    const drop = [-0.5, -0.8, 0.3], swordM = o.sword || P.sword, shieldM = o.shield || P.shield;
    let info = { hand: null };
    if (pose === "climb") {
      const s = Math.sin(ph) * 5;
      limb(R, root, P.upArm, P.foreArm, shN, [6, hip + 27 + s, -5], 11, 12.5, [0.6, -0.8, 0], null, opt);
      limb(R, root, P.upArm, P.foreArm, shF, [-6, hip + 27 - s, -5], 11, 12.5, [-0.6, -0.8, 0], null, opt);
      put(M.chain(body, M.move(0, 6, -11), M.ry(Math.PI)), shieldM);
      put(M.chain(body, M.move(7, 15, -9), M.rz(2.6)), swordM);
    } else if (pose === "ledge") {
      limb(R, root, P.upArm, P.foreArm, shN, [9, 57, 4], 11, 12.5, [0, -1, 0], null, opt);
      limb(R, root, P.upArm, P.foreArm, shF, [9, 57, -6], 11, 12.5, [0, -1, 0], null, opt);
      put(M.chain(body, M.move(0, 6, -11), M.ry(Math.PI)), shieldM);
    } else if (pose === "plant") {                           // the sword stays where it is when the knees give
      const F2 = ahead, h = [F2[0] * 11, 32.5 + Math.sin(t * 1.6) * 0.25 * (1 - low), F2[2] * 11];
      limb(R, root, P.upArm, P.foreArm, shN, add(h, [-1, 1, 0]), 11, 12.5, [-0.9, -0.5, 0.4], null, opt);
      limb(R, root, P.upArm, P.foreArm, shF, add(h, [1, 3, 0]), 11, 12.5, [0.9, -0.5, 0.4], null, opt);
      R.model(swordM, M.mul(root, M.chain(M.move(h[0], h[1] - 2, h[2]), M.ry(yaw), M.scale(1, -1, 1))), opt);
    } else if (pose === "fallen") {
      limb(R, root, P.upArm, P.foreArm, shN, add(shN, [6, -20, 4]), 11, 12.5, drop, null, opt);
      limb(R, root, P.upArm, P.foreArm, shF, add(shF, [-9, -14, 0]), 11, 12.5, drop, null, opt);
    } else if (o.bow) {
      const d = [Math.cos(aim), Math.sin(aim), 0], pull = o.bow.draw;
      const hold = add(add(shF, d, 21), [0, 0, 11]), nock = add(hold, d, -lerp(9, 23, pull));
      limb(R, root, P.upArm, P.foreArm, shF, hold, 11, 12.5, [0, -1, 0], null, opt);
      limb(R, root, P.upArm, P.foreArm, shN, nock, 11, 12.5, [-0.7, 0.35, 0.3], null, opt);
      const b = M.chain(M.move(hold[0], hold[1], hold[2]), M.rz(aim));
      R.model(P.bow, M.mul(root, b), opt);
      R.model(o.arrow || P.arrow, M.chain(root, M.move(nock[0], nock[1], nock[2]), M.rz(aim), M.move(16, 0, 0)), opt);
      const tip = (s) => M.at(M.mul(root, b), -3.5, s * 18, 0), n = M.at(root, nock[0], nock[1], nock[2]), str = [];
      for (const s of [-1, 1]) { const e = tip(s); for (let i = 0; i <= 16; i++) { const p = mix(e, n, i / 16); str.push(p[0], p[1], p[2], 0, 0, 1, 170, 168, 160, 0); } }
      info.string = str;
      put(M.chain(body, M.move(0, 6, -11), M.ry(Math.PI)), shieldM);
      info.hand = M.at(root, hold[0], hold[1], hold[2]);
    } else {
      // the sword arm
      let h, a;
      if (sw) { h = add(shN, [Math.cos(hA) * hR, Math.sin(hA) * hR, 3]); a = sA; }
      else if (pose === "air") { h = add(shN, [4, -4, 5]); a = 2.35; }
      else if (pose === "run") { h = add(shN, [2 + Math.sin(ph) * 3, -13, 4]); a = 2.55 + Math.sin(ph) * 0.12; }
      else { h = add(shN, [10, -9, 4]); a = 1.12 + Math.sin(t * 2.1) * 0.03; }
      const j = limb(R, root, P.upArm, P.foreArm, shN, h, 11, 12.5, sw ? [-0.6, -0.7, 0.5] : drop, null, opt);
      const hand = j.end, sm = swordAt(hand, a, 0.06);
      R.model(swordM, M.mul(root, sm), opt);
      info.tip = M.at(M.mul(root, sm), 0, 41, 0); info.hand = M.at(root, hand[0], hand[1], hand[2]);
      if (cut && cut.on) {
        const s = (Math.hypot(hand[0] - shN[0], hand[1] - shN[1]) + 41 * blade) / 58;
        R.model(P.slash, M.chain(root, M.move(shN[0], shN[1], shN[2] + 5), M.rz(cut.a), M.scale(s, cut.dir > 0 ? s : -s, s)), { fade: Math.pow(cut.k, 0.8), clip: o.clip, tint: o.edge });
      }
      // the shield arm
      const g = ease(o.guard || 0), ga = clamp(o.guardAim == null ? aim : o.guardAim, -1.4, 1.75);
      const rest = add(shF, [4 + (pose === "run" ? -Math.sin(ph) * 3 : 0), -13, 3]), up = add(shF, [Math.cos(ga) * 15, Math.sin(ga) * 15 - 2, 12]);
      const hs = mix(rest, up, g);
      limb(R, root, P.upArm, P.foreArm, shF, hs, 11, 12.5, [-0.3, -0.9, 0.2], null, opt);
      const face = unit(mix([0.86, 0, 0.5], [Math.cos(ga) * 0.86, Math.sin(ga) * 0.86, 0.5], g)), upv = unit(add([0, 1, 0], face, -face[1]));
      const sx = cross(upv, face), c = add(hs, face, 3.5);
      R.model(shieldM, M.chain(root, M.basis(sx, upv, face, c)), { flash: Math.max(opt.flash, o.glint || 0), fade: opt.fade, tint: o.shieldTint || opt.tint, clip: o.clip });
      info.shield = M.at(root, c[0], c[1], c[2]);
    }
    return info;
  };
  F.knightParts = P;
  F.util = { sub, add, dot, len, unit, cross, mix, clamp, lerp, ease, out, along, reach, hash, ell };
})();
