/*
  Duel engine and content registry. Loaded by js/duel/index.js after ascii.js
  and the figures. The arena is the screen itself: floor, walls and ceiling are
  its edges. Everything on the canvas is made of ASCII characters (ascii.js).

  Units. The world is about 690 units tall on any screen (game.W x game.H), y
  grows downward. The knight is 134 units tall, his sword reaches about 130.

  =============================================================================
  REGISTRY: how to add content (serpent.js and items.js are worked examples)
  =============================================================================
  RndDuel.registerMonster(id, def)
    def.name               {en, it}, shown over the boss bar and in the arena page
    def.lines              optional {won, paused, lost: {en, it}}: words of the panels for this foe
    def.hint               optional {en, it}: one short line of advice, shown when the fight starts and after a defeat
    def.create(game, level) returns an instance with:
      hp, maxHp, dead       numbers / boolean
      update(dt)            every fixed step (1/120 s) while the fight runs
      draw(R)               models and characters, see ascii.js; whatever leaves the
                            arena is cut off, so a monster can sink into the edges
      hittables()           [{x, y, r, part: "head"|"body", i, id}] circles that sword and
                            arrows can hit; one cut hits each different id once
      damage(n, info)       apply damage, return what was really dealt
      deathSpot()           {edge: "floor"|"left"|"right"|"ceiling", x, y}: where it fell
      target()              optional {x, y, r}: what homing shots aim at (parried shots fly back to it)
      skeleton              optional: name of its bones, see RndDuel.figures.bones in tableau.js
      dying                 optional: true while its death animation plays
      eyes()                optional [{x, y, r}] on screen, for the item that adds googly eyes
      backdrop(R, game)     optional: something faint and huge behind the fight
      on(event, data)       optional: receives every game event
    To attack, a monster calls game.strike({x, y, r, dmg, dx, dy, knock, kind,
    onParry, onBlock, onHit}) or game.spawnShot({x, y, vx, vy, r, mesh, u, dmg,
    hostile: true}). Helpers: game.arena (perimeter path, see world.js),
    game.knight, game.fx, game.sfx(name), game.L(en, it), game.shake(units),
    game.crack(s, amount, width): the edge breaks open at path position s.

  RndDuel.registerLevel(def)
    def.id, def.order (number, sorts the levels), def.numeral ("I", "II"...)
    def.name {en, it}, def.monster (a monster id), def.props (true: moving
    ladders and platforms appear), def.hp (optional health override),
    def.setup(game) (optional, runs when the level starts)

  RndDuel.registerCombo(def)
    def.id, def.name {en, it}, def.hint {en, it} (shown in the armoury while locked)
    def.steps  [ "event" | {ev: "event", if(data, game)} ... ] in order, each
               step at most def.within ms after the previous one
    or def.when(stats, game)  a feat, checked after every event
               (stats: {total, fight, parries, kills, streak, best, wounds, edges})
    def.effect(data, game)    optional, runs when completed; data is the last
               event, so a hit event's data.dmg can still be changed here
    def.unlocks               optional item id

  RndDuel.registerItem(def)
    def.id, def.glyph (one ASCII character for the item slot), def.name {en, it},
    def.desc {en, it}, def.silly (true: no use whatsoever)
    def.mods   { name: v => newValue }  values the game asks for:
               parryWindow (s), jump, run, reach, draw (bow speed) (multipliers),
               airJumps, armour (multiplier on wounds), knock,
               "dmg:sword", "dmg:arrow", "dmg:reflect" (multipliers)
    def.on     { event: (data, game) => {} }  optional
    def.draw(R, knight, game)                 optional, world space
    def.mesh   { sword | arrow: a cloud }     optional: replaces that model

  EVENTS (game.emit): swing, swordHit, arrowHit, reflectHit, cut, shieldUp,
    block, parry, bowDraw, arrow, jump, land, wrap, climb, ceiling, hurt,
    fall, kill, levelStart, combo, unlock, streak, pogo. Every event's data has
    t (seconds of fight time). Hit events carry dmg, part, x, y and are emitted
    before the damage is applied, so handlers may change data.dmg.

  THE PAGE AROUND IT (js/arena.js, arena.html)
    RndDuel.start({ level, again, from, onEnd })   opens the duel above the page. level: index of the foe, or
               nothing for the next one; again: wake them all, next round; from: gets the focus back;
               onEnd: the duel is gone. Who has never fought sees the controls first. null without WebGL2
    RndDuel.progress()      everything the page shows: foes, trophies, items, totals (see further down)
    RndDuel.wear(id, on), RndDuel.forget(), RndDuel.keyRows()

  ORDER OF THINGS: intro (first time only) > play > dying > outro (the closing scene of tableau.js, by
  itself) > won: the scene stays on the screen and the panel at its foot proposes the next foe.

  Saved in localStorage: rnd-duel-items, -off (items put away), -damage, -level (highest level reached
  in this round), -round, -best, -muted, -stats (the book: { v, foes: { id: { won, lost, clean, best } },
  parries, time, done: the last round in which all of them fell }).
  =============================================================================
*/
(function () {
  "use strict";
  const D = (window.RndDuel = window.RndDuel || {});
  if (D.start || !D.ascii) return;
  const { M, rgb } = D.ascii, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;

  // Mouse mapping in one place: swap the two numbers to swap the buttons.
  // (MouseEvent.button: 0 = left, 2 = right.) Pressing both within `chord` ms draws the bow.
  const CONTROLS = {
    sword: 0,
    shield: 2,
    chord: 130,
    keys: {
      left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
      up: ["KeyW", "ArrowUp"], down: ["KeyS", "ArrowDown"],
      jump: ["Space"], pause: ["Escape"], mute: ["KeyM"]
    }
  };
  D.CONTROLS = CONTROLS;

  // ---- registry -----------------------------------------------------------------
  const monsters = {}, levels = [], combos = [], items = {}, itemOrder = [];
  D.registerMonster = (id, def) => { monsters[id] = Object.assign({ id }, def); };
  D.registerLevel = (def) => {
    const i = levels.findIndex((l) => l.id === def.id);
    if (i >= 0) levels.splice(i, 1);
    levels.push(def);
    levels.sort((a, b) => (a.order || 0) - (b.order || 0));
  };
  D.registerCombo = (def) => { combos.push(def); };
  D.registerItem = (def) => { if (!items[def.id]) itemOrder.push(def.id); items[def.id] = def; };
  D.registry = { monsters, levels, combos, items, itemOrder };

  // ---- small helpers ------------------------------------------------------------
  const isIt = () => document.documentElement.classList.contains("lang-it");
  const L = (en, it) => (isIt() ? it : en);
  const tr = (o) => (o ? (isIt() ? o.it || o.en : o.en) : "");
  // the canvas speaks ASCII only: accents become a trailing apostrophe, as typewriters did
  const plain = (s) => s.replace(/[àèéìòùÀÈÉÌÒÙ]/g, (c) => ({ à: "a", è: "e", é: "e", ì: "i", ò: "o", ù: "u", À: "A", È: "E", É: "E", Ì: "I", Ò: "O", Ù: "U" })[c] + "'").replace(/[·]/g, "/");
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const approach = (v, t, step) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));
  const rnd = (a, b) => a + Math.random() * (b - a);
  // what a browser refuses to store is remembered here, until the page is closed
  const kept = {};
  const store = {
    get(k, d) { try { const v = k in kept ? kept[k] : localStorage.getItem("rnd-duel-" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { const s = JSON.stringify(v); try { localStorage.setItem("rnd-duel-" + k, s); delete kept[k]; } catch (e) { kept[k] = s; } },
    drop(k) { delete kept[k]; try { localStorage.removeItem("rnd-duel-" + k); } catch (e) { /* nothing was there */ } }
  };
  const list = (k) => { const v = store.get(k, []); return Array.isArray(v) ? v : []; };
  D.util = { L, tr, plain, angDiff, approach, rnd, clamp, lerp, store, isIt };

  // the book of past duels
  const book = () => { const b = store.get("stats", null); return b && b.v === 1 && b.foes ? b : { v: 1, foes: {}, parries: 0, time: 0, done: 0 }; };
  const roundNow = () => Math.max(1, +store.get("round", 1) || 1), levelNow = () => clamp(+store.get("level", 0) || 0, 0, levels.length - 1);
  const nextRound = () => { store.set("round", roundNow() + 1); store.set("level", 0); };
  const clock = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

  // ---- sound: everything synthesized, nothing downloaded --------------------------
  // LOUD is the volume of the whole; a limiter keeps a pile-up of blows from hurting anybody's ears
  const LOUD = 1.4;
  class Sfx {
    constructor(muted) { this.muted = !!muted; this.ctx = null; }
    init() {
      if (this.ctx) { this.wake(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : LOUD;
      const lim = this.ctx.createDynamicsCompressor();
      lim.threshold.value = -12; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.16;
      this.out.connect(lim); lim.connect(this.ctx.destination);
      const n = this.ctx.sampleRate, b = this.ctx.createBuffer(1, n, n), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.wake();
    }
    // Safari may hand over a context that is asleep, and any browser can put one to sleep later (a call, headphones unplugged)
    wake() { try { const p = this.ctx.state !== "running" && this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* no sound, then */ } }
    setMuted(m) {
      this.muted = m;
      if (this.out) this.out.gain.setTargetAtTime(m ? 0 : LOUD, this.ctx.currentTime, 0.02);
    }
    tone(f, dur, o) {
      const c = this.ctx; if (!c || this.muted) return;
      o = o || {};
      const t0 = c.currentTime + (o.at || 0), osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || "sine";
      osc.frequency.setValueAtTime(f, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(o.vol || 0.1, t0 + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.out);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    }
    noise(dur, o) {
      const c = this.ctx; if (!c || this.muted || !this.noiseBuf) return;
      o = o || {};
      const t0 = c.currentTime + (o.at || 0), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noiseBuf; s.loop = true;
      const vol = (o.vol || 0.1) * 2;                        // the filter throws away most of a noise: give some back
      fl.type = o.type || "bandpass";
      fl.frequency.setValueAtTime(o.f || 1200, t0);
      if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
      fl.Q.value = o.q || 1;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(fl); fl.connect(g); g.connect(this.out);
      s.start(t0, Math.random() * 0.4); s.stop(t0 + dur + 0.03);
    }
    play(name) {
      if (!this.ctx || this.muted) return;
      const semis = (base, list, dur, vol, step, type) =>
        list.forEach((s, i) => this.tone(base * Math.pow(2, s / 12), dur, { type: type || "triangle", vol, at: i * step }));
      switch (name) {
        case "swing": this.noise(0.15, { f: 900, to: 2800, q: 0.9, vol: 0.11 }); break;
        case "hit": this.tone(480, 0.11, { type: "square", vol: 0.035, to: 240 }); this.noise(0.08, { f: 3000, q: 2, vol: 0.11 }); break;
        case "head": this.tone(700, 0.2, { type: "triangle", vol: 0.1, to: 350 }); this.noise(0.1, { f: 4200, q: 3, vol: 0.11 }); break;
        case "tink": this.tone(1900, 0.08, { type: "triangle", vol: 0.05 }); break;
        case "block": this.noise(0.12, { f: 520, q: 1.2, vol: 0.2, type: "lowpass" }); this.tone(170, 0.1, { type: "square", vol: 0.03, to: 120 }); break;
        case "parry": this.tone(1320, 0.36, { type: "triangle", vol: 0.1 }); this.tone(1980, 0.3, { vol: 0.05, at: 0.02 }); this.noise(0.05, { f: 5200, q: 4, vol: 0.08 }); break;
        case "draw": this.noise(0.45, { f: 300, to: 900, q: 4, vol: 0.16, attack: 0.09 }); break;
        case "drawn": this.tone(880, 0.05, { type: "triangle", vol: 0.03 }); break;
        case "loose": this.tone(220, 0.16, { type: "sawtooth", vol: 0.04, to: 110 }); this.noise(0.08, { f: 1800, q: 1, vol: 0.06 }); break;
        case "jump": this.noise(0.07, { f: 700, q: 1, vol: 0.05 }); break;
        case "jump2": this.noise(0.12, { f: 1400, to: 3000, q: 2, vol: 0.05 }); break;
        case "land": this.noise(0.07, { f: 260, q: 1, vol: 0.14, type: "lowpass" }); break;
        case "grab": this.tone(330, 0.05, { type: "square", vol: 0.02 }); break;
        case "hurt": this.tone(140, 0.25, { type: "sawtooth", vol: 0.06, to: 70 }); this.noise(0.12, { f: 400, q: 0.8, vol: 0.11, type: "lowpass" }); break;
        case "rattle": for (let i = 0; i < 6; i++) this.noise(0.03, { f: 2300 + i * 110, q: 6, vol: 0.12, at: i * 0.055 }); break;
        case "hiss": this.noise(0.45, { f: 5200, q: 0.7, vol: 0.026, type: "highpass" }); break;
        case "spit": this.noise(0.1, { f: 1400, to: 600, q: 2, vol: 0.07 }); break;
        case "sweep": this.noise(0.6, { f: 180, to: 640, q: 1, vol: 0.2, type: "lowpass" }); break;
        case "unlock": semis(587.33, [0, 4, 7, 12], 0.5, 0.06, 0.08); break;
        case "combo": semis(880, [0, 7], 0.18, 0.04, 0.05); break;
        case "win": semis(293.66, [0, 7, 12, 19], 1.4, 0.06, 0.14); break;
        case "lose": semis(220, [0, -3, -7], 0.9, 0.07, 0.22, "sine"); break;
        case "thunk": this.tone(92, 0.32, { vol: 0.2, to: 46 }); this.noise(0.18, { f: 700, q: 1, vol: 0.14, type: "lowpass" }); break;
        case "phase": this.tone(110, 0.6, { type: "sawtooth", vol: 0.04, to: 82 }); this.noise(0.5, { f: 2600, q: 3, vol: 0.04 }); break;
        case "squeak": this.tone(1500, 0.09, { type: "square", vol: 0.025, to: 2100 }); break;
        case "roar": this.tone(96, 1.1, { type: "sawtooth", vol: 0.12, to: 44, attack: 0.06 }); this.tone(143, 0.9, { type: "square", vol: 0.04, to: 61, attack: 0.05 }); this.noise(1.0, { f: 700, to: 180, q: 0.7, vol: 0.22, type: "lowpass", attack: 0.05 }); break;
        case "burst": this.noise(0.42, { f: 420, to: 90, q: 0.8, vol: 0.30, type: "lowpass" }); this.tone(74, 0.3, { vol: 0.16, to: 38 }); break;
        case "rumble": this.noise(0.55, { f: 120, to: 260, q: 1, vol: 0.42, type: "lowpass", attack: 0.12 }); break;
        case "bite": this.noise(0.06, { f: 2400, q: 1.5, vol: 0.2 }); this.tone(210, 0.12, { type: "square", vol: 0.06, to: 90 }); break;
        case "clang": this.tone(523, 0.5, { type: "triangle", vol: 0.1, to: 500 }); this.tone(1318, 0.4, { type: "sine", vol: 0.05 }); this.noise(0.06, { f: 3800, q: 2, vol: 0.12 }); break;
        case "whoosh": this.noise(0.3, { f: 500, to: 2200, q: 0.8, vol: 0.12 }); break;
        case "tick": this.tone(1150, 0.04, { type: "square", vol: 0.03 }); this.noise(0.02, { f: 5000, q: 4, vol: 0.06 }); break;
        case "tock": this.tone(780, 0.05, { type: "square", vol: 0.035 }); this.noise(0.02, { f: 3600, q: 4, vol: 0.06 }); break;
        case "bell": this.tone(392, 1.8, { type: "sine", vol: 0.12 }); this.tone(1046, 1.2, { type: "sine", vol: 0.05 }); this.tone(1661, 0.7, { type: "triangle", vol: 0.025 }); break;
        case "zap": this.tone(1900, 0.1, { type: "sawtooth", vol: 0.035, to: 300 }); this.noise(0.06, { f: 6000, q: 1, vol: 0.05, type: "highpass" }); break;
        case "gate": this.noise(0.28, { f: 900, to: 300, q: 5, vol: 0.12 }); this.tone(120, 0.2, { type: "square", vol: 0.04, to: 90 }); break;
        case "buzz": this.tone(172, 0.75, { type: "sawtooth", vol: 0.06, to: 138, attack: 0.1 }); this.tone(181, 0.75, { type: "sawtooth", vol: 0.05, to: 147, attack: 0.1 }); this.noise(0.5, { f: 900, q: 6, vol: 0.05, attack: 0.1 }); break;
        case "streak": semis(659.25, [0, 5], 0.2, 0.035, 0.05); break;
        case "cluck": this.tone(760, 0.05, { type: "sawtooth", vol: 0.04, to: 980 }); this.tone(620, 0.09, { type: "sawtooth", vol: 0.04, to: 420, at: 0.06 }); break;
        default: break;
      }
    }
    close() { try { if (this.ctx) this.ctx.close(); } catch (e) { /* already closed */ } this.ctx = null; }
  }

  // ---- sparks, thrown characters, floating words ------------------------------------
  class Fx {
    constructor(game) { this.g = game; this.clear(); }
    clear() { this.parts = []; this.chars = []; this.words = []; this.rings = []; this.banner = null; }
    // points of light
    spark(x, y, n, color, speed, o) {
      o = o || {};
      const c = typeof color === "string" ? rgb(color) : color || rgb("fg"), k = this.g.reduce ? 0.5 : 1;
      for (let i = 0; i < n * k; i++) {
        const a = o.a != null ? o.a + rnd(-0.6, 0.6) : Math.random() * TAU, v = (speed || 300) * (0.3 + Math.random() * 0.9);
        this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.2, 0.55) * (o.life || 1), max: 0.5, c, g: o.g || 0 });
      }
      if (this.parts.length > 420) this.parts.splice(0, this.parts.length - 420);
    }
    // characters torn from an edge: they fly along (nx, ny) and fall back
    chips(x, y, n, nx, ny, speed, color, set) {
      const s = set || "#%*+=:'", k = this.g.reduce ? 0.5 : 1;
      for (let i = 0; i < n * k; i++) {
        const v = (speed || 420) * (0.35 + Math.random() * 0.8), w = rnd(-0.75, 0.75);
        this.chars.push({ x: x + rnd(-14, 14), y: y + rnd(-6, 6), vx: nx * v - ny * v * w, vy: ny * v + nx * v * w, nx, ny, life: rnd(0.5, 1.05), ch: s[(Math.random() * s.length) | 0], color: color || "dim" });
      }
      if (this.chars.length > 260) this.chars.splice(0, this.chars.length - 260);
    }
    word(x, y, text, color, life) {
      this.words.push({ x, y, text: plain(String(text)), color: color || "fg", life: life || 0.95, max: life || 0.95 });
      if (this.words.length > 18) this.words.shift();
    }
    ring(x, y, r0, r1, life, color) { this.rings.push({ x, y, r0, r1, life, max: life, c: rgb(color || "fg") }); }
    show(title, sub, life) { this.banner = { title: plain(title), sub: plain(sub || ""), life: life || 2.6, max: life || 2.6 }; }
    update(dt) {
      for (const p of this.parts) { p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; }
      this.parts = this.parts.filter((p) => p.life > 0);
      for (const p of this.chars) { p.life -= dt; p.vx -= p.nx * 1500 * dt; p.vy -= p.ny * 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      this.chars = this.chars.filter((p) => p.life > 0);
      for (const w of this.words) { w.life -= dt; w.y -= 62 * dt * (w.life / w.max); }
      this.words = this.words.filter((w) => w.life > 0);
      for (const r of this.rings) r.life -= dt;
      this.rings = this.rings.filter((r) => r.life > 0);
      if (this.banner) { this.banner.life -= dt; if (this.banner.life <= 0) this.banner = null; }
    }
    draw(R) {
      const list = [];
      const dot = (x, y, c, k) => list.push(x, y, 70, 0, 0, 1, c[0] * k, c[1] * k, c[2] * k, 1);
      for (const p of this.parts) {
        const k = clamp(p.life / 0.25, 0.15, 1), l = 0.014;
        dot(p.x, p.y, p.c, k); dot(p.x - p.vx * l, p.y - p.vy * l, p.c, k * 0.7); dot(p.x - p.vx * l * 2, p.y - p.vy * l * 2, p.c, k * 0.4);
      }
      for (const r of this.rings) {
        const k = 1 - r.life / r.max, rad = lerp(r.r0, r.r1, 1 - (1 - k) * (1 - k)), n = Math.min(160, Math.ceil(rad * 0.9));
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU; dot(r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad, r.c, 1 - k); }
      }
      if (list.length) R.points(list, 2.6);
      for (const p of this.chars) R.put(R.col(p.x), R.row(p.y), p.ch, p.color, clamp(p.life * 2.4, 0, 1), 2);
      for (const w of this.words) R.word(w.x, w.y, w.text, w.color, clamp((w.life / w.max) * 2.4, 0, 1));
    }
    drawBanner(R, W, H) {
      const b = this.banner; if (!b) return;
      const k = 1 - b.life / b.max, a = clamp(Math.min(k * 9, b.life * 2.4), 0, 1), n = Math.ceil(b.title.length * clamp(k * 7, 0, 1));
      const t = b.title.slice(0, n) + (n < b.title.length ? "_" : "");
      R.word(W / 2 - 0.01, H * 0.27, "-=[ " + t.padEnd(b.title.length, " ") + " ]=-", "fg", a);
      if (b.sub) R.word(W / 2, H * 0.27 + 44, b.sub, "dim", a);
    }
  }

  // ---- the game ---------------------------------------------------------------------
  const STEP = 1 / 120, VIEW = 690;
  const RANKS = [[5, "warm", "caldo"], [10, "fierce", "feroce"], [18, "pitiless", "spietato"], [28, "scandalous", "scandaloso"], [40, "illegal in most kingdoms", "illegale in quasi tutti i regni"]];
  let G = null;

  class Game {
    constructor(opts) {
      this.opts = opts;
      this.reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      this.time = 0;
      this.mode = "intro";
      this.timeScale = 1;
      this.freeze = 0;
      this.shakeAmt = 0;
      this.lean = { x: 0, y: 0 };
      this.input = { keys: {}, btn: { sword: false, shield: false }, btnT: { sword: -9, shield: -9 }, px: innerWidth / 2, py: innerHeight / 2 };
      this.owned = new Set(list("items").filter((id) => items[id]));
      this.off = new Set(list("off"));
      this.stats = { total: +store.get("damage", 0) || 0, best: +store.get("best", 0) || 0, fight: 0, parries: 0, kills: 0, streak: 0, wounds: 0, edges: new Set() };
      this.reached = levelNow();
      this.round = roundNow();
      this.outro = null;                                     // the closing scene, for as long as it is on the screen
      this.run = null;                                       // what is written in the book when this fight ends
      this.log = [];
      this.shots = [];
      this.cracks = [];
      this.streakT = 0;
      this.sfxr = new Sfx(store.get("muted", false));
      this.fx = new Fx(this);
      this.listeners = [];
      this.levelIndex = 0;
      this.pad = 17;
      this.arena = new D.Arena();
      this.buildDom();
      if (!this.R) return;
      this.resize(true);
      this.world = new D.World(this);
      this.knight = new D.Knight(this);
      this.monster = null;
      this.level = null;
      this.listen();
      this.dust = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.3, 1), ch: ".,'`:"[(Math.random() * 5) | 0] }));
      this.last = 0;
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }

    // ---- page layer, scroll lock, focus ----
    buildDom() {
      const el = (this.el = document.createElement("div"));
      el.className = "rnd-duel";
      el.tabIndex = -1;
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", L("Duel", "Duello"));
      const make = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
      this.cv = make("canvas", "rnd-duel__cv");
      this.cv.setAttribute("aria-hidden", "true");
      this.type = { cell: 10 };                              // the size of the letters, see resize
      this.R = D.ascii.create(this.cv, this.type);
      if (!this.R) return;
      const hud = (this.hudEl = make("div", "rnd-duel__hud"));
      hud.setAttribute("aria-hidden", "true");
      this.hudMe = make("div", "rnd-hud rnd-hud--me"); this.hudFoe = make("div", "rnd-hud rnd-hud--foe"); this.hudHits = make("div", "rnd-hud rnd-hud--hits");
      hud.append(this.hudMe, this.hudFoe, this.hudHits);
      this.panelEl = make("div", "rnd-duel__panel");
      this.panelEl.hidden = true;
      this.liveEl = make("div", "rnd-sr");
      this.liveEl.setAttribute("aria-live", "polite");
      el.append(this.cv, hud, this.panelEl, this.liveEl);
      this.inerted = [];
      for (const c of Array.from(document.body.children)) {
        if (c.tagName === "SCRIPT" || c.hasAttribute("inert")) continue;
        c.setAttribute("inert", "");
        this.inerted.push(c);
      }
      document.body.appendChild(el);
      document.documentElement.classList.add("rnd-duel-lock");
      void el.offsetWidth;                                   // start the fade even in a background tab
      el.classList.add("is-on");
      el.focus({ preventScroll: true });
    }

    on(target, type, fn, opt) { target.addEventListener(type, fn, opt); this.listeners.push([target, type, fn, opt]); }

    listen() {
      const keyAction = (code) => {
        for (const a in CONTROLS.keys) if (CONTROLS.keys[a].indexOf(code) >= 0) return a;
        return null;
      };
      this.on(window, "keydown", (e) => {
        const a = keyAction(e.code);
        if (!a) return;
        const panel = !this.panelEl.hidden;
        if (a === "pause") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.onEscape(); return; }      // held down it must not run through the panels
        if (a === "mute") { e.preventDefault(); this.toggleMute(); return; }
        if (panel) return;                                   // let buttons in a panel take Space and arrows
        e.preventDefault();
        if (e.repeat) return;
        this.input.keys[a] = true;
        this.sfxr.init();
        if (this.mode === "play") this.knight.key(a, true);
      }, true);
      this.on(window, "keyup", (e) => {
        const a = keyAction(e.code);
        if (!a || a === "pause" || a === "mute") return;
        if (this.input.keys[a]) { this.input.keys[a] = false; this.knight.key(a, false); }
      }, true);
      const which = (b) => (b === CONTROLS.sword ? "sword" : b === CONTROLS.shield ? "shield" : null);
      this.on(window, "mousedown", (e) => {
        this.pointer(e);
        if (this.mode === "outro") { e.preventDefault(); this.outro.skip(); return; }
        if (!this.panelEl.hidden || this.mode !== "play") return;
        e.preventDefault();
        const w = which(e.button);
        if (!w) return;
        this.sfxr.init();
        this.input.btn[w] = true;
        this.input.btnT[w] = this.time;
        this.knight.button(w, true);
      }, true);
      this.on(window, "mouseup", (e) => {
        const w = which(e.button);
        if (!w || !this.input.btn[w]) return;
        this.input.btn[w] = false;
        this.knight.button(w, false);
      }, true);
      this.on(window, "mousemove", (e) => {
        this.pointer(e);
        // a button released outside the window never sends mouseup: resync from e.buttons
        for (const w of ["sword", "shield"]) {
          const bit = CONTROLS[w] === 0 ? 1 : CONTROLS[w] === 2 ? 2 : 4;
          if (this.input.btn[w] && !(e.buttons & bit)) { this.input.btn[w] = false; this.knight.button(w, false); }
        }
      }, true);
      this.on(window, "contextmenu", (e) => e.preventDefault(), true);
      this.on(this.el, "wheel", (e) => { if (!e.target.closest || !e.target.closest(".rnd-duel__panel")) e.preventDefault(); }, { passive: false });
      this.on(this.el, "touchmove", (e) => e.preventDefault(), { passive: false });
      this.on(window, "blur", () => this.releaseAll());
      this.on(document, "visibilitychange", () => { this.releaseAll(); if (document.hidden && this.mode === "play") this.pause(); });
      this.on(window, "resize", () => this.resize(false));
    }

    pointer(e) { this.input.px = e.clientX; this.input.py = e.clientY; }
    releaseAll() {
      for (const a in this.input.keys) if (this.input.keys[a]) { this.input.keys[a] = false; this.knight && this.knight.key(a, false); }
      for (const w of ["sword", "shield"]) if (this.input.btn[w]) { this.input.btn[w] = false; this.knight && this.knight.button(w, false); }
    }

    resize(first) {
      const w = Math.max(320, document.documentElement.clientWidth || innerWidth);
      const h = Math.max(240, innerHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!first && w === this.pw && h === this.ph && dpr === this.dpr) return;
      const old = first ? null : { L: this.arena.L, R: this.arena.R, T: this.arena.T, B: this.arena.B };
      this.pw = w; this.ph = h; this.dpr = dpr;
      this.S = Math.max(0.5, Math.min(h / VIEW, w / 1040));  // screen pixels per world unit
      this.W = w / this.S; this.H = h / this.S;
      this.type.cell = Math.max(7, (this.S * VIEW) / 94);    // always as many of them to a knight, unless they get too small to be read
      this.R.resize(w, h, dpr);
      this.arena.set(this.W, this.H, this.pad);
      this.layGround();
      if (old) {
        const A = this.arena;
        const mx = (x) => A.L + ((x - old.L) / (old.R - old.L)) * (A.R - A.L);
        const my = (y) => A.T + ((y - old.T) / (old.B - old.T)) * (A.B - A.T);
        this.knight && this.knight.remap(mx, my, old);
        this.monster && this.monster.remap && this.monster.remap(mx, my, old);
        this.world && this.world.remap(mx, my);
        this.cracks = [];
        for (const s of this.shots) { s.x = mx(s.x); s.y = my(s.y); }
        this.makeRoom();
      }
    }

    // ---- helpers for content ----
    L(en, it) { return L(en, it); }
    sfx(name) { this.sfxr.play(name); }
    shake(n) { if (!this.reduce) this.shakeAmt = Math.max(this.shakeAmt, n); }
    has(id) { return this.owned.has(id) && !this.off.has(id); }
    mod(name, base) {
      let v = base;
      for (const id of this.owned) { if (this.off.has(id)) continue; const m = items[id] && items[id].mods && items[id].mods[name]; if (m) v = m(v); }
      return v;
    }
    mesh(kind) {
      let m = null;
      for (const id of this.owned) if (!this.off.has(id) && items[id] && items[id].mesh && items[id].mesh[kind]) m = items[id].mesh[kind];
      return m;
    }
    aimWorld() { return { x: this.input.px / this.S, y: this.input.py / this.S }; }
    announce(text) { this.liveEl.textContent = ""; setTimeout(() => { if (this.liveEl) this.liveEl.textContent = text; }, 30); }
    crack(s, amount, width) {
      const A = this.arena, c = this.cracks.find((q) => Math.abs(A.gap(q.s, s)) < 24);
      if (c) { c.k = Math.max(c.k, amount); c.w = Math.max(c.w, width || 60); c.s = s; } else this.cracks.push({ s, k: amount, w: width || 60 });
    }

    // ---- events, combos, items ----
    emit(ev, data) {
      data = data || {};
      data.t = this.time;
      data.ev = ev;
      const entry = { ev, t: this.time, data };
      this.log.push(entry);
      if (this.log.length > 32) this.log.shift();
      if (this.emitting > 4) return data;
      this.emitting = (this.emitting || 0) + 1;
      try {
        for (const c of combos) if (c.steps && this.comboDone(c)) this.comboFire(c, data);
        for (const id of this.owned) { if (this.off.has(id)) continue; const h = items[id] && items[id].on && items[id].on[ev]; if (h) h(data, this); }
        if (this.monster && this.monster.on) this.monster.on(ev, data);
        if (ev !== "combo" && ev !== "unlock") this.checkFeats(data);
      } finally { this.emitting--; }
      return data;
    }
    checkFeats(data) {
      for (const c of combos) {
        if (c.when && (!c.unlocks || !this.owned.has(c.unlocks)) && !c._fired && c.when(this.stats, this)) { c._fired = true; this.comboFire(c, data || {}); }
      }
    }
    comboDone(c) {
      const n = c.steps.length, log = this.log;
      const ok = (step, e) => (typeof step === "string" ? e.ev === step : e.ev === step.ev && (!step.if || step.if(e.data, this)));
      let idx = log.length - 1;
      if (idx < 0 || !ok(c.steps[n - 1], log[idx])) return false;
      let tNext = log[idx].t;
      const win = (c.within || 400) / 1000;
      for (let j = n - 2; j >= 0; j--) {
        let found = -1;
        for (let k = idx - 1; k >= 0; k--) {
          if (tNext - log[k].t > win) break;
          if (ok(c.steps[j], log[k])) { found = k; break; }
        }
        if (found < 0) return false;
        idx = found;
        tNext = log[found].t;
      }
      if (c._lastStart && c._lastStart === log[idx]) return false;   // each chain counts once
      c._lastStart = log[idx];
      return true;
    }
    comboFire(c, data) {
      if (c.effect) c.effect(data, this);
      const k = this.knight, cx = k.center();
      if (c.name) this.fx.word(cx.x, cx.y - 128, tr(c.name).toLowerCase(), "amber", 1.5);
      this.sfx("combo");
      if (c.unlocks && items[c.unlocks] && !this.owned.has(c.unlocks)) this.unlock(c.unlocks);
      this.emit("combo", { id: c.id });
    }
    unlock(id) {
      const it = items[id];
      this.owned.add(id);
      this.off.delete(id);
      if (this.run) this.run.items.push(id);
      store.set("items", Array.from(this.owned));
      store.set("off", Array.from(this.off));
      this.fx.show(L("new item: ", "nuovo oggetto: ") + tr(it.name).toLowerCase(), tr(it.desc), 3.6);
      this.announce(L("New item: ", "Nuovo oggetto: ") + tr(it.name) + ". " + tr(it.desc));
      this.sfx("unlock");
      this.emit("unlock", { id });
    }
    // hits in a row without being wounded, or pausing for too long
    bump(x, y) {
      const st = this.stats;
      st.streak++; this.streakT = 2.8;
      if (st.streak > st.best) { st.best = st.streak; store.set("best", st.best); }
      const r = RANKS.find((q) => q[0] === st.streak);
      if (r) { this.fx.word(x, y - 70, L(r[1], r[2]), "gold", 1.3); this.sfx("streak"); this.emit("streak", { n: st.streak }); }
    }

    // ---- damage both ways ----
    dealDamage(info) {
      const m = this.monster;
      if (!m || m.dead) return 0;
      info.dmg *= this.mod("dmg:" + info.src, 1);
      this.emit(info.src === "sword" ? "swordHit" : info.src === "arrow" ? "arrowHit" : "reflectHit", info);
      const head = info.part === "head", dealt = m.damage(Math.max(1, Math.round(info.dmg)), info);
      if (dealt > 0) {
        this.stats.total += dealt;
        this.stats.fight += dealt;
        store.set("damage", Math.round(this.stats.total));
        this.fx.word(info.x + rnd(-16, 16), info.y - 30, String(Math.round(dealt)), head ? "gold" : "fg");
        this.fx.spark(info.x, info.y, head ? 16 : 10, head ? "gold" : "fg", 520, { g: 500 });
        this.sfx(head ? "head" : "hit");
        this.freeze = Math.max(this.freeze, info.src === "sword" ? 0.05 : 0.02);
        this.shake(info.src === "sword" ? 6 : 3);
        this.bump(info.x, info.y);
        this.checkFeats({});
      }
      if (m.hp <= 0 && !m.dead) m.dead = true;
      if (m.dead && this.mode === "play") this.onMonsterDown();
      return dealt;
    }

    // a monster's blow reaches for the knight: hit, block, parry or miss
    strike(atk) {
      const k = this.knight;
      if (this.mode !== "play" || k.dead) return "miss";
      const c = k.center();
      if (Math.hypot(c.x - atk.x, c.y - atk.y) > K_RADIUS + (atk.r || 24)) {
        const u = k.upVec();                                 // legs and head count too, a little less
        const near = [-42, 40].some((o) => Math.hypot(c.x + u.x * o - atk.x, c.y + u.y * o - atk.y) <= K_RADIUS * 0.6 + (atk.r || 24));
        if (!near) return "miss";
      }
      if (k.inv > 0) return "miss";
      const dx = atk.dx || 0, dy = atk.dy || 0, from = Math.atan2(-dy, -dx);          // where the blow comes from
      const sh = { x: c.x + Math.cos(k.aimA) * 40, y: c.y + Math.sin(k.aimA) * 40 };
      if (k.shieldUp() && Math.abs(angDiff(from, k.aimA)) < 1.4) {
        if (k.parryOpen()) {
          this.stats.parries++; if (this.run) this.run.parries++;
          k.inv = Math.max(k.inv, 0.25);
          k.glint = 1;
          this.fx.spark(sh.x, sh.y, 26, "gold", 700);
          this.fx.ring(sh.x, sh.y, 10, 120, 0.35, "gold");
          this.fx.word(c.x, c.y - 100, L("parry", "parata"), "gold", 1.1);
          this.sfx("parry");
          this.freeze = Math.max(this.freeze, 0.09);
          this.shake(8);
          this.emit("parry", { kind: atk.kind, x: sh.x, y: sh.y });
          if (atk.onParry) atk.onParry();
          return "parry";
        }
        this.emit("block", { kind: atk.kind });
        this.sfx("block");
        this.fx.spark(sh.x, sh.y, 9, "dim", 320);
        k.hurt(Math.round((atk.dmg || 10) * 0.2), dx, dy, (atk.knock || 420) * 0.4, "block");
        if (atk.onBlock) atk.onBlock();
        return "block";
      }
      const dmg = Math.max(1, Math.round((atk.dmg || 10) * this.mod("armour", 1)));
      this.stats.wounds++;
      this.stats.streak = 0;
      this.emit("hurt", { kind: atk.kind, dmg });
      this.sfx("hurt");
      this.shake(14);
      this.fx.spark(c.x, c.y, 18, "ember", 460, { g: 700 });
      this.fx.word(c.x, c.y - 90, "-" + dmg, "ember", 1);
      k.hurt(dmg, dx, dy, atk.knock || 520, "hit");
      if (atk.onHit) atk.onHit();
      return "hit";
    }

    spawnShot(s) {
      s.life = s.life == null ? 4 : s.life;
      s.r = s.r || 14;
      this.shots.push(s);
      return s;
    }

    swordSweep(k, sw) {
      const c = k.center(), reach = (sw.n === 2 ? 158 : 130) * this.mod("reach", 1), arc = sw.n === 2 ? 0.55 : 1.35;
      const inSector = (x, y, r) => {
        const dx = x - c.x, dy = y - c.y, dd = Math.hypot(dx, dy);
        if (dd > reach + r) return false;
        if (dd < r + 22) return true;
        return Math.abs(angDiff(Math.atan2(dy, dx), sw.aimW)) <= arc + Math.asin(Math.min(1, r / dd));
      };
      const m = this.monster;
      if (m && !m.dead) {
        const best = {};
        for (const h of m.hittables()) {
          const id = "m" + (h.id == null ? "" : h.id);
          if (sw.hit.has(id) || !inSector(h.x, h.y, h.r)) continue;
          const d = Math.hypot(h.x - c.x, h.y - c.y), b = best[id];
          if (!b || (h.part === "head" && b.h.part !== "head") || (h.part === b.h.part && d < b.d)) best[id] = { h, d };
        }
        for (const id in best) {
          const h = best[id].h, d = best[id].d || 1, q = Math.max(0, Math.min(1, (d - h.r * 0.6) / d));
          sw.hit.add(id);
          this.dealDamage({ src: "sword", n: sw.n, dmg: (sw.n === 2 ? 32 : 22) * (h.part === "head" ? 1.5 : 1), x: lerp(c.x, h.x, q), y: lerp(c.y, h.y, q), part: h.part, i: h.i, id: h.id, dir: sw.aimW });
          if (k.airborne() && this.mode === "play") k.pogo(sw);
        }
      }
      for (const s of this.shots) {
        if (!s.hostile || s.dead || s.solid || !inSector(s.x, s.y, s.r)) continue;
        s.dead = true;
        this.fx.spark(s.x, s.y, 9, "amber", 340);
        this.sfx("tink");
        this.emit("cut", { x: s.x, y: s.y });
      }
    }

    updateShots(dt) {
      const A = this.arena, m = this.monster;
      for (const s of this.shots) {
        if (s.dead) continue;
        s.life -= dt;
        if (s.life <= 0) { s.dead = true; continue; }
        if (s.stuck) continue;
        const px = s.x, py = s.y;
        if (s.steer) s.steer(s, dt, this);
        if (s.home && m && !m.dead) {
          const h = m.target ? m.target() : m.hittables().find((q) => q.part === "head");
          if (h) {
            const a = Math.atan2(h.y - s.y, h.x - s.x), sp = Math.hypot(s.vx, s.vy), cur = Math.atan2(s.vy, s.vx);
            const na = cur + clamp(angDiff(a, cur), -4 * dt, 4 * dt);
            s.vx = Math.cos(na) * sp; s.vy = Math.sin(na) * sp;
          }
        }
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.spin = (s.spin || 0) + dt * 7;
        const v = Math.hypot(s.vx, s.vy) || 1;
        if (s.hostile) {
          const r = this.strike({ x: s.x, y: s.y, r: s.r, dmg: s.dmg, dx: s.vx / v, dy: s.vy / v, knock: s.knock || 300, kind: s.kind || "shot" });
          if (r === "parry" && !s.solid) {
            // a parried shot flies back where it came from
            s.hostile = false; s.src = "reflect"; s.vx *= -1.3; s.vy *= -1.3; s.dmg = (s.dmg || 8) * 3; s.home = true; s.life = 3; s.tint = [1.5, 1.2, 0.6];
          } else if ((r === "block" || r === "hit") && !s.solid) s.dead = true;
        } else if (m && !m.dead && this.mode === "play") {
          // a returned shot finds its sender even below the edge
          const tg = s.src === "reflect" && m.target ? m.target() : null;
          if (tg && segHit(px, py, s.x, s.y, tg.x, tg.y, tg.r + s.r)) {
            s.dead = true;
            this.dealDamage({ src: "reflect", dmg: s.dmg, x: tg.x, y: tg.y, part: "head", i: 0, id: tg.id });
          }
          if (!s.dead) for (const h of m.hittables()) {
            const id = "m" + (h.id == null ? "" : h.id);
            if (s.seen && s.seen.has(id)) continue;
            if (segHit(px, py, s.x, s.y, h.x, h.y, h.r + s.r * 0.5)) {
              if (s.pierce > 0) { s.pierce--; (s.seen = s.seen || new Set()).add(id); } else s.dead = true;
              this.dealDamage({ src: s.src === "arrow" ? "arrow" : "reflect", dmg: s.dmg * (h.part === "head" ? 1.4 : 1), x: s.x, y: s.y, part: h.part, i: h.i, id: h.id, power: s.power, shot: s });
              if (s.dead) break;
            }
          }
        }
        if (!s.dead && (s.x < A.L || s.x > A.R || s.y < A.T || s.y > A.B)) {
          if (s.src === "arrow") {
            s.stuck = true; s.life = 2.5;
            s.x = clamp(s.x, A.L, A.R); s.y = clamp(s.y, A.T, A.B);
            this.sfx("tink");
          } else if (!s.ghost) { s.dead = true; if (s.hostile) this.fx.spark(clamp(s.x, A.L, A.R), clamp(s.y, A.T, A.B), 6, "dim", 220); }
        }
      }
      this.shots = this.shots.filter((s) => !s.dead);
    }

    // ---- flow ----
    // for who has never fought: the controls, then in
    showIntro(i) {
      this.mode = "intro";
      const lv = levels[i];
      this.panel({
        kicker: L("the first duel", "il primo duello"),
        title: tr(lv.name),
        text: [L("Every border of the screen is ground you can walk on: floor, walls and ceiling.", "Ogni bordo dello schermo è terreno su cui camminare: pavimento, pareti e soffitto.") + " " + tr((monsters[lv.monster] || {}).hint)],
        keys: true,
        buttons: [
          { label: L("Take up arms", "Impugna le armi"), main: true, act: () => { this.sfxr.init(); this.beginLevel(i); } },
          { label: L("Not now", "Non ora"), act: () => this.quit() }
        ],
        esc: () => this.quit()
      });
    }

    beginLevel(i) {
      const lv = levels[i];
      if (!lv) return;
      this.closePanel();
      this.outro = null;
      this.timeScale = 1; this.freeze = 0;
      this.levelIndex = i;
      this.level = lv;
      this.time = 0;
      this.shots = [];
      this.cracks = [];
      this.log = [];
      this.fx.clear();
      this.stats.fight = 0; this.stats.streak = 0; this.stats.wounds = 0; this.stats.edges = new Set();
      this.run = { parries: 0, items: [], noted: false };
      for (const c of combos) { c._lastStart = null; c._fired = false; }
      this.world.clear();
      this.world.enabled = lv.props !== false;
      this.knight.reset(clamp(this.W * 0.36, this.arena.L + 160, this.arena.R - 160));
      this.releaseAll();
      this.startX = clamp(this.W * 0.7, this.arena.L + 160, this.arena.R - 160);      // where the foe comes in
      const def = monsters[lv.monster];
      this.monster = def.create(this, lv);
      if (lv.hp) this.monster.hp = this.monster.maxHp = lv.hp;
      if (this.round > 1) this.monster.hp = this.monster.maxHp = Math.round(this.monster.maxHp * (1 + 0.4 * (this.round - 1)));
      if (lv.setup) lv.setup(this);
      this.mode = "play";
      this.fx.show((lv.numeral ? lv.numeral + " / " : "") + tr(lv.name).toLowerCase(), tr(def.hint), 3.4);
      this.announce(tr(lv.name));
      this.emit("levelStart", { id: lv.id });
    }

    // one line in the book for every fight, however it ends: "won" | "lost" | "left"
    note(how) {
      const r = this.run; if (!r || r.noted || !this.level) return;
      r.noted = true;
      const b = book(), id = this.level.id, f = (b.foes[id] = Object.assign({ won: 0, lost: 0, clean: 0, best: 0 }, b.foes[id])), t = Math.round(this.time * 10) / 10;
      b.time = Math.round((b.time + t) * 10) / 10; b.parries += r.parries;
      if (how === "won") {
        const clean = !this.stats.wounds;
        Object.assign(r, { time: t, wounds: this.stats.wounds, first: !D.progress().foes[this.levelIndex].beaten, record: f.best > 0 && t < f.best, gold: clean && !f.clean });
        f.won++; if (clean) f.clean++; if (!f.best || t < f.best) f.best = t;
        if (this.levelIndex === this.reached && this.reached === levels.length - 1) b.done = Math.max(b.done, this.round);
      } else if (how === "lost") f.lost++;
      store.set("stats", b);
    }

    onMonsterDown() {
      this.mode = "dying";
      this.fx.banner = null;
      this.stats.kills++;
      this.timeScale = 0.3;
      this.dyingT = 0;
      this.shots = this.shots.filter((s) => !s.hostile);
      this.note("won");
      this.emit("kill", { id: this.level && this.level.id });
      if (this.levelIndex === this.reached && this.reached < levels.length - 1) { this.reached++; store.set("level", this.reached); }
      this.sfx("win");
      this.shake(16);
    }

    // who comes next: the first one still to be beaten in this round, whoever has just been fought (it may have been a rematch);
    // when all of them are down, the one after this. After the last, nobody: null
    ahead() { return !D.progress().done ? this.reached : this.levelIndex < levels.length - 1 ? this.levelIndex + 1 : null; }

    // the foe has fallen and lies still: the closing scene starts by itself
    startOutro() {
      this.mode = "outro";
      this.timeScale = 1;
      this.outro = D.makeOutro(this);
    }

    // the scene is over and stays where it is; the panel at its foot says how it went and proposes the next foe
    showVictory() {
      if (this.mode !== "won") this.wonAt = performance.now();
      this.mode = "won";
      const r = this.run || {}, i = this.ahead(), next = i == null ? null : levels[i], what = next && monsters[next.monster], n = r.wounds || 0;
      const how = [L("Time ", "Tempo ") + clock(r.time || 0), n ? L(n > 1 ? "wounded " + n + " times" : "wounded once", n > 1 ? "ferito " + n + " volte" : "ferito una volta") : L("not a scratch", "senza un graffio")];
      if (r.parries) how.push(r.parries + L(r.parries > 1 ? " parries" : " parry", r.parries > 1 ? " parate" : " parata"));
      const news = [];
      if (r.record) news.push(L("It's your best time.", "È il tuo tempo migliore."));
      if (r.first) news.push(r.gold ? L("There's a new trophy in the arena, a golden one.", "Nell'arena c'è un nuovo trofeo, d'oro.") : L("There's a new trophy in the arena.", "Nell'arena c'è un nuovo trofeo."));
      else if (r.gold) news.push(L("Your trophy has turned to gold.", "Il tuo trofeo è diventato d'oro."));
      const won = (r.items || []).map((id) => tr(items[id].name).toLowerCase());
      if (won.length) news.push(L(won.length > 1 ? "New items: " : "New item: ", won.length > 1 ? "Nuovi oggetti: " : "Nuovo oggetto: ") + won.join(", ") + ".");
      this.panel({
        low: true,
        kicker: this.line("won", "your foe lies still", "l'avversario giace immobile").replace(/^./, (c) => c.toLowerCase()),
        title: next ? L("Next: ", "Il prossimo: ") + tr(next.name).replace(/^(The|Il|Lo|La|L') ?/, (a) => a.toLowerCase()) : L("You beat all of them", "Li hai battuti tutti"),
        text: [next ? tr(what && what.hint) : L("If you wake them again they'll be tougher, with more health.", "Se li risvegli saranno più resistenti, con più vita."),
          how.join(", ") + "." + (news.length ? " " + news.join(" ") : "")],
        buttons: [
          { label: next ? L("Fight", "Combatti") : L("Wake them again", "Risvegliali"), main: true, act: () => { this.sfxr.init(); this.nextLevel(); } },
          { label: L("Back to the arena", "Torna all'arena"), act: () => this.quit() },
          { label: L("Armoury", "Armeria"), act: () => this.armoury(() => this.showVictory()) }
        ],
        since: this.wonAt,
        esc: () => this.quit()
      });
    }

    nextLevel() {
      const i = this.ahead();
      if (i != null) { this.beginLevel(i); return; }
      nextRound(); this.round = roundNow(); this.reached = 0;
      this.beginLevel(0);
    }

    onKnightDown() {
      this.mode = "falling";
      this.note("lost");
      this.fx.banner = null;
      this.fallT = 0;
      this.timeScale = 0.4;
      this.sfx("lose");
    }

    showDefeat() {
      this.mode = "lost"; this.lostAt = performance.now();
      this.timeScale = 1;
      const m = this.monster, left = m ? Math.ceil((m.hp / m.maxHp) * 100) : 0;
      this.panel({
        kicker: L("defeat", "sconfitta"),
        title: L("The knight has fallen", "Il cavaliere è caduto"),
        text: [this.line("lost", "Your foe withdraws, in no hurry at all.", "L'avversario si ritira, senza alcuna fretta."),
          left < 30 ? L("It had only " + left + "% of its health left.", "Vita che gli restava: " + left + "%.") : "", tr(m && monsters[this.level.monster].hint)],
        buttons: [
          { label: L("Rise again", "Rialzati"), main: true, act: () => this.beginLevel(this.levelIndex) },
          { label: L("Back to the arena", "Torna all'arena"), act: () => this.quit() }
        ],
        since: this.lostAt,
        esc: () => this.quit()
      });
    }

    pause() {
      if (this.mode !== "play" && this.mode !== "paused") return;
      this.mode = "paused";
      this.releaseAll();
      this.panel({
        kicker: L("paused", "in pausa"),
        title: this.line("paused", "Your foe waits", "L'avversario attende"),
        keys: true,
        buttons: [
          { label: L("Resume", "Riprendi"), main: true, act: () => this.resume() },
          { label: L("Armoury", "Armeria"), act: () => this.armoury(() => this.pause()) },
          { label: L("Leave the duel", "Abbandona il duello"), act: () => this.quit() }
        ],
        esc: () => this.resume()
      });
    }
    resume() { this.closePanel(); this.mode = "play"; this.last = 0; }

    // every item, won or not: click to wear it or put it away
    armoury(back) {
      const n = itemOrder.filter((id) => this.owned.has(id)).length;
      this.panel({
        kicker: L("armoury", "armeria") + " " + n + "/" + itemOrder.length,
        title: L("The items you've won", "Gli oggetti che hai vinto"),
        text: [L("Won by fighting in particular ways. Click one to put it away or take it out.", "Si vincono combattendo in modi particolari. Clicca un oggetto per riporlo o riprenderlo.")],
        custom: (box) => {
          const ul = document.createElement("ul");
          ul.className = "rnd-duel__arms";
          for (const id of itemOrder) {
            const it = items[id], has = this.owned.has(id), li = document.createElement("li"), combo = combos.find((c) => c.unlocks === id);
            if (has) {
              const b = document.createElement("button");
              b.type = "button"; b.className = "rnd-duel__arm";
              const paint = () => { b.setAttribute("aria-pressed", String(!this.off.has(id))); };
              b.innerHTML = "<b></b><span><i></i><small></small></span>";
              b.querySelector("b").textContent = it.glyph; b.querySelector("i").textContent = tr(it.name); b.querySelector("small").textContent = tr(it.desc);
              b.addEventListener("click", () => { if (this.off.has(id)) this.off.delete(id); else this.off.add(id); store.set("off", Array.from(this.off)); paint(); });
              paint(); li.appendChild(b);
            } else {
              li.className = "is-locked";
              li.innerHTML = '<b aria-hidden="true">?</b><span><i aria-hidden="true"></i><small></small></span>';
              li.querySelector("i").textContent = "#".repeat(Math.min(18, tr(it.name).length));
              li.querySelector("small").textContent = combo && combo.hint ? tr(combo.hint) : L("Unknown.", "Ignoto.");
            }
            ul.appendChild(li);
          }
          box.appendChild(ul);
        },
        wide: true,
        buttons: [{ label: L("Back", "Indietro"), main: true, act: back }],
        esc: back
      });
    }

    onEscape() {
      if (!this.panelEl.hidden) { if (this.panelEsc && performance.now() - this.panelSince > 900) this.panelEsc(); return; }
      if (this.mode === "play") this.pause();
      else if (this.mode === "outro") this.outro.skip();
    }

    toggleMute() {
      const m = !this.sfxr.muted;
      this.sfxr.setMuted(m);
      store.set("muted", m);
    }

    // a line from the current monster (def.lines), or a neutral default
    line(key, en, it) {
      const def = this.level && monsters[this.level.monster], l = def && def.lines && def.lines[key];
      return l ? tr(l) : L(en, it);
    }

    // ---- panels (real buttons, keyboard friendly) ----
    // since: for the panels that open by themselves, when they did. For a moment they obey nobody: who was still
    // hammering on mouse and keys, to win or to hurry the scene, must not answer without having read
    panel(p) {
      const box = this.panelEl;
      box.textContent = "";
      const add = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; box.appendChild(n); return n; };
      if (p.kicker) add("p", "rnd-duel__kicker", p.kicker);
      const h = add("h2", "rnd-duel__title", p.title);
      h.id = "rnd-duel-title";
      box.setAttribute("role", "group");
      box.setAttribute("aria-labelledby", "rnd-duel-title");
      box.classList.toggle("is-wide", !!p.wide);
      box.classList.toggle("is-low", !!p.low);
      for (const t of p.text || []) if (t) add("p", "rnd-duel__text", t);
      if (p.custom) p.custom(box);
      if (p.keys) {
        const dl = add("dl", "rnd-duel__keys");
        for (const [keys, what] of D.keyRows()) {
          const dt = document.createElement("dt");
          keys.forEach((k, i) => { if (i) dt.append(" "); const kb = document.createElement("kbd"); kb.textContent = tr(k); dt.appendChild(kb); });
          const dd = document.createElement("dd");
          dd.textContent = tr(what);
          dl.append(dt, dd);
        }
      }
      const row = add("div", "rnd-duel__row");
      let main = null;
      for (const b of p.buttons || []) {
        const bt = document.createElement("button");
        bt.type = "button";
        bt.className = "rnd-duel__btn" + (b.main ? " rnd-duel__btn--main" : "");
        bt.textContent = b.label;
        bt.addEventListener("click", (e) => { e.preventDefault(); if (performance.now() - this.panelSince > 600) b.act(); });
        row.appendChild(bt);
        if (b.main) main = bt;
      }
      this.panelEsc = p.esc; this.panelSince = p.since || -1e4;
      box.hidden = false;
      this.makeRoom();
      box.style.animation = "none"; void box.offsetWidth; box.style.animation = "";
      this.el.classList.add("has-panel");
      (main || row.firstChild || this.el).focus({ preventScroll: true });
      this.announce(p.title);
    }
    // the closing scene moves up, so that the panel at the foot of the screen covers none of it
    makeRoom() { const p = this.panelEl; if (this.outro && this.outro.room) this.outro.room(!p.hidden && p.classList.contains("is-low") ? Math.max(0, this.ph - p.offsetTop) : 0); }
    closePanel() {
      this.panelEl.hidden = true;
      this.panelEl.textContent = "";
      this.panelEsc = null;
      this.el.classList.remove("has-panel");
      this.el.focus({ preventScroll: true });
    }
    // ---- loop ----
    frame(now) {
      this.raf = 0;
      if (this.gone) return;
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
      this.last = now;
      if (this.mode !== "play") D.ascii.work(6);               // the models still to be built: the next foe is ready before it is needed
      this.advance(dt);
      this.render(dt);
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }

    advance(dt) {
      this.acc = (this.acc || 0) + dt;
      let n = 0;
      while (this.acc >= STEP && n < 24) { this.acc -= STEP; n++; this.tick(STEP); }
      if (n >= 24) this.acc = 0;
    }

    tick(dt) {
      // the view leans in every mode, so panels still breathe
      const still = this.reduce || this.outro;               // the closing scene is framed: no leaning
      const tx = still ? 0 : clamp((this.input.px / this.pw - 0.5) * -0.62, -0.32, 0.32);
      const ty = still ? 0 : clamp((this.input.py / this.ph - 0.5) * -0.40, -0.22, 0.22);
      const k = 1 - Math.exp(-dt * 6);
      this.lean.x += (tx - this.lean.x) * k;
      this.lean.y += (ty - this.lean.y) * k;
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 46);
      const live = this.mode === "play" || this.mode === "dying" || this.mode === "falling";
      if (!live && !this.outro) { this.idleT = (this.idleT || 0) + dt; return; }
      if (this.freeze > 0) { this.freeze -= dt; return; }
      const sd = dt * this.timeScale;
      this.time += sd;
      for (const c of this.cracks) c.k -= sd * 0.9;
      if (this.cracks.length) this.cracks = this.cracks.filter((c) => c.k > 0);
      if (this.outro) { this.outro.update(sd); this.fx.update(sd); if (this.mode === "outro" && this.outro.done) this.showVictory(); return; }
      if (this.streakT > 0) { this.streakT -= sd; if (this.streakT <= 0) this.stats.streak = 0; }
      this.world.update(sd);
      this.knight.update(sd);
      if (this.monster) this.monster.update(sd);
      this.updateShots(sd);
      this.fx.update(sd);
      if (this.mode === "dying") {
        this.dyingT += dt;
        if (this.dyingT > 0.7) this.timeScale = 1;          // a moment of slow motion, then the body settles
        if (this.dyingT > 2.2 && (!this.monster || !this.monster.dying)) this.startOutro();
      } else if (this.mode === "falling") {
        this.fallT += dt;
        if (this.fallT > 0.7) this.timeScale = 1;
        if (this.fallT > 1.7) this.showDefeat();
      }
    }

    // ---- picture ----
    // the four edges, written once per size: a line of ground and two of rubble behind it
    layGround() {
      const R = this.R, A = this.arena, S = this.S, out = [], dpr = R.dpr;
      const c0 = Math.floor((A.L * S * dpr) / R.cw), c1 = Math.floor((A.R * S * dpr) / R.cw), r0 = Math.floor((A.T * S * dpr) / R.ch), r1 = Math.floor((A.B * S * dpr) / R.ch);
      const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
      for (let r = 0; r < R.rows; r++) for (let c = 0; c < R.cols; c++) {
        const d = Math.max(c0 - c, c - c1, r0 - r, r - r1);
        if (d < 0) continue;
        const flat = r <= r0 || r >= r1, q = h(c, r);
        let ch, color = "faint", a;
        if (d === 0) { ch = flat ? (r >= r1 ? "=" : "=") : "|"; a = 0.75; color = "dim"; if (q > 0.93) ch = "+"; }
        else { ch = "#%=:;.,"[Math.min(6, Math.floor(q * 4) + (d > 1 ? 2 : 0))]; a = Math.max(0.1, 0.5 - d * 0.16); if (q > 0.86) continue; }
        const x = ((c + 0.5) * R.cw) / dpr / S, y = ((r + 0.5) * R.ch) / dpr / S;
        out.push([c, r, ch.charCodeAt(0), color, a, d, A.project(clamp(x, A.L, A.R), clamp(y, A.T, A.B)), q]);
      }
      this.ground = out;
    }
    drawGround(R, alpha) {
      const A = this.arena, cr = this.cracks, t = this.time;
      for (const g of this.ground) {
        let ch = g[2], color = g[3], a = g[4];
        for (const c of cr) {
          const d = Math.abs(A.gap(c.s, g[6]));
          if (d < c.w * Math.min(1, c.k * 1.6)) {
            const n = (Math.floor(g[7] * 97 + t * 26) % 6);
            ch = "^#*%<>".charCodeAt(n); color = c.k > 0.5 && n < 3 ? "ember" : "amber"; a = Math.min(1, 0.45 + c.k);
          }
        }
        R.put(g[0], g[1], ch, color, a * alpha, 1);
      }
    }

    render() {
      const R = this.R, W = this.W, H = this.H, A = this.arena;
      if (R.lost) { this.quit(); return; }
      const sh = this.shakeAmt * this.S;
      const outro = this.outro, fade = outro ? outro.frameAlpha() : 1, v = outro ? outro.view(this.S) : { k: this.S, ox: 0, oy: 0 };
      R.begin({ k: v.k, ox: v.ox + rnd(-1, 1) * sh, oy: v.oy + rnd(-1, 1) * sh, leanX: this.lean.x, leanY: this.lean.y, clip: [A.L - 1, A.T - 1, A.R + 1, A.B + 1] });
      if (fade > 0) {
        for (const p of this.dust) {
          const x = (p.x * W + this.lean.x * 130 * p.z + W) % W, y = (p.y * H + this.lean.y * 130 * p.z + H) % H;
          R.put(R.col(x), R.row(y), p.ch, "faint", 0.55 * p.z * fade, 1);
        }
        this.drawGround(R, fade);
      }
      if (outro) outro.draw(R);
      else {
        if (this.monster && this.monster.backdrop) this.monster.backdrop(R, this);
        this.world.draw(R);
        if (this.monster) this.monster.draw(R);
        for (const id of this.owned) if (!this.off.has(id) && items[id] && items[id].draw) items[id].draw(R, this.knight, this);
        this.knight.draw(R);
        this.drawShots(R);
        if (this.mode === "play" && this.knight.bow) this.drawAimLine(R);
      }
      this.fx.draw(R);
      if (!outro) this.fx.drawBanner(R, W, H);
      R.end();
      this.hud(outro ? outro.hudAlpha() : this.mode === "intro" ? 0 : 1);
    }

    drawShots(R) {
      const arrow = this.mesh("arrow") || D.figures.knightParts.arrow;
      for (const s of this.shots) {
        const a = Math.atan2(s.vy, s.vx);
        if (s.src === "arrow") R.model(arrow, M.chain(M.move(s.x - Math.cos(a) * 26, s.y - Math.sin(a) * 26, 20), M.rz(a), M.scale(1.9, Math.cos(a) < 0 ? 1.9 : -1.9, 1.9)), { fade: s.stuck ? clamp(1 - s.life / 1.2, 0, 1) : 0, tint: s.tint });
        else if (s.draw) s.draw(R, s, this);
        else R.model(s.mesh || BOLT, M.chain(M.move(s.x, s.y, 20), M.rz(s.face ? a : s.spin * 1.7), M.rx(s.face ? 0 : s.spin), M.scale(s.u || 1.7)), { tint: s.tint });
        if (s.trail) { const c = rgb(s.trail), l = []; for (let i = 1; i < 9; i++) l.push(s.x - s.vx * 0.006 * i + rnd(-3, 3), s.y - s.vy * 0.006 * i + rnd(-3, 3), 18, 0, 0, 1, c[0] * (1 - i / 9), c[1] * (1 - i / 9), c[2] * (1 - i / 9), 1); R.points(l, 2.4); }
      }
    }

    drawAimLine(R) {
      const k = this.knight, cc = k.center(), a = this.aimWorld();
      const d = Math.hypot(a.x - cc.x, a.y - cc.y) || 1, ux = (a.x - cc.x) / d, uy = (a.y - cc.y) / d, n = Math.min(26, d / 24);
      for (let i = 4; i < n; i++) R.put(R.col(cc.x + ux * i * 24), R.row(cc.y + uy * i * 24), ".", "amber", 0.25 + 0.6 * k.bow.draw, 1);
    }

    // health and names, in the page's own type: readable at any size
    hud(alpha) {
      const k = this.knight, m = this.monster, bar = (v, n) => { const f = Math.round(clamp(v, 0, 1) * n); return ["#".repeat(v > 0 ? Math.max(1, f) : 0), "-".repeat(n - (v > 0 ? Math.max(1, f) : 0))]; };
      const set = (el, key, html) => { if (el._k !== key) { el._k = key; el.innerHTML = html; } };
      const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      if (this.hudEl._a !== alpha) { this.hudEl._a = alpha; this.hudEl.style.opacity = alpha; }
      if (alpha <= 0) return;
      const a = bar(k.hp / k.maxHp, 20), worn = itemOrder.filter((id) => this.has(id)).map((id) => items[id].glyph).join("");
      set(this.hudMe, a[0] + worn + isIt(), "<b>" + L("knight", "cavaliere") + "</b> [<i" + (k.hp <= 30 ? ' class="is-low"' : "") + ">" + a[0] + "</i><s>" + a[1] + "</s>]" + (worn ? "<br><em>" + esc(worn.split("").join(" ")) + "</em>" : ""));
      if (m && this.level) {
        const b = bar(m.hp / m.maxHp, 44), name = (this.level.numeral ? this.level.numeral + " / " : "") + tr(monsters[this.level.monster].name).toLowerCase();
        set(this.hudFoe, b[0] + name, "<b>" + esc(name) + "</b><br>[<i>" + b[0] + "</i><s>" + b[1] + "</s>]");
      }
      const n = this.stats.streak;
      set(this.hudHits, n + "/" + this.sfxr.muted + isIt(), (n > 1 ? "<strong>x" + n + "</strong> " + L("hits", "colpi") : "") + (this.sfxr.muted ? "<br><s>" + L("sound off (M)", "audio spento (M)") + "</s>" : ""));
    }

    // ---- leaving ----
    quit() {
      if (this.gone) return;
      this.gone = true;
      this.note("left");                                     // a fight left half way: only its time and its parries count
      if (this.raf) cancelAnimationFrame(this.raf);
      for (const [t, type, fn, opt] of this.listeners) t.removeEventListener(type, fn, opt);
      this.listeners = [];
      this.sfxr.close();
      const el = this.el;
      el.classList.add("is-gone");
      const done = () => {
        el.remove();
        this.R.dispose();
        for (const c of this.inerted) c.removeAttribute("inert");
        document.documentElement.classList.remove("rnd-duel-lock");
        const f = this.opts.from;
        if (f && f.isConnected) f.focus({ preventScroll: true });
        if (G === this) G = null;
        if (this.opts.onEnd) this.opts.onEnd();
      };
      if (this.reduce) done(); else setTimeout(done, 420);
    }
  }

  const K_RADIUS = 34;
  // what a machine spits when it is annoyed: a hexagonal nut
  const BOLT = D.ascii.cloud([-9, 9, -9, 9, -3, 3], (x, y, z) => {
    const q = Math.max(Math.abs(y), Math.abs(x * 0.866 + y * 0.5), Math.abs(x * 0.866 - y * 0.5)), r = Math.hypot(x, y);
    return q <= 8 && r >= 4 ? (r < 5.2 ? [150, 90, 40] : [226, 170, 92]) : null;
  });
  D.BOLT = BOLT;

  function segHit(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    let t = l2 ? ((cx - x1) * dx + (cy - y1) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    const px = x1 + dx * t - cx, py = y1 + dy * t - cy;
    return px * px + py * py <= r * r;
  }

  D.start = function (opts) {
    if (G) return G;
    if (!levels.length) return null;
    opts = opts || {};
    if (opts.again && D.progress().done) nextRound();
    G = new Game(opts);
    if (!G.R) { G.gone = true; G = null; return null; }
    const i = clamp(opts.level == null ? G.reached : +opts.level || 0, 0, levels.length - 1);
    if (D.progress().fought) { G.sfxr.init(); G.beginLevel(i); } else G.showIntro(i);
    return G;
  };
  D.current = () => G;

  // everything the page of the arena shows. Who played before the book existed keeps what was already won
  D.progress = function () {
    const b = book(), round = roundNow(), at = levelNow(), done = b.done >= round, own = new Set(list("items")), off = new Set(list("off")), damage = Math.round(+store.get("damage", 0) || 0);
    const total = { won: 0, lost: 0, clean: 0, damage, streak: +store.get("best", 0) || 0, parries: b.parries || 0, time: b.time || 0 };
    const foes = levels.map((l, i) => {
      const f = b.foes[l.id] || {}, m = monsters[l.monster] || {}, bones = D.figures.bones && D.figures.bones[l.monster], beaten = f.won > 0 || round > 1 || done || i < at;
      total.won += f.won || 0; total.lost += f.lost || 0; total.clean += f.clean || 0;
      return { i, id: l.id, kind: l.monster, numeral: l.numeral || String(i + 1), name: l.name, hint: m.hint || { en: "", it: "" }, epitaph: (bones && bones.epitaph) || "", beaten, open: beaten || i <= at, won: f.won || 0, lost: f.lost || 0, clean: f.clean || 0, best: f.best || 0 };
    });
    const things = itemOrder.map((id) => { const it = items[id], c = combos.find((q) => q.unlocks === id); return { id, glyph: it.glyph, name: it.name, desc: it.desc, hint: (c && c.hint) || { en: "Unknown.", it: "Ignoto." }, silly: !!it.silly, owned: own.has(id), worn: own.has(id) && !off.has(id) }; });
    return { round, next: done ? 0 : at, done, fought: total.won + total.lost > 0 || at > 0 || round > 1 || damage > 0, foes, items: things, total };
  };
  D.wear = function (id, on) { const off = new Set(list("off")); if (on) off.delete(id); else off.add(id); store.set("off", Array.from(off)); };
  D.forget = function () { ["items", "off", "damage", "level", "round", "best", "stats"].forEach(store.drop); };
  // the controls: [[keys], what], each in both languages
  D.keyRows = function () {
    const same = (k) => ({ en: k, it: k }), btn = (n) => (n === 2 ? { en: "right button", it: "tasto destro" } : n === 0 ? { en: "left button", it: "tasto sinistro" } : { en: "middle button", it: "tasto centrale" });
    return [
      [[btn(CONTROLS.sword)], { en: "sword; three in a row end in a thrust", it: "spada; tre di fila finiscono in un affondo" }],
      [[btn(CONTROLS.shield)], { en: "shield: raise it just before a blow to parry", it: "scudo: alzalo un attimo prima del colpo per parare" }],
      [[{ en: "both", it: "entrambi" }], { en: "bow: hold to draw, release to shoot", it: "arco: tieni premuto per tendere, rilascia per scoccare" }],
      [[same("A"), same("D")], { en: "run along the surface you stand on", it: "corri lungo la superficie su cui sei" }],
      [[same("W"), same("S")], { en: "climb ladders and ledges; run up and down walls", it: "sali su scale e sporgenze; corri sulle pareti" }],
      [[{ en: "space", it: "spazio" }], { en: "jump; strike downward in the air to bounce", it: "salta; colpisci verso il basso in aria per rimbalzare" }],
      [[same("Esc"), same("M")], { en: "pause, sound", it: "pausa, audio" }]
    ];
  };

  // ---- debug hook for testing without real input (the page works the same without it) ----
  window.__duel = {
    get game() { return G; },
    state() {
      if (!G) return { active: false };
      const k = G.knight, m = G.monster;
      return {
        active: true, mode: G.mode, time: +G.time.toFixed(3), panel: G.panelEl.hidden ? null : G.panelEl.querySelector("h2") && G.panelEl.querySelector("h2").textContent,
        knight: { mode: k.mode, edge: k.edgeName, x: Math.round(k.x), y: Math.round(k.y), ang: +k.ang.toFixed(2), hp: k.hp, facing: k.facing, swing: k.swing ? k.swing.n : null, bow: k.bow ? +k.bow.draw.toFixed(2) : null, guard: +k.guard.toFixed(2), g: [k.gx, k.gy] },
        boss: m ? { hp: m.hp, max: m.maxHp, state: m.state, phase: m.phase, dead: !!m.dead, x: m.H && Math.round(m.H.x), y: m.H && Math.round(m.H.y) } : null,
        level: G.levelIndex, streak: G.stats.streak, items: Array.from(G.owned), damage: Math.round(G.stats.total), props: G.world.props.map((p) => ({ kind: p.kind, x: Math.round(p.x), y: Math.round(p.y), w: p.w, h: p.h, solid: p.solid })),
        shots: G.shots.length, W: Math.round(G.W), H: Math.round(G.H), S: +G.S.toFixed(3)
      };
    },
    // advance the fight by hand; the picture is drawn once, at the end, or not at all
    step(ms, blind) {
      const n = Math.max(1, Math.round((ms || 16) / (STEP * 1000)));
      for (let i = 0; i < n && G; i++) G.tick(STEP);
      if (G && !blind) G.render();
      return this.state();
    },
    hold(on) { if (G) { if (on === false) { if (!G.raf) { G.last = 0; G.raf = requestAnimationFrame((t) => G.frame(t)); } } else if (G.raf) { cancelAnimationFrame(G.raf); G.raf = 0; } } },
    level(i) { if (G) { G.reached = i; G.beginLevel(i); } return this.state(); },
    key(code, down) { window.dispatchEvent(new KeyboardEvent(down === false ? "keyup" : "keydown", { code, bubbles: true, cancelable: true })); },
    mouse(button, down, x, y) {
      const bits = { 0: 1, 2: 2, 1: 4 };
      if (down !== false) this._b = (this._b || 0) | bits[button]; else this._b = (this._b || 0) & ~bits[button];
      window.dispatchEvent(new MouseEvent(down === false ? "mouseup" : "mousedown", { button, buttons: this._b, clientX: x == null ? G.input.px : x, clientY: y == null ? G.input.py : y, bubbles: true, cancelable: true }));
    },
    move(x, y) { window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, buttons: this._b || 0, bubbles: true })); },
    click(text) {
      if (!G) return false;
      const b = Array.from(G.panelEl.querySelectorAll("button")).find((q) => q.textContent.toLowerCase().indexOf(String(text).toLowerCase()) >= 0);
      if (b) b.click();
      return !!b;
    }
  };
})();
