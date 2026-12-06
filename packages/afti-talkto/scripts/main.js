import { TalkOverlay } from "./apps/overlay.js";
import { PoseEditor } from "./apps/pose-editor.js";
import { addSheetButton, openPortraitDialog } from "./apps/portrait.js";

export const MODULE_ID = "afti-talkto";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const modes = new Map();          // nombre -> renderer(element, state, overlay)
const speaking = new Map();       // actorUuid -> {since, at} (efímero: desde cuándo y última señal)
let overlay = null;
let volume = "normal";            // volumen elegido en este cliente
let gmVoice = null;               // GM: personaje por el que habla en el chat durante la conversación

/** Volúmenes de voz: quién recibe el mensaje. */
export const VOLUMES = ["whisper", "normal", "shout"];
export const VOLUME_ICONS = { whisper: "fa-solid fa-volume-low", normal: "fa-solid fa-comment", shout: "fa-solid fa-bullhorn" };

/* ------------------------------------------------------------------ */
/*  Ajustes                                                            */
/* ------------------------------------------------------------------ */

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.TALKTO.Settings.${key}.name`, hint: `AFTI.TALKTO.Settings.${key}.hint`, ...data
  });
  reg("speakTrigger", {
    scope: "world", config: true, type: String, default: "both",
    choices: { typing: "AFTI.TALKTO.Trigger.typing", button: "AFTI.TALKTO.Trigger.button", both: "AFTI.TALKTO.Trigger.both" }
  });
  reg("normalRange", { scope: "world", config: true, type: Number, default: 8, range: { min: 1, max: 60, step: 1 } });
  reg("shoutRange", { scope: "world", config: true, type: Number, default: 30, range: { min: 2, max: 200, step: 1 } });
  reg("portraitFit", {
    scope: "world", config: true, type: String, default: "cover", onChange: () => overlay?.rendered && overlay.render(),
    choices: { cover: "AFTI.TALKTO.Fit.cover", contain: "AFTI.TALKTO.Fit.contain" }
  });
  reg("dimOthers", { scope: "client", player: true, config: true, type: Number, default: 0.5, range: { min: 0, max: 1, step: 0.05 } });
  reg("typewriter", { scope: "client", player: true, config: true, type: Boolean, default: true });
  reg("voiceVolume", { scope: "client", player: true, config: true, type: Number, default: 0.4, range: { min: 0, max: 1, step: 0.05 } });
  reg("defaultVoice", {
    scope: "world", config: true, type: String, default: VOICES.mid,
    choices: { "": "AFTI.TALKTO.Voices.none", [VOICES.low]: "AFTI.TALKTO.Voices.low", [VOICES.mid]: "AFTI.TALKTO.Voices.mid", [VOICES.high]: "AFTI.TALKTO.Voices.high" }
  });
  game.settings.register(MODULE_ID, "conversation", {
    scope: "world", config: false, type: Object, default: { status: "closed" },
    onChange: value => onConversationChange(normalize(value))
  });
}

/* ------------------------------------------------------------------ */
/*  Datos del actor                                                    */
/* ------------------------------------------------------------------ */

/** Voces incluidas (pitidos letra a letra, CC0). */
export const VOICES = {
  low: `modules/${MODULE_ID}/sounds/blip-low.ogg`,
  mid: `modules/${MODULE_ID}/sounds/blip-mid.ogg`,
  high: `modules/${MODULE_ID}/sounds/blip-high.ogg`
};

/** Sonido de voz efectivo: el del actor, «none» = sin voz, vacío = la voz por defecto del mundo. */
export function voiceOf(actorOrPath) {
  const v = typeof actorOrPath === "string" ? actorOrPath : (actorOrPath?.flags?.[MODULE_ID]?.voice ?? "");
  if (v === "none") return "";
  return v || game.settings.get(MODULE_ID, "defaultVoice") || "";
}

export function talkData(actor) {
  const f = actor?.flags?.[MODULE_ID] ?? {};
  const poses = Array.isArray(f.poses) && f.poses.length ? f.poses : [];
  return {
    enabled: !!f.enabled,
    displayName: f.displayName || actor?.name || "?",
    side: f.side ?? "auto",
    range: Number.isFinite(f.range) ? f.range : 2,
    background: f.background ?? "",
    requireApproval: !!f.requireApproval,
    portrait: f.portrait ?? "",
    poses,
    defaultPose: f.defaultPose ?? poses[0]?.id ?? null,
    voice: f.voice ?? "",
    replies: Array.isArray(f.replies) ? f.replies : []
  };
}

/** Imagen base en las conversaciones: la elegida para TalkTo o, si no hay, el retrato de la ficha. */
export function baseImage(actor) {
  return talkData(actor).portrait || actor?.img || "icons/svg/mystery-man.svg";
}

/** Pose con su imagen. Una pose sin imagen propia (o con el retrato de la ficha) usa la imagen de TalkTo. */
export function poseOf(actor, poseId) {
  const d = talkData(actor);
  const pose = d.poses.find(p => p.id === poseId) ?? d.poses.find(p => p.id === d.defaultPose) ?? d.poses[0]
    ?? { id: "default", name: "—", img: "", scale: 1, offsetX: 0, offsetY: 0, mirror: false };
  const own = pose.img && !(d.portrait && pose.img === actor?.img) ? pose.img : "";
  return { ...pose, img: own || baseImage(actor) };
}

/** Elige la imagen de TalkTo (vacío = el retrato). La pose por defecto pasa a usarla. */
export async function setPortrait(actor, path) {
  const d = talkData(actor);
  const flags = { portrait: String(path ?? "").trim() };
  if (d.poses.some(p => p.id === d.defaultPose && p.img)) {
    flags.poses = d.poses.map(p => (p.id === d.defaultPose ? { ...p, img: "" } : p));
  }
  return actor.update({ [`flags.${MODULE_ID}`]: flags }, { afti: { source: MODULE_ID } });
}

/** Estado con la lista `npcs` (las conversaciones antiguas solo tenían `npc`). */
function normalize(s) {
  s ??= { status: "closed" };
  if (Array.isArray(s.npcs)) return s;
  return { ...s, npcs: s.npc ? [{ actor: s.npc, side: s.npcSide ?? "right", pose: s.npcPose ?? null }] : [] };
}

export const state = () => normalize(game.settings.get(MODULE_ID, "conversation"));
const isOpen = s => s?.status === "open";
const npcUuids = (s = state()) => (s.npcs ?? []).map(n => n.actor);
const isNpcIn = (s, uuid) => npcUuids(s).includes(uuid);

/* ------------------------------------------------------------------ */
/*  Escritura del estado (solo GM)                                     */
/* ------------------------------------------------------------------ */

async function writeState(next) {
  // Campos antiguos (primer PNJ) para quien aún los lea.
  const first = next.npcs?.[0];
  next.npc = first?.actor ?? null;
  next.npcPose = first?.pose ?? null;
  next.npcSide = first?.side ?? "right";
  return AFTI.core.gmQueue(() => game.settings.set(MODULE_ID, "conversation", next));
}

const shopOf = docs => (AFTI.core.has("afti-shopy") ? docs.find(d => AFTI.shopy.isShop(d)) : null) ?? null;

function newConversation(npcs, participants, { audience = "participants", mode = "talk", startedBy = null } = {}) {
  const d = talkData(npcs[0]);
  const npcSide = d.side === "left" ? "left" : "right";
  const pcSide = npcSide === "left" ? "right" : "left";
  return {
    id: foundry.utils.randomID(), status: "open", mode, audience, startedBy,
    npcs: npcs.map(n => ({ actor: n.uuid, side: npcSide, pose: talkData(n).defaultPose })),
    shop: mode === "shop" ? (shopOf(npcs)?.uuid ?? null) : null,
    participants: participants.map(p => ({ actor: p.actor.uuid, user: p.user, side: pcSide, pose: talkData(p.actor).defaultPose })),
    speaker: null, log: [], startedAt: Date.now()
  };
}

async function gmStart({ npc, npcs = [], actors = [], users = [], audience, mode }, requester) {
  const uuids = [...new Set([npc, ...npcs].filter(Boolean))];
  const docs = [];
  for (const u of uuids) { const d = await fromUuid(u); if (d) docs.push(d); }
  if (!docs.length) throw new Error(L("AFTI.CORE.NotFound", { uuid: uuids[0] ?? "?" }));
  const player = !!requester && !requester.isGM;
  const main = docs[0];
  const d = talkData(main);
  const shopOk = mode === "shop" && !!shopOf([main]);

  const s = state();
  if (isOpen(s)) {
    // Si el PNJ ya está en la conversación, quien lo pide se une (y la tienda se abre si la pidió).
    if (docs.some(x => isNpcIn(s, x.uuid))) {
      for (const a of actors) await gmJoin({ actor: a, user: requester?.id }, requester, { skipApproval: true });
      for (const uid of users) {
        const u = game.users.get(uid);
        if (u?.character) await gmJoin({ actor: u.character.uuid, user: u.id }, null, { skipApproval: true });
      }
      if (shopOk && state().mode !== "shop") await gmSetMode("shop", main.uuid);
      return state();
    }
    throw new Error(L("AFTI.TALKTO.AlreadyOpen"));
  }

  if (player) {
    if (!d.enabled && !shopOk) throw new Error(L("AFTI.TALKTO.NotEnabled", { name: main.name }));
    if (d.requireApproval) {
      const ok = await AFTI.core.utils.confirm(L("AFTI.TALKTO.ApproveTitle"),
        L("AFTI.TALKTO.ApproveText", { user: requester.name, npc: d.displayName }));
      if (!ok) throw new Error(L("AFTI.TALKTO.Denied"));
    }
    docs.length = 1;   // un jugador empieza con un solo PNJ; el GM puede añadir más
  }
  const parts = [];
  for (const uuid of actors) {
    const a = await fromUuid(uuid);
    if (!a) continue;
    if (player && !a.testUserPermission(requester, "OWNER")) continue;
    const owner = player ? requester.id : (AFTI.core.utils.ownersOf(a)[0]?.id ?? null);
    parts.push({ actor: a, user: owner });
  }
  for (const uid of users) {
    const u = game.users.get(uid);
    if (u?.character && !parts.some(p => p.actor === u.character)) parts.push({ actor: u.character, user: u.id });
  }
  mode ??= shopOf([main]) ? "shop" : "talk";
  const conv = newConversation(docs, parts, { audience, mode, startedBy: requester?.id ?? null });
  await writeState(conv);
  return conv;
}

async function gmJoin({ actor, user }, requester, { skipApproval = false } = {}) {
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) throw new Error(L("AFTI.TALKTO.NoConversation"));
  const a = await fromUuid(actor);
  if (!a) throw new Error(L("AFTI.CORE.NotFound", { uuid: actor }));
  if (requester && !requester.isGM && !a.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  if (s.participants.some(p => p.actor === actor) || isNpcIn(s, actor)) return s;
  if (!skipApproval && requester && !requester.isGM && talkData(await fromUuid(s.npcs[0]?.actor)).requireApproval) {
    const ok = await AFTI.core.utils.confirm(L("AFTI.TALKTO.ApproveTitle"),
      L("AFTI.TALKTO.ApproveJoin", { user: requester.name, actor: a.name }));
    if (!ok) throw new Error(L("AFTI.TALKTO.Denied"));
  }
  const side = s.npcs[0]?.side === "left" ? "right" : "left";
  s.participants.push({ actor, user: user ?? requester?.id ?? null, side, pose: talkData(a).defaultPose });
  await writeState(s);
  return s;
}

async function gmLeave({ actor }, requester) {
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) return s;
  const a = await fromUuid(actor);
  if (requester && !requester.isGM && !a?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  s.participants = s.participants.filter(p => p.actor !== actor);
  if (s.speaker === actor) s.speaker = null;
  if (!s.participants.length && s.audience !== "all") s.status = "closed";
  await writeState(s);
  return s;
}

/** GM: añade un PNJ a la conversación abierta. */
async function gmAddNpc({ actor }, requester) {
  if (requester && !requester.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) throw new Error(L("AFTI.TALKTO.NoConversation"));
  if (isNpcIn(s, actor) || s.participants.some(p => p.actor === actor)) return s;
  const a = await fromUuid(actor);
  if (!a) throw new Error(L("AFTI.CORE.NotFound", { uuid: actor }));
  s.npcs.push({ actor, side: s.npcs[0]?.side ?? "right", pose: talkData(a).defaultPose });
  await writeState(s);
  return s;
}

/** GM: quita un PNJ (si era el último, la conversación termina). */
async function gmRemoveNpc({ actor }, requester) {
  if (requester && !requester.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) return s;
  s.npcs = s.npcs.filter(n => n.actor !== actor);
  if (s.speaker === actor) s.speaker = null;
  if (s.shop === actor) s.shop = shopOf(s.npcs.map(n => fromUuidSync(n.actor)).filter(Boolean))?.uuid ?? null;
  if (!s.npcs.length) s.status = "closed";
  await writeState(s);
  return s;
}

async function gmSetPose({ actor, pose }, requester) {
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) return s;
  const npc = s.npcs.find(n => n.actor === actor);
  if (npc) {
    if (requester && !requester.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
    npc.pose = pose;
  } else {
    const p = s.participants.find(x => x.actor === actor);
    if (!p) return s;
    const a = await fromUuid(actor);
    if (requester && !requester.isGM && !a?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
    p.pose = pose;
  }
  await writeState(s);
  Hooks.callAll("afti.talkto.pose", actor, pose);
  return s;
}

async function gmSay({ actor, text, volume: vol, heard }, requester) {
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s) || !text) return s;
  const a = await fromUuid(actor);
  if (requester && !requester.isGM && !a?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  s.log.push({
    actor, text: String(text).slice(0, 1000), time: Date.now(),
    volume: VOLUMES.includes(vol) ? vol : "normal",
    heard: Array.isArray(heard) && heard.length ? heard : null
  });
  while (s.log.length > 50) s.log.shift();
  await writeState(s);
  return s;
}

async function gmSetMode(mode, shopUuid = null) {
  const s = foundry.utils.deepClone(state());
  if (!isOpen(s)) return s;
  s.mode = mode;
  if (mode === "shop") {
    const docs = s.npcs.map(n => fromUuidSync(n.actor)).filter(Boolean);
    s.shop = shopUuid ?? s.shop ?? shopOf(docs)?.uuid ?? s.npcs[0]?.actor ?? null;
  }
  await writeState(s);
  return s;
}

/* ------------------------------------------------------------------ */
/*  Quién oye qué                                                      */
/* ------------------------------------------------------------------ */

function participantActors(s = state()) {
  return [...npcUuids(s), ...(s.participants ?? []).map(p => p.actor)];
}

/** Usuarios que forman parte de la conversación (los GM siempre). */
function memberUsers(s = state()) {
  const ids = new Set(game.users.filter(u => u.isGM).map(u => u.id));
  for (const p of s.participants ?? []) {
    if (p.user) ids.add(p.user);
    for (const u of AFTI.core.utils.ownersOf(fromUuidSync(p.actor))) ids.add(u.id);
  }
  return ids;
}

/** Token de ese actor en la escena que se ve ahora. */
function tokenOn(uuid) {
  if (!canvas?.ready || !uuid) return null;
  const a = fromUuidSync(uuid);
  return a?.getActiveTokens?.()[0] ?? null;
}

/** ¿El hablante de un mensaje es alguien de la conversación? → su uuid. */
function memberOf(s, speaker) {
  if (!speaker?.actor && !speaker?.token) return null;
  for (const u of participantActors(s)) {
    const a = fromUuidSync(u);
    if (!a) continue;
    if (a.isToken ? (speaker.token && a.token?.id === speaker.token) : (speaker.actor === a.id)) return u;
  }
  return null;
}

/** Usuarios que oyen a alguien que habla desde `origin` con ese volumen. */
function hearers(origin, vol, s = state()) {
  const ids = memberUsers(s);
  if (vol === "whisper" || !origin || !canvas?.ready) return ids;
  const range = game.settings.get(MODULE_ID, vol === "shout" ? "shoutRange" : "normalRange");
  const tokens = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner);
  for (const u of game.users) {
    if (ids.has(u.id)) continue;
    if (tokens.some(t => t.document.testUserPermission(u, "OWNER") && AFTI.core.utils.distance(origin, t) <= range)) ids.add(u.id);
  }
  return ids;
}

/** Antes de crear un mensaje: voz del GM y destinatarios según el volumen. */
function onPreCreateChatMessage(message, data, options, userId) {
  if (userId !== game.user.id) return;
  const s = state();
  if (!isOpen(s) || message.isRoll || message.whisper.length) return;
  // GM: si eligió por quién habla y no hay otro hablante, el mensaje sale con ese personaje.
  // (Foundry deja «Público como usuario» sin hablante; aquí pasa a ser diálogo del personaje.)
  if (game.user.isGM && gmVoice && !message.speaker?.token && !message.speaker?.actor && participantActors(s).includes(gmVoice)) {
    const a = fromUuidSync(gmVoice);
    if (a) message.updateSource({
      speaker: ChatMessage.getSpeaker({ actor: a, token: tokenOn(gmVoice)?.document, alias: talkData(a).displayName }),
      style: CONST.CHAT_MESSAGE_STYLES.IC
    });
  }
  const uuid = memberOf(s, message.speaker);
  if (!uuid) return;
  const sp = message.speaker;
  const origin = (sp.scene === canvas.scene?.id ? canvas.tokens.get(sp.token) : null) ?? tokenOn(uuid) ?? tokenOn(s.npcs[0]?.actor);
  const ids = hearers(origin, volume, s);
  const everyone = game.users.filter(u => !u.isGM).every(u => ids.has(u.id));
  message.updateSource({ whisper: everyone ? [] : [...ids], [`flags.${MODULE_ID}.volume`]: volume });
  if (message.style !== CONST.CHAT_MESSAGE_STYLES.OOC) options.chatBubble = true;
}

/* ------------------------------------------------------------------ */
/*  API pública                                                        */
/* ------------------------------------------------------------------ */

const ask = (name, data) => AFTI.core.askGM(`${MODULE_ID}.${name}`, data);

/** ¿Este cliente debe ver la escena? */
function canView(s = state()) {
  if (!isOpen(s)) return false;
  if (game.user.isGM || s.audience === "all") return true;
  return s.participants.some(p => p.user === game.user.id
    || fromUuidSync(p.actor)?.testUserPermission(game.user, "OWNER"));
}

/** NPC con conversación activable más cercano al token del usuario. */
function nearestNPC(token) {
  if (!canvas?.ready || !token) return null;
  const targeted = [...game.user.targets].find(t => talkData(t.actor).enabled);
  const candidates = targeted ? [targeted] : canvas.tokens.placeables.filter(t => t !== token && talkData(t.actor).enabled && t.visible);
  let best = null, bestD = Infinity;
  for (const t of candidates) {
    const d = AFTI.core.utils.distance(token, t);
    if (d < bestD) { best = t; bestD = d; }
  }
  if (!best) return null;
  return { token: best, distance: bestD, inRange: bestD <= talkData(best.actor).range };
}

/**
 * Acción «Hablar». Sin `target`: el PNJ más cercano (o el objetivo).
 * Con `target` (doble clic en su token): ese PNJ. `mode: "shop"` abre su tienda.
 */
async function talk(target = null, { mode } = {}) {
  target = target?.object ?? target;
  if (game.user.isGM) {
    const npcTok = target ?? canvas.tokens?.controlled.find(t => talkData(t.actor).enabled)
      ?? [...game.user.targets].find(t => talkData(t.actor).enabled) ?? canvas.tokens?.controlled[0];
    if (npcTok) return openStartDialog(npcTok.actor, { mode });
    return ui.notifications.warn(L("AFTI.TALKTO.NoNPC"));
  }
  const s = state();
  const token = AFTI.core.utils.userToken();
  const actor = token?.actor ?? AFTI.core.utils.targetActor();
  if (!actor) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
  let near;
  if (target?.actor) {
    // Sin token propio en la escena (teatro de la mente) no se mide la distancia.
    const dist = token ? AFTI.core.utils.distance(token, target) : 0;
    near = { token: target, distance: dist, inRange: dist <= talkData(target.actor).range };
  } else near = nearestNPC(token);
  if (!near) return ui.notifications.warn(L("AFTI.TALKTO.NoNPC"));
  const npcActor = near.token.actor;
  const name = talkData(npcActor).displayName;
  const already = isOpen(s) && isNpcIn(s, npcActor.uuid) && s.participants.some(p => p.actor === actor.uuid);
  if (already && (!mode || mode === s.mode)) {
    if (overlay) { overlay.collapsed = false; overlay.render({ force: true }); }
    return;
  }
  if (!already && !near.inRange) return ui.notifications.warn(L("AFTI.TALKTO.TooFar", { name }));
  if (!already && talkData(npcActor).requireApproval) ui.notifications.info(L("AFTI.TALKTO.WaitingApproval"));
  return ask("start", { npc: npcActor.uuid, actors: [actor.uuid], mode }).catch(e => ui.notifications.warn(e.message));
}

/** Otros PNJ que el GM puede meter al empezar: los seleccionados y los que están cerca. */
function nearbyNpcs(npc) {
  const out = new Map();
  for (const t of canvas?.tokens?.controlled ?? []) {
    if (t.actor && !t.actor.hasPlayerOwner && t.actor.uuid !== npc.uuid) out.set(t.actor.uuid, { actor: t.actor, checked: true });
  }
  const main = tokenOn(npc.uuid);
  if (main) {
    const near = canvas.tokens.placeables
      .filter(t => t !== main && t.actor && !t.actor.hasPlayerOwner && !out.has(t.actor.uuid) && t.actor.uuid !== npc.uuid)
      .map(t => ({ t, d: AFTI.core.utils.distance(main, t) }))
      .filter(x => x.d <= 12).sort((a, b) => a.d - b.d);
    for (const { t } of near) out.set(t.actor.uuid, { actor: t.actor, checked: false });
  }
  return [...out.values()].slice(0, 12);
}

async function openStartDialog(npc, { mode } = {}) {
  const esc = AFTI.core.utils.escape;
  const players = game.users.filter(u => !u.isGM && u.character);
  const others = nearbyNpcs(npc);
  const content = `<div class="afti-col">
    <p>${L("AFTI.TALKTO.ChooseParticipants", { npc: esc(talkData(npc).displayName) })}</p>
    ${players.map(u => `<label class="afti-row"><input type="checkbox" name="users" value="${u.id}" ${u.active ? "checked" : ""}> ${esc(u.character.name)} <span class="afti-muted">(${esc(u.name)})</span></label>`).join("")}
    ${others.length ? `<p class="afti-muted">${L("AFTI.TALKTO.OtherNpcs")}</p>
      ${others.map(o => `<label class="afti-row"><input type="checkbox" name="npcs" value="${o.actor.uuid}" ${o.checked ? "checked" : ""}> ${esc(talkData(o.actor).displayName)}</label>`).join("")}` : ""}
    <label class="afti-row"><input type="checkbox" name="all"> ${L("AFTI.TALKTO.ShowAll")}</label></div>`;
  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("AFTI.TALKTO.Start") }, content, rejectClose: false,
    ok: {
      label: L("AFTI.TALKTO.Start"), icon: "fa-solid fa-comments",
      callback: (event, button) => {
        const form = button.form;
        return {
          users: [...form.querySelectorAll("[name=users]:checked")].map(i => i.value),
          npcs: [...form.querySelectorAll("[name=npcs]:checked")].map(i => i.value),
          all: form.querySelector("[name=all]").checked
        };
      }
    }
  });
  if (!result) return;
  return start(npc, { users: result.users, npcs: result.npcs, audience: result.all ? "all" : "participants", mode });
}

async function start(npc, { users = [], actors = [], npcs = [], audience = "participants", mode } = {}) {
  const uuid = typeof npc === "string" ? npc : npc.uuid;
  return ask("start", { npc: uuid, npcs: npcs.map(a => a.uuid ?? a), users, actors: actors.map(a => a.uuid ?? a), audience, mode });
}

async function end() {
  if (!game.user.isGM) return;
  const s = foundry.utils.deepClone(state());
  s.status = "closed";
  gmVoice = null;
  await writeState(s);
}

/** GM: modo del chat «Público como personaje» mientras habla por alguien (y se restaura después). */
let previousChatMode = null;
function chatAsCharacter(on) {
  try {
    const cur = game.settings.get("core", "messageMode");
    if (on && cur !== "ic") { previousChatMode ??= cur; game.settings.set("core", "messageMode", "ic"); }
    else if (!on && previousChatMode) { game.settings.set("core", "messageMode", previousChatMode); previousChatMode = null; }
  } catch (err) { /* sin modos de chat */ }
}

/** GM: personaje por el que habla en el chat (lo elige al pulsar quién habla). */
function setVoice(uuid, { notify = true } = {}) {
  if (!game.user.isGM) return;
  gmVoice = uuid || null;
  chatAsCharacter(!!gmVoice);
  if (gmVoice) {
    // Se sueltan los demás tokens seleccionados para que el chat hable por este personaje
    // (sin seleccionar el suyo: así la vista del GM no pasa a la visión del PNJ).
    const tok = tokenOn(gmVoice);
    if ((canvas.tokens?.controlled ?? []).some(t => t !== tok)) canvas.tokens.releaseAll();
    if (notify) ui.notifications.info(L("AFTI.TALKTO.SpeakingAs", { name: talkData(fromUuidSync(gmVoice)).displayName }));
  }
  overlay?.syncVoice?.();
}

async function setSpeaker(actor) {
  if (!game.user.isGM) return;
  const s = foundry.utils.deepClone(state());
  s.speaker = actor ? (actor.uuid ?? actor) : null;
  s.speakerAt = Date.now();
  await writeState(s);
  setVoice(s.speaker, { notify: !!s.speaker });
}

async function setAudience(audience) {
  if (!game.user.isGM) return;
  const s = foundry.utils.deepClone(state());
  s.audience = audience;
  await writeState(s);
}

async function setMode(mode) {
  if (!game.user.isGM) return;
  return gmSetMode(mode);
}

/** GM: añade los tokens seleccionados (no de jugadores) como PNJ de la conversación. */
async function addSelectedNpcs() {
  const s = state();
  const list = (canvas.tokens?.controlled ?? []).map(t => t.actor)
    .filter(a => a && !a.hasPlayerOwner && !participantActors(s).includes(a.uuid));
  if (!list.length) return ui.notifications.warn(L("AFTI.TALKTO.SelectNpcs"));
  for (const a of list) await gmAddNpc({ actor: a.uuid });
}

/** Volumen de este cliente para lo que diga en la conversación. */
function setVolume(v) {
  if (!VOLUMES.includes(v)) return;
  volume = v;
  overlay?.syncVolume?.();
  Hooks.callAll("afti.talkto.volume", v);
}

/** Indicador efímero «está hablando». */
function speak(actor, on = true) {
  const uuid = actor?.uuid ?? actor;
  if (!uuid) return;
  AFTI.core.broadcast(`${MODULE_ID}.speaking`, { actor: uuid, on });
}

function isSpeaking(uuid) {
  const t = speaking.get(uuid);
  return !!t && Date.now() - t.at < 6000;
}

/** Líneas que este usuario ha oído (susurros y distancia). */
function heardLog(s = state()) {
  return (s.log ?? []).filter(l => game.user.isGM || !l.heard || l.heard.includes(game.user.id));
}

/**
 * Quién tiene la palabra (solo uno): quien está escribiendo ahora o, si nadie escribe,
 * lo más reciente entre el hablante marcado por el GM y el autor de la última línea.
 */
function currentSpeaker(s = state()) {
  if (!isOpen(s)) return null;
  const people = participantActors(s);
  const typing = people.filter(isSpeaking).sort((a, b) => speaking.get(b).since - speaking.get(a).since);
  if (typing.length) return typing[0];
  const last = heardLog(s).at(-1);
  const uuid = last && last.time > (s.speakerAt ?? 0) ? last.actor : s.speaker;
  return people.includes(uuid) ? uuid : null;
}

function myActorInConversation(s = state()) {
  if (!isOpen(s)) return null;
  if (game.user.isGM) {
    if (gmVoice && participantActors(s).includes(gmVoice)) return gmVoice;
    return isNpcIn(s, s.speaker) ? s.speaker : (s.npcs[0]?.actor ?? null);
  }
  const mine = s.participants.find(p => p.user === game.user.id) ?? s.participants.find(p => fromUuidSync(p.actor)?.isOwner);
  return mine?.actor ?? null;
}

function createApi() {
  return {
    start, join: actor => ask("join", { actor: actor.uuid ?? actor }), leave: actor => ask("leave", { actor: actor.uuid ?? actor }),
    setPose: (actor, poseId) => ask("setPose", { actor: actor.uuid ?? actor, pose: poseId }),
    say: (actor, text) => ask("say", { actor: actor.uuid ?? actor, text }),
    addNpc: actor => ask("addNpc", { actor: actor.uuid ?? actor }),
    removeNpc: actor => ask("removeNpc", { actor: actor.uuid ?? actor }),
    addSelectedNpcs,
    setSpeaker, end, setAudience, setMode, talk, speak, isSpeaking, state, talkData, voiceOf, VOICES, poseOf, canView,
    currentSpeaker, heardLog, baseImage, setPortrait, openPortrait: openPortraitDialog,
    VOLUMES, VOLUME_ICONS, setVolume, getVolume: () => volume,
    setVoice, getVoice: () => gmVoice,
    hearers: (origin, vol) => [...hearers(origin?.object ?? origin, vol)],
    npcs: s => npcUuids(s),
    myActor: myActorInConversation,
    openPoseEditor: actor => new PoseEditor({ actor }).render({ force: true }),
    openStartDialog,
    registerMode(name, renderer) { modes.set(name, renderer); },
    getMode: name => modes.get(name),
    get overlay() { return overlay; }
  };
}

/* ------------------------------------------------------------------ */
/*  Sincronización                                                     */
/* ------------------------------------------------------------------ */

let lastStatus = "closed";
let lastId = null;
let lastPeople = new Set();
function onConversationChange(s) {
  const was = lastStatus;
  lastStatus = s?.status ?? "closed";
  const opened = (was !== "open" && lastStatus === "open") || (lastStatus === "open" && s.id !== lastId);
  lastId = s?.id ?? null;
  if (canView(s)) {
    overlay ??= new TalkOverlay();
    if (opened) overlay.collapsed = false;
    overlay.render({ force: true });
  } else if (overlay?.rendered) overlay.close();

  // Aviso al GM cuando un jugador empieza o se une.
  const people = new Set((s.participants ?? []).map(p => p.actor));
  if (game.user.isGM && lastStatus === "open") {
    const npcName = s.npcs?.map(n => talkData(fromUuidSync(n.actor)).displayName).join(", ");
    const starter = s.startedBy ? game.users.get(s.startedBy) : null;
    if (opened && starter && !starter.isGM) {
      ui.notifications.info(L("AFTI.TALKTO.PlayerStarted", { user: starter.name, npc: npcName }));
      foundry.audio.AudioHelper.play({ src: CONFIG.sounds.notification, volume: 0.5 }, false);
    } else if (!opened) {
      for (const p of s.participants ?? []) {
        if (lastPeople.has(p.actor)) continue;
        const u = game.users.get(p.user);
        if (u && !u.isGM) ui.notifications.info(L("AFTI.TALKTO.PlayerJoined", { user: u.name, actor: fromUuidSync(p.actor)?.name ?? "?" }));
      }
    }
  }
  lastPeople = lastStatus === "open" ? people : new Set();

  if (opened) Hooks.callAll("afti.talkto.open", s);
  if (was === "open" && lastStatus !== "open") {
    speaking.clear();
    gmVoice = null;
    if (game.user.isGM) chatAsCharacter(false);
    volume = "normal";
    Hooks.callAll("afti.talkto.close", s);
  }
  Hooks.callAll("afti.talkto.changed", s);
}

function onSpeaking({ actor, on }) {
  const now = Date.now();
  if (on) speaking.set(actor, { since: isSpeaking(actor) ? speaking.get(actor).since : now, at: now });
  else speaking.delete(actor);
  overlay?.refreshSpeaking();
  Hooks.callAll("afti.talkto.speaker", actor, on);
}

/** Mensajes de chat de los participantes → caja de diálogo (lo hace el GM activo). */
function onChatMessage(message) {
  if (!game.user.isActiveGM) return;
  const s = state();
  if (!isOpen(s) || message.isRoll) return;
  const uuid = memberOf(s, message.speaker);
  if (!uuid) return;
  const vol = message.flags?.[MODULE_ID]?.volume;
  // Un susurro privado (p. ej. solo al GM) no entra en la escena.
  if (message.whisper.length && !vol) return;
  const text = foundry.utils.cleanHTML?.(message.content) ?? message.content;
  const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (plain) gmSay({ actor: uuid, text: plain, volume: vol ?? "normal", heard: message.whisper.length ? message.whisper : null });
}

/* ------------------------------------------------------------------ */
/*  Hooks                                                              */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "talkto", name: "TalkTo", category: "rol", api });

  AFTI.core.registerQuery(`${MODULE_ID}.start`, (data, { user }) => gmStart(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.join`, (data, { user }) => gmJoin(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.leave`, (data, { user }) => gmLeave(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.setPose`, (data, { user }) => gmSetPose(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.say`, (data, { user }) => gmSay(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.addNpc`, (data, { user }) => gmAddNpc(data, user));
  AFTI.core.registerQuery(`${MODULE_ID}.removeNpc`, (data, { user }) => gmRemoveNpc(data, user));

  game.keybindings.register(MODULE_ID, "talk", {
    name: "AFTI.TALKTO.Keybinding", hint: "AFTI.TALKTO.KeybindingHint",
    editable: [{ key: "KeyT" }],
    onDown: () => { talk(); return false; }
  });

  // GM con hablante elegido: el chat habla por ese personaje (sin seleccionar su token).
  const BaseMessage = foundry.documents.ChatMessage;
  const getSpeaker = BaseMessage.getSpeaker;
  BaseMessage.getSpeaker = function (opts = {}) {
    if (gmVoice && game.user?.isGM && !opts.actor && !opts.token && !canvas?.tokens?.controlled?.length) {
      const s = state();
      const a = isOpen(s) && participantActors(s).includes(gmVoice) ? fromUuidSync(gmVoice) : null;
      if (a) return getSpeaker.call(this, { ...opts, actor: a, token: tokenOn(gmVoice)?.document, alias: opts.alias ?? talkData(a).displayName });
    }
    return getSpeaker.call(this, opts);
  };

  // Las burbujas de chat solo para quien puede ver el mensaje, con estilo de susurro o grito.
  const Messages = foundry.documents.collections.ChatMessages;
  const sayBubble = Messages.prototype.sayBubble;
  Messages.prototype.sayBubble = function (message) {
    if (!message.visible) return;
    const vol = message.flags?.[MODULE_ID]?.volume;
    if (!vol || vol === "normal") return sayBubble.call(this, message);
    const { speaker, content } = message;
    if (speaker.scene !== canvas.scene?.id) return;
    const token = canvas.tokens.get(speaker.token);
    if (token) canvas.hud.bubbles.say(token, content, { cssClasses: [`afti-vol-${vol}`] });
  };
});

