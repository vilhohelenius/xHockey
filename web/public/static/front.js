(function () {
  var day = document.getElementById("day");
  if (day && day.dataset.live === "1") {
    setInterval(function () { if (!document.hidden) location.reload(); }, 60000);
  }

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
