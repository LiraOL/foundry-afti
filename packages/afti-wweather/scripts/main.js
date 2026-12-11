import * as W from "./api.js";
import { FogOverlay, updateSound, flash, layer, isInsideNow, listenerToken } from "./effects.js";
import { WeatherApp, SoundsMenu, renderPanel } from "./apps/weather-app.js";
import { lightUp, flashState, stopFlash, patchFog } from "./flash.js";

const { MODULE_ID } = W;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const fog = new FogOverlay();
let app = null;
let lightningTimer = null;

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WWEATHER.Settings.${key}.name`, hint: `AFTI.WWEATHER.Settings.${key}.hint`, ...data
  });
  game.settings.register(MODULE_ID, "state", {
    scope: "world", config: false, type: Object, default: { global: { type: "clear", intensity: 0.5 }, scenes: {} },
    onChange: () => onStateChange()
  });
  reg("sounds", { scope: "world", config: false, type: Object, default: {}, onChange: () => updateSound() });
  game.settings.registerMenu(MODULE_ID, "soundsMenu", {
    name: "AFTI.WWEATHER.SoundsTitle", label: "AFTI.WWEATHER.SoundsTitle", hint: "AFTI.WWEATHER.Settings.sounds.hint",
    icon: "fa-solid fa-music", type: SoundsMenu, restricted: true
  });
  reg("fogRadius", { scope: "world", config: true, type: Number, default: 3, range: { min: 1, max: 12, step: 1 }, onChange: () => fog.refresh() });
  reg("lightningEvery", { scope: "world", config: true, type: Number, default: 20, range: { min: 5, max: 120, step: 5 } });
  reg("flashVision", { scope: "world", config: true, type: Boolean, default: true });
  reg("volume", { scope: "client", player: true, config: true, type: Number, default: 0.6, range: { min: 0, max: 1, step: 0.05 }, onChange: () => updateSound() });
  reg("indoorVolume", { scope: "client", player: true, config: true, type: Number, default: 0.8, range: { min: 0, max: 1, step: 0.05 }, onChange: () => updateSound() });
  reg("reduceFlashes", { scope: "client", player: true, config: true, type: Boolean, default: false });
}

/** Aplica el estado: efecto nativo (GM activo), niebla, sonido, avisos. */
async function onStateChange() {
  if (AFTI.core.isActiveGM()) {
    for (const scene of new Set([game.scenes.active, canvas.scene].filter(Boolean))) {
      try { await W.syncScene(scene); } catch (err) { console.error("AFTI | W.Weather", err); }
    }
  }
  fog.refresh();
  updateSound();
  applyIntensity();
  scheduleLightning();
  app?.rendered && app.render();
  Hooks.callAll("afti.wweather.changed", W.state(), canvas.scene);
}

/** La intensidad hace más o menos visibles las partículas nativas (solo en este cliente). */
function applyIntensity() {
  const c = canvas.weather?.weatherEffects;
  if (!c || c.destroyed) return;
  const w = W.get(canvas.scene);
  c.alpha = w.type === "clear" ? 1 : 0.35 + 0.65 * w.intensity;
}

/* Relámpagos: el GM activo decide cuándo y todos los clientes de la escena destellan a la vez. */
function scheduleLightning() {
  clearTimeout(lightningTimer);
  lightningTimer = null;
  if (!AFTI.core.isActiveGM()) return;
  const scene = game.scenes.active;
  const w = W.get(scene);
  if (w.type !== "storm" || w.disabled) return;
  const base = game.settings.get(MODULE_ID, "lightningEvery") * 1000;
  const wait = base * (1.4 - 0.8 * w.intensity) * (0.5 + Math.random());
  lightningTimer = setTimeout(() => {
    if (!game.paused) lightning(scene);
    scheduleLightning();
  }, wait);
}

function lightning(scene = canvas.scene) {
  if (!game.user.isGM) return;
  AFTI.core.broadcast(`${MODULE_ID}.lightning`, { scene: scene?.id, strength: 0.7 + Math.random() * 0.3 });
}

function open() {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  app ??= new WeatherApp();
  return app.render({ force: true });
}

function createApi() {
  return {
    set: W.set, get: W.get, state: W.state, clearScene: W.clearScene,
    isIndoor: W.isIndoor, darkness: W.darkness, nativeEffect: W.nativeEffect,
    indoorRegions: W.indoorRegions, makeIndoor: W.makeIndoor, setIndoor: W.setIndoor, drawIndoor: W.drawIndoor,
    selectRegion: W.selectRegion, splitRegion: W.splitRegion,
    isInside: isInsideNow, lightning, flashState, open, TYPES: W.TYPES, ICONS: W.ICONS,
    layer, sounds: () => ({ ...W.DEFAULT_SOUNDS, ...(game.settings.get(MODULE_ID, "sounds") ?? {}) })
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wweather", name: "W.Weather", category: "mundo", api });
  // Acción común: {type: "weather", target?: UUID de escena, value: {type, intensity}}
  AFTI.core.actions.register("weather", async ({ target, value }) => {
    const scene = target ? await fromUuid(target) : null;
    await W.set(value?.type ?? "clear", value?.intensity ?? 0.6, { scene });
    return true;
  }, {
    label: "AFTI.WWEATHER.Action", icon: "fa-solid fa-cloud-sun-rain",
    value: { fields: [
      { name: "type", type: "select", options: () => W.TYPES.map(t => ({ value: t, label: game.i18n.localize(`AFTI.WWEATHER.Type.${t}`) })), initial: "rain" },
      { name: "intensity", type: "range", label: "AFTI.WWEATHER.Intensity", min: 0.1, max: 1, step: 0.1, initial: 0.6 }
    ] }
  });
});

Hooks.once("setup", () => {
  AFTI.core.on(`${MODULE_ID}.lightning`, ({ scene, strength }) => {
    if (!canvas.scene || canvas.scene.id !== scene) return;
    flash({ strength });
    try { lightUp(); } catch (err) { console.error("AFTI | W.Weather | destello", err); }
  });
});

Hooks.on("canvasReady", () => {
  fog.draw();
  updateSound({ fade: 500 });
  applyIntensity();
  if (AFTI.core.isActiveGM()) { W.syncScene(canvas.scene); scheduleLightning(); }
});
Hooks.on("canvasTearDown", () => { fog.destroy(); stopFlash(); });
Hooks.once("setup", () => patchFog());
Hooks.on("initializeWeatherEffects", () => setTimeout(applyIntensity, 0));
Hooks.on("updateScene", (scene, changed) => {
  if (changed.active && AFTI.core.isActiveGM()) { W.syncScene(scene); scheduleLightning(); }
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`) || foundry.utils.hasProperty(changed, "flags.afti-wlight.indoor")) onStateChange();
});

