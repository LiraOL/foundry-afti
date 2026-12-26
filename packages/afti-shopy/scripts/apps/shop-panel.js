import * as S from "../api.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const on = v => (v ? "checked" : "");

/** Idioma del tendero: si no lo hablas, sube el precio. Solo con los idiomas de TalkTo (Polyglot). */
function languageRow(shop) {
  const Lang = AFTI.core.has("afti-talkto") && AFTI.talkto.languages?.active?.() ? AFTI.talkto.languages : null;
  if (!Lang) return "";
  const esc = AFTI.core.utils.escape;
  const list = Lang.choices(null).others;
  const opt = (v, label) => `<option value="${esc(v)}" ${v === (shop.language ?? "") ? "selected" : ""}>${esc(label)}</option>`;
  return `<div class="afti-row">
    <label>${L("AFTI.SHOPY.Language")} <select data-f="language">${opt("", L("AFTI.SHOPY.LanguageNone"))}${opt("npc", L("AFTI.SHOPY.LanguageNpc"))}${list.map(l => opt(l.id, l.label)).join("")}</select></label>
    <label>${L("AFTI.SHOPY.LanguageMarkup")} <input type="number" data-f="languageMarkup" data-k="langPct" value="${shop.languageMarkup ?? 25}" min="0" step="1" style="width:4.5rem" ${shop.language ? "" : "disabled"}> %</label>
  </div>`;
}

/** Cuánto cambia el precio con la reputación en esta tienda (vacío: la tabla de Rep). */
function repRow(shop) {
  if (!AFTI.core.has("afti-rep")) return "";
  const table = AFTI.rep.prices?.() ?? {};
  const pct = m => (m === null || m === undefined ? "" : `${Math.round((Number(m) - 1) * 100)}`);
  const cells = ["wary", "friendly", "ally"].map(t => `<label>${AFTI.core.utils.escape(AFTI.rep.tierLabel(t))}
    <input type="number" data-f="rep" data-tier="${t}" data-k="rep-${t}" value="${shop.rep?.[t] ?? ""}" placeholder="${pct(table[t])}" step="1" min="-100" style="width:4.5rem"> %</label>`).join("");
  return `<div class="afti-row afti-shopy-rep"><strong>${L("AFTI.SHOPY.RepTitle")}</strong>${cells}</div><p class="afti-hint">${L("AFTI.SHOPY.RepHint")}</p>`;
}

