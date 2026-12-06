import * as W from "./api.js";
import { Projections } from "./projections.js";
import { SceneLightEditor, LightEditor } from "./apps/editors.js";

const { MODULE_ID } = W;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const projections = new Projections();

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WLIGHT.Settings.${key}.name`, hint: `AFTI.WLIGHT.Settings.${key}.hint`, ...data
  });
  reg("quality", {
    scope: "client", player: true, config: true, type: String, default: "high",
    choices: { high: "AFTI.WLIGHT.Quality.high", low: "AFTI.WLIGHT.Quality.low" },
    onChange: () => { projections.draw(); refreshFlicker(); }
  });
  reg("flicker", { scope: "client", player: true, config: true, type: Boolean, default: true, onChange: () => refreshFlicker() });
  reg("weatherDarkness", { scope: "world", config: true, type: Boolean, default: true, onChange: () => applyActive() });
}

/** Escenas que gestiona el GM activo: la activa y la que está viendo. */
function managedScenes() {
  return [...new Set([game.scenes.active, canvas.scene].filter(Boolean))];
}

async function applyActive(options = {}) {
  if (!AFTI.core.isActiveGM()) return;
  for (const scene of managedScenes()) {
    try { await W.apply(scene, options); } catch (err) { console.error("AFTI | W.Light", err); }
  }
}
const applyThrottled = foundry.utils.throttle(() => applySoon(), 2000);
/** Varios hooks seguidos (salto + fase + hora) se agrupan en una sola aplicación. */
const applySoon = foundry.utils.debounce(() => applyActive(), 150);

/* Parpadeo sutil: animación local de antorcha en las luces marcadas, sin tocar la base de datos. */
function flickerOn() {
  return game.settings.get(MODULE_ID, "flicker") && game.settings.get(MODULE_ID, "quality") === "high";
}
function patchFlicker() {
  const proto = CONFIG.AmbientLight.objectClass.prototype;
  const wrapped = function (original) {
    const data = original.call(this);
    try {
      if (flickerOn() && this.document.getFlag(MODULE_ID, "flicker") && !data.animation?.type) {
        data.animation = { ...(data.animation ?? {}), type: "torch", speed: 2, intensity: 2, reverse: false };
      }
    } catch (err) { /* ignorar */ }
    return data;
  };
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, "CONFIG.AmbientLight.objectClass.prototype._getLightSourceData", function (fn) { return wrapped.call(this, fn.bind(this)); }, "WRAPPER");
  } else {
    const original = proto._getLightSourceData;
    proto._getLightSourceData = function () { return wrapped.call(this, original.bind(this)); };
  }
}
function refreshFlicker() {
  for (const light of canvas.lighting?.placeables ?? []) {
    if (light.document.getFlag(MODULE_ID, "flicker")) light.initializeLightSource();
  }
}

function createApi() {
  return {
    apply: (scene, options) => W.apply(scene ?? game.scenes.active, options),
    darknessAt: W.darknessAt,
    targetAt: W.targetAt,
    sceneConfig: W.sceneConfig,
    scheduledOn: W.scheduledOn,
    refreshProjections: () => projections.refresh(),
    openSceneConfig: (scene = canvas.scene) => new SceneLightEditor({ scene }).render({ force: true }),
    openLightConfig: light => new LightEditor({ light: light.document ?? light }).render({ force: true }),
    DEFAULT_CURVE: W.DEFAULT_CURVE
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wlight", name: "W.Light", category: "mundo", api });
});

Hooks.once("setup", () => patchFlicker());

// Reloj → luz.
Hooks.on("afti.wclock.minute", () => { applyThrottled(); });
Hooks.on("afti.wclock.hour", () => { applySoon(); projections.refresh(); });
Hooks.on("afti.wclock.phase", () => applySoon());
Hooks.on("afti.wclock.jump", () => { applySoon(); projections.refresh(); });
Hooks.on("afti.wweather.changed", () => applySoon());
// Proyecciones: cada cliente las redibuja según la hora (alta calidad: cada minuto de juego).
Hooks.on("afti.wclock.tick", foundry.utils.throttle(() => {
  if (game.settings.get(MODULE_ID, "quality") === "high") projections.refresh();
}, 1000));

Hooks.on("canvasReady", () => {
  projections.draw();
  if (AFTI.core.isActiveGM()) applyActive();
});
Hooks.on("canvasTearDown", () => projections.destroy());
for (const h of ["createAmbientLight", "updateAmbientLight", "deleteAmbientLight"]) {
  Hooks.on(h, doc => { if (doc.parent === canvas.scene) projections.refresh(); });
}
Hooks.on("updateScene", (scene, changed) => {
  if (changed.active && AFTI.core.isActiveGM()) W.apply(scene);
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`) && AFTI.core.isActiveGM()) W.apply(scene, { force: true });
});

