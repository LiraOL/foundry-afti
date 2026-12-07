import { TalkOverlay } from "./apps/overlay.js";
import { PoseEditor } from "./apps/pose-editor.js";
import { addSheetButton, openPortraitDialog } from "./apps/portrait.js";
import { initBubbles, showText, showDots, hideDots, clearBubbles } from "./bubbles.js";
import * as Lang from "./languages.js";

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
  reg("bubbles", { scope: "client", player: true, config: true, type: Boolean, default: true, onChange: on => { if (!on) clearBubbles(); } });
  if (game.modules.get("polyglot")?.active) reg("languageSpells", { scope: "world", config: true, type: Boolean, default: true });
  else game.settings.register(MODULE_ID, "languageSpells", { scope: "world", config: false, type: Boolean, default: true });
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
    replies: Array.isArray(f.replies) ? f.replies : [],
    greetings: Array.isArray(f.greetings) ? f.greetings : [],
    greetingMode: f.greetingMode === "all" ? "all" : "random",
    language: f.language ?? ""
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

async function save(next) {
  // Campos antiguos (primer PNJ) para quien aún los lea.
  const first = next.npcs?.[0];
  next.npc = first?.actor ?? null;
  next.npcPose = first?.pose ?? null;
  next.npcSide = first?.side ?? "right";
  await game.settings.set(MODULE_ID, "conversation", next);
  return next;
}

/** Cambia la conversación abierta, de uno en uno (si dos cosas pasan a la vez, no se pisan). `fn` → false: sin cambios. */
function change(fn) {
  return AFTI.core.gmQueue(async () => {
    const s = foundry.utils.deepClone(state());
    return !isOpen(s) || fn(s) === false ? s : save(s);
  });
}

const shopOf = docs => (AFTI.core.has("afti-shopy") ? docs.find(d => AFTI.shopy.isShop(d)) : null) ?? null;

function newConversation(npcs, participants, { audience = "participants", mode = "talk", startedBy = null, scene = null } = {}) {
  const d = talkData(npcs[0]);
  const npcSide = d.side === "left" ? "left" : "right";
  const pcSide = npcSide === "left" ? "right" : "left";
  return {
    id: foundry.utils.randomID(), status: "open", mode, audience, startedBy, scene,
    npcs: npcs.map(n => ({ actor: n.uuid, side: npcSide, pose: talkData(n).defaultPose })),
    shop: mode === "shop" ? (shopOf(npcs)?.uuid ?? null) : null,
    participants: participants.map(p => ({ actor: p.actor.uuid, user: p.user, side: pcSide, pose: talkData(p.actor).defaultPose, joined: Date.now() })),
    speaker: null, log: [], startedAt: Date.now()
  };
}

async function gmStart({ npc, npcs = [], actors = [], users = [], audience, mode, scene = null, greeting = true }, requester) {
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
      for (const a of actors) await gmJoin({ actor: a, user: requester?.id }, requester, { skipApproval: !player });
      for (const uid of users) {
        const u = game.users.get(uid);
        if (u?.character) await gmJoin({ actor: u.character.uuid, user: u.id }, null, { skipApproval: true });
      }
      if (shopOk && state().mode !== "shop") await gmSetMode("shop", main.uuid);
      return state();
    }
    throw new Error(L(player ? "AFTI.TALKTO.AlreadyTalking" : "AFTI.TALKTO.AlreadyOpen"));
  }

  if (player) {
    if (!canTalkTo(main) && !shopOk) throw new Error(L("AFTI.TALKTO.NotEnabled", { name: main.name }));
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
    const owner = player ? requester.id : (game.users.find(u => !u.isGM && plays(u, a))?.id ?? null);
    parts.push({ actor: a, user: owner });
  }
  for (const uid of users) {
    const u = game.users.get(uid);
    if (u?.character && !parts.some(p => p.actor === u.character)) parts.push({ actor: u.character, user: u.id });
  }
  mode ??= shopOf([main]) ? "shop" : "talk";
  const conv = newConversation(docs, parts, { audience, mode, startedBy: requester?.id ?? null, scene: game.scenes.has(scene) ? scene : null });
  await AFTI.core.gmQueue(() => {
    if (isOpen(state())) throw new Error(L(player ? "AFTI.TALKTO.AlreadyTalking" : "AFTI.TALKTO.AlreadyOpen"));       // se abrió otra mientras tanto
    return save(conv);
  });
  if (greeting) greet(conv);
  return conv;
}

