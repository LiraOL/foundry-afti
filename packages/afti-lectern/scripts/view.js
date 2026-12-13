/**
 * Un libro abierto: tapa, guardas y páginas A5, de dos en dos (o de una en una si no caben), y pasar hoja.
 * Las páginas tienen siempre el mismo tamaño (440 × 624) y el libro entero se escala para caber: así un libro
 * tiene las mismas páginas en todas las pantallas.
 *
 * Contenido (source):
 *   { kind: "journal", book, html, salt }      texto del diario de Foundry, repartido en columnas
 *   { kind: "pdf", book, count }                páginas del PDF
 *   { kind: "diary", cover, pages, ... }        páginas del diario de un personaje (las dibuja diary.js)
 */
import { MODULE_ID, L, esc } from "./books.js";
import { coverHTML, endpaperHTML, hydrateCovers } from "./cover.js";
import { pageImage } from "./pdf.js";
import { readingLight, watchLight } from "./light.js";
import { seesMagic, watchMagic } from "./magic.js";
import { understands, scrambleHTML, scramble, label as langLabel } from "./lang.js";

export const PW = 440, PH = 624, BOARD = 14, PAD = 38, FOOT = 24, GAP = 60;
const CW = PW - 2 * PAD, CH = PH - 2 * PAD - FOOT;

/** Todo el texto de un trozo de HTML, en las letras de un idioma. */
function scrambleAll(root, salt, lang) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim()) n.nodeValue = scramble(n.nodeValue, salt, lang).text;
  const { font } = scramble("", salt, lang);
  if (font) root.style.font = font;
}

const settle = img => (img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 4000); }));

export class BookView {
  /**
   * @param {object} o
   * @param {object} o.source       contenido (ver arriba)
   * @param {Actor} [o.actor]       quien lee: su luz y sus idiomas
   * @param {"auto"|"single"|"spread"} [o.layout]
   * @param {object} [o.pager]      para los diarios: { count(), render(n, el, view), added() }
   */
  constructor({ source, actor = null, layout = "auto", pager = null, open = false }) {
    this.source = source;
    this.actor = actor;
    this.layout = layout;
    this.pager = pager;
    this.pos = 0;
    this.openAtStart = open;
    this.el = document.createElement("div");
    this.el.className = "lr-view";
    this.el.innerHTML = `<div class="lr-stage"><div class="lr-scaler"><div class="lr-book"></div><div class="lr-lightlayer"></div></div></div>
      <div class="lr-dark-note"></div>
      <nav class="lr-nav">
        <button type="button" class="lr-prev" aria-label="${L("AFTI.LECTERN.Prev")}"><i class="fa-solid fa-chevron-left"></i></button>
        <span class="lr-where"></span>
        <button type="button" class="lr-next" aria-label="${L("AFTI.LECTERN.Next")}"><i class="fa-solid fa-chevron-right"></i></button>
        <div class="lr-tools"></div>
      </nav>`;
    this.stage = this.el.querySelector(".lr-stage");
    this.scaler = this.el.querySelector(".lr-scaler");
    this.bookEl = this.el.querySelector(".lr-book");
    this.tools = this.el.querySelector(".lr-tools");
    this.el.querySelector(".lr-prev").addEventListener("click", () => this.flip(-1));
    this.el.querySelector(".lr-next").addEventListener("click", () => (this.atEnd() && this.pager?.add ? this.pager.add(this) : this.flip(1)));
    this.bookEl.addEventListener("click", ev => this.#onClick(ev));
    this.#swipe();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(this.stage);
    this.cleanup = [watchLight(() => this.applyLight()), watchMagic(() => this.applyLight())];
  }

  get cover() { return this.source.book?.cover ?? this.source.cover; }
  get title() { return this.cover?.title || ""; }
  get count() { return this.pager ? this.pager.count() : this.pages ?? 0; }
  /** ¿Se pasa la hoja tocando la página? Mientras se escribe en el diario, no. */
  get tapToTurn() { return !this.pager?.editing?.(); }

  /* ---------------------------------------------------------------- */
  /*  Preparar                                                         */
  /* ---------------------------------------------------------------- */

  async load() {
    const s = this.source;
    if (s.kind === "journal") await this.#measure();
    else if (s.kind === "pdf") this.pages = s.count;
    if (this.openAtStart) this.pos = 1;
    this.fit();
    this.render();
    return this;
  }

  /** Reparte el texto en páginas: lo maqueta en columnas del tamaño de una página y las cuenta. */
  async #measure() {
    const s = this.source, root = document.createElement("div");
    root.innerHTML = s.html || "";
    const knowsAll = game.user.isGM && !this.actor;
    if (!knowsAll) {
      scrambleHTML(root, this.actor, s.salt);
      if (s.book.language && !understands(this.actor, s.book.language)) scrambleAll(root, s.salt, s.book.language);
    }
    this.flow = root;
    this.foreign = s.book.language && !knowsAll && !understands(this.actor, s.book.language) ? s.book.language : "";
    const box = document.createElement("div");
    box.className = "lr-measure";
    box.innerHTML = `<div class="lr-view"><div class="lr-sheet" style="--lr-f:'${esc(s.book.cover.font || "Amiri")}'"><div class="lr-text"><div class="lr-flow"></div></div></div></div>`;
    const flow = box.querySelector(".lr-flow");
    flow.append(root.cloneNode(true));
    if (root.style.font) flow.style.font = root.style.font;
    document.body.append(box);
    try {
      await Promise.all([...flow.querySelectorAll("img")].map(settle));
      await document.fonts?.ready;
      this.pages = Math.max(1, Math.round((flow.scrollWidth + GAP) / (CW + GAP)));
    } finally { box.remove(); }
  }

