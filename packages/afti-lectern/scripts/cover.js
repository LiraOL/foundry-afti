/**
 * Tapas, lomos y guardas, en HTML y CSS (sin imágenes: el material es un degradado).
 * El tamaño lo pone quien los contiene; el texto se ajusta solo (unidades cqw).
 */
import { esc, coverDefaults } from "./books.js";
import { pageImage } from "./pdf.js";

const vars = c => `--lr-c:${esc(c.color)};--lr-t:${esc(c.text)};--lr-f:'${esc(c.font || "Amiri")}';--lr-p:${esc(c.paper)}`;

/** Tapa delantera. `pdf`: url del PDF si la tapa es su primera página. */
export function coverHTML(cover, { pdf = "", cls = "" } = {}) {
  const c = { ...coverDefaults(), ...cover };
  const fit = c.img ? c.imgFit : "none";
  const img = c.img ? `<img class="lr-cover-img" src="${esc(c.img)}" alt="">` : "";
  const deco = ["corners", "both"].includes(c.deco) ? `<i class="lr-corner tl"></i><i class="lr-corner tr"></i><i class="lr-corner bl"></i><i class="lr-corner br"></i>` : "";
  const clasp = ["clasp", "both"].includes(c.deco) ? `<i class="lr-clasp"></i>` : "";
  if (pdf) {
    return `<div class="lr-cover lr-cover-pdf m-${esc(c.material)} ${cls}" style="${vars(c)}" data-pdf="${esc(pdf)}">
      <img class="lr-cover-img" alt="">${clasp}</div>`;
  }
  return `<div class="lr-cover m-${esc(c.material)} fit-${fit} ${cls}" style="${vars(c)}">
    ${fit === "full" ? img : ""}
    <div class="lr-cover-face">
      ${c.title ? `<div class="lr-cover-title">${esc(c.title)}</div>` : ""}
      ${fit === "plate" ? `<div class="lr-plate">${img}</div>` : ""}
      ${c.author ? `<div class="lr-cover-author">${esc(c.author)}</div>` : ""}
    </div>${deco}${clasp}</div>`;
}

/** Lomo, para las estanterías. */
export function spineHTML(cover, { data = "", cls = "" } = {}) {
  const c = { ...coverDefaults(), ...cover };
  const h = 78 + (hash(c.title) % 20), w = 4.4 + (hash(c.title + "w") % 22) / 10;
  return `<button type="button" class="lr-spine m-${esc(c.material)} ${cls}" style="${vars(c)};--h:${h}%;--w:${w}cqw" ${data} data-tooltip="${esc(c.title)}">
    <span>${esc(c.title)}</span></button>`;
}

/** Guarda (el interior de la tapa). */
export const endpaperHTML = cover => `<div class="lr-endpaper m-${esc(cover.material)}" style="${vars({ ...coverDefaults(), ...cover })}"></div>`;

function hash(s) {
  let h = 0;
  for (const ch of String(s ?? "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Pone la primera página de los PDF en las tapas que la usan. */
export function hydrateCovers(root) {
  for (const el of root.querySelectorAll(".lr-cover-pdf[data-pdf]:not(.ready)")) {
    el.classList.add("ready");
    pageImage(el.dataset.pdf, 1, 500).then(src => { el.querySelector(".lr-cover-img").src = src; })
      .catch(err => console.warn("AFTI | Lectern | PDF", err));
  }
}
