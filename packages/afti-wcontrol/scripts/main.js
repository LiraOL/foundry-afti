import { ControlPanel } from "./apps/panel.js";
import { SectionWindow } from "./apps/section-window.js";
import { registerButtons, press } from "./buttons.js";

const MODULE_ID = "afti-wcontrol";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
let panel = null;

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WCONTROL.Settings.${key}.name`, hint: `AFTI.WCONTROL.Settings.${key}.hint`, ...data
  });
  reg("autoOpen", { scope: "client", config: true, type: Boolean, default: false });
  reg("scale", { scope: "client", config: true, type: Number, default: 1.2, range: { min: 0.8, max: 2, step: 0.1 }, onChange: () => { panel?.render(); SectionWindow.all().forEach(w => w.render()); } });
  reg("allScenes", { scope: "client", config: true, type: Boolean, default: false, onChange: () => { panel?.renderSection("scenes"); SectionWindow.get("scenes")?.draw(); } });
  reg("hiddenSections", { scope: "client", config: false, type: Array, default: [] });
  reg("order", { scope: "client", config: false, type: Array, default: [] });
  reg("collapsed", { scope: "client", config: false, type: Array, default: [] });
  reg("layout", { scope: "client", config: false, type: Object, default: {} });
  reg("layouts", { scope: "client", config: false, type: Array, default: [] });
  reg("buttons", { scope: "world", config: false, type: Array, default: [], onChange: () => Hooks.callAll("afti.wcontrol.buttons") });
}

function open() {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  panel ??= new ControlPanel();
  panel.tuck(false);
  if (panel.window.windowId) panel.element?.ownerDocument.defaultView.focus();
  return panel.render({ force: true });
}

function close() {
  return panel?.close();
}

/** Detiene las automatizaciones: reloj en tiempo real, rutinas y reglas de música. */
async function stopAll() {
  if (!game.user.isGM) return;
  const done = [];
  try { if (AFTI.core.has("afti-wclock") && AFTI.wclock.isRunning()) { await AFTI.wclock.stop(); done.push("W.Clock"); } } catch (e) { console.error(e); }
  try { if (AFTI.core.has("afti-wauto")) { await AFTI.wauto.pause(); done.push("W.Auto"); } } catch (e) { console.error(e); }
  try { if (AFTI.core.has("afti-wsound")) { await AFTI.wsound.suspend(true); done.push("W.Sound"); } } catch (e) { console.error(e); }
  Hooks.callAll("afti.wcontrol.stopAll");
  ui.notifications.info(L("AFTI.WCONTROL.Stopped", { list: done.join(", ") || "—" }));
}

/** Sección 0: escenas, siempre disponible. */
function registerSceneSection() {
  AFTI.core.ui.register({
    id: "scenes", module: MODULE_ID, label: "AFTI.WCONTROL.Scenes", icon: "fa-solid fa-map", order: 0,
    refreshOn: ["createScene", "updateScene", "deleteScene", "canvasReady"],
    render(element) {
      const all = game.settings.get(MODULE_ID, "allScenes");
      const scenes = game.scenes.filter(s => all || s.navigation || s.active)
        .sort((a, b) => (b.active - a.active) || (a.navOrder - b.navOrder) || a.name.localeCompare(b.name));
      const esc = AFTI.core.utils.escape;
      element.innerHTML = scenes.length ? `<ul class="afti-list afti-wcontrol-scenes">${scenes.map(s => `
        <li data-id="${s.id}" class="${s.active ? "is-active" : ""} ${s.isView ? "is-view" : ""}">
          <img src="${s.thumb || "icons/svg/mountain.svg"}">
          <span class="afti-grow"><strong>${esc(s.navName || s.name)}</strong><br>
            ${s.active ? `<span class="afti-badge ok">${L("AFTI.WCONTROL.Active")}</span>` : ""}
            ${s.isView ? `<span class="afti-badge">${L("AFTI.WCONTROL.Viewing")}</span>` : ""}</span>
          ${AFTI.core.utils.button({ action: "view", icon: "fa-solid fa-eye", cls: "small", title: L("AFTI.WCONTROL.View") })}
          ${s.active ? "" : AFTI.core.utils.button({ action: "activate", icon: "fa-solid fa-bullseye", label: L("AFTI.WCONTROL.Activate"), cls: "primary" })}
        </li>`).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.WCONTROL.NoScenes")}</p>`;
      element.querySelectorAll("li[data-id]").forEach(li => {
        const scene = game.scenes.get(li.dataset.id);
        li.querySelector("[data-afti-action=view]")?.addEventListener("click", () => scene.view());
        li.querySelector("[data-afti-action=activate]")?.addEventListener("click", () => scene.activate());
      });
    }
  });
}

Hooks.once("init", () => {
  registerSettings();
  const api = { open, close, stopAll, openSection: (id, options) => SectionWindow.open(id, options), press, get panel() { return panel; } };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wcontrol", name: "W.Control", category: "control", api });

  game.keybindings.register(MODULE_ID, "open", {
    name: "AFTI.WCONTROL.Open", editable: [{ key: "KeyW", modifiers: ["Shift"] }],
    restricted: true, onDown: () => { panel?.rendered && !panel.element.classList.contains("tucked") ? close() : open(); return true; }
  });
});

Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.aftiWControl = {
    name: "aftiWControl", title: "AFTI.WCONTROL.Open", icon: "fa-solid fa-tablet-screen-button",
    order: 100, button: true, visible: true, onChange: () => open()
  };
});

// Botón en la barra lateral de ajustes.
Hooks.on("renderSettings", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-wcontrol-open")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-wcontrol-open";
  btn.innerHTML = `<i class="fa-solid fa-tablet-screen-button"></i> W.Control`;
  btn.addEventListener("click", () => open());
  AFTI.core.utils.settingsSection(root).append(btn);
});

// Para elegir algo en el mapa, el panel se aparta y después vuelve.
Hooks.on("afti.core.mapFocus", on => {
  panel?.tuck(on);
  if (on && SectionWindow.all().length && !document.hasFocus()) window.focus();
});

// Lo que se abre desde una sección sacada a otro monitor sale en la ventana principal: se trae al frente.
Hooks.on("renderApplicationV2", (app, element, context, options) => {
  if (!options?.isFirstRender || app instanceof SectionWindow || app === panel || element?.ownerDocument !== document) return;
  const from = foundry.applications.detached?.focused;
  if (from && from !== window && (from.id === panel?.id || String(from.id).startsWith("afti-wcontrol-"))) window.focus();
});

Hooks.once("ready", () => {
  registerSceneSection();
  registerButtons();
  if (game.user.isGM && game.settings.get(MODULE_ID, "autoOpen")) open();
  Hooks.callAll("afti.wcontrol.ready", AFTI.wcontrol);
});
