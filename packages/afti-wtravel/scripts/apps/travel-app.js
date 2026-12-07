import * as T from "../api.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export function progressHTML(j) {
  const pct = j.distance ? Math.clamp((j.progress / j.distance) * 100, 0, 100) : 0;
  return `<div class="afti-wtravel-bar"><span style="width:${pct}%"></span><i class="fa-solid fa-person-hiking" style="left:${pct}%"></i></div>
    <div class="afti-row afti-muted"><span>${AFTI.core.utils.escape(j.from)}</span><span class="afti-grow" style="text-align:center">${T.fmt(j.progress)} / ${T.fmt(j.distance)} ${j.unit}</span><span>${AFTI.core.utils.escape(j.to)}</span></div>`;
}

/** Ventana de viajes. GM: planificar y avanzar. Jugadores: ver el progreso. */
export class TravelApp extends ApplicationV2 {
  static #instance = null;
  static open() {
    TravelApp.#instance ??= new TravelApp();
    return TravelApp.#instance.render({ force: true });
  }
  static refresh() {
    if (TravelApp.#instance?.rendered) TravelApp.#instance.render();
  }

  constructor(options = {}) {
    super({ id: "afti-wtravel", ...options });
    this.draft = null;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wtravel-app"],
    window: { title: "AFTI.WTRAVEL.Title", icon: "fa-solid fa-map-location-dot", resizable: true },
    position: { width: 540, height: "auto" },
    actions: {
      plan: TravelApp.#onPlan, start: TravelApp.#onStart, hours: TravelApp.#onHours, day: TravelApp.#onDay,
      auto: TravelApp.#onAuto, pause: TravelApp.#onPause, end: TravelApp.#onEnd, replan: TravelApp.#onReplan,
      pace: TravelApp.#onPace
    }
  };

  _onClose(options) {
    super._onClose(options);
    TravelApp.#instance = null;
  }

  #defaults() {
    const last = T.journey();
    return {
      from: last?.to && last.status === "done" ? last.to : "", to: "", distance: 38, unit: T.setting("unit"),
      pace: "normal", terrain: "road", hoursPerDay: 8, encounterEveryHours: 4,
      encounterTable: (T.setting("tables") ?? {}).road ?? "",
      travellers: AFTI.core.utils.party().map(a => a.uuid)
    };
  }

