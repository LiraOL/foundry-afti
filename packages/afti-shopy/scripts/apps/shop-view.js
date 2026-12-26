import * as S from "../api.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const carts = new Map();      // tienda (y vendedor, al vender) -> Map(uuid o id -> cantidad), por cliente
const ui$ = { tab: "buy", search: "", type: "all", sellSearch: "", buyer: null, scroll: { buy: 0, sell: 0 } };
let latest = 0;               // solo se pinta el último dibujado pedido
let note = null;              // resultado de lo último que se hizo

/** El resultado sale dentro de la tienda: los avisos de Foundry tapan las pestañas y se llevan los clics. */
function tell(text, kind = "ok") {
  const mine = note = { text: String(text ?? ""), kind };
  setTimeout(() => {
    if (note !== mine) return;
    note = null;
    document.querySelector(".afti-shopy-note")?.remove();
  }, 6000);
}

function cartOf(key) {
  if (!carts.has(key)) carts.set(key, new Map());
  return carts.get(key);
}

/** Objetos del personaje para la pestaña de vender: primero los que la tienda quiere. */
function sellRows(npc, seller, cart) {
  const rows = seller ? S.sellable(seller).map(item => ({ item, have: item.system.quantity ?? 1, ...S.offer(npc, item) })) : [];
  for (const [id, n] of cart) {
    const r = rows.find(x => x.item.id === id);
    if (!r || r.reason || r.have < 1) cart.delete(id);
    else if (n > r.have) cart.set(id, r.have);
  }
  return rows.sort((a, b) => (!!a.reason - !!b.reason) || a.item.name.localeCompare(b.item.name));
}

