import { MODULE_ID, TYPES, ICONS, DEFAULT_SOUNDS, SOUND_KEYS, get, audible, state, set, clearScene, indoorRegions, regionList, setIndoor, selectRegion, splitRegion, drawIndoor } from "../api.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
/** Ámbito elegido en el selector (por cliente): "global" o "scene". */
const ui$ = { scope: "global", intensity: null, others: false };

/** Selector táctil de clima. Se usa en la ventana y en W.Control. */
export function renderPanel(el, { big = false } = {}) {
  const scene = canvas.scene;
  const s = state();
  // En interiores de W.Light no hay efectos, pero se muestra (y se oye) el clima de fuera.
  const heard = audible(scene);
  const cur = get(scene).disabled && heard?.indoorScene ? heard : get(scene);
  const target = ui$.scope === "scene" && scene ? (s.scenes[scene.id] ?? s.global) : s.global;
  const intensity = ui$.intensity ?? target.intensity;
  const esc = AFTI.core.utils.escape;
  const overrides = Object.entries(s.scenes).map(([id, w]) => ({ id, w, scene: game.scenes.get(id) })).filter(o => o.scene);
  el.classList.add("afti-wweather-panel");
  el.classList.toggle("big", big);
  el.innerHTML = `
    <div class="afti-row spread">
      <span><i class="${ICONS[cur.type]}"></i> <strong>${L(`AFTI.WWEATHER.Type.${cur.type}`)}</strong>
        ${cur.disabled ? `<span class="afti-badge">${L("AFTI.WWEATHER.NoWeatherScene")}</span>` : `<span class="afti-muted">${Math.round(cur.intensity * 100)}%</span>`}
        ${cur.indoorScene ? `<span class="afti-badge"><i class="fa-solid fa-house"></i> ${L("AFTI.WWEATHER.IndoorScene")}</span>` : ""}
        ${cur.override ? `<span class="afti-badge warn">${L("AFTI.WWEATHER.SceneOverride")}</span>` : ""}</span>
      <span class="afti-muted">${esc(scene?.name ?? "")}</span>
    </div>
    <div class="afti-row">
      <button type="button" class="afti-btn small ${ui$.scope === "global" ? "active" : ""}" data-w="scope" data-scope="global"><i class="fa-solid fa-earth-europe"></i> ${L("AFTI.WWEATHER.Global")}</button>
      <button type="button" class="afti-btn small ${ui$.scope === "scene" ? "active" : ""}" data-w="scope" data-scope="scene" ${scene ? "" : "disabled"}><i class="fa-solid fa-map"></i> ${L("AFTI.WWEATHER.ThisScene")}</button>
    </div>
    <div class="afti-wweather-types">
      ${TYPES.map(t => `<button type="button" class="afti-btn ${target.type === t ? "primary" : ""}" data-w="type" data-type="${t}">
        <i class="${ICONS[t]}"></i> <span>${L(`AFTI.WWEATHER.Type.${t}`)}</span></button>`).join("")}
    </div>
    <label class="afti-row">${L("AFTI.WWEATHER.Intensity")}
      <input type="range" min="0" max="1" step="0.05" value="${intensity}" data-w="intensity" class="afti-grow">
      <span class="afti-wweather-int">${Math.round(intensity * 100)}%</span></label>
    <div class="afti-row">
      ${scene ? `<button type="button" class="afti-btn small ${scene.getFlag(MODULE_ID, "disabled") ? "active" : ""}" data-w="disable"><i class="fa-solid fa-house"></i> ${L("AFTI.WWEATHER.NoWeatherScene")}</button>` : ""}
      <button type="button" class="afti-btn small" data-w="lightning" ${cur.type === "storm" ? "" : "disabled"}><i class="fa-solid fa-bolt"></i> ${L("AFTI.WWEATHER.Lightning")}</button>
    </div>
    ${scene && game.user.isGM ? indoorSection(scene) : ""}
    ${overrides.length ? `<div class="afti-col"><span class="afti-muted">${L("AFTI.WWEATHER.Overrides")}</span>
      <ul class="afti-list">${overrides.map(o => `<li data-scene="${o.id}"><i class="${ICONS[o.w.type]}"></i>
        <span class="afti-grow">${esc(o.scene.name)} · ${L(`AFTI.WWEATHER.Type.${o.w.type}`)} ${Math.round((o.w.intensity ?? 0) * 100)}%</span>
        <button type="button" class="afti-btn small" data-w="clear" title="${L("AFTI.WWEATHER.UseGlobal")}"><i class="fa-solid fa-xmark"></i></button></li>`).join("")}</ul></div>` : ""}`;

  const rerender = () => renderPanel(el, { big });
  const apply = (type, value) => set(type, value, { scene: ui$.scope === "scene" ? scene : null }).catch(e => ui.notifications.error(e.message));
  el.querySelectorAll("[data-w=scope]").forEach(b => b.addEventListener("click", () => { ui$.scope = b.dataset.scope; ui$.intensity = null; rerender(); }));
  el.querySelectorAll("[data-w=type]").forEach(b => b.addEventListener("click", () => apply(b.dataset.type, ui$.intensity ?? target.intensity)));
  const range = el.querySelector("[data-w=intensity]");
  range?.addEventListener("input", () => { ui$.intensity = Number(range.value); el.querySelector(".afti-wweather-int").textContent = `${Math.round(range.value * 100)}%`; });
  range?.addEventListener("change", () => { const v = Number(range.value); ui$.intensity = null; apply(target.type, v); });
  el.querySelector("[data-w=disable]")?.addEventListener("click", () => scene.setFlag(MODULE_ID, "disabled", !scene.getFlag(MODULE_ID, "disabled")));
  el.querySelector("[data-w=lightning]")?.addEventListener("click", () => AFTI.wweather.lightning());
  el.querySelectorAll("[data-w=clear]").forEach(b => b.addEventListener("click", () => clearScene(b.closest("[data-scene]").dataset.scene)));
  el.querySelector("[data-w=indoorScene]")?.addEventListener("click", () => scene.setFlag(MODULE_ID, "indoor", !scene.getFlag(MODULE_ID, "indoor")));
  el.querySelector("[data-w=drawIndoor]")?.addEventListener("click", () => drawIndoor());
  // Lista de zonas: cada botón actúa solo sobre su región (el panel se redibuja al cambiar las regiones).
  el.querySelector(".afti-wweather-others")?.addEventListener("toggle", ev => { ui$.others = ev.currentTarget.open; });
  const zone = (name, type, fn) => el.querySelectorAll(`[data-w=${name}]`).forEach(b => b.addEventListener(type, async () => {
    const region = scene?.regions.get(b.closest("[data-region]").dataset.region);
    try { if (region) await fn(region, b); } catch (err) { console.error("AFTI | W.Weather", err); ui.notifications.error(err.message); }
  }));
  zone("zoneToggle", "click", (region, b) => setIndoor(region, !b.classList.contains("active")));
  zone("zoneName", "change", (region, b) => { const name = b.value.trim(); if (name) return region.update({ name }); b.value = region.name; });
  zone("zoneSelect", "click", region => selectRegion(region));
  zone("zoneSplit", "click", region => splitRegion(region));
  zone("zoneDelete", "click", async region => {
    if (await AFTI.core.utils.confirm(L("AFTI.WWEATHER.ZoneDelete"), L("AFTI.WWEATHER.ZoneDeleteConfirm", { name: esc(region.name) }))) await region.delete();
  });
  el.querySelector("[data-w=sounds]")?.addEventListener("click", () => new SoundsMenu().render({ force: true }));
}

