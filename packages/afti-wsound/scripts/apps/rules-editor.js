import { MODULE_ID, normalizeRule, defaultPriority, musicOptions } from "../api.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Editor de reglas de música y ambiente, de una escena o generales (scene = null). */
export class RulesEditor extends ApplicationV2 {
  constructor({ scene = null, ...options } = {}) {
    super({ id: `afti-wsound-rules-${scene?.id ?? "global"}`, ...options });
    this.scene = scene;
    const raw = scene ? (scene.getFlag(MODULE_ID, "rules") ?? []) : (game.settings.get(MODULE_ID, "globalRules") ?? []);
    this.draft = raw.map((r, i) => normalizeRule(r, i));
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-wsound-rules"],
    window: { title: "AFTI.WSOUND.RulesTitle", icon: "fa-solid fa-music", resizable: true },
    position: { width: 760, height: 640 },
    form: { handler: RulesEditor.#onSubmit, closeOnSubmit: true },
    actions: { add: RulesEditor.#onAdd, remove: RulesEditor.#onRemove, browse: RulesEditor.#onBrowse }
  };

  get title() {
    return `${L("AFTI.WSOUND.RulesTitle")}: ${this.scene ? this.scene.name : L("AFTI.WSOUND.GlobalRules")}`;
  }

  async _renderHTML() {
    const opt = (value, label, sel) => `<option value="${value}" ${String(sel) === String(value) ? "selected" : ""}>${label}</option>`;
    const any = L("AFTI.WSOUND.Any");
    const phases = ["dawn", "day", "dusk", "night"];
    const weathers = ["clear", "fog", "rain", "storm", "snow"];
    const regions = this.scene?.regions.contents ?? [];
    const esc = AFTI.core.utils.escape;
    const rows = this.draft.map((r, i) => {
      const w = r.when;
      const combat = w.combat === true ? "yes" : w.combat === false ? "no" : "";
      return `<fieldset class="afti-fieldset afti-wsound-rule" data-index="${i}">
        <legend>#${i + 1}</legend>
        <div class="afti-row">
          <label>${L("AFTI.WSOUND.Priority")} <input type="number" name="r.${i}.priority" value="${r.priority}" style="width:5rem" placeholder="${defaultPriority(w)}"></label>
          <label>${L("AFTI.WSOUND.Combat")} <select name="r.${i}.combat">${opt("", any, combat)}${opt("yes", L("AFTI.CORE.Yes"), combat)}${opt("no", L("AFTI.CORE.No"), combat)}</select></label>
          <label>${L("AFTI.WSOUND.Phase")} <select name="r.${i}.phase">${opt("", any, w.phase ?? "")}${phases.map(p => opt(p, L(`AFTI.WSOUND.PhaseName.${p}`), w.phase ?? "")).join("")}</select></label>
          <label>${L("AFTI.WSOUND.Weather")} <select name="r.${i}.weather">${opt("", any, w.weather ?? "")}${weathers.map(p => opt(p, L(`AFTI.WSOUND.WeatherName.${p}`), w.weather ?? "")).join("")}</select></label>
          ${this.scene ? `<label>${L("AFTI.WSOUND.Region")} <select name="r.${i}.region">${opt("", any, w.region ?? "")}${regions.map(g => opt(g.id, esc(g.name), w.region ?? "")).join("")}</select></label>` : ""}
          <span class="afti-grow"></span>
          <button type="button" class="afti-btn small danger" data-action="remove" data-index="${i}"><i class="fa-solid fa-trash"></i></button>
        </div>
        <label class="afti-row">${L("AFTI.WSOUND.Music")}
          <select name="r.${i}.music" class="afti-grow"><option value="">— ${L("AFTI.CORE.None")} —</option>${musicOptions(r.music)}</select></label>
        <div class="afti-row">
          <label class="afti-grow afti-row">${L("AFTI.WSOUND.Ambience")} <input type="text" name="r.${i}.ambience" value="${esc(r.ambience ?? "")}" class="afti-grow"></label>
          <button type="button" class="afti-btn small" data-action="browse" data-index="${i}"><i class="fa-solid fa-folder-open"></i></button>
          <label>${L("AFTI.WSOUND.Fade")} <input type="number" name="r.${i}.fade" value="${r.fade}" min="0" step="250" style="width:5.5rem"> ms</label>
        </div>
      </fieldset>`;
    }).join("");
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `<p class="afti-hint">${L("AFTI.WSOUND.RulesHint")}</p>
      ${rows || `<p class="afti-empty">${L("AFTI.WSOUND.NoRules")}</p>`}
      <div class="afti-row">
        <button type="button" class="afti-btn" data-action="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.WSOUND.AddRule")}</button>
        <span class="afti-grow"></span>
        <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
      </div>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  #read() {
    if (!this.rendered) return;
    const fd = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    this.draft = Object.values(fd.r ?? {}).map((x, i) => {
      const when = {
        combat: x.combat === "yes" ? true : x.combat === "no" ? false : null,
        phase: x.phase || null, weather: x.weather || null, region: x.region || null
      };
      return normalizeRule({
        id: this.draft[i]?.id || foundry.utils.randomID(8),
        priority: x.priority === "" || x.priority === null || x.priority === undefined ? null : Number(x.priority),
        when, music: x.music || null, ambience: x.ambience || null, fade: Number(x.fade)
      }, i);
    });
  }

  static #onAdd() {
    this.#read();
    this.draft.push(normalizeRule({ id: foundry.utils.randomID(8) }, this.draft.length));
    this.render();
  }

  static #onRemove(event, target) {
    this.#read();
    this.draft.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onBrowse(event, target) {
    const input = this.element.querySelector(`[name="r.${target.dataset.index}.ambience"]`);
    new foundry.applications.apps.FilePicker.implementation({
      type: "audio", current: input.value, callback: path => { input.value = path; }
    }).render({ force: true });
  }

  static async #onSubmit() {
    this.#read();
    const data = this.draft.map(({ source, ...r }) => r);
    if (this.scene) await this.scene.setFlag(MODULE_ID, "rules", data);
    else await game.settings.set(MODULE_ID, "globalRules", data);
    AFTI.wsound.evaluate();
  }
}