  #paceEffects(pace) {
    return L(`AFTI.WTRAVEL.PaceEffect.${T.rules()}.${pace}`);
  }

  #planHTML() {
    const esc = AFTI.core.utils.escape;
    const d = this.draft ??= this.#defaults();
    const party = AFTI.core.utils.party();
    const est = T.eta({ ...d, status: "planned", progress: 0, hoursToday: 0 });
    const tables = game.tables.contents;
    const w = T.weather();
    return `
      <div class="afti-row"><label class="afti-col afti-grow">${L("AFTI.WTRAVEL.From")}<input type="text" name="from" value="${esc(d.from)}"></label>
        <label class="afti-col afti-grow">${L("AFTI.WTRAVEL.To")}<input type="text" name="to" value="${esc(d.to)}"></label></div>
      <div class="afti-row">
        <label class="afti-col">${L("AFTI.WTRAVEL.Distance")}<span class="afti-row afti-wtravel-distance"><input type="number" name="distance" value="${d.distance}" min="0.1" step="0.5" style="width:6rem">
          <select name="unit"><option value="km" ${d.unit === "km" ? "selected" : ""}>km</option><option value="mi" ${d.unit === "mi" ? "selected" : ""}>mi</option></select></span></label>
        <label class="afti-col">${L("AFTI.WTRAVEL.Terrain")}<select name="terrain">${T.TERRAINS.map(t => `<option value="${t}" ${d.terrain === t ? "selected" : ""}>${L(`AFTI.WTRAVEL.TerrainName.${t}`)} ×${T.terrainMult(t)}</option>`).join("")}</select></label>
        <label class="afti-col">${L("AFTI.WTRAVEL.HoursPerDay")}<input type="number" name="hoursPerDay" value="${d.hoursPerDay}" min="1" max="24" style="width:4.5rem"></label>
      </div>
      <fieldset class="afti-fieldset"><legend>${L("AFTI.WTRAVEL.Pace")}</legend>
        <div class="afti-row">${T.PACES.map(p => `<button type="button" class="afti-btn ${d.pace === p ? "active primary" : ""}" data-action="pace" data-pace="${p}">
          ${L(`AFTI.WTRAVEL.PaceName.${p}`)}<br><small>${T.fmt(T.basePerHour(p, d.unit) * 8, 0)} ${d.unit}/${L("AFTI.WTRAVEL.DayShort")}</small></button>`).join("")}</div>
        <p class="afti-hint">${this.#paceEffects(d.pace)} <span class="afti-muted">(${L("AFTI.WTRAVEL.Rules", { rules: T.rules() })})</span></p>
      </fieldset>
      <fieldset class="afti-fieldset"><legend>${L("AFTI.WTRAVEL.Travellers")}</legend>
        <div class="afti-row">${party.map(a => `<label class="afti-row afti-wtravel-who"><input type="checkbox" name="t" value="${a.uuid}" ${d.travellers.includes(a.uuid) ? "checked" : ""}>
          <img src="${a.img}" alt=""> ${esc(a.name)} <span class="afti-muted">(${T.supply(a, "food")} <i class="fa-solid fa-drumstick-bite"></i> · ${T.supply(a, "water")} <i class="fa-solid fa-droplet"></i>)</span></label>`).join("") || `<span class="afti-muted">${L("AFTI.WTRAVEL.NoParty")}</span>`}</div>
      </fieldset>
      <fieldset class="afti-fieldset"><legend>${L("AFTI.WTRAVEL.Encounters")}</legend>
        <div class="afti-row">
          <select name="encounterTable" class="afti-grow"><option value="">— ${L("AFTI.WTRAVEL.NoTableOpt")} —</option>
            ${tables.map(t => `<option value="${t.uuid}" ${d.encounterTable === t.uuid ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
          <label class="afti-row">${L("AFTI.WTRAVEL.Every")} <input type="number" name="encounterEveryHours" value="${d.encounterEveryHours}" min="0" max="24" style="width:4rem"> h</label>
        </div>
        <p class="afti-hint">${L("AFTI.WTRAVEL.EncounterHint", { chance: T.setting("encounterChance") })}</p>
      </fieldset>
      <p class="afti-wtravel-est"><i class="fa-solid fa-calculator"></i> ${L("AFTI.WTRAVEL.Estimate", {
        perDay: T.fmt(est.perDay), unit: d.unit, hours: T.fmt(est.hours), days: est.totalDays
      })}${w.mult < 1 ? ` · <span class="afti-muted">${L("AFTI.WTRAVEL.WeatherSlow", { pct: Math.round((1 - w.mult) * 100) })}</span>` : ""}</p>
      <div class="afti-row"><span class="afti-grow"></span>
        <button type="button" class="afti-btn primary" data-action="plan"><i class="fa-solid fa-map"></i> ${L("AFTI.WTRAVEL.PlanBtn")}</button></div>`;
  }

  #journeyHTML(j) {
    const esc = AFTI.core.utils.escape;
    const gm = game.user.isGM;
    const est = T.eta(j);
    const w = T.weather();
    const busy = T.isBusy() || T.isAuto();
    const statusBadge = `<span class="afti-badge ${j.status === "travelling" ? "ok" : j.status === "paused" ? "warn" : ""}">${L(`AFTI.WTRAVEL.Status.${j.status}`)}</span>`;
    const info = `<div class="afti-row afti-wtravel-info">
        <span><i class="fa-solid fa-calendar-day"></i> ${L("AFTI.WTRAVEL.DayN", { n: j.day || 0 })}</span>
        <span><i class="fa-solid fa-hourglass-half"></i> ${T.fmt(j.hoursToday ?? 0)} / ${j.hoursPerDay} h</span>
        <span><i class="fa-solid fa-gauge"></i> ${L(`AFTI.WTRAVEL.PaceName.${j.pace}`)}</span>
        <span><i class="fa-solid fa-mountain-sun"></i> ${L(`AFTI.WTRAVEL.TerrainName.${j.terrain}`)}</span>
        ${w.type !== "clear" ? `<span><i class="${AFTI.wweather?.ICONS?.[w.type] ?? "fa-solid fa-cloud"}"></i> ×${T.fmt(w.mult, 2)}</span>` : ""}
      </div>`;
    const etaLine = j.status !== "done" ? `<p class="afti-muted">${L("AFTI.WTRAVEL.Eta", { hours: T.fmt(est.hours), perDay: T.fmt(est.perDay), unit: j.unit })}</p>` : "";
    const controls = gm && j.status !== "done" ? `
      <div class="afti-row afti-wtravel-controls">
        ${j.status === "planned" ? `<button type="button" class="afti-btn primary" data-action="start" ${busy ? "disabled" : ""}><i class="fa-solid fa-play"></i> ${L("AFTI.WTRAVEL.Start")}</button>` : ""}
        <button type="button" class="afti-btn" data-action="hours" data-h="1" ${busy ? "disabled" : ""}>+1 h</button>
        <button type="button" class="afti-btn" data-action="hours" data-h="4" ${busy ? "disabled" : ""}>+4 h</button>
        <button type="button" class="afti-btn" data-action="day" ${busy ? "disabled" : ""}><i class="fa-solid fa-campground"></i> ${L("AFTI.WTRAVEL.ToCamp")}</button>
        ${T.isAuto() ? `<button type="button" class="afti-btn danger" data-action="pause"><i class="fa-solid fa-stop"></i> ${L("AFTI.WTRAVEL.Stop")}</button>`
          : `<button type="button" class="afti-btn ok" data-action="auto" ${busy ? "disabled" : ""}><i class="fa-solid fa-forward"></i> ${L("AFTI.WTRAVEL.Auto")}</button>`}
      </div>
      <div class="afti-row">
        <label class="afti-row">${L("AFTI.WTRAVEL.Pace")} <select name="livePace">${T.PACES.map(p => `<option value="${p}" ${j.pace === p ? "selected" : ""}>${L(`AFTI.WTRAVEL.PaceName.${p}`)}</option>`).join("")}</select></label>
        <label class="afti-row">${L("AFTI.WTRAVEL.Terrain")} <select name="liveTerrain">${T.TERRAINS.map(t => `<option value="${t}" ${j.terrain === t ? "selected" : ""}>${L(`AFTI.WTRAVEL.TerrainName.${t}`)}</option>`).join("")}</select></label>
        <span class="afti-grow"></span>
        <button type="button" class="afti-btn small danger" data-action="end"><i class="fa-solid fa-xmark"></i> ${L("AFTI.WTRAVEL.Cancel")}</button>
      </div>
      <p class="afti-hint">${this.#paceEffects(j.pace)}</p>` : "";
    const after = gm && j.status === "done" ? `<div class="afti-row"><span class="afti-grow"></span><button type="button" class="afti-btn primary" data-action="replan"><i class="fa-solid fa-map"></i> ${L("AFTI.WTRAVEL.NewJourney")}</button></div>` : "";
    const log = (j.log ?? []).length ? `<details class="afti-wtravel-log" ${j.status === "done" ? "open" : ""}><summary>${L("AFTI.WTRAVEL.Log")}</summary><ul>${(j.log ?? []).slice().reverse().map(l => `
      <li><span class="afti-muted">${L("AFTI.WTRAVEL.DayShort")} ${l.day} · ${AFTI.wclock?.shownTime?.(AFTI.wclock.now(l.time)) ?? ""}</span> ${esc(l.text)}</li>`).join("")}</ul></details>` : "";
    return `<header class="afti-row"><h3 class="afti-grow">${esc(j.from)} <i class="fa-solid fa-arrow-right"></i> ${esc(j.to)}</h3>${statusBadge}</header>
      ${progressHTML(j)}${info}${etaLine}${controls}${after}${log}`;
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col afti-wtravel-root";
    const j = T.journey();
    if (!j || (this.draft && game.user.isGM)) {
      div.innerHTML = game.user.isGM ? this.#planHTML() : `<p class="afti-empty">${L("AFTI.WTRAVEL.NoJourney")}</p>`;
    } else {
      div.innerHTML = this.#journeyHTML(j);
    }
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onRender() {
    const el = this.element;
    if (this.draft) {
      const read = () => {
        const d = this.draft;
        const val = name => el.querySelector(`[name=${name}]`)?.value;
        for (const k of ["from", "to", "unit", "terrain", "encounterTable"]) { const v = val(k); if (v !== undefined) d[k] = v.trim(); }
        for (const k of ["distance", "hoursPerDay", "encounterEveryHours"]) { const v = val(k); if (v !== undefined) d[k] = Number(v) || 0; }
        d.travellers = [...el.querySelectorAll("[name=t]:checked")].map(i => i.value);
      };
      el.querySelectorAll("input, select").forEach(i => i.addEventListener("change", ev => {
        read();
        if (ev.currentTarget.name === "terrain") this.draft.encounterTable = (T.setting("tables") ?? {})[this.draft.terrain] ?? this.draft.encounterTable;
        if (["distance", "unit", "terrain", "hoursPerDay"].includes(ev.currentTarget.name)) this.render();
      }));
      this._readDraft = read;
    }
    el.querySelector("[name=livePace]")?.addEventListener("change", ev => T.setOption("pace", ev.currentTarget.value));
    el.querySelector("[name=liveTerrain]")?.addEventListener("change", ev => T.setOption("terrain", ev.currentTarget.value));
  }

  static #onPace(event, target) {
    this._readDraft?.();
    this.draft.pace = target.dataset.pace;
    this.render();
  }

  static async #onPlan() {
    this._readDraft?.();
    const d = this.draft;
    if (!d.to || !(d.distance > 0)) return ui.notifications.warn(L("AFTI.WTRAVEL.NeedDest"));
    if (!d.travellers.length) return ui.notifications.warn(L("AFTI.WTRAVEL.NeedTravellers"));
    await T.plan(d);
    this.draft = null;
    this.render();
  }

  static async #onStart() {
    await T.start();
    await T.stepHours(0);
    this.render();
  }

  static async #onHours(event, target) {
    const p = T.stepHours(Number(target.dataset.h) || 1);
    this.render();
    await p;
    this.render();
  }

  static async #onDay() {
    const p = T.stepDay();
    this.render();
    await p;
    this.render();
  }

  static #onAuto() {
    T.auto(() => this.render());
    this.render();
  }

  static async #onPause() {
    await T.pause();
    this.render();
  }

  static async #onEnd() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.WTRAVEL.Cancel"), L("AFTI.WTRAVEL.CancelConfirm"));
    if (!ok) return;
    await T.clear();
    this.render();
  }

  static #onReplan() {
    this.draft = this.#defaults();
    this.render();
  }
}
