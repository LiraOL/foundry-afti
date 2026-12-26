import * as S from "./light.js";
import * as V from "./votes.js";

const { MODULE_ID } = S;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** GM: el semáforo de la mesa y quién ha puesto qué. Jugador: elegir su color. */
class SafetyApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-safety", classes: ["afti-app", "afti-safety-app"],
    window: { title: "AFTI.SAFETY.Title", icon: "fa-solid fa-traffic-light" }, position: { width: 400, height: "auto" }
  };
  static #app = null;
  static open() { return (SafetyApp.#app ??= new SafetyApp()).render({ force: true }); }
  static refresh() { if (SafetyApp.#app?.rendered) SafetyApp.#app.render(); }
  static renderInto(element) {
    element.innerHTML = game.user.isGM ? S.boardHTML() : S.chooseHTML();
    S.bindBoard(element, { vote: () => V.NewVoteApp.open() });
  }
  async _renderHTML() { return null; }
  _replaceHTML(result, content) {
    const div = document.createElement("div");
    div.className = "afti-col";
    SafetyApp.renderInto(div);
    content.replaceChildren(div);
  }
}

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.SAFETY.Settings.${key}.name`, hint: `AFTI.SAFETY.Settings.${key}.hint`, ...data
  });
  reg("votePopup", { scope: "client", config: true, player: true, type: Boolean, default: true });
  reg("volume", { scope: "client", config: true, type: Number, default: 0.6, range: { min: 0, max: 1, step: 0.05 } });
}

Hooks.once("init", () => {
  registerSettings();
  const api = {
    open: SafetyApp.open, lightOf: S.lightOf, setLight: S.setLight, clearAll: S.clearAll, overall: S.overall,
    /** vote({question, options}); sin datos, abre la ventana para prepararla. */
    vote: data => (data ? V.start(data) : V.NewVoteApp.open())
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "safety", name: "Safety", category: "control", api });
  V.registerQueries();
  V.registerHooks();
  AFTI.core.mobile.tile("safety", { icon: "fa-solid fa-traffic-light", label: "AFTI.SAFETY.Title", order: 11, run: () => SafetyApp.open() });
  AFTI.core.mobile.tile("vote", { icon: "fa-solid fa-check-to-slot", label: "AFTI.SAFETY.Vote.title", order: 12, run: () => V.NewVoteApp.open() });
});

// Debajo del botón de Afti Tools, en la pestaña de ajustes: el semáforo y las votaciones. También para los jugadores.
Hooks.on("renderSettings", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const section = AFTI.core.utils.settingsSection(root);
  if (section.querySelector(".afti-safety-row")) return;
  const vote = document.createElement("button");
  vote.type = "button";
  vote.className = "afti-safety-vote";
  vote.innerHTML = `<i class="fa-solid fa-check-to-slot"></i> ${L("AFTI.SAFETY.Vote.title")}`;
  vote.addEventListener("click", () => V.NewVoteApp.open());
  (section.querySelector(".afti-gallery-open") ?? section.querySelector("h4")).after(S.lightRow(SafetyApp.open), vote);
});

Hooks.on("chatMessage", (log, message) => V.handleCommand(message));

function refresh() {
  S.refreshLights();
  SafetyApp.refresh();
  Hooks.callAll("afti.safety.changed");
}

Hooks.on("updateUser", (user, changes, options, userId) => {
  if ("character" in changes) return refresh();
  if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.light`)) return;
  refresh();
  if (game.user.isGM) userId === user.id ? S.alertGM(user, SafetyApp.open) : S.dismiss(user);
  if (user.isSelf && userId !== user.id) ui.notifications.info(L("AFTI.SAFETY.Cleared"));
});
Hooks.on("userConnected", () => refresh());

Hooks.once("ready", () => {
  S.refreshLights();
  // Si alguien lo dejó en amarillo o en rojo mientras no había GM, se entera al entrar.
  if (game.user.isGM) for (const { user, level } of S.players()) if (level !== "green") S.alertGM(user, SafetyApp.open);
  AFTI.core.ui.register({
    id: "safety", module: MODULE_ID, label: "AFTI.SAFETY.Title", icon: "fa-solid fa-traffic-light", order: -5,
    refreshOn: ["afti.safety.changed"],
    badge: () => S.players().filter(p => p.level !== "green").length,
    render: element => SafetyApp.renderInto(element)
  });
  Hooks.callAll("afti.safety.ready", AFTI.safety);
});
