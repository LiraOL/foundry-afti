export const MODULE_ID = "afti-loot";
/** Tipos de objeto de dnd5e que se pueden llevar. */
export const ITEM_TYPES = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
export const COINS = ["pp", "gp", "ep", "sp", "cp"];
const STACKABLE = ["consumable", "loot"];
const SRC = { afti: { source: MODULE_ID } };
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

export function isLootable(doc) {
  if (!doc) return false;
  const f = flagsOf(doc);
  if (f.lootable) return true;
  if (isContainerTile(doc)) return true;
  // PNJ muerto: botín sin tener que activarlo (salvo que el GM lo haya quitado a mano).
  return f.lootable !== false && setting("autoOnDefeat") && isDeadNpc(doc);
}

/** ¿Token de un PNJ (sin dueño jugador) muerto o derrotado? */
export function isDeadNpc(doc) {
  const actor = isToken(doc) ? doc.actor : null;
  if (!actor || actor.type === "character" || actor.hasPlayerOwner) return false;
  const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  if (actor.statuses?.has(defeated)) return true;
  const hp = actor.system?.attributes?.hp;
  return !!hp && Number(hp.max) > 0 && Number(hp.value) <= 0;
}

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

const qtyOf = data => {
  const q = Number(data?.system?.quantity ?? 1);
  return Number.isFinite(q) ? q : 1;
};

/** Objetos visibles del botín: [{id, name, img, type, qty, price}]. */
export function itemsOf(doc) {
  if (!doc) return [];
  let list;
  if (isToken(doc)) list = (doc.actor?.items ?? []).filter(transferable).map(i => ({ id: i.id, data: i }));
  else list = (flagsOf(doc).items ?? []).filter(d => d?._id).map(d => ({ id: d._id, data: d }));
  return list.map(({ id, data }) => ({
    id, name: data.name, img: data.img, type: data.type, qty: qtyOf(data),
    price: data.system?.price ? `${data.system.price.value ?? 0} ${data.system.price.denomination ?? "gp"}` : ""
  })).filter(i => i.qty > 0).sort((a, b) => a.name.localeCompare(b.name));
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
  if (isToken(doc)) return doc.actor.update({ "system.currency": clean }, SRC);
  return doc.update({ [`flags.${MODULE_ID}.currency`]: clean }, SRC);
}

/** Datos del objeto en la fuente (para copiarlo al receptor). */
function itemData(doc, itemId) {
  if (isToken(doc)) return doc.actor?.items.get(itemId)?.toObject() ?? null;
  const d = (flagsOf(doc).items ?? []).find(x => x._id === itemId);
  return d ? foundry.utils.deepClone(d) : null;
}

async function removeFromSource(doc, itemId, qty) {
  if (isToken(doc)) {
    const item = doc.actor.items.get(itemId);
    const have = qtyOf(item);
    if (qty >= have) return item.delete(SRC);
    return item.update({ "system.quantity": have - qty }, SRC);
  }
  const items = foundry.utils.deepClone(flagsOf(doc).items ?? []);
  const i = items.findIndex(d => d._id === itemId);
  if (i < 0) return;
  const have = qtyOf(items[i]);
  if (qty >= have) items.splice(i, 1);
  else foundry.utils.setProperty(items[i], "system.quantity", have - qty);
  return doc.update({ [`flags.${MODULE_ID}.items`]: items }, SRC);
}

