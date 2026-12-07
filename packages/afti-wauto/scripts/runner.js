import * as A from "./api.js";

const { MODULE_ID, stamp } = A;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const lastTime = new Map();     // escena -> último instante procesado
const moving = new Map();       // token id -> promesa del movimiento en curso
let chain = Promise.resolve();

/** ¿Hay un combate empezado en esa escena? */
function inCombat(scene) {
  return game.combats?.some(c => c.started && (!c.scene || c.scene.id === scene.id));
}

/** ¿Está el PNJ en una conversación de TalkTo? */
function inConversation(doc) {
  const s = AFTI.talkto?.state?.();
  if (!s || s.status !== "open") return false;
  const npcs = s.npcs?.map(n => n.actor) ?? (s.npc ? [s.npc] : []);
  return npcs.some(u => {
    if (u === doc.actor?.uuid || u === doc.uuid) return true;
    try { return fromUuidSync(u)?.id === doc.actorId; } catch { return false; }
  });
}

export function globallyPaused(scene = canvas.scene) {
  if (A.setting("paused")) return "global";
  if (scene && A.setting("pauseInCombat") && inCombat(scene)) return "combat";
  return null;
}

/** Motivo por el que la rutina de un token no corre ahora (o null). */
export function pauseReason(doc) {
  const r = A.routineOf(doc);
  if (!r?.enabled) return "disabled";
  if (r.paused) return r.pausedReason || "token";
  const g = globallyPaused(doc.parent);
  if (g) return g;
  if (inConversation(doc)) return "talk";
  if (game.combats.some(c => c.flags?.[A.MODULE_ID]?.auto && c.combatants.some(x => x.tokenId === doc.id))) return "combat";       // esperando a que tiren iniciativa
  if (A.runOf(doc).errand) return "errand";
  return null;
}

/** Escenas que se procesan: la activa y la que mira el GM. */
function scenes() {
  return [...new Set([game.scenes.active, canvas?.scene].filter(Boolean))];
}

/** Encola un paso del motor (nunca dos a la vez). */
export function schedule(options = {}) {
  chain = chain.then(() => run(options)).catch(err => console.error("AFTI | W.Auto", err));
  return chain;
}

async function run({ instant = false, only = null } = {}) {
  if (!game.user.isActiveGM) return;
  const T = game.time.worldTime;
  for (const scene of scenes()) {
    if (only && only !== scene.id) continue;
    const T0 = lastTime.get(scene.id);
    lastTime.set(scene.id, T);
    if (T0 === undefined) { await processScene(scene, T, T, { instant: true }); continue; }
    if (T0 === T && !instant) continue;
    const jump = instant || A.isJump(T - T0) || !A.setting("animate");
    await processScene(scene, T0, T, { instant: jump });
  }
}

/** Coloca todo en su estado actual sin animar (tras pausas, combates o al abrir la escena). */
export function sync(scene = null) {
  if (scene) lastTime.set(scene.id, game.time.worldTime);
  return schedule({ instant: true, only: scene?.id ?? null });
}

async function processScene(scene, T0, T1, { instant }) {
  if (globallyPaused(scene)) return;
  // Eventos de escena (puertas, luces, tiendas…): solo hacia delante.
  for (const { step } of A.crossed(A.eventsOf(scene), T0, T1)) {
    const actions = A.actionsOf(step);
    if (!actions.length) continue;
    try { await AFTI.core.actions.run(actions, { scene: scene.uuid, source: MODULE_ID }); }
    catch (err) { console.error("AFTI | W.Auto evento", err); }
  }
  const viewed = scene === canvas.scene;
  for (const doc of scene.tokens) {
    if (!A.hasRoutine(doc) || pauseReason(doc)) continue;
    const r = A.routineOf(doc);
    if (A.isTimer(r.current)) continue;       // de esas se ocupa timers.js
    // Pasos que han llegado a su hora.
    for (const { step } of A.crossed(r.steps, T0, T1)) {
      Hooks.callAll("afti.wauto.step", doc, step);
      if (step.do !== "action") continue;
      try { await AFTI.core.actions.run(A.actionsOf(step), { token: doc.uuid, actor: doc.actor?.uuid, scene: scene.uuid, source: MODULE_ID }); }
      catch (err) { console.error("AFTI | W.Auto acción", err); }
    }
    await applyState(doc, T0, T1, { instant: instant || !viewed || !doc.object });
  }
}

async function applyState(doc, T0, T1, { instant }) {
  const st = A.stateAt(doc, T1);
  if (!st) return;
  const update = {};
  if (st.hidden !== undefined && doc.hidden !== st.hidden) update.hidden = st.hidden;
  if (!foundry.utils.isEmpty(update)) await doc.update(update, stamp());
  if (!st.center) return;
  const here = A.centerOf(doc);
  if (Math.hypot(here.x - st.center.x, here.y - st.center.y) < 2) return;
  if (instant) {
    moving.delete(doc.id);
    const { x, y } = A.topLeft(doc, st.center);
    await doc.move({ x, y, action: "displace" }, { ...stamp(), animate: false });      // con update() lo pararían las paredes
    return;
  }
  if (moving.has(doc.id)) return;
  const path = A.pathBetween(doc, T0, T1).map(c => A.topLeft(doc, c));
  if (!path.length) return;
  // El recorrido lo ha dibujado el GM: las paredes y las puertas cerradas no lo cortan.
  const p = doc.move(path, { ...stamp(), autoRotate: false, showRuler: false, constrainOptions: { ignoreWalls: true, ignoreCost: true, ignoreTokens: true } })
    .catch(err => console.warn("AFTI | W.Auto movimiento", err))
    .finally(() => moving.delete(doc.id));
  moving.set(doc.id, p);
}

/* ------------------------------------------------------------------ */
/*  Pausas                                                             */
/* ------------------------------------------------------------------ */

export async function setPaused(doc, paused, reason = "token") {
  await doc.update({ [`flags.${MODULE_ID}.routine.paused`]: !!paused, [`flags.${MODULE_ID}.routine.pausedReason`]: paused ? reason : null }, stamp());
  if (!paused) sync(doc.parent);
}

/** El GM movió el token a mano (actualización sin afti.source): se pausa su rutina. */
export function onUpdateToken(doc, changes, options) {
  if (!game.user.isActiveGM) return;
  if (!("x" in changes || "y" in changes)) return;
  if (options?.afti?.source || moving.has(doc.id)) return;
  const r = A.routineOf(doc);
  if (!r?.enabled || r.paused || !r.steps.length) return;
  setPaused(doc, true, "manual");
  ui.notifications.info(L("AFTI.WAUTO.ManualPause", { name: doc.name }));
}

export function forget(sceneId) {
  lastTime.delete(sceneId);
}