Hooks.once("setup", () => AFTI.core.on(`${MODULE_ID}.speaking`, onSpeaking));

Hooks.once("ready", () => {
  const s = state();
  lastStatus = s.status;
  lastId = s.id ?? null;
  lastPeople = new Set((s.participants ?? []).map(p => p.actor));
  if (canView()) { overlay = new TalkOverlay(); overlay.render({ force: true }); }
  registerControlSection();
  watchChatTyping();

  // Doble clic de un jugador sobre un PNJ con conversación → hablar con él.
  AFTI.core.tokenActions.register("talk", {
    label: "AFTI.TALKTO.Talk", icon: "fa-solid fa-comments", priority: 60, gm: false,
    test: (token, user) => !!token.actor && !token.actor.testUserPermission(user, "OWNER") && talkData(token.actor).enabled,
    run: token => talk(token, { mode: "talk" })   // elegir «Hablar» abre la charla aunque tenga tienda
  });
  Hooks.callAll("afti.talkto.ready", AFTI.talkto);
});

Hooks.on("preCreateChatMessage", onPreCreateChatMessage);
Hooks.on("createChatMessage", onChatMessage);

// Si el GM selecciona a mano otro token, el chat vuelve a hablar por ese token.
Hooks.on("controlToken", (token, controlled) => {
  if (!controlled || !game.user.isGM || !gmVoice) return;
  const uuid = memberOf(state(), { actor: token.actor?.id, token: token.id });
  if (uuid !== gmVoice) { gmVoice = uuid; overlay?.syncVoice?.(); }
});

