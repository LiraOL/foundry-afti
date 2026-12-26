/**
 * Objetos misteriosos: los jugadores ven otro nombre, otro texto y, si se quiere, otra imagen. Al usarlos se descubre qué son.
 * Se apoya en los objetos sin identificar de D&D 5e, que ya esconden lo demás en la ficha (texto, precio, efectos…).
 * Lo que falta va en flags.afti-loot.mystery: {when, img}  → cuándo se revela y la imagen de verdad.
 */
import { MODULE_ID, ITEM_TYPES } from "./api.js";

const { DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const KEY = `flags.${MODULE_ID}.mystery`;
export const WHEN = ["use", "equip", "gm"];

const flag = item => item?.flags?.[MODULE_ID]?.mystery;
/** ¿Es misterioso todavía? Vale con un documento o con sus datos. */
export const isMystery = item => !!flag(item) && item.system?.identified === false;
export const canHide = item => ITEM_TYPES.includes(item?.type) && "identified" in (item.system ?? {});
const forPlayers = item => !!item.actor?.hasPlayerOwner;
const realName = item => AFTI.core.utils.realItemName(item);

/* ------------------------------------------------------------------ */
/*  Preparar (GM)                                                      */
/* ------------------------------------------------------------------ */

const KINDS = {
  potion: ["potion", "icons/consumables/potions/bottle-corked-empty.webp"], poison: ["potion", "icons/consumables/potions/bottle-corked-empty.webp"],
  scroll: ["scroll", "icons/sundries/scrolls/scroll-rolled-brown.webp"], ring: ["ring"], wand: ["wand"], rod: ["wand"],
  light: ["armor"], medium: ["armor"], heavy: ["armor"], shield: ["armor"]
};
const kindOf = item => KINDS[item.system?.type?.value] ?? [item.type === "weapon" ? "weapon" : "other"];
const toText = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? "").replace(/<\/p>|<br\s*\/?>/gi, "\n"); return d.textContent.trim(); };
const toHTML = text => text.split(/\n+/).map(s => s.trim()).filter(Boolean).map(s => `<p>${AFTI.core.utils.escape(s)}</p>`).join("");

/**
 * Cambios que convierten un objeto en misterioso (documento o datos).
 * @param {{name?: string, description?: string, img?: string, when?: "use"|"equip"|"gm"}} o   description: texto sin formato
 */
export function hideChanges(item, { name, description, img, when = "use" } = {}) {
  const [kind] = kindOf(item), before = item.system?.unidentified ?? {};
  const was = isMystery(item) ? flag(item) : null, shown = img || item.img;
  return {
    "system.identified": false,
    "system.unidentified.name": name?.trim() || L(`AFTI.LOOT.Mystery.Name.${kind}`),
    // Si el GM le había dado formato al texto y no lo ha tocado, se queda como estaba.
    "system.unidentified.description": description === undefined || description.trim() === toText(before.description) ? before.description ?? "" : toHTML(description),
    img: shown,
    [KEY]: { when: WHEN.includes(when) ? when : "use", img: was?.img ?? item.img }
  };
}

