/**
 * Pestaña «Diario» en la ficha de personaje: su diario abierto para escribir, los libros que lleva y sus tintas.
 * La primera vez se le da un diario en blanco; si lo pierde, tendrá que comprar o encontrar otro.
 * También: «Leer» en el menú de los objetos, «Pegar en mi diario» en las imágenes y el botón del móvil.
 */
import { MODULE_ID, L, esc, stamp, diariesOf, booksOf, inksOf, bookItemOf, isDiary, diaryOf, diaryItemData, coverOf } from "./books.js";
import { coverHTML, hydrateCovers } from "./cover.js";
import { BookView } from "./view.js";
import { DiaryPager } from "./diary.js";
import { readBook, openDiary, watchDiary, ReaderApp } from "./reader.js";

const TAB = "aftiDiary";
const { ApplicationV2 } = foundry.applications.api;

/** El primer diario, una sola vez por personaje. */
export async function ensureDiary(actor) {
  if (!actor?.isOwner || actor.type !== "character" || diariesOf(actor).length || actor.getFlag(MODULE_ID, "diaryGiven")) return diariesOf(actor)[0] ?? null;
  if (!game.settings.get(MODULE_ID, "startDiary")) return null;
  await actor.setFlag(MODULE_ID, "diaryGiven", true);
  const [item] = await actor.createEmbeddedDocuments("Item", [diaryItemData(L("AFTI.LECTERN.DiaryOf", { name: actor.name }), { title: L("AFTI.LECTERN.DiaryOf", { name: actor.name }) })], stamp());
  return item;
}

/** Libros, diarios y tintas que lleva: miniaturas para abrir. */
export function myBooksHTML(actor) {
  const books = booksOf(actor), diaries = diariesOf(actor), inks = inksOf(actor);
  const card = (item, kind) => {
    const cover = kind === "diary" ? diaryOf(item).cover : coverOf(bookItemOf(item)) ?? { title: item.name, color: "#6b2f2a" };
    return `<button type="button" class="lr-mine" data-open="${kind}" data-item="${item.id}" data-tooltip="${esc(item.name)}">${coverHTML({ ...cover, title: cover.title || item.name })}<span>${esc(item.name)}</span></button>`;
  };
  return `<div class="lr-mybooks">${[...diaries.map(d => card(d, "diary")), ...books.map(b => card(b, "book"))].join("") || `<p class="afti-empty">${L("AFTI.LECTERN.NoneCarried")}</p>`}</div>
    <div class="lr-myinks afti-row"><span class="afti-muted">${L("AFTI.LECTERN.Ink.label")}</span>${inks.map(i => `<i class="lr-ink-dot ${i.glow ? "glow" : ""} ${i.magic ? "magic" : ""}" style="--ink:${esc(i.color)}" data-tooltip="${esc(i.name)}"></i>`).join("")}</div>`;
}

function bindMyBooks(root, actor) {
  hydrateCovers(root);
  root.addEventListener("click", ev => {
    const b = ev.target.closest("[data-open]");
    if (!b) return;
    const item = actor.items.get(b.dataset.item);
    if (!item) return;
    if (b.dataset.open === "diary") openDiary(item);
    else readBook(bookItemOf(item), { actor });
  });
}

/* ------------------------------------------------------------------ */
/*  Pestaña de la ficha                                                */
/* ------------------------------------------------------------------ */

class DiaryTab {
  constructor(sheet) {
    this.sheet = sheet;
    this.actor = sheet.actor;
    this.el = document.createElement("div");
    this.el.className = "lr-tab afti-col";
    for (const type of ["change", "input", "submit", "keydown", "paste"]) this.el.addEventListener(type, ev => ev.stopPropagation());
  }

  get diary() {
    const list = diariesOf(this.actor);
    return list.find(d => d.id === this.diaryId) ?? list[0] ?? null;
  }

