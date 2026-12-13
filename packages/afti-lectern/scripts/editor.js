/**
 * GM: la biblioteca (todos los libros), y la tapa y los ajustes de cada uno. Los cambios se guardan al momento.
 */
import { MODULE_ID, L, esc, MATERIALS, DECOS, coverDefaults, bookOf, allBooks, createBook, makeBook, saveBook, giveBook, ensureSupplies, isBook } from "./books.js";
import { coverHTML, hydrateCovers } from "./cover.js";
import { optionsHTML, active as polyActive } from "./lang.js";
import { readBook } from "./reader.js";
import { createShelf, shelves, ShelfApp } from "./shelves.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const FP = () => foundry.applications.apps.FilePicker.implementation;

export const fonts = () => [...new Set([...Object.keys(CONFIG.fontDefinitions ?? {}), ...Object.keys(game.settings.get("core", "fonts") ?? {})])].sort();
const opts = (list, sel, prefix) => list.map(v => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${prefix ? L(`${prefix}.${v}`) : esc(v)}</option>`).join("");

/** Campos de la tapa (nombres cover.*). */
export function coverFields(c, { diary = false } = {}) {
  return `<fieldset class="afti-col afti-fieldset"><legend>${L("AFTI.LECTERN.Cover.label")}</legend>
    <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.title")}</span><input type="text" name="cover.title" value="${esc(c.title)}"></label>
    ${diary ? "" : `<label class="afti-field"><span>${L("AFTI.LECTERN.Cover.author")}</span><input type="text" name="cover.author" value="${esc(c.author)}"></label>`}
    <div class="afti-row lr-colors">
      <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.color")}</span><input type="color" name="cover.color" value="${esc(c.color)}"></label>
      <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.text")}</span><input type="color" name="cover.text" value="${esc(c.text)}"></label>
      <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.paper")}</span><input type="color" name="cover.paper" value="${esc(c.paper)}"></label>
    </div>
    <div class="afti-row">
      <label class="afti-field afti-grow"><span>${L("AFTI.LECTERN.Cover.material")}</span><select name="cover.material">${opts(MATERIALS, c.material, "AFTI.LECTERN.Material")}</select></label>
      <label class="afti-field afti-grow"><span>${L("AFTI.LECTERN.Cover.deco")}</span><select name="cover.deco">${opts(DECOS, c.deco, "AFTI.LECTERN.Deco")}</select></label>
    </div>
    <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.font")}</span><select name="cover.font">${opts(fonts(), c.font)}</select></label>
    <div class="afti-row">
      <label class="afti-field afti-grow"><span>${L("AFTI.LECTERN.Cover.img")}</span><input type="text" name="cover.img" value="${esc(c.img)}" placeholder="${L("AFTI.LECTERN.Cover.noImg")}"></label>
      <button type="button" class="afti-btn" data-pick="cover.img" data-type="image" aria-label="${L("AFTI.LECTERN.Browse")}"><i class="fa-solid fa-folder-open"></i></button>
    </div>
    <label class="afti-field"><span>${L("AFTI.LECTERN.Cover.imgFit")}</span><select name="cover.imgFit">${opts(["plate", "full"], c.imgFit, "AFTI.LECTERN.Fit")}</select></label>
  </fieldset>`;
}

/** Lee un formulario: { "cover.title": … } → { cover: { title: … } }. */
function readForm(form) {
  const out = {};
  for (const el of form.querySelectorAll("[name]")) {
    const v = el.type === "checkbox" ? el.checked : el.value;
    foundry.utils.setProperty(out, el.name, v);
  }
  return out;
}

function bindPickers(root, onPick) {
  for (const b of root.querySelectorAll("[data-pick]")) {
    b.addEventListener("click", () => {
      const input = root.querySelector(`[name="${b.dataset.pick}"]`);
      new (FP())({ type: b.dataset.type, current: input.value, callback: path => { input.value = path; onPick?.(input); input.dispatchEvent(new Event("change", { bubbles: true })); } }).render({ force: true });
    });
  }
}

/** Diálogo con la tapa (para los diarios de los jugadores). Devuelve la tapa nueva o null. */
export async function editCover(cover, { diary = false } = {}) {
  const c = { ...coverDefaults(), ...cover };
  return DialogV2.wait({
    window: { title: L("AFTI.LECTERN.Diary.Cover"), icon: "fa-solid fa-book" }, classes: ["afti-app", "lectern-cover-dialog"], rejectClose: false,
    position: { width: 560 },
    content: `<div class="lr-editor"><div class="lr-preview">${coverHTML(c)}</div><div class="afti-col afti-form">${coverFields(c, { diary })}</div></div>`,
    render: (ev, dialog) => {
      const root = dialog.element, form = root.querySelector("form") ?? root;
      const preview = () => { root.querySelector(".lr-preview").innerHTML = coverHTML({ ...c, ...readForm(form).cover }); };
      form.addEventListener("change", preview);
      form.addEventListener("input", preview);
      bindPickers(root, preview);
    },
    buttons: [{ action: "ok", label: L("AFTI.LECTERN.Save"), icon: "fa-solid fa-check", default: true, callback: (ev, b, dialog) => ({ ...c, ...readForm(dialog.element.querySelector("form") ?? dialog.element).cover }) },
      { action: "cancel", label: L("AFTI.CORE.Cancel") }]
  });
}

/* ------------------------------------------------------------------ */
/*  Un libro                                                           */
/* ------------------------------------------------------------------ */

export class BookEditor extends ApplicationV2 {
  constructor({ entry, ...options }) {
    super({ id: `afti-lectern-book-${entry.id}`, ...options });
    this.entry = entry;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "lectern-editor"],
    window: { icon: "fa-solid fa-book", resizable: true },
    position: { width: 720, height: "auto" },
    actions: {
      read: BookEditor.#onRead, pages: BookEditor.#onPages, give: BookEditor.#onGive
    }
  };

  get title() { return `${L("AFTI.LECTERN.Book")}: ${this.entry.name}`; }

  static edit(entry) {
    const app = foundry.applications.instances.get(`afti-lectern-book-${entry.id}`) ?? new this({ entry });
    return app.render({ force: true });
  }

  async _renderHTML() {
    const b = bookOf(this.entry), c = b.cover, pdf = b.source === "pdf";
    const root = document.createElement("form");
    root.className = "lr-editor";
    root.innerHTML = `<div class="lr-preview">${coverHTML(c, { pdf: pdf && b.pdfCover ? b.pdf : "" })}</div>
      <div class="afti-col afti-form">
        <fieldset class="afti-col afti-fieldset"><legend>${L("AFTI.LECTERN.Content")}</legend>
          <label class="afti-field"><span>${L("AFTI.LECTERN.Source.label")}</span><select name="source">${opts(["journal", "pdf"], b.source, "AFTI.LECTERN.Source")}</select></label>
          ${pdf ? `<div class="afti-row"><label class="afti-field afti-grow"><span>PDF</span><input type="text" name="pdf" value="${esc(b.pdf)}" placeholder="…/libro.pdf"></label>
            <button type="button" class="afti-btn" data-pick="pdf" data-type="any" aria-label="${L("AFTI.LECTERN.Browse")}"><i class="fa-solid fa-folder-open"></i></button></div>
            <label class="afti-row"><input type="checkbox" name="pdfCover" ${b.pdfCover ? "checked" : ""}> ${L("AFTI.LECTERN.PdfCover")}</label>
            <p class="afti-hint">${L("AFTI.LECTERN.PdfHint")}</p>`
          : `<p class="afti-hint">${L("AFTI.LECTERN.JournalHint")}</p>`}
          ${polyActive() ? `<label class="afti-field"><span>${L("AFTI.LECTERN.Lang.Book")}</span><select name="language">${optionsHTML(null, b.language)}</select></label>
            <p class="afti-hint">${L(pdf ? "AFTI.LECTERN.Lang.PdfHint" : "AFTI.LECTERN.Lang.BookHint")}</p>` : ""}
          <label class="afti-row"><input type="checkbox" name="glow" ${b.glow ? "checked" : ""}> ${L("AFTI.LECTERN.Glow")}</label>
          ${pdf ? "" : `<p class="afti-hint">${L("AFTI.LECTERN.GlowHint")}</p>`}
          <label class="afti-row"><input type="checkbox" name="magic" ${b.magic ? "checked" : ""}> ${L("AFTI.LECTERN.Magic")}</label>
          ${pdf ? "" : `<p class="afti-hint">${L("AFTI.LECTERN.MagicHint")}</p>`}
          <label class="afti-row"><input type="checkbox" name="takeable" ${b.takeable ? "checked" : ""}> ${L("AFTI.LECTERN.Takeable")}</label>
        </fieldset>
        ${coverFields(c)}
        <div class="afti-row lr-actions">
          <button type="button" class="afti-btn primary" data-action="read"><i class="fa-solid fa-book-open"></i> ${L("AFTI.LECTERN.Read")}</button>
          ${pdf ? "" : `<button type="button" class="afti-btn" data-action="pages"><i class="fa-solid fa-pen-to-square"></i> ${L("AFTI.LECTERN.EditPages")}</button>`}
          <button type="button" class="afti-btn" data-action="give"><i class="fa-solid fa-hand-holding"></i> ${L("AFTI.LECTERN.Give")}</button>
        </div>
      </div>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    hydrateCovers(result);
    const save = async ev => {
      const data = readForm(result);
      if (ev?.target?.name === "cover.title" && data.cover.title) await this.entry.update({ name: data.cover.title });
      await saveBook(this.entry, data);
      if (["source", "pdf", "pdfCover"].includes(ev?.target?.name)) this.render();
    };
    result.addEventListener("change", ev => { save(ev).catch(err => ui.notifications.error(err.message)); });
    result.addEventListener("input", () => {
      const data = readForm(result);
      const b = bookOf(this.entry);
      result.querySelector(".lr-preview").innerHTML = coverHTML({ ...b.cover, ...data.cover }, { pdf: data.source === "pdf" && data.pdfCover ? data.pdf : "" });
      hydrateCovers(result);
    });
    bindPickers(result);
  }

  static #onRead() { readBook(this.entry.uuid); }
  static #onPages() { this.entry.sheet.render({ force: true }); }
  static async #onGive() {
    const actor = await pickCharacter();
    if (actor) await giveBook(this.entry, actor);
  }
}