/** Fila de una región: interior sí/no, nombre, separar partes, ver en el mapa y borrar. */
function zoneRow({ region, on, own, parts }) {
  const esc = AFTI.core.utils.escape;
  const b = (act, icon, title, { cls = "", text = "" } = {}) => `<button type="button" class="afti-btn small ${cls}" data-w="${act}" title="${L(title)}" aria-label="${L(title)}"><i class="${icon}"></i>${text}</button>`;
  return `<li data-region="${region.id}">
    ${b("zoneToggle", on ? "fa-solid fa-house" : "fa-solid fa-cloud-rain", on ? "AFTI.WWEATHER.ZoneOn" : "AFTI.WWEATHER.ZoneOff", { cls: on ? "active" : "" })}
    <input type="text" class="afti-grow" data-w="zoneName" value="${esc(region.name)}" aria-label="${L("AFTI.WWEATHER.ZoneName")}">
    ${parts > 1 ? b("zoneSplit", "fa-solid fa-scissors", "AFTI.WWEATHER.ZoneSplit", { text: ` ${L("AFTI.WWEATHER.ZoneParts", { n: parts })}` }) : ""}
    ${b("zoneSelect", "fa-solid fa-location-crosshairs", "AFTI.WWEATHER.ZoneSelect")}
    ${own ? b("zoneDelete", "fa-solid fa-trash", "AFTI.WWEATHER.ZoneDelete", { cls: "danger" }) : ""}
  </li>`;
}