  /* ---------------------------------------------------------------- */
  /*  Hojas                                                            */
  /* ---------------------------------------------------------------- */

  get single() {
    if (this.layout !== "auto") return this.layout === "single";
    const r = this.stage.getBoundingClientRect();
    return AFTI.core.mobile?.isPhone?.() || (r.width > 0 && r.width < r.height * 1.05);
  }

  /** Las caras en orden: tapa, guarda, páginas (y una en blanco si hace falta), guarda de atrás. De una en una: tapa y páginas. */
  get faces() { return this.#facesFor(this.drawnSingle ?? this.single); }

  get last() { return (this.drawnSingle ?? this.single) ? this.faces.length - 1 : (this.faces.length - 1) / 2; }
  atEnd() { return this.pos >= this.last; }
  can(dir) { const p = this.pos + dir; return p >= 0 && p <= this.last; }

  /** Las páginas de contenido a la vista. */
  visible() {
    const f = this.faces;
    const list = this.drawnSingle ? [f[this.pos]] : [f[2 * this.pos - 1], f[2 * this.pos]];
    return list.filter(x => typeof x === "number");
  }

  /** Va a una página de contenido (0…). */
  goto(n) {
    const f = this.faces, i = f.indexOf(Math.clamp(n, 0, Math.max(0, this.count - 1)));
    if (i < 0) return;
    this.pos = this.drawnSingle ?? this.single ? i : Math.ceil(i / 2);
    this.render();
  }

  face(f) {
    const el = document.createElement("div");
    el.className = "lr-face-page";
    const cover = this.cover;
    if (f === "cover") el.innerHTML = coverHTML(cover, { pdf: this.source.book?.pdfCover ? this.source.book.pdf : "" });
    else if (f === "end" || f === "endB") el.innerHTML = endpaperHTML(cover);
    else if (f === "blank" || f === undefined) el.innerHTML = f === "blank" ? `<div class="lr-sheet"></div>` : "";
    else this.#page(el, f);
    hydrateCovers(el);
    return el;
  }

  #page(el, n) {
    const s = this.source, sheet = document.createElement("div");
    sheet.className = "lr-sheet";
    sheet.dataset.n = n;
    sheet.style.setProperty("--lr-f", `'${this.cover?.font || "Amiri"}'`);
    el.append(sheet);
    if (this.pager) this.pager.render(n, sheet, this);
    else if (s.kind === "journal") {
      const text = document.createElement("div");
      text.className = "lr-text";
      const flow = this.flow.cloneNode(true);
      flow.className = `lr-flow ${s.book.glow ? "all-glow" : ""} ${s.book.magic ? "all-magic" : ""}`;
      flow.style.transform = `translateX(${-n * (CW + GAP)}px)`;
      text.append(flow);
      sheet.append(text);
    } else if (s.kind === "pdf") {
      const img = document.createElement("img");
      img.className = `lr-pdf ${s.book.glow ? "all-glow" : ""} ${s.book.magic ? "all-magic" : ""} ${this.#pdfForeign() ? "lr-blur" : ""}`;
      img.alt = "";
      const w = PW * (this.scale || 1) * (window.devicePixelRatio || 1);
      pageImage(s.book.pdf, n + 1, w).then(src => { img.src = src; }).catch(err => console.warn("AFTI | Lectern | PDF", err));
      sheet.append(img);
      sheet.classList.add("lr-pdf-sheet");
    }
    if (!(s.kind === "pdf")) sheet.insertAdjacentHTML("beforeend", `<footer class="lr-num">${n + 1}</footer>`);
  }