// Icono de susurro o grito en el mensaje del chat.
Hooks.on("renderChatMessageHTML", (message, html) => {
  const vol = message.flags?.[MODULE_ID]?.volume;
  if (!vol || vol === "normal") return;
  html.classList.add(`afti-vol-${vol}`);
  const sender = html.querySelector(".message-sender");
  if (sender && !sender.querySelector(".afti-vol-icon")) {
    sender.insertAdjacentHTML("beforeend", ` <i class="afti-vol-icon ${VOLUME_ICONS[vol]}" data-tooltip="${L(`AFTI.TALKTO.Volume.${vol}`)}"></i>`);
  }
});

// Botón «Hablar» en el HUD del token.
Hooks.on("renderTokenHUD", (hud, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const token = hud.object;
  const col = root?.querySelector(".col.left");
  if (!col || root.querySelector(".afti-talkto-hud")) return;
  const actor = token.actor;
  const isNpc = talkData(actor).enabled;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "control-icon afti-hud-btn afti-talkto-hud";
  btn.innerHTML = `<i class="fa-solid fa-comments"></i>`;
  if (game.user.isGM && (isNpc || !actor?.hasPlayerOwner)) {
    const s = state();
    if (isOpen(s) && actor && isNpcIn(s, actor.uuid)) {
      btn.dataset.tooltip = L("AFTI.TALKTO.RemoveFromConversation");
      btn.innerHTML = `<i class="fa-solid fa-comment-slash"></i>`;
      btn.addEventListener("click", () => gmRemoveNpc({ actor: actor.uuid }));
    } else if (isOpen(s) && actor) {
      btn.dataset.tooltip = L("AFTI.TALKTO.AddToConversation");
      btn.innerHTML = `<i class="fa-solid fa-user-plus"></i>`;
      btn.addEventListener("click", () => gmAddNpc({ actor: actor.uuid }));
    } else {
      btn.dataset.tooltip = L("AFTI.TALKTO.Start");
      btn.addEventListener("click", () => openStartDialog(actor));
    }
  } else if (actor?.isOwner) {
    btn.dataset.tooltip = L("AFTI.TALKTO.Talk");
    btn.addEventListener("click", () => talk());
  } else return;
  col.append(btn);
});

