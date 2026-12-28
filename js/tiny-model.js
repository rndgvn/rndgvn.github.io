/* rnd · a language model small enough to be watched at work, on the home page.
   It reads the texts of this site (js/tiny-corpus.js), counts which word follows which, and
   proposes the next one with its probability. It is trained in the visitor's browser when the
   page opens; nothing is sent anywhere. Without JavaScript the box simply is not there. */
(function () {
  "use strict";
  var d = document, root = d.documentElement, box = d.querySelector("[data-tiny-model]");
  if (!box || !window.Map) return;
  var REDUCE = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SAY = {
    en: { name: "a tiny language model", info: "It has read only the texts of this site: {n} words, learned in your browser in {ms} ms. It looks at the last two and works out which one could come next. Pick one, or let it go on by itself.",
      word: "one word", line: "one sentence", again: "start again", heat: "creativity", tip: "the technical name is temperature", next: "possible next words",
      big: "Claude and the others do the same thing on a huge scale: they look at thousands of words at a time and use billions of numbers.",
      start: [["The", "filter"], ["The", "model"], ["Two", "models"], ["The", "computer"], ["When", "I"]] },
    it: { name: "un modello linguistico minuscolo", info: "Ha letto solo i testi di questo sito: {n} parole, imparate nel tuo browser in {ms} ms. Guarda le ultime due e calcola quale può venire dopo. Scegline una, o lascialo continuare da solo.",
      word: "una parola", line: "una frase", again: "ricomincia", heat: "fantasia", tip: "il nome tecnico è temperatura", next: "possibili parole successive",
      big: "Claude e gli altri fanno la stessa cosa in grande: guardano migliaia di parole alla volta e usano miliardi di numeri.",
      start: [["Il", "filtro"], ["Il", "modello"], ["Due", "modelli"], ["Il", "computer"], ["Quando", "scrivo"]] }
  };
  // Italian: l' and dell' are words of their own
  var SPLIT = { en: /[\p{L}\d]+(?:['-][\p{L}\d]+)*|[.,;:?!]/gu, it: /[\p{L}\d]+'(?=\p{L})|[\p{L}\d]+(?:-[\p{L}\d]+)*|[.,;:?!]/gu };
  var models = {}, lang = "", words = [], heat = 1, timer = 0, list = [], el = {};

  function add(map, key, w) { var m = map.get(key); if (!m) map.set(key, m = new Map()); m.set(w, (m.get(w) || 0) + 1); }
  function train(text, split) {
    var t0 = performance.now(), one = new Map(), two = new Map(), n = 0;
    text.split("\n").forEach(function (line) {
      var a = "", b = "";
      (line.match(split) || []).forEach(function (w) { add(one, b, w); add(two, a + " " + b, w); a = b; b = w.toLowerCase(); n++; });
    });
    return { one: one, two: two, n: n, ms: Math.max(1, Math.round(performance.now() - t0)) };
  }
  // every word that has followed these two, or the last one alone, with its probability
  function guess() {
    var m = models[lang], b = (words[words.length - 1] || "").toLowerCase(), a = (words[words.length - 2] || "").toLowerCase(), p = new Map(), out = [], sum = 0;
    function mix(map, weight) { if (!map) return; var all = 0; map.forEach(function (c) { all += c; }); map.forEach(function (c, w) { p.set(w, (p.get(w) || 0) + weight * c / all); }); }
    var pair = m.two.get(a + " " + b);
    mix(m.one.get(b) || m.one.get(""), pair ? 0.25 : 1); mix(pair, 0.75);
    p.forEach(function (v, w) { v = Math.pow(v, 1 / heat); sum += v; out.push([w, v]); });
    out.forEach(function (q) { q[1] /= sum; });
    return out.sort(function (x, y) { return y[1] - x[1]; });
  }
  function draw() { var r = Math.random(); for (var i = 0; i < list.length; i++) { r -= list[i][1]; if (r <= 0) return list[i][0]; } return list[0][0]; }
  function join(ws) { return ws.reduce(function (s, w) { return s + (!s || /^[.,;:?!]$/.test(w) || (lang === "it" && /'$/.test(s)) ? "" : " ") + w; }, ""); }

  function show() {
    list = guess();
    el.out.textContent = (words.length > 26 ? "… " : "") + join(words.slice(-26));
    for (var i = 0; i < 5; i++) {
      var b = el.next.children[i].firstChild, q = list[i];
      b.style.visibility = q ? "" : "hidden"; b.disabled = !q;
      if (q) { b.firstChild.textContent = q[0]; b.lastChild.textContent = (q[1] < 0.01 ? "<1" : Math.round(q[1] * 100)) + "%"; b.style.setProperty("--p", q[1].toFixed(3)); }
    }
  }
  function push(w) { words.push(w); show(); }
  function stop() { clearTimeout(timer); timer = 0; }
  function sentence() {
    stop(); var left = 30;
    (function go() { var w = draw(); push(w); if (--left > 0 && !/^[.?!]$/.test(w)) { if (REDUCE) go(); else timer = setTimeout(go, 130); } })();
  }
  function restart() { // a beginning that leaves at least five ways to go on
    stop(); var s = SAY[lang].start.filter(function (k) { words = k; return guess().length > 4; });
    if (!s.length) s = SAY[lang].start;
    words = s[Math.floor(Math.random() * s.length)].slice(); show();
  }

  function make(tag, cls, text, to) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (to) to.appendChild(e); return e; }
  function button(text, to, fn) { var b = make("button", "tm__btn", text, to); b.type = "button"; b.addEventListener("click", fn); return b; }
  function build() {
    var now = root.classList.contains("lang-it") ? "it" : "en";
    if (now === lang) return;
    stop(); lang = now; heat = 1;
    var s = SAY[lang], m = models[lang] || (models[lang] = train(window.RndCorpus[lang], SPLIT[lang]));
    box.textContent = ""; box.hidden = false; box.lang = lang;
    make("p", "tm__name", s.name, box);
    make("p", "tm__info", s.info.replace("{n}", m.n.toLocaleString(lang)).replace("{ms}", m.ms), box);
    el.out = make("p", "tm__out", "", box); el.out.setAttribute("aria-live", "polite");
    el.next = make("ul", "tm__next", null, box); el.next.setAttribute("aria-label", s.next);
    for (var i = 0; i < 5; i++) (function (n) { var b = make("button", "", null, make("li", "", null, el.next)); b.type = "button"; make("span", "", "", b); make("small", "", "", b); b.addEventListener("click", function () { stop(); if (list[n]) push(list[n][0]); }); })(i);
    var row = make("div", "tm__row", null, box);
    button(s.word, row, function () { stop(); push(draw()); }); button(s.line, row, sentence); button(s.again, row, restart);
    var l = make("label", "tm__heat", s.heat, row), r = make("input", "", null, l);
    r.type = "range"; r.min = 0.4; r.max = 1.8; r.step = 0.1; r.value = 1; l.title = s.tip;
    r.addEventListener("input", function () { heat = +r.value; show(); });
    make("p", "tm__big", s.big, box);
    restart();
  }
  function load() {
    var s = d.createElement("script");
    s.src = box.getAttribute("data-src");
    s.onload = function () { if (!window.RndCorpus) return; build(); new MutationObserver(build).observe(root, { attributes: true, attributeFilter: ["class"] }); };
    d.head.appendChild(s);
  }
  if ("IntersectionObserver" in window) { var io = new IntersectionObserver(function (e) { if (e.some(function (q) { return q.isIntersecting; })) { io.disconnect(); load(); } }, { rootMargin: "600px" }); io.observe(box.parentNode); } else load();
})();
