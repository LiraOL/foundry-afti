import * as G from "./game.js";
import { LOOKS } from "./board.js";
import { TakApp, registerHooks } from "./app.js";
import { NewGameApp, renderNpcPanel, renderSection } from "./setup.js";
import { RulesApp } from "./help.js";

const { MODULE_ID } = G;
const L = (k, d) => (d ? game.i18n.format(`AFTI.TAK.${k}`, d) : game.i18n.localize(`AFTI.TAK.${k}`));
const REACH = 3;       // casillas a las que se puede pedir partida a un PNJ

const repaint = () => { for (const app of TakApp.open.values()) app.refresh(); };

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, { name: `AFTI.TAK.Settings.${key}.name`, hint: `AFTI.TAK.Settings.${key}.hint`, ...data });
  const mine = { scope: "client", config: true, player: true };
  reg("popup", { ...mine, type: Boolean, default: true });
  reg("look", { ...mine, type: String, default: "wood", choices: Object.fromEntries(Object.keys(LOOKS).map(k => [k, `AFTI.TAK.Look.${k}`])), onChange: repaint });
  reg("top", { ...mine, type: Boolean, default: false, onChange: repaint });
  reg("volume", { ...mine, type: Number, default: 0.6, range: { min: 0, max: 1, step: 0.05 } });
  game.settings.register(MODULE_ID, "lastGame", { scope: "client", config: false, type: Object, default: { size: 5, komi: 0, manual: false } });
}

/** Partida sin terminar en la que estoy, la más reciente. */
const current = () => G.playing().reverse().find(m => G.seatOf(G.gameOf(m)) >= 0);
/** Abre mi partida en marcha o, si no hay, la ventana para empezar una. */
const open = () => { const m = current(); return m ? TakApp.show(m) : NewGameApp.open(); };

Hooks.once("init", () => {
  registerSettings();
  const api = {
    open,
    /** Ventana para preparar una partida: { npc: actor, user: id, size, level }. */
    new: preset => NewGameApp.open(preset),
    rules: () => RulesApp.open(),
    show: message => TakApp.show(message),
    create: G.create, seats: G.seatFor, act: G.act, games: G.playing, gameOf: G.gameOf, npcOf: G.npcOf
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "tak", name: "Tak", category: "rol", api });
  G.registerQueries();
  registerHooks();
  AFTI.core.mobile.tile("tak", { icon: "fa-solid fa-chess-board", label: "AFTI.TAK.Title", order: 45, run: open });

  // Acción común (B.Interact, W.Auto): un tablero en una mesa que, al usarlo, abre la partida a quien lo toca.
  AFTI.core.actions.register("tak", async ({ target, value }, context) => {
    AFTI.core.broadcast(`${MODULE_ID}.offer`, { user: context.userId ?? game.user.id, npc: target || null, size: Number(value?.size) || null, level: Number(value?.level) || null });
    return true;
  }, {
    label: "AFTI.TAK.Action.name", icon: "fa-solid fa-chess-board",
    target: { options: () => [{ value: "", label: L("Action.free") }, ...G.npcs().map(a => ({ value: a.uuid, label: a.name }))] },
    value: { fields: [{ name: "size", type: "select", label: "AFTI.TAK.Size", initial: "5", options: () => [3, 4, 5, 6, 7, 8].map(n => ({ value: String(n), label: `${n}×${n}` })) }] }
  });
});

Hooks.once("setup", () => {
  AFTI.core.panels.register("tak", { label: "AFTI.TAK.Tab", icon: "fa-solid fa-chess-board", order: 30, render: renderNpcPanel });
  AFTI.core.on(`${MODULE_ID}.offer`, async data => {
    if (data?.user !== game.user.id) return;
    NewGameApp.open({ npc: data.npc ? await fromUuid(data.npc) : null, size: data.size, level: data.level });
  });
  AFTI.core.tokenActions.register("tak", {
    label: "AFTI.TAK.PlayTak", icon: "fa-solid fa-chess-board", priority: 30, gm: false, range: () => REACH,
    test: (token, user) => !!token.actor && !token.actor.testUserPermission(user, "OWNER") && G.npcOf(token.actor).enabled && !AFTI.core.utils.isDead(token.actor),
    run: token => {
      const { distance, userToken } = AFTI.core.utils, near = canvas.tokens.placeables.some(t => t.isOwner && distance(t, token) <= REACH);
      if (userToken() && !near) return void ui.notifications.warn(L("Err.tooFar", { name: token.document.name }));
      const started = G.playing().find(m => { const d = G.gameOf(m); return G.seatOf(d) >= 0 && d.seats.some(s => s.actor === token.actor.uuid); });
      return started ? TakApp.show(started) : NewGameApp.open({ npc: token.actor });
    }
  });
});

Hooks.on("renderSettings", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0], section = AFTI.core.utils.settingsSection(root);
  if (section.querySelector(".afti-tak-open")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "afti-tak-open";
  b.innerHTML = `<i class="fa-solid fa-chess-board"></i> ${L("PlayTak")}`;
  b.addEventListener("click", open);
  section.append(b);
});

// «/tak» vuelve a la partida en marcha o abre la ventana para empezar; «/tak nueva» empieza otra, y «/tak reglas», cómo se juega.
Hooks.on("chatMessage", (log, message) => {
  const m = /^\/tak\b\s*(.*)$/i.exec(message.trim());
  if (!m) return true;
  if (/^(reglas|rules|ayuda|help)/i.test(m[1])) RulesApp.open();
  else if (/^(nueva|new)/i.test(m[1])) NewGameApp.open();
  else open();
  return false;
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "tak", module: MODULE_ID, label: "AFTI.TAK.Title", icon: "fa-solid fa-chess-board", order: 75, refreshOn: ["afti.tak.changed"],
    badge: () => G.playing().filter(m => { const d = G.gameOf(m); return G.isPlaying(d) && !G.isShared(d) && G.seatOf(d) === G.turn(d); }).length,
    render: renderSection
  });
  for (const message of G.playing()) G.drive(message);       // el ordenador sigue donde lo dejó
  Hooks.callAll("afti.tak.ready", AFTI.tak);
});