/** Pestaña «Tienda» de un PNJ (en su ficha o en la ventana de Afti). Todo se guarda al momento. */
export async function renderShopPanel(body, npc, host) {
  const esc = AFTI.core.utils.escape;
  const shop = S.getShop(npc) ?? S.defaultShop(npc);
  const defaultIcon = game.settings.get(S.MODULE_ID, "shopIcon");
  const base = npc.isToken ? game.actors.get(npc.token.actorId) : null;
  const shared = !!base && S.keeper(npc) === base;
  const own = !!base && !shared && shop.own;

  const items = await Promise.all(shop.items.map(async e => ({ e, item: await fromUuid(e.uuid).catch(() => null) })));
  const rows = items.map(({ e, item }) => {
    const infinite = e.stock === -1, k = e.uuid;
    return `<li data-uuid="${esc(e.uuid)}" class="${item ? "" : "afti-shopy-out"}">
      <img src="${item?.img ?? "icons/svg/hazard.svg"}" alt="">
      <span class="afti-grow"><strong>${item ? esc(item.name) : L("AFTI.SHOPY.Missing")}</strong>${AFTI.core.utils.realNameTag(item)}<br>
        <span class="afti-muted">${item ? `${L("AFTI.SHOPY.Base")}: ${S.formatCp(S.basePriceCp(item))}` : esc(e.uuid)}</span></span>
      <label title="${L("AFTI.SHOPY.PriceHint")}">${L("AFTI.SHOPY.Price")} <input type="number" data-f="price" data-k="price-${k}" value="${e.price ?? ""}" step="any" min="0" placeholder="auto" style="width:5rem"></label>
      <label>${L("AFTI.SHOPY.Stock")} <input type="number" data-f="stock" data-k="stock-${k}" value="${infinite ? "" : e.stock}" placeholder="${infinite ? "∞" : ""}" min="0" step="1" style="width:3.5rem" ${infinite ? "disabled" : ""}></label>
      <label title="${L("AFTI.SHOPY.MaxHint")}">${L("AFTI.SHOPY.Max")} <input type="number" data-f="maxStock" data-k="max-${k}" value="${infinite ? "" : e.maxStock ?? ""}" placeholder="${infinite ? "∞" : ""}" min="0" step="1" style="width:3.5rem" ${infinite ? "disabled" : ""}></label>
      <label title="${L("AFTI.SHOPY.Unlimited")}"><input type="checkbox" data-f="unlimited" ${on(infinite)}> ∞</label>
      ${item && AFTI.loot?.mystery?.canHide(item) ? `<button type="button" class="afti-btn small" data-do="mystery" title="${L("AFTI.LOOT.Mystery.Title")}"><i class="fa-solid fa-question"></i></button>` : ""}
      <button type="button" class="afti-btn small danger" data-do="remove" title="${L("AFTI.CORE.Delete")}"><i class="fa-solid fa-trash"></i></button></li>`;
  }).join("");

  const types = S.SELLABLE.map(t => `<label><input type="checkbox" data-type="${t}" ${on(!shop.buyTypes || shop.buyTypes.includes(t))}> ${L(CONFIG.Item.typeLabels?.[t] ?? t)}</label>`).join("");

  body.innerHTML = `
    <div class="afti-row">
      <label><input type="checkbox" data-f="enabled" ${on(shop.enabled)}> <strong>${L("AFTI.SHOPY.Enabled")}</strong></label>
      <input type="text" data-f="name" data-k="name" value="${esc(shop.name)}" class="afti-grow" placeholder="${L("AFTI.SHOPY.Name")}">
    </div>
    ${base ? `<label class="afti-row afti-hint" title="${L("AFTI.SHOPY.OwnHint")}"><input type="checkbox" data-do="own" ${on(own)} ${shared || own ? "" : "disabled"}>
      ${shared ? L("AFTI.SHOPY.Shared", { name: esc(base.name) }) : L("AFTI.SHOPY.Own")}</label>` : ""}

    <fieldset class="afti-fieldset afti-shopy-stock">
      <legend>${L("AFTI.SHOPY.ForSale")} (${shop.items.length})</legend>
      <div class="afti-drop" data-drop>
        <div class="afti-row">
          <button type="button" class="afti-btn primary" data-do="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.CORE.Items.Title")}</button>
          <span class="afti-drop-hint afti-grow"><i class="fa-solid fa-hand-pointer"></i> ${L("AFTI.SHOPY.DropHere")}</span>
          <button type="button" class="afti-btn small" data-do="restock" title="${L("AFTI.SHOPY.Restock")}"><i class="fa-solid fa-boxes-stacked"></i></button>
        </div>
        <ul class="afti-list afti-shopy-items">${rows || `<li class="afti-empty">${L("AFTI.SHOPY.Empty")}</li>`}</ul>
      </div>
    </fieldset>

    <fieldset class="afti-fieldset">
      <legend>${L("AFTI.SHOPY.Prices")}</legend>
      <div class="afti-row">
        <label>${L("AFTI.SHOPY.Multiplier")} <input type="number" data-f="priceMultiplier" data-k="mult" value="${shop.priceMultiplier}" step="any" min="0" style="width:5rem"></label>
        <label title="${L("AFTI.SHOPY.HaggleHint")}">${L("AFTI.SHOPY.HaggleTries")} <input type="number" data-f="haggleTries" data-k="tries" value="${shop.haggleTries}" min="0" step="1" style="width:4rem"></label>
        <button type="button" class="afti-btn small" data-do="resetHaggle" ${foundry.utils.isEmpty(shop.haggle ?? {}) ? "disabled" : ""}><i class="fa-solid fa-rotate-left"></i> ${L("AFTI.SHOPY.ResetHaggle")}</button>
      </div>
      ${languageRow(shop)}${repRow(shop)}
    </fieldset>

    <fieldset class="afti-fieldset">
      <legend>${L("AFTI.SHOPY.BuysTitle")}</legend>
      <div class="afti-row">
        <label><input type="checkbox" data-f="buys" ${on(shop.buys)}> <strong>${L("AFTI.SHOPY.Buys")}</strong></label>
        <label>${L("AFTI.SHOPY.SellRatio")} <input type="number" data-f="sellPct" data-k="sellPct" value="${Math.round(shop.sellRatio * 100)}" step="1" min="0" max="100" style="width:4.5rem"> ${L("AFTI.SHOPY.OfPrice")}</label>
      </div>
      <div class="afti-row afti-shopy-types">${types}</div>
    </fieldset>

    <fieldset class="afti-fieldset">
      <legend>${L("AFTI.SHOPY.When")}</legend>
      <div class="afti-row">
        <label><input type="checkbox" data-f="hoursOn" ${on(shop.hours)}> ${L("AFTI.SHOPY.Hours")}</label>
        <input type="text" data-f="open" data-k="open" value="${esc(shop.hours?.open ?? "08:00")}" style="width:5rem" ${shop.hours ? "" : "disabled"}><span>–</span>
        <input type="text" data-f="close" data-k="close" value="${esc(shop.hours?.close ?? "19:00")}" style="width:5rem" ${shop.hours ? "" : "disabled"}>
        ${AFTI.core.has("afti-wclock") ? "" : `<span class="afti-hint">${L("AFTI.SHOPY.HoursHint")}</span>`}
        <label>${L("AFTI.SHOPY.RestockDays")} <input type="number" data-f="restockDays" data-k="restockDays" value="${shop.restockDays ?? ""}" min="0" step="1" style="width:4rem"></label>
      </div>
      <div class="afti-row" title="${L("AFTI.SHOPY.IconHint")}">
        <img src="${esc(shop.icon || defaultIcon)}" class="afti-shopy-icon-prev" alt=""><span>${L("AFTI.SHOPY.Icon")}</span>
        <input type="text" data-f="icon" data-k="icon" value="${esc(shop.icon)}" placeholder="${esc(defaultIcon)}" class="afti-grow">
        <button type="button" class="afti-btn small" data-do="browse"><i class="fa-solid fa-file-import"></i></button>
      </div>
    </fieldset>`;

  /* Guardar: cada campo cambia solo lo suyo sobre lo que haya guardado (los jugadores pueden estar comprando). */
  const edit = fn => host.run(() => S.editShop(npc, fn));
  const num = v => (v === "" ? null : Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : null);
  const whole = v => Math.floor(num(v) ?? 0);
  const fields = {
    enabled: (s, el) => { s.enabled = el.checked; },
    name: (s, el) => { s.name = el.value.trim(); },
    icon: (s, el) => { s.icon = el.value.trim(); },
    priceMultiplier: (s, el) => { s.priceMultiplier = num(el.value) ?? 1; },
    haggleTries: (s, el) => { s.haggleTries = whole(el.value); },
    buys: (s, el) => { s.buys = el.checked; },
    sellPct: (s, el) => { s.sellRatio = Math.min(1, (num(el.value) ?? 0) / 100); },
    hoursOn: (s, el) => { s.hours = el.checked ? { open: "08:00", close: "19:00" } : null; },
    open: (s, el) => { if (s.hours && AFTI.core.time.parse(el.value) !== null) s.hours.open = el.value.trim(); },
    close: (s, el) => { if (s.hours && AFTI.core.time.parse(el.value) !== null) s.hours.close = el.value.trim(); },
    restockDays: (s, el) => { s.restockDays = num(el.value) || null; },
    language: (s, el) => { s.language = el.value; },
    languageMarkup: (s, el) => { s.languageMarkup = num(el.value) ?? 0; },
    rep: (s, el) => {
      const v = el.value.trim() === "" || !Number.isFinite(Number(el.value)) ? null : Math.max(-100, Number(el.value));
      s.rep = { ...(s.rep ?? {}), [el.dataset.tier]: v };
    }
  };
  const entryFields = {
    price: (e, el) => { e.price = num(el.value); },
    stock: (e, el) => { e.stock = whole(el.value); e.maxStock = Math.max(e.maxStock ?? 0, e.stock); },
    maxStock: (e, el) => { e.maxStock = whole(el.value); },
    unlimited: (e, el) => { e.stock = e.maxStock = el.checked ? -1 : 1; }
  };
  body.querySelectorAll("[data-f]").forEach(el => el.addEventListener("change", () => {
    const uuid = el.closest("[data-uuid]")?.dataset.uuid;
    edit(s => {
      if (!uuid) return fields[el.dataset.f](s, el);
      const e = s.items.find(x => x.uuid === uuid);
      return e ? entryFields[el.dataset.f](e, el) : false;
    });
  }));
  body.querySelectorAll("[data-type]").forEach(el => el.addEventListener("change", () => {
    const list = [...body.querySelectorAll("[data-type]:checked")].map(x => x.dataset.type);
    edit(s => { s.buyTypes = list.length === S.SELLABLE.length ? null : list; });
  }));

  const add = async uuids => {
    const docs = (await Promise.all(uuids.map(u => fromUuid(u).catch(() => null)))).filter(i => S.SELLABLE.includes(i?.type));
    if (!docs.length) return ui.notifications.warn(L("AFTI.SHOPY.NotPhysical"));
    await edit(s => {
      for (const { uuid } of docs) {
        const e = s.items.find(x => x.uuid === uuid);
        if (!e) s.items.push({ uuid, price: null, stock: 1, maxStock: 1 });
        else if (e.stock !== -1) { e.stock += 1; e.maxStock = Math.max(e.maxStock ?? 0, e.stock); }
      }
    });
    ui.notifications.info(L("AFTI.SHOPY.Added", { n: docs.length }));
  };
  AFTI.core.ui.dropZone(body.querySelector("[data-drop]"), add);

  const doing = {
    add: async () => { const uuids = await AFTI.core.ui.pickItems(); if (uuids.length) await add(uuids); },
    remove: el => { const { uuid } = el.closest("[data-uuid]").dataset; edit(s => { s.items = s.items.filter(x => x.uuid !== uuid); }); },
    /** Uno de un compendio cerrado se copia al mundo, y la tienda vende la copia. */
    mystery: async el => {
      const { uuid } = el.closest("[data-uuid]").dataset, item = await AFTI.loot.mystery.edit(await fromUuid(uuid));
      if (item && item.uuid !== uuid) await edit(s => { for (const e of s.items) if (e.uuid === uuid) e.uuid = item.uuid; });
      else if (item) host.draw();
    },
    restock: () => host.run(() => S.restock(npc)),
    resetHaggle: () => edit(s => { s.haggle = null; }),
    own: el => host.run(() => S.setOwn(npc, el.checked)),
    browse: () => new foundry.applications.apps.FilePicker.implementation({
      type: "image", current: shop.icon || defaultIcon, callback: path => edit(s => { s.icon = path; })
    }).render({ force: true })
  };
  body.querySelectorAll("[data-do]").forEach(el => el.addEventListener(el.type === "checkbox" ? "change" : "click", () => doing[el.dataset.do](el)));
}