/* ------------------------------------------------------------------ */
/*  Frases de saludo                                                   */
/* ------------------------------------------------------------------ */

const lastGreeting = new Map();       // uuid del PNJ -> última frase al azar, para no repetirla
const wait = ms => new Promise(r => setTimeout(r, ms));

/** Frases con las que saluda esta vez: una al azar o todas. «{nombre}» es quien ha empezado a hablar. */
function greetingLines(actor, names) {
  const { greetings, greetingMode } = talkData(actor);
  let lines = greetings;
  if (greetingMode !== "all" && greetings.length > 1) {
    const fresh = greetings.filter(g => g !== lastGreeting.get(actor.uuid));
    lines = [fresh[Math.floor(Math.random() * fresh.length)] ?? greetings[0]];
    lastGreeting.set(actor.uuid, lines[0]);
  }
  return lines.map(g => g.replace(/\{(nombre|name)\}/gi, names));
}

/** GM: los PNJ dicen su saludo al empezar, uno detrás de otro. */
async function greet(conv) {
  const names = conv.participants.map(p => talkData(fromUuidSync(p.actor)).displayName);
  const who = names.length > 1 ? game.i18n.getListFormatter({ type: "conjunction" }).format(names) : names[0] ?? "";
  try {
    await wait(700);                  // que dé tiempo a abrirse la ventana
    for (const n of conv.npcs) {
      const actor = fromUuidSync(n.actor);
      for (const text of actor ? greetingLines(actor, who) : []) {
        const s = state();
        if (!isOpen(s) || s.id !== conv.id || !isNpcIn(s, n.actor)) return;
        await sayAs(actor, text, { volume: "normal" });
        await wait(Math.clamp(900 + text.length * 45, 1500, 7000));       // lo que se tarda en leerla
      }
    }
  } catch (err) { console.error("AFTI | TalkTo | saludo", err); }
}

async function gmJoin({ actor, user }, requester, { skipApproval = false } = {}) {
  const s = state();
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
  return change(now => {
    if (now.id !== s.id || now.participants.some(p => p.actor === actor)) return false;
    const side = now.npcs[0]?.side === "left" ? "right" : "left";
    // `joined`: quien llega después no ve lo que se dijo antes.
    now.participants.push({ actor, user: user ?? requester?.id ?? null, side, pose: talkData(a).defaultPose, joined: Date.now() });
  });
}

