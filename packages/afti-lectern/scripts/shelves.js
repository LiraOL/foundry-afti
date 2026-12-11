/**
 * Estanterías: una zona del mapa (comportamiento de región) con libros. Quien está cerca los ve por el lomo,
 * los lee allí mismo o, si el GM lo permite en ese libro, se lo lleva a la mochila. También se pueden dejar libros.
 * La lista de libros va en flags.afti-lectern.books del comportamiento.
 */
import { MODULE_ID, L, esc, stamp, bookOf, allBooks, bookItemData, bookItemOf, booksOf, coverOf, isBook } from "./books.js";
import { coverHTML, spineHTML, hydrateCovers } from "./cover.js";
import { readBook } from "./reader.js";

export const TYPE = `${MODULE_ID}.shelf`;
const { ApplicationV2, DialogV2 } = foundry.applications.api;

export function defineShelf() {
  const Base = foundry.data.regionBehaviors?.RegionBehaviorType;
  if (!Base) return;
  const f = foundry.data.fields;
  class ShelfBehavior extends Base {
    static LOCALIZATION_PREFIXES = ["AFTI.LECTERN.ShelfBehavior"];
    static defineSchema() {
      return {
        marker: new f.BooleanField({ initial: true }),
        reach: new f.NumberField({ initial: 1, min: 0, max: 10, step: 0.5 })
      };
    }
    static events = {};
  }
  CONFIG.RegionBehavior.dataModels[TYPE] = ShelfBehavior;
  CONFIG.RegionBehavior.typeIcons[TYPE] = "fa-solid fa-book-bookmark";
}

export const shelves = (scene = canvas.scene) => [...(scene?.regions ?? [])].flatMap(r => r.behaviors.filter(b => b.type === TYPE));
export const booksOnShelf = b => [...(b?.flags?.[MODULE_ID]?.books ?? [])];
const nameOf = b => b.name || b.parent?.name || L("AFTI.LECTERN.Shelf.label");

function boundsOf(region) {
  const b = region.bounds ?? region.object?.bounds;
  if (b && Number.isFinite(b.x)) return b;
  const s = region.shapes?.[0];
  return { x: s?.x ?? 0, y: s?.y ?? 0, width: s?.width ?? 0, height: s?.height ?? 0 };
}
const centerOf = region => { const b = boundsOf(region); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

/** Distancia en casillas de un token a la estantería (0 si está dentro o pegado). */
export function distanceTo(tokenDoc, shelf) {
  const b = boundsOf(shelf.parent), gs = shelf.parent.parent.grid.size;
  const c = tokenDoc.object?.center ?? { x: tokenDoc.x + tokenDoc.width * gs / 2, y: tokenDoc.y + tokenDoc.height * gs / 2 };
  const dx = Math.max(b.x - c.x, 0, c.x - (b.x + b.width)), dy = Math.max(b.y - c.y, 0, c.y - (b.y + b.height));
  return Math.max(0, Math.hypot(dx, dy) / gs - (tokenDoc.width ?? 1) / 2);
}
export const isNear = (tokenDoc, shelf) => !!tokenDoc && tokenDoc.parent === shelf.parent.parent && distanceTo(tokenDoc, shelf) <= (shelf.system.reach ?? 1) + 0.25;

/** Token de este usuario junto a la estantería, si lo hay. */
function myTokenNear(shelf) {
  const t = AFTI.core.utils.userToken();
  return t && isNear(t.document, shelf) ? t : null;
}

/** GM: estantería nueva en un rectángulo del mapa. */
export async function createShelf() {
  const rect = await AFTI.core.ui.drawRect({ hint: L("AFTI.LECTERN.Shelf.Draw") });
  if (!rect) return null;
  const name = L("AFTI.LECTERN.Shelf.label");
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{
    name, color: "#8a5a2b", shapes: [{ type: "rectangle", ...rect }],
    ...(canvas.level ? { levels: [canvas.level.id] } : {}),
    behaviors: [{ type: TYPE, name, system: { marker: true, reach: 1 }, flags: { [MODULE_ID]: { books: [] } } }]
  }], stamp());
  return region?.behaviors.contents[0] ?? null;
}

