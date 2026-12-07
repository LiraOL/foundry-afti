import * as A from "../api.js";
import { pickPoint, drawRoutes, clearRoutes } from "../canvas.js";
import { pauseReason, setPaused, sync } from "../runner.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Horario de un token: pasos a su hora (mostrar, ocultar, ir a, patrullar, acción). */
export class RoutineApp extends ApplicationV2 {
  constructor({ token, ...options } = {}) {
    const doc = token.document ?? token;
    super({ id: `afti-wauto-routine-${doc.id}`, ...options });
    this.doc = doc;
    const r = doc.flags?.[A.MODULE_ID]?.routine ?? {};
    this.draft = {
      enabled: r.enabled !== false,
      steps: foundry.utils.deepClone(r.steps ?? []).map(s => {
        if (s.do === "action") { s.actions ??= s.action ? [s.action] : []; delete s.action; }
        return s;
      })
    };
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wauto-routine"],
    window: { title: "AFTI.WAUTO.RoutineTitle", icon: "fa-solid fa-calendar-day", resizable: true },
    position: { width: 640, height: "auto" },
    actions: {
      addStep: RoutineApp.#onAddStep, deleteStep: RoutineApp.#onDeleteStep, pickPoint: RoutineApp.#onPickPoint,
      herePoint: RoutineApp.#onHerePoint, sort: RoutineApp.#onSort, save: RoutineApp.#onSave,
      togglePause: RoutineApp.#onTogglePause, preview: RoutineApp.#onPreview, routes: RoutineApp.#onRoutes, remove: RoutineApp.#onRemove
    }
  };

  get title() { return `${L("AFTI.WAUTO.RoutineTitle")}: ${this.doc.name}`; }

