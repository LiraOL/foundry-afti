import * as R from "../api.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Barra de −100 a 100 con el valor marcado. */
export function barHTML(value) {
  const v = R.clamp(value);
  const left = v < 0 ? 50 + v / 2 : 50;
  const width = Math.abs(v) / 2;
  return `<div class="afti-rep-bar"><span class="afti-rep-fill tier-${R.tier(v)}" style="left:${left}%;width:${width}%"></span><span class="afti-rep-zero"></span></div>`;
}

export function tierBadge(value) {
  const t = R.tier(value);
  return `<span class="afti-rep-tier tier-${t}">${AFTI.core.utils.escape(R.tierLabel(t))}</span>`;
}

/** Panel de reputación. GM: edita. Jugadores: solo ven (si el GM lo permite). */
export class RepApp extends ApplicationV2 {
  static #instance = null;
  static open() {
    RepApp.#instance ??= new RepApp();
    return RepApp.#instance.render({ force: true });
  }
  static refresh() {
    if (RepApp.#instance?.rendered) RepApp.#instance.render();
  }

  constructor(options = {}) {
    super({ id: "afti-rep-panel", ...options });
    this.applyTo = "";          // "" = grupo en juego, "party:<id>" = otro grupo, o id de actor
    this.expanded = new Set();
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-rep-app"],
    window: { title: "AFTI.REP.Title", icon: "fa-solid fa-handshake", resizable: true },
    position: { width: 560, height: 640 },
    actions: {
      delta: RepApp.#onDelta, expand: RepApp.#onExpand, addFaction: RepApp.#onAddFaction,
      editFaction: RepApp.#onEditFaction, deleteFaction: RepApp.#onDeleteFaction, reset: RepApp.#onReset,
      setValue: RepApp.#onSetValue, view: RepApp.#onView
    }
  };

  _onClose(options) {
    super._onClose(options);
    RepApp.#instance = null;
  }

  #rows() {
    const keys = R.factions().map(f => `faction:${f.id}`);
    const npcs = new Set();
    for (const a of game.actors) if (R.npcData(a).personal || (R.standings()[`npc:${a.id}`] && !R.npcData(a).faction)) npcs.add(`npc:${a.id}`);
    for (const k of Object.keys(R.standings())) if (k.startsWith("npc:") && game.actors.get(k.slice(4))) npcs.add(k);
    return { factions: keys.filter(R.isVisible), npcs: [...npcs].filter(R.isVisible) };
  }