const setBooks = (shelf, books) => shelf.update({ [`flags.${MODULE_ID}.books`]: [...new Set(books)] }, stamp());

/* ------------------------------------------------------------------ */
/*  GM: coger y dejar                                                  */
/* ------------------------------------------------------------------ */

function checkOwner(actor, user) {
  if (!actor || !actor.testUserPermission(user, "OWNER")) throw new Error(L("AFTI.LECTERN.Err.NotYours"));
}

export async function gmTake({ shelf, book, actor }, user) {
  const s = await fromUuid(shelf), a = await fromUuid(actor), entry = await fromUuid(book);
  checkOwner(a, user);
  if (!s || !booksOnShelf(s).includes(book)) throw new Error(L("AFTI.LECTERN.Err.NotThere"));
  if (!entry || !bookOf(entry)?.takeable) throw new Error(L("AFTI.LECTERN.Err.CantTake"));
  if (!user.isGM) {
    const tok = a.getActiveTokens(false, true).find(t => t.parent === s.parent.parent);
    if (!isNear(tok, s)) throw new Error(L("AFTI.LECTERN.Err.TooFar"));
  }
  await setBooks(s, booksOnShelf(s).filter(u => u !== book));
  const [item] = await a.createEmbeddedDocuments("Item", [bookItemData(entry)], stamp());
  return item?.name ?? entry.name;
}

export async function gmPut({ shelf, item }, user) {
  const s = await fromUuid(shelf), it = await fromUuid(item);
  checkOwner(it?.parent, user);
  const book = bookItemOf(it);
  if (!s || !book) throw new Error(L("AFTI.LECTERN.Err.NotThere"));
  await setBooks(s, [...booksOnShelf(s), book]);
  const name = it.name;
  await it.delete(stamp());
  return name;
}

/** ¿Puede este usuario leer ese libro? Lo lleva, o está en una estantería. */
export function canRead(uuid, user) {
  if (user.isGM) return true;
  const carried = game.actors.some(a => a.testUserPermission(user, "OWNER") && booksOf(a).some(i => bookItemOf(i) === uuid))
    || game.scenes.some(s => s.tokens.some(t => !t.actorLink && t.actor && t.actor.testUserPermission(user, "OWNER") && booksOf(t.actor).some(i => bookItemOf(i) === uuid)));
  return carried || game.scenes.some(s => shelves(s).some(b => booksOnShelf(b).includes(uuid)));
}

/* ------------------------------------------------------------------ */
/*  Tapas (a los jugadores se las da el GM si no las tienen)            */
/* ------------------------------------------------------------------ */

const covers = new Map();
async function coversFor(uuids) {
  const missing = uuids.filter(u => !coverOf(u) && !covers.has(u));
  if (missing.length && !game.user.isGM) {
    try {
      const got = await AFTI.core.askGM(`${MODULE_ID}.covers`, { uuids: missing });
      for (const [u, c] of Object.entries(got ?? {})) covers.set(u, c);
    } catch (err) { console.warn("AFTI | Lectern", err); }
  }
  return uuids.map(u => ({ uuid: u, book: (() => { const e = fromUuidSync(u); return e ? bookOf(e) : covers.get(u) ?? null; })() })).filter(x => x.book);
}

