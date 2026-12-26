import { createCoreApi, dispatch, MODULE_ID, SOCKET } from "./api.js";
import { patchSettingsConfig, prepareSettings } from "./settings-tab.js";
import { patchTokenClicks } from "./token-actions.js";
import { initSearch } from "./search.js";
import { initMovement } from "./movement.js";
import { initEffects } from "./effects.js";
import { patchSheets } from "./panels.js";
import { initParties } from "./parties.js";
import { initMobile, readyMobile } from "./mobile/index.js";

const KEYS = ["gallery", "wallet", "talkto", "shopy", "wclock", "wcontrol", "wlight", "wweather",
  "wsound", "bfog", "bhide", "binteract", "loot", "rep", "wauto", "wtravel", "callgm", "lectern", "safety", "tak"];

// AFTI se crea al cargar este script. Los demás módulos solo lo usan dentro de hooks.
const AFTI = { version: "", core: null, modules: {} };
for (const k of KEYS) AFTI[k] = undefined;
globalThis.AFTI = AFTI;
AFTI.core = createCoreApi();

Hooks.once("init", () => {
  // Una sola pestaña «Afti Tools» en Configurar ajustes.
  patchSettingsConfig();
  game.settings.register(MODULE_ID, "debug", {
    name: "AFTI.CORE.Settings.debug.name",
    hint: "AFTI.CORE.Settings.debug.hint",
    scope: "client", config: true, type: Boolean, default: false
  });

  initEffects();
  initSearch();
  initMovement();
  initParties();
  initMobile();

  // Consulta común: ejecutar acciones en el GM activo (solo desde otro GM).
  AFTI.core.registerQuery("afti-core.runAction", async ({ action, context }, { user }) => {
    if (!user?.isGM) throw new Error(game.i18n.localize("AFTI.CORE.OnlyGM"));
    return AFTI.core.actions.run(action, { ...context, userId: user.id });
  });

  AFTI.version = game.modules.get(MODULE_ID).version;
  game.modules.get(MODULE_ID).api = AFTI.core;
  AFTI.core.register({ id: MODULE_ID, key: "core", name: "Núcleo", category: "control", api: AFTI.core });
});

Hooks.once("setup", () => {
  prepareSettings();
  patchTokenClicks();   // doble clic en tokens ajenos (botín, tienda, conversación)
  game.socket.on(SOCKET, dispatch);

  // Texto mostrado por la acción "journal" u otros módulos.
  AFTI.core.on("afti-core.showText", ({ title, html, users }) => {
    if (Array.isArray(users) && users.length && !users.includes(game.user.id)) return;
    AFTI.core.utils.showHTML(title, html);
  });
});

Hooks.once("ready", () => {
  prepareSettings();   // por si algún módulo registró ajustes después de «setup»
  patchSheets();       // pestañas de Tienda y Botín en la ficha de los PNJ
  readyMobile();
  // Las capas de audio se crean bajo demanda; aquí solo avisamos de que el núcleo está listo.
  Hooks.callAll("afti.core.ready", AFTI.core);
});
