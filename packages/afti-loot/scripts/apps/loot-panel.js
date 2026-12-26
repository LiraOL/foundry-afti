import * as Lt from "../api.js";
import { mysteryApi } from "../mystery.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: Lt.MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

/** Pestaña «Botín» de un PNJ: lo que los jugadores podrán quitarle cuando muera. Se guarda al momento. */
export async function renderLootPanel(body, actor, host) {
  const esc = AFTI.core.utils.escape;
  const dead = AFTI.core.utils.isDead(actor);
  const tokens = actor.isToken ? [actor.token] : actor.getActiveTokens(false, true);
  const flags = (actor.token ?? actor.prototypeToken)?.flags?.[Lt.MODULE_ID] ?? {};
  const object = !!flags.object;
  const items = actor.items.filter(Lt.transferable).sort((a, b) => a.name.localeCompare(b.name));
  const money = actor.system.currency ?? {};
  const state = object ? "ObjectNow" : dead ? "DeadNow" : "AliveNow";

  body.innerHTML = `
    <p class="afti-loot-state ${object || dead ? "ok" : ""}"><i class="fa-solid ${object ? "fa-box-open" : dead ? "fa-skull" : "fa-heart-pulse"}"></i> ${L(`AFTI.LOOT.${state}`)}</p>
    <fieldset class="afti-fieldset">
      <legend>${L("AFTI.LOOT.Carries")}</legend>
      <div class="afti-drop" data-drop>
        <div class="afti-row">
          <button type="button" class="afti-btn primary" data-do="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.CORE.Items.Title")}</button>
          <span class="afti-drop-hint afti-grow"><i class="fa-solid fa-hand-pointer"></i> ${L("AFTI.LOOT.DropHere")}</span>
        </div>
        <ul class="afti-list afti-loot-prep">${items.map(i => `<li data-id="${i.id}" class="${Lt.isKept(i) ? "off" : ""}">
          <label title="${L("AFTI.LOOT.CanTake")}"><input type="checkbox" data-do="keep" ${Lt.isKept(i) ? "" : "checked"}></label>
          <img src="${i.img}" alt=""><span class="afti-grow"><strong>${esc(i.name)}</strong>${AFTI.core.utils.realNameTag(i)}<br><span class="afti-muted">${L(CONFIG.Item.typeLabels?.[i.type] ?? i.type)}</span></span>
          <label>× <input type="number" data-do="qty" data-k="qty-${i.id}" value="${i.system.quantity ?? 1}" min="0" step="1" style="width:4rem"></label>
          <button type="button" class="afti-btn small" data-do="mystery" title="${L("AFTI.LOOT.Mystery.Title")}"><i class="fa-solid fa-question"></i></button>
          <button type="button" class="afti-btn small danger" data-do="remove" title="${L("AFTI.CORE.Delete")}"><i class="fa-solid fa-trash"></i></button></li>`).join("")
          || `<li class="afti-empty">${L("AFTI.LOOT.CarriesNothing")}</li>`}</ul>
      </div>
      <div class="afti-row afti-loot-purse"><i class="fa-solid fa-coins"></i>
        ${Lt.COINS.map(c => `<label>${L(`AFTI.LOOT.Coin.${c}`)} <input type="number" data-coin="${c}" data-k="coin-${c}" value="${money[c] ?? 0}" min="0" step="1" style="width:4.5rem"></label>`).join("")}</div>
    </fieldset>
    <div data-sources class="afti-col"></div>
    <label class="afti-row afti-hint"><input type="checkbox" data-do="object" ${object ? "checked" : ""}> ${L("AFTI.LOOT.IsObject")}</label>`;

  // Lo que aportan otros módulos (la tienda).
  for (const s of Lt.sourceList()) await s.panel?.(body.querySelector("[data-sources]"), actor, host);

  const itemOf = el => actor.items.get(el.closest("li[data-id]").dataset.id);
  const add = uuids => host.run(async () => {
    const docs = (await Promise.all(uuids.map(u => fromUuid(u).catch(() => null)))).filter(Boolean);
    const added = await Lt.addItems(actor, docs.map(d => d.toObject()));
    if (!added.length) ui.notifications.warn(L("AFTI.LOOT.Err.BadItem"));
  });
  AFTI.core.ui.dropZone(body.querySelector("[data-drop]"), add);
  const doing = {
    add: async () => { const uuids = await AFTI.core.ui.pickItems(); if (uuids.length) await add(uuids); },
    keep: el => { const item = itemOf(el); host.run(() => item.update({ [`flags.${Lt.MODULE_ID}.keep`]: !el.checked }, stamp())); },
    qty: el => { const item = itemOf(el); host.run(() => item.update({ "system.quantity": Math.max(0, Math.floor(Number(el.value) || 0)) }, stamp())); },
    mystery: el => { const item = itemOf(el); mysteryApi.edit(item).then(done => done && host.draw()); },
    remove: el => { const item = itemOf(el); host.run(() => item.delete(stamp())); },
    object: el => host.run(async () => {
      const change = { [`flags.${Lt.MODULE_ID}.object`]: el.checked, [`flags.${Lt.MODULE_ID}.lootable`]: el.checked || null };
      for (const t of tokens) await t.update(change, stamp());
      if (!actor.isToken) await actor.update({ prototypeToken: foundry.utils.expandObject(change) }, stamp());
      else host.draw();
    })
  };
  body.querySelectorAll("[data-do]").forEach(el => el.addEventListener(el.tagName === "INPUT" ? "change" : "click", () => doing[el.dataset.do]?.(el)));
  body.querySelectorAll("[data-coin]").forEach(el => el.addEventListener("change", () =>
    host.run(() => actor.update({ [`system.currency.${el.dataset.coin}`]: Math.max(0, Math.floor(Number(el.value) || 0)) }, stamp()))));
}
