/**
 * Opciones que el GM prepara en una trampa, una placa o un objeto: saltarla, desarmarla, forzarla…
 * Cada una dice qué se tira, con qué dificultad (el jugador no la ve), si hacen falta herramientas y qué pasa si sale bien o mal.
 *
 *   { id, label, roll: "skill.ath" | "ability.str" | "tool.thief" | "", dc, tool: "" | "thief" | "*", toolName, need: "must" | "adv",
 *     result: "disarm" | "cross" | "use" | "none", success: [acciones], fail: "fire" | "fire5" | "none", lock, failure: [acciones] }
 */
import * as I from "./api.js";
import * as Z from "./zones.js";
import { who as whoMatches } from "./rules.js";

const { MODULE_ID } = I;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });
const isZone = doc => doc.documentName === "RegionBehavior";

/** Con qué empieza cada una al añadirla en el editor. */
export const PRESETS = {
  jump: { icon: "fa-solid fa-person-running", roll: "skill.ath", result: "cross", fail: "fire" },
  disarm: { icon: "fa-solid fa-screwdriver-wrench", roll: "skill.slt", tool: "thief", need: "must", result: "disarm", fail: "fire5" },
  study: { icon: "fa-solid fa-magnifying-glass", roll: "skill.inv", result: "none", fail: "none", lock: true },
  force: { icon: "fa-solid fa-hand-fist", roll: "ability.str", result: "use", fail: "none" },
  other: { icon: "fa-solid fa-hand-pointer", roll: "skill.slt", result: "none", fail: "none" }
};
export const RESULTS = { zone: ["disarm", "cross", "none"], tile: ["use", "disarm", "none"] };
export const FAILS = ["none", "fire", "fire5"];

export function create(preset = "other", zone = true) {
  const { icon, ...base } = PRESETS[preset] ?? PRESETS.other, results = RESULTS[zone ? "zone" : "tile"];
  return {
    id: foundry.utils.randomID(8), icon, label: preset === "other" ? "" : L(`AFTI.BINTERACT.Option.${preset}`), dc: 13, tool: "", toolName: "", need: "must", lock: false, success: [], failure: [],
    ...base, result: results.includes(base.result) ? base.result : results[0]
  };
}

/** Las opciones de una zona o de un objeto. */
export function optionsOf(doc) {
  const list = isZone(doc) ? (["trap", "plate"].includes(doc.system.kind) ? Z.parseActions(doc.system.options) : []) : I.dataOf(doc)?.options ?? [];
  return list.filter(o => o?.id);
}

/* ------------------------------------------------------------------ */
/*  Nombres y herramientas                                             */
/* ------------------------------------------------------------------ */

export const toolLabel = key => { try { return dnd5e.documents.Trait.keyLabel(key, { trait: "tool" }) || key; } catch { return key; } };
export const toolOf = o => (o.tool === "*" ? o.toolName?.trim() || "" : o.tool ? toolLabel(o.tool) : "");

export function rollLabel(roll) {
  const [kind, key] = String(roll ?? "").split(".");
  if (!key) return "";
  return kind === "tool" ? toolLabel(key) : L(CONFIG.DND5E[kind === "ability" ? "abilities" : "skills"]?.[key]?.label ?? key);
}

export const labelOf = o => o.label || rollLabel(o.roll) || L("AFTI.BINTERACT.Option.other");

/** ¿Lleva encima lo que pide la opción? */
export function hasTool(actor, o) {
  const name = toolOf(o).toLowerCase();
  if (!o.tool || !name) return true;
  return !!actor?.items.some(i => (o.tool !== "*" && i.type === "tool" && i.system.type?.baseItem === o.tool) || i.name.toLowerCase().includes(name));
}

const triedBy = (doc, id) => doc.getFlag(MODULE_ID, "tried")?.[id] ?? [];

/** Por qué no puede usarla, o "". */
function blocked(doc, o, actor) {
  if (o.tool && o.need === "must" && !hasTool(actor, o)) return L("AFTI.BINTERACT.Option.Need", { tool: toolOf(o) });
  return o.lock && triedBy(doc, o.id).includes(actor?.id) ? L("AFTI.BINTERACT.Option.Tried") : "";
}

/* ------------------------------------------------------------------ */
/*  Quién puede                                                        */
/* ------------------------------------------------------------------ */

/** ¿Está activa y la conoce ese actor? */
function offered(doc, actor) {
  if (!optionsOf(doc).length || !I.isDetected(doc, actor)) return false;
  return isZone(doc) ? !doc.disabled : !doc.hidden;
}

const sameLevel = (tokenDoc, doc) => {
  const levels = isZone(doc) ? [...(doc.parent.levels ?? [])] : [];
  return !levels.length || !tokenDoc.level || levels.includes(tokenDoc.level);
};

