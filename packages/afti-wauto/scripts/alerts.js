/**
 * Interrupciones: lo que saca a un PNJ de su rutina. Se guardan con ella, en el token:
 *
 *   flags.afti-wauto.routine.alerts = [{ id, on, target, range, who, party, actors, during, do, routine, stay, roll, actions, once }]
 *   on: "spot" (ve a un personaje) · "trap" (salta una trampa o un mecanismo) · "door" (se abre una puerta) · "hurt" (recibe daño)
 *   do: "routine" (pasa a otra rutina) · "come" (acude, se queda un rato y vuelve) · "combat" · "talk" · "none" (solo las acciones)
 *
 * Ver a alguien lo comprueba el GM activo si mira la escena; si no, cada jugador con sus tokens, y se lo dice al GM.
 */
import * as A from "./api.js";
import { pauseReason, globallyPaused } from "./runner.js";
import { comeTo, switchTo } from "./timers.js";

const { MODULE_ID, stamp } = A;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
export const ON = ["spot", "trap", "door", "hurt"];
export const DO = ["routine", "come", "combat", "talk", "none"];
export const WHO = ["all", "party", "actors", "except"];
const COOL = 30000;             // lo mismo no vuelve a interrumpirle hasta pasados estos milisegundos
const cool = new Map();

export const createAlert = () => ({ id: foundry.utils.randomID(8), on: "spot", target: "", range: 12, who: "all", party: "", actors: [], during: "", do: "routine", routine: "@next", stay: 30, roll: "npc", actions: [], once: false });

/* ------------------------------------------------------------------ */
/*  Ver                                                                */
/* ------------------------------------------------------------------ */

const has = (actor, ...list) => list.some(s => actor?.statuses?.has(s));
const awake = t => !!t.actor && !t.document.hidden && !AFTI.core.utils.isDead(t.actor) && !has(t.actor, "unconscious", "sleeping", "blinded", "petrified");

/** ¿Ese PNJ ve a ese personaje? Cuentan la distancia, las paredes, la luz y si está escondido (B.Hide) o es invisible. */
export function sees(npc, pc, range = 0) {
  if (!awake(npc) || pc.document.hidden || !pc.actor || AFTI.core.utils.isDead(pc.actor) || has(pc.actor, "invisible")) return false;
  const squares = AFTI.core.utils.distance(npc, pc);
  if ((range && squares > range) || npc.checkCollision(pc.center, { origin: npc.center, type: "sight", mode: "any" })) return false;
  if (!AFTI.core.has("afti-bhide")) return true;
  if (squares > 1 && !AFTI.bhide.darkvisionOf(npc.actor) && AFTI.bhide.lightLevel(pc.center) === "dark") return false;
  return AFTI.bhide.canSee(npc, pc).visible;
}

/** ¿Le importa ese personaje? */
function cares(alert, actor) {
  if (!actor?.hasPlayerOwner) return false;
  if (alert.who === "party") return !alert.party || AFTI.core.parties.of(actor)?.id === alert.party;
  if (alert.who === "actors") return (alert.actors ?? []).includes(actor.id);
  if (alert.who === "except") return !(alert.actors ?? []).includes(actor.id);
  return true;
}

/** Interrupciones de ese tipo que le afectan ahora mismo. */
function alertsOf(doc, on) {
  const r = A.routineOf(doc);
  if (!r?.alerts.length || !r.enabled || (A.runOf(doc).errand && on !== "spot")) return [];
  const list = r.alerts.filter(a => a.on === on && !r.done.includes(a.id) && (!a.during || a.during === r.current.id) && !(a.do === "routine" && a.routine === r.current.id));
  return list.length && !["token", "manual", "talk"].includes(pauseReason(doc)) ? list : [];
}

const cooling = (doc, a) => (cool.get(`${doc.uuid}|${a.id}`) ?? 0) > Date.now();
const cooldown = (doc, a) => cool.set(`${doc.uuid}|${a.id}`, Date.now() + COOL);

