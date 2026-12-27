// Top bar: sidebar, search, in-place page updates and the score strips.
(function () {
  var form = document.querySelector(".top .find"), input = form.querySelector("input"), results = form.querySelector(".results"), latest = 0, timer;
  input.addEventListener("input", function () {
    var q = input.value.trim(), id = ++latest;
    clearTimeout(timer);
    if (q.length < 2) { results.hidden = true; return; }
    timer = setTimeout(function () {
      fetch("/search?part=1&q=" + encodeURIComponent(q)).then(function (r) { return r.ok ? r.text() : Promise.reject(); }).then(function (html) {
        if (id !== latest) return;
        results.innerHTML = html;
        results.hidden = false;
      }).catch(function () {});
    }, 250);
  });
  input.addEventListener("keydown", function (event) { if (event.key === "Escape") results.hidden = true; });
  document.addEventListener("click", function (event) { if (!event.target.closest(".find")) results.hidden = true; });

  var side = document.getElementById("sidebar");
  document.querySelector(".menu-btn").addEventListener("click", function () { side.showModal(); side.focus(); });
  // A tap on the backdrop (the dialog element itself) or × closes it.
  side.addEventListener("click", function (event) { if (event.target === side || event.target.closest(".side-close")) side.close(); });

  var top = document.querySelector(".top"), findButton = top.querySelector(".find-btn");
  function searching(on) {
    top.classList.toggle("searching", on);
    findButton.setAttribute("aria-expanded", on);
    // Focus in the same tap, or iOS will not open the keyboard.
    if (on) input.focus(); else results.hidden = true;
  }
  findButton.addEventListener("click", function () { searching(!top.classList.contains("searching")); });
  document.addEventListener("click", function (event) { if (!event.target.closest(".find, .find-btn")) searching(false); });
  input.addEventListener("keydown", function (event) { if (event.key === "Escape") searching(false); });

  // Score strips turn like a drum: items curve away towards the edges and the scroll stops at the ends.
  var strips = [].slice.call(document.querySelectorAll(".strip, .drumbar"));
  function turn(strip) {
    var half = strip.clientWidth / 2;
    if (!half) return;
    [].forEach.call(strip.children, function (item) {
      var t = (item.offsetLeft + item.offsetWidth / 2 - strip.scrollLeft - half) / half;
      var k = Math.min(1, Math.max(0, Math.abs(t) - 0.3) / 0.7);
      // The wide strip has no end padding: curve a side only while there is more to scroll that way.
      if (strip.classList.contains("strip")) {
        var left = t < 0 ? strip.scrollLeft : strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
        k *= Math.min(1, Math.max(0, left) / 200);
      }
      item.style.transform = k ? "perspective(260px) rotateY(" + (t > 0 ? 1 : -1) * 50 * k + "deg) scale(" + (1 - 0.2 * k) + ")" : "";
      item.style.opacity = 1 - 0.55 * k;
    });
  }
  strips.forEach(function (strip) {
    strip.addEventListener("scroll", function () { requestAnimationFrame(function () { turn(strip); }); }, { passive: true });
    // A mouse wheel scrolls the strip until it reaches an end.
    strip.addEventListener("wheel", function (event) {
      var max = strip.scrollWidth - strip.clientWidth, d = event.deltaY;
      if (Math.abs(d) <= Math.abs(event.deltaX) || (d < 0 ? strip.scrollLeft <= 0 : strip.scrollLeft >= max - 1)) return;
      event.preventDefault();
      strip.scrollLeft += d;
    }, { passive: false });
  });
  var turnAll = function () { strips.forEach(turn); };
  addEventListener("resize", turnAll);
  addEventListener("load", turnAll);
  turnAll();

  // In-place updates: every [data-swap] block is replaced from the fetched page, no reload.
  var wanted = 0;
  // quiet: a background refresh that fails keeps the page as it is.
  // Pages fetched ahead (neighbouring days) wait here for a minute, so a click shows them at once.
  var pages = {};
  // The logos of a fetched page are loaded and decoded ahead, so swapping the day in does not flash them.
  var warmed = {};
  function warm(html) {
    new DOMParser().parseFromString(html, "text/html").querySelectorAll("[data-swap] img[src]").forEach(function (img) {
      var src = img.getAttribute("src");
      if (warmed[src]) return;
      var copy = warmed[src] = new Image();
      copy.src = src;
      if (copy.decode) copy.decode().catch(function () {});
    });
  }
  function page(url, fresh) {
    var c = pages[url];
    if (!fresh && c && Date.now() - c.t < 60000) return c.p;
    var p = fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : Promise.reject(); });
    pages[url] = { t: Date.now(), p: p };
    p.then(warm, function () { delete pages[url]; });
    return p;
  }
  window.prefetch = function (url) { if (!(navigator.connection && navigator.connection.saveData)) page(url).catch(function () {}); };
  // fresh: skip the prefetched copy. A prefetched copy is shown first and then renewed quietly.
  window.swap = function (url, quiet, fresh) {
    var id = ++wanted;
    var hit = !fresh && !quiet && pages[url] && Date.now() - pages[url].t < 60000;
    return page(url, !hit).then(function (html) {
      if (id !== wanted) return;
      var next = new DOMParser().parseFromString(html, "text/html").querySelectorAll("[data-swap]");
      var here = document.querySelectorAll("[data-swap]");
      if (next.length !== here.length) return Promise.reject(); // different view: load it
      // Sideways scroll positions survive the replacement; the page itself does not move.
      var scrollers = function () { return [].slice.call(document.querySelectorAll(".strip, .drumbar, .yf-scroll")); };
      var left = scrollers().map(function (el) { return el.scrollLeft; });
      here.forEach(function (el, i) { el.innerHTML = next[i].innerHTML; });
      scrollers().forEach(function (el, i) { el.scrollLeft = left[i] || 0; });
      turnAll();
      document.dispatchEvent(new Event("swapped"));
      if (hit) window.swap(url, true, true);
    }).catch(function () { if (!quiet) location.href = url; });
  };
  document.addEventListener("click", function (event) {
    var link = event.target.closest("[data-swap] a[href]");
    if (!link || link.hasAttribute("data-reload") || link.pathname !== location.pathname || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    history.replaceState(null, "", link.href);
    window.swap(link.href);
  });
})();

