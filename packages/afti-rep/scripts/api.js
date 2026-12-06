export const MODULE_ID = "afti-rep";
export const TIER_IDS = ["hostile", "wary", "neutral", "friendly", "ally"];
export const DEFAULT_TIERS = {
  hostile: { max: -50, label: "" }, wary: { max: -10, label: "" }, neutral: { max: 9, label: "" },
  friendly: { max: 49, label: "" }, ally: { max: 100, label: "" }
};
export const DEFAULT_PRICES = { hostile: null, wary: 1.25, neutral: 1, friendly: 0.9, ally: 0.8 };
export const MIN = -100;
export const MAX = 100;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export const setting = key => game.settings.get(MODULE_ID, key);
export const clamp = v => Math.max(MIN, Math.min(MAX, Math.round(Number(v) || 0)));

/* ------------------------------------------------------------------ */
/*  Facciones y PNJ                                                    */
/* ------------------------------------------------------------------ */

export function factions() {
  return (setting("factions") ?? []).filter(f => f?.id);
}

export function slugify(name) {
  return String(name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || foundry.utils.randomID(8);
}

export function findFaction(str) {
  if (!str) return null;
  const s = String(str).trim().toLowerCase().replace(/^faction:/, "");
  return factions().find(f => f.id === s) ?? factions().find(f => f.name?.toLowerCase() === s)
    ?? factions().find(f => slugify(f.name) === slugify(s)) ?? null;
}

/** Datos de reputación de un PNJ: {faction, personal}. */
export function npcData(actor) {
  const f = actor?.flags?.[MODULE_ID] ?? {};
  return { faction: f.faction || null, personal: !!f.personal };
}

/** Clave de almacenamiento: "faction:<id>" o "npc:<actorId>". */
export function keyOf(target) {
  if (!target) return null;
  if (target.documentName === "Token") target = target.actor;
  if (target.documentName === "Actor") return `npc:${target.id}`;
  if (typeof target !== "string") return null;
  const s = target.trim();
  if (/^(faction|npc):/.test(s)) return s;
  const f = findFaction(s);
  if (f) return `faction:${f.id}`;
  if (s.includes(".")) {
    try {
      const doc = fromUuidSync(s);
      if (doc) return keyOf(doc);
    } catch { /* no es un uuid */ }
  }
  const a = game.actors.get(s) ?? game.actors.find(x => x.name.toLowerCase() === s.toLowerCase());
  return a ? `npc:${a.id}` : null;
}

/** Nombre visible de una clave. */
export function labelOf(key) {
  if (key?.startsWith("faction:")) return factions().find(f => f.id === key.slice(8))?.name ?? key.slice(8);
  if (key?.startsWith("npc:")) return game.actors.get(key.slice(4))?.name ?? key.slice(4);
  return key ?? "?";
}

export function imgOf(key) {
  if (key?.startsWith("faction:")) return factions().find(f => f.id === key.slice(8))?.img || "icons/svg/village.svg";
  if (key?.startsWith("npc:")) return game.actors.get(key.slice(4))?.img || "icons/svg/mystery-man.svg";
  return "icons/svg/mystery-man.svg";
}

/** ¿Pueden verla los jugadores? (facciones ocultas no) */
export function isVisible(key) {
  if (game.user.isGM) return true;
  if (!setting("playersSee")) return false;
  if (key?.startsWith("faction:")) return !factions().find(f => f.id === key.slice(8))?.hidden;
  return true;
}

/* ------------------------------------------------------------------ */
/*  Valores y niveles                                                  */
/* ------------------------------------------------------------------ */

export function standings() {
  return setting("standings") ?? {};
}

export function entry(key) {
  const e = standings()[key] ?? {};
  return { party: Number(e.party) || 0, parties: { ...(e.parties ?? {}) }, actors: { ...(e.actors ?? {}) }, log: [...(e.log ?? [])] };
}

/* Cada grupo lleva su reputación (parties[id]). Sin grupos creados se usa «party», la de siempre. */
const P = () => AFTI.core.parties;

/** Grupo que cuenta: el pedido, el del personaje o el de este usuario (el GM: el que está en juego). null = no hay grupos. */
export function partyFor({ actorId = null, party = null } = {}) {
  if (!P().list().length) return null;
  if (party) return P().get(party.id ?? party);
  return actorId ? P().of(actorId) : P().mine();
}

/** Valor del grupo. Un personaje que no está en ningún grupo no tiene reputación de grupo. */
export function partyValue(key, opts = {}) {
  const e = entry(key);
  if (!P().list().length) return e.party;
  const p = partyFor(opts);
  return p ? Number(e.parties[p.id]) || 0 : 0;
}

/** Valor propio de un personaje, sin el grupo. */
export const ownValue = (key, actorId) => Number(entry(key).actors[actorId]) || 0;

/** Al crear el primer grupo hereda lo que ya tenían; al borrar el último, vuelve a ser la de todos. */
export async function moveParty(party, { first = false, last = false } = {}) {
  const all = foundry.utils.deepClone(standings());
  for (const e of Object.values(all)) {
    e.parties ??= {};
    if (first) { e.parties[party.id] = Number(e.party) || 0; e.party = 0; }
    else if (last) e.party = Number(e.parties[party.id]) || 0;
    if (!first) delete e.parties[party.id];
  }
  await game.settings.set(MODULE_ID, "standings", all);
}

export function actorIdOf(actor) {
  if (!actor) return null;
  if (typeof actor === "string") {
    if (actor.includes(".")) {
      try { return fromUuidSync(actor)?.id ?? null; } catch { return null; }
    }
    return game.actors.get(actor)?.id ?? game.actors.getName(actor)?.id ?? null;
  }
  return actor.id ?? null;
}

/**
 * Valor guardado de una clave según el ámbito (sin sumar facción + PNJ).
 * @param {{party?:string, part?:"all"|"party"|"own"}} [opts]  part: todo lo que cuenta, solo la del grupo o solo la propia
 */
export function entryValue(key, actorId = null, { party = null, part = "all" } = {}) {
  const scope = setting("scope");
  if (part === "own") return scope === "party" ? 0 : ownValue(key, actorId);
  if (scope === "party") return partyValue(key, { actorId, party });
  if (scope === "actor") {
    if (actorId && part === "all") return ownValue(key, actorId);
    const p = partyFor({ actorId, party });
    const members = p ? P().members(p) : AFTI.core.utils.party();
    if (!members.length) return 0;
    return Math.round(members.reduce((s, a) => s + ownValue(key, a.id), 0) / members.length);
  }
  return partyValue(key, { actorId, party }) + (actorId && part === "all" ? ownValue(key, actorId) : 0);
}

/**
 * Reputación efectiva con una facción o un PNJ (para el grupo o un personaje).
 * Un PNJ suma la de su facción y, si es «personal» (o no tiene facción), la suya propia.
 */
export function get(target, actor = null, opts = {}) {
  const key = keyOf(target);
  if (!key) return 0;
  const actorId = actorIdOf(actor);
  if (key.startsWith("npc:")) {
    // Con el documento a mano se leen sus datos (sirve también para tokens no vinculados).
    const doc = target?.documentName === "Token" ? target.actor : target?.documentName === "Actor" ? target : null;
    const { faction, personal } = npcData(doc ?? game.actors.get(key.slice(4)));
    let v = 0;
    if (faction && findFaction(faction)) v += entryValue(`faction:${faction}`, actorId, opts);
    if (!faction || personal) v += entryValue(key, actorId, opts);
    return clamp(v);
  }
  return clamp(entryValue(key, actorId, opts));
}

export function tiers() {
  const t = foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_TIERS), setting("tiers") ?? {}, { inplace: false });
  t.ally.max = MAX;
  return t;
}

