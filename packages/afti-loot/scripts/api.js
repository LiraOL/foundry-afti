export const MODULE_ID = "afti-loot";
/** Tipos de objeto de dnd5e que se pueden llevar. */
export const ITEM_TYPES = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
export const COINS = ["pp", "gp", "ep", "sp", "cp"];
const STACKABLE = ["consumable", "loot"];
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export function setting(key) { return game.settings.get(MODULE_ID, key); }

/* ------------------------------------------------------------------ */
/*  Fuentes de botín: tokens (su actor) y losetas (contenedores)       */
/* ------------------------------------------------------------------ */

/** Token, loseta, documento o uuid -> documento. */
export async function resolve(target) {
  if (!target) return null;
  if (typeof target === "string") {
    try { target = await fromUuid(target); } catch { return null; }
  }
  return target?.document ?? target ?? null;
}

export const isToken = doc => doc?.documentName === "Token";
export const flagsOf = doc => doc?.flags?.[MODULE_ID] ?? {};

/** ¿Es un contenedor de B.Interact? */
export function isContainerTile(doc) {
  return doc?.documentName === "Tile" && doc.flags?.["afti-binteract"]?.type === "container";
}

/** ¿Se puede saquear ahora mismo? Una criatura, solo mientras está muerta: si se recupera, se acabó. */
export function isLootable(doc) {
  if (!doc) return false;
  const f = flagsOf(doc);
  if (isContainerTile(doc)) return true;
  if (!isToken(doc) || isObject(doc)) return !!f.lootable;
  if (f.lootable === false || !AFTI.core.utils.isDead(doc.actor)) return false;
  return !!f.lootable || (setting("autoOnDefeat") && isNpc(doc));      // PNJ muerto: botín sin tener que activarlo
}

/** Token que hace de cofre u objeto (lo marca el GM): se abre sin estar «muerto». */
export const isObject = doc => isToken(doc) && !!flagsOf(doc).object;

/** ¿Criatura que todavía vive? (el GM puede preparar su botín; los jugadores, no tocarlo) */
export const isAlive = doc => isToken(doc) && !isObject(doc) && !AFTI.core.utils.isDead(doc.actor);

const isNpc = doc => !!doc.actor && doc.actor.type !== "character" && !doc.actor.hasPlayerOwner;

export function modeOf(doc) {
  const m = flagsOf(doc).mode;
  return m === "assign" || m === "free" ? m : setting("defaultMode");
}

export function nameOf(doc) {
  if (isToken(doc)) return doc.name;
  return doc?.flags?.["afti-binteract"]?.label || flagsOf(doc).name || L("AFTI.LOOT.Chest");
}

export function imgOf(doc) {
  if (isToken(doc)) return doc.texture?.src ?? doc.actor?.img;
  return setting("lootIcon") || "icons/svg/chest.svg";
}

/** ¿Se puede llevar este objeto? (no rasgos, hechizos ni ataques naturales) */
export function transferable(item) {
  if (!ITEM_TYPES.includes(item.type)) return false;
  const sub = item.system?.type?.value;
  if ((item.type === "weapon" || item.type === "equipment") && sub === "natural") return false;
  return true;
}

/* Otras fuentes de objetos de un PNJ (Shopy: lo que tiene a la venta). id -> {items(actor), data(actor, id), remove(actor, id, qty), covers(actor, item)} */
const sources = new Map();
export const registerSource = (id, source) => sources.set(id, source);
export const sourceList = () => [...sources.values()];
const split = id => { const i = id.indexOf(":"); return i < 0 ? [null, id] : [sources.get(id.slice(0, i)), id.slice(i + 1)]; };

/** Objetos de un PNJ que se quedan con él (los marca el GM en la pestaña Botín). */
export const isKept = item => !!item.flags?.[MODULE_ID]?.keep;

const qtyOf = data => {
  const q = Number(data?.system?.quantity ?? 1);
  return Number.isFinite(q) ? q : 1;
};

/** Sin identificar, los jugadores no ven ni su nombre de verdad ni lo que vale. */
const row = (id, data) => ({
  id, name: AFTI.core.utils.itemName(data), tag: AFTI.core.utils.realNameTag(data), img: data.img, type: data.type, qty: qtyOf(data),
  price: data.system?.price && (game.user.isGM || data.system.identified !== false) ? `${data.system.price.value ?? 0} ${data.system.price.denomination ?? "gp"}` : ""
});
const tidy = list => list.filter(i => i.qty > 0).sort((a, b) => a.name.localeCompare(b.name));