/** Ventana para prepararlo. Devuelve los datos elegidos, "reveal" o null. */
async function ask(item) {
  const esc = AFTI.core.utils.escape, set = isMystery(item), [kind, plainImg] = kindOf(item), un = item.system.unidentified ?? {};
  const when = flag(item)?.when ?? (item.type === "equipment" ? "equip" : "use");
  const choice = await DialogV2.wait({
    window: { title: L("AFTI.LOOT.Mystery.Title"), icon: "fa-solid fa-question" }, classes: ["afti-app", "afti-form", "afti-mystery"], rejectClose: false, position: { width: 460 },
    content: `<p class="afti-mystery-real"><img src="${esc(set ? flag(item).img : item.img)}" alt=""><span>${L("AFTI.LOOT.Mystery.Really", { name: `<strong>${esc(realName(item))}</strong>` })}</span></p>
      <label class="afti-col">${L("AFTI.LOOT.Mystery.ShownName")}<input type="text" name="name" maxlength="120" value="${esc((set && un.name) || L(`AFTI.LOOT.Mystery.Name.${kind}`))}"></label>
      <label class="afti-col">${L("AFTI.LOOT.Mystery.ShownText")}<textarea name="description" rows="3" placeholder="${L("AFTI.LOOT.Mystery.TextHint")}">${esc(toText(un.description))}</textarea></label>
      <label class="afti-col">${L("AFTI.LOOT.Mystery.ShownImg")}<file-picker name="img" type="image" value="${esc(set ? item.img : plainImg ?? item.img)}"></file-picker></label>
      <label class="afti-col">${L("AFTI.LOOT.Mystery.When")}<select name="when">${WHEN.map(w => `<option value="${w}" ${w === when ? "selected" : ""}>${L(`AFTI.LOOT.Mystery.Reveals.${w}`)}</option>`).join("")}</select></label>`,
    buttons: [
      { action: "save", label: L("AFTI.LOOT.Mystery.Save"), icon: "fa-solid fa-check", default: true, callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object },
      ...(set ? [{ action: "reveal", label: L("AFTI.LOOT.Mystery.Reveal"), icon: "fa-solid fa-eye" }] : []),
      { action: "cancel", label: L("AFTI.CORE.Cancel") }
    ]
  });
  return choice && choice !== "cancel" ? choice : null;
}

/**
 * GM: ventana de un objeto. Uno de un compendio cerrado se copia antes al mundo.
 * @returns {Promise<Item|null>} el objeto preparado (la copia, si la hubo)
 */
export async function edit(item) {
  if (!game.user.isGM || !canHide(item)) return null;
  const choice = await ask(item);
  if (!choice) return null;
  if (choice === "reveal") { await reveal(item); return item; }
  if (item.pack && game.packs.get(item.pack)?.locked) {
    const copy = await Item.implementation.create(game.items.fromCompendium(item), stamp());
    ui.notifications.info(L("AFTI.LOOT.Mystery.Copied", { name: realName(item) }));
    item = copy;
  }
  await item.update(hideChanges(item, choice), stamp());
  return item;
}

/** GM: lo mismo con los datos de un objeto que aún no es un documento (los de un cofre). Devuelve los datos nuevos o null. */
export async function editData(data) {
  const choice = canHide(data) && await ask(data);
  if (!choice) return null;
  const out = foundry.utils.deepClone(data);
  for (const [k, v] of Object.entries(choice === "reveal" ? { "system.identified": true, img: flag(data).img || data.img } : hideChanges(data, choice))) foundry.utils.setProperty(out, k, v);
  if (choice === "reveal") delete out.flags[MODULE_ID].mystery;
  return out;
}

/* ------------------------------------------------------------------ */
/*  Revelar                                                            */
/* ------------------------------------------------------------------ */

/** Cuenta en el chat qué era. Con texto, si no va a salir detrás la tarjeta del objeto. */
async function tell(item, shown, { text = true } = {}) {
  const esc = AFTI.core.utils.escape, name = item.name;
  const html = text && item.system.description?.value
    ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description.value, { relativeTo: item, secrets: false, rollData: item.getRollData() }) : "";
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: item.actor }),
    content: `<div class="afti-mystery-msg"><header><img src="${esc(item.img)}" alt=""><span>${L(shown === name ? "AFTI.LOOT.Mystery.Told" : "AFTI.LOOT.Mystery.ToldWas", { shown: esc(shown), name: `<strong>${esc(name)}</strong>` })}</span></header>${html}</div>`
  });
}

/** Deja de ser misterioso: vuelven su nombre, su texto y su imagen. Si lo lleva un jugador, sale en el chat. */
export async function reveal(item, options = {}) {
  if (!isMystery(item) || !item.isOwner) return null;
  const shown = item.name, img = flag(item).img || item.img;
  await item.update({ "system.identified": true, img, [KEY]: new foundry.data.operators.ForcedDeletion() }, { ...stamp(), aftiReveal: true });
  Hooks.callAll("afti.loot.revealed", item, shown);
  return forPlayers(item) ? await tell(item, shown, options) : true;
}

