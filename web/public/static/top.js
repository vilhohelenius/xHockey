// Top bar: light/dark button and search dropdown.
(function () {
  var root = document.documentElement;
  // ponytail: sets the cookie only; the saved account preference changes on the settings page.
  document.querySelector(".top .mode").addEventListener("click", function () {
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    document.cookie = "theme=" + root.dataset.theme + "; path=/; max-age=31536000; samesite=lax";
  });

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
})();
