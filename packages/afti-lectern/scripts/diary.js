/**
 * Diario del personaje: páginas libres, como un cuaderno. Se toca para escribir, la pluma dibuja a mano,
 * las fotos se pegan o se sueltan, y todo se mueve y cambia de tamaño.
 *
 * Cada página: { items: [...] } con coordenadas de página (440 × 624):
 *   { id, kind: "text", x, y, w, text, color, glow, magic, size, lang }
 *   { id, kind: "ink", p: [x, y, x, y…], dx, dy, color, glow, magic, w }
 *   { id, kind: "image", x, y, w, h, src }
 */
import { MODULE_ID, L, esc, stamp, diaryOf, inksOf, sameInk, BLACK } from "./books.js";
import { PW, PH } from "./view.js";
import { understands, scramble, optionsHTML, active as polyActive } from "./lang.js";

const SIZES = { s: 14, m: 19, l: 27 };
const PENS = { fine: 1.8, mid: 3.2, thick: 6 };
const TOOLS = [["read", "fa-hand"], ["text", "fa-font"], ["pen", "fa-pen-nib"], ["eraser", "fa-eraser"], ["select", "fa-arrows-up-down-left-right"]];
const r1 = v => Math.round(v * 10) / 10;
const newId = () => foundry.utils.randomID(8);

/* ------------------------------------------------------------------ */
/*  Trazos                                                             */
/* ------------------------------------------------------------------ */

/** Quita puntos que no cambian la forma (Ramer-Douglas-Peucker). */
function simplify(pts, tol = 0.7) {
  if (pts.length <= 2) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  let max = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b);
    if (d > max) { max = d; at = i; }
  }
  if (max <= tol) return [a, b];
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
  const t = len ? Math.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len, 0, 1) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

const pairs = (p, dx = 0, dy = 0) => { const out = []; for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i] + dx, p[i + 1] + dy]); return out; };

/** Trazo suave: curvas por los puntos medios. */
export function pathOf(stroke) {
  const pts = pairs(stroke.p ?? [], stroke.dx ?? 0, stroke.dy ?? 0);
  if (!pts.length) return "";
  if (pts.length === 1) return `M${pts[0][0]} ${pts[0][1]} l0.01 0`;
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    d += ` Q${r1(x)} ${r1(y)} ${r1((x + nx) / 2)} ${r1((y + ny) / 2)}`;
  }
  const [lx, ly] = pts.at(-1);
  return `${d} L${r1(lx)} ${r1(ly)}`;
}

function hitsStroke(stroke, x, y, extra = 6) {
  const pts = pairs(stroke.p, stroke.dx ?? 0, stroke.dy ?? 0), lim = (stroke.w ?? 3) / 2 + extra;
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= lim;
  for (let i = 0; i < pts.length - 1; i++) if (segDist([x, y], pts[i], pts[i + 1]) <= lim) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/*  Dibujar una página                                                 */
/* ------------------------------------------------------------------ */

/** Clases de la tinta: que brille o que sea mágica. */
const inkClass = i => [i.glow ? "afti-glow" : "", i.magic ? "afti-magic" : ""].filter(Boolean).join(" ");
const PLAIN = Object.freeze({ color: BLACK, glow: false, magic: false });

function noteText(item, ctx) {
  let text = item.text ?? "", style = "", foreign = false;
  if (item.lang && !ctx.knowsAll && !understands(ctx.actor, item.lang)) {
    const s = scramble(text, `${ctx.salt}${item.id}`, item.lang);
    text = s.text;
    style = s.font ? `font: ${s.font};` : "";
    foreign = true;
  }
  return { html: esc(text).replace(/\n/g, "<br>"), style, foreign };
}

export function pageHTML(page, ctx) {
  const items = page?.items ?? [];
  const strokes = items.filter(i => i.kind === "ink").map(s =>
    `<path data-id="${esc(s.id)}" d="${pathOf(s)}" stroke="${esc(s.color || BLACK)}" stroke-width="${Number(s.w) || 3}" class="${inkClass(s)}"/>`).join("");
  const photos = items.filter(i => i.kind === "image").map(i =>
    `<div class="lr-item lr-photo" data-id="${esc(i.id)}" style="left:${i.x}px;top:${i.y}px;width:${i.w}px;height:${i.h}px"><img src="${esc(i.src)}" alt="" draggable="false"></div>`).join("");
  const notes = items.filter(i => i.kind === "text").map(i => {
    const t = noteText(i, ctx);
    return `<div class="lr-item lr-note ${inkClass(i)} ${t.foreign ? "lr-foreign" : ""}" data-id="${esc(i.id)}"
      style="left:${i.x}px;top:${i.y}px;width:${i.w}px;color:${esc(i.color || BLACK)};font-size:${SIZES[i.size] ?? SIZES.m}px;${t.style}">${t.html}</div>`;
  }).join("");
  return `${photos}<svg class="lr-ink" viewBox="0 0 ${PW} ${PH}" xmlns="http://www.w3.org/2000/svg">${strokes}</svg>${notes}`;
}

/* ------------------------------------------------------------------ */
/*  Imágenes                                                           */
/* ------------------------------------------------------------------ */

/** Reduce la imagen (lado mayor 1400 px) y la pasa a webp. */
async function shrink(file, max = 1400) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise(r => c.toBlob(r, "image/webp", 0.85));
}

