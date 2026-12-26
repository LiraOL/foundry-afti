import * as Lt from "../api.js";
import { mysteryApi } from "../mystery.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Ventana del botín: objetos, monedas y registro. Se abre una por fuente. */
export class LootApp extends ApplicationV2 {
  static instances = new Map();   // uuid de la fuente -> ventana

  static open(doc) {
    let app = LootApp.instances.get(doc.uuid);
    if (!app) {
      app = new LootApp({ doc });
      LootApp.instances.set(doc.uuid, app);
    }
    return app.render({ force: true });
  }

  static refreshAll() {
    for (const app of LootApp.instances.values()) {
      if (!app.rendered) continue;
      // La criatura se ha recuperado: al jugador se le cierra en las manos.
      if (!game.user.isGM && Lt.isAlive(app.doc)) {
        ui.notifications.warn(L("AFTI.LOOT.Recovered", { name: Lt.nameOf(app.doc) }));
        app.close();
      } else app.render();
    }
  }

  constructor({ doc, ...options } = {}) {
    super({ id: `afti-loot-${doc.uuid.replace(/\./g, "-")}`, ...options });
    this.doc = doc;
    this.recipient = null;
    this.busy = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-loot-app"],
    window: { title: "AFTI.LOOT.Title", icon: "fa-solid fa-sack-dollar", resizable: true },
    position: { width: 480, height: "auto" },
    actions: {
      take: LootApp.#onTake, split: LootApp.#onSplit, mode: LootApp.#onMode, show: LootApp.#onShow,
      stop: LootApp.#onStop, coins: LootApp.#onCoins, makeLoot: LootApp.#onMakeLoot, mystery: LootApp.#onMystery
    }
  };

  get title() { return `${L("AFTI.LOOT.Title")}: ${Lt.nameOf(this.doc)}`; }

  _onClose(options) {
    super._onClose(options);
    LootApp.instances.delete(this.doc.uuid);
  }

