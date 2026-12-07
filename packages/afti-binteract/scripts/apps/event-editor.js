/** Editor de un evento: cuándo salta, a quién afecta y qué pasa. Para zonas que se pisan, pasos y puertas. */
import * as I from "../api.js";
import * as Z from "../zones.js";
import * as D from "../doors.js";
import * as Lib from "../library.js";
import { renderOptions } from "./options-editor.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const clone = v => foundry.utils.deepClone(v);

export class EventEditor extends ApplicationV2 {
  constructor({ doc, ...options } = {}) {
    super({ id: `afti-event-${doc.id}`, ...options });
    this.doc = doc;
    this.isDoor = doc.documentName === "Wall";
    if (this.isDoor) this.draft = clone(D.dataOf(doc) ?? D.TEMPLATE);
    else this.draft = { ...Z.toDraft(doc.system.toObject()), enabled: !doc.disabled };
  }

  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["afti-app", "afti-event-editor"],
    window: { title: "AFTI.BINTERACT.EditEvent", icon: "fa-solid fa-bolt", resizable: true },
    position: { width: 620, height: "auto" },
    form: { handler: EventEditor.#onSubmit, closeOnSubmit: true }
  };

  get title() {
    return `${L("AFTI.BINTERACT.EditEvent")}: ${this.isDoor ? AFTI.core.ui.describe(this.doc.uuid) : I.labelOf(this.doc)}`;
  }

  /** Crea un evento nuevo: se marca en el mapa y se abre su editor. */
  static async create(kind) {
    if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
    if (kind === "door") {
      const wall = await AFTI.core.ui.pick("door", { hint: L("AFTI.BINTERACT.DrawHint.door") });
      return wall ? EventEditor.edit(wall) : null;
    }
    if (kind === "tile") {
      const tile = await AFTI.core.ui.pick("tile", { hint: L("AFTI.BINTERACT.DrawHint.tile"), none: L("AFTI.BINTERACT.NoTiles") });
      return tile ? AFTI.binteract.openConfig(tile) : null;
    }
    const behavior = await Z.create(kind);
    return behavior ? EventEditor.edit(behavior) : null;
  }

  static edit(doc) {
    if (doc.documentName === "Tile") return AFTI.binteract.openConfig(doc);
    const open = foundry.applications.instances.get(`afti-event-${doc.id}`);
    return (open ?? new EventEditor({ doc })).render({ force: true });
  }