/** Cada segundo: ¿alguno de los PNJ que vigilan ve a alguien? */
function watch() {
  if (!canvas?.ready || !game.ready || game.paused) return;
  const gm = game.users.activeGM;
  if (!gm || globallyPaused(canvas.scene)) return;
  const mine = game.user.isActiveGM;
  if (!mine && (game.user.isGM || gm.viewedScene === canvas.scene.id)) return;
  const pcs = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner && !t.isPreview && (mine || t.isOwner));
  if (!pcs.length) return;
  for (const npc of canvas.tokens.placeables) {
    if (npc.isPreview || npc.actor?.hasPlayerOwner) continue;
    for (const a of alertsOf(npc.document, "spot")) {
      if (cooling(npc.document, a)) continue;
      const seen = pcs.filter(t => cares(a, t.actor) && sees(npc, t, Number(a.range) || 0));
      if (!seen.length) continue;
      if (mine) { fire(npc.document, a, { tokens: seen.map(t => t.document) }); continue; }
      cooldown(npc.document, a);
      AFTI.core.askGM(`${MODULE_ID}.spotted`, { npc: npc.document.uuid, alert: a.id, tokens: seen.map(t => t.document.uuid) }).catch(() => {});
    }
  }
}

/** Un jugador dice que un PNJ le ha visto, en una escena que el GM no tiene delante. */
async function gmSpotted({ npc, alert, tokens = [] }, { user } = {}) {
  const doc = await fromUuid(npc), a = doc && alertsOf(doc, "spot").find(x => x.id === alert);
  const docs = (await Promise.all(tokens.map(u => fromUuid(u)))).filter(t => t?.parent === doc?.parent && cares(a ?? {}, t?.actor) && (!user || t.testUserPermission(user, "OWNER")));
  if (!a || !docs.length || globallyPaused(doc.parent) || cooling(doc, a)) return { ok: false };
  fire(doc, a, { tokens: docs });       // sin esperar: puede abrir una conversación o un combate
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Lo que pasa                                                        */
/* ------------------------------------------------------------------ */

/** Interrumpe a ese PNJ (GM activo). tokens: a quién ha visto o quién lo ha provocado; point: dónde ha sido. */
export async function fire(doc, alert, { tokens = [], point = null } = {}) {
  if (cooling(doc, alert)) return;
  cooldown(doc, alert);
  const first = tokens[0] ?? null;
  point ??= first ? A.centerOf(first) : A.centerOf(doc);
  if (alert.once) await doc.update({ [`flags.${MODULE_ID}.routine.done`]: [...new Set([...(A.routineOf(doc)?.done ?? []), alert.id])] }, stamp());
  AFTI.core.broadcast(`${MODULE_ID}.mark`, { token: doc.uuid, halt: ["combat", "talk"].includes(alert.do) ? tokens.map(t => t.uuid) : [] });
  ui.notifications.info(L(`AFTI.WAUTO.Alert.Told.${alert.on}`, { name: doc.name, who: tokens.map(t => t.name).join(", ") }));
  Hooks.callAll("afti.wauto.alert", doc, alert, { tokens, point });
  try {
    if (alert.do === "routine" && !(await switchTo(doc, alert.routine, { point }))) ui.notifications.warn(L("AFTI.WAUTO.Err.NoRoutine", { name: doc.name }));
    if (alert.do === "come") await comeTo(doc, point, { stay: alert.stay });
    if (alert.do === "talk") await talk(doc, tokens);
    if (alert.do === "combat") await startCombat(doc.parent, { npcs: [doc], pcs: tokens, roll: alert.roll });
  } catch (err) { console.error("AFTI | W.Auto", err); ui.notifications.warn(err.message); }
  const actions = A.actionsOf(alert);
  if (!actions.length) return;
  const user = game.users.find(u => !u.isGM && u.active && first?.actor?.testUserPermission(u, "OWNER"));
  return AFTI.core.actions.run(actions, { source: MODULE_ID, scene: doc.parent.uuid, point, token: (first ?? doc).uuid, actor: (first ?? doc).actor?.uuid, npc: doc.uuid, userId: user?.id });
}

/** Avisa a los PNJ de la escena a los que les importa algo que ha pasado en un punto. */
function happened(on, scene, { uuid, point, token = null }) {
  if (!scene || globallyPaused(scene)) return;
  const size = scene.grid.size;
  for (const doc of scene.tokens) {
    if (doc === token || !doc.actor || AFTI.core.utils.isDead(doc.actor)) continue;
    const c = A.centerOf(doc);
    for (const a of alertsOf(doc, on)) {
      if ((a.target && a.target !== uuid) || (Number(a.range) && Math.hypot(c.x - point.x, c.y - point.y) / size > Number(a.range) + 0.5)) continue;
      fire(doc, a, { tokens: token ? [token] : [], point });
    }
  }
}

/** Conversación de TalkTo entre ese PNJ y esos personajes. */
export async function talk(doc, tokens = []) {
  if (!AFTI.core.has("afti-talkto")) throw new Error(L("AFTI.WAUTO.Err.NoTalk"));
  const actors = tokens.map(t => t.actor).filter(a => a?.hasPlayerOwner);
  return AFTI.talkto.start(doc.actor, { actors });
}

/* ------------------------------------------------------------------ */
/*  Combate                                                            */
/* ------------------------------------------------------------------ */

/**
 * Empieza un combate en esa escena. A los que se le dan se suman los que se ven entre ellos: los compañeros del PNJ que ven a
 * algún personaje, y los personajes a los que ven.
 * @param {"npc"|"all"} roll   npc: tiran los PNJ, y empieza cuando hayan tirado los jugadores · all: se tira por todos y empieza ya
 * @param {"visible"|"scene"} who
 */
export async function startCombat(scene, { npcs = [], pcs = [], roll = "npc", who = "visible" } = {}) {
  const fighters = new Set([...npcs, ...pcs]);
  const objects = scene === canvas.scene ? canvas.tokens.placeables.filter(t => t.actor && !t.isPreview && !t.document.hidden && !AFTI.core.utils.isDead(t.actor)) : [];
  const heroes = objects.filter(t => t.actor.hasPlayerOwner), foes = objects.filter(t => !t.actor.hasPlayerOwner && t.document.disposition !== CONST.TOKEN_DISPOSITIONS.FRIENDLY);
  if (who === "scene") for (const t of [...heroes, ...foes.filter(t => t.document.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE)]) fighters.add(t.document);
  else {
    // Quien lo empieza ve a unos; sus compañeros que los ven se unen, y con ellos los demás a los que vean.
    const side = npcs.length ? foes.filter(t => npcs.some(n => n.disposition === t.document.disposition)) : foes.filter(t => t.document.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE);
    for (let round = 0; round < 3; round++) {
      const before = fighters.size;
      for (const n of side) if (!fighters.has(n.document) && heroes.some(h => fighters.has(h.document) && sees(n, h))) fighters.add(n.document);
      for (const h of heroes) if (!fighters.has(h.document) && objects.some(n => !n.actor.hasPlayerOwner && fighters.has(n.document) && sees(n, h))) fighters.add(h.document);
      if (fighters.size === before) break;
    }
  }
  const list = [...fighters].filter(t => t?.actor);
  if (!list.some(t => t.actor.hasPlayerOwner) || !list.some(t => !t.actor.hasPlayerOwner)) throw new Error(L("AFTI.WAUTO.Err.NoFight"));
  let combat = game.combats.find(c => c.scene === scene) ?? await Combat.implementation.create({ scene: scene.id });
  if (!combat.active) await combat.activate();
  const add = list.filter(t => !combat.combatants.some(c => c.tokenId === t.id));
  if (add.length) await combat.createEmbeddedDocuments("Combatant", add.map(t => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId, hidden: t.hidden })));
  if (roll === "all") {
    await combat.rollAll();
    if (!combat.started) await combat.startCombat();
    return combat;
  }
  await combat.rollNPC();
  if (combat.started) return combat;
  await combat.setFlag(MODULE_ID, "auto", true);
  AFTI.core.broadcast(`${MODULE_ID}.initiative`, { actors: combat.combatants.filter(c => c.initiative === null).map(c => c.actorId) });
  return combat;
}