/* ------------------------------------------------------------------ */
/*  Al usarlo                                                          */
/* ------------------------------------------------------------------ */

const passing = new Set();       // objetos que el GM está usando sin revelarlos
const revealsOnUse = item => isMystery(item) && flag(item).when !== "gm" && forPlayers(item);

/** Antes de usarlo: ¿seguro? Devuelve "reveal", "keep" (solo el GM) o null. */
async function confirmUse(item) {
  const gm = game.user.isGM;
  return DialogV2.wait({
    window: { title: item.name, icon: "fa-solid fa-question" }, classes: ["afti-app"], rejectClose: false, position: { width: 400 },
    content: `<p>${L(gm ? "AFTI.LOOT.Mystery.GMUse" : "AFTI.LOOT.Mystery.Use", { shown: AFTI.core.utils.escape(item.name), name: AFTI.core.utils.escape(realName(item)) })}</p>`,
    buttons: [
      { action: "reveal", label: L(gm ? "AFTI.LOOT.Mystery.UseReveal" : "AFTI.LOOT.Mystery.UseIt"), icon: "fa-solid fa-hand-sparkles", default: true },
      ...(gm ? [{ action: "keep", label: L("AFTI.LOOT.Mystery.UseKeep"), icon: "fa-solid fa-question" }] : []),
      { action: "cancel", label: L("AFTI.CORE.Cancel") }
    ]
  }).then(c => (c === "cancel" ? null : c ?? null));
}

/** Pregunta, revela y sigue con el uso de verdad. Un objeto que no hace nada al usarlo (un anillo) solo se revela. */
async function tryOut(item, go) {
  const choice = await confirmUse(item);
  if (!choice) return;
  if (choice === "keep") {
    passing.add(item.id);
    try { return await go(false); } finally { passing.delete(item.id); }
  }
  const does = !!item.system.activities?.some(a => a.canUse) || !!item.system.activities?.size;
  const message = await reveal(item, { text: !does });
  return does ? await go(true) ?? message : message;
}

function patchUse() {
  // Ya se sabe qué es y se ha decidido usarlo: se gasta sin volver a preguntar.
  const wrap = function (wrapped, config = {}, dialog = {}, message = {}) {
    if (!this.actor || this.pack || !this.isOwner || !revealsOnUse(this)) return wrapped(config, dialog, message);
    return tryOut(this, known => wrapped(config, known && !game.user.isGM ? { ...dialog, configure: false } : dialog, message));
  };
  if (globalThis.libWrapper) return libWrapper.register(MODULE_ID, "CONFIG.Item.documentClass.prototype.use", wrap, "MIXED");
  const proto = CONFIG.Item.documentClass.prototype, original = proto.use;
  if (typeof original !== "function" || original.aftiLoot) return;
  proto.use = function (...args) { return wrap.call(this, (...a) => original.apply(this, a), ...args); };
  proto.use.aftiLoot = true;
}

/* ------------------------------------------------------------------ */
/*  Lo que ve el GM                                                    */
/* ------------------------------------------------------------------ */

/** Nombre de verdad detrás del que ven los jugadores, en fichas y listas. */
function tagNames(root, rows, find, title) {
  if (!game.user.isGM) return;
  for (const li of root.querySelectorAll(rows)) {
    const tag = AFTI.core.utils.realNameTag(find(li)), spot = tag && li.querySelector(title);
    if (spot && !spot.querySelector(".afti-real-name")) spot.insertAdjacentHTML("beforeend", tag);
  }
}
const rootOf = html => (html instanceof HTMLElement ? html : html?.[0]);