/** En la pestaña «Botín»: lo que tiene a la venta, que también se puede saquear si muere. */
export async function renderStockLoot(slot, npc, host) {
  const shop = S.getShop(npc);
  if (!shop?.enabled) return;
  const esc = AFTI.core.utils.escape;
  const items = await Promise.all(shop.items.map(async e => ({ e, item: await fromUuid(e.uuid).catch(() => null) })));
  const box = document.createElement("fieldset");
  box.className = "afti-fieldset";
  box.innerHTML = `<legend>${L("AFTI.SHOPY.LootTitle")}</legend>
    <label class="afti-row"><input type="checkbox" data-loot ${on(shop.lootStock)}> ${L("AFTI.SHOPY.LootStock")}</label>
    ${shop.lootStock ? `<ul class="afti-list">${items.filter(x => x.item).map(({ e, item }) => `<li data-uuid="${esc(e.uuid)}" class="${S.lootQty(e) ? "" : "afti-shopy-out"}">
      <img src="${item.img}" alt=""><span class="afti-grow"><strong>${esc(item.name)}</strong>${AFTI.core.utils.realNameTag(item)}</span>
      ${e.stock === -1 ? `<label title="${L("AFTI.SHOPY.LootQtyHint")}">∞ → × <input type="number" data-k="loot-${esc(e.uuid)}" value="${S.lootQty(e)}" min="0" step="1" style="width:4rem"></label>` : `<span>× ${e.stock}</span>`}</li>`).join("")
      || `<li class="afti-empty">${L("AFTI.SHOPY.Empty")}</li>`}</ul><p class="afti-hint">${L("AFTI.SHOPY.LootHint")}</p>` : ""}`;
  box.querySelector("[data-loot]").addEventListener("change", ev => { const v = ev.currentTarget.checked; host.run(() => S.editShop(npc, s => { s.lootStock = v; })); });
  box.querySelectorAll("li input").forEach(el => el.addEventListener("change", () => {
    const { uuid } = el.closest("li").dataset;
    host.run(() => S.editShop(npc, s => {
      const e = s.items.find(x => x.uuid === uuid);
      if (!e) return false;
      e.lootQty = Math.max(0, Math.floor(Number(el.value) || 0));
    }));
  }));
  slot.append(box);
}