  async _renderHTML() {
    const gm = game.user.isGM;
    const esc = AFTI.core.utils.escape;
    const div = document.createElement("div");
    div.className = "afti-col afti-rep-root";
    if (!gm && !R.setting("playersSee")) {
      div.innerHTML = `<p class="afti-empty">${L("AFTI.REP.Hidden")}</p>`;
      return div;
    }
    const scope = R.setting("scope");
    const groups = AFTI.core.parties.list();
    const { actor: chosen, party: chosenParty } = this.#target();
    const viewer = gm ? chosen : AFTI.core.utils.targetActor();
    const group = R.partyFor({ actorId: viewer?.id, party: chosenParty });
    const party = group ? AFTI.core.parties.members(group) : AFTI.core.utils.party();
    // Jugador: la del grupo o solo la suya. Los precios y las reacciones usan la suma.
    const toggle = !gm && viewer && scope !== "party";
    const part = toggle ? (R.setting("view") === "own" ? "own" : "party") : "all";
    const { factions, npcs } = this.#rows();

    const row = key => {
      const value = R.get(key, viewer, { party: chosenParty, part });
      const total = toggle ? R.get(key, viewer) : value;
      const e = R.entry(key);
      e.log = e.log.filter(l => (gm ? !l.party || !group || l.party === group.id : R.concerns(l) && (part !== "own" || l.actor) && (part !== "party" || scope === "actor" || !l.actor)));
      const open = this.expanded.has(key);
      const isFaction = key.startsWith("faction:");
      const f = isFaction ? R.factions().find(x => x.id === key.slice(8)) : null;
      const npc = !isFaction ? game.actors.get(key.slice(4)) : null;
      const sub = isFaction ? (f?.hidden ? `<span class="afti-badge warn">${L("AFTI.REP.HiddenFaction")}</span>` : "")
        : (R.npcData(npc).faction ? `<span class="afti-muted">${esc(R.labelOf(`faction:${R.npcData(npc).faction}`))} +</span>` : "");
      const perActor = gm && scope !== "party" ? `<ul class="afti-rep-actors">${party.map(a => `
          <li class="afti-row"><img src="${a.img}" alt=""><span class="afti-grow">${esc(a.name)}</span>
            ${tierBadge(R.get(key, a))}<strong class="afti-rep-num">${R.get(key, a)}</strong>
            <span class="afti-muted">(${(Number(e.actors[a.id]) || 0) >= 0 ? "+" : ""}${Number(e.actors[a.id]) || 0})</span></li>`).join("")}</ul>` : "";
      const showLog = gm || R.setting("playersSee");
      const log = showLog && e.log.length ? `<ul class="afti-rep-log">${e.log.slice(-12).reverse().map(l => `
          <li><strong class="${l.delta > 0 ? "up" : "down"}">${l.delta > 0 ? "+" : ""}${l.delta}</strong>
          ${l.actor ? `<span class="afti-muted">${esc(game.actors.get(l.actor)?.name ?? "")}</span>` : ""} ${esc(l.reason || "—")}</li>`).join("")}</ul>`
        : (open ? `<p class="afti-hint">${L("AFTI.REP.NoLog")}</p>` : "");
      return `<li class="afti-rep-row" data-key="${key}">
        <div class="afti-row">
          <img src="${R.imgOf(key)}" alt="">
          <div class="afti-grow afti-col afti-rep-main">
            <div class="afti-row"><strong>${esc(R.labelOf(key))}</strong>${sub}<span class="afti-grow"></span>${tierBadge(value)}<strong class="afti-rep-num">${value}</strong></div>
            ${barHTML(value)}
            ${toggle && scope === "both" ? `<span class="afti-muted">${L("AFTI.REP.Total", { n: total, tier: esc(R.tierLabel(R.tier(total))) })}</span>` : ""}
          </div>
          <button type="button" class="afti-btn small" data-action="expand" aria-label="${L("AFTI.REP.Details")}"><i class="fa-solid fa-chevron-${open ? "up" : "down"}"></i></button>
        </div>
        ${gm ? `<div class="afti-row afti-rep-buttons">
          ${[-10, -5, -1].map(d => `<button type="button" class="afti-btn small danger" data-action="delta" data-delta="${d}">${d}</button>`).join("")}
          <button type="button" class="afti-btn small" data-action="setValue" data-tooltip="${L("AFTI.REP.SetValue")}"><i class="fa-solid fa-pen"></i></button>
          ${[1, 5, 10].map(d => `<button type="button" class="afti-btn small ok" data-action="delta" data-delta="${d}">+${d}</button>`).join("")}
        </div>` : ""}
        ${open ? `<div class="afti-rep-details">${perActor}${log}
          ${gm ? `<div class="afti-row">${isFaction ? `
            <button type="button" class="afti-btn small" data-action="editFaction"><i class="fa-solid fa-pen-to-square"></i> ${L("AFTI.REP.Edit")}</button>
            <button type="button" class="afti-btn small danger" data-action="deleteFaction"><i class="fa-solid fa-trash"></i> ${L("AFTI.REP.Delete")}</button>` : ""}
            <button type="button" class="afti-btn small" data-action="reset"><i class="fa-solid fa-rotate-left"></i> ${L("AFTI.REP.Reset")}</button></div>` : ""}
        </div>` : ""}
      </li>`;
    };

    const top = gm ? `
      <div class="afti-col afti-rep-top">
        <div class="afti-row">
          <label class="afti-row">${L("AFTI.REP.ApplyTo")}
            <select name="applyTo">${this.#options(groups, scope)}</select></label>
          <span class="afti-grow"></span>
          <span class="afti-muted">${L(`AFTI.REP.Scope.${scope}`)}</span>
        </div>
        <input type="text" name="reason" placeholder="${L("AFTI.REP.ReasonHint")}" value="${esc(this.reason ?? "")}">
      </div>` : `
      ${toggle ? `<div class="afti-row afti-rep-view">
        <button type="button" class="afti-btn ${part === "party" ? "primary" : ""}" data-action="view" data-view="party"><i class="fa-solid fa-people-group"></i> ${group ? esc(group.name) : L("AFTI.REP.OfParty")}</button>
        <button type="button" class="afti-btn ${part === "own" ? "primary" : ""}" data-action="view" data-view="own"><i class="fa-solid fa-user"></i> ${L("AFTI.REP.OnlyMine", { name: esc(viewer.name) })}</button></div>` : ""}
      ${viewer && !toggle ? `<p class="afti-muted">${L("AFTI.REP.ViewingAs", { name: esc(viewer.name) })}</p>` : ""}`;

    div.innerHTML = `${top}
      <h3 class="afti-rep-h"><i class="fa-solid fa-flag"></i> ${L("AFTI.REP.Factions")}</h3>
      ${factions.length ? `<ul class="afti-list afti-rep-list">${factions.map(row).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.REP.NoFactions")}</p>`}
      ${gm ? `<button type="button" class="afti-btn" data-action="addFaction"><i class="fa-solid fa-plus"></i> ${L("AFTI.REP.AddFaction")}</button>` : ""}
      <h3 class="afti-rep-h"><i class="fa-solid fa-user"></i> ${L("AFTI.REP.Npcs")}</h3>
      ${npcs.length ? `<ul class="afti-list afti-rep-list">${npcs.map(row).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.REP.NoNpcs")}</p>`}
      ${gm ? `<div class="afti-rep-drop"><i class="fa-solid fa-arrow-down"></i> ${L("AFTI.REP.DropNpc")}</div>` : ""}`;
    return div;
  }

  _replaceHTML(result, content) {
    const scroll = content.scrollTop;
    content.replaceChildren(result);
    content.scrollTop = scroll;
  }

  _onRender() {
    const el = this.element;
    el.querySelector("[name=applyTo]")?.addEventListener("change", ev => { this.applyTo = ev.currentTarget.value; this.render(); });
    el.querySelector("[name=reason]")?.addEventListener("input", ev => { this.reason = ev.currentTarget.value; });
    const drop = el.querySelector(".afti-rep-drop");
    if (drop) {
      drop.addEventListener("dragover", ev => { ev.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", async ev => {
        ev.preventDefault();
        drop.classList.remove("over");
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        const actor = data?.type === "Actor" ? await fromUuid(data.uuid) : null;
        if (!actor) return;
        await npcDialog(actor);
        this.render();
      });
    }
  }

  /** A quién se aplica (GM): un personaje, un grupo concreto o el que está en juego. */
  #target() {
    const v = game.user.isGM ? this.applyTo : "";
    if (v.startsWith("party:")) return { actor: null, party: AFTI.core.parties.get(v.slice(6))?.id ?? null };
    return { actor: v ? game.actors.get(v) ?? null : null, party: null };
  }

  #options(groups, scope) {
    const esc = AFTI.core.utils.escape;
    const opt = (value, label) => `<option value="${value}" ${this.applyTo === value ? "selected" : ""}>${esc(label)}</option>`;
    const people = list => (scope === "party" ? "" : list.map(a => opt(a.id, a.name)).join(""));
    const whole = L(scope === "actor" ? "AFTI.REP.EachMember" : "AFTI.REP.Party");
    if (!groups.length) return opt("", whole) + people(AFTI.core.utils.party());
    const active = AFTI.core.parties.active();
    return [...groups].sort((a, b) => (b.id === active?.id) - (a.id === active?.id)).map(g => `<optgroup label="${esc(g.name)}">
      ${opt(g.id === active?.id ? "" : `party:${g.id}`, `${g.name}${scope === "actor" ? ` (${whole.toLowerCase()})` : ""}`)}${people(AFTI.core.parties.members(g))}</optgroup>`).join("");
  }

  static async #onView(event, target) {
    await game.settings.set(R.MODULE_ID, "view", target.dataset.view);
    this.render();
  }

  #key(target) { return target.closest("[data-key]")?.dataset.key; }

  static async #onDelta(event, target) {
    const key = this.#key(target);
    try {
      await R.change(key, Number(target.dataset.delta), { reason: this.reason ?? "", ...this.#target() });
    } catch (err) { ui.notifications.error(err.message); }
  }

  static async #onSetValue(event, target) {
    const key = this.#key(target);
    const { actor, party } = this.#target();
    const value = await DialogV2.prompt({
      window: { title: `${R.labelOf(key)}${actor ? ` (${actor.name})` : ""}` }, classes: ["afti-app"], rejectClose: false,
      content: `<label class="afti-row">${L("AFTI.REP.Value")} <input type="number" name="v" min="${R.MIN}" max="${R.MAX}" value="${actor && R.setting("scope") !== "party" ? R.ownValue(key, actor.id) : R.entryValue(key, null, { party })}" autofocus></label>`,
      ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => Number(button.form.elements.v.value) }
    });
    if (value === null || value === undefined || !Number.isFinite(value)) return;
    await R.set(key, value, { reason: this.reason ?? "", actor, party });
  }

  static #onExpand(event, target) {
    const key = this.#key(target);
    if (this.expanded.has(key)) this.expanded.delete(key); else this.expanded.add(key);
    this.render();
  }

  static async #onAddFaction() {
    await factionDialog();
    this.render();
  }

  static async #onEditFaction(event, target) {
    const id = this.#key(target).slice(8);
    await factionDialog(R.factions().find(f => f.id === id));
    this.render();
  }

  static async #onDeleteFaction(event, target) {
    const id = this.#key(target).slice(8);
    const ok = await AFTI.core.utils.confirm(L("AFTI.REP.Delete"), L("AFTI.REP.DeleteConfirm", { name: R.labelOf(`faction:${id}`) }));
    if (ok) await R.deleteFaction(id);
  }

  static async #onReset(event, target) {
    const key = this.#key(target);
    const ok = await AFTI.core.utils.confirm(L("AFTI.REP.Reset"), L("AFTI.REP.ResetConfirm", { name: R.labelOf(key) }));
    if (ok) await R.resetKey(key);
  }
}

/** Crear o editar una facción. */
export async function factionDialog(faction = null) {
  const esc = AFTI.core.utils.escape;
  const content = `<div class="afti-col">
    <label class="afti-col">${L("AFTI.REP.FactionName")} <input type="text" name="name" value="${esc(faction?.name ?? "")}" required autofocus></label>
    <label class="afti-col">${L("AFTI.REP.FactionImg")}
      <div class="afti-row"><input type="text" name="img" class="afti-grow" value="${esc(faction?.img ?? "")}" placeholder="icons/svg/village.svg">
      <button type="button" class="afti-btn small afti-rep-browse"><i class="fa-solid fa-file-image"></i></button></div></label>
    <label class="afti-row"><input type="checkbox" name="hidden" ${faction?.hidden ? "checked" : ""}> ${L("AFTI.REP.HiddenFactionHint")}</label>
  </div>`;
  const res = await DialogV2.prompt({
    window: { title: L(faction ? "AFTI.REP.Edit" : "AFTI.REP.AddFaction"), icon: "fa-solid fa-flag" }, classes: ["afti-app"],
    content, rejectClose: false,
    render: (ev, dialog) => {
      const root = dialog.element ?? dialog;
      root.querySelector(".afti-rep-browse")?.addEventListener("click", () => {
        const input = root.querySelector("[name=img]");
        new foundry.applications.apps.FilePicker.implementation({ type: "image", current: input.value, callback: p => { input.value = p; } }).browse();
      });
    },
    ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => new foundry.applications.ux.FormDataExtended(button.form).object }
  });
  if (!res?.name) return null;
  return R.saveFaction({ id: faction?.id, name: res.name, img: res.img, hidden: res.hidden });
}

/** Facción y reputación propia de un PNJ. */
export async function npcDialog(actor) {
  const esc = AFTI.core.utils.escape;
  const d = R.npcData(actor);
  const content = `<div class="afti-col">
    <label class="afti-col">${L("AFTI.REP.Faction")}
      <select name="faction"><option value="">— ${L("AFTI.REP.NoFaction")} —</option>
      ${R.factions().map(f => `<option value="${f.id}" ${d.faction === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>
    <label class="afti-row"><input type="checkbox" name="personal" ${d.personal || !d.faction ? "checked" : ""}> ${L("AFTI.REP.PersonalHint")}</label>
  </div>`;
  const res = await DialogV2.prompt({
    window: { title: `${L("AFTI.REP.Title")}: ${actor.name}`, icon: "fa-solid fa-handshake" }, classes: ["afti-app"], content, rejectClose: false,
    ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => new foundry.applications.ux.FormDataExtended(button.form).object }
  });
  if (!res) return null;
  return R.assignNpc(actor, { faction: res.faction, personal: res.personal });
}