  async draw() {
    if (!this.started) { this.started = true; await ensureDiary(this.actor); }
    const diary = this.diary;
    if (diary?.id !== this.view?.pager?.item?.id || !this.view) {
      this.view?.destroy();
      this.view = null;
      if (diary) {
        const pager = new DiaryPager({ item: diary });
        this.view = new BookView({ source: { kind: "diary", cover: diaryOf(diary).cover }, actor: this.actor, pager, layout: "auto" });
        watchDiary(diary, this.view);
        this.view.el.addEventListener("paste", ev => pager.paste(ev));
        this.view.el.addEventListener("keydown", ev => { if (!ev.target.closest("[contenteditable=true], input, select") && pager.key(ev)) ev.preventDefault(); });
        this.view.el.tabIndex = -1;
        await this.view.load();
      }
    } else this.view.refresh();
    const list = diariesOf(this.actor);
    const head = document.createElement("div");
    head.className = "afti-row lr-tab-head";
    head.innerHTML = `${list.length > 1 ? `<select class="lr-which">${list.map(d => `<option value="${d.id}" ${d === diary ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select>` : `<strong class="afti-grow">${esc(diary?.name ?? "")}</strong>`}
      ${diary ? `<button type="button" class="afti-btn" data-tab="window"><i class="fa-solid fa-up-right-from-square"></i> ${L("AFTI.LECTERN.OpenWindow")}</button>` : ""}`;
    head.querySelector(".lr-which")?.addEventListener("change", ev => { this.diaryId = ev.target.value; this.draw(); });
    head.querySelector("[data-tab=window]")?.addEventListener("click", () => openDiary(this.diary));
    const book = document.createElement("div");
    book.className = "lr-tab-book";
    if (this.view) book.append(this.view.el);
    else book.innerHTML = `<p class="afti-empty">${L("AFTI.LECTERN.NoDiary")}</p>`;
    const mine = document.createElement("div");
    mine.className = "lr-tab-mine";
    mine.innerHTML = `<h3>${L("AFTI.LECTERN.Carried")}</h3>${myBooksHTML(this.actor)}`;
    bindMyBooks(mine, this.actor);
    this.el.replaceChildren(head, book, mine);
    requestAnimationFrame(() => this.view?.fit());
  }

  destroy() { this.view?.destroy(); this.view = null; }
}

export function patchCharacterSheet() {
  const Sheet = globalThis.dnd5e?.applications?.actor?.CharacterActorSheet;
  if (!Sheet?.TABS || !Sheet.PARTS || Sheet.TABS.some(t => t.tab === TAB)) return;
  const at = Sheet.TABS.findIndex(t => t.tab === "biography");
  Sheet.TABS.splice(at >= 0 ? at + 1 : Sheet.TABS.length, 0, { tab: TAB, label: "AFTI.LECTERN.Diary.Tab", icon: "fa-solid fa-feather-pointed" });
  Sheet.PARTS[TAB] = { container: { classes: ["tab-body"], id: "tabs" }, template: "modules/afti-core/templates/sheet-panel.hbs", scrollable: [""] };
  Hooks.on("renderCharacterActorSheet", (sheet, element) => {
    const root = element instanceof HTMLElement ? element : element[0];
    const section = root.querySelector(`section.tab[data-tab="${TAB}"]`);
    if (!section) return;
    if (!sheet.aftiDiary) {
      sheet.aftiDiary = new DiaryTab(sheet);
      sheet.aftiDiary.draw();
    }
    if (!section.contains(sheet.aftiDiary.el)) section.replaceChildren(sheet.aftiDiary.el);
    requestAnimationFrame(() => sheet.aftiDiary?.view?.fit());
  });
  Hooks.on("closeCharacterActorSheet", sheet => { sheet.aftiDiary?.destroy(); sheet.aftiDiary = null; });
  // Cambian sus libros o sus tintas: la lista de abajo y la barra del diario.
  const refresh = foundry.utils.debounce(actor => {
    for (const app of foundry.applications.instances.values()) {
      const tab = app.aftiDiary;
      if (tab && app.actor === actor) tab.draw();
      else if (app.view?.pager?.actor === actor) app.view.refresh();
    }
    for (const app of foundry.applications.instances.values()) if (app instanceof MyBooksApp && app.actor === actor) app.render();
  }, 100);
  for (const h of ["createItem", "deleteItem"]) Hooks.on(h, item => { if (item.parent && (isDiary(item) || bookItemOf(item) || item.flags?.[MODULE_ID]?.ink)) refresh(item.parent); });
  Hooks.on("updateItem", (item, changes) => { if (item.parent && "name" in changes && (isDiary(item) || bookItemOf(item))) refresh(item.parent); });
}

/* ------------------------------------------------------------------ */
/*  Mis libros (móvil, o sin la ficha de dnd5e)                        */
/* ------------------------------------------------------------------ */

export class MyBooksApp extends ApplicationV2 {
  constructor({ actor, ...options }) {
    super({ id: `afti-lectern-mine-${actor.id}`, ...options });
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "lectern-mine"],
    window: { icon: "fa-solid fa-book", resizable: true },
    position: { width: 520, height: "auto" }
  };

  get title() { return L("AFTI.LECTERN.MyBooks", { name: this.actor.name }); }

  static async open(actor) {
    if (!actor) return ui.notifications.warn(L("AFTI.LECTERN.SelectToken"));
    await ensureDiary(actor);
    const app = foundry.applications.instances.get(`afti-lectern-mine-${actor.id}`) ?? new this({ actor });
    return app.render({ force: true });
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = myBooksHTML(this.actor);
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    bindMyBooks(result, this.actor);
  }
}

/* ------------------------------------------------------------------ */
/*  Imágenes: «Pegar en mi diario»                                     */
/* ------------------------------------------------------------------ */

/** El diario donde van las imágenes: el que está abierto, o el primero del personaje. */
function targetDiary() {
  for (const app of [...foundry.applications.instances.values()].reverse()) {
    const pager = app instanceof ReaderApp ? app.view?.pager : null;
    if (pager?.editable && pager.item) return { pager };
  }
  const actor = AFTI.core.utils.targetActor();
  const item = diariesOf(actor).find(d => d.isOwner);
  return item ? { item } : null;
}

export async function pasteToDiary(src) {
  const t = targetDiary();
  if (!t) return ui.notifications.warn(L("AFTI.LECTERN.NoDiary"));
  if (t.pager) {
    await t.pager.addImage(src, t.pager.view?.visible().at(-1));
    return ui.notifications.info(L("AFTI.LECTERN.Diary.Pasted"));
  }
  // Sin el diario abierto: a la última página con algo escrito (o la primera).
  const d = diaryOf(t.item);
  const used = d.order.filter(id => d.pages[id]?.items?.length);
  const id = used.at(-1) ?? d.order[0];
  const pager = new DiaryPager({ item: t.item });
  await pager.addImage(src, d.order.indexOf(id));
  await pager.saveNow();
  ui.notifications.info(L("AFTI.LECTERN.Diary.Pasted"));
}

/** Botón con una pluma en la cabecera de las imágenes («Mostrar a los jugadores» incluido) para pegarlas en el diario. */
export function imageButton() {
  Hooks.on("renderImagePopout", app => {
    const header = app.window?.header;
    if (!header || header.querySelector(".afti-lectern-paste")) return;
    if (game.user.isGM && !AFTI.core.utils.targetActor()) return;
    const src = app.options?.src;
    if (!src || foundry.helpers.media.VideoHelper.hasVideoExtension(src)) return;
    const label = L("AFTI.LECTERN.Diary.PasteImage");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "header-control icon fa-solid fa-feather-pointed afti-lectern-paste";
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); pasteToDiary(src); });
    const before = header.querySelector('[data-action="toggleControls"], [data-action="close"]');
    if (before) before.before(button); else header.append(button);
  });
}

/** «Leer» en el menú de los objetos de la ficha. */
export function itemMenu() {
  Hooks.on("dnd5e.getItemContextOptions", (item, options) => {
    if (!isDiary(item) && !bookItemOf(item)) return;
    options.unshift({
      name: "AFTI.LECTERN.Read", icon: `<i class="fa-solid fa-book-open fa-fw"></i>`,
      callback: () => (isDiary(item) ? openDiary(item) : readBook(bookItemOf(item), { actor: item.parent }))
    });
  });
}