export function registerMystery() {
  // Para que las listas de compendios tampoco enseñen el nombre de verdad.
  CONFIG.Item.compendiumIndexFields?.push("system.identified", "system.unidentified.name");
  Hooks.once("setup", patchUse);

  // Alguien usa una de sus acciones directamente (una macro, la lista de acciones): se pregunta igual.
  Hooks.on("dnd5e.preUseActivity", (activity, usage, dialog, message) => {
    const item = activity.actor?.items.get(activity.item?.id);
    if (!item || passing.has(item.id) || !revealsOnUse(item)) return;
    tryOut(item, known => item.system.activities.get(activity.id)?.use(usage, known && !game.user.isGM ? { ...dialog, configure: false } : dialog, message));
    return false;
  });
  // Un ataque tirado sin pasar por «usar» (en el móvil).
  Hooks.on("dnd5e.rollAttack", (rolls, { subject } = {}) => {
    const item = subject?.actor?.items.get(subject.item?.id);
    if (item && !game.user.isGM && revealsOnUse(item)) reveal(item);
  });

  // Solo el GM lo identifica a mano; con el botón de D&D 5e también vuelven su imagen y el aviso.
  Hooks.on("preUpdateItem", (item, changes, options) => {
    if (game.user.isGM || options.aftiReveal || !isMystery(item) || foundry.utils.getProperty(changes, "system.identified") !== true) return;
    ui.notifications.warn(L("AFTI.LOOT.Mystery.NotYet"));
    return false;
  });
  Hooks.on("updateItem", async (item, changes, options, userId) => {
    if (!item.parent && "identified" in (changes.system ?? {})) ui.items?.render();       // la lista de objetos solo se redibuja sola si cambia el nombre guardado
    if (userId !== game.user.id || !flag(item)) return;
    const { identified, equipped, attuned } = changes.system ?? {};
    if (identified === true && !options.aftiReveal) {
      const shown = item.system.unidentified?.name || item.name, { img } = flag(item);
      await item.update({ img: img || item.img, [KEY]: new foundry.data.operators.ForcedDeletion() }, stamp());
      if (forPlayers(item)) await tell(item, shown);
    } else if ((equipped === true || attuned === true) && flag(item).when === "equip" && forPlayers(item)) await reveal(item);
  });

  const entry = item => ({ icon: "fa-solid fa-question", label: L(isMystery(item) ? "AFTI.LOOT.Mystery.Edit" : "AFTI.LOOT.Mystery.Make") });
  // Las fichas de objeto de D&D 5e no salen de ItemSheetV2, sino de DocumentSheetV2
  Hooks.on("getHeaderControlsDocumentSheetV2", (sheet, controls) => {
    const item = sheet.document;
    if (item?.documentName === "Item" && game.user.isGM && canHide(item)) controls.push({ ...entry(item), action: "aftiMystery", onClick: () => edit(item) });
  });
  Hooks.on("dnd5e.getItemContextOptions", (item, options) => {
    if (!game.user.isGM || !item.isOwner || !canHide(item)) return;
    const { icon, label } = entry(item);
    options.push({ name: label, icon: `<i class="${icon} fa-fw"></i>`, callback: () => edit(item), group: "state" });
  });
  // Inventarios. GM: el nombre de verdad. Jugador: D&D 5e deja a la vista la tirada, la fórmula y las acciones («Curación»); se tapan.
  const inventory = (app, html) => {
    const doc = app.document, items = doc?.items ?? doc?.actor?.items ?? (doc?.pack ? null : game.items), rows = "li.item[data-item-id]";
    if (!items?.get) return;
    tagNames(rootOf(html), rows, li => items.get(li.dataset.itemId), ".item-name .name-stacked");
    if (!game.user.isGM) for (const li of rootOf(html).querySelectorAll(rows)) li.classList.toggle("afti-unknown-item", isMystery(items.get(li.dataset.itemId)));
  };
  Hooks.on("renderActorSheetV2", inventory);
  Hooks.on("renderDocumentSheetV2", (app, html) => { if (app.document?.documentName === "Item" && app.document.type === "container") inventory(app, html); });
  Hooks.on("renderItemDirectory", (app, html) => tagNames(rootOf(html), "li.item[data-entry-id]", li => game.items.get(li.dataset.entryId), ".entry-name"));
}

export const mysteryApi = {
  is: isMystery, edit, editData, reveal, canHide,
  /** Sin ventana: mystery.set(item, {name, description, img, when}). */
  set: (item, options) => (game.user.isGM && canHide(item) ? item.update(hideChanges(item, options), stamp()) : null)
};