const FP = () => foundry.applications.apps.FilePicker.implementation;
const DIR = () => `worlds/${game.world.id}/afti-lectern`;

async function upload(blob, name) {
  try { await FP().createDirectory("data", DIR(), {}); } catch { /* ya existe */ }
  const res = await FP().upload("data", DIR(), new File([blob], name, { type: "image/webp" }), {}, { notify: false });
  if (!res?.path) throw new Error(L("AFTI.LECTERN.Err.Upload"));
  return res.path;
}

/** Guarda una foto en el mundo. Quien no puede subir archivos se la manda al GM. */
export async function storeImage(file) {
  const blob = await shrink(file);
  const name = `${foundry.utils.randomID()}.webp`;
  if (game.user.can("FILES_UPLOAD")) return upload(blob, name);
  const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
  return AFTI.core.askGM(`${MODULE_ID}.image`, { name, data }, { timeout: 60000 });
}

/** GM: sube la foto de un jugador. */
export async function gmImage({ name, data }) {
  if (!/^data:image\/webp;base64,/.test(data ?? "") || data.length > 6e6) throw new Error(L("AFTI.LECTERN.Err.Upload"));
  if (!/^[A-Za-z0-9]{16}\.webp$/.test(name ?? "")) throw new Error(L("AFTI.LECTERN.Err.Upload"));
  const blob = await (await fetch(data)).blob();
  return upload(blob, name);
}

/** Tamaño de una imagen, encajada en la página. */
async function fitImage(src, scale = 0.6) {
  const img = new Image();
  img.src = src;
  await new Promise(r => { img.onload = img.onerror = r; });
  const w0 = img.naturalWidth || 400, h0 = img.naturalHeight || 300;
  const k = Math.min(PW * scale / w0, PH * scale / h0);
  return { w: r1(w0 * k), h: r1(h0 * k) };
}

/* ------------------------------------------------------------------ */
/*  El diario abierto                                                  */
/* ------------------------------------------------------------------ */

