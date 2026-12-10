// Share image of the player card, from xHockey classic app.js (taller: room for the Game Score row).
// Every card on the page, also the ones an in-place update brings in.
{
const init = () => document.querySelectorAll(".sc-share[hidden]").forEach((share) => setup(share.parentElement.previousElementSibling, share));
function setup(card, share) {
  const loaded = new Map(); // fetched up front: sharing must follow the click without waiting
  const load = (img) => {
    const src = img.dataset.share;
    if (!loaded.has(src)) {
      const copy = new Image();
      copy.src = src;
      loaded.set(src, copy.decode().then(() => copy, () => null));
    }
    return loaded.get(src);
  };
  card.querySelectorAll("img[data-share]").forEach((img) => img.offsetParent && load(img));
  share.hidden = false;
  share.addEventListener("preload", () => card.querySelectorAll("img[data-share]").forEach((img) => img.offsetParent && load(img)));
  share.addEventListener("click", async () => {
    const images = await Promise.all([...card.querySelectorAll("img[data-share]")].filter((i) => i.offsetParent).map(async (i) => [i.className, await load(i)]));
    const canvas = drawCard(Object.fromEntries(images.map(([name, img]) => [name.includes("mug") ? "mug" : "logo", img])));
    canvas.toBlob(async (blob) => {
      const file = new File([blob], `${card.dataset.file} - xHockey.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          return await navigator.share({ files: [file] });
        } catch (e) {
          if (e.name === "AbortError") return;
        }
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    });
  });

  function drawCard({ mug, logo }) {
    const W = 1080, pad = 48, inner = W - 2 * pad;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    const charts = card.querySelectorAll(".sc-chart").length;
    const season = card.querySelector(".sc-season"); // Player of the Day: the game comes first, then the season
    const shift = season ? 50 : 0;
    const H = (canvas.height = charts ? 1530 + shift : 800); // the team card has no charts
    const c = canvas.getContext("2d");
    const css = (el) => getComputedStyle(el);
    const root = css(card), muted = css(card.querySelector(".sc-note")).color;
    const accent = root.borderTopColor, text = root.color;
    const display = (size) => `600 ${size}px Teko, Impact, sans-serif`;
    const body = (size) => `${size}px "Instrument Sans", sans-serif`;
    const write = (value, x, y, font, color, max, align = "left") => {
      c.font = font;
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(value, x, y, max);
    };
    const box = (x, y, w, h, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, w, h, [0, 0, 26, 0]);
      c.fill();
    };
    c.fillStyle = root.backgroundColor;
    c.fillRect(0, 0, W, H);
    c.fillStyle = accent;
    c.fillRect(0, 0, W, 14);

    if (mug) {
      c.save();
      c.beginPath();
      c.arc(pad + 76, 128, 76, 0, 2 * Math.PI);
      c.clip();
      c.fillStyle = css(card.querySelector(".sc-mug")).backgroundColor;
      c.fillRect(pad, 52, 152, 152);
      c.drawImage(mug, pad, 52, 152, 152);
      c.restore();
      c.strokeStyle = accent;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(pad + 76, 128, 76, 0, 2 * Math.PI);
      c.stroke();
    }
    const crest = card.classList.contains("sc-team") && logo; // the team card leads with its logo
    const left = mug ? pad + 176 : crest ? pad + 204 : pad;
    write(card.querySelector("h1").textContent.toUpperCase(), left, 112, display(crest ? 62 : 70), text, W - left - (crest ? pad : 170));
    card.querySelectorAll(".sc-who p").forEach((p, i) => write(p.textContent, left, 152 + i * 34, body(24), muted, W - left - pad));
    if (crest) c.drawImage(logo, pad, 56, 180, 120);
    else if (logo) c.drawImage(logo, W - pad - 110, 52, 110, 74);

    const tiles = (all, columns, y, h, size) => {
      const w = (inner - 12 * (columns - 1)) / columns;
      all.forEach((tile, i) => {
        const x = pad + (i % columns) * (w + 12), top = y + Math.floor(i / columns) * (h + 12);
        const style = css(tile);
        box(x, top, w, h, style.backgroundColor);
        write(tile.querySelector("span").textContent, x + 16, top + 30, body(19), style.color, w - 24);
        write(tile.querySelector("b").textContent, x + 16, top + h - 16, display(size), style.color, w - 24);
      });
    };
    const head = [...card.querySelectorAll(".sc-hero div")];
    let y;
    const section = (title) => {
      const group = title.nextElementSibling, all = [...group.children];
      const columns = Number(group.dataset.cols), h = group.classList.contains("sc-usage") ? 108 : 116;
      write(title.textContent.toUpperCase(), pad, y + 44, display(30), muted);
      tiles(all, columns, y + 58, h, h === 108 ? 58 : 60);
      y += 58 + Math.ceil(all.length / columns) * (h + 12) - 12;
    };
    const titles = [...card.querySelectorAll("h2")];
    if (season) {
      y = 220;
      section(titles.shift());
      write(season.textContent.toUpperCase(), pad, y + 44, display(30), text, inner);
      y += 60;
    } else y = 232;
    tiles(head, head.length, y, 112, 66);
    y += 120; // below the headline tiles
    titles.forEach(section);

    card.querySelectorAll(".sc-chart").forEach((figure, i) => {
      const w = (inner - 24) / 2, x = pad + i * (w + 24), y = 1074 + shift, k = w / 480; // fits both cards
      write(figure.querySelector("figcaption").textContent.toUpperCase(), x, y, display(30), text, w);
      c.save();
      c.translate(x, y + 14);
      c.scale(k, k);
      figure.querySelectorAll("svg > *").forEach((el) => {
        const n = (name) => Number(el.getAttribute(name)), style = css(el);
        c.setLineDash([]);
        if (el.tagName === "text") return write(el.textContent, n("x"), n("y"), body(17), muted, undefined, el.getAttribute("text-anchor") === "end" ? "right" : "center");
        c.strokeStyle = style.stroke;
        c.beginPath();
        if (el.tagName === "line") {
          c.lineWidth = 1;
          c.moveTo(n("x1"), n("y1"));
          c.lineTo(n("x2"), n("y2"));
        } else if (el.tagName === "circle") {
          c.lineWidth = 3;
          c.arc(n("cx"), n("cy"), 3, 0, 2 * Math.PI);
        } else {
          c.lineWidth = 4;
          if (style.strokeDasharray !== "none") c.setLineDash(style.strokeDasharray.split(/[ ,]+/).map(parseFloat));
          [...el.points].forEach((p, j) => (j ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        }
        c.stroke();
      });
      c.restore();
      c.setLineDash([]);
      let kx = x;
      figure.querySelectorAll(".sc-key li").forEach((li) => {
        const line = figure.querySelector(`polyline.${li.className}`), style = css(line);
        c.strokeStyle = style.stroke;
        c.lineWidth = 4;
        c.setLineDash(style.strokeDasharray === "none" ? [] : style.strokeDasharray.split(/[ ,]+/).map(parseFloat));
        c.beginPath();
        c.moveTo(kx, y + 262);
        c.lineTo(kx + 30, y + 262);
        c.stroke();
        c.setLineDash([]);
        write(li.textContent, kx + 38, y + 268, body(18), text);
        kx += 54 + c.measureText(li.textContent).width;
      });
    });
    c.font = body(19);
    const lines = [""];
    for (const word of card.querySelector(".sc-note").textContent.split(" ")) {
      if (lines.at(-1) && c.measureText(`${lines.at(-1)} ${word}`).width > inner - 190) lines.push(word);
      else lines[lines.length - 1] += lines.at(-1) ? ` ${word}` : word;
    }
    lines.forEach((line, i) => write(line, pad, H - 52 - (lines.length - 1 - i) * 24, body(19), muted));
    write("xHockey", W - pad, H - 44, display(42), text, undefined, "right");
    return canvas;
  }
}
init();
document.addEventListener("swapped", init);
}

// Flip the player/team card between its front and the saveable stats card.
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-flip]");
  if (!button) return;
  const hero = button.closest(".hero"), front = hero.querySelector(".hero-front"), back = hero.querySelector(".hero-back");
  const showBack = back.hidden;
  front.hidden = showBack;
  back.hidden = !showBack;
  if (showBack) back.querySelector(".sc-share")?.dispatchEvent(new Event("preload"));
  // The other side is a different height: keep its top in view.
  const top = hero.getBoundingClientRect().top;
  if (top < 0 || top > 120) scrollBy(0, top - 70);
});

// The season links of the stats card end in #card: show that side again after the page load.
if (location.hash === "#card") document.querySelector(".hero-front [data-flip]")?.click();