/** ¿Está al lado, o encima? */
export function near(tokenDoc, doc) {
  const range = isZone(doc) ? 1 : Number(I.dataOf(doc)?.range) || 1;
  return sameLevel(tokenDoc, doc) && I.distanceSquares(tokenDoc, doc) <= Math.max(range, Math.max(tokenDoc.width, tokenDoc.height) / 2) + 0.5;
}

/** Zonas con opciones que ese token conoce y tiene a mano. Con far, las que conoce, estén donde estén. */
export function zonesFor(tokenDoc, { far = false } = {}) {
  return Z.list(tokenDoc.parent).filter(b => offered(b, tokenDoc.actor) && sameLevel(tokenDoc, b) && (far || (near(tokenDoc, b) && I.inSight(tokenDoc, b))));
}

/* ------------------------------------------------------------------ */
/*  El jugador elige                                                   */
/* ------------------------------------------------------------------ */

/** Menú con lo que se puede hacer. base: lo que ya hace el objeto sin opciones ({icon, label, run}). */
export function openMenu(doc, tokenLike, { x, y, base = null } = {}) {
  const token = tokenLike?.document ?? tokenLike;
  if (!token?.actor) return ui.notifications.warn(L("AFTI.BINTERACT.SelectToken"));
  const close = near(token, doc);
  const items = optionsOf(doc).map(o => {
    const why = blocked(doc, o, token.actor), tool = toolOf(o);
    const note = why || [rollLabel(o.roll), tool ? (o.need === "adv" ? L("AFTI.BINTERACT.Option.Helps", { tool }) : tool) : ""].filter(Boolean).join(" · ");
    return { icon: o.icon ?? PRESETS.other.icon, label: labelOf(o), note: note === labelOf(o) ? "" : note, disabled: !close || !!why, run: () => attempt(doc, o, token) };
  });
  if (base) items.unshift({ ...base, disabled: !close });
  if (!Number.isFinite(x)) ({ x, y } = canvas.clientCoordinatesFromCanvas(I.centerOf(doc)));
  return AFTI.core.ui.menu({ title: I.labelOf(doc), note: close ? "" : L("AFTI.BINTERACT.Option.TooFar"), items, x, y });
}

async function rollFor(actor, o) {
  const [kind, key] = String(o.roll ?? "").split(".");
  if (!key) return null;
  const has = !!o.tool && hasTool(actor, o), config = has && o.need === "adv" ? { advantage: true } : {};
  const rolls = kind === "ability" ? await actor.rollAbilityCheck({ ...config, ability: key })
    : kind === "tool" ? await actor.rollToolCheck({ ...config, tool: key })
    : await actor.rollSkill({ ...config, skill: key, ...(has && o.tool !== "*" ? { tool: o.tool } : {}) });
  return rolls?.[0]?.total;
}

/** Tira y se lo pasa al GM, que decide. */
async function attempt(doc, o, token) {
  let roll = null;
  if (o.roll) {
    roll = await rollFor(token.actor, o);
    if (!Number.isFinite(roll)) return null;       // ha cerrado la ventana de la tirada
  }
  const res = await AFTI.core.askGM(`${MODULE_ID}.option`, { target: doc.uuid, option: o.id, token: token.uuid, roll, userId: game.user.id });
  if (!res?.ok && res?.reason) ui.notifications.warn(res.reason);
  return res;
}

/* ------------------------------------------------------------------ */
/*  El GM decide                                                       */
/* ------------------------------------------------------------------ */

const context = (doc, token, userId) => ({
  userId, token: token.uuid, actor: token.actor?.uuid, scene: token.parent.uuid, point: I.centerOf(doc), speaker: ChatMessage.getSpeaker({ token }), ...(isZone(doc) ? {} : { tile: doc.uuid })
});

