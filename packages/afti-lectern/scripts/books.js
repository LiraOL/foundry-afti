/**
 * Libros: un diario de Foundry (JournalEntry) con flags.afti-lectern.book. Su contenido son sus páginas de texto e imagen,
 * o un PDF. En la mochila, un libro es un objeto que apunta a ese diario; el diario de un personaje guarda sus páginas
 * en el propio objeto.
 */
export const MODULE_ID = "afti-lectern";
export const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
export const esc = s => AFTI.core.utils.escape(s);
export const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

export const MATERIALS = ["leather", "cloth", "wood", "metal", "paper"];
export const DECOS = ["none", "corners", "clasp", "both"];
export const BLACK = "#1d1a17";

/** Tapa por defecto, para libros y diarios. */
export function coverDefaults() {
  return {
    title: "", author: "", color: "#6b2f2a", material: "leather", img: "", imgFit: "plate",
    text: "#e8d39a", deco: "corners", paper: "#f3ead6", font: "Amiri"
  };
}

/** Datos de libro de un diario de Foundry, o null. */
export function bookOf(entry) {
  const f = entry?.flags?.[MODULE_ID]?.book;
  if (!f) return null;
  return {
    source: "journal", pdf: "", pdfCover: false, language: "", glow: false, magic: false, takeable: true,
    ...f, cover: { ...coverDefaults(), title: entry.name, ...(f.cover ?? {}) }
  };
}

export const isBook = entry => !!entry?.flags?.[MODULE_ID]?.book;
export const allBooks = () => game.journal.filter(isBook).sort((a, b) => a.name.localeCompare(b.name));

/* ------------------------------------------------------------------ */
/*  Objetos de la mochila                                              */
/* ------------------------------------------------------------------ */

/** Libro (diario de Foundry) al que apunta un objeto, o null. */
export const bookItemOf = item => item?.flags?.[MODULE_ID]?.book ?? null;
export const isDiary = item => !!item?.flags?.[MODULE_ID]?.diary;
/** Tinta de un objeto: { color, glow, magic }, o null. */
export function inkOf(item) {
  const f = item?.flags?.[MODULE_ID]?.ink;
  return f?.color ? { color: f.color, glow: !!f.glow, magic: !!f.magic } : null;
}

/** ¿Es la misma tinta? (color, que brille y que sea mágica) */
export const sameInk = (a, b) => !!a && !!b && a.color === b.color && !!a.glow === !!b.glow && !!a.magic === !!b.magic;

export const diariesOf = actor => (actor?.items ?? []).filter(isDiary);
export const booksOf = actor => (actor?.items ?? []).filter(i => bookItemOf(i));

/** Tintas que lleva: la negra siempre, y una de cada color de los frascos que tenga. */
export function inksOf(actor) {
  const out = [{ color: BLACK, glow: false, magic: false, name: L("AFTI.LECTERN.Ink.black") }];
  for (const item of actor?.items ?? []) {
    const ink = inkOf(item);
    if (ink && !out.some(i => sameInk(i, ink))) out.push({ ...ink, name: item.name });
  }
  return out;
}

/** Icono de la mochila para un libro: su imagen o uno de los de Foundry del color más parecido. */
export function iconFor(cover) {
  if (cover?.img) return cover.img;
  const c = foundry.utils.Color.from(cover?.color ?? "#6b2f2a");
  const [h, s] = c.hsv;
  if (s < 0.2) return "icons/sundries/books/book-black-grey.webp";
  const hue = h * 360;
  if (hue < 20 || hue >= 330) return "icons/sundries/books/book-red-exclamation.webp";
  if (hue < 50) return "icons/sundries/books/book-plain-orange.webp";
  if (hue < 170) return "icons/sundries/books/book-embossed-gold-green.webp";
  if (hue < 260) return "icons/sundries/books/book-embossed-blue.webp";
  return "icons/sundries/books/book-purple-detail.webp";
}

/** Datos para crear el objeto de un libro en la mochila. */
export function bookItemData(entry) {
  const b = bookOf(entry);
  return {
    name: b.cover.title || entry.name, type: "loot", img: iconFor(b.cover),
    system: { type: { value: "gear" }, weight: { value: 1, units: "lb" }, quantity: 1 },
    flags: { [MODULE_ID]: { book: entry.uuid } }
  };
}

/** Datos de un diario en blanco. */
export function diaryItemData(name, cover = {}) {
  const first = foundry.utils.randomID(), second = foundry.utils.randomID();
  return {
    name, type: "loot", img: "icons/sundries/books/book-backed-wood-tan.webp",
    system: { type: { value: "gear" }, weight: { value: 1, units: "lb" }, quantity: 1, price: { value: 10, denomination: "gp" } },
    flags: { [MODULE_ID]: { diary: {
      cover: { ...coverDefaults(), color: "#5a3d22", text: "#e2c88f", deco: "clasp", title: "", ...cover },
      order: [first, second], pages: { [first]: { items: [] }, [second]: { items: [] } }
    } } }
  };
}

