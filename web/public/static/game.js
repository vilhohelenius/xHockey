// Game page controls, ported from Morning Hockey's app.js. Delegated: one listener each,
// so it keeps working when the page content is refreshed.
(function () {
  var picked = {}; // view and team survive the live refresh
  function pressed(group, button) {
    group.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b === button); });
  }
  function show(selector, key, value) {
    document.querySelectorAll(selector).forEach(function (s) { s.classList.toggle("is-hidden", s.dataset[key] !== value); });
  }
  var pickers = [[".roster-team-picker", ".roster-team-section", "team"], [".player-view-picker", ".player-view-section", "pview"], [".xgshare-picker", ".xgshare-section", "strength"]];

  function sort(th) {
    var table = th.closest("table"), key = th.dataset.sort, body = table.tBodies[0];
    var dir = th.classList.contains("sort-desc") ? "asc" : th.classList.contains("sort-asc") ? "desc" : th.dataset.firstDir || "desc";
    var text = th.dataset.type === "text", sign = dir === "asc" ? 1 : -1;
    Array.from(body.rows).sort(function (a, b) {
      return sign * (text ? a.dataset[key].localeCompare(b.dataset[key]) : a.dataset[key] - b.dataset[key]);
    }).forEach(function (row, i) {
      body.appendChild(row);
      var rank = row.querySelector(".col-rank");
      if (rank) rank.textContent = i + 1;
    });
    table.querySelectorAll("th").forEach(function (h) { h.classList.remove("sort-asc", "sort-desc"); });
    th.classList.add("sort-" + dir);
  }

  function filterShots(map) {
    var on = {};
    map.querySelectorAll(".shotmap-chips").forEach(function (g) {
      on[g.dataset.filter] = Array.from(g.querySelectorAll('button[aria-pressed="true"]'), function (b) { return b.dataset.value; });
    });
    var player = map.querySelector(".shotmap-player").value;
    map.querySelectorAll(".shot").forEach(function (shot) {
      var d = shot.dataset;
      var visible = (!on.str[0] || d.str === on.str[0]) && (!on.period[0] || d.period === on.period[0]) && on.result.includes(d.result) && (!player || d.player === player);
      shot.style.display = visible ? "" : "none";
    });
  }

  // xG share chart: a tap on a headshot highlights it and shows the name; again or the empty plot clears.
  function pickDot(plot, event) {
    var tip = plot.querySelector(".scatter-tip");
    if (tip && tip.contains(event.target)) return;
    if (tip) tip.remove();
    var dot = event.target.closest(".xgshare-dot");
    if (dot) event.preventDefault();
    if (dot && dot.classList.contains("is-picked")) dot = null;
    plot.querySelectorAll(".xgshare-dot").forEach(function (d) {
      d.classList.toggle("is-dimmed", !!dot && d !== dot);
      d.classList.toggle("is-picked", d === dot);
    });
    if (!dot) return;
    var left = parseFloat(dot.style.left), top = parseFloat(dot.style.top);
    tip = document.createElement("a");
    tip.className = "scatter-tip";
    tip.href = dot.href;
    var name = document.createElement("strong"), link = document.createElement("span");
    name.textContent = dot.dataset.name;
    link.className = "scatter-tip-link";
    link.textContent = plot.dataset.link + " →";
    tip.append(name, link);
    tip.style[left > 50 ? "right" : "left"] = (left > 50 ? 100 - left : left) + "%";
    tip.style[top > 60 ? "bottom" : "top"] = (top > 60 ? 100 - top + 6 : top + 6) + "%";
    plot.appendChild(tip);
  }

  // xG flow: a tap on a goal shows when and who; again or elsewhere closes it.
  function pickGoal(goal) {
    var open = document.querySelector(".flow-plot .scatter-tip"), same = goal && goal.classList.contains("is-picked");
    if (open) open.remove();
    document.querySelectorAll(".flow-goal.is-picked").forEach(function (g) { g.classList.remove("is-picked"); });
    if (!goal || same) return;
    goal.classList.add("is-picked");
    var left = goal.dataset.x / 3.3, top = (Number(goal.dataset.y) + 4) / 1.48;
    var tip = document.createElement("div"), name = document.createElement("strong"), sub = document.createElement("span");
    tip.className = "scatter-tip";
    name.textContent = goal.dataset.name;
    sub.textContent = goal.dataset.sub;
    tip.append(name, sub);
    tip.style[left > 50 ? "right" : "left"] = (left > 50 ? 100 - left : left) + "%";
    tip.style[top > 55 ? "bottom" : "top"] = (top > 55 ? 100 - top + 6 : top + 6) + "%";
    goal.closest(".flow-plot").appendChild(tip);
  }
  document.addEventListener("keydown", function (event) {
    var goal = event.target.closest && event.target.closest(".flow-goal");
    if (goal && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); pickGoal(goal); }
  });

  document.addEventListener("click", function (event) {
    var el = event.target;
    if (!el.closest(".flow-plot .scatter-tip")) pickGoal(el.closest(".flow-goal"));
    var plot = el.closest(".xgshare-plot");
    if (plot) return pickDot(plot, event);
    var th = el.closest(".stats-table th[data-sort]");
    if (th) return sort(th);
    var button = el.closest("button");
    if (!button) return;
    pickers.forEach(function (p) {
      var group = button.closest(p[0]);
      if (!group) return;
      pressed(group, button);
      picked[p[2]] = button.dataset[p[2]];
      show(p[1], p[2], picked[p[2]]);
    });
    var chips = button.closest(".shotmap-chips");
    if (chips) {
      if (chips.hasAttribute("data-multi")) button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") !== "true");
      else pressed(chips, button);
      filterShots(chips.closest(".shotmap"));
    }
  });
  document.addEventListener("change", function (event) {
    var map = event.target.closest(".shotmap");
    if (map) filterShots(map);
  });

  // Live game: refresh the content in place every minute, keeping the chosen view and team.
  var page = document.getElementById("game");
  if (page && page.hasAttribute("data-live")) {
    setInterval(function () {
      if (document.hidden) return;
      fetch(location.href).then(function (r) { return r.ok ? r.text() : Promise.reject(); }).then(function (html) {
        var next = new DOMParser().parseFromString(html, "text/html").getElementById("game");
        if (!next) return;
        page.innerHTML = next.innerHTML;
        pickers.forEach(function (p) {
          var button = picked[p[2]] && page.querySelector(p[0] + ' [data-' + p[2] + '="' + picked[p[2]] + '"]');
          if (button) button.click();
        });
      }).catch(function () {});
    }, 60000);
  }
})();
