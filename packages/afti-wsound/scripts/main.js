import * as S from "./api.js";
import { RulesEditor } from "./apps/rules-editor.js";

const { MODULE_ID } = S;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const get = k => game.settings.get(MODULE_ID, k);
const layers = new Map();     // capas registradas por otros módulos (p. ej. W.Weather)
let lastMusicRule = null;
let lastAmbience = null;

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WSOUND.Settings.${key}.name`, hint: `AFTI.WSOUND.Settings.${key}.hint`, ...data
  });
  reg("globalRules", { scope: "world", config: false, type: Array, default: [], onChange: () => evaluate() });
  game.settings.registerMenu(MODULE_ID, "globalRulesMenu", {
    name: "AFTI.WSOUND.GlobalRules", label: "AFTI.WSOUND.EditRules", hint: "AFTI.WSOUND.Settings.globalRules.hint",
    icon: "fa-solid fa-music", type: GlobalRulesMenu, restricted: true
  });
  reg("lock", { scope: "world", config: false, type: String, default: "", onChange: () => evaluate() });
  reg("suspended", { scope: "world", config: false, type: Boolean, default: false, onChange: () => evaluate() });
  reg("playing", { scope: "world", config: false, type: String, default: "" });
  reg("ambienceVolume", { scope: "client", player: true, config: true, type: Number, default: 0.6, range: { min: 0, max: 1, step: 0.05 }, onChange: v => ambience().fade(v, 500) });
}

/** Abre el editor de reglas generales desde los ajustes. */
class GlobalRulesMenu extends RulesEditor {
  constructor(options = {}) { super({ scene: null, ...options }); }
}

const ambience = () => AFTI.core.audio.layer(`${MODULE_ID}.ambience`, { context: "environment", volume: get("ambienceVolume") });

function listenerToken() {
  return canvas.tokens?.controlled?.[0] ?? game.user.character?.getActiveTokens?.(false, false)?.[0] ?? null;
}

/* ------------------------------------------------------------------ */
/*  Música: igual para todos, la decide el GM activo                   */
/* ------------------------------------------------------------------ */

async function evaluateMusic(scene = game.scenes.active) {
  if (!AFTI.core.isActiveGM() || !scene) return;
  const playing = get("playing");
  const lock = get("lock");
  let target = null, rule = null;
  if (lock) target = lock;
  else if (get("suspended")) return;
  else {
    const ctx = S.context(scene, S.partyTokens(scene));
    rule = S.winner(S.rulesFor(scene), ctx, "music");
    target = rule?.music ?? null;
  }
  lastMusicRule = rule;
  if (target === playing && (!target || S.isPlaying(target))) return;
  if (playing && playing !== target) await S.stopUuid(playing);
  if (target) await S.playUuid(target);
  await game.settings.set(MODULE_ID, "playing", target ?? "");
  Hooks.callAll("afti.wsound.music", target);
  AFTI.core.log(MODULE_ID, "música", target, rule);
}

/* ------------------------------------------------------------------ */
/*  Ambiente: distinto en cada cliente, según su token                 */
/* ------------------------------------------------------------------ */

function evaluateAmbience(scene = canvas.scene) {
  if (!scene || !canvas.ready) return;
  const l = ambience();
  const t = listenerToken();
  const ctx = S.context(scene, t ? [t] : []);
  const rule = S.winner(S.rulesFor(scene), ctx, "ambience");
  const src = rule?.ambience ?? null;
  if (src === lastAmbience) return;
  lastAmbience = src;
  if (src) l.play(src, { volume: get("ambienceVolume"), fade: rule.fade });
  else l.stop({ fade: 1500 });
  Hooks.callAll("afti.wsound.ambience", src);
}

async function evaluate(scene) {
  try { await evaluateMusic(scene ?? game.scenes.active); } catch (err) { console.error("AFTI | W.Sound música", err); }
  try { evaluateAmbience(canvas.scene); } catch (err) { console.error("AFTI | W.Sound ambiente", err); }
}
const evaluateSoon = foundry.utils.debounce(() => evaluate(), 300);

/* ------------------------------------------------------------------ */

async function lock(uuid) {
  if (!game.user.isGM) return;
  await game.settings.set(MODULE_ID, "lock", uuid ?? "");
}
async function unlock() { return lock(""); }
async function suspend(on = true) {
  if (!game.user.isGM) return;
  await game.settings.set(MODULE_ID, "suspended", !!on);
}

function registerLayer(id, { label, layer, refresh } = {}) {
  layers.set(id, { id, label: label ?? id, layer, refresh });
  Hooks.callAll("afti.wsound.layers", [...layers.values()]);
}

function createApi() {
  return {
    evaluate: scene => evaluate(scene),
    lock, unlock, suspend, registerLayer,
    layers: () => [...layers.values()],
    rules: scene => S.rulesFor(scene ?? canvas.scene),
    context: scene => S.context(scene ?? canvas.scene, S.partyTokens(scene ?? canvas.scene)),
    current: () => ({ music: get("playing") || null, rule: lastMusicRule, ambience: lastAmbience, locked: get("lock") || null, suspended: get("suspended") }),
    openRules: (scene = canvas.scene) => new RulesEditor({ scene }).render({ force: true }),
    openGlobalRules: () => new RulesEditor({ scene: null }).render({ force: true })
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wsound", name: "W.Sound", category: "mundo", api });
});

// Reevaluar en: cambio de escena, combate, fase, clima y movimiento de tokens (zonas).
Hooks.on("canvasReady", () => { lastAmbience = undefined; evaluateSoon(); });
Hooks.on("updateScene", (scene, changed) => {
  if (changed.active || foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) { lastAmbience = undefined; evaluateSoon(); }
});
Hooks.on("combatStart", () => evaluateSoon());
Hooks.on("updateCombat", (combat, changed) => { if ("round" in changed || "started" in changed || "active" in changed) evaluateSoon(); });
Hooks.on("deleteCombat", () => evaluateSoon());
Hooks.on("afti.wclock.phase", () => evaluateSoon());
Hooks.on("afti.wweather.changed", () => evaluateSoon());
Hooks.on("controlToken", () => evaluateSoon());
Hooks.on("updateToken", (doc, changed) => { if ("x" in changed || "y" in changed || "elevation" in changed) evaluateSoon(); });
for (const h of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(h, () => evaluateSoon());

// Cabecera de la configuración de escena: reglas.
Hooks.on("getHeaderControlsSceneConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-music", label: "AFTI.WSOUND.RulesTitle", action: "aftiWSound", onClick: () => AFTI.wsound.openRules(app.document) });
});

Hooks.once("ready", () => {
  evaluate();
  AFTI.core.ui.register({
    id: "wsound", module: MODULE_ID, label: "AFTI.WSOUND.Title", icon: "fa-solid fa-music", order: 40,
    refreshOn: ["afti.wsound.music", "afti.wsound.ambience", "updateSetting", "canvasReady", "updatePlaylist", "updatePlaylistSound"],
    render(element) {
      const cur = AFTI.wsound.current();
      const b = AFTI.core.utils.button;
      const esc = AFTI.core.utils.escape;
      const scene = canvas.scene;
      const nRules = scene ? S.rulesFor(scene).filter(r => r.source === "scene").length : 0;
      element.innerHTML = `
        <div class="afti-row spread">
          <span><i class="fa-solid fa-compact-disc"></i> <strong>${esc(S.musicName(cur.music) ?? L("AFTI.WSOUND.NoMusic"))}</strong></span>
          ${cur.locked ? `<span class="afti-badge warn"><i class="fa-solid fa-lock"></i> ${L("AFTI.WSOUND.Locked")}</span>` : ""}
          ${cur.suspended ? `<span class="afti-badge danger">${L("AFTI.WSOUND.Suspended")}</span>` : ""}
        </div>
        ${cur.rule ? `<div class="afti-muted">${L("AFTI.WSOUND.ByRule", { p: cur.rule.priority })}</div>` : ""}
        <div class="afti-row">
          <select data-s="pick" class="afti-grow"><option value="">— ${L("AFTI.WSOUND.PickSong")} —</option>${S.musicOptions(cur.locked)}</select>
          ${b({ action: "lock", icon: "fa-solid fa-lock", label: L("AFTI.WSOUND.Lock"), cls: "primary" })}
          ${cur.locked ? b({ action: "unlock", icon: "fa-solid fa-lock-open", label: L("AFTI.WSOUND.Unlock") }) : ""}
        </div>
        <div class="afti-row">
          ${b({ action: "suspend", icon: cur.suspended ? "fa-solid fa-play" : "fa-solid fa-pause", label: L(cur.suspended ? "AFTI.WSOUND.Resume" : "AFTI.WSOUND.Suspend"), cls: cur.suspended ? "active" : "" })}
          ${b({ action: "evaluate", icon: "fa-solid fa-rotate", label: L("AFTI.WSOUND.Evaluate") })}
          ${b({ action: "rules", icon: "fa-solid fa-list-check", label: `${L("AFTI.WSOUND.SceneRules")} (${nRules})` })}
        </div>
        ${[...layers.values()].map(x => `<label class="afti-row" data-layer="${x.id}"><i class="fa-solid fa-volume-low"></i> ${L(x.label)}
          <input type="range" min="0" max="1" step="0.05" value="${x.layer?.volume?.() ?? 1}" class="afti-grow"></label>`).join("")}`;
      const on = (a, fn) => element.querySelector(`[data-afti-action=${a}]`)?.addEventListener("click", fn);
      on("lock", () => { const v = element.querySelector("[data-s=pick]").value; if (v) lock(v); });
      on("unlock", () => unlock());
      on("suspend", () => suspend(!cur.suspended));
      on("evaluate", () => { lastAmbience = undefined; evaluate(); });
      on("rules", () => AFTI.wsound.openRules(scene));
      element.querySelectorAll("[data-layer]").forEach(lbl => {
        const x = layers.get(lbl.dataset.layer);
        lbl.querySelector("input").addEventListener("change", ev => x?.layer?.fade(Number(ev.currentTarget.value), 500));
      });
    }
  });
  Hooks.callAll("afti.wsound.ready", AFTI.wsound);
});