/** Lo que se le puede quitar a un PNJ: su inventario y lo que aporten otros módulos (la tienda). */
export function itemsOfActor(actor) {
  if (!actor) return [];
  const extra = [...sources].flatMap(([key, s]) => s.items(actor).map(i => ({ ...i, id: `${key}:${i.id}`, source: key })));
  const own = actor.items.filter(i => transferable(i) && !isKept(i) && ![...sources.values()].some(s => s.covers?.(actor, i)));
  return tidy([...own.map(i => row(i.id, i)), ...extra]);
}

/** Objetos visibles del botín: [{id, name, img, type, qty, price}]. */
export function itemsOf(doc) {
  if (!doc) return [];
  if (isToken(doc)) return itemsOfActor(doc.actor);
  return tidy((flagsOf(doc).items ?? []).filter(d => d?._id).map(d => row(d._id, d)));
}

export function currencyOf(doc) {
  const c = isToken(doc) ? doc.actor?.system?.currency : flagsOf(doc).currency;
  const out = {};
  for (const k of COINS) out[k] = Math.max(0, Math.floor(Number(c?.[k]) || 0));
  return out;
}

export const hasCoins = money => COINS.some(k => money[k] > 0);
export const isEmpty = doc => !itemsOf(doc).length && !hasCoins(currencyOf(doc));

/** Cambia las monedas de la fuente (solo GM). */
export async function setCurrency(doc, money) {
  const clean = {};
  for (const k of COINS) clean[k] = Math.max(0, Math.floor(Number(money?.[k]) || 0));
  if (isToken(doc)) return doc.actor.update({ "system.currency": clean }, stamp());
  return doc.update({ [`flags.${MODULE_ID}.currency`]: clean }, stamp());
}

/** Datos del objeto en la fuente (para copiarlo al receptor). */
async function itemData(doc, itemId) {
  if (isToken(doc)) {
    const [source, id] = split(itemId);
    if (source) return source.data(doc.actor, id);
    const item = doc.actor?.items.get(id);
    return item && transferable(item) && !isKept(item) ? item.toObject() : null;
  }
  const d = (flagsOf(doc).items ?? []).find(x => x._id === itemId);
  return d ? foundry.utils.deepClone(d) : null;
}

async function removeFromSource(doc, itemId, qty) {
  if (isToken(doc)) {
    const [source, id] = split(itemId);
    if (source) return source.remove(doc.actor, id, qty);
    const item = doc.actor.items.get(itemId);
    const have = qtyOf(item);
    if (qty >= have) return item.delete(stamp());
    return item.update({ "system.quantity": have - qty }, stamp());
  }
  const items = foundry.utils.deepClone(flagsOf(doc).items ?? []);
  const i = items.findIndex(d => d._id === itemId);
  if (i < 0) return;
  const have = qtyOf(items[i]);
  if (qty >= have) items.splice(i, 1);
  else foundry.utils.setProperty(items[i], "system.quantity", have - qty);
  return doc.update({ [`flags.${MODULE_ID}.items`]: items }, stamp());
}

/** Cambia los datos de un objeto guardado en un cofre (solo GM). */
export function replaceInTile(doc, itemId, data) {
  const items = foundry.utils.deepClone(flagsOf(doc).items ?? []).map(d => (d._id === itemId ? data : d));
  return doc.update({ [`flags.${MODULE_ID}.items`]: items }, stamp());
}

/** Añade objetos a una fuente: token, loseta o actor (el GM suelta objetos en la ventana). */
export async function addItems(doc, datas) {
  datas = datas.filter(d => ITEM_TYPES.includes(d.type)).map(d => {
    d = foundry.utils.deepClone(d);
    delete d.folder; delete d.sort; delete d.ownership;
    foundry.utils.setProperty(d, "system.container", null);
    foundry.utils.setProperty(d, "system.equipped", false);
    return d;
  });
  if (!datas.length) return [];
  if (isToken(doc) || doc.documentName === "Actor") {
    for (const d of datas) delete d._id;
    return (doc.actor ?? doc).createEmbeddedDocuments("Item", datas, stamp());
  }
  const items = foundry.utils.deepClone(flagsOf(doc).items ?? []);
  for (const d of datas) {
    d._id = foundry.utils.randomID();
    items.push(d);
  }
  await doc.update({ [`flags.${MODULE_ID}.lootable`]: true, [`flags.${MODULE_ID}.items`]: items }, stamp());
  return datas;
}