/** Diario de un objeto, con valores por defecto. */
export function diaryOf(item) {
  const d = item?.flags?.[MODULE_ID]?.diary;
  if (!d) return null;
  const order = Array.isArray(d.order) && d.order.length ? d.order : Object.keys(d.pages ?? {});
  return { cover: { ...coverDefaults(), color: "#5a3d22", text: "#e2c88f", deco: "clasp", ...(d.cover ?? {}) }, order, pages: d.pages ?? {} };
}

/** El personaje con el que lee este usuario: el elegido, el del token seleccionado o el suyo. */
export function readerActor(preferred = null) {
  if (preferred) return preferred;
  return AFTI.core.utils.targetActor() ?? null;
}

/** Token del personaje en la escena que se ve: el seleccionado si es suyo. */
export function tokenOf(actor) {
  if (!actor || !canvas?.ready) return null;
  const own = canvas.tokens.controlled.find(t => t.actor === actor);
  return own ?? actor.getActiveTokens(true)[0] ?? null;
}

/* ------------------------------------------------------------------ */
/*  Contenido                                                          */
/* ------------------------------------------------------------------ */

/** Páginas del libro en HTML: cada página de Foundry empieza en una hoja nueva. Sin secretos. */
export async function journalHTML(entry) {
  const pages = entry.pages.contents.filter(p => ["text", "image"].includes(p.type)).sort((a, b) => a.sort - b.sort);
  const TE = foundry.applications.ux.TextEditor.implementation;
  const out = [];
  for (const page of pages) {
    const head = page.title?.show ? `<h${page.title.level ?? 1} class="lr-title">${esc(page.name)}</h${page.title.level ?? 1}>` : "";
    if (page.type === "image") {
      if (!page.src) continue;
      out.push(`<section class="lr-chapter lr-image">${head}<figure><img src="${esc(page.src)}" alt="">${page.image?.caption ? `<figcaption>${esc(page.image.caption)}</figcaption>` : ""}</figure></section>`);
      continue;
    }
    const html = await TE.enrichHTML(page.text?.content ?? "", { secrets: false, relativeTo: page });
    out.push(`<section class="lr-chapter">${head}${html}</section>`);
  }
  return out.join("");
}

/** Lo que hace falta para leer un libro: { book, html } o { book, pdf }. Si este cliente no lo tiene, se lo pide al GM. */
export async function contentOf(uuid) {
  const entry = fromUuidSync(uuid);
  if (entry?.pages?.size || bookOf(entry)?.source === "pdf") {
    const book = bookOf(entry);
    if (book.source === "pdf") return { book, name: entry.name };
    return { book, name: entry.name, html: await journalHTML(entry) };
  }
  if (game.user.isGM) throw new Error(L("AFTI.LECTERN.Err.Gone"));
  return AFTI.core.askGM(`${MODULE_ID}.content`, { uuid });
}

/** GM: el contenido de un libro para quien puede leerlo (lo lleva o está junto a una estantería que lo tiene). */
export async function gmContent({ uuid }) {
  const entry = await fromUuid(uuid);
  const book = bookOf(entry);
  if (!book) throw new Error(L("AFTI.LECTERN.Err.Gone"));
  return book.source === "pdf" ? { book, name: entry.name } : { book, name: entry.name, html: await journalHTML(entry) };
}

/** Tapa de un libro sin abrirlo (para las estanterías). */
export function coverOf(uuid) {
  const entry = fromUuidSync(uuid);
  return entry ? bookOf(entry)?.cover ?? null : null;
}

/* ------------------------------------------------------------------ */
/*  Crear y dar                                                        */
/* ------------------------------------------------------------------ */

async function folder() {
  const name = "Lectern";
  return game.folders.find(f => f.type === "JournalEntry" && f.name === name)
    ?? Folder.implementation.create({ name, type: "JournalEntry", color: "#6b2f2a" });
}

/** GM: libro nuevo, para escribir en Foundry o a partir de un PDF. */
export async function createBook({ name, pdf = "", pdfCover = false, cover = {} } = {}) {
  const title = name || L("AFTI.LECTERN.NewBookName");
  const f = await folder();
  const data = {
    name: title, folder: f.id, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { book: { source: pdf ? "pdf" : "journal", pdf, pdfCover, language: "", glow: false, magic: false, takeable: true, cover: { ...coverDefaults(), title, ...cover } } } }
  };
  if (!pdf) data.pages = [{ name: L("AFTI.LECTERN.FirstPage"), type: "text", title: { show: false, level: 1 }, text: { content: `<p>${L("AFTI.LECTERN.FirstPageText")}</p>` } }];
  return JournalEntry.implementation.create(data, stamp());
}