export function gmCovers({ uuids }) {
  const out = {};
  for (const u of uuids ?? []) {
    const e = fromUuidSync(u), b = e ? bookOf(e) : null;
    if (b) out[u] = { cover: b.cover, takeable: b.takeable, source: b.source, pdf: b.pdfCover ? b.pdf : "", pdfCover: b.pdfCover };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Ventana de la estantería                                           */
/* ------------------------------------------------------------------ */

export class ShelfApp extends ApplicationV2 {
  constructor({ shelf, ...options }) {
    super({ id: `afti-lectern-shelf-${shelf.id}`, ...options });
    this.shelf = shelf;
    this.picked = null;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "lectern-shelf"],
    window: { icon: "fa-solid fa-book-bookmark", resizable: true },
    position: { width: 720, height: 560 }
  };

  get title() { return nameOf(this.shelf); }

  static open(shelf) {
    if (!shelf) return null;
    const app = foundry.applications.instances.get(`afti-lectern-shelf-${shelf.id}`) ?? new this({ shelf });
    app.render({ force: true });
    return app;
  }

  get near() { return game.user.isGM || !!myTokenNear(this.shelf); }
  get reader() { return game.user.isGM ? null : myTokenNear(this.shelf)?.actor ?? null; }

  async _renderHTML() {
    const list = await coversFor(booksOnShelf(this.shelf));
    const perRow = 9, rows = [];
    for (let i = 0; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow));
    while (rows.length < (AFTI.core.mobile?.isPhone?.() ? 1 : 3)) rows.push([]);
    const picked = list.find(x => x.uuid === this.picked);
    const gm = game.user.isGM;
    const root = document.createElement("div");
    root.className = "lr-shelfwrap";
    const mine = gm ? [] : booksOf(this.reader);
    root.innerHTML = `<div class="lr-bookcase">${list.length ? "" : `<p class="afti-empty">${L("AFTI.LECTERN.Shelf.Empty")}</p>`}${rows.map(r => `<div class="lr-plank">${r.map(x =>
      spineHTML(x.book.cover, { data: `data-uuid="${esc(x.uuid)}"`, cls: x.uuid === this.picked ? "on" : "" })).join("")}</div>`).join("")}
      </div>
      <aside class="lr-pick afti-col">
        ${picked ? `<div class="lr-pick-cover">${coverHTML(picked.book.cover, { pdf: picked.book.pdfCover ? picked.book.pdf : "" })}</div>
          <div class="lr-pick-title">${esc(picked.book.cover.title)}</div>
          ${picked.book.cover.author ? `<div class="afti-muted">${esc(picked.book.cover.author)}</div>` : ""}
          <button type="button" class="afti-btn primary" data-shelf="read"><i class="fa-solid fa-book-open"></i> ${L("AFTI.LECTERN.Read")}</button>
          ${picked.book.takeable ? `<button type="button" class="afti-btn" data-shelf="take"><i class="fa-solid fa-hand"></i> ${L("AFTI.LECTERN.Shelf.Take")}</button>`
            : `<p class="afti-hint"><i class="fa-solid fa-lock"></i> ${L("AFTI.LECTERN.Shelf.Stays")}</p>`}
          ${gm ? `<button type="button" class="afti-btn" data-shelf="edit"><i class="fa-solid fa-pen"></i> ${L("AFTI.LECTERN.EditBook")}</button>
            <button type="button" class="afti-btn" data-shelf="remove"><i class="fa-solid fa-xmark"></i> ${L("AFTI.LECTERN.Shelf.Remove")}</button>` : ""}`
        : `<p class="afti-hint">${L(this.near ? "AFTI.LECTERN.Shelf.PickHint" : "AFTI.LECTERN.Shelf.Far")}</p>`}
      </aside>
      <footer class="lr-shelf-foot afti-row">
        ${gm ? `<button type="button" class="afti-btn" data-shelf="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.LECTERN.Shelf.Add")}</button>
          <span class="afti-hint afti-grow">${L("AFTI.LECTERN.Shelf.DropHint")}</span>`
        : mine.length ? `<span class="afti-muted">${L("AFTI.LECTERN.Shelf.Leave")}</span>${mine.map(i =>
          `<button type="button" class="afti-btn" data-shelf="put" data-item="${i.uuid}"><img src="${esc(i.img)}" alt=""> ${esc(i.name)}</button>`).join("")}` : ""}
      </footer>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    hydrateCovers(result);
    result.addEventListener("click", ev => this.#click(ev));
    if (game.user.isGM) {
      result.addEventListener("dragover", ev => ev.preventDefault());
      result.addEventListener("drop", async ev => {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        if (data?.type !== "JournalEntry") return;
        const entry = await fromUuid(data.uuid);
        if (!isBook(entry)) return ui.notifications.warn(L("AFTI.LECTERN.Err.NotBook"));
        await setBooks(this.shelf, [...booksOnShelf(this.shelf), entry.uuid]);
      });
    }
  }

  async #click(ev) {
    const spine = ev.target.closest(".lr-spine");
    if (spine) { this.picked = spine.dataset.uuid; return this.render(); }
    const b = ev.target.closest("[data-shelf]");
    if (!b) return;
    const shelf = this.shelf;
    try {
      switch (b.dataset.shelf) {
        case "read":
          if (!this.near) return ui.notifications.info(L("AFTI.LECTERN.Err.TooFar"));
          return readBook(this.picked, { actor: this.reader });
        case "take": {
          const actor = game.user.isGM ? await (await import("./editor.js")).pickCharacter() : this.reader;
          if (!actor) return game.user.isGM ? null : ui.notifications.info(L("AFTI.LECTERN.Err.TooFar"));
          const name = game.user.isGM ? await gmTake({ shelf: shelf.uuid, book: this.picked, actor: actor.uuid }, game.user)
            : await AFTI.core.askGM(`${MODULE_ID}.take`, { shelf: shelf.uuid, book: this.picked, actor: actor.uuid });
          ui.notifications.info(L("AFTI.LECTERN.Shelf.Taken", { book: name, name: actor.name }));
          this.picked = null;
          return;
        }
        case "put": {
          if (!this.near) return ui.notifications.info(L("AFTI.LECTERN.Err.TooFar"));
          const name = await AFTI.core.askGM(`${MODULE_ID}.put`, { shelf: shelf.uuid, item: b.dataset.item });
          return ui.notifications.info(L("AFTI.LECTERN.Shelf.Left", { book: name }));
        }
        case "edit": {
          const { BookEditor } = await import("./editor.js");
          return BookEditor.edit(fromUuidSync(this.picked));
        }
        case "remove":
          await setBooks(shelf, booksOnShelf(shelf).filter(u => u !== this.picked));
          this.picked = null;
          return;
        case "add": return this.#add();
      }
    } catch (err) { ui.notifications.warn(err.message); }
  }

  async #add() {
    const have = new Set(booksOnShelf(this.shelf));
    const list = allBooks().filter(e => !have.has(e.uuid));
    if (!list.length) return ui.notifications.info(L("AFTI.LECTERN.NoBooks"));
    const chosen = await DialogV2.wait({
      window: { title: L("AFTI.LECTERN.Shelf.Add"), icon: "fa-solid fa-plus" }, classes: ["afti-app"], rejectClose: false,
      content: `<div class="afti-col lr-addlist">${list.map(e => `<label class="afti-row"><input type="checkbox" value="${e.uuid}"> ${esc(e.name)}</label>`).join("")}</div>`,
      buttons: [{ action: "ok", label: L("AFTI.CORE.Add"), icon: "fa-solid fa-plus", default: true,
        callback: (e, b, d) => [...d.element.querySelectorAll("input:checked")].map(i => i.value) }, { action: "cancel", label: L("AFTI.CORE.Cancel") }]
    });
    if (Array.isArray(chosen) && chosen.length) await setBooks(this.shelf, [...booksOnShelf(this.shelf), ...chosen]);
  }
}

/** Redibuja las ventanas de estanterías abiertas. */
export function refreshShelves(behavior) {
  for (const app of foundry.applications.instances.values()) if (app instanceof ShelfApp && (!behavior || app.shelf === behavior)) app.render();
}

/* ------------------------------------------------------------------ */
/*  En el mapa                                                         */
/* ------------------------------------------------------------------ */

let layer = null, down = null, drawn = "";

function seen(shelf) {
  if (game.user.isGM) return true;
  const p = centerOf(shelf.parent);
  return canvas.visibility?.testVisibility?.(p, { tolerance: canvas.grid.size / 3 }) ?? true;
}

function drawIcon(c, p, alpha) {
  const gs = canvas.grid.size, s = gs * 0.5, g = new PIXI.Graphics();
  g.beginFill(0x3b2414, alpha).lineStyle(Math.max(2, gs * 0.03), 0xe2c88f, alpha).drawRoundedRect(p.x - s / 2, p.y - s / 2, s, s, gs * 0.06).endFill();
  const cols = [0xa3262a, 0x1f4e9c, 0x2f7a3b, 0xb8892d];
  const w = s * 0.14;
  cols.forEach((col, i) => {
    const h = s * (0.58 + (i % 2) * 0.12), x = p.x - s * 0.33 + i * (w + s * 0.04);
    g.lineStyle(0).beginFill(col, alpha).drawRect(x, p.y + s * 0.3 - h, w, h).endFill();
  });
  g.lineStyle(Math.max(2, gs * 0.025), 0xe2c88f, alpha).moveTo(p.x - s * 0.4, p.y + s * 0.32).lineTo(p.x + s * 0.4, p.y + s * 0.32);
  c.addChild(g);
}

/** Estanterías con marcador para este usuario: el GM, todas; un jugador, las que ve o ha explorado. */
function visibleShelves() {
  return shelves().filter(s => game.user.isGM || (!s.disabled && s.system.marker && AFTI.core.mobile.known(centerOf(s.parent))));
}

export function drawShelves({ force = true } = {}) {
  if (!canvas.ready) return;
  const list = visibleShelves(), key = list.map(s => s.id).join();
  if (!force && layer && key === drawn) return;
  drawn = key;
  layer?.destroy({ children: true });
  layer = null;
  const c = new PIXI.Container();
  c.name = "afti-lectern-shelves";
  c.eventMode = "passive";
  for (const shelf of list) {
    const p = centerOf(shelf.parent);
    drawIcon(c, p, shelf.disabled ? 0.3 : 0.9);
    const s = canvas.grid.size * 0.6;
    hotspot(c, { x: p.x - s / 2, y: p.y - s / 2, width: s, height: s }, shelf);
  }
  layer = canvas.interface.addChild(c);
  layer.updateTransform();
}
export const drawShelvesSoon = foundry.utils.debounce(() => drawShelves(), 80);
/** Tras moverse: solo si aparece o desaparece alguna. */
export const checkShelves = foundry.utils.debounce(() => drawShelves({ force: false }), 300);
export function clearShelves() { layer?.destroy({ children: true }); layer = null; drawn = ""; }

function hotspot(c, rect, shelf) {
  const h = new PIXI.Container();
  h.eventMode = "static";
  h.cursor = "pointer";
  h.hitArea = {
    contains: (x, y) => x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height
      && !!canvas.tokens?.active && game.activeTool === "select" && seen(shelf)
      && !canvas.tokens.placeables.some(t => t.visible && t.bounds.contains(x, y))
  };
  h.on("pointerdown", ev => { down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY, at: performance.now(), shelf } : null; });
  h.on("pointerup", ev => {
    const d = down;
    down = null;
    if (!d || d.shelf !== shelf || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6 || performance.now() - d.at > 450) return;
    use(shelf);
  });
  c.addChild(h);
}

/** Abrir la estantería: el GM siempre; un jugador, si su personaje está al lado. */
export function use(shelf) {
  if (game.user.isGM) return ShelfApp.open(shelf);
  if (!AFTI.core.utils.userToken()) return ui.notifications.warn(L("AFTI.LECTERN.SelectToken"));
  if (!myTokenNear(shelf)) return ui.notifications.info(L("AFTI.LECTERN.Err.TooFar"));
  return ShelfApp.open(shelf);
}

/** En el móvil: botón con las estanterías que están a mano (o, lejos, las que se ven). */
export function mobileNearby(token, { far } = {}) {
  return shelves().filter(s => !s.disabled && s.system.marker && (far ? AFTI.core.mobile.known(centerOf(s.parent)) : isNear(token.document, s))).map(s => {
    const b = boundsOf(s.parent);
    return { id: s.id, icon: "fa-solid fa-book-bookmark", label: nameOf(s), distance: distanceTo(token.document, s), rect: b, run: () => use(s) };
  });
}
