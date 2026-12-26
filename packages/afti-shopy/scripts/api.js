export const MODULE_ID = "afti-shopy";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
export const SELLABLE = ["weapon", "equipment", "consumable", "tool", "loot", "container"];

export function defaultShop(npc) {
  return {
    enabled: false, name: npc?.name ?? "", icon: "", priceMultiplier: 1, sellRatio: game.settings.get(MODULE_ID, "defaultSellRatio"),
    buys: true, buyTypes: null,        // qué compra a los jugadores: null = todo; si no, lista de tipos
    haggleTries: 1,                    // intentos de regateo por personaje y día (0 = no se regatea)
    language: "", languageMarkup: 25,  // idioma del tendero ("" = ninguno, "npc" = el suyo de TalkTo) y cuánto sube si no lo hablas (%)
    rep: {},                           // % por reputación: { wary, friendly, ally }; vacío = la tabla de Rep
    lootStock: true,                   // si muere, lo que tiene a la venta también es botín
    own: false,                        // token sin enlazar con su propia tienda (si no, la comparte con su ficha)
    hours: null, restockDays: null, lastRestock: 0, closed: false, items: []
  };
}

const rawShop = actor => actor?.flags?.[MODULE_ID]?.shop;
const deltaShop = npc => npc?.token?.delta?._source?.flags?.[MODULE_ID]?.shop;

/**
 * Dónde se guarda la tienda de un PNJ. Un token sin enlazar lleva una copia de su actor: si cada uno guardara
 * la suya, lo que el GM añade en la ficha no llegaría al token. Por eso todos usan la de la ficha,
 * salvo el token marcado con tienda propia o cuya ficha no tiene ninguna.
 */
export function keeper(npc) {
  if (!npc?.isToken) return npc;
  const base = game.actors.get(npc.token.actorId);
  return !rawShop(base) || deltaShop(npc)?.own ? npc : base;
}

export function getShop(npc) {
  const s = rawShop(keeper(npc));
  return s ? { ...defaultShop(npc), ...s, items: Array.isArray(s.items) ? s.items : [] } : null;
}

/** Guarda la tienda entera (sustituye: así no quedan restos de datos viejos). */
export async function saveShop(npc, shop) {
  await keeper(npc).update({ flags: { [MODULE_ID]: { shop: foundry.data.operators.ForcedReplacement.create(shop) } } }, stamp());
  AFTI.core.broadcast("afti-shopy.changed", { shop: npc.uuid });
}

/** Cambia la tienda a partir de lo que hay guardado ahora mismo. */
export async function editShop(npc, fn) {
  const shop = foundry.utils.deepClone(getShop(npc) ?? defaultShop(npc));
  if (fn(shop) === false) return;
  await saveShop(npc, shop);
}

/** Token sin enlazar: tienda propia (copia la actual) o la compartida con su ficha. */
export async function setOwn(npc, own) {
  if (!npc.isToken) return;
  if (own) {
    const shop = { ...(getShop(npc) ?? defaultShop(npc)), own: true };
    await npc.update({ flags: { [MODULE_ID]: { shop: foundry.data.operators.ForcedReplacement.create(shop) } } }, stamp());
  } else await dropDelta(npc);
  AFTI.core.broadcast("afti-shopy.changed", { shop: npc.uuid });
}

/** Quita del token su copia de la tienda: vuelve a verse la de la ficha. */
async function dropDelta(npc) {
  await npc.update({ flags: { [MODULE_ID]: { shop: new foundry.data.operators.ForcedDeletion() } } }, stamp());
}

/**
 * Hasta la 0.1.2, comprar en un token sin enlazar le dejaba una copia de la tienda que ya no seguía a la ficha.
 * Se juntan: lo que solo tuviera la copia pasa a la ficha. Si la tienda tiene otro nombre, se respeta como propia.
 */
