// Sortable roster tables: first click descending (names and GAA ascending), then reversed. Cells carry data-v.
document.addEventListener("click", function (event) {
  var button = event.target.closest(".cx-roster thead button");
  if (!button) return;
  var th = button.parentNode, table = th.closest("table"), body = table.tBodies[0], i = th.cellIndex;
  var now = th.getAttribute("aria-sort");
  var dir = now ? (now === "descending" ? "ascending" : "descending") : i === 0 || th.hasAttribute("data-asc") ? "ascending" : "descending";
  var value = function (row) { var c = row.cells[i]; return c.dataset.v !== undefined ? c.dataset.v : c.textContent.trim(); };
  [].slice.call(body.rows).sort(function (a, b) {
    var x = value(a), y = value(b), numeric = x !== "" && y !== "" && !isNaN(x) && !isNaN(y);
    return (numeric ? x - y : x.localeCompare(y)) * (dir === "ascending" ? 1 : -1);
  }).forEach(function (row) { body.appendChild(row); });
  table.querySelectorAll("th").forEach(function (h) { h.removeAttribute("aria-sort"); });
  th.setAttribute("aria-sort", dir);
});
