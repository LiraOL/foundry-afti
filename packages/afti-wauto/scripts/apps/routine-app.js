import * as A from "../api.js";
import * as Alerts from "../alerts.js";
import { pickPoint, drawRoutes, clearRoutes } from "../canvas.js";
import { pauseReason, setPaused, sync } from "../runner.js";
import { switchTo, comeBack } from "../timers.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const ICONS = { clock: "fa-solid fa-clock", scene: "fa-solid fa-hourglass-half", players: "fa-solid fa-user-clock" };

/** Rutinas de un token: una o varias, cada una con sus pasos y su forma de medir el tiempo, y lo que las interrumpe. */
export class RoutineApp extends ApplicationV2 {
  constructor({ token, ...options } = {}) {
    const doc = token.document ?? token;
    super({ id: `afti-wauto-routine-${doc.id}`, ...options });
    this.doc = doc;
    const r = foundry.utils.deepClone(doc.flags?.[A.MODULE_ID]?.routine ?? {});
    const list = r.list?.length ? r.list : [{ id: "main", name: "", time: "clock", steps: r.steps ?? [] }];
    for (const x of list) for (const s of x.steps ??= []) if (s.do === "action") { s.actions ??= s.action ? [s.action] : []; delete s.action; }
    this.draft = { enabled: r.enabled !== false, list, alerts: (r.alerts ?? []).map(a => ({ ...Alerts.createAlert(), ...a })) };
    this.sel = A.routineOf(doc)?.current.id ?? list[0].id;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wauto-routine"],
    window: { title: "AFTI.WAUTO.RoutineTitle", icon: "fa-solid fa-calendar-day", resizable: true },
    position: { width: 700, height: "auto" },
    actions: {
      pickRoutine: RoutineApp.#onPickRoutine, addRoutine: RoutineApp.#onAddRoutine, deleteRoutine: RoutineApp.#onDeleteRoutine, useRoutine: RoutineApp.#onUseRoutine,
      addStep: RoutineApp.#onAddStep, deleteStep: RoutineApp.#onDeleteStep, pickPoint: RoutineApp.#onPickPoint,
      herePoint: RoutineApp.#onHerePoint, sort: RoutineApp.#onSort, save: RoutineApp.#onSave,
      addAlert: RoutineApp.#onAddAlert, deleteAlert: RoutineApp.#onDeleteAlert, pickDoor: RoutineApp.#onPickDoor, resetDone: RoutineApp.#onResetDone,
      togglePause: RoutineApp.#onTogglePause, preview: RoutineApp.#onPreview, routes: RoutineApp.#onRoutes, remove: RoutineApp.#onRemove
    }
  };

  get title() { return `${L("AFTI.WAUTO.RoutineTitle")}: ${this.doc.name}`; }
  get routine() { return this.draft.list.find(r => r.id === this.sel) ?? this.draft.list[0]; }
  #name = r => r.name || L("AFTI.WAUTO.RoutineN", { n: this.draft.list.indexOf(r) + 1 });