// Imagen de TalkTo: botón junto al retrato de la ficha.
Hooks.on("renderActorSheetV2", (sheet, element) => addSheetButton(sheet, element));

// Si cambia la imagen o las poses de alguien de la conversación, se ve al momento.
function refreshIfTalking(actor) {
  if (!actor || !overlay?.rendered) return;
  if (participantActors().some(u => fromUuidSync(u)?.id === actor.id)) overlay.render();
}
Hooks.on("updateActor", (actor, changes) => {
  if ("img" in changes || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) refreshIfTalking(actor);
});
Hooks.on("updateToken", (doc, changes) => {
  if (changes.delta && ("img" in changes.delta || foundry.utils.hasProperty(changes.delta, `flags.${MODULE_ID}`))) refreshIfTalking(doc.actor);
});

// Imagen de TalkTo y editor de poses en el menú de la cabecera de la ficha.
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  const actor = sheet.document;
  if (!actor?.isOwner) return;
  controls.push({
    icon: "fa-solid fa-image-portrait", label: "AFTI.TALKTO.Portrait", action: "aftiTalkPortrait",
    onClick: () => openPortraitDialog(actor)
  });
  controls.push({
    icon: "fa-solid fa-masks-theater", label: "AFTI.TALKTO.PoseEditor", action: "aftiTalkPoses",
    onClick: () => AFTI.talkto.openPoseEditor(actor)
  });
});