// Controles de cabecera: configuración de la escena y de la luz.
Hooks.on("getHeaderControlsSceneConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-sun", label: "AFTI.WLIGHT.SceneTitle", action: "aftiWLight", onClick: () => AFTI.wlight.openSceneConfig(app.document) });
});
Hooks.on("getHeaderControlsAmbientLightConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-clock", label: "AFTI.WLIGHT.LightTitle", action: "aftiWLightLight", onClick: () => AFTI.wlight.openLightConfig(app.document) });
});
// Botón también dentro del formulario de la luz, más visible.
Hooks.on("renderAmbientLightConfig", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-wlight-open")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-wlight-open";
  btn.innerHTML = `<i class="fa-solid fa-clock"></i> ${L("AFTI.WLIGHT.LightTitle")}`;
  btn.addEventListener("click", () => AFTI.wlight.openLightConfig(app.document));
  (root.querySelector(".window-content .tab.active, .window-content") ?? root).prepend(btn);
});

Hooks.once("ready", () => {
  if (!AFTI.wclock) console.warn("AFTI | W.Light necesita W.Clock");
  AFTI.core.ui.register({
    id: "wlight", module: MODULE_ID, label: "AFTI.WLIGHT.Title", icon: "fa-solid fa-sun", order: 30,
    refreshOn: ["afti.wlight.applied", "updateScene", "canvasReady", "afti.wclock.hour"],
    render(element) {
      const scene = canvas.scene;
      if (!scene) { element.innerHTML = `<p class="afti-empty">—</p>`; return; }
      const cfg = W.sceneConfig(scene);
      const target = W.targetAt(game.time.worldTime, scene);
      const lights = scene.lights.filter(l => l.flags?.[MODULE_ID]?.schedule);
      const b = AFTI.core.utils.button;
      element.innerHTML = `
        <div class="afti-row spread"><strong>${AFTI.core.utils.escape(scene.name)}</strong>
          <span class="afti-muted">${L("AFTI.WLIGHT.Darkness")}: ${Math.round(scene.environment.darknessLevel * 100)}%
          ${target ? `→ ${Math.round(target.darkness * 100)}%` : ""}</span></div>
        <div class="afti-row">
          ${b({ action: "enabled", icon: cfg.enabled ? "fa-solid fa-toggle-on" : "fa-solid fa-toggle-off", label: L("AFTI.WLIGHT.FollowClock"), cls: cfg.enabled ? "active" : "" })}
          ${b({ action: "indoor", icon: "fa-solid fa-house", label: L("AFTI.WLIGHT.Indoor"), cls: cfg.indoor ? "active" : "" })}
        </div>
        <div class="afti-row">
          ${b({ action: "apply", icon: "fa-solid fa-wand-magic-sparkles", label: L("AFTI.WLIGHT.ApplyNow"), cls: "primary" })}
          ${b({ action: "edit", icon: "fa-solid fa-chart-line", label: L("AFTI.WLIGHT.EditCurve") })}
        </div>
        ${lights.length ? `<div class="afti-muted">${L("AFTI.WLIGHT.ScheduledLights", { n: lights.length, on: lights.filter(l => !l.hidden).length })}</div>` : ""}`;
      const on = (a, fn) => element.querySelector(`[data-afti-action=${a}]`)?.addEventListener("click", fn);
      on("enabled", () => scene.setFlag(MODULE_ID, "enabled", !cfg.enabled));
      on("indoor", () => scene.setFlag(MODULE_ID, "indoor", !cfg.indoor));
      on("apply", () => W.apply(scene, { force: true }));
      on("edit", () => AFTI.wlight.openSceneConfig(scene));
    }
  });
  Hooks.callAll("afti.wlight.ready", AFTI.wlight);
});
