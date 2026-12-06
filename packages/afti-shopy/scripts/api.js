export const MODULE_ID = "afti-shopy";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const SRC = { afti: { source: MODULE_ID } };
export const SELLABLE = ["weapon", "equipment", "consumable", "tool", "loot", "container"];

export function defaultShop(npc) {
  return {
    enabled: false, name: npc?.name ?? "", icon: "", priceMultiplier: 1, sellRatio: game.settings.get(MODULE_ID, "defaultSellRatio"),
    hours: null, restockDays: null, lastRestock: 0, closed: false, items: []
  };
}

export function getShop(npc) {
  const s = npc?.getFlag?.(MODULE_ID, "shop");
  return s ? { ...defaultShop(npc), ...s, items: Array.isArray(s.items) ? s.items : [] } : null;
}

export const isShop = npc => !!getShop(npc)?.enabled;

/** Valor en cobre de una moneda dnd5e. */
function coinCp(denom) {
  const cur = CONFIG.DND5E?.currencies ?? {};
  const base = cur.cp?.conversion ?? 100;
  return base / (cur[denom]?.conversion ?? 1);
}

/** Precio base del objeto en cobre (item.system.price.value × denominación). */
export function basePriceCp(item) {
  const p = item?.system?.price;
  if (!p) return 0;
  return Math.round((Number(p.value) || 0) * coinCp(p.denomination || "gp"));
}

/** Multiplicador por reputación (null = no vende). */
export function repModifier(npc, actor) {
  if (!AFTI.core.has("afti-rep") || !actor) return 1;
  const m = AFTI.rep.priceModifier(npc, actor);
  return m === undefined ? 1 : m;
}

/** Precio final en cobre de una entrada de la tienda para un comprador. */
export async function priceCp(npc, entry, actor) {
  const shop = getShop(npc);
  const item = await fromUuid(entry.uuid);
  const base = entry.price !== null && entry.price !== undefined && entry.price !== ""
    ? Math.round(Number(entry.price) * coinCp("gp")) : basePriceCp(item);
  const rep = repModifier(npc, actor);
  if (rep === null) return null;
  const haggle = actor ? (shop?.haggle?.[actor.uuid]?.discount ?? 0) : 0;
  const v = base * (shop?.priceMultiplier ?? 1) * rep * (1 - haggle);
  return base > 0 ? Math.max(1, Math.round(v)) : 0;
}

/** Precio de venta (lo que paga la tienda) en cobre. */
export function sellPriceCp(npc, item, qty = 1) {
  const shop = getShop(npc);
  const ratio = shop?.sellRatio ?? game.settings.get(MODULE_ID, "defaultSellRatio");
  return Math.floor(basePriceCp(item) * ratio * qty);
}

/** ¿Está abierta? Horario con W.Clock y cierre manual (acción "shop"). */
export function isOpenNow(npc) {
  const shop = getShop(npc);
  if (!shop?.enabled || shop.closed) return false;
  if (!shop.hours?.open || !shop.hours?.close || !AFTI.core.has("afti-wclock")) return true;
  const now = AFTI.wclock.now();
  const m = now.hour * 60 + now.minute;
  return AFTI.core.time.inRange(m, AFTI.core.time.parse(shop.hours.open), AFTI.core.time.parse(shop.hours.close));
}

export const formatCp = cp => AFTI.wallet.format(AFTI.wallet.fromCopper(cp));

/* ------------------------------------------------------------------ */
/*  Operaciones del GM                                                 */
/* ------------------------------------------------------------------ */

function sameItem(owned, sourceUuid, srcItem) {
  const cs = owned._stats?.compendiumSource ?? owned.flags?.core?.sourceId;
  if (cs && cs === sourceUuid) return true;
  return owned.name === srcItem.name && owned.type === srcItem.type && !owned.system?.container;
}

async function giveItem(actor, srcItem, sourceUuid, qty) {
  const existing = actor.items.find(i => sameItem(i, sourceUuid, srcItem));
  if (existing && "quantity" in (existing.system ?? {})) {
    await existing.update({ "system.quantity": (existing.system.quantity || 0) + qty }, SRC);
    return existing;
  }
  const data = srcItem.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "system.quantity", qty);
  foundry.utils.setProperty(data, "_stats.compendiumSource", sourceUuid);
  foundry.utils.setProperty(data, "system.equipped", false);
  const [created] = await actor.createEmbeddedDocuments("Item", [data], SRC);
  return created;
}