export async function mergeCopies() {
  if (!game.user.isActiveGM) return;
  for (const scene of game.scenes) for (const token of scene.tokens) {
    const copy = token.actorLink ? null : token._source.delta?.flags?.[MODULE_ID]?.shop;
    const base = rawShop(game.actors.get(token.actorId));
    if (!copy || !base || copy.own || !token.actor) continue;
    if (copy.name !== undefined && copy.name !== base.name) { await token.actor.update({ flags: { [MODULE_ID]: { shop: { own: true } } } }, stamp()); continue; }
    const missing = (copy.items ?? []).filter(e => !(base.items ?? []).some(b => b.uuid === e.uuid));
    if (missing.length) await editShop(game.actors.get(token.actorId), shop => { shop.items.push(...foundry.utils.deepClone(missing)); });
    await dropDelta(token.actor);
  }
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

/** Multiplicador por reputación (null = no vende). Cada tienda puede cambiar el de la tabla de Rep. */
export function repModifier(npc, actor) {
  if (!AFTI.core.has("afti-rep") || !actor) return 1;
  const m = AFTI.rep.priceModifier(npc, actor);
  if (m === null) return null;                       // con los hostiles no hay tratos
  const own = getShop(npc)?.rep ?? {};
  if (!foundry.utils.isEmpty(own) && AFTI.rep.keyOf?.(npc)) {
    const pct = own[AFTI.rep.tier(AFTI.rep.get(npc, actor))];
    if (pct !== null && pct !== undefined && pct !== "" && Number.isFinite(Number(pct))) return Math.max(0, 1 + Number(pct) / 100);
  }
  return m === undefined ? 1 : m;
}

const langs = () => (AFTI.core.has("afti-talkto") && AFTI.talkto.languages?.active?.() ? AFTI.talkto.languages : null);

/** Idioma que pide la tienda: el elegido o, con «npc», el que habla el tendero en TalkTo. "" = ninguno. */
export function shopLanguage(npc, shop = getShop(npc)) {
  const id = shop?.language ?? "", Lang = langs();
  if (!id || !Lang) return "";
  if (id !== "npc") return id;
  const own = npc?.flags?.["afti-talkto"]?.language || keeper(npc)?.flags?.["afti-talkto"]?.language;
  if (own) return own;
  const known = Lang.known(npc);
  return known.has(Lang.common()) ? Lang.common() : [...known][0] ?? "";
}

/** Recargo por no hablar su idioma: 1 si lo habla (o no hay idioma). */
export function languageModifier(npc, actor, shop = getShop(npc)) {
  const lang = shopLanguage(npc, shop);
  if (!lang || !actor || langs().understands(actor, lang)) return 1;
  return 1 + Math.max(0, Number(shop?.languageMarkup) || 0) / 100;
}

/** Precio final en cobre de una entrada de la tienda para un comprador. */
export async function priceCp(npc, entry, actor) {
  return entryPriceCp(npc, entry, await fromUuid(entry.uuid), actor);
}

function entryPriceCp(npc, entry, item, actor) {
  const shop = getShop(npc);
  const base = entry.price !== null && entry.price !== undefined && entry.price !== ""
    ? Math.round(Number(entry.price) * coinCp("gp")) : basePriceCp(item);
  const rep = repModifier(npc, actor);
  if (rep === null) return null;
  const v = base * (shop?.priceMultiplier ?? 1) * rep * languageModifier(npc, actor, shop) * (1 - discountOf(shop, actor));
  return base > 0 ? Math.max(1, Math.round(v)) : 0;
}

/* Regateo: se guarda por id de personaje (un uuid lleva puntos y Foundry lo partiría). Dura hasta el día siguiente. */
const today = () => Math.floor(game.time.worldTime / 86400);
export function haggleOf(shop, actor) {
  const h = actor ? shop?.haggle?.[actor.id] : null;
  const ok = h && h.day === today();
  const tries = Math.max(0, Math.floor(Number(shop?.haggleTries ?? 1)));
  return { discount: ok ? h.discount : 0, used: ok ? h.used : 0, left: Math.max(0, tries - (ok ? h.used : 0)), tries };
}
const discountOf = (shop, actor) => haggleOf(shop, actor).discount;

/** Precio sin el regateo (para enseñar el tachado), o null si no cambia. */
export function fullPriceCp(npc, entry, item, price, actor) {
  const d = discountOf(getShop(npc), actor);
  return d && price ? Math.round(price / (1 - d)) : null;
}

/** Redondeo hacia abajo sin los errores de los decimales (0,29 × 100 = 28,999…). */
export const floorCp = v => Math.floor(v + 1e-6);

/** Entrada de la tienda que corresponde a un objeto de un personaje. */
function entryFor(shop, item) {
  const source = item._stats?.compendiumSource ?? item.flags?.core?.sourceId;
  return source ? shop.items.find(e => e.uuid === source) : undefined;
}

/** ¿Hay algo dentro de este contenedor? (objetos o monedas) */
function isFull(item) {
  return item.type === "container" && (item.actor?.items.some(i => i.system.container === item.id)
    || Object.values(item.system.currency ?? {}).some(v => v > 0));
}

/** Objetos que un personaje puede ofrecer (las armas naturales no son objetos de verdad). */
export const sellable = actor => actor.items.filter(i => SELLABLE.includes(i.type) && i.system.type?.value !== "natural");

/**
 * Lo que paga la tienda por un objeto de un personaje.
 * @returns {{unit: number}|{reason: string}} cobre por unidad (puede tener decimales), o por qué no lo quiere (AFTI.SHOPY.No.*)
 */
export function offer(npc, item) {
  const shop = getShop(npc);
  if (!shop?.buys || !sellable(item.actor).includes(item)) return { reason: "Type" };
  if (shop.buyTypes && !shop.buyTypes.includes(item.type)) return { reason: "Type" };
  if (item.system.identified === false) return { reason: "Unidentified" };
  if (isFull(item)) return { reason: "Full" };
  // El regateo también vale al vender; la reputación y el idioma, al revés que al comprar: si te cobra más, te paga menos.
  const markup = (repModifier(npc, item.actor) ?? 1) * languageModifier(npc, item.actor, shop);
  let unit = basePriceCp(item) * shop.sellRatio * (1 + discountOf(shop, item.actor)) / (markup || 1);
  // Nunca paga más de lo que cobra por lo mismo (aunque no lo tenga a la venta): si no, comprar y revender daría dinero sin fin.
  const entry = entryFor(shop, item);
  const price = entry ? entryPriceCp(npc, entry, item, item.actor)
    : basePriceCp(item) * (shop.priceMultiplier ?? 1) * markup * (1 - discountOf(shop, item.actor));
  if (price !== null) unit = Math.min(unit, price);
  return floorCp(unit * (item.system.quantity ?? 1)) < 1 ? { reason: "Price" } : { unit };
}

/** ¿Está abierta? Horario con W.Clock y cierre manual (acción "shop"). */
export function isOpenNow(npc) {
  const shop = getShop(npc);
  if (!shop?.enabled || shop.closed || AFTI.core.utils.isDead(npc)) return false;
  if (!shop.hours?.open || !shop.hours?.close || !AFTI.core.has("afti-wclock")) return true;
  const now = AFTI.wclock.now();
  const m = now.hour * 60 + now.minute;
  return AFTI.core.time.inRange(m, AFTI.core.time.parse(shop.hours.open), AFTI.core.time.parse(shop.hours.close));
}

/** Cobre → oro, plata y cobre. Sin platino: en las reglas y en la ficha los precios van en oro, y así se comparan. */
export const coins = cp => AFTI.wallet.fromCopper(cp, { below: "pp" });
export const formatCp = cp => AFTI.wallet.format(coins(cp));

/* ------------------------------------------------------------------ */
/*  Operaciones del GM                                                 */
/* ------------------------------------------------------------------ */

function sameItem(owned, sourceUuid, srcItem) {
  const cs = owned._stats?.compendiumSource ?? owned.flags?.core?.sourceId;
  const hidden = i => i.system?.identified === false;
  if (cs && cs === sourceUuid && hidden(owned) === hidden(srcItem)) return true;       // uno sin identificar no se junta con los que ya conoce
  return AFTI.core.utils.sameItem(owned, srcItem) && !owned.system?.container;
}

async function giveItem(actor, srcItem, sourceUuid, qty) {
  const existing = actor.items.find(i => sameItem(i, sourceUuid, srcItem));
  if (existing && "quantity" in (existing.system ?? {})) {
    await existing.update({ "system.quantity": (existing.system.quantity || 0) + qty }, stamp());
    return existing;
  }
  const data = srcItem.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "system.quantity", qty);
  foundry.utils.setProperty(data, "_stats.compendiumSource", sourceUuid);
  foundry.utils.setProperty(data, "system.equipped", false);
  const [created] = await actor.createEmbeddedDocuments("Item", [data], stamp());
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
    const money = coins(total);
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
    await saveShop(npc, { ...shop, items });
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

/** Venta de objetos del personaje a la tienda, en el GM activo. cart: [{itemId, qty}]. */
export async function gmSell({ shop: shopUuid, seller: sellerUuid, cart }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    const npc = await fromUuid(shopUuid);
    const seller = await fromUuid(sellerUuid);
    if (!npc || !seller) return { ok: false, reason: L("AFTI.SHOPY.Err.NotFound") };
    if (user && !user.isGM && !seller.testUserPermission(user, "OWNER")) return { ok: false, reason: L("AFTI.SHOPY.Err.NotOwner") };
    const shop = getShop(npc);
    if (!shop?.enabled) return { ok: false, reason: L("AFTI.SHOPY.Err.NoShop") };
    if (!isOpenNow(npc)) return { ok: false, reason: L("AFTI.SHOPY.Err.Closed") };
    if (!shop.buys) return { ok: false, reason: L("AFTI.SHOPY.Err.NoBuying") };
    if (repModifier(npc, seller) === null) return { ok: false, reason: L("AFTI.SHOPY.Err.RepRefuses") };

    // 1) Comprobaciones sin tocar nada.
    const wanted = new Map();
    for (const c of Array.isArray(cart) ? cart : []) {
      const n = Math.floor(Number(c.qty));
      if (!(n > 0)) return { ok: false, reason: L("AFTI.SHOPY.Err.BadQty") };
      wanted.set(c.itemId, (wanted.get(c.itemId) ?? 0) + n);
    }
    if (!wanted.size) return { ok: false, reason: L("AFTI.SHOPY.Err.EmptyCart") };
    const lines = [];
    for (const [id, n] of wanted) {
      const item = seller.items.get(id);
      if (!item) return { ok: false, reason: L("AFTI.SHOPY.Err.CantSell") };
      const have = item.system.quantity ?? 1;
      if (n > have) return { ok: false, reason: L("AFTI.SHOPY.Err.NotSoMany", { item: item.name, n: have }) };
      const o = offer(npc, item);
      if (o.reason) return { ok: false, reason: `${item.name}: ${L(`AFTI.SHOPY.No.${o.reason}`)}` };
      const cp = floorCp(o.unit * n);
      if (cp < 1) return { ok: false, reason: L("AFTI.SHOPY.Err.TooFew", { item: item.name }) };
      lines.push({ id, n, have, cp, name: item.name, entry: entryFor(shop, item)?.uuid });
    }
    const total = lines.reduce((t, l) => t + l.cp, 0);

    // 2) Objetos, dinero y existencias (si la tienda ya vende ese objeto).
    const gone = lines.filter(l => l.n >= l.have).map(l => l.id);
    const left = lines.filter(l => l.n < l.have).map(l => ({ _id: l.id, "system.quantity": l.have - l.n }));
    if (left.length) await seller.updateEmbeddedDocuments("Item", left, stamp());
    if (gone.length) await seller.deleteEmbeddedDocuments("Item", gone, stamp());
    await AFTI.wallet.earn(seller, coins(total), { reason: `${shop.name}: ${lines.map(l => `${l.n}× ${l.name}`).join(", ")}`, silent: true });
    const items = foundry.utils.deepClone(shop.items);
    let stocked = false;
    for (const l of lines) {
      const e = items.find(x => x.uuid === l.entry);
      if (e && e.stock !== -1) { e.stock += l.n; stocked = true; }
    }
    if (stocked) await saveShop(npc, { ...shop, items });
    const esc = AFTI.core.utils.escape;
    const list = lines.map(l => `<li>${l.n}× ${esc(l.name)} <span class="afti-muted">(${formatCp(l.cp)})</span></li>`).join("");
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: seller }),
      content: `<div class="afti-shopy-msg"><i class="fa-solid fa-hand-holding-dollar"></i> ${L("AFTI.SHOPY.Msg.sold", { seller: esc(seller.name), shop: esc(shop.name || npc.name), total: formatCp(total) })}<ul>${list}</ul></div>`
    });
    const result = { ok: true, total, qty: lines.reduce((t, l) => t + l.n, 0), lines: lines.map(l => ({ name: l.name, qty: l.n, total: l.cp })) };
    Hooks.callAll("afti.shopy.sale", npc, seller, result);
    AFTI.core.broadcast("afti-shopy.changed", { shop: shopUuid });
    return result;
  });
}