/** GM: dónde es «dentro» (sonido de interior y sin partículas de lluvia o nieve). */
function indoorSection(scene) {
  const regions = indoorRegions(scene);
  const { zones, others } = regionList(scene);
  const whole = !!scene.getFlag(MODULE_ID, "indoor");
  const wlight = !!scene.getFlag("afti-wlight", "indoor");
  const now = AFTI.wweather?.isInside?.();
  return `<div class="afti-col afti-wweather-indoor">
    <span class="afti-muted"><i class="fa-solid fa-house"></i> ${L("AFTI.WWEATHER.Indoors")} ·
      ${L("AFTI.WWEATHER.IndoorCount", { n: regions.length })}${now !== undefined ? ` · ${L(now ? "AFTI.WWEATHER.NowInside" : "AFTI.WWEATHER.NowOutside")}` : ""}</span>
    <div class="afti-row">
      <button type="button" class="afti-btn small" data-w="drawIndoor" title="${L("AFTI.WWEATHER.DrawIndoorHint")}"><i class="fa-solid fa-draw-polygon"></i> ${L("AFTI.WWEATHER.DrawIndoor")}</button>
      <button type="button" class="afti-btn small ${whole || wlight ? "active" : ""}" data-w="indoorScene" ${wlight ? "disabled" : ""} title="${L("AFTI.WWEATHER.WholeSceneHint")}"><i class="fa-solid fa-building"></i> ${L("AFTI.WWEATHER.WholeScene")}</button>
      <button type="button" class="afti-btn small" data-w="sounds"><i class="fa-solid fa-music"></i> ${L("AFTI.WWEATHER.SoundsTitle")}</button>
    </div>
    ${zones.length ? `<ul class="afti-list afti-wweather-zones">${zones.map(zoneRow).join("")}</ul>` : ""}
    ${others.length ? `<details class="afti-wweather-others" ${ui$.others ? "open" : ""}><summary>${L("AFTI.WWEATHER.OtherRegions", { n: others.length })}</summary>
      <ul class="afti-list afti-wweather-zones">${others.map(zoneRow).join("")}</ul></details>` : ""}
    </div>`;
}

/** Ventana del selector de clima (GM). */
export class WeatherApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-wweather-app",
    classes: ["afti-app", "afti-wweather-app"],
    window: { title: "AFTI.WWEATHER.Title", icon: "fa-solid fa-cloud-sun-rain" },
    position: { width: 520, height: "auto" }
  };

  async _renderHTML() {
    const div = document.createElement("div");
    renderPanel(div, { big: false });
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
}

/** Menú de ajustes: rutas de los sonidos por clima. */
export class SoundsMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-wweather-sounds",
    tag: "form",
    classes: ["afti-app"],
    window: { title: "AFTI.WWEATHER.SoundsTitle", icon: "fa-solid fa-music" },
    position: { width: 820, height: "auto" },
    form: { handler: SoundsMenu.#onSubmit, closeOnSubmit: true },
    actions: { browse: SoundsMenu.#onBrowse, reset: SoundsMenu.#onReset, preview: SoundsMenu.#onPreview }
  };

  static PARTS = { main: { template: "modules/afti-wweather/templates/sounds.hbs" } };

  /** Sonido de prueba que suena ahora (uno a la vez). */
  #preview = null;

  async _prepareContext() {
    const cur = { ...DEFAULT_SOUNDS, ...(game.settings.get(MODULE_ID, "sounds") ?? {}) };
    return {
      rows: SOUND_KEYS.map(k => ({
        label: L(`AFTI.WWEATHER.Sound.${k}`),
        cells: [k, `${k}In`].map(key => ({ key, value: cur[key] ?? "" }))
      }))
    };
  }

  static async #onPreview(event, target) {
    const key = target.dataset.key;
    const prev = this.#preview;
    this.#preview = null;
    this.element.querySelectorAll("[data-action=preview] i").forEach(i => i.className = "fa-solid fa-play");
    if (prev) prev.sound?.stop?.({ fade: 300 }).catch(() => {});
    if (prev?.key === key) return;
    const src = this.element.querySelector(`[name="${key}"]`)?.value;
    if (!src) return;
    const sound = await foundry.audio.AudioHelper.play({ src, volume: game.settings.get(MODULE_ID, "volume") || 0.6, loop: false }, false);
    this.#preview = { key, sound };
    target.querySelector("i").className = "fa-solid fa-stop";
    sound?.addEventListener?.("end", () => {
      if (this.#preview?.sound !== sound) return;
      this.#preview = null;
      target.querySelector("i").className = "fa-solid fa-play";
    }, { once: true });
  }

  _onClose(options) {
    this.#preview?.sound?.stop?.({ fade: 300 }).catch(() => {});
    this.#preview = null;
    return super._onClose(options);
  }

  static #onBrowse(event, target) {
    const input = this.element.querySelector(`[name="${target.dataset.key}"]`);
    new foundry.applications.apps.FilePicker.implementation({
      type: "audio", current: input.value, callback: path => { input.value = path; }
    }).render({ force: true });
  }

  static async #onReset() {
    await game.settings.set(MODULE_ID, "sounds", {});
    this.render();
  }

  static async #onSubmit(event, form, formData) {
    await game.settings.set(MODULE_ID, "sounds", formData.object);
  }
}