/** Nivel de un valor: hostile, wary, neutral, friendly o ally. */
export function tier(value) {
  const t = tiers();
  const v = clamp(value);
  for (const id of TIER_IDS) if (v <= Number(t[id].max)) return id;
  return "ally";
}

export function tierLabel(id) {
  return tiers()[id]?.label || L(`AFTI.REP.Tier.${id}`);
}

export function prices() {
  const p = { ...DEFAULT_PRICES, ...(setting("priceByTier") ?? {}) };
  for (const id of TIER_IDS) if (p[id] !== null && !Number.isFinite(Number(p[id]))) p[id] = DEFAULT_PRICES[id];
  return p;
}

/** Multiplicador de precio del PNJ para el comprador. null = no vende. */
export function priceModifier(npc, actor = null) {
  if (!keyOf(npc)) return 1;
  const p = prices()[tier(get(npc, actor))];
  return p === null ? null : Number(p);
}

/** ¿Tiene este PNJ algo de reputación que mostrar? */
export function relevant(actor) {
  if (!actor) return false;
  const { faction, personal } = npcData(actor);
  return !!(faction && findFaction(faction)) || personal || !!standings()[`npc:${actor.id}`];
}

/* ------------------------------------------------------------------ */
/*  Cambios (GM)                                                       */
/* ------------------------------------------------------------------ */