/** Escribir en el chat también activa «está hablando». */
function watchChatTyping() {
  let timer = null, sent = 0;
  document.addEventListener("keydown", ev => {
    if (!ev.target?.closest?.("#chat-message")) return;
    const trig = game.settings.get(MODULE_ID, "speakTrigger");
    if (trig === "button") return;
    const me = myActorInConversation();
    if (!me) return;
    // La señal caduca a los 6 s: se repite mientras siga escribiendo.
    if (!timer || Date.now() - sent > 3000) { speak(me, true); sent = Date.now(); }
    clearTimeout(timer);
    timer = setTimeout(() => { speak(me, false); timer = null; }, 2500);
  }, true);
}

/* ------------------------------------------------------------------ */
/*  Sección de W.Control                                               */
/* ------------------------------------------------------------------ */

function registerControlSection() {
  AFTI.core.ui.register({
    id: "talkto", module: MODULE_ID, label: "AFTI.TALKTO.Title", icon: "fa-solid fa-comments", order: 60,
    refreshOn: ["afti.talkto.changed"],
    render(element) {
      const s = state();
      const btn = AFTI.core.utils.button;
      const esc = AFTI.core.utils.escape;
      if (!isOpen(s)) {
        const npcs = game.actors.filter(a => talkData(a).enabled);
        element.innerHTML = `<p class="afti-muted">${L("AFTI.TALKTO.NoConversation")}</p>
          <div class="afti-grid">${npcs.map(a => btn({ action: "start", icon: "fa-solid fa-comments", label: esc(talkData(a).displayName), data: { uuid: a.uuid } })).join("") || `<p class="afti-empty">${L("AFTI.TALKTO.NoNPCs")}</p>`}</div>`;
        element.querySelectorAll("[data-afti-action=start]").forEach(b => b.addEventListener("click", () => openStartDialog(fromUuidSync(b.dataset.uuid))));
        return;
      }
      const people = participantActors(s).map(u => fromUuidSync(u)).filter(Boolean);
      const front = currentSpeaker(s);
      const npcNames = s.npcs.map(n => esc(talkData(fromUuidSync(n.actor)).displayName)).join(", ");
      element.innerHTML = `<p><strong>${npcNames}</strong> · ${s.participants.length} ${L("AFTI.TALKTO.Participants")}</p>
        <div class="afti-row">${people.map(a => btn({ action: "speaker", label: esc(talkData(a).displayName), cls: front === a.uuid ? "active" : "", data: { uuid: a.uuid } })).join("")}
          ${btn({ action: "speaker", icon: "fa-solid fa-ban", label: L("AFTI.TALKTO.NoSpeaker"), data: { uuid: "" } })}</div>
        <div class="afti-row">
          ${btn({ action: "addNpc", icon: "fa-solid fa-user-plus", label: L("AFTI.TALKTO.AddNpc") })}
          ${btn({ action: "audience", icon: "fa-solid fa-users", label: s.audience === "all" ? L("AFTI.TALKTO.OnlyParticipants") : L("AFTI.TALKTO.ShowAll") })}
          ${btn({ action: "open", icon: "fa-solid fa-up-right-from-square", label: L("AFTI.TALKTO.OpenScene") })}
          ${btn({ action: "end", icon: "fa-solid fa-xmark", label: L("AFTI.TALKTO.End"), cls: "danger" })}
        </div>`;
      element.querySelectorAll("[data-afti-action=speaker]").forEach(b => b.addEventListener("click", () => setSpeaker(b.dataset.uuid || null)));
      element.querySelector("[data-afti-action=addNpc]")?.addEventListener("click", () => addSelectedNpcs());
      element.querySelector("[data-afti-action=audience]")?.addEventListener("click", () => setAudience(s.audience === "all" ? "participants" : "all"));
      element.querySelector("[data-afti-action=open]")?.addEventListener("click", () => { overlay ??= new TalkOverlay(); overlay.collapsed = false; overlay.render({ force: true }); });
      element.querySelector("[data-afti-action=end]")?.addEventListener("click", () => end());
    }
  });
}