// "Back to scores" goes back in history when the visitor came from this site, so the front page returns from cache at its old scroll position.
document.addEventListener("click", function (event) {
  var link = event.target.closest && event.target.closest("a.back-link");
  if (link && history.length > 1 && document.referrer.indexOf(location.origin) === 0) { event.preventDefault(); history.back(); }
});

// Favorite stars toggle without reloading the table (the server answers 204, or 409 when the limit is reached).
document.addEventListener("submit", async (e) => {
    const form = e.target.closest && e.target.closest("form.fav-star");
    if (!form) return;
    e.preventDefault();
    const button = form.querySelector("button");
    const add = button.value === "add";
    const body = new FormData(form);
    body.set("action", button.value);
    const res = await fetch("/favorites", { method: "POST", body, headers: { "x-fetch": "1" } });
    if (res.status === 409) return void (button.title = document.documentElement.lang === "fi" ? "Suosikit ovat täynnä" : "Favorites are full");
    if (!res.ok) return;
    button.value = add ? "remove" : "add";
    button.textContent = add ? "★" : "☆";
    button.setAttribute("aria-pressed", String(add));
});

// Help popovers open next to their ⓘ button, kept inside the viewport (placed before they show, so no flash in the middle).
document.addEventListener("beforetoggle", function (e) {
  var pop = e.target;
  if (!pop.classList || !pop.classList.contains("help-pop") || e.newState !== "open") return;
  var btn = document.querySelector('[popovertarget="' + pop.id + '"]');
  if (!btn) return;
  var r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth * 0.9), m = 8;
  var left = Math.min(Math.max(m, r.left + r.width / 2 - w / 2), innerWidth - w - m);
  var v = r.top > innerHeight / 2 ? "bottom:" + (innerHeight - r.top + 4) + "px;top:auto" : "top:" + (r.bottom + 4) + "px;bottom:auto";
  pop.style.cssText += ";margin:0;inset:auto;right:auto;left:" + left + "px;" + v;
}, true);

// Intermission countdowns (.int-clock, data-end = epoch ms) tick every second.
setInterval(() => {
  for (const el of document.querySelectorAll(".int-clock")) {
    const s = Math.max(0, Math.round((Number(el.dataset.end) - Date.now()) / 1000));
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
}, 1000);
