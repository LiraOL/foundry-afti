import { renderOptions } from "./options-editor.js";
import { MODULE_ID, TYPES, ICONS, dataOf, defaults, reset } from "../api.js";
import * as K from "../keys.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Configuración de una loseta interactiva. */
export class InteractConfig extends ApplicationV2 {
  constructor({ tile, ...options } = {}) {
    super({ id: `afti-binteract-config-${tile.id}`, ...options });
    this.tile = tile;
    this.draft = foundry.utils.deepClone(dataOf(tile) ?? { ...defaults(), enabled: false });
    this.enabled = !!dataOf(tile);
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-binteract-config"],
    window: { title: "AFTI.BINTERACT.ConfigTitle", icon: "fa-solid fa-hand-pointer", resizable: true },
    position: { width: 640, height: "auto" },
    form: { handler: InteractConfig.#onSubmit, closeOnSubmit: true },
    actions: { reset: InteractConfig.#onReset, remove: InteractConfig.#onRemove }
  };

  get title() { return `${L("AFTI.BINTERACT.ConfigTitle")}: ${this.tile.flags?.["afti-binteract"]?.label || this.tile.texture?.src?.split("/").pop() || this.tile.id}`; }

  async _renderHTML() {
    const d = this.draft;
    const esc = AFTI.core.utils.escape;
    const skills = Object.entries(CONFIG.DND5E?.skills ?? {}).map(([k, v]) => ({ k, label: game.i18n.localize(v.label ?? k) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const opt = (v, label, sel) => `<option value="${v}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(label)}</option>`;
    const check = (name, key) => `<label class="afti-row afti-check"><input type="checkbox" name="${name}" ${d[name] ? "checked" : ""}> ${L(key)}</label>`;
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `
      <div class="afti-row">
        <label>${L("AFTI.BINTERACT.Field.type")}
          <select name="type">${TYPES.map(t => opt(t, L(`AFTI.BINTERACT.Type.${t}`), d.type)).join("")}</select></label>
        <label class="afti-grow afti-row">${L("AFTI.BINTERACT.Field.label")}
          <input type="text" name="label" value="${esc(d.label)}" class="afti-grow" placeholder="${L(`AFTI.BINTERACT.Type.${d.type}`)}"></label>
        <label>${L("AFTI.BINTERACT.Field.range")} <input type="number" name="range" value="${d.range}" min="0" step="0.5" style="width:4rem"></label>
      </div>
      <p class="afti-hint"><i class="${ICONS[d.type]}"></i> ${L(`AFTI.BINTERACT.TypeHint.${d.type}`)}</p>
      <fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.Field.check")}</legend>
        <div class="afti-row">
          <select name="skill"><option value="">— ${L("AFTI.BINTERACT.NoCheck")} —</option>${skills.map(s => opt(s.k, s.label, d.check?.skill)).join("")}</select>
          <label>${L("AFTI.BINTERACT.Field.dc")} <input type="number" name="dc" value="${d.check?.dc ?? 12}" min="1" style="width:4rem"></label>
        </div>
      </fieldset>
      ${d.type === "container" ? K.keyFieldset(d, check, { hint: "AFTI.BINTERACT.Key.HintChest" }) : ""}
      <fieldset class="afti-fieldset"><legend>${L("AFTI.BINTERACT.Field.detect")}</legend>
        <label class="afti-row"><input type="number" name="detect" value="${d.detect?.passive ?? ""}" min="1" style="width:4rem" placeholder="—"> ${L("AFTI.BINTERACT.DetectHint")}</label>
        <div class="afti-row"><label class="afti-row">${L("AFTI.BINTERACT.Share.label")} <select name="share">${["", "finder", "party"].map(v => opt(v, L(`AFTI.BINTERACT.Share.${v || "default"}`), d.detect?.share)).join("")}</select></label>
        <label class="afti-row"><input type="checkbox" name="rollOnly" ${d.detect?.rollOnly ? "checked" : ""}> ${L("AFTI.BINTERACT.RollOnly")}</label></div>
        ${d.detectedBy?.length ? `<p class="afti-muted">${L("AFTI.BINTERACT.DetectedBy")}: ${d.detectedBy.map(id => esc(game.actors.get(id)?.name ?? id)).join(", ")}</p>` : ""}
      </fieldset>
      <label class="afti-col">${L("AFTI.BINTERACT.Field.text")}
        <textarea name="text" rows="3" placeholder="${L("AFTI.BINTERACT.TextHint")}">${esc(d.text ?? "")}</textarea></label>
      ${d.type === "hideSpot" ? `<label class="afti-row">${L("AFTI.BINTERACT.Field.hideBonus")} <input type="number" name="hideBonus" value="${d.hideBonus}" min="0" max="10" style="width:4rem"></label>` : ""}
      <fieldset class="afti-fieldset"><legend><i class="fa-solid fa-check"></i> ${L(d.type === "lever" ? "AFTI.BINTERACT.OnUse" : "AFTI.BINTERACT.OnSuccess")}</legend><div data-list="onSuccess"></div></fieldset>
      <fieldset class="afti-fieldset"><legend><i class="fa-solid fa-xmark"></i> ${L(d.type === "trap" ? "AFTI.BINTERACT.OnTrigger" : "AFTI.BINTERACT.OnFail")}</legend><div data-list="onFail"></div></fieldset>
      <fieldset class="afti-fieldset"><legend><i class="fa-solid fa-list-check"></i> ${L("AFTI.BINTERACT.Option.Title")}</legend><div data-options></div></fieldset>
      <div class="afti-row">
        <label class="afti-row"><input type="checkbox" name="once" ${d.once ? "checked" : ""}> ${L("AFTI.BINTERACT.Field.once")}</label>
        <span class="afti-muted">${d.used ? L("AFTI.BINTERACT.IsUsed") : ""} ${d.disarmed ? L("AFTI.BINTERACT.IsDisarmed") : ""} ${d.type === "lever" ? `· ${L(`AFTI.BINTERACT.State.${d.state}`)}` : ""} ${d.type === "container" && d.key && d.unlocked ? L("AFTI.BINTERACT.Key.IsOpen") : ""}</span>
      </div>
      <div class="afti-row afti-event-footer">
        ${this.enabled ? `<button type="button" class="afti-btn danger" data-action="remove"><i class="fa-solid fa-trash"></i> ${L("AFTI.BINTERACT.Remove")}</button>
        <button type="button" class="afti-btn" data-action="reset"><i class="fa-solid fa-rotate-left"></i> ${L("AFTI.BINTERACT.Reset")}</button>` : ""}
        <span class="afti-grow"></span>
        <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
      </div>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    for (const key of ["onSuccess", "onFail"]) {
      const el = this.element.querySelector(`[data-list=${key}]`);
      this.draft[key] ??= [];
      AFTI.core.ui.actionList(el, this.draft[key]);
    }
    renderOptions(this.element.querySelector("[data-options]"), this.draft.options ??= [], { zone: false });
    K.bindKeyFieldset(this.element, {
      set: key => { this.#read(); this.draft.key = key; this.draft.unlocked = false; this.render(); },
      defaultName: () => L("AFTI.BINTERACT.Key.NewNameChest", { chest: this.draft.label || L("AFTI.BINTERACT.Type.container") })
    });
    // Cambiar el tipo redibuja (los campos dependen del tipo).
    this.element.querySelector("[name=type]")?.addEventListener("change", ev => { this.#read(); this.draft.type = ev.currentTarget.value; this.render(); });
    const text = this.element.querySelector("[name=text]");
    text?.addEventListener("drop", ev => {
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.uuid) { ev.preventDefault(); text.value = data.uuid; }
    });
  }

  #read() {
    const fd = new foundry.applications.ux.FormDataExtended(this.element).object;
    const d = this.draft;
    d.type = fd.type ?? d.type;
    d.label = fd.label ?? "";
    d.range = Math.max(0, Number(fd.range) || 1);
    d.check = fd.skill ? { skill: fd.skill, dc: Math.max(1, Number(fd.dc) || 10) } : null;
    d.detect = Number(fd.detect) > 0 ? { passive: Number(fd.detect), share: fd.share ?? "", rollOnly: !!fd.rollOnly } : null;
    d.text = fd.text ?? "";
    if ("hideBonus" in fd) d.hideBonus = Math.max(0, Number(fd.hideBonus) || 0);
    d.once = !!fd.once;
    if (this.element.querySelector("[name=keyParty]")) for (const k of ["keyParty", "keyUse", "keyTell"]) d[k] = !!fd[k];
  }

  static async #onSubmit() {
    this.#read();
    const { enabled, ...data } = this.draft;
    data.onSuccess = (data.onSuccess ?? []).filter(a => a.type);
    data.onFail = (data.onFail ?? []).filter(a => a.type);
    await this.tile.update({ [`flags.${MODULE_ID}`]: data });
  }

  static async #onReset() {
    await reset(this.tile);
    this.draft = foundry.utils.deepClone(dataOf(this.tile));
    this.render();
  }

  static async #onRemove() {
    await this.tile.update({ [`flags.${MODULE_ID}`]: new foundry.data.operators.ForcedDeletion() });
    this.close();
  }
}
