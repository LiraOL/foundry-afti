/**
 * Buscar cosas escondidas: criaturas (B.Hide), puertas secretas (B.Hide) y mecanismos (B.Interact).
 *
 * Cada módulo registra un proveedor:
 *   list(scene)            -> [{doc, kind, label, icon, dc, points, isFound(actor), dcFor?(tokenDoc), passive?, share?}]
 *                             share: quién lo ve al descubrirlo ("finder", "party" o nada: lo que diga el ajuste)
 *   reveal(doc, actors)    -> (GM) apunta que esos actores lo han descubierto
 *   passiveRange?()        -> casillas a las que basta la percepción pasiva (solo entradas con passive)
 *
 * - Una tirada de Percepción (o de Investigación, para puertas y mecanismos) descubre lo que esté
 *   cerca, a la vista y con una CD igual o menor.
 * - La percepción pasiva descubre puertas y mecanismos al acercarse.
 * - Cada cosa puede tener un límite de intentos por personaje y por grupo (search-tries.js). Sin intentos, la tirada no
 *   sirve para ella, y al jugador no se le dice nada: sabría que allí hay algo.
 */
import { tries, registerTries } from "./search-tries.js";

const MODULE_ID = "afti-core";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const providers = new Map();
const asked = new Set();          // descubrimientos pasivos ya pedidos al GM en esta escena