  async _renderHTML() {
    const d = this.draft;
    const esc = AFTI.core.utils.escape;
    const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(label)}</option>`;
    const check = (name, key) => `<label class="afti-row afti-check"><input type="checkbox" name="${name}" ${d[name] ? "checked" : ""}> ${L(key)}</label>`;
    const field = (label, control, cls = "") => `<label class="afti-field ${cls}">${label ? `<span>${L(label)}</span>` : ""}${control}</label>`;
    const who = field("AFTI.BINTERACT.WhoLabel", `<select name="who">${["all", "players", "npcs"].map(v => opt(v, L(`AFTI.BINTERACT.Who.${v}`), d.who)).join("")}</select>`);
    const actions = (key, title, icon, open = true) => `<details class="afti-event-when" ${open || d[key]?.length ? "open" : ""}><summary><i class="${icon}"></i> ${L(title)} <i class="fa-solid fa-chevron-down chevron"></i></summary><div data-list="${key}"></div></details>`;
    const name = field("AFTI.BINTERACT.Field.label", `<input type="text" name="label" value="${esc(d.label)}" placeholder="${esc(this.isDoor ? AFTI.core.ui.describe(this.doc.uuid) : L(`AFTI.BINTERACT.Type.${d.kind}`))}">`, "wide");
    const footer = `<div class="afti-row afti-event-footer">${check("enabled", "AFTI.BINTERACT.Enabled")}${check("once", "AFTI.BINTERACT.Field.once")}<span class="afti-grow"></span>
      ${this.isDoor ? "" : `<button type="button" class="afti-btn" data-do="library" title="${L("AFTI.BINTERACT.Library.SaveHint")}"><i class="fa-solid fa-bookmark"></i> ${L("AFTI.BINTERACT.Library.Save")}</button>`}
      <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button></div>`;
    const div = document.createElement("div");
    div.className = "afti-col";

    if (this.isDoor) {
      const key = d.key ? `<div class="afti-row afti-event-key"><img src="${esc(d.key.img || "icons/sundries/misc/key-steel-grey.webp")}" alt=""><strong class="afti-grow">${esc(d.key.name)}</strong>
          <button type="button" class="afti-btn small" data-do="noKey" title="${L("AFTI.BINTERACT.Key.Remove")}"><i class="fa-solid fa-xmark"></i></button></div>
        <div class="afti-row">${check("keyParty", "AFTI.BINTERACT.Key.Party")}${check("keyUse", "AFTI.BINTERACT.Key.Use")}${check("keyTell", "AFTI.BINTERACT.Key.Tell")}${check("relock", "AFTI.BINTERACT.Key.Relock")}</div>`
        : `<p class="afti-hint">${L("AFTI.BINTERACT.Key.Hint")}</p>`;
      div.innerHTML = `<div class="afti-row">${name}${who}</div>
        <fieldset class="afti-fieldset" data-keyzone><legend><i class="fa-solid fa-key"></i> ${L("AFTI.BINTERACT.Key.Title")}</legend>${key}
          <div class="afti-row"><button type="button" class="afti-btn small" data-do="pickKey"><i class="fa-solid fa-magnifying-glass"></i> ${L("AFTI.BINTERACT.Key.Pick")}</button>
            <button type="button" class="afti-btn small" data-do="newKey"><i class="fa-solid fa-plus"></i> ${L("AFTI.BINTERACT.Key.New")}</button></div></fieldset>
        ${actions("open", "AFTI.BINTERACT.When.open", "fa-solid fa-door-open")}
        ${actions("close", "AFTI.BINTERACT.When.close", "fa-solid fa-door-closed", false)}
        ${actions("locked", "AFTI.BINTERACT.When.locked", "fa-solid fa-lock", false)}${footer}`;
      return div;
    }

    const T = "AFTI.BINTERACT.Trap.FIELDS";
    const abilities = Object.entries(CONFIG.DND5E?.abilities ?? {}), types = Object.entries(CONFIG.DND5E?.damageTypes ?? {});
    const templates = [["AFTI.BINTERACT.Library.Own", Lib.saved()], ["AFTI.BINTERACT.Library.Ready", Lib.ready()]].map(([label, list]) => [label, list.filter(e => e.data.kind === d.kind)]).filter(([, list]) => list.length);
    const template = !templates.length ? "" : field("AFTI.BINTERACT.Library.Use", `<select data-template><option value="">—</option>${templates.map(([label, list]) =>
      `<optgroup label="${L(label)}">${list.map(e => opt(e.id, e.name, "")).join("")}</optgroup>`).join("")}</select>`);
    const found = `<div class="afti-row">${field("AFTI.BINTERACT.Share.label", `<select name="share">${["", "finder", "party"].map(v => opt(v, L(`AFTI.BINTERACT.Share.${v || "default"}`), d.share)).join("")}</select>`)}${check("rollOnly", "AFTI.BINTERACT.RollOnly")}</div>`;
    const hidden = d.kind === "zone" ? "" : d.kind === "pass" ? `<fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.Pass.HiddenTitle")}</legend>
      ${field(`${T}.detectDC.label`, `<input type="number" name="detectDC" value="${d.detectDC ?? ""}" min="1" placeholder="—">`)}${found}<p class="afti-hint">${L("AFTI.BINTERACT.Pass.HiddenHint")}</p></fieldset>` : `<fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.HiddenTitle")}</legend>
      <div class="afti-row">${field(`${T}.detectDC.label`, `<input type="number" name="detectDC" value="${d.detectDC ?? ""}" min="1" placeholder="—">`)}${check("avoid", `${T}.avoid.label`)}</div>${found}
      <p class="afti-hint">${L("AFTI.BINTERACT.HiddenHint")}</p></fieldset>`;
    const to = AFTI.core.ui.placeName({ scene: d.destScene });
    const saved = this.doc.system.kind === "pass" && this.doc.system.destScene === d.destScene && !!to;
    const back = !saved ? "" : Z.returnOf(this.doc) ? `<span class="afti-muted"><i class="fa-solid fa-check"></i> ${L("AFTI.BINTERACT.Pass.HasReturn")}</span>`
      : `<button type="button" class="afti-btn small" data-do="return"><i class="fa-solid fa-right-left"></i> ${L("AFTI.BINTERACT.Pass.Return")}</button>`;
    const pass = d.kind !== "pass" ? "" : `<fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.Pass.Dest")}</legend>
      <div class="afti-row"><button type="button" class="afti-btn ${to ? "" : "primary"}" data-do="dest"><i class="fa-solid fa-map-location-dot"></i> ${to ? esc(to) : L("AFTI.CORE.Travel.Pick")}</button>${back}</div>
      <div class="afti-row">${check("party", "AFTI.BINTERACT.Pass.Party")}${check("ask", "AFTI.BINTERACT.Pass.AskLabel")}${check("marker", "AFTI.BINTERACT.Pass.Marker")}</div></fieldset>`;
    const damage = d.kind !== "trap" ? "" : `<fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.DamageTitle")}</legend><div class="afti-row">
      ${field(`${T}.damage.label`, `<input type="text" name="damage" value="${esc(d.damage)}" placeholder="2d6">`)}
      ${field("", `<select name="damageType"><option value="">—</option>${types.map(([k, v]) => opt(k, v.label, d.damageType)).join("")}</select>`)}
      ${field(`${T}.saveAbility.label`, `<select name="saveAbility"><option value="">${L("AFTI.BINTERACT.NoSave")}</option>${abilities.map(([k, v]) => opt(k, v.label, d.saveAbility)).join("")}</select>`)}
      ${field("AFTI.BINTERACT.Field.dc", `<input type="number" name="saveDC" value="${d.saveDC ?? 13}" min="1">`)}</div></fieldset>`;
    div.innerHTML = `
      <div class="afti-row">${name}${field("AFTI.BINTERACT.Field.type", `<select name="kind">${Z.KINDS.map(k => opt(k, L(`AFTI.BINTERACT.Type.${k}`), d.kind)).join("")}</select>`)}${who}${template}</div>
      <p class="afti-hint"><i class="${I.ICONS[d.kind]}"></i> ${L(`AFTI.BINTERACT.NewHint.${d.kind}`)}</p>
      ${pass}${hidden}${damage}
      ${["trap", "plate"].includes(d.kind) ? `<fieldset class="afti-fieldset"><legend><i class="fa-solid fa-list-check"></i> ${L("AFTI.BINTERACT.Option.Title")}</legend><div data-options></div></fieldset>` : ""}
      <div class="afti-row">${d.kind === "pass" ? "" : check("stop", `${T}.stop.label`)}${check("announce", `${T}.announce.label`)}</div>
      ${d.announce ? field("AFTI.BINTERACT.Field.text", `<textarea name="text" rows="2" placeholder="${L(`${T}.text.hint`)}">${esc(d.text)}</textarea>`, "wide") : ""}
      ${actions("actions", `AFTI.BINTERACT.When.${d.kind === "zone" ? "enter" : "in"}`, "fa-solid fa-shoe-prints")}
      ${actions("actionsOut", `AFTI.BINTERACT.When.${d.kind === "zone" ? "leave" : "out"}`, "fa-solid fa-person-walking-arrow-right", false)}${footer}`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelectorAll("[data-list]").forEach(el => {
      const key = el.dataset.list;
      this.draft[key] ??= [];
      AFTI.core.ui.actionList(el, this.draft[key]);
    });
    const box = this.element.querySelector("[data-options]");
    if (box) renderOptions(box, this.draft.options ??= [], {
      onAdd: (o, list) => {      // si quien la ve la esquiva sin más, las opciones no sirven de nada
        if (list.length > 1 || !this.draft.avoid || !this.element.querySelector("[name=avoid]")?.checked) return false;
        this.#read();
        this.draft.avoid = false;
        ui.notifications.info(L("AFTI.BINTERACT.Option.NoAvoid"));
        this.render();
        return true;
      }
    });
    this.element.querySelectorAll("details").forEach(el => el.addEventListener("toggle", () => this.setPosition()));
    // Estos campos cambian lo que se ve.
    for (const name of ["kind", "announce"]) {
      this.element.querySelector(`[name=${name}]`)?.addEventListener("change", ev => {
        this.#read();
        if (ev.currentTarget.name === "kind" && this.draft.kind === "pass") this.draft.detectDC = null;      // un paso normal no está escondido
        this.render();
      });
    }
    this.element.querySelector("[data-template]")?.addEventListener("change", ev => {
      const entry = Lib.find(ev.currentTarget.value);
      if (!entry) return;
      this.#read();
      Object.assign(this.draft, Lib.extract(entry.data));
      this.render();
    });
    const doing = {
      library: () => { this.#read(); return Lib.saveAs(this.draft); },
      dest: async () => {
        this.#read();
        const p = await AFTI.core.ui.pickPlace({ scene: this.draft.destScene });
        if (p) Object.assign(this.draft, { destScene: p.scene, destLevel: p.level, destX: p.x, destY: p.y });
        this.render();
      },
      return: async () => {
        this.#read();
        const b = await Z.createReturn(this.doc);
        if (b) ui.notifications.info(L("AFTI.BINTERACT.Pass.ReturnDone", { scene: b.parent.parent.name }));
        this.render();
      },
      pickKey: async () => { const [uuid] = await AFTI.core.ui.pickItems({ title: L("AFTI.BINTERACT.Key.Pick"), multiple: false }); if (uuid) await this.#setKey(uuid); },
      newKey: () => this.#newKey(),
      noKey: () => { this.#read(); this.draft.key = null; this.render(); }
    };
    this.element.querySelectorAll("[data-do]").forEach(b => b.addEventListener("click", async () => {
      try { await doing[b.dataset.do]?.(); } catch (err) { console.error("AFTI | B.Interact", err); ui.notifications.error(err.message); }
    }));
    const zone = this.element.querySelector("[data-keyzone]");
    if (zone) AFTI.core.ui.dropZone(zone, ([uuid]) => this.#setKey(uuid));
  }

  async #setKey(uuid) {
    const item = await fromUuid(uuid);
    if (!item) return;
    this.#read();
    // Si se elige la copia que lleva un personaje, cuenta también el objeto del que salió.
    this.draft.key = { uuid: (item.parent ? item._stats?.compendiumSource ?? item._stats?.duplicateSource : null) ?? item.uuid, name: item.name, img: item.img };
    this.render();
  }

  /** Crea la llave como objeto del mundo, para dársela a un personaje, meterla en un botín o venderla. */
  async #newKey() {
    const door = this.draft.label || AFTI.core.ui.describe(this.doc.uuid);
    const answer = await foundry.applications.api.DialogV2.prompt({
      window: { title: "AFTI.BINTERACT.Key.New", icon: "fa-solid fa-key" }, classes: ["afti-app"], rejectClose: false,
      content: `<p>${L("AFTI.BINTERACT.Key.NewHint")}</p><input type="text" name="name" class="afti-input-big" value="${AFTI.core.utils.escape(L("AFTI.BINTERACT.Key.NewName", { door }))}" autofocus>`,
      ok: { label: L("AFTI.CORE.Add"), icon: "fa-solid fa-key", callback: (ev, button) => ({ name: button.form.elements.name.value.trim() }) }
    });
    if (!answer?.name) return;
    const item = await Item.implementation.create({ name: answer.name, type: "loot", img: "icons/sundries/misc/key-steel-grey.webp" });
    if (item) await this.#setKey(item.uuid);
  }

  #read() {
    const fd = new foundry.applications.ux.FormDataExtended(this.element).object;
    const num = v => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
    const d = this.draft;
    for (const [k, v] of Object.entries(fd)) {
      if (!(k in d)) continue;
      d[k] = ["detectDC", "saveDC"].includes(k) ? num(v) : typeof d[k] === "boolean" ? !!v : (v ?? "");
    }
  }

  static async #onSubmit() {
    this.#read();
    const { enabled, ...d } = clone(this.draft);
    if (this.isDoor) {
      const S = CONST.WALL_DOOR_STATES, isNew = d.key && !D.dataOf(this.doc)?.key;
      await D.save(this.doc, { ...d, enabled });
      if (isNew && this.doc.ds === S.CLOSED) await this.doc.update({ ds: S.LOCKED }, { sound: false });      // con llave nueva, queda cerrada con llave
      return;
    }
    // Una placa o una zona no hacen daño por sí mismas: para eso están la trampa o la acción de daño.
    if (d.kind !== "trap") d.damage = "";
    if (d.kind === "zone") d.detectDC = null;
    d.saveDC ??= 13;
    const region = this.doc.parent;
    await this.doc.update({ disabled: !enabled, name: d.label || L(`AFTI.BINTERACT.Type.${d.kind}`), system: Z.toSystem(d) });
    if (region.behaviors.size === 1 && d.label && region.name !== d.label) await region.update({ name: d.label });
  }
}