export class DiaryPager {
  /**
   * @param {object} o
   * @param {Item} [o.item]       el diario (se puede escribir si es del usuario)
   * @param {object} [o.data]     páginas sueltas que alguien enseña: { cover, order, pages }
   * @param {Actor} [o.actor]     quien lee
   */
  constructor({ item = null, data = null, actor = null, editable = true }) {
    this.item = item;
    this.actor = actor ?? item?.parent ?? null;
    this.editable = editable && !!item?.isOwner;
    this.data = foundry.utils.deepClone(data ?? diaryOf(item));
    this.salt = data?.salt ?? item?.id ?? "";
    this.tool = this.editable ? "text" : "read";
    this.ink = { ...PLAIN };
    this.size = "m";
    this.pen = "mid";
    this.lang = "";
    this.selected = null;
    this.dirty = new Set();
    this.uid = foundry.utils.randomID();
    this.flush = foundry.utils.debounce(() => this.#save(), 400);
    if (this.editable) this.add = view => this.#addPages(view);
  }

  get cover() { return this.data.cover; }
  count() { return this.data.order.length; }
  editing() { return this.editable && this.tool !== "read" && !this.dark; }
  page(n) {
    const id = this.data.order[n];
    return (this.data.pages[id] ??= { items: [] });
  }
  get ctx() { return { actor: this.actor, salt: this.salt, knowsAll: game.user.isGM && !this.actor?.isOwner }; }

  render(n, sheet, view) {
    sheet.classList.add("lr-diary-sheet");
    const c = document.createElement("div");
    c.className = `lr-canvas tool-${this.editing() ? this.tool : "read"}`;
    c.dataset.n = n;
    c.innerHTML = pageHTML(this.page(n), this.ctx);
    sheet.append(c);
    if (this.editable) this.#bind(c, n, view);
    if (this.selected?.n === n) this.#mark(c);
  }

  rendered(view) {
    this.view = view;
    if (this.editable) this.#toolbar(view);
  }

  light(view, light) {
    const dark = light.mode === "dark";
    if (dark === this.dark) return;
    this.dark = dark;
    if (this.editable && view.pos > 0) view.refresh();
  }

  /** Datos nuevos del servidor (otro usuario, o el GM). Si se está escribiendo, se espera. */
  reload(view) {
    if (this.dirty.size || this.active || view.el.querySelector(".lr-note[contenteditable=true]")) { this.stale = true; return; }
    this.stale = false;
    this.data = foundry.utils.deepClone(diaryOf(this.item));
    view.refresh();
  }

  /* ---------------------------------------------------------------- */
  /*  Guardar                                                          */
  /* ---------------------------------------------------------------- */

  #touch(n) { this.dirty.add(this.data.order[n]); this.flush(); }
  /** Guarda ya lo que falte (al cerrar). */
  saveNow() { return this.#save(); }
  /** Mientras se dibuja o se arrastra no se vuelve a dibujar la página. */
  #hold(c, ev) {
    this.active = true;
    c.setPointerCapture(ev.pointerId);
    const free = () => { this.active = false; if (this.stale && !this.dirty.size && this.view) this.reload(this.view); };
    c.addEventListener("pointerup", free, { once: true });
    c.addEventListener("pointercancel", free, { once: true });
  }

  async #save() {
    if (!this.item || !this.dirty.size) return;
    const ids = [...this.dirty];
    this.dirty.clear();
    const changes = Object.fromEntries(ids.map(id => [`flags.${MODULE_ID}.diary.pages.${id}.items`, this.data.pages[id]?.items ?? []]));
    try { await this.item.update(changes, { ...stamp(), aftiPager: this.uid }); }
    catch (err) { console.error("AFTI | Lectern", err); ui.notifications.error(err.message); }
    if (this.stale && !this.dirty.size && this.view) this.reload(this.view);
  }