function entries(scene = canvas.scene) {
  const out = [];
  for (const [id, p] of providers) {
    try { for (const e of p.list(scene) ?? []) out.push({ ...e, provider: id }); }
    catch (err) { console.error(`AFTI | búsqueda ${id}`, err); }
  }
  return out;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** ¿Puede ese token alcanzar a ver el sitio? (distancia en casillas y sin muros por medio) */
function reachable(token, entry, squares) {
  const max = (squares + Math.max(token.document.width, token.document.height) / 2) * canvas.grid.size;
  return entry.points.some(p => dist(token.center, p) <= max && !token.checkCollision(p, { type: "sight", mode: "any" }));
}

const passiveOf = actor => Number(actor?.system?.skills?.prc?.passive ?? 10);

/* ------------------------------------------------------------------ */
/*  Tirada                                                             */
/* ------------------------------------------------------------------ */

/** Token con el que busca ese actor en la escena visible. */
function tokenFor(actor) {
  const list = canvas.ready ? actor.getActiveTokens(true) : [];
  return list.find(t => t.controlled) ?? list[0] ?? null;
}

async function onRoll(rolls, { skill, subject } = {}) {
  if (!["prc", "inv"].includes(skill) || !providers.size || !game.users.activeGM) return;
  const total = rolls?.[0]?.total;
  const token = subject?.documentName === "Actor" ? tokenFor(subject) : null;
  if (!token || !Number.isFinite(total)) return;
  const range = game.settings.get(MODULE_ID, "searchRange");
  const npc = !token.actor.hasPlayerOwner;
  const near = entries().filter(e => (skill === "prc" || e.kind !== "creature") && e.doc !== token.document
    && (!npc || (e.kind === "creature" && e.doc.actor?.hasPlayerOwner))          // un PNJ solo busca a los personajes
    && !e.isFound(token.actor) && reachable(token, e, range));
  if (!near.length) return;
  try {
    const res = await AFTI.core.askGM(`${MODULE_ID}.search`, { token: token.document.uuid, total, skill, uuids: near.map(e => e.doc.uuid) });
    if (!npc) for (const uuid of res?.found ?? []) {
      const e = near.find(x => x.doc.uuid === uuid);
      if (e) canvas.controls.drawPing(e.points[0], { style: "pulse", user: game.user });
    }
  } catch (err) { console.warn("AFTI | búsqueda", err); }
}

/** GM activo: compara la tirada con cada CD, descubre y avisa en privado. */
async function gmSearch({ token, total, skill, uuids = [] }, { user } = {}) {
  const doc = await fromUuid(token);
  if (!doc?.actor || !Number.isFinite(total)) return { found: [] };
  if (user && !doc.testUserPermission(user, "OWNER")) return { found: [] };
  const wanted = new Set(uuids);
  const list = entries(doc.parent).filter(e => wanted.has(e.doc.uuid) && !e.isFound(doc.actor));
  const spent = list.filter(e => !tries.canTry(e.doc, doc.actor));
  const rows = list.filter(e => !spent.includes(e)).map(e => ({ ...e, dc: e.dcFor?.(doc) ?? e.dc }));
  const found = rows.filter(e => total >= e.dc), missed = rows.filter(e => total < e.dc);
  for (const e of rows) await tries.spend(e.doc, doc.actor);
  for (const e of found) await providers.get(e.provider).reveal(e.doc, finders(doc.actor, e.share));
  if (list.length) report(doc, total, skill, found, missed, spent);
  Hooks.callAll("afti.core.searched", doc, { total, skill, found: found.map(e => e.doc), missed: missed.map(e => e.doc) });
  return { found: found.map(e => e.doc.uuid) };
}

/** Quiénes lo descubren: solo quien busca o todo el grupo, según lo que tenga puesto esa cosa o, si no, el ajuste. */
function finders(actor, share) {
  if (!actor.hasPlayerOwner || (share || game.settings.get(MODULE_ID, "searchShare")) !== "party") return [actor];
  const party = AFTI.core.utils.party(actor);
  return party.some(a => a.id === actor.id) ? party : [actor, ...party];
}

const names = list => list.map(e => `<i class="${e.icon}"></i> ${AFTI.core.utils.escape(e.label)}`).join(", ");

function report(token, total, skill, found, missed, spent) {
  const esc = AFTI.core.utils.escape;
  const skillName = game.i18n.localize(CONFIG.DND5E?.skills?.[skill]?.label ?? skill);
  const speaker = ChatMessage.getSpeaker({ token });
  const gms = AFTI.core.utils.gmIds();
  const title = `<p><i class="fa-solid fa-magnifying-glass"></i> <strong>${L("AFTI.CORE.Search.Title", { name: esc(token.name), skill: esc(skillName), total })}</strong></p>`;
  const ok = found.length ? `<p>${L("AFTI.CORE.Search.Found")} ${names(found)}</p>` : "";
  const owners = token.actor.hasPlayerOwner ? game.users.filter(u => !u.isGM && token.actor.testUserPermission(u, "OWNER")).map(u => u.id) : [];
  if (found.length && owners.length) ChatMessage.create({ content: `<div class="afti-search">${title}${ok}</div>`, speaker, whisper: owners });
  const left = e => {
    const t = tries.of(e.doc);
    return t.on && (t.person || t.party) && token.actor.hasPlayerOwner && !tries.canTry(e.doc, token.actor) ? `, ${L("AFTI.CORE.Search.LastTry")}` : "";
  };
  const withDC = list => list.map(e => `<i class="${e.icon}"></i> ${esc(e.label)} <span class="afti-muted">(${L("AFTI.CORE.Search.DC")} ${e.dc}${missed.includes(e) ? left(e) : ""})</span>`).join(", ");
  ChatMessage.create({
    content: `<div class="afti-search">${title}${found.length ? `<p><i class="fa-solid fa-eye"></i> ${L("AFTI.CORE.Search.Found")} ${withDC(found)}</p>` : ""}
      ${missed.length ? `<p><i class="fa-solid fa-eye-slash"></i> ${L("AFTI.CORE.Search.Missed")} ${withDC(missed)}</p>` : ""}
      ${spent.length ? `<p><i class="fa-solid fa-ban"></i> ${L("AFTI.CORE.Search.Spent")} ${names(spent)}</p>` : ""}</div>`,
    speaker, whisper: gms
  });
}

/* ------------------------------------------------------------------ */
/*  Percepción pasiva (puertas y mecanismos)                           */
/* ------------------------------------------------------------------ */

function checkPassive() {
  if (game.user.isGM || !canvas.ready || !providers.size || !game.users.activeGM) return;
  const mine = canvas.tokens.placeables.filter(t => t.actor && t.document.isOwner && !t.document.hidden);
  if (!mine.length) return;
  for (const e of entries()) {
    if (!e.passive || !Number.isFinite(e.dc)) continue;
    const range = providers.get(e.provider).passiveRange?.() ?? game.settings.get(MODULE_ID, "searchRange");
    for (const t of mine) {
      const key = `${e.doc.uuid}|${t.actor.id}`;
      if (asked.has(key) || passiveOf(t.actor) < e.dc || e.isFound(t.actor) || !reachable(t, e, range)) continue;
      if (!canvas.visibility.testVisibility(e.points, { tolerance: 4 })) continue;       // a oscuras no se ve
      asked.add(key);
      AFTI.core.askGM(`${MODULE_ID}.noticed`, { uuid: e.doc.uuid, token: t.document.uuid })
        .then(r => { if (r?.ok) setTimeout(() => asked.delete(key), 2000); })          // si lo vuelven a esconder, cuenta otra vez
        .catch(() => asked.delete(key));
    }
  }
}

async function gmNoticed({ uuid, token }, { user } = {}) {
  const tok = await fromUuid(token);
  if (!tok?.actor || (user && !tok.testUserPermission(user, "OWNER"))) return { ok: false };
  const e = entries(tok.parent).find(x => x.doc.uuid === uuid);
  if (!e?.passive || e.isFound(tok.actor) || passiveOf(tok.actor) < e.dc) return { ok: false };
  await providers.get(e.provider).reveal(e.doc, finders(tok.actor, e.share));
  ChatMessage.create({
    content: `<p><i class="fa-solid fa-eye"></i> ${L("AFTI.CORE.Search.Noticed", { name: AFTI.core.utils.escape(tok.name), label: AFTI.core.utils.escape(e.label) })}</p>`,
    whisper: game.users.filter(u => u.isGM || tok.actor.testUserPermission(u, "OWNER")).map(u => u.id),
    speaker: ChatMessage.getSpeaker({ token: tok })
  });
  return { ok: true };
}

/* ------------------------------------------------------------------ */

export const search = {
  register(id, provider) { providers.set(id, provider); },
  provider: id => providers.get(id),
  entries,
  /** Límite de intentos de cada cosa escondida. */
  tries,
  /** Olvida lo pedido (tras volver a esconder algo). */
  forget(uuid) { for (const k of asked) if (!uuid || k.startsWith(`${uuid}|`)) asked.delete(k); },
  /** Tira Percepción con ese token; lo que encuentre se descubre solo. */
  async roll(token) {
    const t = token?.object ?? token;
    if (!t?.actor) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
    return t.actor.rollSkill({ skill: "prc" });
  }
};

export function initSearch() {
  game.settings.register(MODULE_ID, "searchRange", {
    name: "AFTI.CORE.Settings.searchRange.name", hint: "AFTI.CORE.Settings.searchRange.hint",
    scope: "world", config: true, type: Number, default: 6, range: { min: 1, max: 30, step: 1 }
  });
  game.settings.register(MODULE_ID, "searchShare", {
    name: "AFTI.CORE.Settings.searchShare.name", hint: "AFTI.CORE.Settings.searchShare.hint",
    scope: "world", config: true, type: String, default: "finder",
    choices: { finder: "AFTI.CORE.Search.Share.finder", party: "AFTI.CORE.Search.Share.party" }
  });
  registerTries();
  AFTI.core.registerQuery(`${MODULE_ID}.search`, (data, ctx) => AFTI.core.gmQueue(() => gmSearch(data, ctx)));
  AFTI.core.registerQuery(`${MODULE_ID}.noticed`, (data, ctx) => AFTI.core.gmQueue(() => gmNoticed(data, ctx)));

  const passive = foundry.utils.throttle(checkPassive, 500);
  Hooks.on("dnd5e.rollSkill", onRoll);
  Hooks.on("canvasReady", () => { asked.clear(); passive(); });
  Hooks.on("refreshToken", token => { if (token.document.isOwner) passive(); });
  Hooks.on("sightRefresh", passive);
}
