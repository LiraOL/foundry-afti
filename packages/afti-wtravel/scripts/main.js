import * as T from "./api.js";
import { TravelApp, progressHTML } from "./apps/travel-app.js";

const { MODULE_ID } = T;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Menú de ajustes: multiplicador de cada terreno. */
class TerrainMenu extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-wtravel-terrain", tag: "form", classes: ["afti-app"],
    window: { title: "AFTI.WTRAVEL.TerrainMenu", icon: "fa-solid fa-mountain-sun" },
    position: { width: 380, height: "auto" },
    form: { handler: TerrainMenu.#onSubmit, closeOnSubmit: true }
  };
  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `<p class="afti-hint">${L("AFTI.WTRAVEL.TerrainHint")}</p>
      ${T.TERRAINS.map(t => `<label class="afti-row"><span class="afti-grow">${L(`AFTI.WTRAVEL.TerrainName.${t}`)}</span>
        <input type="number" name="${t}" value="${T.terrainMult(t)}" min="0.05" max="2" step="0.05" style="width:5rem"></label>`).join("")}
      <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>`;
    return div;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  static async #onSubmit(event, form, formData) {
    const out = {};
    for (const t of T.TERRAINS) out[t] = Math.max(0.05, Number(formData.object[t]) || T.DEFAULT_TERRAIN[t]);
    await game.settings.set(MODULE_ID, "terrain", out);
  }
}

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WTRAVEL.Settings.${key}.name`, hint: `AFTI.WTRAVEL.Settings.${key}.hint`, ...data
  });
  const refresh = () => {
    TravelApp.refresh();
    if (!game.user.isGM && ui.settings?.rendered) ui.settings.render();   // aparece / desaparece el botón
    Hooks.callAll("afti.wtravel.changed", T.journey());
  };
  reg("journey", { scope: "world", config: false, type: Object, default: {}, onChange: refresh });
  reg("terrain", { scope: "world", config: false, type: Object, default: T.DEFAULT_TERRAIN, onChange: refresh });
  reg("tables", { scope: "world", config: false, type: Object, default: {} });
  reg("unit", { scope: "world", config: true, type: String, default: "km", choices: { km: "km", mi: "mi" } });
  reg("rationIds", {
    scope: "world", config: true, type: new foundry.data.fields.ArrayField(new foundry.data.fields.StringField()),
    default: ["Raciones", "Ración", "Rations", "Rations (1 day)"]
  });
  reg("waterIds", {
    scope: "world", config: true, type: new foundry.data.fields.ArrayField(new foundry.data.fields.StringField()),
    default: ["Odre", "Waterskin"]
  });
  reg("consumeWater", { scope: "world", config: true, type: Boolean, default: true });
  reg("departHour", { scope: "world", config: true, type: String, default: "08:00" });
  reg("encounterChance", { scope: "world", config: true, type: Number, default: 20, range: { min: 0, max: 100, step: 5 } });
  game.settings.registerMenu(MODULE_ID, "terrainMenu", {
    name: "AFTI.WTRAVEL.TerrainMenu", label: "AFTI.WTRAVEL.TerrainMenuBtn", hint: "AFTI.WTRAVEL.TerrainHint",
    icon: "fa-solid fa-mountain-sun", type: TerrainMenu, restricted: true
  });
}

function createApi() {
  return {
    PACES: T.PACES, TERRAINS: T.TERRAINS,
    journey: T.journey,
    /** Planifica: {from, to, distance, unit, pace, terrain, travellers, hoursPerDay, encounterTable, encounterEveryHours}. */
    plan: T.plan,
    start: T.start,
    pause: T.pause,
    stepHours: T.stepHours,
    stepDay: T.stepDay,
    auto: () => T.auto(() => TravelApp.refresh()),
    eta: T.eta,
    clear: T.clear,
    supply: T.supply,
    open: () => TravelApp.open()
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wtravel", name: "W.Travel", category: "mundo", api });
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "wtravel", module: MODULE_ID, label: "AFTI.WTRAVEL.Title", icon: "fa-solid fa-map-location-dot", order: 110,
    refreshOn: ["afti.wtravel.changed"],
    render(element) {
      const b = AFTI.core.utils.button;
      const j = T.journey();
      if (!j) {
        element.innerHTML = `<p class="afti-empty">${L("AFTI.WTRAVEL.NoJourney")}</p>${b({ action: "open", icon: "fa-solid fa-map", label: L("AFTI.WTRAVEL.PlanBtn"), cls: "afti-grow" })}`;
      } else {
        const running = j.status === "travelling" || j.status === "planned" || j.status === "paused";
        element.innerHTML = `${progressHTML(j)}
          <div class="afti-row"><span class="afti-badge">${L(`AFTI.WTRAVEL.Status.${j.status}`)}</span><span class="afti-muted">${L("AFTI.WTRAVEL.DayN", { n: j.day || 0 })}</span></div>
          <div class="afti-row">${running ? `${b({ action: "h1", label: "+1 h", cls: "small" })}${b({ action: "day", icon: "fa-solid fa-campground", cls: "small", title: L("AFTI.WTRAVEL.ToCamp") })}
            ${T.isAuto() ? b({ action: "stop", icon: "fa-solid fa-stop", cls: "small danger" }) : b({ action: "auto", icon: "fa-solid fa-forward", cls: "small ok" })}` : ""}
            ${b({ action: "open", icon: "fa-solid fa-up-right-from-square", cls: "small" })}</div>`;
      }
      element.querySelector("[data-afti-action=open]")?.addEventListener("click", () => TravelApp.open());
      element.querySelector("[data-afti-action=h1]")?.addEventListener("click", () => T.stepHours(1));
      element.querySelector("[data-afti-action=day]")?.addEventListener("click", () => T.stepDay());
      element.querySelector("[data-afti-action=auto]")?.addEventListener("click", () => AFTI.wtravel.auto());
      element.querySelector("[data-afti-action=stop]")?.addEventListener("click", () => T.pause());
    }
  });
});

// Si W.Control pide detener automatizaciones, el viaje automático también se para.
Hooks.on("afti.wcontrol.stopAll", () => { if (game.user.isGM && T.isAuto()) T.pause(); });
Hooks.on("afti.wweather.changed", () => TravelApp.refresh());

// Botón en la barra de ajustes (GM siempre; jugadores solo durante un viaje, para ver el progreso).
Hooks.on("renderSettings", (app, html) => {
  if (!game.user.isGM && !T.journey()) return;
  const root = html instanceof HTMLElement ? html : html[0];
  const section = AFTI.core.utils.settingsSection(root);
  if (section.querySelector(".afti-wtravel-open")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-wtravel-open";
  btn.innerHTML = `<i class="fa-solid fa-map-location-dot"></i> ${L("AFTI.WTRAVEL.Title")}`;
  btn.addEventListener("click", () => TravelApp.open());
  section.append(btn);
});
