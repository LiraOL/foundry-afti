import * as S from "../api.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const carts = new Map();      // shopUuid -> Map(uuid -> qty), por cliente
const ui$ = { tab: "buy", search: "", type: "all" };

function cartOf(shopUuid) {
  if (!carts.has(shopUuid)) carts.set(shopUuid, new Map());
  return carts.get(shopUuid);
}

/** Vista de tienda dentro de la escena de TalkTo (modo "shop"). */
export async function renderShopView(slot, state, overlay) {
  if (!slot) return;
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
    ? (fromUuidSync(slot.dataset.buyer ?? "") ?? fromUuidSync(state.participants[0]?.actor ?? ""))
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
  const discount = buyer ? shop.haggle?.[buyer.uuid]?.discount : null;

  const typeOpts = [`<option value="all">${L("AFTI.SHOPY.AllTypes")}</option>`,
    ...[...types].map(t => `<option value="${t}" ${ui$.type === t ? "selected" : ""}>${game.i18n.localize(CONFIG.Item.typeLabels?.[t] ?? t)}</option>`)].join("");

  const buyList = filtered.map(({ e, item, price }) => {
    const inCart = cart.get(e.uuid) ?? 0;
    const out = e.stock === 0;
    return `<li class="${out ? "afti-shopy-out" : ""}" data-uuid="${e.uuid}">
      <img src="${item.img}"><span class="afti-grow"><strong>${esc(item.name)}</strong><br>
      <span class="afti-muted">${price === null ? L("AFTI.SHOPY.NotForYou") : S.formatCp(price)} · ${e.stock === -1 ? "∞" : `${e.stock} ${L("AFTI.SHOPY.Left")}`}</span></span>
      ${inCart ? `<span class="afti-badge ok">×${inCart}</span>` : ""}
      <button type="button" class="afti-btn small" data-s="minus" ${inCart ? "" : "disabled"}><i class="fa-solid fa-minus"></i></button>
      <button type="button" class="afti-btn small primary" data-s="plus" ${out || price === null || !open ? "disabled" : ""}><i class="fa-solid fa-cart-plus"></i></button></li>`;
  }).join("");

  // Lista de venta (objetos del comprador).
  const sellItems = buyer ? buyer.items.filter(i => S.SELLABLE.includes(i.type) && S.basePriceCp(i) > 0) : [];
  const sellList = sellItems.map(i => `<li data-item="${i.id}"><img src="${i.img}"><span class="afti-grow"><strong>${esc(i.name)}</strong>
      <span class="afti-muted">×${i.system.quantity ?? 1}</span><br><span class="afti-muted">${L("AFTI.SHOPY.TheyPay")}: ${S.formatCp(S.sellPriceCp(npc, i, 1))}</span></span>
      <button type="button" class="afti-btn small" data-s="sell" ${open ? "" : "disabled"}><i class="fa-solid fa-hand-holding-dollar"></i> ${L("AFTI.SHOPY.Sell")}</button></li>`).join("");

  const buyerSelect = game.user.isGM ? `<select data-s="buyer">${state.participants.map(p => {
    const a = fromUuidSync(p.actor);
    return a ? `<option value="${a.uuid}" ${a === buyer ? "selected" : ""}>${esc(a.name)}</option>` : "";
  }).join("")}</select>` : "";

  slot.innerHTML = `
    <div class="afti-shopy-view">
      <div class="afti-row spread">
        <h3 class="afti-title"><i class="fa-solid fa-store"></i> ${esc(shop.name || npc.name)}</h3>
        <span class="afti-badge ${open ? "ok" : "danger"}">${L(open ? "AFTI.SHOPY.Open" : "AFTI.SHOPY.Closed")}${shop.hours ? ` · ${shop.hours.open}–${shop.hours.close}` : ""}</span>
      </div>
      <div class="afti-row">
        <button type="button" class="afti-btn small ${ui$.tab === "buy" ? "active" : ""}" data-s="tab" data-tab="buy"><i class="fa-solid fa-cart-shopping"></i> ${L("AFTI.SHOPY.Buy")}</button>
        <button type="button" class="afti-btn small ${ui$.tab === "sell" ? "active" : ""}" data-s="tab" data-tab="sell"><i class="fa-solid fa-coins"></i> ${L("AFTI.SHOPY.Sell")}</button>
        ${buyerSelect}
        ${buyer ? `<span class="afti-muted afti-grow" style="text-align:right"><i class="fa-solid fa-sack-dollar"></i> ${AFTI.wallet.format(AFTI.wallet.balance(buyer))}</span>` : ""}
        ${game.user.isGM ? `<button type="button" class="afti-btn small" data-s="edit" title="${L("AFTI.SHOPY.Editor")}"><i class="fa-solid fa-pen"></i></button>` : ""}
      </div>
      ${ui$.tab === "buy" ? `
        <div class="afti-row">
          <input type="search" data-s="search" class="afti-grow" placeholder="${L("AFTI.SHOPY.Search")}" value="${esc(ui$.search)}">
          <select data-s="type">${typeOpts}</select>
        </div>
        <ul class="afti-list afti-shopy-list">${buyList || `<li class="afti-empty">${L("AFTI.SHOPY.Empty")}</li>`}</ul>
        <div class="afti-row afti-shopy-cart">
          <span class="afti-grow"><strong>${L("AFTI.SHOPY.Total")}:</strong> ${S.formatCp(total)}
            ${discount ? `<span class="afti-badge ${discount > 0 ? "ok" : "danger"}">${discount > 0 ? "−" : "+"}${Math.round(Math.abs(discount) * 100)}%</span>` : ""}</span>
          ${!game.user.isGM && buyer && !discount ? `<button type="button" class="afti-btn small" data-s="haggle"><i class="fa-solid fa-comments-dollar"></i> ${L("AFTI.SHOPY.Haggle")}</button>` : ""}
          <button type="button" class="afti-btn small" data-s="clear" ${cart.size ? "" : "disabled"}><i class="fa-solid fa-trash"></i></button>
          <button type="button" class="afti-btn primary" data-s="checkout" ${cart.size && open && buyer ? "" : "disabled"}><i class="fa-solid fa-check"></i> ${L("AFTI.SHOPY.Checkout")}</button>
        </div>` : `
        <ul class="afti-list afti-shopy-list">${sellList || `<li class="afti-empty">${L("AFTI.SHOPY.NothingToSell")}</li>`}</ul>`}
    </div>`;

  const rerender = () => renderShopView(slot, AFTI.talkto.state(), overlay);
  const on = (sel, ev, fn) => slot.querySelectorAll(`[data-s=${sel}]`).forEach(el => el.addEventListener(ev, fn));
  on("tab", "click", ev => { ui$.tab = ev.currentTarget.dataset.tab; rerender(); });
  on("search", "change", ev => { ui$.search = ev.currentTarget.value; rerender(); });
  on("type", "change", ev => { ui$.type = ev.currentTarget.value; rerender(); });
  on("buyer", "change", ev => { slot.dataset.buyer = ev.currentTarget.value; rerender(); });
  on("edit", "click", () => AFTI.shopy.openEditor(npc));
  on("plus", "click", ev => {
    const uuid = ev.currentTarget.closest("[data-uuid]").dataset.uuid;
    const entry = shop.items.find(x => x.uuid === uuid);
    const n = (cart.get(uuid) ?? 0) + 1;
    if (entry.stock !== -1 && n > entry.stock) return ui.notifications.warn(L("AFTI.SHOPY.Err.NoStockShort"));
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
        ui.notifications.info(L("AFTI.SHOPY.Bought", { total: S.formatCp(res.total) }));
      } else ui.notifications.warn(res?.reason ?? L("AFTI.SHOPY.Err.Generic"));
    } catch (err) { ui.notifications.error(err.message); }
    rerender();
  });
  on("sell", "click", async ev => {
    const itemId = ev.currentTarget.closest("[data-item]").dataset.item;
    const item = buyer.items.get(itemId);
    let qty = 1;
    if ((item.system.quantity ?? 1) > 1) {
      qty = await foundry.applications.api.DialogV2.prompt({
        window: { title: L("AFTI.SHOPY.Sell") }, rejectClose: false,
        content: `<p>${esc(item.name)}</p><input type="number" name="qty" value="1" min="1" max="${item.system.quantity}" class="afti-input-big" autofocus>`,
        ok: { label: L("AFTI.SHOPY.Sell"), callback: (e, b) => Number(b.form.elements.qty.value) }
      });
      if (!qty) return;
    }
    try {
      const res = await AFTI.shopy.sell(npc, buyer, itemId, qty);
      if (!res?.ok) ui.notifications.warn(res?.reason ?? L("AFTI.SHOPY.Err.Generic"));
    } catch (err) { ui.notifications.error(err.message); }
    rerender();
  });
  on("haggle", "click", async () => {
    const rolls = await buyer.rollSkill({ skill: "per" });
    const t = rolls?.[0]?.total;
    if (!Number.isFinite(t)) return;
    const res = await AFTI.shopy.haggle(npc, buyer, t).catch(e => ({ ok: false, reason: e.message }));
    if (!res?.ok) return ui.notifications.warn(res?.reason ?? "");
    const pct = Math.round(Math.abs(res.discount) * 100);
    ui.notifications.info(res.discount > 0 ? L("AFTI.SHOPY.HaggleWin", { pct }) : res.discount < 0 ? L("AFTI.SHOPY.HaggleLose", { pct }) : L("AFTI.SHOPY.HaggleNone"));
    rerender();
  });
}