/** Regateo: el jugador tira Persuasión. El resultado sustituye al del intento anterior. */
export async function gmHaggle({ shop: shopUuid, actor: actorUuid, total }, { user } = {}) {
  return AFTI.core.gmQueue(async () => {
    const npc = await fromUuid(shopUuid);
    const actor = await fromUuid(actorUuid);
    const shop = getShop(npc);
    if (!shop?.enabled || !actor) return { ok: false, reason: L("AFTI.SHOPY.Err.NotFound") };
    if (user && !user.isGM && !actor.testUserPermission(user, "OWNER")) return { ok: false, reason: L("AFTI.SHOPY.Err.NotOwner") };
    const h = haggleOf(shop, actor);
    if (h.left < 1) return { ok: false, reason: L(h.tries ? "AFTI.SHOPY.Err.AlreadyHaggled" : "AFTI.SHOPY.Err.NoHaggle") };
    const t = Number(total) || 0;
    const discount = t >= 25 ? 0.2 : t >= 20 ? 0.15 : t >= 15 ? 0.1 : t < 8 ? -0.1 : 0;
    const haggle = { ...(shop.haggle ?? {}), [actor.id]: { discount, roll: t, used: h.used + 1, day: today() } };
    delete haggle.Actor;         // restos de las versiones que guardaban por uuid
    delete haggle.Scene;
    await saveShop(npc, { ...shop, haggle });
    Hooks.callAll("afti.shopy.haggle", npc, actor, { discount, roll: t });
    return { ok: true, discount, left: h.left - 1 };
  });
}