  async #addPages(view) {
    const first = this.count(), a = newId(), b = newId();
    this.data.order.push(a, b);
    this.data.pages[a] = { items: [] };
    this.data.pages[b] = { items: [] };
    await this.item.update({
      [`flags.${MODULE_ID}.diary.order`]: this.data.order,
      [`flags.${MODULE_ID}.diary.pages.${a}`]: { items: [] }, [`flags.${MODULE_ID}.diary.pages.${b}`]: { items: [] }
    }, { ...stamp(), aftiPager: this.uid });
    view.render();
    // Si la hoja nueva ya queda a la vista (en el hueco de la guarda), no hace falta pasar.
    if (!view.visible().includes(first)) view.flip(1);
  }

  /** Añade un elemento a una página (la primera a la vista si no se dice) y lo guarda. */
  addItem(item, n = this.view?.visible()[0] ?? 0) {
    this.page(n).items.push({ id: newId(), ...item });
    this.#touch(n);
    this.view?.refresh();
  }

  async addImage(src, n) {
    const { w, h } = await fitImage(src);
    this.addItem({ kind: "image", src, x: r1((PW - w) / 2), y: r1((PH - h) / 2), w, h }, n);
  }

  /* ---------------------------------------------------------------- */
  /*  Barra de herramientas                                            */
  /* ---------------------------------------------------------------- */

  #toolbar(view) {
    const inks = inksOf(this.actor);
    if (!inks.some(i => sameInk(i, this.ink))) this.ink = { ...PLAIN };
    const off = this.dark ? "disabled" : "";
    const tools = TOOLS.map(([id, icon]) => `<button type="button" class="lr-tool ${this.tool === id ? "on" : ""}" data-tool="${id}" ${id !== "read" ? off : ""}
      data-tooltip="${L(`AFTI.LECTERN.Tool.${id}`)}"><i class="fa-solid ${icon}"></i></button>`).join("");
    const dots = inks.map(i => `<button type="button" class="lr-ink-dot ${i.glow ? "glow" : ""} ${i.magic ? "magic" : ""} ${sameInk(i, this.ink) ? "on" : ""}"
      data-color="${esc(i.color)}" data-glow="${i.glow ? 1 : 0}" data-magic="${i.magic ? 1 : 0}" style="--ink:${esc(i.color)}" data-tooltip="${esc(i.name)}" ${off}></button>`).join("");
    const sizes = this.tool === "pen" || this.tool === "eraser"
      ? Object.keys(PENS).map(k => `<option value="${k}" ${k === this.pen ? "selected" : ""}>${L(`AFTI.LECTERN.Pen.${k}`)}</option>`).join("")
      : Object.keys(SIZES).map(k => `<option value="${k}" ${k === this.size ? "selected" : ""}>${L(`AFTI.LECTERN.Size.${k}`)}</option>`).join("");
    view.tools.innerHTML = `<div class="lr-toolset">${tools}</div>
      <div class="lr-toolset lr-inks">${dots}</div>
      <select class="lr-size" ${off} aria-label="${L("AFTI.LECTERN.Size.label")}">${sizes}</select>
      ${polyActive() ? `<select class="lr-lang" ${off} data-tooltip="${L("AFTI.LECTERN.Lang.Write")}">${optionsHTML(this.actor, this.lang, { short: true })}</select>` : ""}
      <div class="lr-toolset">
        <button type="button" class="lr-act" data-act="image" ${off} data-tooltip="${L("AFTI.LECTERN.Diary.AddImage")}"><i class="fa-solid fa-image"></i></button>
        <button type="button" class="lr-act" data-act="share" data-tooltip="${L("AFTI.LECTERN.Diary.Share")}"><i class="fa-solid fa-share-from-square"></i></button>
        <button type="button" class="lr-act" data-act="cover" data-tooltip="${L("AFTI.LECTERN.Diary.Cover")}"><i class="fa-solid fa-book"></i></button>
      </div>`;
    const t = view.tools;
    for (const b of t.querySelectorAll("[data-tool]")) b.addEventListener("click", () => { this.tool = b.dataset.tool; this.selected = null; view.refresh(); });
    for (const b of t.querySelectorAll("[data-color]")) b.addEventListener("click", () => {
      this.ink = { color: b.dataset.color, glow: b.dataset.glow === "1", magic: b.dataset.magic === "1" };
      this.#restyle();
      this.#toolbar(view);
    });
    t.querySelector(".lr-size")?.addEventListener("change", ev => {
      if (this.tool === "pen" || this.tool === "eraser") this.pen = ev.target.value;
      else { this.size = ev.target.value; this.#restyle(); }
    });
    t.querySelector(".lr-lang")?.addEventListener("change", ev => { this.lang = ev.target.value; this.#restyle(); });
    t.querySelector("[data-act=image]")?.addEventListener("click", () => this.#pickImage());
    t.querySelector("[data-act=share]")?.addEventListener("click", () => this.share());
    t.querySelector("[data-act=cover]")?.addEventListener("click", () => this.editCover());
  }

  /** Cambia la tinta, el tamaño o el idioma del texto seleccionado. */
  #restyle() {
    const s = this.#selectedItem();
    if (!s || s.kind === "image") return;
    Object.assign(s, { color: this.ink.color, glow: this.ink.glow, magic: this.ink.magic });
    if (s.kind === "text") Object.assign(s, { size: this.size, lang: this.lang });
    this.#touch(this.selected.n);
    this.view?.refresh();
  }

  #selectedItem() {
    const s = this.selected;
    return s ? this.page(s.n).items.find(i => i.id === s.id) ?? null : null;
  }

  #pickImage() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try { await this.addImage(await storeImage(file)); }
      catch (err) { ui.notifications.error(err.message); }
    });
    input.click();
  }

  /* ---------------------------------------------------------------- */
  /*  Tocar la página                                                  */
  /* ---------------------------------------------------------------- */

  #bind(c, n, view) {
    const at = ev => {
      const r = c.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * PW / r.width, y: (ev.clientY - r.top) * PH / r.height };
    };
    c.addEventListener("pointerdown", ev => {
      if (!this.editing() || ev.button > 0) return;
      const tool = this.tool, p = at(ev);
      if (tool === "pen") return this.#draw(c, n, ev, at);
      if (tool === "eraser") return this.#erase(c, n, ev, at);
      if (tool === "select") return this.#grab(c, n, ev, at);
      if (tool === "text") {
        const note = ev.target.closest(".lr-note");
        if (note) return;                          // se escribe en ella (el clic llega al editarla)
        ev.preventDefault();
        const id = newId();
        this.page(n).items.push({ id, kind: "text", x: r1(p.x), y: r1(Math.max(0, p.y - SIZES[this.size] * 0.7)), w: r1(Math.min(240, PW - p.x - 10)), text: "", ...this.ink, size: this.size, lang: this.lang });
        this.selected = { n, id };
        view.refresh();
        this.#edit(view.el.querySelector(`.lr-canvas[data-n="${n}"] .lr-note[data-id="${id}"]`), n);
      }
    });
    c.addEventListener("click", ev => {
      if (!this.editing() || this.tool !== "text") return;
      const note = ev.target.closest(".lr-note");
      if (note && note.contentEditable !== "true" && !note.classList.contains("lr-foreign")) this.#edit(note, n, ev);
    });
    c.addEventListener("dblclick", ev => {
      const note = this.editing() && this.tool === "select" ? ev.target.closest(".lr-note") : null;
      if (note && !note.classList.contains("lr-foreign")) this.#edit(note, n, ev);
    });
    c.addEventListener("dragover", ev => { if (this.editing()) ev.preventDefault(); });
    c.addEventListener("drop", ev => this.#drop(ev, n, at(ev)));
  }

  /** Escribe en una nota. Al salir se guarda; si queda vacía, desaparece. */
  #edit(note, n, ev) {
    if (!note) return;
    const id = note.dataset.id, item = this.page(n).items.find(i => i.id === id);
    if (!item) return;
    note.contentEditable = "true";
    note.innerText = item.text ?? "";
    note.style.font = "";
    note.style.fontSize = `${SIZES[item.size] ?? SIZES.m}px`;
    note.focus();
    const sel = window.getSelection();
    const range = ev && document.caretRangeFromPoint?.(ev.clientX, ev.clientY);
    if (range) { sel.removeAllRanges(); sel.addRange(range); }
    else { sel.selectAllChildren(note); sel.collapseToEnd(); }
    note.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") note.blur(); });
    note.addEventListener("paste", e => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      storeImage(file).then(src => this.addImage(src, n)).catch(err => ui.notifications.error(err.message));
    });
    note.addEventListener("blur", () => {
      note.contentEditable = "false";
      const text = note.innerText.replace(/\n$/, "");
      const items = this.page(n).items;
      if (!text.trim()) items.splice(items.findIndex(i => i.id === id), 1);
      else item.text = text;
      if (this.selected?.id === id) this.selected = null;
      this.#touch(n);
      this.view?.refresh();
    }, { once: true });
  }

  #draw(c, n, ev, at) {
    ev.preventDefault();
    this.#hold(c, ev);
    const svg = c.querySelector("svg.lr-ink");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const w = PENS[this.pen] ?? PENS.mid;
    path.setAttribute("stroke", this.ink.color);
    path.setAttribute("stroke-width", w);
    path.setAttribute("class", inkClass(this.ink));
    svg.append(path);
    const pts = [];
    const add = e => {
      const p = at(e);
      const last = pts.at(-1);
      if (last && Math.hypot(last[0] - p.x, last[1] - p.y) < 0.8) return;
      pts.push([p.x, p.y]);
      path.setAttribute("d", pathOf({ p: pts.flat() }));
    };
    add(ev);
    const move = e => { for (const x of e.getCoalescedEvents?.() ?? [e]) add(x); };
    const up = () => {
      c.removeEventListener("pointermove", move);
      const p = simplify(pts).flat().map(r1);
      this.page(n).items.push({ id: newId(), kind: "ink", p, dx: 0, dy: 0, color: this.ink.color, glow: this.ink.glow, magic: this.ink.magic, w });
      this.#touch(n);
    };
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up, { once: true });
    c.addEventListener("pointercancel", up, { once: true });
  }

  #erase(c, n, ev, at) {
    ev.preventDefault();
    this.#hold(c, ev);
    const extra = (PENS[this.pen] ?? 3) * 2;
    const rub = e => {
      const { x, y } = at(e), items = this.page(n).items;
      const gone = items.filter(i => i.kind === "ink" && hitsStroke(i, x, y, extra)).map(i => i.id);
      if (!gone.length) return;
      this.page(n).items = items.filter(i => !gone.includes(i.id));
      for (const id of gone) c.querySelector(`path[data-id="${id}"]`)?.remove();
      this.#touch(n);
    };
    rub(ev);
    c.addEventListener("pointermove", rub);
    const up = () => c.removeEventListener("pointermove", rub);
    c.addEventListener("pointerup", up, { once: true });
    c.addEventListener("pointercancel", up, { once: true });
  }

  /** Seleccionar: tocar algo lo coge; arrastrarlo lo mueve, y la esquina cambia su tamaño. */
  #grab(c, n, ev, at) {
    const start = at(ev), items = this.page(n).items;
    const handle = ev.target.closest(".lr-handle");
    if (ev.target.closest(".lr-del")) { ev.preventDefault(); return this.#remove(); }
    let item = null;
    const el = ev.target.closest(".lr-item");
    if (handle) item = this.#selectedItem();
    else if (el) item = items.find(i => i.id === el.dataset.id);
    else item = [...items].reverse().find(i => i.kind === "ink" && hitsStroke(i, start.x, start.y));
    if (!item) { if (this.selected) { this.selected = null; this.view.refresh(); } return; }
    ev.preventDefault();
    if (this.selected?.id !== item.id) { this.selected = { n, id: item.id }; this.#mark(c); }
    this.#hold(c, ev);
    const orig = { ...item };
    const node = item.kind === "ink" ? c.querySelector(`path[data-id="${item.id}"]`) : c.querySelector(`.lr-item[data-id="${item.id}"]`);
    let moved = false;
    const move = e => {
      const p = at(e), dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.hypot(dx, dy) < 2) return;
      moved = true;
      if (handle) {
        if (item.kind === "image") {
          const k = Math.max(0.15, (orig.w + dx) / orig.w);
          item.w = r1(orig.w * k); item.h = r1(orig.h * k);
        } else if (item.kind === "text") item.w = r1(Math.max(40, orig.w + dx));
      } else if (item.kind === "ink") { item.dx = r1((orig.dx ?? 0) + dx); item.dy = r1((orig.dy ?? 0) + dy); }
      else { item.x = r1(orig.x + dx); item.y = r1(orig.y + dy); }
      if (item.kind === "ink") node?.setAttribute("d", pathOf(item));
      else if (node) Object.assign(node.style, { left: `${item.x}px`, top: `${item.y}px`, width: `${item.w}px`, ...(item.h ? { height: `${item.h}px` } : {}) });
      this.#mark(c);
    };
    const up = () => {
      c.removeEventListener("pointermove", move);
      if (moved) this.#touch(n);
    };
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up, { once: true });
    c.addEventListener("pointercancel", up, { once: true });
  }

  /** Marco de lo seleccionado, con la esquina para el tamaño y la papelera. */
  #mark(c) {
    c.querySelector(".lr-sel")?.remove();
    const item = this.#selectedItem();
    if (!item) return;
    let box;
    if (item.kind === "ink") {
      const pts = pairs(item.p, item.dx ?? 0, item.dy ?? 0), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = (item.w ?? 3) + 4;
      box = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) - Math.min(...ys) + 2 * pad };
    } else {
      const node = c.querySelector(`.lr-item[data-id="${item.id}"]`);
      box = { x: item.x, y: item.y, w: item.w, h: item.h ?? (node?.offsetHeight || 30) };
    }
    const sel = document.createElement("div");
    sel.className = "lr-sel";
    Object.assign(sel.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    sel.innerHTML = `${item.kind !== "ink" ? `<i class="lr-handle"></i>` : ""}<button type="button" class="lr-del" aria-label="${L("AFTI.LECTERN.Delete")}"><i class="fa-solid fa-trash"></i></button>`;
    c.append(sel);
  }

  #remove() {
    const s = this.selected;
    if (!s) return;
    const items = this.page(s.n).items, i = items.findIndex(x => x.id === s.id);
    if (i >= 0) items.splice(i, 1);
    this.selected = null;
    this.#touch(s.n);
    this.view?.refresh();
  }

  /** Teclas de la ventana: borrar lo seleccionado. */
  key(ev) {
    if (!this.selected || !["Delete", "Backspace"].includes(ev.key)) return false;
    this.#remove();
    return true;
  }

  /** Pegar una imagen en la página a la vista. */
  async paste(ev) {
    if (!this.editing()) return;
    const file = [...(ev.clipboardData?.files ?? [])].find(f => f.type.startsWith("image/"));
    if (!file) return;
    ev.preventDefault();
    try { await this.addImage(await storeImage(file)); }
    catch (err) { ui.notifications.error(err.message); }
  }

  async #drop(ev, n, p) {
    if (!this.editing()) return;
    ev.preventDefault();
    ev.stopPropagation();
    try {
      const file = [...(ev.dataTransfer?.files ?? [])].find(f => f.type.startsWith("image/"));
      let src = file ? await storeImage(file) : "";
      if (!src) {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        src = data?.texture?.src ?? data?.src ?? "";
        if (!src && data?.uuid) { const doc = await fromUuid(data.uuid); src = doc?.src ?? doc?.img ?? doc?.texture?.src ?? ""; }
        if (!src) src = ev.dataTransfer?.getData("text/uri-list")?.split("\n")[0]?.trim() ?? "";
      }
      if (!src || !/\.(webp|png|jpe?g|gif|avif|svg)(\?|$)/i.test(src)) return;
      const { w, h } = await fitImage(src, 0.45);
      this.addItem({ kind: "image", src, x: r1(Math.clamp(p.x - w / 2, 0, PW - w)), y: r1(Math.clamp(p.y - h / 2, 0, PH - h)), w, h }, n);
    } catch (err) { ui.notifications.error(err.message); }
  }

  /* ---------------------------------------------------------------- */
  /*  Enseñar y tapa                                                   */
  /* ---------------------------------------------------------------- */

  /** Enseña las páginas a la vista a otros jugadores. */
  async share() {
    const pages = this.view?.visible() ?? [];
    if (!pages.length) return ui.notifications.warn(L("AFTI.LECTERN.Diary.OpenFirst"));
    const users = game.users.filter(u => u.active && !u.isSelf);
    if (!users.length) return ui.notifications.warn(L("AFTI.LECTERN.Diary.NoOne"));
    const DialogV2 = foundry.applications.api.DialogV2;
    const to = await DialogV2.wait({
      window: { title: L("AFTI.LECTERN.Diary.Share"), icon: "fa-solid fa-share-from-square" }, classes: ["afti-app"], rejectClose: false,
      content: `<p class="afti-hint">${L("AFTI.LECTERN.Diary.ShareHint")}</p><div class="afti-col">${users.map(u =>
        `<label class="afti-row"><input type="checkbox" name="u" value="${u.id}" checked> <span style="color:${esc(u.color.css)}">●</span> ${esc(u.name)}</label>`).join("")}</div>`,
      buttons: [{ action: "ok", label: L("AFTI.LECTERN.Diary.ShareGo"), icon: "fa-solid fa-share", default: true,
        callback: (e, b, dialog) => [...dialog.element.querySelectorAll("input[name=u]:checked")].map(i => i.value) }, { action: "cancel", label: L("AFTI.CORE.Cancel") }]
    });
    if (!Array.isArray(to) || !to.length) return;
    const order = pages.map(n => this.data.order[n]);
    AFTI.core.broadcast(`${MODULE_ID}.show`, {
      to, from: this.actor?.name ?? game.user.name, salt: this.salt,
      cover: this.data.cover, order, pages: Object.fromEntries(order.map(id => [id, this.data.pages[id]]))
    }, { local: false });
    ui.notifications.info(L("AFTI.LECTERN.Diary.Shown"));
  }

  async editCover() {
    const { editCover } = await import("./editor.js");
    const cover = await editCover(this.data.cover, { diary: true });
    if (!cover) return;
    this.data.cover = cover;
    await this.item.update({ name: cover.title || this.item.name, [`flags.${MODULE_ID}.diary.cover`]: cover }, { ...stamp(), aftiPager: this.uid });
    this.view.source.cover = cover;
    this.view?.refresh();
  }
}