/** Elegir un personaje de jugador. */
export async function pickCharacter() {
  const list = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner).sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) { ui.notifications.warn(L("AFTI.LECTERN.NoCharacters")); return null; }
  const id = await DialogV2.wait({
    window: { title: L("AFTI.LECTERN.Give"), icon: "fa-solid fa-hand-holding" }, classes: ["afti-app"], rejectClose: false,
    content: `<select name="actor" class="afti-input-big">${list.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select>`,
    buttons: [{ action: "ok", label: L("AFTI.LECTERN.Give"), default: true, callback: (e, b, d) => d.element.querySelector("select").value }, { action: "cancel", label: L("AFTI.CORE.Cancel") }]
  });
  return id ? game.actors.get(id) : null;
}

/* ------------------------------------------------------------------ */
/*  La biblioteca                                                      */
/* ------------------------------------------------------------------ */

export function libraryHTML() {
  const books = allBooks();
  const cards = books.map(e => {
    const b = bookOf(e);
    const tags = [b.source === "pdf" ? "PDF" : "", b.language ? `<i class="fa-solid fa-language"></i>` : "", b.glow ? `<i class="fa-solid fa-moon"></i>` : "", b.magic ? `<i class="fa-solid fa-wand-sparkles"></i>` : "", b.takeable ? "" : `<i class="fa-solid fa-lock"></i>`].filter(Boolean).join(" ");
    return `<div class="lr-card" data-uuid="${e.uuid}">
      <button type="button" class="lr-thumb" data-lib="edit" data-tooltip="${L("AFTI.LECTERN.EditBook")}">${coverHTML(b.cover, { pdf: b.source === "pdf" && b.pdfCover ? b.pdf : "" })}</button>
      <div class="lr-card-name">${esc(e.name)}</div><div class="lr-card-tags afti-muted">${tags}</div>
      <div class="afti-row lr-card-btns">
        <button type="button" class="afti-btn" data-lib="read" data-tooltip="${L("AFTI.LECTERN.Read")}"><i class="fa-solid fa-book-open"></i></button>
        <button type="button" class="afti-btn" data-lib="give" data-tooltip="${L("AFTI.LECTERN.Give")}"><i class="fa-solid fa-hand-holding"></i></button>
      </div></div>`;
  }).join("");
  const list = canvas?.scene ? shelves() : [];
  const shelfRows = list.map(s => `<li class="afti-row"><i class="fa-solid fa-book-bookmark"></i><span class="afti-grow">${esc(s.name || s.parent.name)}</span>
    <span class="afti-muted">${L("AFTI.LECTERN.Shelf.Count", { n: (s.flags?.[MODULE_ID]?.books ?? []).length })}</span>
    <button type="button" class="afti-btn" data-lib="shelf" data-shelf="${s.uuid}"><i class="fa-solid fa-eye"></i></button></li>`).join("");
  return `<div class="afti-row lr-lib-top">
      <button type="button" class="afti-btn primary" data-lib="new"><i class="fa-solid fa-feather"></i> ${L("AFTI.LECTERN.NewBook")}</button>
      <button type="button" class="afti-btn" data-lib="newPdf"><i class="fa-solid fa-file-pdf"></i> ${L("AFTI.LECTERN.NewPdf")}</button>
      <button type="button" class="afti-btn" data-lib="newShelf" ${canvas?.scene ? "" : "disabled"}><i class="fa-solid fa-book-bookmark"></i> ${L("AFTI.LECTERN.Shelf.New")}</button>
      <button type="button" class="afti-btn" data-lib="supplies" data-tooltip="${L("AFTI.LECTERN.SuppliesHint")}"><i class="fa-solid fa-flask"></i> ${L("AFTI.LECTERN.Supplies")}</button>
    </div>
    <p class="afti-hint">${L("AFTI.LECTERN.LibraryHint")}</p>
    <div class="lr-library">${cards || `<p class="afti-empty">${L("AFTI.LECTERN.NoBooks")}</p>`}</div>
    <h3>${L("AFTI.LECTERN.Shelf.Here")}</h3>
    <ul class="afti-list">${shelfRows || `<li class="afti-empty">${L("AFTI.LECTERN.Shelf.None")}</li>`}</ul>`;
}