export async function restock(npc) {
  const shop = getShop(npc);
  if (!shop) return;
  const items = shop.items.map(e => ({ ...e, stock: e.stock === -1 ? -1 : Math.max(e.stock, e.maxStock ?? e.stock) }));
  await saveShop(npc, { ...shop, items, lastRestock: game.time.worldTime });
}

/** Todos los PNJ con datos de tienda: las fichas y los tokens que tienen la suya. */
export function keepers(scenes = game.scenes) {
  const out = game.actors.filter(a => rawShop(a));
  for (const scene of scenes) for (const t of scene?.tokens ?? []) {
    if (!t.actorLink && t._source.delta?.flags?.[MODULE_ID]?.shop && t.actor && keeper(t.actor) === t.actor) out.push(t.actor);
  }
  return out;
}

/** Reposición automática (GM activo, en afti.wclock.day). */
export async function autoRestock() {
  if (!game.user.isActiveGM) return;
  for (const npc of keepers()) {
    const shop = getShop(npc);
    if (!shop?.enabled || !shop.restockDays) continue;
    const days = (game.time.worldTime - (shop.lastRestock || 0)) / 86400;
    if (days >= shop.restockDays) await restock(npc);
  }
}

/* ------------------------------------------------------------------ */
/*  Botín: si muere el tendero, lo que tiene a la venta se puede saquear */
/* ------------------------------------------------------------------ */

