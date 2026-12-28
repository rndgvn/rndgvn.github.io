/*
  Small interface effects. Enhancement only: without JavaScript every
  element is already visible and every link works.
*/
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js");

  var reduce = !!(window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var finePointer = !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
  var each = function (sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); };

  // ---- language: English by default, Italian if chosen (saved in the browser) ----
  var cur = function () { return root.classList.contains("lang-it") ? "it" : "en"; };
  if (!root.getAttribute("data-title-en")) root.setAttribute("data-title-en", document.title);
  function setLang(l, save) {
    root.classList.toggle("lang-it", l === "it");
    root.lang = l;
    if (save) { try { localStorage.setItem("lang", l); } catch (e) {} }
    each(".lang-switch button", function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-lang") === l ? "true" : "false");
    });
    var t = root.getAttribute("data-title-" + l);
    if (t) document.title = t;
  }
  setLang(cur(), false);
  each(".lang-switch button", function (b) {
    b.addEventListener("click", function () { setLang(b.getAttribute("data-lang"), true); });
  });

  // ---- days counted from a start date ----
  each("[data-days-since]", function (el) {
    var p = el.getAttribute("data-days-since").split("-");
    var start = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    var days = Math.floor((Date.now() - start) / 86400000) + 1;
    if (days > 0) el.textContent = (el.classList.contains("it") ? "giorno " : "day ") + days;
  });

  // ---- "copy" buttons next to citations ----
  each("[data-copy]", function (b) {
    b.addEventListener("click", function () {
      var pre = b.parentNode.querySelector("pre");
      if (!pre || !navigator.clipboard) return;
      navigator.clipboard.writeText(pre.textContent.trim()).then(function () {
        var old = b.textContent;
        b.textContent = cur() === "it" ? "copiato" : "copied";
        setTimeout(function () { b.textContent = old; }, 1400);
      });
    });
  });

  // ---- nav gets a glass background once the page scrolls (only colours: a change of size here made the page tremble) ----
  var nav = document.querySelector(".nav");
  if (nav) {
    var onScroll = function () { nav.classList.toggle("nav--stuck", window.scrollY > 8); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // ---- text decodes from random characters (telecom feel) ----
  var GLYPHS = "01<>/\\_-=+*#$%";
  // the words a reader sees: no screen-reader-only text, no copy in the other language
  function shownText(node) {
    var c = node.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll(".vh, .en, .it"), function (n) {
      if (n.classList.contains("vh") || !n.classList.contains(cur())) n.parentNode && n.parentNode.removeChild(n);
    });
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function scramble(el) {
    if (reduce || el._busy) return;
    // with two languages, only the visible one is animated
    var t = el.querySelector(":scope > ." + cur()) || el;
    // the original markup (a censored name, for instance) is put back at the end
    if (t._html == null) t._html = t.innerHTML;
    var final = shownText(t);
    if (!final) return;
    el._busy = true;
    // random letters are wider or narrower than the real ones: the size is held still, or what follows would jump
    var box = el.getBoundingClientRect(), line = box.height < 2 * parseFloat(getComputedStyle(el).fontSize), was = el.getAttribute("style");
    el.style.minWidth = box.width + "px"; el.style.height = box.height + "px";
    if (line) { el.style.whiteSpace = "nowrap"; el.style.overflowX = "clip"; }
    var frame = 0, total = Math.max(8, final.length * 2);
    (function step() {
      frame++;
      var out = "";
      for (var i = 0; i < final.length; i++) {
        var c = final.charAt(i);
        out += (c === " " || frame >= total * (i + 1) / final.length)
          ? c : GLYPHS.charAt(Math.floor(Math.random() * GLYPHS.length));
      }
      t.textContent = out;
      if (frame < total) setTimeout(step, 28);
      else { t.innerHTML = t._html; if (was) el.setAttribute("style", was); else el.removeAttribute("style"); el._busy = false; }
    })();
  }
  each("[data-scramble]", function (el) {
    el.addEventListener("mouseenter", function () { scramble(el); });
    el.addEventListener("focus", function () { scramble(el); });
  });

  // ---- sections slide in when they reach the screen ----
  var revealed = document.querySelectorAll("[data-reveal]");
  if (revealed.length) {
    if (reduce || !("IntersectionObserver" in window)) {
      each("[data-reveal]", function (el) { el.classList.add("in"); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add("in");
          if (e.target.matches("h2[data-scramble]")) scramble(e.target);
          io.unobserve(e.target);
        });
      }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
      each("[data-reveal]", function (el) { io.observe(el); });
    }
  }

  // ---- amber light that follows the pointer along card borders ----
  if (finePointer) {
    each(".spot", function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left) + "px");
        el.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
  }

  // ---- certificates tilt toward the pointer ----
  if (finePointer && !reduce) {
    each(".tl__cert a", function (a) {
      var img = a.querySelector("img");                      // the link stays still, so that it never slips from under the pointer
      if (!img) return;
      a.addEventListener("pointermove", function (e) {
        var r = a.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        img.style.transform = "perspective(600px) rotateX(" + (-y * 12).toFixed(1) +
          "deg) rotateY(" + (x * 14).toFixed(1) + "deg) translateY(-3px)";
      });
      a.addEventListener("pointerleave", function () { img.style.transform = ""; });
    });
  }

  // ---- timeline: amber line fills as you scroll, stops light up ----
  var tl = document.querySelector(".timeline");
  if (tl) {
    var stops = tl.querySelectorAll(".tl");
    var ticking = false;
    var update = function () {
      ticking = false;
      var top = tl.getBoundingClientRect().top;
      var anchor = window.innerHeight * 0.62;
      var last = stops[stops.length - 1];
      var max = last.offsetTop + 12;
      var h = Math.max(0, Math.min(max, anchor - top));
      tl.style.setProperty("--fill", h + "px");
      for (var i = 0; i < stops.length; i++) {
        stops[i].classList.toggle("reached", stops[i].offsetTop + 8 <= h);
      }
    };
    var ask = function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    update();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
  }
})();