  #pdfForeign() {
    const lang = this.source.book?.language;
    return !!lang && !(game.user.isGM && !this.actor) && !understands(this.actor, lang);
  }

  /* ---------------------------------------------------------------- */
  /*  Dibujar                                                          */
  /* ---------------------------------------------------------------- */

  fit() {
    const r = this.stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const single = this.single;
    if (this.drawnSingle !== undefined && this.drawnSingle !== single) {
      // Cambia de dos páginas a una (o al revés): sigue por la misma página.
      const old = this.#facesFor(this.drawnSingle);
      const shown = this.drawnSingle ? [old[this.pos]] : [old[2 * this.pos - 1], old[2 * this.pos]];
      const first = shown.find(x => typeof x === "number");
      const i = first === undefined ? (this.pos ? Infinity : 0) : this.#facesFor(single).indexOf(first);
      this.pos = single ? i : Math.ceil(i / 2);
    }
    const w = single ? PW + 2 * BOARD : 2 * PW + 2 * BOARD, h = PH + 2 * BOARD;
    this.scale = Math.min(r.width / w, r.height / h) * 0.97;
    this.scaler.style.width = `${w}px`;
    this.scaler.style.height = `${h}px`;
    this.scaler.style.transform = `translate(-50%, -50%) scale(${this.scale})`;
    if (this.drawnSingle !== single) this.render();
  }

  #facesFor(single) {
    const n = this.count, pages = Array.from({ length: n }, (_, i) => i);
    return single ? ["cover", ...pages] : ["cover", "end", ...pages, ...(n % 2 ? ["blank"] : []), "endB"];
  }

  render() {
    if (!this.pages && !this.pager) return;
    this.pos = Math.clamp(this.pos, 0, this.last);
    const single = this.single;
    this.drawnSingle = single;
    const f = this.faces;
    const book = this.bookEl;
    book.className = `lr-book ${single ? "single" : "spread"} ${this.pos === 0 ? "closed" : ""}`;
    book.style.setProperty("--lr-c", this.cover?.color ?? "#5a3d22");
    const slot = (side, face) => {
      const s = document.createElement("div");
      s.className = `lr-slot ${side}`;
      if (face !== undefined) s.append(this.face(face));
      return s;
    };
    if (single) book.replaceChildren(slot("solo", f[this.pos]));
    else book.replaceChildren(slot("left", f[2 * this.pos - 1]), slot("right", f[2 * this.pos]));
    this.#where();
    this.applyLight();
    this.pager?.rendered?.(this);
  }

  /** Vuelve a dibujar las páginas a la vista (el diario ha cambiado). */
  refresh() { if (!this.busy) this.render(); }

  #where() {
    const n = this.count, v = this.visible();
    const where = this.el.querySelector(".lr-where");
    where.textContent = this.pos === 0 ? this.title : v.length ? `${v.map(i => i + 1).join("–")} / ${n}` : "";
    this.el.querySelector(".lr-prev").disabled = !this.can(-1);
    const next = this.el.querySelector(".lr-next");
    const add = this.atEnd() && !!this.pager?.add;
    next.disabled = !this.can(1) && !add;
    next.innerHTML = `<i class="fa-solid fa-${add ? "plus" : "chevron-right"}"></i>`;
    next.dataset.tooltip = add ? L("AFTI.LECTERN.Diary.AddPages") : "";
  }

  /* ---------------------------------------------------------------- */
  /*  Pasar hoja                                                       */
  /* ---------------------------------------------------------------- */

  async flip(dir) {
    if (this.busy || !this.can(dir)) return;
    const reduce = !game.settings.get(MODULE_ID, "animate") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { this.pos += dir; this.render(); return; }
    this.busy = true;
    try { await (this.drawnSingle ? this.#flipSingle(dir) : this.#flipSpread(dir)); }
    finally { this.busy = false; this.render(); }
  }

  #leaf(side, front, back) {
    const leaf = document.createElement("div");
    leaf.className = `lr-leaf ${side}`;
    const a = document.createElement("div"), b = document.createElement("div");
    a.className = "lr-leaf-face front";
    b.className = "lr-leaf-face back";
    a.append(this.face(front));
    b.append(back === null ? Object.assign(document.createElement("div"), { className: "lr-sheet lr-blankback" }) : this.face(back));
    leaf.append(a, b);
    this.bookEl.append(leaf);
    return leaf;
  }

  async #flipSpread(dir) {
    const f = this.faces, p = this.pos, book = this.bookEl;
    const opts = { duration: 620, easing: "cubic-bezier(.45,.05,.35,1)" };
    if (dir > 0) {
      const leaf = this.#leaf("right", f[2 * p], f[2 * p + 1]);
      book.querySelector(".lr-slot.right").replaceChildren(...(f[2 * p + 2] !== undefined ? [this.face(f[2 * p + 2])] : []));
      if (p === 0) book.classList.remove("closed");
      await leaf.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }], opts).finished;
    } else {
      const leaf = this.#leaf("left", f[2 * p - 1], f[2 * p - 2]);
      book.querySelector(".lr-slot.left").replaceChildren(...(f[2 * p - 3] !== undefined ? [this.face(f[2 * p - 3])] : []));
      if (p === 1) book.classList.add("closed");
      await leaf.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }], opts).finished;
    }
    this.pos += dir;
  }

  async #flipSingle(dir) {
    const f = this.faces, p = this.pos;
    const opts = { duration: 560, easing: "cubic-bezier(.45,.05,.35,1)" };
    if (dir > 0) {
      const leaf = this.#leaf("solo", f[p], null);
      this.bookEl.querySelector(".lr-slot.solo").replaceChildren(this.face(f[p + 1]));
      if (p === 0) this.bookEl.classList.remove("closed");
      await leaf.animate([{ transform: "rotateY(0deg)", opacity: 1 }, { transform: "rotateY(-180deg)", opacity: 0.4 }], opts).finished;
    } else {
      const leaf = this.#leaf("solo", f[p - 1], null);
      await leaf.animate([{ transform: "rotateY(-180deg)", opacity: 0.4 }, { transform: "rotateY(0deg)", opacity: 1 }], opts).finished;
    }
    this.pos += dir;
  }

  #onClick(ev) {
    if (this.#dragged) { this.#dragged = false; return; }   // el final de un arrastre no es un toque
    if (this.busy || ev.target.closest("a, button, input, select, textarea, [contenteditable=true], .lr-item")) return;
    if (!this.tapToTurn && this.pos > 0) return;
    const r = this.bookEl.getBoundingClientRect();
    const right = this.drawnSingle ? ev.clientX > r.left + r.width * 0.35 : ev.clientX > r.left + r.width / 2;
    if (this.pos === 0) return this.flip(1);
    this.flip(right ? 1 : -1);
  }

  #dragged = false;

  /** Deslizar (con el dedo o arrastrando el ratón) pasa la hoja: a la izquierda, adelante. */
  #swipe() {
    let start = null;
    this.stage.addEventListener("pointerdown", ev => {
      this.#dragged = false;
      start = ev.isPrimary ? { x: ev.clientX, y: ev.clientY, t: performance.now() } : null;
    });
    this.stage.addEventListener("pointerup", ev => {
      const s = start;
      start = null;
      if (!s || !this.tapToTurn) return;
      const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
      if (Math.hypot(dx, dy) > 10) this.#dragged = true;
      if (Math.abs(dx) > 50 && Math.abs(dy) < Math.max(60, Math.abs(dx) * 0.6) && performance.now() - s.t < 1500) this.flip(dx < 0 ? 1 : -1);
    });
  }

  /* ---------------------------------------------------------------- */
  /*  Luz                                                              */
  /* ---------------------------------------------------------------- */

  applyLight() {
    const light = readingLight(this.actor);
    this.light = light;
    const el = this.el;
    for (const m of ["bright", "dim", "dark", "grey"]) el.classList.toggle(`light-${m}`, light.mode === m);
    el.classList.toggle("flicker", !!light.flicker);
    el.style.setProperty("--lr-light", light.color ?? "#ffb35a");
    // Tinta mágica: se ve con magia; sin ella, en blanco (quien escribe en su diario la ve muy tenue).
    const magic = seesMagic(this.actor);
    el.classList.toggle("magic-sight", magic);
    el.classList.toggle("magic-blind", !magic);
    el.classList.toggle("magic-faint", !magic && !!this.pager?.editable);
    const note = el.querySelector(".lr-dark-note");
    const msg = light.mode === "dark" ? L("AFTI.LECTERN.TooDark") : this.foreign || this.#pdfForeign()
      ? L("AFTI.LECTERN.Foreign", { lang: langLabel(this.foreign || this.source.book.language) }) : "";
    note.textContent = msg;
    note.hidden = !msg || this.pos === 0;
    this.pager?.light?.(this, light);
  }

  destroy() {
    this.resize?.disconnect();
    for (const fn of this.cleanup.splice(0)) fn();
    this.el.remove();
  }
}