/**
 * Cambia la reputación. Solo el GM.
 * Sin actor: el valor del grupo (en ámbito «actor», a cada miembro). party: qué grupo; por defecto, el que está en juego.
 */
export async function change(target, delta, { reason = "", actor = null, party = null, silent = false } = {}) {
  if (!game.user.isGM) throw new Error(L("AFTI.REP.Err.GMOnly"));
  const key = keyOf(target);
  if (!key) throw new Error(L("AFTI.REP.Err.Unknown", { target: String(target) }));
  delta = Math.round(Number(delta) || 0);
  if (!delta) return { key, value: get(key, actor, { party }), delta: 0 };
  return AFTI.core.gmQueue(async () => {
    const scope = setting("scope");
    const actorId = actorIdOf(actor);
    const group = partyFor({ actorId, party });
    const targets = scope === "party" ? [null]
      : actorId ? [actorId]
      : scope === "actor" ? (group ? P().members(group) : AFTI.core.utils.party()).map(a => a.id) : [null];
    if (targets.includes(null) && !group && P().list().length) throw new Error(L("AFTI.REP.Err.NoParty", { name: game.actors.get(actorId)?.name ?? "?" }));
    const all = foundry.utils.deepClone(standings());
    const e = all[key] ??= { party: 0, actors: {}, log: [] };
    e.actors ??= {};
    e.parties ??= {};
    e.log ??= [];
    const opts = { party: group?.id ?? null };
    const beforeValue = get(key, actorId, opts);
    const beforeTier = tier(beforeValue);
    for (const id of targets) {
      if (id === null && group) e.parties[group.id] = clamp((Number(e.parties[group.id]) || 0) + delta);
      else if (id === null) e.party = clamp((Number(e.party) || 0) + delta);
      else e.actors[id] = clamp((Number(e.actors[id]) || 0) + delta);
    }
    e.log = [...e.log, { delta, reason: String(reason ?? ""), time: game.time.worldTime, actor: actorId, party: group?.id ?? null, real: Date.now() }].slice(-100);
    await game.settings.set(MODULE_ID, "standings", all);
    const value = get(key, actorId, opts);
    const now = tier(value);
    const payload = { key, value, from: beforeValue, delta, actor: actorId, party: group?.id ?? null, tier: now, previous: beforeTier, silent };
    AFTI.core.broadcast(`${MODULE_ID}.changed`, payload);
    if (!silent) announce(payload, reason);
    return payload;
  });
}

/** Pone un valor exacto (GM). */
export async function set(target, value, { reason = "", actor = null, party = null } = {}) {
  const key = keyOf(target);
  const actorId = actorIdOf(actor);
  const current = setting("scope") !== "party" && actorId ? ownValue(key, actorId) : entryValue(key, null, { party });
  return change(key, clamp(value) - current, { reason, actor, party });
}

/** ¿Le toca este cambio a ese usuario? El de un personaje, a su dueño; el de un grupo, a quien juega en él. */
export function concerns({ actor, party }, user = game.user) {
  if (user.isGM) return true;
  if (actor) return !!game.actors.get(actor)?.testUserPermission(user, "OWNER");
  return !party || P().members(party).some(a => a.testUserPermission(user, "OWNER"));
}

