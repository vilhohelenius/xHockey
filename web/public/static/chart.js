// Charts: a filter change swaps the section alone; without JavaScript the form's Apply button reloads the page.
document.documentElement.classList.add("js");
document.addEventListener("change", async (e) => {
  const form = e.target.closest?.("form.chart-filters");
  if (!form) return;
  const url = new URL(form.action);
  url.search = new URLSearchParams(new FormData(form));
  const section = form.closest("section");
  section.setAttribute("aria-busy", "true");
  url.searchParams.set("fragment", "1");
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) return form.submit();
  const name = e.target.name;
  section.outerHTML = await response.text();
  document.querySelector(`form.chart-filters [name="${name}"]`)?.focus({ preventScroll: true });
  url.searchParams.delete("fragment");
  history.replaceState(null, "", url);
});
// A tapped point is marked and its numbers open in a box over the chart, on the side with more room.
const openPoint = (point, wrap) => {
  const box = wrap.querySelector(".ch-box");
  wrap.querySelector(".ch-on")?.classList.remove("ch-on");
  wrap.classList.toggle("ch-picked", !!point);
  box.hidden = !point;
  if (!point) return;
  point.classList.add("ch-on");
  point.parentNode.append(point); // drawn last, so on top
  box.querySelector("b").textContent = point.dataset.name;
  box.querySelector("ul").replaceChildren(...point.dataset.stats.split("|").map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  box.querySelector("a").href = point.dataset.href;
  const at = point.querySelector(".ch-ring").getBoundingClientRect(), area = wrap.getBoundingClientRect();
  const x = at.left - area.left, y = at.top - area.top;
  const left = x + at.width / 2 < area.width / 2 ? x + at.width + 4 : x - box.offsetWidth - 4;
  box.style.left = `${Math.max(0, Math.min(left, area.width - box.offsetWidth))}px`;
  box.style.top = `${Math.max(0, Math.min(y + at.height / 2 - box.offsetHeight / 2, area.height - box.offsetHeight))}px`;
};
document.addEventListener("click", (e) => {
  const wrap = e.target.closest?.(".ch-wrap");
  if (!wrap || (e.target.closest(".ch-box") && !e.target.closest(".ch-close"))) return; // clicks in the box keep it open
  openPoint(e.target.closest(".ch-point"), wrap);
});
document.addEventListener("keydown", (e) => {
  const wrap = e.target.closest?.(".ch-wrap");
  if (!wrap) return;
  if (e.key === "Escape") openPoint(null, wrap);
  else if ((e.key === "Enter" || e.key === " ") && e.target.matches(".ch-point")) {
    e.preventDefault();
    openPoint(e.target, wrap);
    e.target.focus();
  }
});

