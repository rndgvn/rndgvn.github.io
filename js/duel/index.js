/*
  Loader for the duel. js/arena.js loads this file, only in the page of the arena and only where the
  duel can be played, then calls
    RndDuelBoot.load(done)    loads the whole game once; done(RndDuel), or done(null) if a file is missing

  To add a foe, write figure-<name>.js (its models and its bones) and <name>.js (its behaviour), then
  add both to GAME. Files run in this order, after core.js has created the registry (window.RndDuel:
  see the top of core.js).
*/
(function () {
  "use strict";
  var me = document.currentScript && document.currentScript.src;
  if (!me || window.RndDuelBoot) return;
  var V = (me.match(/\?[^#]*/) || [""])[0];           // same ?v= as the page, so files never mix
  var BASE = me.replace(/\?.*$/, "").replace(/[^\/]*$/, "");
  var GAME = ["ascii", "figure-serpent", "figure-knight", "figure-daemon", "figure-swarm", "figure-tower", "figure-hydra", "core", "world", "knight", "items", "serpent", "daemon", "swarm", "tower", "hydra", "tableau"];
  var left = 0, state = "", waiting = [];

  function tell() { var list = waiting; waiting = []; list.forEach(function (f) { f(state === "ready" ? window.RndDuel : null); }); }

  window.RndDuelBoot = {
    base: BASE,
    load: function (done) {
      waiting.push(done);
      if (state === "ready" || state === "failed") return tell();
      if (state) return;
      state = "loading"; left = GAME.length;
      GAME.forEach(function (name) {
        var s = document.createElement("script");
        s.src = BASE + name + ".js" + V;
        s.async = false;                              // download in parallel, run in order
        s.onload = function () { if (--left === 0 && state === "loading") { state = "ready"; tell(); } };
        s.onerror = function () { state = "failed"; if (window.console) console.warn("duel: " + name + ".js did not load"); tell(); };
        document.head.appendChild(s);
      });
    }
  };
})();