function announce({ key, value, delta, actor, party, tier: now, previous }, reason) {
  const esc = AFTI.core.utils.escape;
  const visible = setting("playersSee") && !(key.startsWith("faction:") && factions().find(f => f.id === key.slice(8))?.hidden);
  const who = actor ? ` (${esc(game.actors.get(actor)?.name ?? "?")})` : party && P().many() ? ` (${esc(P().get(party)?.name ?? "?")})` : "";
  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  const tierHtml = `<span class="afti-rep-tier tier-${now}">${esc(tierLabel(now))}</span>`;
  const content = `<div class="afti-rep-msg"><i class="fa-solid fa-handshake"></i> ${L("AFTI.REP.Msg.changed", {
    target: `<strong>${esc(labelOf(key))}</strong>${who}`, delta: sign, value, tier: tierHtml
  })}${now !== previous ? `<br><strong>${L("AFTI.REP.Msg.tierChanged", { tier: esc(tierLabel(now)) })}</strong>` : ""}${reason ? `<br><em>${esc(reason)}</em>` : ""}</div>`;
  const msg = { content, speaker: { alias: L("AFTI.REP.Title") } };
  if (!visible) msg.whisper = AFTI.core.utils.gmIds();
  else if (party && P().many()) msg.whisper = game.users.filter(u => u.isGM || concerns({ party }, u)).map(u => u.id);      // los demás grupos no se enteran
  ChatMessage.create(msg);
}

/* ------------------------------------------------------------------ */
/*  Gestión de facciones (GM)                                          */
/* ------------------------------------------------------------------ */

export async function saveFaction({ id, name, img = "", hidden = false }) {
  const list = foundry.utils.deepClone(factions());
  name = String(name ?? "").trim();
  if (!name) throw new Error(L("AFTI.REP.Err.NoName"));
  if (!id) {
    id = slugify(name);
    while (list.some(f => f.id === id)) id = `${slugify(name)}-${foundry.utils.randomID(4).toLowerCase()}`;
  }
  const i = list.findIndex(f => f.id === id);
  const data = { id, name, img, hidden: !!hidden };
  if (i >= 0) list[i] = data; else list.push(data);
  await game.settings.set(MODULE_ID, "factions", list);
  return data;
}

export async function deleteFaction(id) {
  await game.settings.set(MODULE_ID, "factions", factions().filter(f => f.id !== id));
  const all = foundry.utils.deepClone(standings());
  delete all[`faction:${id}`];
  await game.settings.set(MODULE_ID, "standings", all);
}

/** Borra el historial y el valor de una clave. */
export async function resetKey(key) {
  const all = foundry.utils.deepClone(standings());
  delete all[key];
  await game.settings.set(MODULE_ID, "standings", all);
}

/**
 * Asigna facción a un PNJ. En un token no vinculado se guarda en el actor base,
 * así todas sus copias (p. ej. todos los guardias) comparten facción y reputación.
 */
export async function assignNpc(actor, { faction = null, personal = false } = {}) {
  if (actor?.documentName === "Token") actor = actor.actor;
  if (!actor) return null;
  const base = actor.isToken ? (game.actors.get(actor.id) ?? actor) : actor;
  return base.update({ [`flags.${MODULE_ID}`]: { faction: faction || null, personal: !!personal } });
}

/**
 * Interpreta «/rep <facción o PNJ> +5 motivo @Personaje».
 * Tras la @ vale también el nombre de un grupo.
 * @returns {{target:string, delta:number, reason:string, actor:Actor|null, party:string|null}|null}
 */
export function parseCommand(text) {
  const parts = String(text ?? "").trim().split(/\s+/);
  const i = parts.findIndex(p => /^[+-]\d+$/.test(p));
  if (i <= 0) return null;
  const target = parts.slice(0, i).join(" ").replace(/^["']|["']$/g, "");
  const delta = Number(parts[i]);
  let reason = parts.slice(i + 1).join(" ");
  let actor = null, party = null;
  const at = reason.lastIndexOf("@");
  if (at >= 0) {
    const name = reason.slice(at + 1).trim().replace(/^["']|["']$/g, "");
    const a = game.actors.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (a) actor = a;
    else party = P().find(name)?.id ?? null;
    if (a || party) reason = reason.slice(0, at).trim();
  }
  return { target, delta, reason, actor, party };
}
