/**
 * Lectern: libros que se leen como libros de verdad, estanterías en el mapa y el diario de cada personaje.
 */
import { MODULE_ID, L, isBook, bookOf, bookItemOf, createBook, makeBook, giveBook, ensureSupplies, gmContent } from "./books.js";
import { readBook, openDiary, showShared } from "./reader.js";
import { LibraryApp, BookEditor } from "./editor.js";
import { defineShelf, drawShelves, drawShelvesSoon, checkShelves, clearShelves, refreshShelves, gmTake, gmPut, gmCovers, canRead, createShelf, shelves, ShelfApp, mobileNearby, TYPE as SHELF } from "./shelves.js";
import { patchCharacterSheet, MyBooksApp, imageButton, itemMenu, pasteToDiary, ensureDiary } from "./sheet.js";
import { gmImage } from "./diary.js";
import { readingLight } from "./light.js";
import { seesMagic, onUseActivity as magicCast } from "./magic.js";

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, { name: `AFTI.LECTERN.Settings.${key}.name`, hint: `AFTI.LECTERN.Settings.${key}.hint`, ...data });
  reg("needLight", { scope: "world", config: true, type: Boolean, default: true });
  reg("startDiary", { scope: "world", config: true, type: Boolean, default: true });
  reg("animate", { scope: "client", config: true, type: Boolean, default: true });
  game.settings.register(MODULE_ID, "supplies", { scope: "world", config: false, type: Array, default: [] });     // lo que ya se puso en el compendio
}

Hooks.once("init", () => {
  registerSettings();
  defineShelf();
  const api = {
    /** Leer un libro (uuid del diario de Foundry) con un personaje. */
    read: readBook, openDiary, pasteToDiary, ensureDiary, readingLight, seesMagic,
    library: () => LibraryApp.open(), editBook: entry => BookEditor.edit(entry),
    createBook, makeBook, giveBook, ensureSupplies, isBook, bookOf,
    shelves, createShelf, openShelf: shelf => ShelfApp.open(shelf),
    myBooks: actor => MyBooksApp.open(actor ?? AFTI.core.utils.targetActor())
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "lectern", name: "Lectern", category: "rol", api });
  AFTI.core.registerQuery(`${MODULE_ID}.content`, (data, { user }) => {
    if (!canRead(data?.uuid, user)) throw new Error(L("AFTI.LECTERN.Err.CantRead"));
    return gmContent(data);
  });
  AFTI.core.registerQuery(`${MODULE_ID}.covers`, data => gmCovers(data));
  AFTI.core.registerQuery(`${MODULE_ID}.take`, (data, { user }) => AFTI.core.gmQueue(() => gmTake(data, user)));
  AFTI.core.registerQuery(`${MODULE_ID}.put`, (data, { user }) => AFTI.core.gmQueue(() => gmPut(data, user)));
  AFTI.core.registerQuery(`${MODULE_ID}.image`, data => gmImage(data));
  AFTI.core.mobile.tile(MODULE_ID, {
    icon: "fa-solid fa-feather-pointed", label: "AFTI.LECTERN.MyBooksShort", order: 40,
    test: () => !!AFTI.core.utils.targetActor(), run: () => MyBooksApp.open(AFTI.core.utils.targetActor())
  });
});

Hooks.once("setup", () => {
  patchCharacterSheet();
  AFTI.core.on(`${MODULE_ID}.show`, data => { if (data?.to?.includes(game.user.id)) showShared(data); });
  AFTI.core.ui.register({
    id: "lectern", module: MODULE_ID, label: "AFTI.LECTERN.Library", icon: "fa-solid fa-book-bookmark", order: 70,
    refreshOn: ["afti.lectern.changed"], render(element) { LibraryApp.renderInto(element); }
  });
});

Hooks.once("ready", () => {
  AFTI.core.mobile.nearby(MODULE_ID, mobileNearby);
  imageButton();
  itemMenu();
  // Al activar Lectern, el compendio de tintas y diarios (y lo nuevo de cada versión).
  if (game.user.isActiveGM) ensureSupplies().catch(err => console.warn("AFTI | Lectern | compendio", err));
});

/* ------------------------------------------------------------------ */
/*  Estanterías en el mapa                                             */
/* ------------------------------------------------------------------ */

