(function () {
  var day = document.getElementById("day");
  if (day && day.dataset.live === "1") {
    setInterval(function () { if (!document.hidden && !day.querySelector(".expand")) location.reload(); }, 60000);
  }

  // A click on a card opens the timeline and team stats under its row; a second click closes.
  if (day && day.dataset.open) {
    day.addEventListener("click", function (event) {
      var card = event.target.closest("a.game-card");
      if (!card || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      var old = day.querySelector(".expand"), same = old && old.dataset.href === card.getAttribute("href");
      if (old) old.remove();
      if (same) return;
      fetch(card.href).then(function (r) { return r.ok ? r.text() : Promise.reject(); }).then(function (html) {
        var details = new DOMParser().parseFromString(html, "text/html").querySelector("#game .team-detail");
        if (!details) return Promise.reject();
        var box = document.createElement("div");
        box.className = "expand";
        box.dataset.href = card.getAttribute("href");
        var link = document.createElement("a");
        link.className = "btn";
        link.href = card.href;
        link.textContent = day.dataset.open;
        var wrap = document.createElement("div");
        wrap.className = "mh";
        wrap.append(details);
        box.append(link, wrap);
        var last = [].filter.call(card.parentNode.querySelectorAll("a.game-card"), function (c) { return c.offsetTop === card.offsetTop; }).pop();
        day.querySelectorAll(".expand").forEach(function (e) { e.remove(); });
        last.after(box);
      }).catch(function () { location.href = card.href; });
    });
  }

  // Column sorting of the country tables: first click descending (names ascending), then reversed.
  document.addEventListener("click", function (event) {
    var button = event.target.closest(".yf th button");
    if (!button) return;
    var th = button.parentNode, table = th.closest("table"), body = table.tBodies[0], key = th.cellIndex;
    var now = th.getAttribute("aria-sort");
    var dir = now ? (now === "descending" ? "ascending" : "descending") : key ? "descending" : "ascending";
    var value = function (row) { var c = row.cells[key]; return c.dataset.v || c.textContent.trim(); };
    [].slice.call(body.rows).sort(function (a, b) {
      return value(a).localeCompare(value(b), undefined, { numeric: true }) * (dir === "ascending" ? 1 : -1);
    }).forEach(function (row) { body.appendChild(row); });
    table.querySelectorAll("th").forEach(function (h) { h.removeAttribute("aria-sort"); });
    th.setAttribute("aria-sort", dir);
  });

  var root = document.getElementById("spoiler");
  if (!root) return;
  var boxes = [].slice.call(root.querySelectorAll(".seen-toggle"));
  var all = function () { return boxes.every(function (b) { return b.checked; }); };
  function load() { try { return JSON.parse(localStorage.getItem("spoiler_seen") || "[]"); } catch (e) { return []; } }
  function remember(id) {
    try { localStorage.setItem("spoiler_seen", JSON.stringify(load().filter(function (x) { return x !== id; }).concat(id).slice(-300))); } catch (e) {}
  }
  // One-way: a revealed result cannot be hidden again.
  function check(box) {
    box.checked = true;
    box.disabled = true;
    remember(box.id);
    if (all()) document.cookie = "spoiler_seen=" + encodeURIComponent(root.dataset.round) + "; path=/; max-age=259200; samesite=lax";
  }
  function show(card) {
    var body = card.querySelector(".spoiler-body");
    body.querySelector(".score").textContent = body.dataset.score;
    card.classList.add("shown");
  }
  var seen = load();
  boxes.forEach(function (box) {
    var card = box.parentNode;
    box.addEventListener("change", function () { check(box); });
    card.querySelector(".reveal").addEventListener("click", function () { show(card); });
    var link = card.querySelector(".youtube");
    if (link) link.addEventListener("click", function () { check(box); });
    if (seen.indexOf(box.id) >= 0) { check(box); show(card); }
  });
  document.getElementById("check-all").addEventListener("click", function () { boxes.forEach(check); });

  // Leaving before everything is revealed: other pages may show results.
  var dialog = document.getElementById("leave");
  var target = null;
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[href]");
    if (!link || link.target || all()) return;
    event.preventDefault();
    target = link.href;
    dialog.returnValue = "";
    dialog.showModal();
  });
  dialog.addEventListener("close", function () { if (dialog.returnValue === "leave" && target) location.href = target; });
})();
