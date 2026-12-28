/*
  The end of a won duel. The foe falls apart into its bones, the knight leaps onto them and plants his sword.
    makeOutro(game)      the closing shot, on black. core.js starts it by itself when the foe lies still and
                         opens its panel when it is over (done); the picture stays on the screen, alive, and
                         moves over for the panel (room)
    closingScene(R, s)   the scene alone, for tests and pictures
  On the floor he lands on the skull with his knees bent, then stands up, both hands on the pommel, the way he does on the
  home page. On a wall or under the ceiling he is left hanging from the hilt by one arm: his weight takes him past the sword and
  back, a little less every time, legs and cape always late, until he only sways. The swing is worked out from his weight
  (dangling), not drawn; the poses of the jump are in FLIGHT, the way a body hangs when nothing moves is F.LIMP.
  He is in colour and his blade shines; the bones are in one quiet tone, so that the shapes read apart.

  A foe's bones are RndDuel.figures.bones[kind] = { top, epitaph, wide, draw(R, m, k, o) }: see figure-serpent.js.
  They are drawn in the frame of the edge, in world units. wide: [from, to] along the edge, for remains that say
  who it was only when they are seen whole.
*/
(function () {
  "use strict";
  const D = (window.RndDuel = window.RndDuel || {});
  if (!D.ascii || D.makeOutro) return;
  const F = D.figures, { M } = D.ascii, HALF = Math.PI / 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const U = 2, ROT = { floor: 0, ceiling: Math.PI, left: HALF, right: -HALF };
  const NORMAL = { floor: [0, -1], ceiling: [0, 1], left: [1, 0], right: [-1, 0] };

  // the frame of an edge at a point of it: x along it (toward the ribs), y away from it
  function frame(edge, x, y, side) { return M.chain(M.move(x, y, 0), M.rz(ROT[edge]), M.scale(side, -1, 1)); }
  const boneSet = (kind) => (F.bones && (F.bones[kind] || F.bones.serpent)) || null;
  const topOf = (s) => { const b = boneSet(s.kind); return b ? b.top : 40; };

  // the same sword, with a light of its own; or whatever he was really fighting with (items.js)
  let shining = null;
  function blade(s) {
    if (s.steel) return s.steel;
    if (!shining) { const s = F.knightParts.sword, d = s.data.slice(); for (let i = 0; i < d.length; i += 10) if (d[i + 1] > 4) d[i + 9] = 0.85; shining = { data: d, n: s.n, size: s.size }; }
    return shining;
  }
  // bones in one tone, darker the further they lie from him; past s.reach they are left out
  function quiet(R, s) {
    return { __proto__: R, model(mesh, m, o) {
      const d = Math.hypot(m[12] - s.x, m[13] - s.y); if (d > s.reach) return;
      const q = lerp(1, 0.5, clamp((d - 70) / 230, 0, 1)); R.model(mesh, m, Object.assign({}, o, { grey: 1, tint: [0.54 * q, 0.45 * q, 0.38 * q] }));
    } };
  }

  // where his hand is: the point of the blade has gone 30 units in, and he holds the end of the hilt
  const HILT = 63;
  function grip(s) { const n = NORMAL[s.edge], h = topOf(s) + HILT; return { x: s.x + n[0] * h, y: s.y + n[1] * h }; }
  const ahead = (s) => (s.edge === "left" ? -1 : s.edge === "right" ? 1 : s.face || 1);      // which way he is turned: toward the wall; under the ceiling, the way he came
  // how: { x, y (his hand), ang, limbs }
  function hang(R, s, how) { return F.knight(R, Object.assign({ z: 2, u: U, facing: ahead(s), pose: "hang", sword: blade(s), crown: s.crown, clip: s.clip }, how)); }

  // ---- a body that hangs ----
  // The whole of him is a pendulum, and every part is a smaller one hung from the part above: it starts late, goes a little too far
  // and comes back, each at its own pace. Nobody draws the swing: it comes out of the weights, as it does for a real body.
  // [the part above, how long that one is, how far its own weight is from the joint, how stiff the joint is, how much it brakes, the air,
  //  how far the joint can turn]
  const G = 600, LINKS = {                                   // voxels and seconds: he is 75 tall
    trunk: ["arm", 29.4, 16, 14, 5, 0, 0.6], hips: ["trunk", 17, 12, 60, 10, 0, 0.3],
    near: ["hips", 2, 14, 16, 8, 0.8, 0.6], nearLow: ["near", 13, 7, 30, 11, 0.8, 0.4], far: ["hips", 2, 14, 24, 9.5, 0.8, 0.55], farLow: ["far", 13, 7, 38, 12, 0.8, 0.35],
    free: ["trunk", 8, 11, 5, 3, 0.4, 1.3], freeLow: ["free", 11, 6.5, 14, 5, 0.4, 0.8],
    c0: ["trunk", 0, 5, 40, 7, 3, 0.5], c1: ["c0", 9, 5, 10, 7, 6, 0.5], c2: ["c1", 9, 5, 10, 7, 6, 0.5], c3: ["c2", 9, 5, 10, 7, 6, 0.5], c4: ["c3", 9, 5, 10, 7, 6, 0.5]
  };
  const NAMES = Object.keys(LINKS);
  // what his muscles do: how fast each of these goes back to rest, and how much it bounces (1: not at all)
  const MUSCLES = { reach: [10, 0.5], nearFlex: [7, 0.45], nearKnee: [7, 0.4], farFlex: [8, 0.45], farKnee: [8, 0.4], toe: [8, 0.7], yaw: [2.3, 0.28], hipsYaw: [5, 0.5], head: [6, 0.55], headYaw: [4, 0.8], nod: [5, 0.7], freeFlex: [6, 0.5], freeElbow: [7, 0.45], both: [14, 1] };
  // from: his limbs when the blade goes in; push: { name: speed } what the blow leaves in them; stop: how far forward he can swing before his feet find something
  function dangling(from, rest, push, stop) {
    const q = { arm: [from.arm - rest.arm, push.arm || 0] }, m = {}, acc = {}; let t = 0;
    for (const k of NAMES) q[k] = [k[0] === "c" ? from.cape[+k[1]] - rest.cape[+k[1]] : from[k] - rest[k], push[k] || (k[0] === "c" ? push.cape || 0 : 0)];
    for (const k in MUSCLES) m[k] = [from[k], push[k] || 0];
    // the head, and now and then a foot: he is alive. He bends under the blow, looks up at the sword, then at whoever is watching
    function wish(k) {
      const calm = t > 6 ? (t - 6) % 8.5 : -1, up = (t > 0.85 && t < 2) || (calm > 5 && calm < 6.6);
      if (k === "nod") return t < 0.7 ? 0.42 : up ? -0.42 : rest.nod; if (k === "headYaw") return t < 0.7 ? 0.2 : up ? 0.42 : rest.headYaw; if (k === "head") return up ? 0 : rest.head;
      if (k === "nearKnee") return rest.nearKnee + (calm > 2.4 && calm < 2.9 ? 0.5 : 0); if (k === "farKnee") return rest.farKnee + (calm > 2.7 && calm < 3.1 ? 0.35 : 0);
      return rest[k];
    }
    function step(h) {
      t += h;
      const a = q.arm, over = a[0] - stop, brake = 1.25 + 3 * Math.exp(-2.2 * t);      // most of the blow is spent at once
      const pull = -9.1 * Math.sin(a[0]) - brake * a[1] + 0.2 * Math.sin(2.45 * t) * (1 + 0.5 * Math.sin(0.37 * t)) * smooth(t - 1.5) - (over > 0 ? 24 * over + 3 * a[1] : 0);
      acc.arm = [pull, 0, 0]; a[1] += pull * h;
      for (const k of NAMES) {
        const [on, long, own, stiff, slow, air, most] = LINKS[k], p = q[on], w = acc[on], c = Math.cos(p[0]), n = Math.sin(p[0]), d = q[k], bend = d[0] - p[0], past = bend - clamp(bend, -most, most);
        const x = clamp(w[1] + long * (c * w[0] - n * p[1] * p[1]), -900, 900), y = clamp(w[2] + long * (n * w[0] + c * p[1] * p[1]), -900, 900);      // a jerk never tears him apart
        const v = -(G * Math.sin(d[0]) + x * Math.cos(d[0]) + y * Math.sin(d[0])) / own - slow * (d[1] - p[1]) - stiff * bend - air * d[1] - (past ? 500 * past + 25 * (d[1] - p[1]) : 0);
        acc[k] = [v, x, y]; d[1] += v * h;
      }
      a[0] += a[1] * h; for (const k of NAMES) q[k][0] += q[k][1] * h;
      for (const k in MUSCLES) { const [fast, bounce] = MUSCLES[k], e = m[k]; e[1] += (fast * fast * (wish(k) - e[0]) - 2 * bounce * fast * e[1]) * h; e[0] += e[1] * h; }
    }
    return {
      get swing() { return q.arm[0]; }, get speed() { return q.arm[1]; },
      update(dt) { const n = Math.max(1, Math.round(dt * 240)); for (let i = 0; i < n; i++) step(dt / n); },
      limbs() {
        const l = { arm: rest.arm + q.arm[0], cape: rest.cape.map((v, i) => v + q["c" + i][0]) };
        for (const k of NAMES) if (k[0] !== "c") l[k] = rest[k] + q[k][0];
        for (const k in MUSCLES) l[k] = m[k][0];
        l.reach = Math.min(1, l.reach); l.nearKnee = Math.max(0, l.nearKnee); l.farKnee = Math.max(0, l.farKnee); l.freeElbow = Math.max(0, l.freeElbow); l.both = clamp(l.both, 0, 1);
        return l;
      }
    };
  }

  // the poses of the jump: leaving the ground, the sword drawn back, the blow. What is not said is as in F.LIMP
  const UPWARD = { blade: HALF }, FLIGHT = {
    wall: {
      off: { arm: 0.45, reach: 0.78, trunk: -0.08, yaw: 0.9, head: -0.08, headYaw: 0, nod: -0.1, hips: -0.12, near: -0.2, nearLow: -0.3, nearFlex: 0.15, nearKnee: 0.35, far: -0.3, farLow: -0.4, farFlex: -0.1, farKnee: 0.2, toe: 1.1, both: 1, cape: [-0.3, -0.35, -0.4, -0.4, -0.4], blade: 1.9 },
      back: { arm: 0.85, reach: 0.62, trunk: 0.16, yaw: 1, head: -0.12, headYaw: 0, nod: 0, hips: 0.05, near: 0.1, nearLow: 0, nearFlex: 1.15, nearKnee: 1.75, far: -0.25, farLow: -0.35, farFlex: 0.35, farKnee: 1.35, toe: 0.8, both: 1, cape: [-0.5, -0.65, -0.75, -0.8, -0.8], blade: 2.55 },
      blow: { arm: -1.2, reach: 1, trunk: -0.62, yaw: 0.95, head: 0.3, headYaw: 0.05, nod: -0.25, hips: -0.85, near: -0.9, nearLow: -1.05, nearFlex: 0.2, nearKnee: 0.5, far: -1.1, farLow: -1.3, farFlex: -0.05, farKnee: 0.25, toe: 1.1, free: -1.35, freeLow: -1.75, freeFlex: 0, freeElbow: 0.3, both: 0, cape: [-0.9, -1.15, -1.3, -1.35, -1.35], blade: 0 }
    },
    ceiling: {
      off: { arm: -2.7, reach: 0.62, trunk: -0.1, yaw: 0.9, head: -0.05, headYaw: 0, nod: -0.3, hips: -0.1, near: -0.15, nearLow: -0.25, nearFlex: 0.15, nearKnee: 0.35, far: -0.25, farLow: -0.35, farFlex: -0.1, farKnee: 0.2, toe: 1.1, both: 1, cape: [-0.15, -0.1, -0.1, -0.1, -0.1], blade: 1.2 },
      back: { arm: -2.5, reach: 0.55, trunk: -0.05, yaw: 0.95, head: 0, headYaw: 0, nod: -0.45, hips: 0, near: 0.05, nearLow: 0, nearFlex: 1.2, nearKnee: 1.75, far: -0.15, farLow: -0.25, farFlex: 0.35, farKnee: 1.3, toe: 0.9, both: 1, cape: [-0.1, -0.1, -0.1, -0.1, -0.1], blade: 1.3 },
      blow: { arm: -0.12, reach: 1, trunk: 0.16, yaw: 0.8, head: 0, headYaw: 0.1, nod: -0.45, hips: -0.08, near: -0.1, nearLow: -0.3, nearFlex: 0.25, nearKnee: 0.8, far: -0.2, farLow: -0.3, farFlex: -0.05, farKnee: 0.3, toe: 1.15, free: -0.7, freeLow: -0.9, freeFlex: 0, freeElbow: 0.5, both: 0, cape: [0, 0, 0.05, 0.05, 0.05], blade: HALF }
    }
  };
  // on the floor: the same leap, then the sword comes over his head and down, both hands on it
  FLIGHT.floor = { off: FLIGHT.wall.off, back: FLIGHT.wall.back, blow: { arm: -2.9, reach: 0.64, trunk: -0.14, yaw: 1.05, head: 0.05, headYaw: 0, nod: 0.3, hips: -0.06, near: 0.05, nearLow: 0, nearFlex: 0.3, nearKnee: 0.4, far: -0.14, farLow: -0.22, farFlex: 0.05, farKnee: 0.4, toe: 0.35, both: 1, cape: [-0.7, -1.3, -1.8, -2, -2.1], blade: -HALF } };
  const restOf = (s) => (s.edge === "ceiling" ? Object.assign({}, F.LIMP, UPWARD) : Object.assign({}, F.LIMP, { blade: 0 }));
  function halfLimbs(a, b, k) { const o = {}; for (const n in b) o[n] = Array.isArray(b[n]) ? b[n].map((v, i) => lerp(a[n][i], v, k)) : lerp(a[n], b[n], k); return o; }
  function flying(s, g) {
    const rest = restOf(s), key = FLIGHT[s.edge] || FLIGHT.wall, at = (k) => Object.assign({}, rest, key[k]);
    if (g < 0.42) return halfLimbs(at("off"), at("back"), smooth(g / 0.42));
    return g < 0.55 ? at("back") : halfLimbs(at("back"), at("blow"), smooth((g - 0.55) / 0.42));
  }

  /* the whole scene. s: { edge, x, y (a point of the edge, the middle of the scene), side (1 | -1: where the ribs go), face, kind, crown, t,
     bones, knight (0..1, what is there), hold ({ x, y, limbs }: his hand and his body, if he does not hang still), stand (what F.knight wants to know, on the floor), clip, reach } */
  function scene(R, s) {
    const b = boneSet(s.kind), m = frame(s.edge, s.x, s.y, s.side), top = topOf(s);
    if (b && s.bones > 0) b.draw(quiet(R, s), m, s.bones, { clip: s.clip, t: s.t });
    if (!s.knight) return;
    if (s.edge === "floor") F.knight(R, Object.assign({ x: s.x - s.side * 4, y: s.y - top + 8, u: U, facing: s.face || (s.side < 0 ? 1 : -1), pose: "plant", yaw: 0.26, t: s.t, crown: s.crown, sword: blade(s), clip: s.clip }, s.stand));
    else hang(R, s, s.hold || Object.assign({ limbs: restOf(s) }, grip(s)));
  }
  D.closingScene = scene;
  scene.parts = { dangling, flying, restOf };                // for tests and pictures

  // ---- the closing shot ----
  function plan(game) {
    const spot = game.monster && game.monster.deathSpot ? game.monster.deathSpot() : { edge: "floor", x: game.W / 2, y: game.H };
    const e = spot.edge || "floor", flat = e === "floor" || e === "ceiling", f = flat ? clamp(spot.x / game.W, 0.04, 0.96) : clamp(spot.y / game.H, 0.1, 0.9);
    // the ribs lie on the roomier side; on a wall they run upward
    const side = flat ? (f < 0.5 ? 1 : -1) * (e === "ceiling" ? -1 : 1) : e === "left" ? -1 : 1;
    const kind = (game.monster && game.monster.skeleton) || "serpent", b = boneSet(kind);
    return { edge: e, f: +f.toFixed(4), side, crown: game.has("turnips"), steel: game.mesh("sword") || null, kind, epitaph: (b && b.epitaph) || "" };
  }
  // what has to stay in sight, from the middle of the scene: the knight, the sword, the epitaph and the main part of the remains
  function box(s) {
    const b = boneSet(s.kind), [x0, x1] = (b && b.wide) || [-116, 122], top = topOf(s), far = top + HILT + 84, along = s.edge === "ceiling" ? -s.side : s.side;
    if (s.edge === "left" || s.edge === "right") return [s.edge === "left" ? -14 : -far, -Math.min(x1, 112), s.edge === "left" ? far : 14, Math.max(-x0, 196)];
    const l = Math.min(x0 * along, x1 * along), r = Math.max(x0 * along, x1 * along);
    return s.edge === "floor" ? [l, -top - 146, r, 52] : [l, -44, r, top + HILT + 168];
  }
  const ZOOM = { floor: 2.1, ceiling: 2.2, left: 2.2, right: 2.2 };      // as close as it ever gets
  // the view that shows that box, whole and as large as it can be, in the screen without its last `low` pixels
  function framing(game, s, low) {
    const [l, t, r, b] = box(s), edge = 0.03 * game.ph, w = game.pw - 2 * edge, h = game.ph - low - 2 * edge, k = Math.min(game.S * ZOOM[s.edge], w / (r - l), h / (b - t));
    return { k, ox: game.pw / 2 - (s.x + (l + r) / 2) * k, oy: edge + (h - (b - t) * k) * (s.edge === "ceiling" ? 0.2 : 0.5) - (s.y + t) * k };
  }
  const bezier = (p, u) => { const w = 1 - u, q = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u], at = (c) => q[0] * p[0][c] + q[1] * p[1][c] + q[2] * p[2][c] + q[3] * p[3][c]; return { x: at("x"), y: at("y") }; };
  const plus = (p, n, l) => ({ x: p.x + n[0] * l, y: p.y + n[1] * l });

  D.makeOutro = function (game) {
    const data = plan(game), k = game.knight, still = game.reduce, floor = data.edge === "floor", ceiling = data.edge === "ceiling", flat = floor || ceiling, n = NORMAL[data.edge];
    const s = Object.assign({ bones: 0, knight: 0, t: 3, reach: 1e9 }, data), top = topOf(s);
    // he gathers himself, jumps, arrives; who asked for less motion sees the end at once
    const now = k.look(), UP = now.pose === "air" ? 0.02 : 0.56, IN = still ? 0 : UP + 0.86;
    let t = 0, planted = false, over = still ? 0.8 : IN + (floor ? 3.2 : 3.8), word = still ? -1 : IN + 0.9, pw = 0, ph = 0, laid = -1, stance = null, way = null, turn = 0;
    let low = 0, from = null, move = -0.4, lasts = 0.85, along = still ? 1 : 0;      // the view: where it was (null: the one of the fight), for how long it has been moving, how long it takes, how far it is (0..1)
    let body = null, before = null, landing = null, leaving = null, thrown = null, lastWay = 0;

    // where everything goes; worked out again when the window changes
    function lay() {
      const A = game.arena, W = game.W, H = game.H, far = 1e5; pw = game.pw; ph = game.ph;
      s.x = data.edge === "left" ? A.L : data.edge === "right" ? A.R : clamp(data.f * W, A.L, A.R); s.y = ceiling ? A.T : floor ? A.B : clamp(data.f * H, A.T, A.B);
      s.clip = { floor: [-far, -far, far, s.y], ceiling: [-far, s.y, far, far], left: [s.x, -far, far, far], right: [-far, -far, s.x, far] }[data.edge];      // nothing below the ground
      const goal = floor ? { x: s.x - s.side * 4, y: s.y - top + 8 } : grip(s), look = k.look(), up = [Math.sin(k.ang), -Math.cos(k.ang)];
      s.face = floor || ceiling ? (goal.x < k.x ? -1 : 1) : ahead(s);
      stance = Object.assign(look, { pose: look.pose === "run" ? "idle" : look.pose, facing: s.face, swing: null, bow: null, guard: 0, flash: 0, glint: 0, wind: 0, aim: 0.3 });
      const hand = F.knight({ model() {} }, stance).hand, a = hand ? { x: hand[0], y: hand[1] } : k.center();      // the way of the jump is the way of his hand
      if (floor) {                                           // in an arc through the middle of the screen: the blade goes in first, a moment later his feet are on the skull
        const end = { x: goal.x + s.face * 10 * U, y: goal.y - 38 * U };
        const mid = { x: (a.x + end.x) / 2, y: (a.y + end.y) / 2 }, cx = W / 2 - mid.x, cy = H / 2 - mid.y, l = Math.hypot(cx, cy) || 1, c = { x: mid.x + (cx / l) * 180, y: mid.y + (cy / l) * 180 - 170 };
        const third = (p) => ({ x: lerp(p.x, c.x, 2 / 3), y: lerp(p.y, c.y, 2 / 3) }); way = [a, third(a), third(end), end];
      } else {                                               // off the ground he stands on, then straight along the blade
        const b = plus(a, now.pose === "air" ? [k.vx / 900, k.vy / 900] : up, 190), high = (b.x - s.x) * n[0] + (b.y - s.y) * n[1];
        way = [a, plus(b, n, Math.max(0, top + HILT + 100 - high)), plus(goal, n, flat ? 100 : 170), goal];      // never into the edge he is going to hang from
      }
      turn = Math.atan2(Math.sin(k.ang), Math.cos(k.ang)); if (Math.abs(turn) > 2.6) turn = s.face * Math.abs(turn);      // from the ceiling he turns over the way he is going
    }
    // where his hand is on that way. Quick off the ground, slower at the top, then faster and faster
    const gone = () => clamp((t - UP) / (IN - UP), 0, 1), lean = () => turn * (1 - smooth(gone() * 1.35));      // how much of the jump is done, how he is turned
    function there() { const g = gone(); return bezier(way, g * (1.2 - g + 0.8 * g * g)); }
    // the middle of him, more or less
    function him() { const p = there(); return floor ? (planted ? { x: s.x, y: s.y - top - 66 } : { x: p.x, y: p.y - 10 }) : planted ? { x: p.x, y: p.y + 90 } : plus(p, n, 70 * gone()); }
    // the sword gives a little under his weight: it turns where it went in. Where his hand is then, and where the blade points
    function held() {
      const q = t - IN, shiver = 0.045 * Math.exp(-8 * q) * Math.sin(80 * q), g = grip(s), f = ahead(s);
      if (ceiling) { const a = 0.14 * body.swing * smooth(q / 0.3) + shiver, out = 5 * (1 - Math.exp(-9 * q) * Math.cos(18 * q)); return { x: g.x + f * HILT * Math.sin(a), y: g.y - HILT * (1 - Math.cos(a)) + out, blade: HALF + a }; }
      const a = 0.06 * (1 - Math.exp(-6 * q) * Math.cos(15 * q)) + shiver; return { x: g.x + f * HILT * (1 - Math.cos(a)), y: g.y + HILT * Math.sin(a), blade: a };
    }
    function place() { if (body) { const h = held(); s.hold = { x: h.x, y: h.y, limbs: Object.assign(body.limbs(), { blade: h.blade }) }; } }
    const crumbs = (many, fast) => { const p = plus(s, n, top); for (let i = 0; i < many; i++) { const v = fast * (0.3 + Math.random() * 0.8), a = (Math.random() - 0.5) * 1.6; game.fx.chars.push({ x: p.x + (Math.random() - 0.5) * 24, y: p.y + (Math.random() - 0.5) * 12, vx: n[0] * v - n[1] * v * a, vy: n[1] * v + n[0] * v * a, nx: 0, ny: -1, life: 0.5 + Math.random() * 0.6, ch: "'`,.:*"[(Math.random() * 6) | 0], color: many > 6 ? "fg" : "dim" }); } };
    // the view goes from where it was to where all of the scene can be seen; as long as he is in the air it does not leave him behind
    function camera() {
      const g = framing(game, s, low), f = from || { k: game.S, ox: 0, oy: 0 };
      return along >= 1 ? g : { k: lerp(f.k, g.k, along), ox: lerp(f.ox, g.ox, along), oy: lerp(f.oy, g.oy, along) };
    }
    function travel(dt) {
      if (along >= 1) return;
      move += dt; let e = smooth(move / lasts);
      if (!planted) {
        const g = framing(game, s, low), mid = him(), r = 95;      // a circle around the whole of him
        for (const [c, o, size] of [["x", "ox", game.pw], ["y", "oy", game.ph]]) for (const q of [-r, r]) {
          const a = (mid[c] + q) * game.S, b = (mid[c] + q) * g.k + g[o], end = q < 0 ? Math.min(a, 0) : Math.max(a, size);
          if (q < 0 ? b < end : b > end) e = Math.min(e, (end - a) / (b - a));
        }
      }
      along += (e - along) * (1 - Math.exp(-11 * dt)); if (along > 0.998) along = 1;
    }
    // the window has changed: everything goes to its new place at once, and so does the room for the panel, which is measured again right after
    function fit() { if (game.pw === pw && game.ph === ph) return; lay(); place(); if (from) along = 1; laid = t; }
    game.releaseAll();
    game.shots = [];
    lay();

    const outro = {
      data, him, done: false,
      skip() { if (planted) { over = Math.min(over, t); word = Math.min(word, t - 1); } },
      room(px) {
        fit(); if (px === low) return;
        if (t - laid > 0.1 && !still) { from = camera(); move = along = 0; lasts = 0.45; }
        low = px;
      },
      update(dt) {
        fit(); t += dt; travel(dt);
        if (game.monster) game.monster.crumble = still ? 1 : clamp(t / 0.9, 0, 1);
        if (!still) s.t = k.t + t;
        s.bones = still ? 1 : clamp((t - 0.25) / 0.9, 0, 1);
        if (!planted && t >= IN) {
          planted = true; s.knight = 1; if (floor && !still) landing = F.parts((q) => hang(q, s, { x: way[3].x, y: way[3].y, limbs: flying(s, 1) }), [blade(s)]);
          game.sfx("thunk"); game.shake(10);
          if (!still) {
            const p = plus(s, n, top); crumbs(22, 380); game.fx.ring(p.x, p.y, 10, 150, 0.45, "gold");
            if (!floor) body = dangling(flying(s, 1), restOf(s), ceiling ? { arm: 1.1, near: 1.5, far: 1, free: 2.5, cape: 1, reach: -3.4, nod: 3 } : { arm: 0.6, near: 3, far: 2, free: 4, cape: 3, reach: -2.6, nod: 3 }, ceiling ? 9 : 0.26);
          }
        } else if (body) {
          body.update(dt);
          const w = Math.sign(body.speed); if (w !== lastWay && lastWay && t - IN < 3) crumbs(3, 60); lastWay = w;      // at the end of every swing something comes loose
        }
        place();
        if (floor && planted && !still) s.stand = landed(t - IN);
        if (t >= over) outro.done = true;
      },
      frameAlpha() { return still ? 0 : 1 - clamp(t / 0.6, 0, 1); },
      hudAlpha() { return still ? 0 : 1 - clamp(t / 0.5, 0, 1); },
      view() { fit(); return camera(); },
      draw(R) {
        if (t < 0.9 && !still && game.monster) game.monster.draw(R);
        if (t < 0.5 && !still) game.world.draw(R);
        // the line of ground it all rests on, fading out at the ends
        const q = still ? 1 : clamp((t - 0.4) / 0.8, 0, 1), a = flat ? R.col(s.x - 300) : R.row(s.y - 300), b = flat ? R.col(s.x + 300) : R.row(s.y + 300), at = flat ? R.row(s.y) : R.col(s.x);
        for (let i = a; i <= b; i++) R.put(flat ? i : at, flat ? at : i, flat ? "=" : "|", "dim", q * (1 - Math.abs((2 * (i - a)) / Math.max(1, b - a) - 1)) * 0.8, 1);
        const settle = landing ? (t - IN) / 0.1 : 1;         // from the last moment of the jump to the first on the skull
        if (settle < 1) { scene(R, Object.assign({}, s, { knight: 0 })); F.morph(R, landing, F.parts((q) => scene(q, Object.assign({}, s, { bones: 0 })), [blade(s)]), smooth(settle)); } else scene(R, s);
        if (data.epitaph && t > word) { const l = clamp((t - word) / 0.5, 0, 1); R.word(flat ? s.x : s.x + n[0] * (top + HILT + 25), flat ? s.y - n[1] * (ceiling ? 28 : 34) : s.y + 180, data.epitaph.slice(0, Math.ceil(data.epitaph.length * l)).padEnd(data.epitaph.length, " "), "amber", 0.9); }
        if (!planted) jump(R);
        shieldAway(R);
      }
    };
    // on the floor he lands on the skull: the knees give and take the blow, he stays down on one knee, his head low; then he gets up without hurry
    function landed(q) {
      const up = smooth((q - 0.75) / 1.3);
      return { crouch: (1 - up) * (0.86 + 0.14 * smooth(q / 0.12) + 0.1 * Math.exp(-6 * q) * Math.sin(20 * q)), yaw: lerp(1.05, 0.26, up), bowed: 0.45 * (1 - smooth((q - 1.35) / 0.9)), wind: 1.5 * Math.exp(-3.4 * q) * Math.cos(4.2 * q) };
    }
    function jump(R) {
      const g = gone(), p = there();
      if (t <= UP) {                                         // the knees bend, then push
        const c = stance.pose === "idle" ? smooth(t / 0.4) * (1 - smooth((t - UP + 0.09) / 0.09) * 1.15) : 0;
        F.knight(R, leaving = Object.assign({}, stance, { t: s.t, crouch: c })); return;
      }
      if (!before) {                                         // what he looked like when his feet left the ground, part by part
        const o = leaving || stance; let i = null; before = F.parts((q) => { i = F.knight(q, o); }, [stance.sword || F.knightParts.sword]);
        before.delete(stance.shield || F.knightParts.shield); before.from = way[0];
        if (i && i.shield) thrown = { at: t, x: i.shield[0], y: i.shield[1], mesh: stance.shield || F.knightParts.shield };
      }
      const draw = (q) => hang(q, s, { x: p.x, y: p.y, ang: lean(), limbs: flying(s, g) });
      const w = (t - UP) / 0.2;
      if (w < 1) F.morph(R, before, F.parts(draw, [blade(s)]), smooth(w), p.x - before.from.x, p.y - before.from.y); else draw(R);
    }
    // both hands are needed now: the shield is left behind, and falls
    function shieldAway(R) {
      if (!thrown) return; const q = t - thrown.at; if (q > 1.1) { thrown = null; return; }
      R.model(thrown.mesh, M.chain(M.move(thrown.x - s.face * 170 * q, thrown.y - 260 * q + 750 * q * q, -30), M.rz(-s.face * 5 * q), M.ry(0.6 + 4 * q), M.scale(U, -U, U)), { fade: smooth((q - 0.5) / 0.6), clip: s.clip });
    }
    if (still) outro.update(0);
    return outro;
  };
})();