/** Entrega el objeto al actor; apila consumibles y botín con el mismo nombre. */
async function giveItem(actor, data, qty) {
  delete data._id;
  foundry.utils.setProperty(data, "system.quantity", qty);
  foundry.utils.setProperty(data, "system.equipped", false);
  foundry.utils.setProperty(data, "system.container", null);
  if (data.system && "attuned" in data.system) data.system.attuned = false;
  if (STACKABLE.includes(data.type)) {
    const same = actor.items.find(i => AFTI.core.utils.sameItem(i, data)
      && (i.system.identifier ?? "") === (data.system?.identifier ?? "") && !i.system.container);
    if (same) return same.update({ "system.quantity": qtyOf(same) + qty }, stamp());
  }
  const [created] = await actor.createEmbeddedDocuments("Item", [data], stamp());
  return created;
}

/* ------------------------------------------------------------------ */
/*  Permisos                                                           */
/* ------------------------------------------------------------------ */

/** ¿Puede este usuario asignar objetos (modo reparto)? */
export function canAssign(doc, user = game.user) {
  return user.isGM || (!!flagsOf(doc).assigner && flagsOf(doc).assigner === user.id);
}

/** ¿Puede este usuario abrir el botín? (contenedores: tras usarlos en B.Interact) */
export function canOpen(doc, user = game.user) {
  if (user.isGM) return true;
  if (!isLootable(doc)) return false;
  if (isContainerTile(doc)) return (flagsOf(doc).openedBy ?? []).includes(user.id);
  if (isToken(doc) && doc.hidden) return false;
  return true;
}

/** Personajes a los que se puede dar botín. */
export function recipients(user = game.user, { assigning = false } = {}) {
  const party = AFTI.core.utils.party(user.isGM ? null : user.character);
  if (user.isGM || assigning) return party;
  const mine = party.filter(a => a.testUserPermission(user, "OWNER"));
  if (user.character && !mine.includes(user.character)) mine.unshift(user.character);
  return mine;
}

/* ------------------------------------------------------------------ */
/*  Operaciones del GM activo (cola: nadie se lleva lo mismo dos veces) */
/* ------------------------------------------------------------------ */

async function log(doc, entry) {
  const taken = [...(flagsOf(doc).taken ?? []), { time: game.time.worldTime, ...entry }].slice(-50);
  await doc.update({ [`flags.${MODULE_ID}.taken`]: taken }, stamp());
}

async function checkEmptied(doc) {
  if (!isEmpty(doc)) return false;
  Hooks.callAll("afti.loot.emptied", doc);
  return true;
}

/**
 * Coge (modo libre) o asigna (modo reparto) un objeto.
 * @param {{source:string, itemId:string, actor:string, qty?:number, assign?:boolean}} data
 */
export async function gmTake({ source, itemId, actor, qty = null, assign = false }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    user ??= game.user;
    const doc = await resolve(source);
    const target = await resolve(actor);
    if (!doc || !isLootable(doc)) return { ok: false, reason: L("AFTI.LOOT.Err.NotLoot") };
    if (!target?.items) return { ok: false, reason: L("AFTI.CORE.NoActor") };
    if (!canOpen(doc, user)) return { ok: false, reason: L("AFTI.LOOT.Err.NotOpen") };
    const mode = modeOf(doc);
    if (assign || mode === "assign") {
      if (!canAssign(doc, user)) return { ok: false, reason: L("AFTI.LOOT.Err.AssignOnly") };
    } else if (!user.isGM && !target.testUserPermission(user, "OWNER")) {
      return { ok: false, reason: L("AFTI.LOOT.Err.NotYours") };
    }
    const data = await itemData(doc, itemId);
    if (!data || qtyOf(data) <= 0) return { ok: false, reason: L("AFTI.LOOT.Err.Gone") };
    const have = qtyOf(data);
    const n = Math.max(1, Math.min(have, Math.floor(Number(qty) || have)));
    await removeFromSource(doc, itemId, n);
    const given = await giveItem(target, foundry.utils.deepClone(data), n);
    const name = AFTI.core.utils.itemName(data);
    await log(doc, { itemId, name, qty: n, by: target.uuid, byName: target.name, user: user.id, kind: mode === "assign" || assign ? "assign" : "take" });
    const key = mode === "assign" || assign ? "AFTI.LOOT.Msg.assigned" : "AFTI.LOOT.Msg.took";
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: target }),
      content: `<div class="afti-loot-msg"><img src="${data.img}" width="28" height="28"><span>${L(key, {
        actor: target.name, qty: n > 1 ? `${n}× ` : "", item: name, source: nameOf(doc)
      })}</span></div>`
    });
    Hooks.callAll("afti.loot.taken", doc, { id: itemId, name, qty: n, item: given }, target);
    await checkEmptied(doc);
    return { ok: true, qty: n };
  });
}