/** Cuando ya han tirado todos, empieza. */
async function maybeStart(combatant) {
  const c = combatant.parent;
  if (!game.user.isActiveGM || !c?.getFlag(MODULE_ID, "auto") || c.started || c.combatants.some(x => x.initiative === null)) return;
  await c.unsetFlag(MODULE_ID, "auto");
  if (!c.started) await c.startCombat();
}

/* ------------------------------------------------------------------ */

export function initAlerts() {
  AFTI.core.registerQuery(`${MODULE_ID}.spotted`, (data, ctx) => gmSpotted(data, ctx));
  // Un «!» sobre quien se ha dado cuenta, y el personaje al que paran se queda donde está.
  AFTI.core.on(`${MODULE_ID}.mark`, ({ token, halt = [] }) => {
    const t = fromUuidSync(token)?.object;
    if (t?.visible) canvas.interface.createScrollingText(t.center, "!", { anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP, distance: t.h, duration: 1600, fontSize: 64, fill: 0xffd84d, stroke: 0x000000, strokeThickness: 6, jitter: 0 });
    for (const u of halt) { const d = fromUuidSync(u); if (d?.isOwner) d.stopMovement?.(); }
  });
  AFTI.core.on(`${MODULE_ID}.initiative`, ({ actors = [] }) => {
    if (!game.user.isGM && actors.some(id => game.actors.get(id)?.isOwner)) ui.notifications.info(L("AFTI.WAUTO.RollInitiative"), { permanent: false });
  });
  Hooks.on("updateCombatant", (c, changes) => { if ("initiative" in changes) maybeStart(c); });

  const gm = fn => (...args) => { if (game.user.isActiveGM) fn(...args); };
  const tokenOf = t => t?.document ?? t ?? null;
  const placeOf = doc => (doc.documentName === "RegionBehavior" ? { scene: doc.parent.parent, uuid: doc.uuid } : { scene: doc.parent, uuid: doc.uuid });
  const trap = (doc, token) => { const { scene, uuid } = placeOf(doc); happened("trap", scene, { uuid, token: tokenOf(token), point: AFTI.binteract.centerOf(doc) }); };
  Hooks.on("afti.binteract.triggered", gm((doc, token) => { if (doc.system?.kind !== "pass") trap(doc, token); }));
  Hooks.on("afti.binteract.used", gm((tile, token, { success }) => { if (!success && AFTI.binteract.dataOf(tile)?.type !== "trap") trap(tile, token); }));
  Hooks.on("updateWall", gm((wall, changes, options) => {
    if (changes.ds !== CONST.WALL_DOOR_STATES.OPEN || options.afti?.source === MODULE_ID) return;       // las que abren ellos al pasar no cuentan
    const [x0, y0, x1, y1] = wall.c;
    happened("door", wall.parent, { uuid: wall.uuid, point: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } });
  }));
  Hooks.on("dnd5e.damageActor", gm(actor => {
    for (const doc of actor.getDependentTokens?.({ linked: false }) ?? actor.getActiveTokens(false, true)) {
      if (AFTI.core.utils.isDead(actor)) continue;
      const target = game.combat?.combatant?.token;       // quien ataca, si hay combate
      for (const a of alertsOf(doc, "hurt")) fire(doc, a, { tokens: target?.actor?.hasPlayerOwner ? [target] : [] });
    }
  }));
  setInterval(watch, 1000);
}