  async _renderHTML() {
    const esc = AFTI.core.utils.escape;
    const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(label)}</option>`;
    const reason = pauseReason(this.doc), saved = A.routineOf(this.doc), st = A.stateAt(this.doc);
    const r = this.routine, timer = A.isTimer(r), many = this.draft.list.length > 1;
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `
      <div class="afti-row">
        <label class="afti-row"><input type="checkbox" name="enabled" ${this.draft.enabled ? "checked" : ""}> ${L("AFTI.WAUTO.Enabled")}</label>
        <span class="afti-grow"></span>
        ${saved ? `<button type="button" class="afti-btn small ${saved.paused || reason === "errand" ? "primary" : ""}" data-action="togglePause"><i class="fa-solid ${saved.paused || reason === "errand" ? "fa-play" : "fa-pause"}"></i> ${L(saved.paused || reason === "errand" ? "AFTI.WAUTO.Resume" : "AFTI.WAUTO.Pause")}</button>` : ""}
      </div>
      ${reason && reason !== "disabled" ? `<p class="afti-badge warn">${L(`AFTI.WAUTO.Paused.${reason}`)}</p>` : ""}
      ${st?.label ? `<p class="afti-muted"><i class="fa-solid fa-clock"></i> ${L("AFTI.WAUTO.Now")}: ${esc(st.label)}</p>` : ""}
      <div class="afti-row afti-wauto-tabs">${this.draft.list.map(x => `<button type="button" class="afti-btn small ${x === r ? "active" : ""}" data-action="pickRoutine" data-id="${x.id}"><i class="${ICONS[x.time ?? "clock"]}"></i> ${esc(this.#name(x))}${saved?.current.id === x.id && many ? ` <i class="fa-solid fa-play" title="${L("AFTI.WAUTO.IsCurrent")}"></i>` : ""}</button>`).join("")}
        <button type="button" class="afti-btn small" data-action="addRoutine" title="${L("AFTI.WAUTO.AddRoutineHint")}"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.AddRoutine")}</button></div>
      <div class="afti-row">
        <label class="afti-field"><span>${L("AFTI.WAUTO.Name")}</span><input type="text" data-r="name" value="${esc(r.name ?? "")}" placeholder="${esc(L("AFTI.WAUTO.RoutineN", { n: this.draft.list.indexOf(r) + 1 }))}"></label>
        <label class="afti-field"><span>${L("AFTI.WAUTO.TimeLabel")}</span><select data-r="time">${A.TIMES.map(t => opt(t, L(`AFTI.WAUTO.Time.${t}`), r.time ?? "clock")).join("")}</select></label>
        ${many ? `<span class="afti-grow"></span>${saved?.list.some(x => x.id === r.id) && saved.current.id !== r.id ? `<button type="button" class="afti-btn small" data-action="useRoutine"><i class="fa-solid fa-play"></i> ${L("AFTI.WAUTO.UseNow")}</button>` : ""}
          <button type="button" class="afti-btn small danger" data-action="deleteRoutine" title="${L("AFTI.WAUTO.DeleteRoutine")}"><i class="fa-solid fa-trash"></i></button>` : ""}
      </div>
      <p class="afti-hint">${L(`AFTI.WAUTO.TimeHint.${r.time ?? "clock"}`)}</p>
      <ul class="afti-list afti-wauto-steps">${r.steps.map((s, i) => this.#stepRow(s, i, r, opt)).join("")}</ul>
      ${r.steps.length ? "" : `<p class="afti-empty">${L("AFTI.WAUTO.NoSteps")}</p>`}
      ${timer ? `<div class="afti-row afti-wauto-end"><label class="afti-row">${L("AFTI.WAUTO.End.label")} <select data-r="end">${A.ENDS.filter(e => e !== "go" || many).map(e => opt(e, L(`AFTI.WAUTO.End.${e}`), r.end ?? "loop")).join("")}</select></label>
        ${r.end === "go" ? `<select data-r="next">${this.draft.list.filter(x => x !== r).map(x => opt(x.id, this.#name(x), r.next)).join("")}</select>` : ""}
        ${r.end === "stay" ? "" : `<label class="afti-row">${L("AFTI.WAUTO.End.at")} <input type="text" data-r="length" value="${esc(r.length ?? "")}" placeholder="5:00" style="width:4.5rem"></label>`}</div>` : ""}
      <div class="afti-row">
        <button type="button" class="afti-btn small" data-action="addStep"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.AddStep")}</button>
        <button type="button" class="afti-btn small" data-action="sort"><i class="fa-solid fa-arrow-down-1-9"></i> ${L("AFTI.WAUTO.Sort")}</button>
        <button type="button" class="afti-btn small" data-action="routes"><i class="fa-solid fa-route"></i> ${L("AFTI.WAUTO.Routes")}</button>
        ${timer ? "" : `<button type="button" class="afti-btn small" data-action="preview"><i class="fa-solid fa-film"></i> ${L("AFTI.WAUTO.Preview")}</button>`}
      </div>
      <fieldset class="afti-fieldset"><legend><i class="fa-solid fa-triangle-exclamation"></i> ${L("AFTI.WAUTO.Alert.Title")}</legend>
        ${this.draft.alerts.length ? "" : `<p class="afti-hint">${L("AFTI.WAUTO.Alert.Hint")}</p>`}
        <ul class="afti-list afti-wauto-alerts">${this.draft.alerts.map((a, i) => this.#alertRow(a, i, opt)).join("")}</ul>
        <div class="afti-row"><button type="button" class="afti-btn small" data-action="addAlert"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.Alert.Add")}</button>
          ${saved?.done.length ? `<button type="button" class="afti-btn small" data-action="resetDone"><i class="fa-solid fa-rotate-left"></i> ${L("AFTI.WAUTO.Alert.Reset")}</button>` : ""}</div>
      </fieldset>
      <div class="afti-row afti-wauto-footer">
        ${saved ? `<button type="button" class="afti-btn small danger" data-action="remove"><i class="fa-solid fa-trash"></i> ${L("AFTI.WAUTO.RemoveRoutine")}</button>` : ""}
        <span class="afti-grow"></span>
        <button type="button" class="afti-btn primary" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
      </div>`;
    return div;
  }

  #stepRow(s, i, r, opt) {
    const esc = AFTI.core.utils.escape, routes = Object.values(A.routesOf(this.doc.parent)), timer = A.isTimer(r);
    let params = "";
    if (s.do === "moveTo") params = `<span class="afti-muted">${s.point ? `(${Math.round(s.point.x)}, ${Math.round(s.point.y)})` : L("AFTI.WAUTO.NoPoint")}</span>
      <button type="button" class="afti-btn small" data-action="pickPoint" data-tooltip="${L("AFTI.WAUTO.PickOnMap")}"><i class="fa-solid fa-location-crosshairs"></i></button>
      <button type="button" class="afti-btn small" data-action="herePoint" data-tooltip="${L("AFTI.WAUTO.HerePoint")}"><i class="fa-solid fa-location-dot"></i></button>`;
    else if (s.do === "patrol") params = `<select name="route">${routes.length ? "" : `<option value="">${L("AFTI.WAUTO.NoRoutes")}</option>`}${routes.map(x => opt(x.id, x.name, s.route)).join("")}</select>
      <label class="afti-row">${L("AFTI.WAUTO.Until")} <input type="text" name="until" value="${esc(s.until ?? "")}" placeholder="—" style="width:4.5rem"></label>`;
    return `<li class="afti-col" data-i="${i}">
      <div class="afti-row">
        <input type="text" name="at" value="${esc(s.at ?? "")}" placeholder="${timer ? "0:30" : "08:00"}" title="${L(timer ? "AFTI.WAUTO.AtTimer" : "AFTI.WAUTO.AtClock")}" style="width:4.5rem">
        <select name="do">${A.STEP_TYPES.map(t => opt(t, L(`AFTI.WAUTO.Do.${t}`), s.do)).join("")}</select>
        ${params}
        <span class="afti-grow"></span>
        <button type="button" class="afti-btn small danger" data-action="deleteStep"><i class="fa-solid fa-trash"></i></button>
      </div>
      ${s.do === "action" ? `<div data-actions="${i}"></div>` : ""}
    </li>`;
  }

  /** Una interrupción: cuándo, a quién y qué hace. */
  #alertRow(a, i, opt) {
    const esc = AFTI.core.utils.escape, K = "AFTI.WAUTO.Alert", scene = this.doc.parent;
    const field = (label, control) => `<label class="afti-field"><span>${L(`${K}.${label}`)}</span>${control}</label>`;
    const list = this.draft.list, I = AFTI.core.has("afti-binteract") ? AFTI.binteract : null;
    let when = "";
    if (a.on === "spot") {
      const parties = AFTI.core.parties.list();
      when = field("Who", `<select data-a="who">${Alerts.WHO.filter(w => w !== "party" || parties.length).map(w => opt(w, L(`${K}.WhoIs.${w}`), a.who)).join("")}</select>`)
        + (a.who === "party" ? field("Party", `<select data-a="party">${parties.map(p => opt(p.id, p.name, a.party)).join("")}</select>`) : "");
    } else if (a.on === "trap") {
      const things = I ? [...I.zones.list(scene).filter(b => b.system.kind !== "pass"), ...scene.tiles.filter(t => I.dataOf(t))] : [];
      when = field("Which", `<select data-a="target">${opt("", L(`${K}.AnyTrap`), a.target)}${things.map(d => opt(d.uuid, I.labelOf(d), a.target)).join("")}</select>`);
    } else if (a.on === "door") when = `<button type="button" class="afti-btn small" data-action="pickDoor"><i class="fa-solid fa-door-open"></i> ${a.target ? esc(AFTI.core.ui.describe(a.target)) : L(`${K}.AnyDoor`)}</button>`;
    const range = a.on === "hurt" ? "" : field("Range", `<input type="number" data-a="range" value="${a.range || ""}" min="0" max="200" placeholder="∞">`);
    const people = a.on === "spot" && ["actors", "except"].includes(a.who) ? `<div class="afti-row afti-wauto-people">${AFTI.core.parties.everyone().map(p => `<label class="afti-row"><input type="checkbox" data-actor="${p.id}" ${a.actors.includes(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`).join("") || `<span class="afti-muted">${L(`${K}.Nobody`)}</span>`}</div>` : "";
    const does = a.do === "routine" ? field("Routine", `<select data-a="routine">${["next", "first"].map(x => opt(`@${x}`, L(`AFTI.WAUTO.Go.${x}`), a.routine)).join("")}${list.map(x => opt(x.id, this.#name(x), a.routine)).join("")}</select>`)
      : a.do === "come" ? field("Stay", `<input type="number" data-a="stay" value="${a.stay ?? 30}" min="0" max="3600">`)
      : a.do === "combat" ? field("Roll", `<select data-a="roll">${["npc", "all"].map(x => opt(x, L(`AFTI.WAUTO.Roll.${x}`), a.roll)).join("")}</select>`) : "";
    return `<li class="afti-col" data-alert="${i}">
      <div class="afti-row">${field("When", `<select data-a="on">${Alerts.ON.filter(o => o !== "trap" || I).map(o => opt(o, L(`${K}.On.${o}`), a.on)).join("")}</select>`)}${when}${range}
        <span class="afti-grow"></span><button type="button" class="afti-btn small danger" data-action="deleteAlert" title="${L("AFTI.CORE.Delete")}"><i class="fa-solid fa-trash"></i></button></div>
      ${people}
      <div class="afti-row">${field("Then", `<select data-a="do">${Alerts.DO.filter(x => x !== "talk" || AFTI.core.has("afti-talkto")).map(x => opt(x, L(`${K}.Do.${x}`), a.do)).join("")}</select>`)}${does}
        ${list.length > 1 ? field("During", `<select data-a="during">${opt("", L(`${K}.Always`), a.during)}${list.map(x => opt(x.id, this.#name(x), a.during)).join("")}</select>`) : ""}
        <label class="afti-row"><input type="checkbox" data-a="once" ${a.once ? "checked" : ""}> ${L(`${K}.Once`)}</label></div>
      <details ${a.actions?.length ? "open" : ""}><summary>${L(`${K}.More`)}</summary><div data-alert-actions></div></details>
    </li>`;
  }

  _replaceHTML(result, content) {
    const top = content.scrollTop;
    content.replaceChildren(result);
    content.scrollTop = top;
  }

  _onRender() {
    const el = this.element, r = this.routine, timer = A.isTimer(r);
    el.querySelector("[name=enabled]")?.addEventListener("change", ev => { this.draft.enabled = ev.currentTarget.checked; });
    el.querySelectorAll("[data-r]").forEach(input => input.addEventListener("change", () => {
      const k = input.dataset.r, v = input.value.trim();
      if (k === "length" && v && !A.offSec(v)) { ui.notifications.warn(L("AFTI.WAUTO.BadOffset")); input.value = r.length ?? ""; return; }
      if (k === "time" && A.isTimer(r) !== (v !== "clock")) this.#convert(r, v !== "clock");
      r[k] = v;
      if (k === "end" && v === "go") r.next ||= this.draft.list.find(x => x !== r)?.id ?? "";
      if (k !== "length" && k !== "next") this.render();
    }));
    const bad = () => ui.notifications.warn(L(timer ? "AFTI.WAUTO.BadOffset" : "AFTI.WAUTO.BadTime"));
    el.querySelectorAll(".afti-wauto-steps > li").forEach(li => {
      const s = r.steps[Number(li.dataset.i)];
      li.querySelector("[name=at]").addEventListener("change", ev => {
        const v = ev.currentTarget.value.trim();
        if (A.secIn(r, v) === null) { bad(); ev.currentTarget.value = s.at ?? ""; return; }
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
        if (v && A.secIn(r, v) === null) { bad(); ev.currentTarget.value = s.until ?? ""; return; }
        s.until = v || undefined;
      });
      const box = li.querySelector("[data-actions]");
      if (box) AFTI.core.ui.actionList(box, s.actions);
    });
    el.querySelectorAll("[data-alert]").forEach(li => {
      const a = this.draft.alerts[Number(li.dataset.alert)];
      li.querySelectorAll("[data-a]").forEach(input => input.addEventListener("change", () => {
        const k = input.dataset.a;
        a[k] = input.type === "checkbox" ? input.checked : input.type === "number" ? Math.max(0, Number(input.value) || 0) : input.value;
        if (k === "on") a.target = "";
        if (k === "who" && a.who === "party") a.party ||= AFTI.core.parties.list()[0]?.id ?? "";
        if (["on", "who", "do"].includes(k)) this.render();
      }));
      li.querySelectorAll("[data-actor]").forEach(c => c.addEventListener("change", () => {
        a.actors = [...a.actors.filter(id => id !== c.dataset.actor), ...(c.checked ? [c.dataset.actor] : [])];
      }));
      AFTI.core.ui.actionList(li.querySelector("[data-alert-actions]"), a.actions ??= []);
      li.querySelector("details").addEventListener("toggle", () => this.setPosition());
    });
    if (canvas.scene === this.doc.parent) drawRoutes(A.routesOf(this.doc.parent));
  }

  _onClose(options) {
    super._onClose(options);
    clearRoutes();
  }

  /** Al pasar del reloj al tiempo real, o al revés, las horas no valen: se reparten de nuevo, en el mismo orden. */
  #convert(r, timer) {
    const gap = timer ? 30 : 60;
    r.steps.forEach((s, i) => {
      s.at = timer ? A.mmss(i * gap) : AFTI.core.time.format(8 * 60 + i * gap);
      delete s.until;
    });
    r.end ??= "loop";
  }

  #step(target) { return this.routine.steps[Number(target.closest("[data-i]").dataset.i)]; }
  #alert(target) { return this.draft.alerts[Number(target.closest("[data-alert]").dataset.alert)]; }

  static #onPickRoutine(event, target) { this.sel = target.dataset.id; this.render(); }

  static #onAddRoutine() {
    const r = { id: foundry.utils.randomID(8), name: "", time: this.draft.list.length ? "scene" : "clock", end: "stay", steps: [] };
    this.draft.list.push(r);
    this.sel = r.id;
    this.render();
  }

  static #onDeleteRoutine() {
    const r = this.routine;
    this.draft.list = this.draft.list.filter(x => x !== r);
    for (const x of this.draft.list) if (x.next === r.id) Object.assign(x, { end: "stay", next: "" });
    for (const a of this.draft.alerts) { if (a.routine === r.id) a.routine = "@first"; if (a.during === r.id) a.during = ""; }
    this.sel = this.draft.list[0].id;
    this.render();
  }

  static async #onUseRoutine() {
    await switchTo(this.doc, this.sel, { point: A.centerOf(this.doc) });
    this.render();
  }

  static #onAddStep() {
    const r = this.routine, last = r.steps.at(-1);
    r.steps.push(A.isTimer(r) ? { at: last ? A.mmss((A.offSec(last.at) ?? 0) + 30) : "0:00", do: last ? "moveTo" : "alert" } : { at: last?.at ?? "08:00", do: "show" });
    this.render();
  }

  static #onDeleteStep(event, target) {
    this.routine.steps.splice(Number(target.closest("[data-i]").dataset.i), 1);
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
    const r = this.routine;
    r.steps.sort((a, b) => (A.secIn(r, a.at) ?? 0) - (A.secIn(r, b.at) ?? 0));
    this.render();
  }

  static #onAddAlert() {
    const a = Alerts.createAlert();
    if (this.draft.list.length < 2) a.do = "come";
    this.draft.alerts.push(a);
    this.render();
  }

  static #onDeleteAlert(event, target) {
    this.draft.alerts.splice(Number(target.closest("[data-alert]").dataset.alert), 1);
    this.render();
  }

  static async #onPickDoor(event, target) {
    const a = this.#alert(target);
    if (a.target) a.target = "";       // otra vez: cualquiera
    else {
      if (canvas.scene !== this.doc.parent) return ui.notifications.warn(L("AFTI.WAUTO.ViewScene"));
      this.minimize();
      const wall = await AFTI.core.ui.pick("door");
      this.maximize();
      if (wall) a.target = wall.uuid;
    }
    this.render();
  }

  static async #onResetDone() {
    await this.doc.update({ [`flags.${A.MODULE_ID}.routine.done`]: [] }, A.stamp());
    this.render();
  }

  static async #onSave() {
    const list = this.draft.list.map(r => {
      const timer = A.isTimer(r), steps = r.steps.filter(s => A.secIn(r, s.at) !== null).map(s => {
        const out = { at: s.at, do: s.do };
        if (s.do === "moveTo") out.point = s.point ?? A.centerOf(this.doc);
        if (s.do === "patrol") { out.route = s.route ?? null; if (s.until) out.until = s.until; }
        if (s.do === "action") out.actions = (s.actions ?? []).filter(a => a?.type);
        return out;
      });
      const out = { id: r.id, name: r.name ?? "", time: r.time ?? "clock", steps };
      if (!timer) return out;
      out.end = r.end ?? "loop";
      out.next = out.end === "go" ? r.next : "";
      // Para repetirse o pasar a otra hace falta saber cuándo: si no se ha puesto, un minuto después del último paso.
      const lone = out.end === "loop" && steps.length < 2 && steps[0]?.do !== "action";       // una sola ronda sigue sin cortarse
      out.length = out.end === "stay" || (lone && !r.length) ? "" : r.length || A.mmss(Math.max(0, ...steps.map(s => A.offSec(s.at))) + 60);
      r.length = out.length;
      return out;
    });
    const alerts = this.draft.alerts.map(a => ({ ...a, actions: (a.actions ?? []).filter(x => x?.type) }));
    await this.doc.update({ [`flags.${A.MODULE_ID}.routine`]: { enabled: this.draft.enabled, list, alerts, steps: [] } }, A.stamp());
    A.dropRun(this.doc);
    ui.notifications.info(L("AFTI.WAUTO.Saved"));
    sync(this.doc.parent);
    this.render();
  }

  static async #onTogglePause() {
    if (pauseReason(this.doc) === "errand") await comeBack(this.doc);
    else await setPaused(this.doc, !A.routineOf(this.doc)?.paused, "token");
    this.render();
  }

  static #onPreview() { AFTI.wauto.openPreview(this.doc.parent); }
  static #onRoutes() { AFTI.wauto.openRoutes(this.doc.parent); }

  static async #onRemove() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.WAUTO.RemoveRoutine"), L("AFTI.WAUTO.RemoveConfirm", { name: this.doc.name }));
    if (!ok) return;
    A.dropRun(this.doc);
    await this.doc.update({ [`flags.${A.MODULE_ID}.routine`]: new foundry.data.operators.ForcedDeletion() }, A.stamp());
    this.close();
  }
}
