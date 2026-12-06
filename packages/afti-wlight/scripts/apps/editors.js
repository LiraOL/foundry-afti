import { MODULE_ID, DEFAULT_CURVE, sceneConfig, curveAt, apply } from "../api.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Configuración de W.Light de una escena: activa, interior, transición y curva. */
export class SceneLightEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ scene, ...options } = {}) {
    super({ id: `afti-wlight-scene-${scene.id}`, ...options });
    this.scene = scene;
    this.draft = foundry.utils.deepClone(sceneConfig(scene));
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-wlight-editor"],
    window: { title: "AFTI.WLIGHT.SceneTitle", icon: "fa-solid fa-sun", resizable: true },
    position: { width: 560, height: "auto" },
    form: { handler: SceneLightEditor.#onSubmit, closeOnSubmit: true },
    actions: { addPoint: SceneLightEditor.#onAdd, removePoint: SceneLightEditor.#onRemove, reset: SceneLightEditor.#onReset }
  };

  static PARTS = { main: { template: "modules/afti-wlight/templates/scene-editor.hbs" } };

  get title() { return `${L("AFTI.WLIGHT.SceneTitle")}: ${this.scene.name}`; }

  async _prepareContext() {
    const rows = this.draft.curve.map((p, i) => ({ ...p, index: i, hasColor: !!p.color, colorValue: p.color || "#ffffff", pct: Math.round(p.darkness * 100) }));
    // Pequeña gráfica de la curva (24 columnas).
    const bars = Array.from({ length: 24 }, (_, h) => {
      const v = curveAt(this.draft.curve, h + 0.5);
      return { h, height: Math.round(v.darkness * 100), tint: v.intensity > 0 ? `hsl(${Math.round(v.hue * 360)} 70% 60%)` : "" };
    });
    return { draft: this.draft, rows, bars };
  }

  #read() {
    if (!this.rendered) return;
    const fd = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    this.draft.enabled = !!fd.enabled;
    this.draft.indoor = !!fd.indoor;
    this.draft.night = !!fd.night;
    this.draft.transitionSeconds = Math.max(0, Number(fd.transitionSeconds) || 0);
    this.draft.curve = Object.values(fd.curve ?? {}).map(r => ({
      hour: Math.clamp(Number(r.hour) || 0, 0, 24),
      darkness: Math.clamp((Number(r.pct) || 0) / 100, 0, 1),
      color: r.hasColor ? (r.color || "#ffffff") : null
    })).sort((a, b) => a.hour - b.hour);
  }

  _onChangeForm() {
    this.#read();
  }

  static #onAdd() {
    this.#read();
    this.draft.curve.push({ hour: 12, darkness: 0, color: null });
    this.draft.curve.sort((a, b) => a.hour - b.hour);
    this.render();
  }

  static #onRemove(event, target) {
    this.#read();
    this.draft.curve.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onReset() {
    this.draft.curve = foundry.utils.deepClone(DEFAULT_CURVE);
    this.render();
  }

  static async #onSubmit() {
    this.#read();
    await this.scene.update({ [`flags.${MODULE_ID}`]: this.draft }, { afti: { source: MODULE_ID } });
    if (game.user.isGM) await apply(this.scene, { force: true });
  }
}

/** Horario, proyección y parpadeo de una luz ambiental. */
export class LightEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ light, ...options } = {}) {
    super({ id: `afti-wlight-light-${light.id}`, ...options });
    this.light = light;
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-wlight-editor"],
    window: { title: "AFTI.WLIGHT.LightTitle", icon: "fa-solid fa-lightbulb" },
    position: { width: 460, height: "auto" },
    form: { handler: LightEditor.#onSubmit, closeOnSubmit: true }
  };

  static PARTS = { main: { template: "modules/afti-wlight/templates/light-editor.hbs" } };

  async _prepareContext() {
    const f = this.light.flags?.[MODULE_ID] ?? {};
    const s = f.schedule ?? null;
    const mode = !s ? "none" : (Array.isArray(s.phases) && s.phases.length ? "phases" : "hours");
    const p = { enabled: false, length: 3, width: 1, color: "#ffd27a", alpha: 0.35, ...(f.projection ?? {}) };
    const phases = ["dawn", "day", "dusk", "night"].map(id => ({ id, label: L(`AFTI.WCLOCK.Phase.${id}`), checked: s?.phases?.includes(id) }));
    return {
      mode, on: s?.on ?? "19:00", off: s?.off ?? "07:00", phases, projection: p, flicker: !!f.flicker,
      modes: { none: L("AFTI.WLIGHT.Schedule.none"), hours: L("AFTI.WLIGHT.Schedule.hours"), phases: L("AFTI.WLIGHT.Schedule.phases") }
    };
  }

  static async #onSubmit(event, form, formData) {
    const fd = foundry.utils.expandObject(formData.object);
    let schedule = null;
    if (fd.mode === "hours") schedule = { on: fd.on || "19:00", off: fd.off || "07:00" };
    else if (fd.mode === "phases") {
      const phases = Object.entries(fd.phase ?? {}).filter(([, v]) => v).map(([k]) => k);
      schedule = phases.length ? { phases } : null;
    }
    const pr = fd.projection ?? {};
    const projection = {
      enabled: !!pr.enabled, length: Math.max(0.5, Number(pr.length) || 3), width: Math.max(0.25, Number(pr.width) || 1),
      color: pr.color || "#ffd27a", alpha: Math.clamp(Number(pr.alpha) || 0.35, 0, 1)
    };
    await this.light.update({
      [`flags.${MODULE_ID}.schedule`]: schedule ?? new foundry.data.operators.ForcedDeletion(),
      [`flags.${MODULE_ID}.projection`]: projection,
      [`flags.${MODULE_ID}.flicker`]: !!fd.flicker
    });
    if (game.user.isGM) await apply(this.light.parent);
  }
}
