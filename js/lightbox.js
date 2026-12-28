/*
  Certificate viewer. Enhancement only: without JavaScript (or without
  <dialog> support) the thumbnails stay plain links to the full image.
*/
(function () {
  "use strict";

  var links = document.querySelectorAll("a[data-lightbox]");
  if (!links.length || typeof HTMLDialogElement !== "function") return;

  var dlg = document.createElement("dialog");
  dlg.className = "lightbox";
  dlg.setAttribute("aria-label", "certificate");
  dlg.innerHTML =
    '<img alt="">' +
    '<div class="lightbox__bar">' +
      '<a class="lightbox__open" target="_blank" rel="noopener">open full size</a>' +
      '<button type="button" class="lightbox__close">close</button>' +
    "</div>";
  document.body.appendChild(dlg);

  var img = dlg.querySelector("img");
  var full = dlg.querySelector(".lightbox__open");
  var lastLink = null;

  function close() { dlg.close(); }

  dlg.querySelector(".lightbox__close").addEventListener("click", close);
  // click on the dark backdrop (outside the box) closes it
  dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });
  dlg.addEventListener("close", function () {
    img.removeAttribute("src");
    if (lastLink) lastLink.focus();
  });

  Array.prototype.forEach.call(links, function (a) {
    a.addEventListener("click", function (e) {
      // let ctrl/cmd/middle clicks open a new tab as usual
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      var thumb = a.querySelector("img");
      img.src = a.href;
      img.alt = thumb ? thumb.alt : "";
      full.href = a.href;
      lastLink = a;
      dlg.showModal();
    });
  });
})();
