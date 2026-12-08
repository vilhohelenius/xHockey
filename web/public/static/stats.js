// Stat table pages: team group buttons, name suggestions, filters apply on change.
document.querySelectorAll("[data-teams]").forEach((button) =>
  button.addEventListener("click", () => {
    const teams = button.dataset.teams.split(" ");
    const boxes = [...button.form.querySelectorAll('input[name="team"]')].filter((box) => teams.includes(box.value));
    const check = !boxes.every((box) => box.checked);
    boxes.forEach((box) => (box.checked = check));
  }),
);
const search = document.querySelector('input[list="player-names"]');
search?.addEventListener("input", () => {
  const list = search.list;
  if (search.value.trim().length < 3) list.replaceChildren();
  else if (!list.children.length) list.append(document.getElementById("all-names").content.cloneNode(true));
});
document.querySelector("form.table-filters")?.addEventListener("change", (e) => {
  if (e.target.name !== "team") e.target.form.requestSubmit();
});

// Favorite stars toggle without reloading the table (the server answers 204, or 409 when the limit is reached).
document.querySelectorAll("form.fav-star").forEach((form) =>
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = form.querySelector("button");
    const add = button.value === "add";
    const body = new FormData(form);
    body.set("action", button.value);
    const res = await fetch("/favorites", { method: "POST", body, headers: { "x-fetch": "1" } });
    if (res.status === 409) return void (button.title = "Favorites are full");
    if (!res.ok) return;
    button.value = add ? "remove" : "add";
    button.textContent = add ? "★" : "☆";
    button.setAttribute("aria-pressed", String(add));
  }),
);
