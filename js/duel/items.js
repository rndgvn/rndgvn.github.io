/*
  Combos and the items they unlock. Copy one of these to add more: the fields are
  documented at the top of core.js. Unlocked items are kept in localStorage
  (rnd-duel-items) and work in every later duel; the armoury can put them away.
*/
(function () {
  "use strict";
  const D = window.RndDuel, { M, cloud } = D.ascii, { rnd } = D.util;
  const item = D.registerItem, combo = D.registerCombo;
  const ball = (x, y, z, a, b, c, r) => (x - a) * (x - a) + (y - b) * (y - b) + (z - c) * (z - c) <= r * r;

  // ---- useful ones -----------------------------------------------------------------
  item({ id: "dagger", glyph: "t", name: { en: "Parrying dagger", it: "Daga da parata" },
    desc: { en: "The instant in which a parry counts lasts longer.", it: "L'istante in cui la parata vale dura di più." }, mods: { parryWindow: (v) => v * 1.6 } });
  combo({ id: "riposte", name: { en: "Riposte", it: "Risposta" }, steps: ["parry", "swordHit"], within: 600, effect: (hit) => { hit.dmg *= 2; }, unlocks: "dagger",
    hint: { en: "Parry, then answer with the sword at once.", it: "Para, poi rispondi subito con la spada." } });

  item({ id: "boots", glyph: "^", name: { en: "Lark boots", it: "Stivali d'allodola" },
    desc: { en: "A second jump, taken in mid-air.", it: "Un secondo salto, preso a mezz'aria." }, mods: { airJumps: (v) => v + 1 } });
  combo({ id: "fallingBlade", name: { en: "Falling blade", it: "Lama cadente" }, steps: ["jump", { ev: "swordHit", if: (h, g) => g.knight.airborne() }], within: 900, effect: (hit) => { hit.dmg *= 1.3; }, unlocks: "boots",
    hint: { en: "Strike while your feet are off the ground.", it: "Colpisci mentre hai i piedi staccati da terra." } });

  item({ id: "whetstone", glyph: "/", name: { en: "Whetstone", it: "Pietra per affilare" },
    desc: { en: "The sword deals a fifth more damage.", it: "La spada fa un quinto di danno in più." }, mods: { "dmg:sword": (v) => v * 1.2 } });
  combo({ id: "tierce", name: { en: "Tierce", it: "Terza" }, steps: ["swordHit", "swordHit", { ev: "swordHit", if: (h) => h.n === 2 }], within: 650, unlocks: "whetstone",
    hint: { en: "Two cuts and a thrust, none of them missing.", it: "Due tagli e un affondo, senza mancarne uno." } });

  item({ id: "fire", glyph: "*", name: { en: "Greek fire", it: "Fuoco greco" },
    desc: { en: "Arrows burn. Nobody remembers the recipe, and nobody asks.", it: "Le frecce bruciano. La ricetta è perduta e nessuno fa domande." }, mods: { "dmg:arrow": (v) => v * 1.3 },
    on: { arrow: (d) => { if (d.shot) d.shot.trail = "ember"; }, arrowHit: (d, g) => { g.fx.ring(d.x, d.y, 6, 80, 0.35, "ember"); g.fx.spark(d.x, d.y, 14, "ember", 420, { g: 300 }); } } });
  combo({ id: "returnPost", name: { en: "Counterattack", it: "Contrattacco" }, steps: ["parry", { ev: "arrowHit", if: (h) => h.power > 0.6 }], within: 2200, effect: (hit) => { hit.dmg *= 1.5; }, unlocks: "fire",
    hint: { en: "Parry, step back, and send a well drawn arrow.", it: "Para, arretra e rispondi con una freccia ben tesa." } });

  item({ id: "quiver", glyph: ">", name: { en: "Quiver of the hasty", it: "Faretra del frettoloso" },
    desc: { en: "The bow draws one and a half times as fast.", it: "L'arco si tende una volta e mezza più in fretta." }, mods: { draw: (v) => v * 1.5 } });
  combo({ id: "volley", name: { en: "Volley", it: "Raffica" }, steps: ["arrowHit", "arrowHit", "arrowHit"], within: 1900, unlocks: "quiver",
    hint: { en: "Three arrows home, one after the other.", it: "Tre frecce a segno, una dietro l'altra." } });

  item({ id: "mirror", glyph: "O", name: { en: "Mirror shield", it: "Scudo a specchio" },
    desc: { en: "The shots you parry go back stronger.", it: "I colpi che pari tornano indietro più forti." }, mods: { "dmg:reflect": (v) => v * 1.7 },
    mesh: { shield: cloud([-12, 12, -12, 12, -4, 3], (x, y, z) => { const r = Math.hypot(x, y), q = 1 - Math.round(r * r * 0.022); if (r > 11.5 || (z !== q && z !== q - 1)) return null; return r > 9.8 ? [190, 146, 74] : Math.abs(x - y) < 2.4 ? [250, 252, 255] : [150, 196, 226]; }) } });
  combo({ id: "correspondence", name: { en: "Return to sender", it: "Rispedito al mittente" }, steps: ["reflectHit", "reflectHit"], within: 15000, unlocks: "mirror",
    hint: { en: "Parry what it spits, twice, and let it have it back.", it: "Para ciò che sputa, due volte, e restituisciglielo." } });

  item({ id: "bat", glyph: "V", name: { en: "Cloak of the bat", it: "Mantello del pipistrello" },
    desc: { en: "You take a quarter less damage. It smells of attic.", it: "Subisci un quarto di danno in meno. Sa di soffitta." }, mods: { armour: (v) => v * 0.75 } });
  combo({ id: "upsideDown", name: { en: "Upside down", it: "A testa in giù" }, steps: Array.from({ length: 4 }, () => ({ ev: "swordHit", if: (h, g) => g.knight.edgeName === "ceiling" })), within: 4000, unlocks: "bat",
    hint: { en: "Four blows struck from the ceiling.", it: "Quattro colpi dati dal soffitto." } });

  item({ id: "spurs", glyph: "~", name: { en: "Spurs, no horse", it: "Speroni senza cavallo" },
    desc: { en: "He runs faster, out of embarrassment.", it: "Corre più veloce, per l'imbarazzo." }, mods: { run: (v) => v * 1.15 } });
  combo({ id: "stiltWalk", name: { en: "Stilt walk", it: "Passo del trampoliere" }, steps: ["pogo", "pogo"], within: 1600, unlocks: "spurs",
    hint: { en: "Strike downward and bounce, twice, without landing.", it: "Colpisci verso il basso e rimbalza, due volte, senza toccare terra." } });

  item({ id: "rose", glyph: "+", name: { en: "Compass rose", it: "Rosa dei venti" },
    desc: { en: "He jumps higher, whichever way is up.", it: "Salta più in alto, da qualunque parte sia l'alto." }, mods: { jump: (v) => v * 1.12 } });
  combo({ id: "fourWalls", name: { en: "Four walls", it: "Quattro pareti" }, when: (s) => s.edges.size >= 4, unlocks: "rose",
    hint: { en: "Walk on all four edges in a single duel.", it: "Cammina su tutti e quattro i bordi nello stesso duello." } });

  item({ id: "chalice", glyph: "U", name: { en: "Chalice of the obstinate", it: "Calice dell'ostinato" },
    desc: { en: "Every tenth blow in a row gives back a little health.", it: "Ogni dieci colpi di fila restituisce un po' di vita." },
    on: { swordHit: (d, g) => { if (g.stats.streak % 10 === 9) { g.knight.heal(8); const c = g.knight.center(); g.fx.word(c.x, c.y - 100, "+8", "green"); } } } });
  combo({ id: "obstinate", name: { en: "Obstinacy", it: "Ostinazione" }, when: (s) => s.streak >= 20, unlocks: "chalice",
    hint: { en: "Twenty blows in a row, without being wounded once.", it: "Venti colpi di fila senza farsi ferire." } });

  item({ id: "longsword", glyph: "|", name: { en: "Long blade", it: "Lama lunga" },
    desc: { en: "A sword a fifth longer. It ends discussions sooner.", it: "Una spada più lunga di un quinto. Chiude prima le discussioni." }, mods: { reach: (v) => v * 1.2 } });
  combo({ id: "spotless", name: { en: "Without a scratch", it: "Senza un graffio" }, steps: [{ ev: "kill", if: (d, g) => g.stats.wounds === 0 }], unlocks: "longsword",
    hint: { en: "Win a duel without being wounded.", it: "Vinci un duello senza essere ferito." } });

  // ---- and the other ones: rewards for sheer quantity --------------------------------
  item({ id: "turnips", glyph: "W", silly: true, name: { en: "Crown of turnips", it: "Corona di rape" },
    desc: { en: "A thousand wounds dealt. The kingdom rewards you in vegetables.", it: "Mille ferite inflitte. Il regno ti ricompensa in ortaggi." } });
  combo({ id: "thousand", name: { en: "A thousand wounds", it: "Mille ferite" }, when: (s) => s.total >= 1000, unlocks: "turnips", hint: { en: "Deal 1,000 points of damage, all duels together.", it: "Infliggi 1000 danni, sommando tutti i duelli." } });

  item({ id: "baguette", glyph: "B", silly: true, name: { en: "Baguette", it: "Baguette" },
    desc: { en: "It replaces the sword. Same damage, better breakfast.", it: "Prende il posto della spada. Stessi danni, colazione migliore." },
    mesh: { sword: cloud([-5, 5, -9, 43, -5, 5], (x, y, z) => {
      const r = 4.2 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 17) / 26, 4)));
      if (x * x + z * z > r * r) return null;
      return z > 0 && ((y + 40 + Math.round(x * 1.4)) % 9) < 2 ? [255, 232, 184] : y < -5 || y > 39 ? [150, 92, 44] : [222, 160, 84];
    }) }, on: { swordHit: (d, g) => { g.fx.chips(d.x, d.y, 3, 0, -1, 260, "gold", ".',"); } } });
  combo({ id: "baker", name: { en: "Baker's dozen, in hundreds", it: "La dozzina del fornaio, in centinaia" }, when: (s) => s.total >= 3000, unlocks: "baguette", hint: { en: "Deal 3,000 points of damage.", it: "Infliggi 3000 danni." } });

  item({ id: "hens", glyph: "h", silly: true, name: { en: "Homing hens", it: "Galline viaggiatrici" },
    desc: { en: "They replace the arrows. They have opinions.", it: "Prendono il posto delle frecce. Hanno delle opinioni." },
    mesh: { arrow: cloud([-12, 13, -10, 11, -6, 6], (x, y, z) => {
      if (ball(x, y, z, 7, 5, 0, 3.8)) return ball(x, y, Math.abs(z), 9, 6, 3, 1.2) ? [10, 10, 12] : [250, 246, 236];
      if (x > 9 && x < 13 && Math.abs(y - 4) + Math.abs(z) < 13 - x) return [240, 170, 60];
      if (z === 0 && y > 7 && y < 11 && x > 3 && x < 10 && ((x + y) % 3)) return [220, 60, 44];
      if (((x + 1) / 8.5) ** 2 + ((y + 1) / 6) ** 2 + (z / 5.4) ** 2 <= 1) return Math.abs(z) > 3.6 ? [226, 214, 190] : [250, 246, 236];
      if (x < -6 && x > -12 && Math.abs(z) < 2 && y > -1 && y < 7 + (-6 - x)) return [214, 200, 174];
      return null;
    }) }, on: { arrow: (d, g) => { g.sfx("cluck"); }, arrowHit: (d, g) => { g.fx.chips(d.x, d.y, 8, 0, -1, 240, "fg", "\"',~"); } } });
  combo({ id: "poultry", name: { en: "Animal husbandry", it: "Zootecnia" }, when: (s) => s.total >= 6000, unlocks: "hens", hint: { en: "Deal 6,000 points of damage.", it: "Infliggi 6000 danni." } });

  const WHITE = cloud([-8, 8, -8, 8, -8, 8], (x, y, z) => (ball(x, y, z, 0, 0, 0, 7.6) ? (z > 4 && x * x + y * y < 9 ? [4, 4, 6] : [255, 255, 255, 0.75]) : null));
  item({ id: "googly", glyph: "8", silly: true, name: { en: "Googly eyes", it: "Occhi ballonzolanti" },
    desc: { en: "For the foe. Terror is a matter of details.", it: "Per l'avversario. Il terrore è una questione di dettagli." },
    draw(R, k, g) {
      const m = g.monster; if (!m || !m.eyes) return;
      for (const e of m.eyes()) for (const s of [-1, 1]) {
        const a = Math.sin(g.time * 9 + s * 2) * 0.55, b = Math.cos(g.time * 7.3 + s) * 0.55;
        R.model(WHITE, M.chain(M.move(e.x + s * e.r * 1.5, e.y - Math.abs(Math.sin(g.time * 8 + s)) * 5, 62), M.ry(a), M.rx(b), M.scale(e.r / 5)), {});
      }
    } });
  combo({ id: "gaze", name: { en: "Looks exchanged", it: "Sguardi d'intesa" }, when: (s) => s.total >= 10000, unlocks: "googly", hint: { en: "Deal 10,000 points of damage. It is worth it.", it: "Infliggi 10000 danni. Ne vale la pena." } });

  item({ id: "confetti", glyph: "%", silly: true, name: { en: "Ceremonial confetti", it: "Coriandoli cerimoniali" },
    desc: { en: "Each blow is a small celebration.", it: "Ogni colpo è una piccola festa." },
    on: { swordHit: party, arrowHit: party, parry: party } });
  function party(d, g) { for (const c of ["amber", "ice", "violet", "green", "ember"]) g.fx.chips(d.x || g.knight.x, d.y || g.knight.y - 80, 3, rnd(-0.4, 0.4), -1, 430, c, "*%&@o+"); }
  combo({ id: "party", name: { en: "Forty in a row", it: "Quaranta di fila" }, when: (s) => s.streak >= 40, unlocks: "confetti", hint: { en: "Forty blows in a row, without being wounded.", it: "Quaranta colpi di fila senza farsi ferire." } });
})();