  async _renderHTML() {
    const esc = AFTI.core.utils.escape;
    const routes = A.routesOf(this.doc.parent);
    const reason = pauseReason(this.doc);
    const r = A.routineOf(this.doc);
    const st = A.stateAt(this.doc);
    const div = document.createElement("div");
    div.className = "afti-col";
    const stepRow = (s, i) => {
      let params = "";
      if (s.do === "moveTo") params = `<span class="afti-muted">${s.point ? `(${Math.round(s.point.x)}, ${Math.round(s.point.y)})` : L("AFTI.WAUTO.NoPoint")}</span>
        <button type="button" class="afti-btn small" data-action="pickPoint" data-tooltip="${L("AFTI.WAUTO.PickOnMap")}"><i class="fa-solid fa-location-crosshairs"></i></button>
        <button type="button" class="afti-btn small" data-action="herePoint" data-tooltip="${L("AFTI.WAUTO.HerePoint")}"><i class="fa-solid fa-location-dot"></i></button>`;
      else if (s.do === "patrol") params = `<select name="route">${Object.values(routes).length ? "" : `<option value="">${L("AFTI.WAUTO.NoRoutes")}</option>`}
          ${Object.values(routes).map(x => `<option value="${x.id}" ${s.route === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
        <label class="afti-row">${L("AFTI.WAUTO.Until")} <input type="text" name="until" value="${esc(s.until ?? "")}" placeholder="—" style="width:4.5rem"></label>`;
      return `<li class="afti-col" data-i="${i}">
        <div class="afti-row">
          <input type="text" name="at" value="${esc(s.at ?? "")}" placeholder="08:00" style="width:4.5rem">
          <select name="do">${A.STEP_TYPES.map(t => `<option value="${t}" ${s.do === t ? "selected" : ""}>${L(`AFTI.WAUTO.Do.${t}`)}</option>`).join("")}</select>
          ${params}
          <span class="afti-grow"></span>
          <button type="button" class="afti-btn small danger" data-action="deleteStep"><i class="fa-solid fa-trash"></i></button>
        </div>
        ${s.do === "action" ? `<div data-actions="${i}"></div>` : ""}
      </li>`;
    };
    div.innerHTML = `
      <div class="afti-row">
        <label class="afti-row"><input type="checkbox" name="enabled" ${this.draft.enabled ? "checked" : ""}> ${L("AFTI.WAUTO.Enabled")}</label>
        <span class="afti-grow"></span>
        ${r ? `<button type="button" class="afti-btn small ${r.paused ? "primary" : ""}" data-action="togglePause"><i class="fa-solid ${r.paused ? "fa-play" : "fa-pause"}"></i> ${L(r.paused ? "AFTI.WAUTO.Resume" : "AFTI.WAUTO.Pause")}</button>` : ""}
      </div>
      ${reason && reason !== "disabled" ? `<p class="afti-badge warn">${L(`AFTI.WAUTO.Paused.${reason}`)}</p>` : ""}
      ${st?.label ? `<p class="afti-muted"><i class="fa-solid fa-clock"></i> ${L("AFTI.WAUTO.Now")}: ${esc(st.label)}</p>` : ""}
      <p class="afti-hint">${L("AFTI.WAUTO.RoutineHint")}</p>
      <ul class="afti-list afti-wauto-steps">${this.draft.steps.map(stepRow).join("")}</ul>
      ${this.draft.steps.length ? "" : `<p class="afti-empty">${L("AFTI.WAUTO.NoSteps")}</p>`}
      <div class="afti-row">
        <button type="button" class="afti-btn small" data-action="addStep"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.AddStep")}</button>
        <button type="button" class="afti-btn small" data-action="sort"><i class="fa-solid fa-arrow-down-1-9"></i> ${L("AFTI.WAUTO.Sort")}</button>
        <button type="button" class="afti-btn small" data-action="routes"><i class="fa-solid fa-route"></i> ${L("AFTI.WAUTO.Routes")}</button>
        <button type="button" class="afti-btn small" data-action="preview"><i class="fa-solid fa-film"></i> ${L("AFTI.WAUTO.Preview")}</button>
      </div>
      <div class="afti-row">
        ${r ? `<button type="button" class="afti-btn small danger" data-action="remove"><i class="fa-solid fa-trash"></i> ${L("AFTI.WAUTO.RemoveRoutine")}</button>` : ""}
        <span class="afti-grow"></span>
        <button type="button" class="afti-btn primary" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
      </div>`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onRender() {
    const el = this.element;
    el.querySelector("[name=enabled]")?.addEventListener("change", ev => { this.draft.enabled = ev.currentTarget.checked; });
    el.querySelectorAll(".afti-wauto-steps > li").forEach(li => {
      const s = this.draft.steps[Number(li.dataset.i)];
      li.querySelector("[name=at]").addEventListener("change", ev => {
        const v = ev.currentTarget.value.trim();
        if (A.atSec(v) === null) { ui.notifications.warn(L("AFTI.WAUTO.BadTime")); ev.currentTarget.value = s.at ?? ""; return; }
        s.at = v;
      });
      li.querySelector("[name=do]").addEventListener("change", ev => {
        s.do = ev.currentTarget.value;
        if (s.do === "action") s.actions ??= [];
        if (s.do === "patrol") s.route ??= Object.keys(A.routesOf(this.doc.parent))[0];
        this.render();
      });
      li.querySelector("[name=route]")?.addEventListener("change", ev => { s.route = ev.currentTarget.value; });
      li.querySelector("[name=until]")?.addEventListener("change", ev => {
        const v = ev.currentTarget.value.trim();
        if (v && A.atSec(v) === null) { ui.notifications.warn(L("AFTI.WAUTO.BadTime")); ev.currentTarget.value = s.until ?? ""; return; }
        s.until = v || undefined;
      });
      const box = li.querySelector("[data-actions]");
      if (box) AFTI.core.ui.actionList(box, s.actions);
    });
    if (canvas.scene === this.doc.parent) drawRoutes(A.routesOf(this.doc.parent));
  }

  _onClose(options) {
    super._onClose(options);
    clearRoutes();
  }

  #step(target) { return this.draft.steps[Number(target.closest("[data-i]").dataset.i)]; }

  static #onAddStep() {
    const last = this.draft.steps.at(-1);
    this.draft.steps.push({ at: last?.at ?? "08:00", do: "show" });
    this.render();
  }

  static #onDeleteStep(event, target) {
    this.draft.steps.splice(Number(target.closest("[data-i]").dataset.i), 1);
    this.render();
  }

  static async #onPickPoint(event, target) {
    const s = this.#step(target);
    if (canvas.scene !== this.doc.parent) return ui.notifications.warn(L("AFTI.WAUTO.ViewScene"));
    this.minimize();
    const p = await pickPoint();
    this.maximize();
    if (p) { s.point = p; this.render(); }
  }

  static #onHerePoint(event, target) {
    const s = this.#step(target);
    s.point = A.centerOf(this.doc);
    this.render();
  }

  static #onSort() {
    this.draft.steps.sort((a, b) => (A.atSec(a.at) ?? 0) - (A.atSec(b.at) ?? 0));
    this.render();
  }

  static async #onSave() {
    const steps = this.draft.steps.filter(s => A.atSec(s.at) !== null).map(s => {
      const out = { at: s.at, do: s.do };
      if (s.do === "moveTo") out.point = s.point ?? A.centerOf(this.doc);
      if (s.do === "patrol") { out.route = s.route ?? null; if (s.until) out.until = s.until; }
      if (s.do === "action") out.actions = (s.actions ?? []).filter(a => a?.type);
      return out;
    });
    await this.doc.update({
      [`flags.${A.MODULE_ID}.routine.enabled`]: this.draft.enabled,
      [`flags.${A.MODULE_ID}.routine.steps`]: steps
    }, A.stamp());
    ui.notifications.info(L("AFTI.WAUTO.Saved"));
    sync(this.doc.parent);
    this.render();
  }

  static async #onTogglePause() {
    const r = A.routineOf(this.doc);
    await setPaused(this.doc, !r?.paused, "token");
    this.render();
  }

  static #onPreview() { AFTI.wauto.openPreview(this.doc.parent); }
  static #onRoutes() { AFTI.wauto.openRoutes(this.doc.parent); }

  static async #onRemove() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.WAUTO.RemoveRoutine"), L("AFTI.WAUTO.RemoveConfirm", { name: this.doc.name }));
    if (!ok) return;
    await this.doc.update({ [`flags.${A.MODULE_ID}.routine`]: new foundry.data.operators.ForcedDeletion() }, A.stamp());
    this.close();
  }
}