/** Compra completa en el GM activo (dentro de gmQueue). */
export async function gmBuy({ shop: shopUuid, buyer: buyerUuid, cart }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    const npc = await fromUuid(shopUuid);
    const buyer = await fromUuid(buyerUuid);
    if (!npc || !buyer) return { ok: false, reason: L("AFTI.SHOPY.Err.NotFound") };
    if (user && !user.isGM && !buyer.testUserPermission(user, "OWNER")) return { ok: false, reason: L("AFTI.SHOPY.Err.NotOwner") };
    const shop = getShop(npc);
    if (!shop?.enabled) return { ok: false, reason: L("AFTI.SHOPY.Err.NoShop") };
    if (!isOpenNow(npc)) return { ok: false, reason: L("AFTI.SHOPY.Err.Closed") };
    if (!Array.isArray(cart) || !cart.length) return { ok: false, reason: L("AFTI.SHOPY.Err.EmptyCart") };

    // 1) Comprobaciones sin tocar nada.
    let total = 0;
    const lines = [];
    for (const { uuid, qty } of cart) {
      const n = Math.floor(Number(qty));
      if (!(n > 0)) return { ok: false, reason: L("AFTI.SHOPY.Err.BadQty") };
      const entry = shop.items.find(e => e.uuid === uuid);
      if (!entry) return { ok: false, reason: L("AFTI.SHOPY.Err.NotSold") };
      if (entry.stock !== -1 && entry.stock < n) {
        const it = await fromUuid(uuid);
        return { ok: false, reason: L("AFTI.SHOPY.Err.NoStock", { item: it?.name ?? "?", n: Math.max(0, entry.stock) }) };
      }
      const item = await fromUuid(uuid);
      if (!item) return { ok: false, reason: L("AFTI.SHOPY.Err.NotFound") };
      const p = await priceCp(npc, entry, buyer);
      if (p === null) return { ok: false, reason: L("AFTI.SHOPY.Err.RepRefuses") };
      total += p * n;
      lines.push({ entry, item, qty: n, price: p });
    }
    const money = AFTI.wallet.fromCopper(total);
    if (total > 0 && !AFTI.wallet.canPay(buyer, money)) return { ok: false, reason: L("AFTI.SHOPY.Err.NotEnough", { total: formatCp(total) }) };

    // 2) Cobro.
    let change = null;
    if (total > 0) {
      const paid = await AFTI.wallet.pay(buyer, money, { reason: `${shop.name}: ${lines.map(l => `${l.qty}× ${l.item.name}`).join(", ")}`, silent: true });
      if (!paid.ok) return { ok: false, reason: L("AFTI.SHOPY.Err.NotEnough", { total: formatCp(total) }) };
      change = paid.change;
    }
    // 3) Objetos y existencias.
    for (const l of lines) await giveItem(buyer, l.item, l.entry.uuid, l.qty);
    const items = foundry.utils.deepClone(shop.items);
    for (const l of lines) {
      const e = items.find(x => x.uuid === l.entry.uuid);
      if (e && e.stock !== -1) e.stock = Math.max(0, e.stock - l.qty);
    }
    await npc.setFlag(MODULE_ID, "shop", { ...shop, items });
    const list = lines.map(l => `<li>${l.qty}× ${l.item.name} <span class="afti-muted">(${formatCp(l.price * l.qty)})</span></li>`).join("");
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: buyer }),
      content: `<div class="afti-shopy-msg"><i class="fa-solid fa-store"></i> ${L("AFTI.SHOPY.Msg.bought", { buyer: buyer.name, shop: shop.name, total: formatCp(total) })}<ul>${list}</ul></div>`
    });
    const result = { ok: true, total, change, lines: lines.map(l => ({ uuid: l.entry.uuid, qty: l.qty, price: l.price })) };
    Hooks.callAll("afti.shopy.purchase", npc, buyer, result);
    AFTI.core.broadcast("afti-shopy.changed", { shop: shopUuid });
    return result;
  });
}

