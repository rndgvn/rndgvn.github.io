/*
  The siege tower as a jointed figure for the ASCII renderer. From the ground up: a cart on spoked wheels; a mouth, which is the gap
  between the cart and all the rest: the points of a portcullis, and fire behind them (to open it the whole tower goes up);
  the storey with the eyes, two arrow slits; one or two more storeys, until they are blown away; and the crown: battlements, a fire
  and a torn banner. In front, a drawbridge on chains, and a battering ram that comes out of the mouth like a tongue.
    RndDuel.figures.towerPose(o)     where its joints are: matrices, nothing is drawn (the foe takes its hit points from here)
    RndDuel.figures.tower(R, o)      draws it and returns the same joints
      o: { x, y (the foot of it), z, a (which way is up: 0 = up on the screen), dir 1 | -1 (looks toward +x or -x of its own frame),
           u world units per voxel, yaw (how much of the front is turned to the viewer), floors 2 | 1 | 0 storeys above the eyes,
           open 0..1 the mouth, bridge 0 raised .. 1 on the ground, ram (voxels out of the mouth), wheel (angle), knees 0..1 (the storeys
           sink into one another, the wheels give way), lean (radians, forward > 0), sway (the bend of the upper storeys), rock,
           gap (voxels of empty air above the eyes, where a storey has just gone), fire 0..1, rage 0..1 (the slits flare), t, wind (the banner),
           flash and hit (which part flashes: "cart", "face", "crown", "ram" or the number of a storey), fade, tint, clip }
    RndDuel.figures.towerParts       the models, also for what it throws and for its wreckage
    RndDuel.figures.bones.tower      what is left of it
  Models: x toward the front, y up, z toward the viewer.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, F = (D.figures = D.figures || {}), TAU = Math.PI * 2;
  const OAK = [[198, 128, 68], [132, 80, 42]], SEAM = [24, 15, 11], BEAM = [238, 176, 106], IRON = [196, 204, 222], DULL = [112, 116, 132], VOID = [6, 5, 5],
    FIRE = [255, 112, 28, 1], EYE = [255, 74, 24, 1], HOT = [255, 218, 120, 1], EMBER = [206, 58, 16, 1], TOOTH = [250, 250, 255, 0.6], CLOTH = [226, 58, 34], HEM = [140, 34, 24], PALE = [226, 218, 200];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const mod = (a, n) => ((a % n) + n) % n;
  // boards side by side, one light and one dark, with a groove between them; c runs across them, deep: how far under the surface
  const board = (c, deep) => { const i = Math.floor((c + 906) / 12), q = c + 906 - i * 12; return q < 2 ? (deep < 2 ? null : SEAM) : OAK[i & 1]; };
  const tooth = (c, n) => Math.abs(mod(c, n) - n / 2);                    // distance from the middle of the nearest tooth
  // the same model in other colours; from(y) is the colour it had there, to(y) the one it gets
  const repaint = (mesh, from, to) => D.ascii.recolour(mesh, (d) => { for (let i = 0; i < d.length; i += 10) { const b = to(d[i + 1]), k = d[i + 6] / from(d[i + 1])[0]; for (let j = 0; j < 3; j++) d[i + 6 + j] = Math.min(255, b[j] * k); } });

  // ---- one storey: a dark gap at its foot, four posts, a ledge on top; wall(c, y, w, deep): c across the wall, w half its width
  const storey = (L, W, H, wall, foot) => (x, y, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    if (y >= H - 5) return ax <= L + 3 && az <= W + 3 ? BEAM : null;
    if (y < 4) return foot(x, y, z, ax, az);
    if (ax > L - 5 && az > W - 5) return ax <= L + 1 && az <= W + 1 ? BEAM : null;
    if (ax > L + 1 || az > W + 1) return null;
    const side = W - az < L - ax, deep = Math.min(L - ax, W - az), c = side ? x : z, w = side ? L : W;
    return wall(c, y, w, deep, side);
  };
  const gap = (L, W) => (x, y, z, ax, az) => (ax <= L - 6 && az <= W - 6 ? VOID : null);

  // the cart: a bed of beams and the furnace it carries, which is the inside of the mouth
  const L0 = 36, W0 = 25, BED = 39;
  function cart(x, y, z) {
    const ax = Math.abs(x), az = Math.abs(z);
    if (y > BED) return ax < 30 && az < 18 && (z > 11 || x > 22) && y < BED + 30 ? (y < BED + 7 ? FIRE : y < BED + 16 ? EMBER : VOID) : null;
    return y > BED - 6 && ax <= L0 + 2 && az <= W0 + 2 ? BEAM : null;
  }
  // the storey with the eyes: two slits that slope toward the middle (1 inside, 2 the dark around them). The teeth hang from it
  const eye = (c, y) => { const k = Math.abs(c - 2), top = 13 + k * 0.42, low = 8.5 + k * 0.12; return k > 4.5 && k < 26 && y < top && y > low ? 1 : k > 2.5 && k < 28 && y < top + 2 && y > low - 2 ? 2 : 0; };
  const face = storey(33, 24, 36, (c, y, w, deep, side) => (side && deep < 4 && eye(c, y) ? VOID : deep < 0 ? null : board(c, deep)), (x, y, z, ax, az) => {
    if (y >= 0) return ax <= 36 && az <= 26 ? (y > 1 ? IRON : DULL) : null;
    if (ax > 35 || az > 25 || (ax < 33 && az < 23)) return null;
    return tooth(az >= 23 ? x + 36 : z + 25, az >= 23 ? 14.4 : 16.7) < (y + 13) * 0.56 ? TOOTH : null;      // the portcullis: one row of points along each edge
  });
  const braced = storey(30, 22, 32, (c, y, w, deep) => {                   // a great X of beams on a dark wall
    const k = ((c + w - 4) / (2 * w - 8)) * 23, q = y - 4, d = Math.min(Math.abs(q - k), Math.abs(23 - q - k));
    return d < 4 ? BEAM : deep < 2 ? null : VOID;
  }, gap(30, 22));
  const slit = (c, y, side) => { const q = side ? tooth(c + 9, 18) : tooth(c + 8, 16); return Math.abs(c) > (side ? 24 : 16) || y < 6 || y > 20 || q > 4 ? 0 : y > 7 && y < 19 && q < 2.4 ? 1 : 2; };
  const slits = storey(29, 21, 28, (c, y, w, deep, side) => (deep < 4 && slit(c, y, side) ? VOID : deep < 0 ? null : deep < 2 ? OAK[1] : SEAM), gap(29, 21));

  // the crown: corbels, a parapet, and merlons only on the sides one can see, so that the sky shows between them
  const L1 = 39, W1 = 28;
  const crown = (x, y, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    if (y < 5) return ax <= 30 + y * 1.8 && az <= 19 + y * 1.8 ? (y < 2 ? VOID : OAK[1]) : null;
    if (ax > L1 + 1 || az > W1 + 1) return null;
    const deep = Math.min(L1 - ax, W1 - az);
    if (y < 17) return deep > 5 && y > 12 ? null : y > 12 ? IRON : deep < 0 ? null : OAK[1];
    if (deep < 0 || deep > 4) return null;
    const near = z >= W1 - 4 && mod(x + 39.5, 32) < 15, front = x >= L1 - 4 && az > 12, back = x <= 4 - L1 && z > 12;
    return near || front || back ? (y > 30 ? BEAM : OAK[0]) : null;
  };

  const spoked = (n, r) => (x, y, z) => {
    const q = Math.hypot(x, y); if (q > r || Math.abs(z) > 3.5) return null;
    if (q < 5) return q < 2.2 ? VOID : IRON;
    if (Math.abs(z) > 2.6) return null;
    if (q > r - 5) return q > r - 3 ? IRON : BEAM;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = x * Math.sin(a) - y * Math.cos(a); if (Math.abs(s) < 2.1 && x * Math.cos(a) + y * Math.sin(a) > 0) return BEAM; }
    return null;
  };
  // the head of the ram: a long iron muzzle and, on each side, one thick horn that goes around a dark ear
  function ramHead(x, y, z) {
    const az = Math.abs(z), X = x - 1, Y = y - 4, r = Math.hypot(X, Y), a = mod(Math.atan2(Y, X) - 0.85, TAU) / TAU;      // a: 0 at the brow, then over the top, behind, and forward again
    if (az > 6 && az < 13 && a < 0.86 && Math.abs(r - 10.6 + a * 1.5) < 4.4 - a * 2.8) return mod(a * 26, 2) < 0.5 ? DULL : TOOTH;
    if (r < 8 && az > 4) return az < 9 ? VOID : null;
    const k = clamp(((x - 4) * 28 - (y - 1) * 8) / 848, 0, 1), d = Math.hypot(x - 4 - 28 * k, y - 1 + 8 * k, z * 1.05);
    if (d > 10 - 3.6 * k) return null;
    if (x > 15 && x < 22 && y > -1 && y < 4 && az > 5) return EYE;
    if (x > 20 && Math.abs(y + 10 + (x - 26) * 0.2) < 1.1) return VOID;                                             // the mouth
    return x > 33 ? DULL : IRON;
  }
  const P = {
    cart: cloud([-L0 - 2, L0 + 2, BED - 5, BED + 29, -W0 - 2, W0 + 2], cart), face: cloud([-36, 36, -13, 35, -27, 27], face), eyes: cloud([-33, 33, 6, 28, 25, 26], (x, y) => (eye(x, y) === 1 ? EYE : null)),      // a little in front of the wall, or the two would mix
    braced: cloud([-33, 33, 0, 31, -25, 25], braced), slit: cloud([-32, 32, 0, 27, -24, 24], slits), lights: cloud([-30, 31, 6, 20, -22, 23], (x, y, z) => ((z > 21 && slit(x, y, true) === 1) || (x > 29 && slit(z, y, false) === 1) ? FIRE : null)),
    crown: cloud([-L1 - 1, L1 + 1, 0, 32, -W1 - 1, W1 + 1], crown),
    wheel: cloud([-19, 19, -19, 19, -4, 4], spoked(5, 19)),
    // the drawbridge: x from the hinge to the tip, boards along it, iron across it, spikes at the end
    bridge: cloud([-2, 58, -3, 3, -19, 19], (x, y, z) => {
      if (x > 47) return Math.abs(y) < 2 && x < 58 - tooth(z, 13) * 1.7 ? TOOTH : null;
      if (Math.abs(x - 14) < 2.5 || x > 42) return IRON;
      return Math.abs(y) > 2 ? null : Math.abs(z) > 16 ? BEAM : Math.abs(y) < 1 ? SEAM : OAK[Math.floor((z + 900) / 11) & 1];
    }),
    beam: cloud([0, 48, -5, 5, -5, 5], (x, y, z) => { const r = Math.hypot(y, z), ring = mod(x, 16) < 4; return r < (ring ? 5 : 4) ? (ring ? IRON : OAK[0]) : null; }),
    ram: cloud([-15, 40, -16, 20, -13, 13], ramHead),
    flame: cloud([-9, 9, 0, 30, -5, 5], (x, y, z) => { const k = y / 30, r = 14 * Math.pow(k + 0.02, 0.4) * Math.pow(1 - k, 0.85), q = Math.hypot(x, z * 1.7); return q < r ? (y < 15 && q < r * 0.62 ? HOT : k > 0.7 ? [230, 66, 20, 1] : FIRE) : null; }),
    bowl: cloud([-12, 12, 0, 11, -12, 12], (x, y, z) => { const r = Math.hypot(x, z); return y > 5 ? (r < 12 && r > 9 ? DULL : null) : r < 2.4 + (y > 3 ? 6 : 0) ? DULL : null; }),
    pole: cloud([-2, 2, 0, 58, -2, 2], (x, y, z) => { const r = Math.hypot(x, z); return y > 53 ? (r < 2.6 - (y - 53) * 0.4 ? IRON : null) : r < 1.8 ? BEAM : null; }),
    // the banner in five strips, the last ones torn
    cloth: [0, 1, 2, 3, 4].map((n) => cloud([-8, 0, -25, 0, -1, 1], (x, y, z) => {
      const X = n * 8 - x, w = 12.5 - X * 0.06;
      if (Math.abs(z) > 0.5 || Math.abs(y + 12.5) > w || (n > 2 && Math.abs(y + 12.5 + (n - 4) * 2) < (X - 24) * 0.55)) return null;
      return Math.abs(y + 12.5) > w - 3 ? HEM : CLOTH;
    })),
    plank: cloud([-17, 17, -3, 3, -1, 1], (x, y) => (Math.abs(x) > 15 - hash(y, 4) * 5 ? null : OAK[0])),
    timber: cloud([-40, 40, -4, 4, -4, 4], (x, y, z) => (Math.abs(x) > 38 - hash(y, z) * 5 ? null : Math.max(Math.abs(y), Math.abs(z)) < 4 ? (Math.abs(Math.abs(x) - 22) < 2 ? DULL : BEAM) : null)),
    bolt: cloud([-22, 16, -5, 5, -5, 5], (x, y, z) => { const ay = Math.abs(y), r = Math.hypot(y, z); if (x > 5) return r < (16 - x) * 0.42 ? (x > 9 ? HOT : FIRE) : null; if (x < -13) return (ay < 5 && Math.abs(z) < 1 && ay < (-10 - x) * 0.9) || r < 1.6 ? TOOTH : null; return r < 1.8 ? BEAM : null; }),
    barrel: cloud([-11, 11, -14, 14, -11, 11], (x, y, z) => { const r = Math.hypot(x, z), w = 10.6 - y * y * 0.017; if (r > w) return null; if (Math.abs(y) > 12) return FIRE; return Math.abs(Math.abs(y) - 8) < 1.6 ? IRON : OAK[Math.floor(Math.atan2(z, x) * 2.6 + 20) & 1]; })
  };
  // what is left of it is bleached wood
  P.rook = repaint(P.crown, (y) => (y < 13 ? OAK[1] : y < 17 ? IRON : y < 31 ? OAK[0] : BEAM), (y) => (y < 13 ? [96, 90, 80] : y < 31 ? PALE : [250, 246, 236])); P.log = repaint(P.timber, () => BEAM, () => PALE); P.chip = repaint(P.plank, () => OAK[0], () => PALE);
  P.broken = cloud([-19, 19, -19, 19, -4, 4], (x, y, z) => { const a = Math.atan2(y, x); return a > 0.35 && a < 1.5 && Math.hypot(x, y) > 6 ? null : spoked(5, 19)(x, y, z); });
  F.towerParts = P;

  const HEIGHT = { face: 36, braced: 32, slit: 28 }, REST = 13, LIFT = 15, WHEEL = 19;
  F.towerPose = function (o) {
    const u = o.u || 1.9, d = o.dir < 0 ? -1 : 1, n = o.floors == null ? 2 : o.floors, kn = o.knees || 0, lean = o.lean || 0, sway = (o.sway || 0) / (n + 1), piv = (lean < 0 ? -1 : 1) * (21 + 3 * kn);      // it leans over the wheel that touches the ground
    const root = M.chain(M.move(o.x, o.y, o.z || 0), M.rz(o.a || 0), M.scale(d * u, -u, u), M.ry(-(o.yaw == null ? 0.38 : o.yaw)), M.move(piv, 0, 0), M.rz(-lean), M.move(-piv, 0, 0));
    const J = { root, floors: [] };
    J.cart = M.chain(root, M.move(0, WHEEL - 10 * kn, 0), M.rz(-(o.rock || 0)), M.move(0, -WHEEL, 0));
    J.face = M.chain(J.cart, M.move(-32, BED + REST - 2 * kn + LIFT * (o.open || 0), 0), M.rz((o.open || 0) * 0.07), M.move(32, 0, 0));
    let m = M.chain(J.face, M.move(0, HEIGHT.face + (o.gap || 0) - (n ? 25 : 15) * kn, 0), M.rz(-sway));      // with no storey left the crown slides down over the eyes, like a hat
    for (let i = 0; i < n; i++) { const p = i || n < 2 ? "slit" : "braced"; J.floors.push({ part: p, m }); m = M.chain(m, M.move(0, HEIGHT[p] - (i < n - 1 ? 25 : 11) * kn, 0), M.rz(-sway)); }
    J.crown = m;
    // the drawbridge, when it is down, rests on the ground however the cart is leaning
    const q = L0 + 3, tilt = lean + (o.rock || 0), high = Math.max(0, (BED - 5 - WHEEL) * Math.cos(tilt) - q * Math.sin(o.rock || 0) - (q - piv) * Math.sin(lean) + WHEEL - 10 * kn);
    J.bridge = M.chain(J.cart, M.move(q, BED - 5, 0), M.rz(lerp(1.3, tilt - Math.asin(clamp(high / 56, 0, 0.95)), o.bridge || 0)));
    const ram = o.ram || 0, tail = -30 + 2.6 * Math.min(0, ram + 2);      // drawn back, it sticks out behind; its beam is as long as it needs to be
    J.ram = M.chain(J.cart, M.move(L0 - 34 + ram, BED + 14, 6)); J.beam = M.chain(J.cart, M.move(tail, BED + 14, 6), M.scale((L0 - 34 + ram - tail) / 48, 1, 1));
    return J;
  };
  F.tower = function (R, o) {
    const J = F.towerPose(o), t = o.t || 0, op = { fade: o.fade || 0, tint: o.tint, clip: o.clip }, kn = o.knees || 0, on = (part) => (o.flash && o.hit === part ? Object.assign({ flash: o.flash }, op) : op);
    const hot = clamp((o.rage || 0) * 1.8, 0, 1) * (0.88 + 0.12 * Math.sin(t * 40)), dim = 1 - 0.55 * kn, light = (g, b) => Object.assign({}, op, { tint: [dim, dim * (1 + g * hot), dim * (1 + b * hot)] });      // the slits flare up to a yellow that wood does not have
    R.model(P.cart, J.cart, on("cart")); R.model(P.face, J.face, on("face")); R.model(P.eyes, J.face, light(2.3, 3.4));
    J.floors.forEach((f, i) => { R.model(P[f.part], f.m, on(i)); if (f.part === "slit") R.model(P.lights, f.m, light(1.25, 2)); });
    R.model(P.crown, J.crown, on("crown"));
    // the wheels: the pair on this side, and a hint of the one behind
    R.model(P.wheel, M.chain(J.root, M.move(21 + kn * 3, WHEEL, 1 - W0), M.rz(1 - (o.wheel || 0))), Object.assign({}, op, { tint: [0.3, 0.3, 0.3] }));
    for (const x of [-1, 1]) R.model(P.wheel, M.chain(J.root, M.move(x * (21 + kn * 3), WHEEL * Math.cos(kn * 0.6), W0 - 1), M.rx(kn * 0.6), M.rz(-(o.wheel || 0) + x)), op);
    if (o.ram > 6 || o.open > 0.2) { R.model(P.beam, J.beam, on("ram")); R.model(P.ram, J.ram, hot > 0.05 ? Object.assign({}, op, { tint: [1 + 0.12 * hot, 1 - 0.56 * hot, 1 - 0.8 * hot] }) : on("ram")); }      // red-hot when it means it
    R.model(P.bridge, J.bridge, op);
    const list = []; for (const z of [-19, 19]) { const a = M.at(J.face, 34, 32, z), b = M.at(J.bridge, 44, 2, z), n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 4); for (let i = 0; i <= n; i++) { const k = i / n, c = i % 4 < 2 ? 200 : 70; list.push(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), 0, 0, 1, c, c, c + 10, 1); } }
    if (!o.fade) R.points(list, 3.6, o.clip);
    // on the roof: the fire and the banner
    R.model(P.bowl, M.chain(J.crown, M.move(8, 11, 0)), op);
    const fire = o.fire == null ? 1 : o.fire;
    if (fire > 0.05) for (const [x, k, w] of [[-7, 0.95, 13], [22, 0.85, 17], [8, 1.4, 11]]) R.model(P.flame, M.chain(J.crown, M.move(x, 16, x === 8 ? 2 : -1), M.rz(Math.sin(t * w * 0.6 + x) * 0.14), M.scale(fire * (1.25 + 0.12 * Math.sin(t * w * 1.3 + x)), fire * k * (1 + 0.2 * Math.sin(t * w + x * 3)), 1)), op);
    let m = M.chain(J.crown, M.move(-26, 11, -4)); R.model(P.pole, m, op);
    m = M.chain(m, M.move(-1, 52, 0));
    P.cloth.forEach((c, i) => { m = M.chain(m, M.ry(Math.sin(t * (4 + (o.wind || 0) * 5) - i * 1.15) * (0.2 + i * 0.08)), M.rz((0.09 - (o.wind || 0) * 0.06) * (i ? 1 : 0.5) + Math.sin(t * 5 - i * 0.9) * 0.05)); R.model(c, m, op); m = M.chain(m, M.move(-8, 0, 0)); });
    return J;
  };

  // the crown on a heap of beams, like a chess piece taken off the board: he stands on the merlon in the middle
  (F.bones = F.bones || {}).tower = {
    top: 86, epitaph: "KNIGHT TAKES ROOK",
    crown: (m) => M.chain(m, M.move(15, 15, -58), M.scale(2.1), M.rz(0.05), M.ry(-0.3)),      // where it comes to rest: the falling one ends up here too
    draw(R, m, k, o) {
      const live = o && o.live, v = 2.1, q = (i) => ({ fade: Math.max((o && o.fade) || 0, 1 - clamp(k * 4 - i * 0.5, 0, 1)), clip: o && o.clip });
      const at = (part, x, y, z, a, i, turn) => R.model(P[(live && { log: "timber", chip: "plank" }[part]) || part], M.chain(m, M.move(x, y, z), M.scale(v), M.rz(a), M.ry(turn == null ? 0.4 : turn)), q(i));
      R.model(live ? P.crown : P.rook, F.bones.tower.crown(m), q(0)); at("log", -34, 8, 20, 0.03, 1, 0.2); at("log", 52, 9, 34, -0.05, 1, -0.3);
      at("broken", 128, 39, 10, 0.35, 2, 0.45); at("chip", 176, 8, 24, 0.06, 3); at("chip", 206, 17, -6, 0.5, 3); at("ram", 250, 32, 0, -0.16, 4, -0.35); at("chip", 316, 8, 6, -0.1, 5);
    }
  };
})();