// Seguir al token que escucha: niebla y sonido de interior.
const followThrottled = foundry.utils.throttle(() => { fog.refresh(); updateSound(); }, 200);
Hooks.on("controlToken", () => followThrottled());
Hooks.on("refreshToken", token => { if (token === listenerToken()) followThrottled(); });
const REGION_HOOKS = ["createRegion", "updateRegion", "deleteRegion", "createRegionBehavior", "updateRegionBehavior", "deleteRegionBehavior"];
const refreshZones = foundry.utils.debounce(() => { if (app?.rendered) app.render(); Hooks.callAll("afti.wweather.zonesChanged"); }, 100);
for (const h of REGION_HOOKS) Hooks.on(h, () => { followThrottled(); refreshZones(); });
Hooks.on("canvasReady", () => refreshZones());
// Al salir de la capa de regiones se olvida el «dibujar interior» pendiente.
Hooks.on("activateSceneControls", () => { if (ui.controls.control?.name !== "regions") W.cancelDraw(); });
Hooks.on("pauseGame", () => scheduleLightning());
// Día / noche (W.Clock): el ambiente despejado cambia a sonidos nocturnos.
Hooks.on("afti.wclock.phase", () => updateSound({ fade: 4000 }));

// Botón en los controles de escena (GM).
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.aftiWeather = {
    name: "aftiWeather", title: "AFTI.WWEATHER.Title", icon: "fa-solid fa-cloud-sun-rain",
    order: 101, button: true, visible: true, onChange: () => open()
  };
});

Hooks.once("ready", () => {
  // Con W.Sound activo, el sonido del clima es una capa más de W.Sound.
  if (AFTI.core.has("afti-wsound")) AFTI.wsound.registerLayer("weather", { label: "AFTI.WWEATHER.Title", layer: layer(), refresh: () => updateSound() });
  AFTI.core.ui.register({
    id: "wweather", module: MODULE_ID, label: "AFTI.WWEATHER.Title", icon: "fa-solid fa-cloud-sun-rain", order: 20,
    refreshOn: ["afti.wweather.changed", "afti.wweather.indoorChanged", "afti.wweather.zonesChanged", "updateScene"],
    render(element) { renderPanel(element, { big: true }); }
  });
  Hooks.callAll("afti.wweather.ready", AFTI.wweather);
});
