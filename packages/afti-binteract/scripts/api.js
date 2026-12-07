export const MODULE_ID = "afti-binteract";
export const TYPES = ["examine", "container", "lever", "trap", "hideSpot"];
export const ICONS = {
  examine: "fa-solid fa-magnifying-glass", container: "fa-solid fa-box-open", lever: "fa-solid fa-toggle-on",
  trap: "fa-solid fa-triangle-exclamation", hideSpot: "fa-solid fa-user-ninja",
  plate: "fa-solid fa-shoe-prints", zone: "fa-solid fa-vector-square", pass: "fa-solid fa-person-walking-arrow-right", door: "fa-solid fa-door-open"
};
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

export function defaults() {
  return {
    type: "examine", label: "", range: 1, check: null, detect: null, text: "",
    onSuccess: [], onFail: [], once: false, used: false, hideBonus: 3, state: "up", detectedBy: []
  };
}

/** Datos de un tile interactivo, o null. */
export function dataOf(doc) {
  const f = doc?.flags?.[MODULE_ID];
  if (!f?.type) return null;
  return { ...defaults(), ...f };
}

/* ------------------------------------------------------------------ */
/*  Geometría                                                          */
/* ------------------------------------------------------------------ */

export const tileCenter = tile => AFTI.core.utils.tileRect(tile).center;

/** Distancia en casillas desde el borde del tile al centro del token. */
export function distanceSquares(tokenDoc, tileDoc) {
  const gs = canvas.grid.size;
  const t = tokenDoc.object?.center ?? { x: tokenDoc.x + tokenDoc.width * gs / 2, y: tokenDoc.y + tokenDoc.height * gs / 2 };
  const r = AFTI.core.utils.tileRect(tileDoc);
  const dx = Math.max(r.x - t.x, 0, t.x - (r.x + r.width));
  const dy = Math.max(r.y - t.y, 0, t.y - (r.y + r.height));
  return Math.hypot(dx, dy) / gs;
}

/** Tiles interactivos al alcance de un token (los más cercanos primero). Con extra, también los que están esas casillas más lejos. */
export function inRange(tokenDoc, extra = 0) {
  const scene = tokenDoc.parent;
  return scene.tiles.filter(t => {
    const d = dataOf(t);
    if (!d) return false;
    if (d.detect && !isDetected(t, tokenDoc.actor)) return false;   // secretos no detectados: no se ven
    return distanceSquares(tokenDoc, t) <= (Number(d.range) || 1) + 0.5 + extra;
  }).sort((a, b) => distanceSquares(tokenDoc, a) - distanceSquares(tokenDoc, b));
}

/* ------------------------------------------------------------------ */
/*  Detección pasiva (tiles y comportamientos de trampa)               */
/* ------------------------------------------------------------------ */

export function detectedList(doc) {
  if (doc.documentName === "RegionBehavior") return doc.getFlag(MODULE_ID, "detectedBy") ?? [];
  return dataOf(doc)?.detectedBy ?? [];
}

export function detectDC(doc) {
  if (doc.documentName === "RegionBehavior") return Number(doc.system.detectDC) || null;
  const d = dataOf(doc);
  return d?.detect ? Number(d.detect.passive) || null : null;
}

export function isDetected(doc, actor) {
  if (!detectDC(doc)) return true;
  if (!actor) return false;
  return detectedList(doc).includes(actor.id);
}

/** GM: apunta qué actores han descubierto el objeto. */
export async function markDetected(doc, actors) {
  const before = detectedList(doc);
  const list = [...new Set([...before, ...actors.map(a => a.id)])];
  if (list.length === before.length) return;
  await doc.update({ [`flags.${MODULE_ID}.detectedBy`]: list }, stamp());
  for (const a of actors) if (!before.includes(a.id)) Hooks.callAll("afti.binteract.detected", doc, a);
}

export function labelOf(doc) {
  if (doc.documentName === "RegionBehavior") return doc.system.label || doc.name || doc.parent?.name || L(`AFTI.BINTERACT.Type.${doc.system.kind ?? "trap"}`);
  const d = dataOf(doc);
  return d?.label || L(`AFTI.BINTERACT.Type.${d?.type ?? "examine"}`);
}

/* ------------------------------------------------------------------ */
/*  Uso (GM activo)                                                    */
/* ------------------------------------------------------------------ */