/** Vista de tienda dentro de la escena de TalkTo (modo "shop"). */
export async function renderShopView(slot, state, overlay) {
  if (!slot) return;
  const turn = ++latest;
  // Tienda de la conversación: la elegida al abrirla o el primer PNJ con tienda.
  const npcs = (state.npcs ?? [{ actor: state.npc }]).map(n => fromUuidSync(n.actor)).filter(Boolean);
  const npc = fromUuidSync(state.shop ?? "") ?? npcs.find(a => S.isShop(a)) ?? npcs[0];
  const shop = S.getShop(npc);
  if (!shop?.enabled) {
    slot.innerHTML = `<p class="afti-empty">${L("AFTI.SHOPY.Err.NoShop")}</p>${game.user.isGM ? `<button type="button" class="afti-btn" data-s="edit"><i class="fa-solid fa-pen"></i> ${L("AFTI.SHOPY.Editor")}</button>` : ""}`;
    slot.querySelector("[data-s=edit]")?.addEventListener("click", () => AFTI.shopy.openEditor(npc));
    return;
  }
  const myUuid = AFTI.talkto.myActor(state);
  const buyer = game.user.isGM
    ? (fromUuidSync((state.participants.find(p => p.actor === ui$.buyer) ?? state.participants[0])?.actor ?? ""))
    : (myUuid && !npcs.some(a => a.uuid === myUuid) ? fromUuidSync(myUuid) : AFTI.core.utils.targetActor());
  const open = S.isOpenNow(npc);
  const showOOS = game.settings.get(S.MODULE_ID, "showOutOfStock");
  const cart = cartOf(npc.uuid);
  const esc = AFTI.core.utils.escape;

  // Lista de la tienda.
  const rows = [];
  const types = new Set();
  for (const e of shop.items) {
    const item = await fromUuid(e.uuid);
    if (!item) continue;
    types.add(item.type);
    if (!showOOS && e.stock === 0) continue;
    const price = await S.priceCp(npc, e, buyer);
    rows.push({ e, item, price });
  }
  const filtered = rows.filter(r => (ui$.type === "all" || r.item.type === ui$.type)
    && (!ui$.search || r.item.name.toLowerCase().includes(ui$.search.toLowerCase())));

  let total = 0;
  for (const [uuid, qty] of cart) {
    const r = rows.find(x => x.e.uuid === uuid);
    if (r && r.price !== null) total += r.price * qty;
  }
  if (turn !== latest) return;
  const haggle = S.haggleOf(shop, buyer);
  const { discount } = haggle;
  const dead = AFTI.core.utils.isDead(npc);
  const badge = discount ? `<span class="afti-badge ${discount > 0 ? "ok" : "danger"}" title="${L("AFTI.SHOPY.Haggle")}">${discount > 0 ? "−" : "+"}${Math.round(Math.abs(discount) * 100)}%</span>` : "";
  const haggleBtn = buyer && haggle.tries && (!game.user.isGM || haggle.used) ? `<button type="button" class="afti-btn small" data-s="haggle" ${haggle.left && open && !game.user.isGM ? "" : "disabled"}
    title="${L("AFTI.SHOPY.HaggleLeft", { n: haggle.left, max: haggle.tries })}"><i class="fa-solid fa-comments-dollar"></i> ${L("AFTI.SHOPY.Haggle")} (${haggle.left}/${haggle.tries})</button>` : "";

  const typeOpts = [`<option value="all">${L("AFTI.SHOPY.AllTypes")}</option>`,
    ...[...types].map(t => `<option value="${t}" ${ui$.type === t ? "selected" : ""}>${game.i18n.localize(CONFIG.Item.typeLabels?.[t] ?? t)}</option>`)].join("");

  const buyList = filtered.map(({ e, item, price }) => {
    const inCart = cart.get(e.uuid) ?? 0;
    const out = e.stock === 0;
    const full = S.fullPriceCp(npc, e, item, price, buyer);
    const cost = price === null ? L("AFTI.SHOPY.NotForYou")
      : full && full !== price ? `<s>${S.formatCp(full)}</s> <strong class="afti-shopy-${full > price ? "cheap" : "dear"}">${S.formatCp(price)}</strong>` : S.formatCp(price);
    return `<li class="${out ? "afti-shopy-out" : ""}" data-uuid="${e.uuid}">
      <img src="${item.img}"><span class="afti-grow"><strong>${esc(item.name)}</strong>${AFTI.core.utils.realNameTag(item)}<br>
      <span class="afti-muted">${cost} · ${e.stock === -1 ? "∞" : `${e.stock} ${L("AFTI.SHOPY.Left")}`}</span></span>
      ${inCart ? `<span class="afti-badge ok">×${inCart}</span>` : ""}
      <button type="button" class="afti-btn small" data-s="minus" ${inCart ? "" : "disabled"}><i class="fa-solid fa-minus"></i></button>
      <button type="button" class="afti-btn small primary" data-s="plus" ${out || price === null || !open ? "disabled" : ""}><i class="fa-solid fa-cart-plus"></i></button></li>`;
  }).join("");

  // Lista de venta (objetos del personaje).
  const tab = shop.buys ? ui$.tab : "buy";
  const selling = cartOf(`${npc.uuid}|${buyer?.uuid}`);
  const mine = tab === "sell" ? sellRows(npc, buyer, selling) : [];
  const refuses = S.repModifier(npc, buyer) === null;
  const canSell = open && !refuses;
  let gain = 0;
  for (const r of mine) if (selling.has(r.item.id)) gain += S.floorCp(r.unit * selling.get(r.item.id));
  const sellList = mine.filter(r => !ui$.sellSearch || r.item.name.toLowerCase().includes(ui$.sellSearch.toLowerCase())).map(({ item, have, unit, reason }) => {
    const n = selling.get(item.id) ?? 0;
    const pays = reason ? L(`AFTI.SHOPY.No.${reason}`)
      : S.floorCp(unit) > 0 ? `${L("AFTI.SHOPY.TheyPay")}: ${S.formatCp(S.floorCp(unit))}${have > 1 ? ` ${L("AFTI.SHOPY.Each")}` : ""}`
        : `${L("AFTI.SHOPY.TheyPay")}: ${L("AFTI.SHOPY.ForAll", { total: S.formatCp(S.floorCp(unit * have)), n: have })}`;
    const tag = item.system.equipped ? ` <span class="afti-badge warn">${L("AFTI.SHOPY.Equipped")}</span>` : "";
    const off = v => (canSell && v ? "" : "disabled");
    return `<li class="${reason ? "afti-shopy-out" : ""}" data-item="${item.id}" data-have="${have}"><img src="${item.img}">
      <span class="afti-grow"><strong>${esc(item.name)}</strong>${AFTI.core.utils.realNameTag(item)} <span class="afti-muted">×${have}</span>${tag}<br><span class="afti-muted">${pays}</span></span>
      ${reason ? "" : `<button type="button" class="afti-btn small" data-s="less" ${off(n > 0)}><i class="fa-solid fa-minus"></i></button>
      <input type="number" class="afti-shopy-qty" data-s="qty" value="${n}" min="0" max="${have}" aria-label="${L("AFTI.SHOPY.Sell")}" ${off(true)}>
      <button type="button" class="afti-btn small primary" data-s="more" ${off(n < have)}><i class="fa-solid fa-plus"></i></button>
      ${have > 1 ? `<button type="button" class="afti-btn small" data-s="all" ${off(n < have)}>${L("AFTI.SHOPY.All")}</button>` : ""}`}</li>`;
  }).join("");

  const buyerSelect = game.user.isGM ? `<select data-s="buyer">${state.participants.map(p => {
    const a = fromUuidSync(p.actor);
    return a ? `<option value="${a.uuid}" ${a === buyer ? "selected" : ""}>${esc(a.name)}</option>` : "";
  }).join("")}</select>` : "";

  const noteLine = note?.text ? `<p class="afti-shopy-note ${note.kind}" role="status">${esc(note.text)}</p>` : "";
  // Si no habla el idioma del tendero, se le dice por qué le sale más caro.
  const lang = buyer && S.languageModifier(npc, buyer, shop) > 1 ? S.shopLanguage(npc, shop) : "";
  const langLine = lang ? `<p class="afti-hint afti-shopy-lang"><i class="fa-solid fa-language"></i> ${esc(L("AFTI.SHOPY.LanguageNote", { lang: AFTI.talkto.languages.label(lang), pct: Math.round(Number(shop.languageMarkup) || 0) }))}</p>` : "";
  slot.innerHTML = `
    <div class="afti-shopy-view">
      <div class="afti-row">
        <h3 class="afti-title afti-grow"><i class="fa-solid fa-store"></i> ${esc(shop.name || npc.name)}</h3>
        <span class="afti-badge ${open ? "ok" : "danger"}">${L(dead ? "AFTI.SHOPY.Dead" : open ? "AFTI.SHOPY.Open" : "AFTI.SHOPY.Closed")}${shop.hours && !dead ? ` · ${shop.hours.open}–${shop.hours.close}` : ""}</span>
        ${buyerSelect}
        ${buyer ? `<span><i class="fa-solid fa-sack-dollar"></i> ${AFTI.wallet.format(AFTI.wallet.balance(buyer))}</span>` : ""}
        ${game.user.isGM ? `<button type="button" class="afti-btn small" data-s="edit" title="${L("AFTI.SHOPY.Editor")}"><i class="fa-solid fa-pen"></i></button>` : ""}
      </div>
      ${shop.buys ? `<div class="afti-row afti-shopy-tabs">
        <button type="button" class="afti-btn ${tab === "buy" ? "primary" : ""}" data-s="tab" data-tab="buy"><i class="fa-solid fa-cart-shopping"></i> ${L("AFTI.SHOPY.Buy")}</button>
        <button type="button" class="afti-btn ${tab === "sell" ? "primary" : ""}" data-s="tab" data-tab="sell"><i class="fa-solid fa-hand-holding-dollar"></i> ${L("AFTI.SHOPY.Sell")}</button>
      </div>` : ""}
      ${langLine}
      ${tab === "buy" ? `
        <div class="afti-row">
          <input type="search" data-s="search" class="afti-grow" placeholder="${L("AFTI.SHOPY.Search")}" value="${esc(ui$.search)}">
          <select data-s="type">${typeOpts}</select>
        </div>
        <ul class="afti-list afti-shopy-list">${buyList || `<li class="afti-empty">${L("AFTI.SHOPY.Empty")}</li>`}</ul>
        ${noteLine}<div class="afti-row afti-shopy-cart">
          <span class="afti-grow"><strong>${L("AFTI.SHOPY.Total")}:</strong> ${S.formatCp(total)} ${badge}</span>
          ${haggleBtn}
          <button type="button" class="afti-btn small" data-s="clear" ${cart.size ? "" : "disabled"}><i class="fa-solid fa-trash"></i></button>
          <button type="button" class="afti-btn primary" data-s="checkout" ${cart.size && open && buyer ? "" : "disabled"}><i class="fa-solid fa-check"></i> ${L("AFTI.SHOPY.Checkout")}</button>
        </div>` : `
        <input type="search" data-s="sellSearch" placeholder="${L("AFTI.SHOPY.Search")}" value="${esc(ui$.sellSearch)}">
        ${refuses ? `<p class="afti-empty">${L("AFTI.SHOPY.Err.RepRefuses")}</p>` : ""}
        <ul class="afti-list afti-shopy-list">${sellList || `<li class="afti-empty">${L(buyer ? "AFTI.SHOPY.NothingToSell" : "AFTI.SHOPY.NoSeller")}</li>`}</ul>
        ${noteLine}<div class="afti-row afti-shopy-cart">
          <span class="afti-grow"><strong>${L("AFTI.SHOPY.YouGet")}:</strong> ${S.formatCp(gain)} ${discount ? `<span class="afti-badge ${discount > 0 ? "ok" : "danger"}" title="${L("AFTI.SHOPY.Haggle")}">${discount > 0 ? "+" : "−"}${Math.round(Math.abs(discount) * 100)}%</span>` : ""}</span>
          ${haggleBtn}
          <button type="button" class="afti-btn small" data-s="clearSell" ${selling.size ? "" : "disabled"}><i class="fa-solid fa-trash"></i></button>
          <button type="button" class="afti-btn primary" data-s="sell" ${selling.size && canSell ? "" : "disabled"}><i class="fa-solid fa-hand-holding-dollar"></i> ${L("AFTI.SHOPY.Sell")}</button>
        </div>`}
    </div>`;

  // La lista no vuelve arriba cada vez que se cambia una cantidad.
  const listEl = slot.querySelector(".afti-shopy-list");
  listEl.scrollTop = ui$.scroll[tab];
  listEl.addEventListener("scroll", () => { ui$.scroll[tab] = listEl.scrollTop; });

  // La ventana puede haberse vuelto a dibujar mientras tanto: se usa el hueco que esté a la vista.
  const rerender = () => renderShopView(overlay?.element?.querySelector(".afti-talkto-mode") ?? slot, AFTI.talkto.state(), overlay);
  const on = (sel, ev, fn) => slot.querySelectorAll(`[data-s=${sel}]`).forEach(el => el.addEventListener(ev, fn));
  on("tab", "click", ev => { note = null; ui$.tab = ev.currentTarget.dataset.tab; rerender(); });
  on("search", "change", ev => { ui$.search = ev.currentTarget.value; rerender(); });
  on("type", "change", ev => { ui$.type = ev.currentTarget.value; rerender(); });
  on("buyer", "change", ev => { ui$.buyer = ev.currentTarget.value; rerender(); });
  on("edit", "click", () => AFTI.shopy.openEditor(npc));
  on("plus", "click", ev => {
    const uuid = ev.currentTarget.closest("[data-uuid]").dataset.uuid;
    const entry = shop.items.find(x => x.uuid === uuid);
    const n = (cart.get(uuid) ?? 0) + 1;
    if (entry.stock !== -1 && n > entry.stock) { tell(L("AFTI.SHOPY.Err.NoStockShort"), "warn"); return rerender(); }
    cart.set(uuid, n); rerender();
  });
  on("minus", "click", ev => {
    const uuid = ev.currentTarget.closest("[data-uuid]").dataset.uuid;
    const n = (cart.get(uuid) ?? 0) - 1;
    if (n <= 0) cart.delete(uuid); else cart.set(uuid, n);
    rerender();
  });
  on("clear", "click", () => { cart.clear(); rerender(); });
  on("checkout", "click", async ev => {
    ev.currentTarget.disabled = true;
    const list = [...cart.entries()].map(([uuid, qty]) => ({ uuid, qty }));
    try {
      const res = await AFTI.shopy.buy(npc, buyer, list);
      if (res?.ok) {
        cart.clear();
        tell(L("AFTI.SHOPY.Bought", { total: S.formatCp(res.total) }));
      } else tell(res?.reason ?? L("AFTI.SHOPY.Err.Generic"), "warn");
    } catch (err) { tell(err.message, "warn"); }
    rerender();
  });
  on("sellSearch", "change", ev => { ui$.sellSearch = ev.currentTarget.value; rerender(); });
  const setQty = (el, fn) => {
    const { item, have } = el.closest("[data-item]").dataset;
    const n = Math.min(Number(have), Math.max(0, Math.floor(fn(selling.get(item) ?? 0, Number(have))) || 0));
    if (n) selling.set(item, n); else selling.delete(item);
    rerender();
  };
  on("less", "click", ev => setQty(ev.currentTarget, n => n - 1));
  on("more", "click", ev => setQty(ev.currentTarget, n => n + 1));
  on("all", "click", ev => setQty(ev.currentTarget, (n, have) => have));
  on("qty", "change", ev => setQty(ev.currentTarget, () => Number(ev.currentTarget.value)));
  on("clearSell", "click", () => { selling.clear(); rerender(); });
  on("sell", "click", async ev => {
    ev.currentTarget.disabled = true;
    try {
      const res = await AFTI.shopy.sell(npc, buyer, [...selling].map(([itemId, qty]) => ({ itemId, qty })));
      if (res?.ok) {
        selling.clear();
        tell(L("AFTI.SHOPY.Sold", { total: S.formatCp(res.total) }));
      } else tell(res?.reason ?? L("AFTI.SHOPY.Err.Generic"), "warn");
    } catch (err) { tell(err.message, "warn"); }
    rerender();
  });
  on("haggle", "click", async ev => {
    const btn = ev.currentTarget;
    btn.disabled = true;                    // un intento por pulsación
    const rolls = await buyer.rollSkill({ skill: "per" });
    const t = rolls?.[0]?.total;
    if (!Number.isFinite(t)) { btn.disabled = false; return; }
    const res = await AFTI.shopy.haggle(npc, buyer, t).catch(e => ({ ok: false, reason: e.message }));
    const pct = Math.round(Math.abs(res?.discount ?? 0) * 100);
    if (!res?.ok) tell(res?.reason ?? L("AFTI.SHOPY.Err.Generic"), "warn");
    else tell(res.discount > 0 ? L("AFTI.SHOPY.HaggleWin", { pct }) : res.discount < 0 ? L("AFTI.SHOPY.HaggleLose", { pct }) : L("AFTI.SHOPY.HaggleNone"), res.discount < 0 ? "warn" : "ok");
    rerender();
  });
}