async function gmLeave({ actor }, requester) {
  const a = await fromUuid(actor);
  if (requester && !requester.isGM && !a?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  return change(s => {
    s.participants = s.participants.filter(p => p.actor !== actor);
    if (s.speaker === actor) s.speaker = null;
    if (!s.participants.length && s.audience !== "all") s.status = "closed";
  });
}

/** GM: añade un PNJ a la conversación abierta. */
async function gmAddNpc({ actor }, requester) {
  if (requester && !requester.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  if (!isOpen(state())) throw new Error(L("AFTI.TALKTO.NoConversation"));
  const a = await fromUuid(actor);
  if (!a) throw new Error(L("AFTI.CORE.NotFound", { uuid: actor }));
  return change(s => {
    if (participantActors(s).includes(actor)) return false;
    s.npcs.push({ actor, side: s.npcs[0]?.side ?? "right", pose: talkData(a).defaultPose });
  });
}

/** GM: quita un PNJ (si era el último, la conversación termina). */
async function gmRemoveNpc({ actor }, requester) {
  if (requester && !requester.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  return change(s => {
    s.npcs = s.npcs.filter(n => n.actor !== actor);
    if (s.speaker === actor) s.speaker = null;
    if (s.shop === actor) s.shop = shopOf(s.npcs.map(n => fromUuidSync(n.actor)).filter(Boolean))?.uuid ?? null;
    if (!s.npcs.length) s.status = "closed";
  });
}

async function gmSetPose({ actor, pose }, requester) {
  if (requester && !requester.isGM) {
    if (isNpcIn(state(), actor)) throw new Error(L("AFTI.CORE.OnlyGM"));
    if (!(await fromUuid(actor))?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  }
  const s = await change(s => {
    const who = [...s.npcs, ...s.participants].find(x => x.actor === actor);
    if (!who) return false;
    who.pose = pose;
  });
  Hooks.callAll("afti.talkto.pose", actor, pose);
  return s;
}

async function gmSay({ actor, text, volume: vol, heard, lang = "", clear = false }, requester) {
  if (!isOpen(state()) || !text) return state();
  if (requester && !requester.isGM && !(await fromUuid(actor))?.testUserPermission(requester, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  const time = Date.now();
  return change(s => {
    s.log.push({
      actor, text: String(text).slice(0, 1000), time,
      volume: VOLUMES.includes(vol) ? vol : "normal",
      heard: Array.isArray(heard) && heard.length ? heard : null,
      ...(lang ? { lang: String(lang), clear: !!clear } : {})
    });
    while (s.log.length > 50) s.log.shift();
  });
}

async function gmSetMode(mode, shopUuid = null) {
  return change(s => {
    s.mode = mode;
    if (mode !== "shop") return;
    const docs = s.npcs.map(n => fromUuidSync(n.actor)).filter(Boolean);
    s.shop = shopUuid ?? s.shop ?? shopOf(docs)?.uuid ?? s.npcs[0]?.actor ?? null;
  });
}

/* ------------------------------------------------------------------ */
/*  Quién oye qué                                                      */
/* ------------------------------------------------------------------ */

function participantActors(s = state()) {
  return [...npcUuids(s), ...(s.participants ?? []).map(p => p.actor)];
}

/** ¿Ese usuario lleva a ese personaje? Los permisos no bastan: en muchas mesas todos son dueños de todos. */
function plays(user, actor) {
  if (!actor || !actor.testUserPermission(user, "OWNER")) return false;
  return user.character?.id === actor.id || !game.users.some(u => u !== user && !u.isGM && u.character?.id === actor.id);
}

/** Participantes que lleva ese usuario: los que metió él o, si no consta quién, los suyos. */
function participantsOf(user = game.user, s = state()) {
  return (s.participants ?? []).filter(p => {
    const u = game.users.get(p.user);
    return u && !u.isGM ? u === user : !user.isGM && plays(user, fromUuidSync(p.actor));
  });
}

/** Usuarios que forman parte de la conversación (los GM siempre). */
function memberUsers(s = state()) {
  return new Set(game.users.filter(u => u.isGM || participantsOf(u, s).length).map(u => u.id));
}

/** Token de ese actor en la escena que se ve ahora. */
function tokenOn(uuid) {
  if (!canvas?.ready || !uuid) return null;
  const a = fromUuidSync(uuid);
  return a?.getActiveTokens?.()[0] ?? null;
}

/** Documento del token de ese actor, aunque este cliente esté viendo otra escena. */
function tokenDocOf(uuid, s = state()) {
  const a = uuid ? fromUuidSync(uuid) : null;
  if (!a) return null;
  if (a.isToken) return a.token;
  const on = scene => scene?.tokens.find(t => t.actorLink && t.actorId === a.id) ?? scene?.tokens.find(t => t.actorId === a.id) ?? null;
  return on(game.scenes.get(s.scene)) ?? tokenOn(uuid)?.document ?? on(game.scenes.active);
}

/** Casillas entre dos tokens (documentos) de la misma escena. */
function spaces(a, b) {
  if (!a || !b || a.parent !== b.parent) return Infinity;
  if (a.object && b.object) return AFTI.core.utils.distance(a, b);
  const grid = a.parent.grid, path = grid.measurePath([a.getCenterPoint(), b.getCenterPoint()]);
  const n = grid.isGridless || !Number.isFinite(path.spaces) ? path.distance / (grid.distance || 1) : path.spaces;
  return Math.max(0, n - (Math.max(a.width, a.height) - 1) / 2 - (Math.max(b.width, b.height) - 1) / 2);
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

/** Usuarios que oyen a alguien que habla desde `origin` (documento de token) con ese volumen. */
function hearers(origin, vol, s = state()) {
  const ids = memberUsers(s);
  if (vol === "whisper") return ids;
  if (s.audience === "all") return new Set(game.users.map(u => u.id));        // el GM la enseña a toda la mesa
  if (!origin) return ids;
  const range = game.settings.get(MODULE_ID, vol === "shout" ? "shoutRange" : "normalRange");
  const near = origin.parent.tokens.filter(t => t.actor?.hasPlayerOwner && spaces(origin, t) <= range);
  for (const u of game.users) if (!ids.has(u.id) && near.some(t => plays(u, t.actor))) ids.add(u.id);
  return ids;
}

/**
 * ¿Es texto que alguien ha escrito? Las tiradas y las tarjetas de objetos, hechizos o módulos no lo son.
 * El estilo del mensaje no basta: con «Público como personaje», Foundry también se lo pone a las tarjetas.
 */
const CARD = /<(div|section|article|header|footer|table|form|button|details|h[1-6])/i;
function isWritten(message) {
  return !message.isRoll && (message.type ?? "base") === "base" && message.style !== CONST.CHAT_MESSAGE_STYLES.OTHER && !CARD.test(message.content ?? "");
}

/** Antes de crear un mensaje: voz del GM y destinatarios según el volumen. */
function onPreCreateChatMessage(message, data, options, userId) {
  if (userId !== game.user.id) return;
  const s = state();
  if (!isOpen(s) || !isWritten(message) || message.whisper.length) return;
  // GM: si eligió por quién habla y no hay otro hablante, el mensaje sale con ese personaje.
  // (Foundry deja «Público como usuario» sin hablante; aquí pasa a ser diálogo del personaje.)
  if (game.user.isGM && gmVoice && !message.speaker?.token && !message.speaker?.actor && participantActors(s).includes(gmVoice)) {
    const a = fromUuidSync(gmVoice);
    if (a) message.updateSource({
      speaker: ChatMessage.getSpeaker({ actor: a, token: tokenDocOf(gmVoice, s), alias: talkData(a).displayName }),
      style: CONST.CHAT_MESSAGE_STYLES.IC
    });
  }
  const uuid = memberOf(s, message.speaker);
  if (!uuid) return;
  const sp = message.speaker;
  const vol = options.afti?.volume ?? volume;
  const origin = game.scenes.get(sp.scene)?.tokens.get(sp.token) ?? tokenDocOf(uuid, s) ?? tokenDocOf(s.npcs[0]?.actor, s);
  const ids = hearers(origin, vol, s);
  const everyone = game.users.filter(u => !u.isGM).every(u => ids.has(u.id));
  message.updateSource({ whisper: everyone ? [] : [...ids], [`flags.${MODULE_ID}.volume`]: vol });
  if (message.style !== CONST.CHAT_MESSAGE_STYLES.OOC) options.chatBubble = true;
}

/* ------------------------------------------------------------------ */
/*  API pública                                                        */
/* ------------------------------------------------------------------ */

const ask = (name, data) => AFTI.core.askGM(`${MODULE_ID}.${name}`, data);

/** ¿Este cliente debe ver la escena? */
function canView(s = state()) {
  if (!isOpen(s)) return false;
  return game.user.isGM || s.audience === "all" || participantsOf(game.user, s).length > 0;
}

/** ¿Se puede entrar en la conversación abierta acercándose a este token? (vale cualquiera de los que hablan) */
function joinable(token, user = game.user, s = state()) {
  return isOpen(s) && !user.isGM && !!token?.actor && participantActors(s).includes(token.actor.uuid) && !participantsOf(user, s).length;
}

/** Un personaje dice algo: mensaje de chat con su idioma; el GM activo lo pasa a la caja de diálogo. */
async function sayAs(actor, text, { language = Lang.current(actor), volume: vol = null } = {}) {
  return ChatMessage.implementation.create({
    content: AFTI.core.utils.escape(text),
    speaker: ChatMessage.implementation.getSpeaker({ actor, token: tokenDocOf(actor.uuid), alias: talkData(actor).displayName }),
    style: CONST.CHAT_MESSAGE_STYLES.IC,
    ...(language ? { flags: { polyglot: { language } } } : {})
  }, { chatBubble: true, ...(vol ? { afti: { volume: vol } } : {}) });
}

/** Cómo ve este usuario una línea: el texto, o las letras de un idioma que no entiende. */
function lineView(l, s = state()) {
  if (!l.lang || !Lang.active()) return { text: l.text };
  const label = l.lang === Lang.common() ? "" : Lang.label(l.lang);
  if (game.user.isGM) {
    const lost = l.clear ? [] : npcUuids(s).filter(u => u !== l.actor && !Lang.understands(fromUuidSync(u), l.lang));
    return { text: l.text, lang: label, lost: lost.map(u => talkData(fromUuidSync(u)).displayName).join(", ") };
  }
  const mine = participantsOf(game.user, s).map(p => fromUuidSync(p.actor));
  if (l.clear || (mine.length ? mine.some(a => Lang.understands(a, l.lang)) : Lang.heardByMe(l.lang))) return { text: l.text, lang: label };
  const { text, style } = Lang.scramble(l.text, l.time, l.lang);
  return { text, fontStyle: style, unknown: true };
}

/** GM: quién entiende ese idioma en la conversación: {yes: [nombres], no: [nombres]}. */
function understoodBy(lang, speaker = null, s = state()) {
  const out = { yes: [], no: [] };
  const clear = speaker ? Lang.magic(fromUuidSync(speaker)).understood : false;
  for (const u of participantActors(s)) {
    if (u === speaker) continue;
    const a = fromUuidSync(u);
    if (a) out[clear || Lang.understands(a, lang) ? "yes" : "no"].push(talkData(a).displayName);
  }
  return out;
}

/** ¿Puede un jugador ponerse a hablar con él? Con un muerto, no; el GM sí abre la conversación. */
const canTalkTo = actor => talkData(actor).enabled && !AFTI.core.utils.isDead(actor);

/** NPC con conversación activable más cercano al token del usuario. */
function nearestNPC(token) {
  if (!canvas?.ready || !token) return null;
  const s = state(), can = t => canTalkTo(t.actor) || joinable(t, game.user, s);
  const targeted = [...game.user.targets].find(can);
  const candidates = targeted ? [targeted] : canvas.tokens.placeables.filter(t => t !== token && t.visible && can(t));
  const list = candidates.map(t => {
    const distance = AFTI.core.utils.distance(token, t);
    const inRange = distance <= talkData(t.actor).range;
    // Con una conversación al alcance, se une a ella aunque haya otro PNJ igual de cerca.
    return { token: t, distance, inRange, first: inRange && joinable(t, game.user, s) };
  });
  return list.sort((a, b) => b.first - a.first || a.distance - b.distance)[0] ?? null;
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
  // Ya están hablando: se une (y a partir de ahí se entera de lo que se dice).
  const joins = joinable(near.token, game.user, s);
  const host = joins ? fromUuidSync(s.npcs[0]?.actor) : npcActor;
  if (!already && talkData(host).requireApproval) ui.notifications.info(L("AFTI.TALKTO.WaitingApproval"));
  const request = joins && mode !== "shop" ? ask("join", { actor: actor.uuid })
    : ask("start", { npc: npcActor.uuid, actors: [actor.uuid], mode, scene: near.token.document.parent.id });
  return request.catch(e => ui.notifications.warn(e.message));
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
  // Vienen marcados solo los que están cerca. Sin el PNJ en el mapa (teatro de la mente), todos los conectados.
  const npcToken = tokenDocOf(npc.uuid, {});
  const reach = game.settings.get(MODULE_ID, "normalRange");
  const players = game.users.filter(u => !u.isGM && u.character).map(u => {
    const own = npcToken?.parent.tokens.filter(t => t.actorId === u.character.id) ?? [];
    const near = !npcToken || own.some(t => spaces(npcToken, t) <= reach);
    return { u, near, note: near ? "" : L("AFTI.TALKTO.FarAway") };
  }).sort((a, b) => b.near - a.near);
  const others = nearbyNpcs(npc);
  const greets = [npc, ...others.map(o => o.actor)].some(a => talkData(a).greetings.length);
  const content = `<div class="afti-col">
    <p>${L("AFTI.TALKTO.ChooseParticipants", { npc: esc(talkData(npc).displayName) })}</p>
    ${players.map(({ u, near, note }) => `<label class="afti-row"><input type="checkbox" name="users" value="${u.id}" ${u.active && near ? "checked" : ""}> ${esc(u.character.name)} <span class="afti-muted">(${esc(u.name)}${note ? `, ${note}` : ""})</span></label>`).join("")}
    ${others.length ? `<p class="afti-muted">${L("AFTI.TALKTO.OtherNpcs")}</p>
      ${others.map(o => `<label class="afti-row"><input type="checkbox" name="npcs" value="${o.actor.uuid}" ${o.checked ? "checked" : ""}> ${esc(talkData(o.actor).displayName)}</label>`).join("")}` : ""}
    ${greets ? `<label class="afti-row"><input type="checkbox" name="greeting" checked> ${L("AFTI.TALKTO.SayGreeting")}</label>` : ""}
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
          greeting: form.querySelector("[name=greeting]")?.checked ?? false,
          all: form.querySelector("[name=all]").checked
        };
      }
    }
  });
  if (!result) return;
  return start(npc, { users: result.users, npcs: result.npcs, audience: result.all ? "all" : "participants", mode, greeting: result.greeting });
}

async function start(npc, { users = [], actors = [], npcs = [], audience = "participants", mode, greeting = true } = {}) {
  const uuid = typeof npc === "string" ? npc : npc.uuid;
  return ask("start", {
    npc: uuid, npcs: npcs.map(a => a.uuid ?? a), users, actors: actors.map(a => a.uuid ?? a), audience, mode, greeting,
    scene: tokenDocOf(uuid, {})?.parent.id ?? null
  });
}

async function end() {
  if (!game.user.isGM) return;
  gmVoice = null;
  await change(s => { s.status = "closed"; });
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
  const uuid = actor ? (actor.uuid ?? actor) : null;
  await change(s => { s.speaker = uuid; s.speakerAt = Date.now(); });
  setVoice(uuid, { notify: !!uuid });
}

async function setAudience(audience) {
  if (!game.user.isGM) return;
  await change(s => { s.audience = audience; });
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
  AFTI.core.broadcast(`${MODULE_ID}.speaking`, { actor: uuid, on, volume });
}

function isSpeaking(uuid) {
  const t = speaking.get(uuid);
  return !!t && Date.now() - t.at < 6000;
}

/** Líneas que este usuario ha oído (susurros y distancia) desde que entró en la conversación. */
function heardLog(s = state()) {
  if (game.user.isGM) return s.log ?? [];
  const mine = participantsOf(game.user, s);
  const since = mine.length ? Math.min(...mine.map(p => p.joined ?? 0)) : 0;
  return (s.log ?? []).filter(l => l.time >= since && (!l.heard || l.heard.includes(game.user.id)));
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
  return participantsOf(game.user, s)[0]?.actor ?? null;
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
    currentSpeaker, heardLog, lineView, sayAs, understoodBy, languages: Lang, joinable, baseImage, setPortrait, openPortrait: openPortraitDialog,
    VOLUMES, VOLUME_ICONS, setVolume, getVolume: () => volume,
    setVoice, getVoice: () => gmVoice,
    hearers: (origin, vol) => [...hearers(origin?.document ?? origin, vol)],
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
    clearBubbles({ dots: true });
    gmVoice = null;
    if (game.user.isGM) chatAsCharacter(false);
    volume = "normal";
    Hooks.callAll("afti.talkto.close", s);
  }
  Hooks.callAll("afti.talkto.changed", s);
}

function onSpeaking({ actor, on, volume: vol = "normal" }) {
  const now = Date.now();
  if (on) speaking.set(actor, { since: isSpeaking(actor) ? speaking.get(actor).since : now, at: now });
  else speaking.delete(actor);
  // En el mapa, unos puntos sobre quien habla, para quien puede oírlo.
  const s = state(), token = isOpen(s) && participantActors(s).includes(actor) ? tokenOn(actor) : null;
  if (token && on && vol !== "whisper" && hearers(token.document, vol, s).has(game.user.id)) showDots(token);
  else if (token) hideDots(token.id);
  overlay?.refreshSpeaking();
  Hooks.callAll("afti.talkto.speaker", actor, on);
}

/** Lo que dice un mensaje: texto sin etiquetas, idioma y si lo entiende todo el mundo (Don de lenguas). */
function spoken(message) {
  const html = message.content.replace(/<[^>]+>/g, " ");
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent.replace(/\s+/g, " ").trim();
  const lang = message.flags?.polyglot?.language, through = message.flags?.[MODULE_ID]?.language;
  return { text, lang: lang || through || "", clear: !lang && !!through };
}

/** Mensajes de chat de los participantes → caja de diálogo (lo hace el GM activo). */
function onChatMessage(message) {
  if (!game.user.isActiveGM) return;
  const s = state();
  if (!isOpen(s) || !isWritten(message)) return;
  const uuid = memberOf(s, message.speaker);
  if (!uuid) return;
  const vol = message.flags?.[MODULE_ID]?.volume;
  // Un susurro privado (p. ej. solo al GM) no entra en la escena.
  if (message.whisper.length && !vol) return;
  const said = spoken(message);
  if (said.text) gmSay({ ...said, actor: uuid, volume: vol ?? "normal", heard: message.whisper.length ? message.whisper : null });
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
      if (a) return getSpeaker.call(this, { ...opts, actor: a, token: tokenDocOf(gmVoice, s), alias: opts.alias ?? talkData(a).displayName });
    }
    return getSpeaker.call(this, opts);
  };

  initBubbles();
  Lang.initLanguages(() => overlay?.rendered && overlay.render());

  // Los globos del mapa, solo para quien puede ver el mensaje. Lo que se susurra no sale.
  const Messages = foundry.documents.collections.ChatMessages;
  const sayBubble = Messages.prototype.sayBubble;
  Messages.prototype.sayBubble = function (message) {
    if (!message.visible) return;
    const vol = message.flags?.[MODULE_ID]?.volume;
    if (!vol) return sayBubble.call(this, message);
    const { scene, token } = message.speaker;
    if (canvas.ready && scene === canvas.scene?.id) {
      showText(canvas.tokens.get(token), lineView({ ...spoken(message), time: message.timestamp }), { vol, inside: memberUsers().has(game.user.id) });
    }
  };
});

Hooks.once("setup", () => AFTI.core.on(`${MODULE_ID}.speaking`, onSpeaking));

Hooks.once("ready", () => {
  const s = state();
  lastStatus = s.status;
  lastId = s.id ?? null;
  lastPeople = new Set((s.participants ?? []).map(p => p.actor));
  if (canView()) { overlay = new TalkOverlay(); overlay.render({ force: true }); }
  // En el móvil, el gesto de «atrás» la minimiza.
  Hooks.on("afti.core.mobileBack", () => {
    if (!overlay?.rendered || overlay.collapsed) return;
    overlay.collapsed = true;
    overlay.render();
    return false;
  });
  registerControlSection();
  watchChatTyping();

  // Doble clic de un jugador sobre un PNJ con conversación → hablar con él.
  AFTI.core.tokenActions.register("talk", {
    label: "AFTI.TALKTO.Talk", icon: "fa-solid fa-comments", priority: 60, gm: false, range: token => talkData(token.actor).range,
    // También un PNJ o un compañero que ya está hablando: así se une quien se acerca.
    test: (token, user) => joinable(token, user) || (!!token.actor && !token.actor.testUserPermission(user, "OWNER") && canTalkTo(token.actor)),
    run: token => talk(token, { mode: "talk" })   // elegir «Hablar» abre la charla aunque tenga tienda
  });
  Hooks.callAll("afti.talkto.ready", AFTI.talkto);
});

// Quien se va a otra escena sale de la conversación, y un PNJ cuyo token se borra también.
Hooks.on("afti.core.travelled", async (tokens, { from }) => {
  const s = state();
  if (!isOpen(s) || !from.some(scene => scene.id === s.scene)) return;
  for (const t of tokens) if (t.actor && s.participants.some(p => p.actor === t.actor.uuid)) await gmLeave({ actor: t.actor.uuid });
});
Hooks.on("deleteToken", doc => {
  if (!AFTI.core.isActiveGM() || doc.actorLink) return;
  const s = state(), uuid = doc.actor?.uuid;
  if (uuid && isOpen(s) && isNpcIn(s, uuid)) gmRemoveNpc({ actor: uuid });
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
  const onType = ev => {
    if (!ev.target?.closest?.("#chat-message")) return;
    const trig = game.settings.get(MODULE_ID, "speakTrigger");
    if (trig === "button") return;
    const me = myActorInConversation();
    if (!me) return;
    // La señal caduca a los 6 s: se repite mientras siga escribiendo.
    if (!timer || Date.now() - sent > 3000) { speak(me, true); sent = Date.now(); }
    clearTimeout(timer);
    timer = setTimeout(() => { speak(me, false); timer = null; }, 2500);
  };
  for (const type of ["keydown", "input"]) document.addEventListener(type, onType, true);       // «input»: dictado y pegar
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
