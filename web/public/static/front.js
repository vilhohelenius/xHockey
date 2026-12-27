(function () {
  // As in Morning Hockey: every 30 s while something is live, and at once when the page is reopened.
  function due() {
    var d = document.getElementById("day");
    return d && (d.dataset.live === "1" || Date.now() >= Date.parse(d.dataset.next));
  }
  function update() {
    if (document.hidden) return;
    window.swap(location.href, true);
  }
  setInterval(function () { if (due()) update(); }, 30000);
  // The page may come from the browser's cache (Back): renewed quietly when it is older than its lifetime or something was changed meanwhile.
  function ver() { var m = document.cookie.match(/(?:^|;\s*)xh_v=([^;]*)/); return m ? m[1] : ""; }
  function back() {
    var d = document.getElementById("day");
    if (d && d.dataset.rendered && (Date.now() - Number(d.dataset.rendered) > Number(d.dataset.ttl) * 1000 || ver() !== d.dataset.ver)) update();
  }
  document.addEventListener("visibilitychange", back);
  addEventListener("pageshow", function (event) { if (event.persisted) back(); });
  back();

  // Morning Hockey's game panel: opens after the tapped card, a second tap, × or Escape closes it.
  var open = null; // { id, el, trigger }
  function close() {
    if (!open) return;
    open.el.remove();
    open.trigger.setAttribute("aria-expanded", "false");
    open = null;
  }
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  // A game's panel numbers, fetched once per 30 s (also ahead of the tap: on hover or touch).
  var details = {};
  function detail(id, ttl) {
    var c = details[id];
    if (!c || Date.now() - c.t > c.ttl) {
      c = details[id] = { t: Date.now(), ttl: ttl || 30000, p: fetch("/games/" + id + "?show=1").then(function (r) { return r.ok ? r.text() : Promise.reject(); }) };
      c.p.catch(function () { delete details[id]; });
    }
    return c.p;
  }
  function ahead(event) {
    var card = event.target.closest && event.target.closest("#day a.game-card");
    if (card && !document.getElementById("d-" + card.getAttribute("href").split("/").pop().split("?")[0]) && !(navigator.connection && navigator.connection.saveData)) detail(card.getAttribute("href").split("/").pop().split("?")[0]).catch(function () {});
  }
  document.addEventListener("pointerover", ahead);
  document.addEventListener("touchstart", ahead, { passive: true });
  // Games not played yet have no numbers in the page; their previews are fetched one by one while the page is quiet.
  var warming = 0;
  function warmPreviews() {
    if (navigator.connection && navigator.connection.saveData) return;
    var run = ++warming;
    var ids = [].slice.call(document.querySelectorAll("#day .day-panel:not([hidden]) a.game-card")).map(function (a) { return a.getAttribute("href").split("/").pop().split("?")[0]; })
      .filter(function (id) { return !document.getElementById("d-" + id); });
    (function next() {
      var id = ids.shift();
      if (id && run === warming) detail(id, 300000).then(next, next);
    })();
  }
  var idle = window.requestIdleCallback || function (f) { setTimeout(f, 1200); };
  idle(warmPreviews);
  document.addEventListener("swapped", function () { idle(warmPreviews); });

  // As in Morning Hockey every day of the window is already in the page: the arrows only switch panels.
  var rememberDay;
  function goDay(o) {
    var day = document.getElementById("day");
    var panel = day && day.querySelector('.day-panel[data-offset="' + o + '"]');
    if (!panel) return;
    close();
    day.querySelectorAll(".day-panel").forEach(function (p) { p.hidden = p !== panel; });
    var nav = document.querySelector(".day-nav");
    nav.querySelector("h2").firstChild.nodeValue = panel.dataset.title;
    nav.querySelector("small").textContent = panel.dataset.sub;
    var keep = /spoiler=off/.test(location.search) ? "spoiler=off" : "";
    nav.querySelectorAll("a.arrow[data-step]").forEach(function (a) {
      var to = o + Number(a.dataset.step);
      a.setAttribute("href", "/?day=" + to + (keep ? "&" + keep : ""));
      if (day.querySelector('.day-panel[data-offset="' + to + '"]')) a.removeAttribute("aria-disabled"); else a.setAttribute("aria-disabled", "true");
    });
    day.dataset.day = o ? panel.dataset.date : "";
    history.replaceState(null, "", o ? "/?day=" + o + (keep ? "&" + keep : "") : "/" + (keep ? "?" + keep : ""));
    rememberDay();
    idle(warmPreviews);
  }
  // Capture phase: the in-place fetch of top.js never sees these clicks.
  document.addEventListener("click", function (event) {
    var a = event.target.closest(".day-nav a.arrow[data-step]");
    var panel = document.querySelector("#day .day-panel:not([hidden])");
    if (!a || !panel || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (a.getAttribute("aria-disabled") !== "true") goDay(Number(panel.dataset.offset) + Number(a.dataset.step));
  }, true);

  // card: element with the score row; place(box) puts the panel into the page.
  // Closing a tall panel above, or a panel filling in, must not move the tapped card on screen (Safari anchors to content below).
  function steady(el, change) {
    var top = el.getBoundingClientRect().top;
    change();
    var moved = el.getBoundingClientRect().top - top;
    if (moved) scrollBy(0, moved);
  }
  function toggle(id, card, labels, trigger, place) {
    if (open && open.id === id) return close();
    steady(card, close);
    var url = "/games/" + id + "?show=1";
    var box = node("div", "mh expand"), panel = node("div", "team-detail"), header = node("div", "team-detail-header");
    var side = function (name) { return card.querySelector(".team." + name); };
    var logo = function (name) { var img = node("img", "team-detail-logo"); img.src = side(name).querySelector("img").src; img.alt = ""; return img; };
    var abbrev = function (name) { return node("span", "team-detail-name", side(name).textContent.trim()); };
    var x = node("button", "icon-btn team-detail-close");
    x.type = "button";
    x.setAttribute("aria-label", labels.close);
    x.innerHTML = '<svg class="ic" aria-hidden="true"><use href="/static/icons.svg#i-close"></use></svg>';
    x.addEventListener("click", close);
    header.append(logo("away"), abbrev("away"), node("span", "team-detail-vs", "–"), abbrev("home"), logo("home"), x);
    var full = node("a", "archive-link game-detail-full", labels.full);
    full.href = url;
    panel.append(header, full);
    box.append(panel);
    var mine = open = { id: id, el: box, trigger: trigger };
    // The panel opens at once with its header; the numbers arrive into it (often already fetched on hover).
    var wait = node("div", "team-detail-body loading", "…");
    panel.append(wait);
    steady(card, function () { place(box); });
    trigger.setAttribute("aria-expanded", "true");
    function fill(root) {
      var body = root.querySelector(".team-detail-body");
      if (!body) return Promise.reject(); // not played yet: the game page has the preview
      steady(card, function () {
        wait.replaceWith(body);
        var video = root.querySelector(".game-card-youtube");
        if (video) panel.append(video);
      });
    }
    // The numbers ride along in the page; a game that started since is fetched.
    var tpl = document.getElementById("d-" + id);
    if (tpl) return void fill(tpl.content.cloneNode(true));
    detail(id).then(function (html) {
      if (open !== mine) return;
      return fill(new DOMParser().parseFromString(html, "text/html").querySelector("#game"));
    }).catch(function () { if (open === mine) location.href = url; });
  }
  document.addEventListener("keydown", function (event) { if (event.key === "Escape") close(); });

  // Delegated: the day's content is replaced in place.
  document.addEventListener("click", function (event) {
    var card = event.target.closest("#day a.game-card");
    if (!card || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    toggle(card.getAttribute("href").split("/").pop().split("?")[0], card, card.closest("#day").dataset, card, function (box) { card.after(box); });
  });
  // An open panel stays where it is (no height jump, so no scroll jump); its numbers are then renewed.
  document.addEventListener("swapped", function () {
    if (!open) return;
    var mine = open, card = document.querySelector('#day a.game-card[href^="/games/' + mine.id + '"]');
    if (!card) return close();
    card.after(mine.el);
    mine.trigger = card;
    card.setAttribute("aria-expanded", "true");
    var tpl = document.getElementById("d-" + mine.id), old = mine.el.querySelector(".team-detail-body"), fresh = tpl && tpl.content.querySelector(".team-detail-body");
    if (fresh && old) return old.replaceWith(fresh.cloneNode(true));
    fetch("/games/" + mine.id + "?show=1", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : Promise.reject(); }).then(function (html) {
      var body = new DOMParser().parseFromString(html, "text/html").querySelector("#game .team-detail-body");
      var old = mine.el.querySelector(".team-detail-body");
      if (open === mine && body && old) old.replaceWith(body);
    }).catch(function () {});
  });
  document.addEventListener("click", function (event) {
    if (!event.target.closest(".refresh")) return;
    // The spoiler view binds its checkboxes once, so it reloads.
    if (document.getElementById("spoiler")) return location.reload();
    // Often nothing has changed, so the spin is the feedback.
    document.body.classList.add("refreshing");
    Promise.all([window.swap(location.href, false, true), new Promise(function (done) { setTimeout(done, 600); })])
      .then(function () { document.body.classList.remove("refreshing"); });
  });

  // The day last viewed is remembered per tab (gone when the tab is closed); a new visit starts at today's games.
  rememberDay = function () {
    var d = document.getElementById("day");
    try { if (d) sessionStorage.setItem("xh_day", d.dataset.day || ""); } catch (e) {}
  };
  try {
    var kept = sessionStorage.getItem("xh_day"), shown = document.getElementById("day");
    var target = kept && shown && !/[?&]day=/.test(location.search) && shown.querySelector('.day-panel[data-date="' + kept + '"]');
    if (target && kept !== (shown.dataset.day || "")) goDay(Number(target.dataset.offset));
  } catch (e) {}
  rememberDay();
  document.addEventListener("swapped", rememberDay);

  // Back from the game page, a team page, ...: the browser restores the scroll itself (as in Morning Hockey); the open card is remembered in the history entry.
  function saveState() { try { history.replaceState({ open: open ? open.id : null }, ""); } catch (e) {} }
  addEventListener("pagehide", saveState);
  document.addEventListener("click", function (event) { if (event.target.closest("a[href]")) saveState(); }, true);
  var saved = history.state;
  var again = saved && saved.open && document.querySelector('#day a.game-card[href^="/games/' + saved.open + '"]');
  if (again) again.click();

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

  // Spoiler view. Seen games live in localStorage and, when signed in, in the account (data-seen), so every device agrees.
  // It is rebuilt in place when box scores arrive late, so everything is bound again after each swap.
  var root = null, boxes = [];
  var all = function () { return boxes.every(function (b) { return b.checked; }); };
  function load() { try { return JSON.parse(localStorage.getItem("spoiler_seen") || "[]"); } catch (e) { return []; } }
  function remember(id) {
    try { localStorage.setItem("spoiler_seen", JSON.stringify(load().filter(function (x) { return x !== id; }).concat(id).slice(-300))); } catch (e) {}
  }
  function save(ids) {
    if (root.dataset.user !== "1" || !ids.length) return;
    fetch("/spoiler-seen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: ids }), keepalive: true }).catch(function () {});
  }
  // One-way: a revealed result cannot be hidden again.
  function check(box, quiet) {
    var fresh = !box.checked;
    box.checked = true;
    box.disabled = true;
    remember(box.id);
    if (all()) document.cookie = "spoiler_seen=" + encodeURIComponent(root.dataset.round) + "; path=/; max-age=259200; samesite=lax";
    if (fresh && !quiet) save([box.id.replace("seen-", "")]);
  }
  function show(card) {
    var body = card.querySelector(".spoiler-body");
    body.querySelector(".score").textContent = body.dataset.score;
    card.classList.add("shown");
    // The top ticker's masked score for this game opens with the card.
    var id = card.querySelector(".seen-toggle").id.replace("seen-", "");
    document.querySelectorAll('.mini-game[href^="/games/' + id + '"] b[data-score], .strip .game-card[href^="/games/' + id + '"] .score[data-score]').forEach(function (el) {
      el.textContent = el.dataset.score;
    });
  }
  function bindSpoiler() {
    root = document.getElementById("spoiler");
    if (!root) return;
    boxes = [].slice.call(root.querySelectorAll(".seen-toggle"));
    var account = (root.dataset.seen || "").split(",").filter(Boolean);
    var seen = load();
    var upload = [];
    boxes.forEach(function (box) {
      var card = box.parentNode, body = card.querySelector(".spoiler-body"), id = box.id.replace("seen-", "");
      // Once marked seen, a tap anywhere on the score reveals it and opens the game panel (wide, after the card).
      var reveal = function () {
        show(card);
        toggle(id, body, root.dataset, body, function (panel) { card.after(panel); });
      };
      box.addEventListener("change", function () { check(box); });
      card.querySelector(".reveal").addEventListener("click", reveal);
      body.addEventListener("click", function (event) { if (box.checked && !event.target.closest("a")) reveal(); });
      var link = card.querySelector(".youtube");
      if (link) link.addEventListener("click", function () { check(box); });
      var inAccount = account.indexOf(id) >= 0;
      if (inAccount || seen.indexOf(box.id) >= 0) {
        check(box, true);
        show(card);
        if (!inAccount) upload.push(id);
      }
    });
    save(upload);
    root.querySelector("#check-all").addEventListener("click", function () {
      var ids = [];
      boxes.forEach(function (b) { if (!b.checked) ids.push(b.id.replace("seen-", "")); check(b, true); });
      save(ids);
    });
  }
  bindSpoiler();
  document.addEventListener("swapped", bindSpoiler);

  // Leaving before everything is revealed: other pages may show results.
  var target = null;
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[href]");
    var dialog = document.getElementById("leave");
    if (!root || !dialog || !document.contains(root) || !link || link.target || link.classList.contains("game-detail-full") || all()) return;
    event.preventDefault();
    event.stopPropagation(); // top.js would otherwise swap a same-page link (/?spoiler=off) in behind the dialog
    target = link.href;
    dialog.returnValue = "";
    dialog.showModal();
    if (document.activeElement) document.activeElement.blur(); // no focus ring on "Stay"
  }, true);
  document.addEventListener("close", function (event) {
    if (event.target.id === "leave" && event.target.returnValue === "leave" && target) location.href = target;
  }, true);
})();
