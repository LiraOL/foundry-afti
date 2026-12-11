/**
 * Ventana para leer un libro, un diario o las páginas que alguien enseña.
 */
import { MODULE_ID, L, contentOf, diaryOf, isDiary, readerActor } from "./books.js";
import { BookView } from "./view.js";
import { DiaryPager } from "./diary.js";
import { infoPDF } from "./pdf.js";

const { ApplicationV2 } = foundry.applications.api;
const safe = s => String(s).replace(/[^A-Za-z0-9_-]/g, "-");

export class ReaderApp extends ApplicationV2 {
  constructor({ key, title, make, ...options }) {
    super({ id: `afti-lectern-${safe(key)}`, ...options });
    this.make = make;
    this.bookTitle = title;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "lectern-reader"],
    window: { icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 1000, height: 740 }
  };

  get title() { return this.bookTitle || L("AFTI.LECTERN.Title"); }

  async _renderHTML() {
    if (!this.view) {
      this.view = await this.make();
      this.view.el.addEventListener("keydown", ev => this.#key(ev));
      this.view.el.addEventListener("paste", ev => this.view.pager?.paste?.(ev));
      this.view.el.tabIndex = -1;
    }
    return this.view.el;
  }

  _replaceHTML(result, content) {
    if (!content.contains(result)) content.replaceChildren(result);
    requestAnimationFrame(() => { this.view.fit(); this.view.el.focus({ preventScroll: true }); });
  }

  _onPosition(position) { super._onPosition?.(position); this.view?.fit(); }

  #key(ev) {
    if (ev.target.closest("input, select, textarea, [contenteditable=true]")) return;
    if (ev.key === "ArrowRight" || ev.key === "PageDown") { ev.preventDefault(); this.view.flip(1); }
    else if (ev.key === "ArrowLeft" || ev.key === "PageUp") { ev.preventDefault(); this.view.flip(-1); }
    else if (this.view.pager?.key?.(ev)) ev.preventDefault();
  }

  _onClose(options) {
    super._onClose(options);
    this.view?.pager?.saveNow?.();
    this.view?.destroy();
    this.view = null;
  }

  /** La misma ventana si ya está abierta. */
  static show(key, title, make) {
    const id = `afti-lectern-${safe(key)}`;
    const open = foundry.applications.instances.get(id);
    if (open) { open.bringToFront?.(); open.maximize?.(); return open; }
    const app = new this({ key, title, make });
    app.render({ force: true });
    return app;
  }
}

/** Abre un libro para leerlo con un personaje (por defecto, el de este usuario). */
export async function readBook(uuid, { actor = null } = {}) {
  const who = readerActor(actor);
  let content;
  try { content = await contentOf(uuid); }
  catch (err) { return ui.notifications.warn(err.message); }
  const { book } = content;
  return ReaderApp.show(`${uuid}-${who?.id ?? "gm"}`, book.cover.title || content.name, async () => {
    if (book.source === "pdf") {
      if (!book.pdf) throw new Error(L("AFTI.LECTERN.Err.NoPdf"));
      const { count } = await infoPDF(book.pdf);
      return new BookView({ source: { kind: "pdf", book, count }, actor: who }).load();
    }
    return new BookView({ source: { kind: "journal", book, html: content.html, salt: uuid }, actor: who }).load();
  });
}

/** Abre un diario. Quien lo lleva puede escribir en él. */
export function openDiary(item, { open = true } = {}) {
  if (!isDiary(item)) return null;
  return ReaderApp.show(`diary-${item.uuid}`, item.name, async () => {
    const pager = new DiaryPager({ item });
    const view = new BookView({ source: { kind: "diary", cover: diaryOf(item).cover }, actor: item.parent, pager, open });
    watchDiary(item, view);
    return view.load();
  });
}

/** Páginas del diario de otro jugador, para leerlas. */
export function showShared(data) {
  const pager = new DiaryPager({ data, editable: false, actor: readerActor() });
  return ReaderApp.show(`shown-${foundry.utils.randomID()}`, L("AFTI.LECTERN.Diary.ShownBy", { name: data.from }),
    () => new BookView({ source: { kind: "diary", cover: data.cover }, actor: readerActor(), pager, open: true }).load());
}

/** El diario cambia en otro sitio (otra ventana, la ficha o el GM): se vuelve a leer. */
export function watchDiary(item, view) {
  const id = Hooks.on("updateItem", (doc, changes, options, userId) => {
    if (doc !== item || !foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.diary`)) return;
    if (userId === game.user.id && options?.aftiPager === view.pager.uid) return;      // lo ha guardado esta misma vista
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.diary.cover`)) view.source.cover = diaryOf(item).cover;
    view.pager.reload(view);
  });
  view.cleanup.push(() => Hooks.off("updateItem", id));
}