/** Añade objetos a una fuente (el GM suelta objetos en la ventana). */
export async function addItems(doc, datas) {
  datas = datas.filter(d => ITEM_TYPES.includes(d.type)).map(d => {
    d = foundry.utils.deepClone(d);
    delete d.folder; delete d.sort; delete d.ownership;
    foundry.utils.setProperty(d, "system.container", null);
    foundry.utils.setProperty(d, "system.equipped", false);
    return d;
  });
  if (!datas.length) return [];
  if (isToken(doc)) {
    for (const d of datas) delete d._id;
    return doc.actor.createEmbeddedDocuments("Item", datas, SRC);
  }
  const items = foundry.utils.deepClone(flagsOf(doc).items ?? []);
  for (const d of datas) {
    d._id = foundry.utils.randomID();
    items.push(d);
  }
  await doc.update({ [`flags.${MODULE_ID}.lootable`]: true, [`flags.${MODULE_ID}.items`]: items }, SRC);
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
    const same = actor.items.find(i => i.type === data.type && i.name === data.name
      && (i.system.identifier ?? "") === (data.system?.identifier ?? "") && !i.system.container);
    if (same) return same.update({ "system.quantity": qtyOf(same) + qty }, SRC);
  }
  const [created] = await actor.createEmbeddedDocuments("Item", [data], SRC);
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
  const party = AFTI.core.utils.party();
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
  await doc.update({ [`flags.${MODULE_ID}.taken`]: taken }, SRC);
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
    const data = itemData(doc, itemId);
    if (!data || qtyOf(data) <= 0) return { ok: false, reason: L("AFTI.LOOT.Err.Gone") };
    const have = qtyOf(data);
    const n = Math.max(1, Math.min(have, Math.floor(Number(qty) || have)));
    await removeFromSource(doc, itemId, n);
    const given = await giveItem(target, foundry.utils.deepClone(data), n);
    await log(doc, { itemId, name: data.name, qty: n, by: target.uuid, byName: target.name, user: user.id, kind: mode === "assign" || assign ? "assign" : "take" });
    const key = mode === "assign" || assign ? "AFTI.LOOT.Msg.assigned" : "AFTI.LOOT.Msg.took";
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: target }),
      content: `<div class="afti-loot-msg"><img src="${data.img}" width="28" height="28"> ${L(key, {
        actor: target.name, qty: n > 1 ? `${n}× ` : "", item: data.name, source: nameOf(doc)
      })}</div>`
    });
    Hooks.callAll("afti.loot.taken", doc, { id: itemId, name: data.name, qty: n, item: given }, target);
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
  await doc.update(update, SRC);
  Hooks.callAll("afti.loot.lootable", doc, true);
  return doc;
}

/** Deja de ser botín (en losetas también borra lo que guardaban). */
export async function unmakeLootable(doc) {
  doc = await resolve(doc);
  if (!doc) return null;
  await doc.update({ [`flags.${MODULE_ID}`]: new foundry.data.operators.ForcedDeletion() }, SRC);
  // Un PNJ muerto sería botín automático: se marca como «no» para que el GM pueda quitarlo.
  if (isDeadNpc(doc)) await doc.update({ [`flags.${MODULE_ID}.lootable`]: false }, SRC);
  Hooks.callAll("afti.loot.lootable", doc, false);
  return doc;
}

/** Lo ejecuta el GM: apunta qué usuarios abrieron un contenedor de B.Interact. */
export async function markOpened(doc, userIds) {
  const set = new Set([...(flagsOf(doc).openedBy ?? []), ...userIds]);
  return doc.update({ [`flags.${MODULE_ID}.openedBy`]: [...set] }, SRC);
}

/** Fuentes de botín de la escena al alcance de un token (en casillas). */
export function nearby(tokenDoc, range = 2) {
  const scene = tokenDoc?.parent;
  if (!scene) return [];
  const out = [];
  for (const t of scene.tokens) {
    if (t === tokenDoc || !isLootable(t) || !canOpen(t)) continue;
    const d = AFTI.core.utils.distance(tokenDoc, t);
    if (d <= range) out.push({ doc: t, d });
  }
  for (const t of scene.tiles) {
    if (!isLootable(t) || !canOpen(t)) continue;
    const c = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
    const d = AFTI.core.utils.distanceToPoint(tokenDoc, c);
    if (d <= range + Math.max(t.width, t.height) / canvas.grid.size / 2) out.push({ doc: t, d });
  }
  return out.sort((a, b) => a.d - b.d).map(o => o.doc);
}