  #coinsText(money) {
    const parts = Lt.COINS.filter(k => money[k] > 0).map(k => `${money[k]} ${L(`AFTI.LOOT.Coin.${k}`)}`);
    return parts.length ? parts.join(" · ") : L("AFTI.LOOT.NoCoins");
  }

  async _renderHTML() {
    const doc = this.doc;
    const esc = AFTI.core.utils.escape;
    const gm = game.user.isGM;
    const lootable = Lt.isLootable(doc);
    const mode = Lt.modeOf(doc);
    const assigning = mode === "assign";
    const canAssign = Lt.canAssign(doc);
    const canAct = !assigning || canAssign;
    const items = lootable ? Lt.itemsOf(doc) : [];
    const money = Lt.currencyOf(doc);
    const f = Lt.flagsOf(doc);
    const recips = Lt.recipients(game.user, { assigning: assigning && canAssign });
    if (!recips.some(a => a.uuid === this.recipient)) {
      const own = AFTI.core.utils.targetActor();
      this.recipient = (recips.find(a => a === own) ?? recips[0])?.uuid ?? null;
    }
    const div = document.createElement("div");
    div.className = "afti-col";

    if (!lootable) {
      const alive = Lt.isAlive(doc);
      div.innerHTML = `<p class="afti-empty">${alive ? L("AFTI.LOOT.StillAlive", { name: esc(Lt.nameOf(doc)) }) : L("AFTI.LOOT.NotLootable")}</p>
        ${gm && !alive ? `<button type="button" class="afti-btn primary" data-action="makeLoot"><i class="fa-solid fa-sack-dollar"></i> ${L("AFTI.LOOT.MakeLootable")}</button>` : ""}`;
      return div;
    }

    const users = game.users.filter(u => !u.isGM);
    const gmBar = gm ? `
      <div class="afti-row afti-loot-gm">
        <button type="button" class="afti-btn small ${mode === "free" ? "active" : ""}" data-action="mode" data-mode="free"><i class="fa-solid fa-hand"></i> ${L("AFTI.LOOT.Mode.free")}</button>
        <button type="button" class="afti-btn small ${assigning ? "active" : ""}" data-action="mode" data-mode="assign"><i class="fa-solid fa-scale-balanced"></i> ${L("AFTI.LOOT.Mode.assign")}</button>
        ${assigning ? `<label class="afti-row">${L("AFTI.LOOT.Assigner")}
          <select name="assigner"><option value="">${L("AFTI.LOOT.OnlyGM")}</option>
          ${users.map(u => `<option value="${u.id}" ${f.assigner === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>` : ""}
        <span class="afti-grow"></span>
        <button type="button" class="afti-btn small" data-action="show" data-tooltip="${L("AFTI.LOOT.ShowPlayers")}"><i class="fa-solid fa-eye"></i></button>
        <button type="button" class="afti-btn small danger" data-action="stop" data-tooltip="${L("AFTI.LOOT.StopLoot")}"><i class="fa-solid fa-ban"></i></button>
      </div>` : `<p class="afti-muted"><i class="fa-solid ${assigning ? "fa-scale-balanced" : "fa-hand"}"></i> ${L(`AFTI.LOOT.ModeHint.${mode}`)}${assigning && canAssign ? ` · <strong>${L("AFTI.LOOT.YouAssign")}</strong>` : ""}</p>`;

    const recipientRow = canAct ? (recips.length ? `
      <label class="afti-row afti-loot-recipient">${L(assigning ? "AFTI.LOOT.GiveTo" : "AFTI.LOOT.TakeAs")}
        <select name="recipient" class="afti-grow">${recips.map(a => `<option value="${a.uuid}" ${a.uuid === this.recipient ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>
      </label>` : `<p class="afti-hint">${L("AFTI.LOOT.NoCharacter")}</p>`) : "";

    const coins = `
      <div class="afti-row afti-loot-coins">
        <i class="fa-solid fa-coins"></i><span class="afti-grow">${this.#coinsText(money)}</span>
        ${gm ? `<button type="button" class="afti-btn small" data-action="coins" data-tooltip="${L("AFTI.LOOT.EditCoins")}"><i class="fa-solid fa-pen"></i></button>` : ""}
        ${Lt.hasCoins(money) && canAct ? `<button type="button" class="afti-btn small primary" data-action="split"><i class="fa-solid fa-divide"></i> ${L("AFTI.LOOT.Split")}</button>` : ""}
      </div>`;

    const btnLabel = L(assigning ? "AFTI.LOOT.Give" : "AFTI.LOOT.Take");
    const list = items.length ? `<ul class="afti-list afti-loot-items">${items.map(i => `
      <li data-id="${i.id}">
        <img src="${i.img}" alt="">
        <span class="afti-grow"><strong>${esc(i.name)}</strong>${i.tag ?? ""}${i.qty > 1 ? ` <span class="afti-badge">×${i.qty}</span>` : ""}
          <br><span class="afti-muted">${esc(game.i18n.localize(CONFIG.Item.typeLabels?.[i.type] ?? i.type))}${i.price ? ` · ${esc(i.price)}` : ""}</span></span>
        ${gm && !i.source ? `<button type="button" class="afti-btn small" data-action="mystery" data-tooltip="${L("AFTI.LOOT.Mystery.Title")}"><i class="fa-solid fa-question"></i></button>` : ""}
        ${canAct && recips.length ? `${i.qty > 1 ? `<input type="number" name="qty" value="${i.qty}" min="1" max="${i.qty}" step="1">` : ""}
          <button type="button" class="afti-btn ${assigning ? "" : "primary"}" data-action="take" ${this.busy ? "disabled" : ""}><i class="fa-solid ${assigning ? "fa-hand-holding" : "fa-hand"}"></i> ${btnLabel}</button>` : ""}
      </li>`).join("")}</ul>` : `<p class="afti-empty">${L(Lt.hasCoins(money) ? "AFTI.LOOT.NoItems" : "AFTI.LOOT.Empty")}</p>`;

    const taken = f.taken ?? [];
    const history = taken.length ? `<details class="afti-loot-log"><summary>${L("AFTI.LOOT.Log")} (${taken.length})</summary>
      <ul>${taken.slice().reverse().map(t => t.kind === "coins"
        ? `<li><i class="fa-solid fa-coins"></i> ${L("AFTI.LOOT.LogCoins", { coins: this.#coinsText(t.coins ?? {}), actors: esc((t.actors ?? []).join(", ")) })}</li>`
        : `<li><i class="fa-solid ${t.kind === "assign" ? "fa-hand-holding" : "fa-hand"}"></i> ${esc(t.byName ?? "?")}: ${t.qty > 1 ? `${t.qty}× ` : ""}${esc(t.name)}</li>`).join("")}</ul></details>` : "";

    const drop = gm ? `<div class="afti-loot-drop"><i class="fa-solid fa-arrow-down"></i> ${L("AFTI.LOOT.DropHere")}</div>` : "";

    div.innerHTML = `
      <header class="afti-row afti-loot-head"><img src="${Lt.imgOf(doc)}" alt=""><h3 class="afti-grow">${esc(Lt.nameOf(doc))}</h3></header>
      ${gmBar}${recipientRow}${coins}${list}${drop}${history}`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    const el = this.element;
    el.querySelector("[name=recipient]")?.addEventListener("change", ev => { this.recipient = ev.currentTarget.value; });
    el.querySelector("[name=assigner]")?.addEventListener("change", async ev => {
      await this.doc.update({ [`flags.${Lt.MODULE_ID}.assigner`]: ev.currentTarget.value || null });
    });
    const drop = el.querySelector(".afti-loot-drop");
    if (drop) {
      drop.addEventListener("dragover", ev => { ev.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", ev => this.#onDrop(ev));
    }
  }

  async #onDrop(ev) {
    ev.preventDefault();
    ev.currentTarget?.classList?.remove("over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    const datas = [];
    if (data?.type === "Item") {
      const item = await fromUuid(data.uuid);
      if (item) datas.push(item.toObject());
    } else if (data?.type === "Folder") {
      const folder = await fromUuid(data.uuid);
      for (const i of folder?.contents ?? []) if (i.documentName === "Item") datas.push(i.toObject());
    }
    const added = await Lt.addItems(this.doc, datas);
    if (!added.length) ui.notifications.warn(L("AFTI.LOOT.Err.BadItem"));
  }

  async #ask(name, data) {
    this.busy = true;
    try {
      const res = await AFTI.core.askGM(name, data);
      if (!res?.ok) ui.notifications.warn(res?.reason ?? L("AFTI.LOOT.Err.Failed"));
      return res;
    } catch (err) {
      ui.notifications.error(err.message);
      return { ok: false };
    } finally {
      this.busy = false;
      if (this.rendered) this.render();
    }
  }

  static async #onTake(event, target) {
    const li = target.closest("li[data-id]");
    const qty = Number(li.querySelector("[name=qty]")?.value) || null;
    if (!this.recipient) return ui.notifications.warn(L("AFTI.LOOT.NoCharacter"));
    target.disabled = true;
    const assign = Lt.modeOf(this.doc) === "assign";
    await this.#ask(`${Lt.MODULE_ID}.${assign ? "assign" : "take"}`, {
      source: this.doc.uuid, itemId: li.dataset.id, actor: this.recipient, qty
    });
  }

  /** GM: hacerlo misterioso, cambiar lo que ven o revelarlo. */
  static async #onMystery(event, target) {
    const { id } = target.closest("li[data-id]").dataset;
    if (Lt.isToken(this.doc)) return void mysteryApi.edit(this.doc.actor.items.get(id));
    const data = (Lt.flagsOf(this.doc).items ?? []).find(d => d._id === id), next = data && await mysteryApi.editData(data);
    if (next) await Lt.replaceInTile(this.doc, id, next);
  }

  static async #onSplit() {
    const party = AFTI.core.utils.party();
    if (!party.length) return ui.notifications.warn(L("AFTI.LOOT.Err.NoActors"));
    const esc = AFTI.core.utils.escape;
    const money = Lt.currencyOf(this.doc);
    const content = `<p>${L("AFTI.LOOT.SplitAsk", { coins: this.#coinsText(money) })}</p>
      <div class="afti-col">${party.map(a => `<label class="afti-row afti-loot-check"><input type="checkbox" name="a" value="${a.uuid}" checked>
        <img src="${a.img}" width="32" height="32" alt=""> ${esc(a.name)}</label>`).join("")}</div>`;
    const actors = await DialogV2.wait({
      window: { title: L("AFTI.LOOT.Split"), icon: "fa-solid fa-coins" }, classes: ["afti-app"], position: { width: 360 }, content, rejectClose: false,
      buttons: [{
        action: "ok", label: L("AFTI.LOOT.Split"), icon: "fa-solid fa-divide", default: true,
        callback: (ev, button) => [...button.form.querySelectorAll("[name=a]:checked")].map(i => i.value)
      }, { action: "cancel", label: L("AFTI.CORE.Cancel") }]
    });
    if (!Array.isArray(actors) || !actors.length) return;
    await this.#ask(`${Lt.MODULE_ID}.splitCoins`, { source: this.doc.uuid, actors });
  }

  static async #onMode(event, target) {
    await this.doc.update({ [`flags.${Lt.MODULE_ID}.mode`]: target.dataset.mode });
  }

  static #onShow() {
    const users = game.users.filter(u => !u.isGM && u.active).map(u => u.id);
    if (Lt.isContainerTile(this.doc)) Lt.markOpened(this.doc, users);
    AFTI.core.broadcast(`${Lt.MODULE_ID}.open`, { target: this.doc.uuid, users }, { local: false });
    ui.notifications.info(L("AFTI.LOOT.Shown", { n: users.length }));
  }

  static async #onStop() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.LOOT.StopLoot"), L("AFTI.LOOT.StopConfirm"));
    if (!ok) return;
    await Lt.unmakeLootable(this.doc);
    this.close();
  }

  static async #onMakeLoot() {
    await Lt.makeLootable(this.doc);
    this.render();
  }

  static async #onCoins() {
    const money = Lt.currencyOf(this.doc);
    const content = `<div class="afti-row">${Lt.COINS.map(k => `<label class="afti-col afti-loot-coin">${L(`AFTI.LOOT.Coin.${k}`)}
      <input type="number" name="${k}" value="${money[k]}" min="0" step="1"></label>`).join("")}</div>`;
    const res = await DialogV2.prompt({
      window: { title: L("AFTI.LOOT.EditCoins"), icon: "fa-solid fa-coins" }, classes: ["afti-app"], content, rejectClose: false,
      ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => new foundry.applications.ux.FormDataExtended(button.form).object }
    });
    if (res) await Lt.setCurrency(this.doc, res);
  }
}