/** GM: un diario de Foundry que ya existe pasa a ser un libro. */
export async function makeBook(entry) {
  if (isBook(entry)) return entry;
  return entry.update({ [`flags.${MODULE_ID}.book`]: { source: "journal", cover: { ...coverDefaults(), title: entry.name } } }, stamp());
}

export async function saveBook(entry, changes) {
  const current = entry.flags[MODULE_ID].book;
  const next = foundry.utils.mergeObject(foundry.utils.deepClone(current), changes, { inplace: false });
  await entry.update({ [`flags.${MODULE_ID}.book`]: next }, stamp());
  // Los ejemplares que ya están en las mochilas cambian de nombre e icono con la tapa.
  if (changes.cover) {
    const data = bookItemData(entry);
    for (const actor of game.actors) {
      const items = actor.items.filter(i => bookItemOf(i) === entry.uuid && (i.name !== data.name || i.img !== data.img));
      if (items.length) await actor.updateEmbeddedDocuments("Item", items.map(i => ({ _id: i.id, name: data.name, img: data.img })), stamp());
    }
  }
}

/** GM: da un ejemplar del libro a un personaje. */
export async function giveBook(entry, actor) {
  const [item] = await actor.createEmbeddedDocuments("Item", [bookItemData(entry)], stamp());
  ui.notifications.info(L("AFTI.LECTERN.Given", { book: item.name, name: actor.name }));
  return item;
}

/** Tintas y diario en blanco listos para poner en las tiendas: [id, color, brilla, precio, mágica]. */
export const INKS = [
  ["red", "#a3262a", false, 10], ["blue", "#1f4e9c", false, 10], ["green", "#2f7a3b", false, 10], ["purple", "#6a2c8c", false, 15],
  ["gold", "#b8892d", false, 25], ["silver", "#8c9aa6", false, 25], ["white", "#f4f1e8", false, 15], ["glow", "#7ff0ff", true, 50],
  ["magic", "#6d4fc2", false, 100, true]
];

/** El compendio del mundo con las tintas y el diario en blanco. */
export const suppliesPack = () => AFTI.core.utils.worldPack({ name: "afti-lectern", label: L("AFTI.LECTERN.Pack"), type: "Item" });

/** Tintas y diario en blanco, cada uno con su marca (flags.afti-lectern.supply) para saber cuál es. */
function suppliesData() {
  const items = INKS.map(([id, color, glow, price, magic = false]) => ({
    name: L(`AFTI.LECTERN.Ink.${id}`), type: "loot",
    img: magic ? "icons/consumables/potions/bottle-bulb-corked-purple.webp" : glow ? "icons/tools/scribal/ink-quill-pink.webp" : "icons/tools/scribal/ink-quill-red.webp",
    system: { type: { value: "gear" }, price: { value: price, denomination: "gp" }, weight: { value: 0.1, units: "lb" }, quantity: 1,
      description: { value: `<p>${L(magic ? "AFTI.LECTERN.Ink.MagicText" : glow ? "AFTI.LECTERN.Ink.GlowText" : "AFTI.LECTERN.Ink.Text")}</p>` } },
    flags: { [MODULE_ID]: { ink: { color, glow, magic }, supply: id } }
  }));
  const blank = diaryItemData(L("AFTI.LECTERN.BlankDiary"));
  items.push({ ...blank, system: { ...blank.system, description: { value: `<p>${L("AFTI.LECTERN.BlankDiaryText")}</p>` } },
    flags: { [MODULE_ID]: { ...blank.flags[MODULE_ID], supply: "diary" } } });
  return items;
}

/**
 * GM: pone en el compendio las tintas y el diario que falten. Al cargar el mundo solo añade lo que no había creado
 * nunca (lo que el GM borra no vuelve); con el botón de la biblioteca, todo lo que no esté.
 */
export async function ensureSupplies({ open = false, all = false } = {}) {
  if (!game.user.isGM) return null;
  const pack = await suppliesPack();
  if (!pack) return null;
  const made = new Set(game.settings.get(MODULE_ID, "supplies") ?? []);
  const have = all ? new Set((await pack.getIndex({ fields: [`flags.${MODULE_ID}.supply`] })).map(i => i.flags?.[MODULE_ID]?.supply)) : made;
  const missing = suppliesData().filter(i => !have.has(i.flags[MODULE_ID].supply));
  if (missing.length) {
    await Item.implementation.createDocuments(missing, { pack: pack.collection });
    await game.settings.set(MODULE_ID, "supplies", [...new Set([...made, ...missing.map(i => i.flags[MODULE_ID].supply)])]);
    if (all) ui.notifications.info(L("AFTI.LECTERN.SuppliesDone", { n: missing.length }));
  }
  if (open) pack.render(true);
  return pack;
}
