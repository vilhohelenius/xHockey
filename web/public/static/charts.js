// Game page chart controls. Delegated so the live reload of the page keeps them working.
document.addEventListener("click", function (event) {
  var dot = event.target.closest(".xgshare-dot");
  if (dot) { dot.closest(".xgshare").querySelector(".picked").textContent = dot.title; return; }
  var button = event.target.closest(".chips button");
  if (!button) return;
  var group = button.parentNode;
  if (group.hasAttribute("data-multi")) button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") !== "true");
  else group.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b === button); });
  var share = button.closest(".xgshare");
  if (share) share.querySelectorAll(".xgshare-plot").forEach(function (p) { p.hidden = p.dataset.strength !== button.dataset.value; });
  else filterShots(button.closest(".shotmap"));
});
document.addEventListener("change", function (event) {
  var map = event.target.closest(".shotmap");
  if (map) filterShots(map);
});
function filterShots(map) {
  var on = {};
  map.querySelectorAll(".chips").forEach(function (g) {
    on[g.dataset.filter] = Array.from(g.querySelectorAll('[aria-pressed="true"]'), function (b) { return b.dataset.value; });
  });
  var player = map.querySelector("select").value;
  map.querySelectorAll(".shot").forEach(function (shot) {
    var d = shot.dataset;
    var show = (!on.str[0] || d.str === on.str[0]) && (!on.period[0] || d.period === on.period[0]) && on.result.includes(d.result) && (!player || d.player === player);
    shot.style.display = show ? "" : "none";
  });
}