async function showText(text, userIds, title) {
  if (!text) return;
  if (/^[A-Za-z]+\.[A-Za-z0-9]{16}/.test(text) || text.startsWith("Compendium.")) {
    try { return await AFTI.core.actions.run({ type: "journal", target: text, value: userIds }); } catch (e) { /* texto libre */ }
  }
  const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { secrets: false });
  AFTI.core.broadcast("afti-core.showText", { title, html, users: userIds });
}

/**
 * Usa un objeto interactivo. Lo valida y ejecuta el GM activo.
 * @param {{target:string, token:string, roll?:number, userId:string}} data
 */
export async function gmUse({ target, token, roll = null, userId }) {
  const tile = await fromUuid(target);
  const tokenDoc = await fromUuid(token);
  const d = dataOf(tile);
  if (!tile || !tokenDoc || !d) return { ok: false, reason: L("AFTI.BINTERACT.Err.NotFound") };
  const user = game.users.get(userId);
  if (user && !tokenDoc.testUserPermission(user, "OWNER")) return { ok: false, reason: L("AFTI.BINTERACT.Err.NotYours") };
  if (distanceSquares(tokenDoc, tile) > (Number(d.range) || 1) + 0.5) return { ok: false, reason: L("AFTI.BINTERACT.Err.TooFar") };
  if (d.detect && !isDetected(tile, tokenDoc.actor)) return { ok: false, reason: L("AFTI.BINTERACT.Err.NotFound") };
  if (d.once && d.used) {
    await showText(L("AFTI.BINTERACT.AlreadyUsed"), [userId], labelOf(tile));
    return { ok: true, used: true };
  }
  const label = labelOf(tile);
  const context = {
    userId, actor: tokenDoc.actor?.uuid, token: tokenDoc.uuid, tile: tile.uuid, scene: tile.parent.uuid, point: tileCenter(tile),
    speaker: ChatMessage.getSpeaker({ token: tokenDoc })
  };
  let success = true;
  if (d.check?.skill && Number.isFinite(Number(d.check.dc))) {
    if (!Number.isFinite(roll)) return { ok: false, needRoll: true, skill: d.check.skill, dc: d.check.dc };
    success = roll >= Number(d.check.dc);
  }
  const update = {};
  if (d.type === "lever") update[`flags.${MODULE_ID}.state`] = d.state === "down" ? "up" : "down";
  if (success && d.once) update[`flags.${MODULE_ID}.used`] = true;
  if (d.type === "trap" && success) update[`flags.${MODULE_ID}.used`] = true;     // desactivada
  if (!foundry.utils.isEmpty(update)) await tile.update(update, stamp());

  const who = tokenDoc.name;
  ChatMessage.create({
    speaker: context.speaker,
    content: `<p><i class="${ICONS[d.type]}"></i> ${L(`AFTI.BINTERACT.Used.${d.type}`, { who, label })}
      ${d.check?.skill ? ` · ${L(success ? "AFTI.BINTERACT.Success" : "AFTI.BINTERACT.Failure")} (${roll} / ${d.check.dc})` : ""}</p>`
  });
  if (success) {
    if (d.text) await showText(d.text, [userId], label);
    if (d.onSuccess?.length) AFTI.core.actions.run(d.onSuccess, context);          // sin esperar: pueden tardar o usar esta misma cola
    if (d.type === "container" && AFTI.core.has("afti-loot")) AFTI.core.broadcast(`${MODULE_ID}.openLoot`, { target: tile.uuid, users: [userId] });
  } else {
    if (d.onFail?.length) AFTI.core.actions.run(d.onFail, context);
    if (d.type === "trap") Hooks.callAll("afti.binteract.triggered", tile, tokenDoc);
    if (!d.onFail?.length) await showText(L("AFTI.BINTERACT.NothingHappens"), [userId], label);
  }
  Hooks.callAll("afti.binteract.used", tile, tokenDoc, { success, roll });
  return { ok: true, success };
}

/** Restablece un objeto: sin usar, palanca arriba, detecciones olvidadas. */
export async function reset(doc) {
  doc = typeof doc === "string" ? await fromUuid(doc) : (doc.document ?? doc);
  if (doc.documentName === "RegionBehavior") return doc.update({ disabled: false, [`flags.${MODULE_ID}.detectedBy`]: [] });
  return doc.update({ [`flags.${MODULE_ID}.used`]: false, [`flags.${MODULE_ID}.state`]: "up", [`flags.${MODULE_ID}.detectedBy`]: [] }, stamp());
}