/** Reparte las monedas a partes iguales con Wallet y deja la fuente vacía. */
export async function gmSplitCoins({ source, actors }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    user ??= game.user;
    const doc = await resolve(source);
    if (!doc || !isLootable(doc)) return { ok: false, reason: L("AFTI.LOOT.Err.NotLoot") };
    if (!canOpen(doc, user)) return { ok: false, reason: L("AFTI.LOOT.Err.NotOpen") };
    if (modeOf(doc) === "assign" && !canAssign(doc, user)) return { ok: false, reason: L("AFTI.LOOT.Err.AssignOnly") };
    const money = currencyOf(doc);
    if (!hasCoins(money)) return { ok: false, reason: L("AFTI.LOOT.Err.NoCoins") };
    const list = [];
    for (const a of actors ?? []) {
      const actor = await resolve(a);
      if (actor?.system?.currency && !list.includes(actor)) list.push(actor);
    }
    if (!list.length) return { ok: false, reason: L("AFTI.LOOT.Err.NoActors") };
    // Primero se vacía la fuente: así nadie puede repartir dos veces.
    await setCurrency(doc, {});
    try {
      const res = await AFTI.wallet.split(list, money, { reason: L("AFTI.LOOT.SplitReason", { source: nameOf(doc) }) });
      await log(doc, { kind: "coins", coins: money, actors: list.map(a => a.name), user: user.id });
      await checkEmptied(doc);
      return { ok: true, shares: res.shares };
    } catch (err) {
      await setCurrency(doc, money);
      return { ok: false, reason: err.message };
    }
  });
}

/** Marca una fuente como botín. */
export async function makeLootable(doc, { mode } = {}) {
  doc = await resolve(doc);
  if (!doc) return null;
  const f = flagsOf(doc);
  const update = {
    [`flags.${MODULE_ID}.lootable`]: true,
    [`flags.${MODULE_ID}.mode`]: mode ?? f.mode ?? setting("defaultMode"),
    [`flags.${MODULE_ID}.taken`]: f.taken ?? []
  };
  if (!isToken(doc)) {
    update[`flags.${MODULE_ID}.items`] = f.items ?? [];
    update[`flags.${MODULE_ID}.currency`] = f.currency ?? {};
  }
  await doc.update(update, stamp());
  Hooks.callAll("afti.loot.lootable", doc, true);
  return doc;
}

/** Deja de ser botín (en losetas también borra lo que guardaban). */
export async function unmakeLootable(doc) {
  doc = await resolve(doc);
  if (!doc) return null;
  await doc.update({ [`flags.${MODULE_ID}`]: new foundry.data.operators.ForcedDeletion() }, stamp());
  // Un PNJ sería botín automático al morir: se marca como «no» para que el GM pueda quitarlo.
  if (isToken(doc)) await doc.update({ [`flags.${MODULE_ID}.lootable`]: false }, stamp());
  Hooks.callAll("afti.loot.lootable", doc, false);
  return doc;
}

/** Lo ejecuta el GM: apunta qué usuarios abrieron un contenedor de B.Interact. */
export async function markOpened(doc, userIds) {
  const set = new Set([...(flagsOf(doc).openedBy ?? []), ...userIds]);
  return doc.update({ [`flags.${MODULE_ID}.openedBy`]: [...set] }, stamp());
}

/** Fuentes de botín de la escena al alcance de un token (en casillas). */
export function nearby(tokenDoc, range = 2) {
  const scene = tokenDoc?.parent;
  if (!scene) return [];
  const out = [], known = t => game.user.isGM || !t.object || t.object.isVisible;       // ni escondido ni fuera de la vista
  for (const t of scene.tokens) {
    if (t === tokenDoc || !isLootable(t) || !canOpen(t) || isEmpty(t) || !known(t)) continue;
    const d = AFTI.core.utils.distance(tokenDoc, t);
    if (d <= range) out.push({ doc: t, d });
  }
  for (const t of scene.tiles) {
    if (!isLootable(t) || !canOpen(t)) continue;
    if (!game.user.isGM && (t.hidden || (AFTI.core.has("afti-binteract") && !AFTI.binteract.isDetected(t, tokenDoc.actor)))) continue;
    const d = AFTI.core.utils.distanceToPoint(tokenDoc, AFTI.core.utils.tileRect(t).center);
    if (d <= range + Math.max(t.width, t.height) / canvas.grid.size / 2) out.push({ doc: t, d });
  }
  return out.sort((a, b) => a.d - b.d).map(o => o.doc);
}