/** Cuántas unidades se pueden saquear: las que hay, o las que diga el GM si son ilimitadas. */
export const lootQty = e => (e.stock === -1 ? Math.max(0, Math.floor(Number(e.lootQty ?? 1))) : Math.max(0, e.stock));

/** Fuente para Loot: son las mismas existencias de la tienda, así que siempre van a la par. */
export const lootSource = {
  /** ¿Ya sale como existencias? (objeto de su inventario puesto a la venta) */
  covers: (actor, item) => lootSource.items(actor).some(i => i.id.endsWith(`.Item.${item.id}`) && i.id.includes(actor.id)),
  items(actor) {
    const shop = getShop(actor);
    if (!shop?.enabled || !shop.lootStock) return [];
    return shop.items.map(e => {
      let doc = null;
      try { doc = fromUuidSync(e.uuid, { strict: false }); } catch { /* compendio sin activar */ }
      return doc ? { id: e.uuid, name: AFTI.core.utils.itemName(doc), tag: AFTI.core.utils.realNameTag(doc), img: doc.img, type: doc.type, qty: lootQty(e), price: "" } : null;
    }).filter(i => i?.qty > 0);
  },
  async data(actor, uuid) {
    const entry = getShop(actor)?.items.find(e => e.uuid === uuid);
    const item = entry ? await fromUuid(uuid) : null;
    if (!item) return null;
    const data = item.toObject();
    foundry.utils.setProperty(data, "system.quantity", lootQty(entry));
    foundry.utils.setProperty(data, "_stats.compendiumSource", uuid);
    return data;
  },
  remove: (actor, uuid, qty) => editShop(actor, shop => {
    const e = shop.items.find(x => x.uuid === uuid);
    if (!e) return false;
    if (e.stock === -1) e.lootQty = Math.max(0, lootQty(e) - qty);
    else e.stock = Math.max(0, e.stock - qty);
  })
};
