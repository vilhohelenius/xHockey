// Country page: News/Table switch (kept in the address) and the table's filters, no reload.
(function () {
  var root = document.getElementById("country");
  if (!root) return;
  var state = { kind: "skaters", pos: "", team: "", gp: 1 };
  function view(name) {
    root.querySelectorAll("[data-view-pane]").forEach(function (p) { p.hidden = p.dataset.viewPane !== name; });
    root.querySelectorAll("#country-views button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.view === name); });
    try { history.replaceState(null, "", name === "table" ? "#table" : location.pathname + location.search); } catch (e) {}
  }
  function apply() {
    root.querySelectorAll("#country-tables .cx-roster-wrap").forEach(function (w) { w.hidden = w.dataset.kind !== state.kind; });
    root.querySelectorAll(".seg[data-for]").forEach(function (p) { p.hidden = state.kind !== "skaters"; });
    root.querySelectorAll("#country-tables tbody tr").forEach(function (r) {
      var pos = r.dataset.pos, ok = (!state.pos || (state.pos === "D" ? pos === "D" : pos !== "D" && pos !== "G")) &&
        (!state.team || r.dataset.team === state.team) && Number(r.dataset.gp) >= state.gp;
      r.hidden = !ok;
    });
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.view) view(b.dataset.view);
    else if (b.dataset.kind) { state.kind = b.dataset.kind; set(b); apply(); }
    else if (b.dataset.pos !== undefined) { state.pos = b.dataset.pos; set(b); apply(); }
  });
  function set(b) { b.parentNode.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", o === b); }); }
  root.addEventListener("change", function (e) {
    if (e.target.id === "cf-team") state.team = e.target.value;
    if (e.target.id === "cf-gp") state.gp = Number(e.target.value);
    apply();
  });
  if (location.hash === "#table") view("table");
  apply();
})();