Hooks.on("canvasReady", () => drawShelves());
Hooks.on("canvasTearDown", () => clearShelves());
for (const h of ["createRegion", "updateRegion", "deleteRegion", "createRegionBehavior", "deleteRegionBehavior"]) Hooks.on(h, () => drawShelvesSoon());
Hooks.on("updateRegionBehavior", behavior => {
  if (behavior.type !== SHELF) return;
  drawShelvesSoon();
  refreshShelves(behavior);
  Hooks.callAll("afti.lectern.changed");
});
// Alguien coge o deja un libro: la lista «dejar aquí» de la estantería cambia.
const refreshSoon = foundry.utils.debounce(() => refreshShelves(), 100);
for (const h of ["createItem", "deleteItem"]) Hooks.on(h, item => { if (item.parent && bookItemOf(item)) refreshSoon(); });
// Un jugador descubre la zona de una estantería: aparece su marcador.
Hooks.on("sightRefresh", () => { if (!game.user.isGM && shelves().length) checkShelves(); });

/* ------------------------------------------------------------------ */
/*  Libros                                                             */
/* ------------------------------------------------------------------ */

Hooks.on("updateJournalEntry", (entry, changes) => {
  if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) && !("name" in changes)) return;
  refreshShelves();
  for (const app of foundry.applications.instances.values()) if (app instanceof LibraryApp) app.render();
  Hooks.callAll("afti.lectern.changed");
});
for (const h of ["createJournalEntry", "deleteJournalEntry"]) Hooks.on(h, entry => {
  if (!isBook(entry)) return;
  for (const app of foundry.applications.instances.values()) if (app instanceof LibraryApp) app.render();
  Hooks.callAll("afti.lectern.changed");
});

// Botón «Biblioteca» en la barra de diarios, y opciones en cada diario.
Hooks.on("renderJournalDirectory", (app, element) => {
  if (!game.user.isGM) return;
  const root = element instanceof HTMLElement ? element : element[0];
  const actions = root.querySelector(".header-actions");
  if (!actions || actions.querySelector(".afti-lectern-lib")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "afti-lectern-lib";
  b.innerHTML = `<i class="fa-solid fa-book-bookmark"></i> ${L("AFTI.LECTERN.Library")}`;
  b.addEventListener("click", () => LibraryApp.open());
  actions.append(b);
});

Hooks.on("getJournalEntryContextOptions", (app, options) => {
  const entryOf = li => game.journal.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push(
    { label: "AFTI.LECTERN.MakeBook", icon: "fa-solid fa-book", visible: li => game.user.isGM && !isBook(entryOf(li)), onClick: (ev, li) => makeBook(entryOf(li)).then(e => BookEditor.edit(e)) },
    { label: "AFTI.LECTERN.EditBook", icon: "fa-solid fa-book", visible: li => game.user.isGM && isBook(entryOf(li)), onClick: (ev, li) => BookEditor.edit(entryOf(li)) },
    { label: "AFTI.LECTERN.ReadAsBook", icon: "fa-solid fa-book-open", visible: li => isBook(entryOf(li)), onClick: (ev, li) => readBook(entryOf(li).uuid) }
  );
});

Hooks.on("getHeaderControlsJournalEntrySheet", (app, controls) => {
  const entry = app.document;
  if (!game.user.isGM || !entry) return;
  if (isBook(entry)) {
    controls.push({ icon: "fa-solid fa-book", label: "AFTI.LECTERN.EditBook", action: "aftiLecternEdit", onClick: () => BookEditor.edit(entry) });
    controls.push({ icon: "fa-solid fa-book-open", label: "AFTI.LECTERN.ReadAsBook", action: "aftiLecternRead", onClick: () => readBook(entry.uuid) });
  } else controls.push({ icon: "fa-solid fa-book", label: "AFTI.LECTERN.MakeBook", action: "aftiLecternMake", onClick: () => makeBook(entry).then(e => BookEditor.edit(e)) });
});

// Detectar magia y similares: un efecto para leer la tinta mágica mientras dure.
Hooks.on("dnd5e.postUseActivity", activity => { magicCast(activity).catch(err => console.warn("AFTI | Lectern", err)); });

// Tinta que brilla en la oscuridad y tinta mágica, en el editor de texto de los diarios.
Hooks.on("getProseMirrorMenuDropDowns", (menu, items) => {
  if (!items?.format || !menu.schema?.marks?.span) return;
  items.format.entries.push({
    action: "afti-lectern", title: "Lectern",
    children: [{
      action: "afti-glow", title: L("AFTI.LECTERN.GlowInk"), mark: menu.schema.marks.span, attrs: { class: "afti-glow" },
      cmd: ProseMirror.commands.toggleMark(menu.schema.marks.span, { _preserve: { class: "afti-glow" } })
    }, {
      action: "afti-magic", title: L("AFTI.LECTERN.MagicInk"), mark: menu.schema.marks.span, attrs: { class: "afti-magic" },
      cmd: ProseMirror.commands.toggleMark(menu.schema.marks.span, { _preserve: { class: "afti-magic" } })
    }]
  });
});