export async function gmOption({ target, option, token: tokenUuid, roll = null, userId }) {
  const no = key => ({ ok: false, reason: L(`AFTI.BINTERACT.Err.${key}`) });
  const doc = await fromUuid(target), token = await fromUuid(tokenUuid), user = game.users.get(userId);
  const o = doc && optionsOf(doc).find(x => x.id === option);
  if (!o || !token?.actor || !offered(doc, token.actor)) return no("NotFound");
  if (user && !token.testUserPermission(user, "OWNER")) return no("NotYours");
  if (!near(token, doc)) return no("TooFar");
  const why = blocked(doc, o, token.actor);
  if (why) return { ok: false, reason: why };
  if (o.roll && !Number.isFinite(roll)) return no("NoRoll");

  const margin = o.roll ? roll - (Number(o.dc) || 0) : 0, success = margin >= 0, esc = AFTI.core.utils.escape;
  const ctx = context(doc, token, userId);
  await ChatMessage.create({ speaker: ctx.speaker, content: `<p><i class="${o.icon ?? PRESETS.other.icon}"></i> <strong>${esc(I.labelOf(doc))}</strong> · ${esc(labelOf(o))}: ${L(success ? "AFTI.BINTERACT.Success" : "AFTI.BINTERACT.Failure")}</p>` });
  if (success) {
    if (o.result === "disarm") await disarm(doc);
    if (o.result === "cross") await cross(doc, token);
    if (o.result === "use" && !isZone(doc)) await I.gmUse({ target, token: tokenUuid, userId, free: true });
    if (o.success?.length) AFTI.core.actions.run(o.success, ctx);          // sin esperar: pueden tardar o usar esta misma cola
  } else {
    if (o.lock) await doc.update({ [`flags.${MODULE_ID}.tried.${o.id}`]: [...new Set([...triedBy(doc, o.id), token.actor.id])] }, stamp());
    if (o.fail === "fire" || (o.fail === "fire5" && margin <= -5)) await fire(doc, token, userId);
    if (o.failure?.length) AFTI.core.actions.run(o.failure, ctx);
  }
  Hooks.callAll("afti.binteract.option", doc, token, { option: o, success, roll });
  return { ok: true, success };
}

/** Deja de ser un peligro: la zona se apaga; el objeto se usa ya sin tirada. */
export const disarm = doc => (isZone(doc) ? doc.update({ disabled: true }) : doc.update({ [`flags.${MODULE_ID}.disarmed`]: true, ...(I.dataOf(doc).type === "trap" ? { [`flags.${MODULE_ID}.used`]: true } : {}) }, stamp()));

/** Salta por culpa de ese token. */
async function fire(doc, token, userId) {
  if (isZone(doc)) {      // sin esperar: sus acciones pueden usar esta misma cola
    if (whoMatches(doc.system.who, token.actor)) Z.trigger(doc, token, { userId }).catch(err => { console.error("AFTI | B.Interact", err); ui.notifications.error(err.message); });
    return;
  }
  const d = I.dataOf(doc);
  if (d.onFail?.length) AFTI.core.actions.run(d.onFail, context(doc, token, userId));
  Hooks.callAll("afti.binteract.triggered", doc, token);
}

/** Al otro lado de la zona, en línea recta; null si hay una pared, otro token o se sale del mapa. */
function landing(doc, token) {
  const r = I.rectOf(doc), size = canvas.grid.size, w = token.width * size, h = token.height * size;
  const c = { x: token.x + w / 2, y: token.y + h / 2 };
  const dx = c.x < r.x ? 1 : c.x > r.x + r.width ? -1 : 0, dy = c.y < r.y ? 1 : c.y > r.y + r.height ? -1 : 0;
  if (!dx && !dy) return null;
  const at = token.getSnappedPosition({ x: dx > 0 ? r.x + r.width : dx < 0 ? r.x - w : token.x, y: dy > 0 ? r.y + r.height : dy < 0 ? r.y - h : token.y });
  const to = { x: at.x + w / 2, y: at.y + h / 2 };
  if (!canvas.dimensions.sceneRect.contains(to.x, to.y) || token.object?.checkCollision(to, { origin: c, type: "move", mode: "any" })) return null;
  const busy = token.parent.tokens.some(t => t !== token && !t.hidden && t.x < at.x + w - 1 && t.x + t.width * size > at.x + 1 && t.y < at.y + h - 1 && t.y + t.height * size > at.y + 1);
  return busy ? null : { x: at.x, y: at.y };
}

/** La cruza sin que salte: se le lleva al otro lado o, si no cabe, puede pasar por encima una vez. */
async function cross(doc, token) {
  await doc.update({ [`flags.${MODULE_ID}.passBy`]: [...new Set([...(doc.getFlag(MODULE_ID, "passBy") ?? []), token.id])] }, stamp());
  const to = token.parent === canvas.scene ? landing(doc, token) : null;
  const moved = to && await token.move({ ...to, action: CONFIG.Token.movement.actions.jump ? "jump" : "displace" }, stamp());
  if (!moved) return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token }), content: `<p>${L("AFTI.BINTERACT.Option.CanCross", { who: AFTI.core.utils.escape(token.name) })}</p>` });
  try { await token.object?.movementAnimationPromise; } catch { /* animación interrumpida */ }
  return landed(doc, token);
}

/** Ya ha pasado: la próxima vez le afecta como a cualquiera. */
export async function landed(doc, token) {
  const list = doc.getFlag(MODULE_ID, "passBy") ?? [];
  if (list.includes(token.id)) await doc.update({ [`flags.${MODULE_ID}.passBy`]: list.filter(id => id !== token.id) }, stamp());
}
export const isCrossing = (doc, token) => (doc.getFlag(MODULE_ID, "passBy") ?? []).includes(token.id);