export function bindLibrary(root, redraw) {
  hydrateCovers(root);
  root.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-lib]");
    if (!b) return;
    const card = b.closest("[data-uuid]"), entry = card ? fromUuidSync(card.dataset.uuid) : null;
    try {
      switch (b.dataset.lib) {
        case "edit": return BookEditor.edit(entry);
        case "read": return readBook(entry.uuid);
        case "give": { const a = await pickCharacter(); if (a) await giveBook(entry, a); return; }
        case "new": { const e = await createBook(); BookEditor.edit(e); return redraw(); }
        case "newPdf": return pickPdf(redraw);
        case "newShelf": { const s = await createShelf(); if (s) ShelfApp.open(s); return redraw(); }
        case "shelf": return ShelfApp.open(fromUuidSync(b.dataset.shelf));
        case "supplies": return ensureSupplies({ open: true, all: true });
      }
    } catch (err) { console.error("AFTI | Lectern", err); ui.notifications.error(err.message); }
  });
  // Soltar un diario de Foundry: pasa a ser un libro.
  root.addEventListener("dragover", ev => ev.preventDefault());
  root.addEventListener("drop", async ev => {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    if (data?.type !== "JournalEntry") return;
    const entry = await fromUuid(data.uuid);
    if (entry && !isBook(entry)) { await makeBook(entry); redraw(); }
  });
}

function pickPdf(redraw) {
  new (FP())({
    type: "any", callback: async path => {
      if (!/\.pdf$/i.test(path)) return ui.notifications.warn(L("AFTI.LECTERN.Err.NotPdf"));
      const name = decodeURIComponent(path.split("/").pop().replace(/\.pdf$/i, "")).replace(/[_-]+/g, " ");
      const e = await createBook({ name, pdf: path, pdfCover: true });
      BookEditor.edit(e);
      redraw();
    }
  }).render({ force: true });
}

export class LibraryApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-lectern-library", classes: ["afti-app", "lectern-library"],
    window: { title: "AFTI.LECTERN.Library", icon: "fa-solid fa-book-bookmark", resizable: true },
    position: { width: 760, height: 700 }
  };

  static open() {
    const app = foundry.applications.instances.get("afti-lectern-library") ?? new this();
    return app.render({ force: true });
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col lr-lib";
    div.innerHTML = libraryHTML();
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    bindLibrary(result, () => this.render());
  }

  /** En W.Control. */
  static renderInto(element) {
    element.innerHTML = `<div class="afti-col lr-lib">${libraryHTML()}</div>`;
    bindLibrary(element.firstElementChild, () => LibraryApp.renderInto(element));
  }
}
