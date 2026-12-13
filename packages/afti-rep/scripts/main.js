import * as R from "./api.js";
import { RepApp, npcDialog, factionDialog, tierBadge } from "./apps/rep-app.js";
import { TiersMenu } from "./apps/tiers-menu.js";
import { showChange } from "./hud.js";

const { MODULE_ID } = R;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

function onDataChange() {
  RepApp.refresh();
  // Etiqueta de TalkTo y precios de Shopy.
  const o = AFTI.talkto?.overlay;
  if (o?.rendered) o.render();
}

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.REP.Settings.${key}.name`, hint: `AFTI.REP.Settings.${key}.hint`, ...data
  });
  reg("factions", { scope: "world", config: false, type: Array, default: [], onChange: onDataChange });
  reg("standings", { scope: "world", config: false, type: Object, default: {}, onChange: onDataChange });
  reg("scope", {
    scope: "world", config: true, type: String, default: "both", onChange: onDataChange,
    choices: { party: "AFTI.REP.Scope.party", actor: "AFTI.REP.Scope.actor", both: "AFTI.REP.Scope.both" }
  });
  reg("tiers", { scope: "world", config: false, type: Object, default: R.DEFAULT_TIERS, onChange: onDataChange });
  reg("priceByTier", { scope: "world", config: false, type: Object, default: R.DEFAULT_PRICES, onChange: onDataChange });
  reg("hud", {
    scope: "client", player: true, config: true, type: String, default: "mine",
    choices: { mine: "AFTI.REP.Hud.mine", all: "AFTI.REP.Hud.all", off: "AFTI.REP.Hud.off" }
  });
  reg("hudVolume", { scope: "client", player: true, config: true, type: Number, default: 0.4, range: { min: 0, max: 1, step: 0.05 } });
  reg("view", { scope: "client", config: false, type: String, default: "party" });      // lo que ve un jugador: del grupo o solo la suya
  reg("playersSee", { scope: "world", config: true, type: Boolean, default: true, onChange: onDataChange });
  game.settings.registerMenu(MODULE_ID, "tiersMenu", {
    name: "AFTI.REP.TiersTitle", label: "AFTI.REP.TiersButton", hint: "AFTI.REP.TiersHint",
    icon: "fa-solid fa-layer-group", type: TiersMenu, restricted: true
  });
}

function createApi() {
  return {
    TIER_IDS: R.TIER_IDS,
    /** Reputación efectiva (facción o PNJ; para el grupo o un personaje). */
    get: (target, actor = null, opts = {}) => R.get(target, actor, opts),
    change: R.change, set: R.set,
    tier: v => R.tier(v), tierLabel: R.tierLabel,
    priceModifier: R.priceModifier, prices: () => R.prices(),
    factions: R.factions, findFaction: R.findFaction, saveFaction: R.saveFaction, deleteFaction: R.deleteFaction,
    assignNpc: R.assignNpc, npcData: R.npcData, keyOf: R.keyOf, history: key => R.entry(R.keyOf(key)).log,
    open: () => RepApp.open(),
    openNpc: actor => npcDialog(actor),
    addFaction: () => factionDialog()
  };
}

/* ------------------------------------------------------------------ */
/*  /rep <facción o PNJ> +5 motivo @Personaje                          */
/* ------------------------------------------------------------------ */

function handleCommand(message) {
  const m = /^\/rep\b(.*)$/is.exec(message.trim());
  if (!m) return true;
  const args = (m[1] ?? "").trim();
  if (!args || !game.user.isGM) {
    RepApp.open();
    return false;
  }
  const cmd = R.parseCommand(args);
  if (!cmd) {
    ui.notifications.warn(L("AFTI.REP.CommandHelp"));
    return false;
  }
  const key = R.keyOf(cmd.target);
  if (!key) {
    ui.notifications.warn(L("AFTI.REP.Err.Unknown", { target: cmd.target }));
    return false;
  }
  R.change(key, cmd.delta, { reason: cmd.reason, actor: cmd.actor, party: cmd.party }).catch(err => ui.notifications.error(err.message));
  return false;
}

/* ------------------------------------------------------------------ */
/*  Hooks                                                              */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "rep", name: "Rep", category: "social", api });

  // Acción común: cambiar reputación (B.Interact, W.Auto…). value: 5 | {"delta":5,"reason":"…"}
  AFTI.core.actions.register("rep", async ({ target, value }, context) => {
    const v = typeof value === "object" && value ? value : { delta: Number(value) };
    // El cambio es para el grupo de quien lo ha provocado (si lo hay).
    const who = context?.actor ? await fromUuid(context.actor) : null;
    return R.change(target, v.delta, { reason: v.reason ?? "", actor: v.actor ?? null, party: AFTI.core.parties.of(who)?.id ?? null });
  }, {
    label: "AFTI.REP.Action", icon: "fa-solid fa-handshake",
    target: { options: () => [
      ...R.factions().map(f => ({ value: `faction:${f.id}`, label: f.name })),
      ...game.actors.filter(a => a.type !== "character" && R.relevant(a)).map(a => ({ value: `npc:${a.id}`, label: a.name }))
    ] },
    value: {
      normalize: v => (v && typeof v === "object" ? v : { delta: Number(v) || 0 }),
      fields: [
        { name: "delta", type: "number", label: "AFTI.REP.Delta", min: -100, max: 100, initial: 5 },
        { name: "reason", type: "text", hint: "AFTI.REP.ReasonHint" }
      ]
    }
  });

  AFTI.core.mobile.tile("rep", { icon: "fa-solid fa-scale-balanced", label: "AFTI.REP.Title", order: 30, run: () => RepApp.open() });

  game.keybindings.register(MODULE_ID, "open", {
    name: "AFTI.REP.Keybinding", editable: [{ key: "KeyR", modifiers: ["Shift"] }],
    onDown: () => { RepApp.open(); return true; }
  });
});

Hooks.once("ready", () => {
  // Avisos a todos los clientes (los hooks del documento técnico).
  AFTI.core.on(`${MODULE_ID}.changed`, (data, { user }) => {
    const { key, value, delta, actor, tier, previous } = data;
    if (user?.isGM && !data.silent) showChange(data);
    Hooks.callAll("afti.rep.changed", key, value, delta, actor);
    if (tier !== previous) Hooks.callAll("afti.rep.tierChanged", key, tier, previous, actor);
  });

  AFTI.core.ui.register({
    id: "rep", module: MODULE_ID, label: "AFTI.REP.Title", icon: "fa-solid fa-handshake", order: 100,
    refreshOn: ["afti.rep.changed", "afti.core.uiChanged", "afti.core.partiesChanged"],
    render(element) {
      const esc = AFTI.core.utils.escape;
      const b = AFTI.core.utils.button;
      const list = R.factions();
      const party = AFTI.core.parties.active();
      element.innerHTML = `${party ? `<p class="afti-muted"><i class="fa-solid fa-people-group"></i> ${esc(party.name)}</p>` : ""}${list.length ? `<ul class="afti-list">${list.map(f => {
        const v = R.get(`faction:${f.id}`);
        return `<li data-key="faction:${f.id}"><img src="${R.imgOf(`faction:${f.id}`)}"><span class="afti-grow"><strong>${esc(f.name)}</strong><br>${tierBadge(v)} <span class="afti-muted">${v}</span></span>
          ${b({ action: "minus", label: "−5", cls: "small danger" })}${b({ action: "plus", label: "+5", cls: "small ok" })}</li>`;
      }).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.REP.NoFactions")}</p>`}
        ${b({ action: "panel", icon: "fa-solid fa-handshake", label: L("AFTI.REP.OpenPanel"), cls: "afti-grow" })}`;
      element.querySelectorAll("li[data-key]").forEach(li => {
        li.querySelector("[data-afti-action=minus]").addEventListener("click", () => R.change(li.dataset.key, -5));
        li.querySelector("[data-afti-action=plus]").addEventListener("click", () => R.change(li.dataset.key, 5));
      });
      element.querySelector("[data-afti-action=panel]").addEventListener("click", () => RepApp.open());
    }
  });
});

// Los grupos se crean y se borran en la ventana de un GM: es él quien mueve su reputación.
Hooks.on("afti.core.partyCreated", (party, { first }) => { if (first) R.moveParty(party, { first }); });
Hooks.on("afti.core.partyDeleted", (party, { last }) => R.moveParty(party, { last }));
Hooks.on("afti.core.partiesChanged", onDataChange);

Hooks.on("chatMessage", (log, message) => handleCommand(message));

// Botón en la barra de ajustes (GM siempre; jugadores si pueden verla).
Hooks.on("renderSettings", (app, html) => {
  if (!game.user.isGM && !R.setting("playersSee")) return;
  const root = html instanceof HTMLElement ? html : html[0];
  const section = AFTI.core.utils.settingsSection(root);
  if (section.querySelector(".afti-rep-open")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-rep-open";
  btn.innerHTML = `<i class="fa-solid fa-handshake"></i> ${L("AFTI.REP.Title")}`;
  btn.addEventListener("click", () => RepApp.open());
  section.append(btn);
});

// Cabecera de la ficha de actor (GM): facción y reputación propia.
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!game.user.isGM || sheet.document?.documentName !== "Actor" || sheet.document.type === "character") return;
  controls.push({ icon: "fa-solid fa-handshake", label: "AFTI.REP.NpcRep", action: "aftiRepNpc", onClick: () => npcDialog(sheet.document) });
});

// Etiqueta del nivel en TalkTo, sobre el sprite de cada PNJ de la conversación.
Hooks.on("renderTalkOverlay", (app, element) => {
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!game.user.isGM && !R.setting("playersSee")) return;
  const viewer = game.user.isGM ? null : (AFTI.talkto?.myActor?.() ? fromUuidSync(AFTI.talkto.myActor()) : AFTI.core.utils.targetActor());
  for (const sprite of root?.querySelectorAll(".afti-talkto-sprite.npc") ?? []) repBadge(sprite, viewer);
});

function repBadge(sprite, viewer) {
  sprite.querySelector(".afti-rep-talk")?.remove();
  const npc = fromUuidSync(sprite.dataset.actor);
  if (!npc || !R.relevant(npc)) return;
  const value = R.get(npc, viewer);
  const { faction } = R.npcData(npc);
  const fKey = faction ? `faction:${faction}` : null;
  const badge = document.createElement("div");
  badge.className = "afti-rep-talk";
  badge.innerHTML = `${tierBadge(value)}${fKey && R.isVisible(fKey) ? `<span class="afti-rep-talk-faction">${AFTI.core.utils.escape(R.labelOf(fKey))}</span>` : ""}${game.user.isGM ? `<span class="afti-rep-talk-num">${value}</span>` : ""}`;
  sprite.append(badge);
}