/** Venta de un objeto del jugador a la tienda. */
export async function gmSell({ shop: shopUuid, seller: sellerUuid, itemId, qty = 1 }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    const npc = await fromUuid(shopUuid);
    const seller = await fromUuid(sellerUuid);
    if (!npc || !seller) return { ok: false, reason: L("AFTI.SHOPY.Err.NotFound") };
    if (user && !user.isGM && !seller.testUserPermission(user, "OWNER")) return { ok: false, reason: L("AFTI.SHOPY.Err.NotOwner") };
    const shop = getShop(npc);
    if (!shop?.enabled) return { ok: false, reason: L("AFTI.SHOPY.Err.NoShop") };
    if (!isOpenNow(npc)) return { ok: false, reason: L("AFTI.SHOPY.Err.Closed") };
    const item = seller.items.get(itemId);
    if (!item || !SELLABLE.includes(item.type)) return { ok: false, reason: L("AFTI.SHOPY.Err.CantSell") };
    const have = item.system.quantity ?? 1;
    const n = Math.min(have, Math.max(1, Math.floor(Number(qty))));
    const cp = sellPriceCp(npc, item, n);
    if (repModifier(npc, seller) === null) return { ok: false, reason: L("AFTI.SHOPY.Err.RepRefuses") };
    if (n >= have) await item.delete(SRC);
    else await item.update({ "system.quantity": have - n }, SRC);
    if (cp > 0) await AFTI.wallet.earn(seller, AFTI.wallet.fromCopper(cp), { reason: `${shop.name}: ${n}× ${item.name}`, silent: true });
    // Si la tienda ya vende ese objeto, suma existencias.
    const source = item._stats?.compendiumSource ?? item.flags?.core?.sourceId;
    const items = foundry.utils.deepClone(shop.items);
    const e = source ? items.find(x => x.uuid === source) : null;
    if (e && e.stock !== -1) { e.stock += n; await npc.setFlag(MODULE_ID, "shop", { ...shop, items }); }
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: seller }),
      content: `<div class="afti-shopy-msg"><i class="fa-solid fa-hand-holding-dollar"></i> ${L("AFTI.SHOPY.Msg.sold", { seller: seller.name, n, item: item.name, shop: shop.name, total: formatCp(cp) })}</div>`
    });
    const result = { ok: true, total: cp, qty: n };
    Hooks.callAll("afti.shopy.sale", npc, seller, result);
    AFTI.core.broadcast("afti-shopy.changed", { shop: shopUuid });
    return result;
  });
}

/** Regateo (extra): el jugador tira Persuasión; con 15+ obtiene descuento. */
export async function gmHaggle({ shop: shopUuid, actor: actorUuid, total }, { user } = {}) {
  const npc = await fromUuid(shopUuid);
  const actor = await fromUuid(actorUuid);
  if (!npc || !actor) return { ok: false };
  if (user && !user.isGM && !actor.testUserPermission(user, "OWNER")) return { ok: false };
  const shop = getShop(npc);
  const haggle = { ...(shop.haggle ?? {}) };
  if (haggle[actorUuid]?.conversation && haggle[actorUuid].conversation === AFTI.talkto?.state()?.id) {
    return { ok: false, reason: L("AFTI.SHOPY.Err.AlreadyHaggled") };
  }
  const t = Number(total) || 0;
  const discount = t >= 25 ? 0.2 : t >= 20 ? 0.15 : t >= 15 ? 0.1 : t < 8 ? -0.1 : 0;
  haggle[actorUuid] = { discount, roll: t, conversation: AFTI.talkto?.state()?.id ?? null };
  await npc.setFlag(MODULE_ID, "shop", { ...shop, haggle });
  AFTI.core.broadcast("afti-shopy.changed", { shop: shopUuid });
  return { ok: true, discount };
}

export async function restock(npc) {
  const shop = getShop(npc);
  if (!shop) return;
  const items = shop.items.map(e => ({ ...e, stock: e.stock === -1 ? -1 : Math.max(e.stock, e.maxStock ?? e.stock) }));
  await npc.setFlag(MODULE_ID, "shop", { ...shop, items, lastRestock: game.time.worldTime, haggle: null });
  AFTI.core.broadcast("afti-shopy.changed", { shop: npc.uuid });
}

/** Reposición automática (GM activo, en afti.wclock.day). */
export async function autoRestock() {
  if (!game.user.isActiveGM) return;
  for (const npc of game.actors) {
    const shop = getShop(npc);
    if (!shop?.enabled || !shop.restockDays) continue;
    const days = (game.time.worldTime - (shop.lastRestock || 0)) / 86400;
    if (days >= shop.restockDays) await restock(npc);
  }
}
