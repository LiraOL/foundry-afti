/**
 * Interfaz para móvil. Cada dispositivo la enciende por su cuenta (Configurar ajustes → Afti Tools), y en un teléfono
 * se ofrece al entrar, porque ahí los ajustes de Foundry no caben en la pantalla.
 * No cambia nada del mundo ni de lo que ven los demás.
 */
import { MODULE_ID, L, esc, isOn, el, buzz, mount, unmount, openSheet, openSide, closeSide, closeSheet, current, sideOpen, addUnread, setUnread, toast, defineActions, refreshSheet } from "./shell.js";
import { hero, myToken } from "./who.js";
import { listen, resetGestures, watchPlacing, placeActions } from "./gestures.js";
import { padHTML, bindPad, go, cancelPlan, centerOn, addStop, undoStop, known, findPath, drawAlt } from "./route.js";
import { drawNearby, refreshNearby, nearbyActions, addSource } from "./nearby.js";
import { registerHero, topHTML, meActions, rollInitiative } from "./hero.js";
import { registerDice } from "./dice.js";
import { drawTargets, targetActions } from "./targets.js";
import { speedOf, usedOf, gradeOf } from "../movement.js";
import { registerMore, addTile } from "./more.js";

const get = k => game.settings.get(MODULE_ID, k);
const set = (k, v) => game.settings.set(MODULE_ID, k, v);
let wake = null, ticker = null, myTurn = false;

/** ¿Es un teléfono? Se toca con el dedo y el lado corto es de móvil, no de tablet. */
const isPhone = () => window.matchMedia("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 600;

/* ------------------------------------------------------------------ */
/*  Encender y apagar                                                  */
/* ------------------------------------------------------------------ */

function start() {
  if (isOn()) return;
  document.querySelector(".am-offer")?.remove();
  document.body.classList.add("afti-mobile");
  layout();
  mount();
  ui.sidebar?.collapse();
  ui.chat?._toggleNotifications();
  for (const li of document.querySelectorAll("#notifications .notification")) if (li.textContent.includes("1024")) li.remove();     // «la ventana es demasiado pequeña»
  el(".am-pad").innerHTML = padHTML();
  bindPad(el(".am-pad"));
  bindPad(el(".am-alt"));
  drawAlt();
  drawTop();
  drawTurn();
  drawTargets();
  drawNearby(true);
  ticker = setInterval(watchPlacing, 250);
  stayAwake();
  keepTrying(true);
  if (canvas?.ready) { canvas.tokens.activate(); const t = myToken(); if (t) { t.control({ releaseOthers: true }); centerOn(t); } }
  Hooks.callAll("afti.core.mobile", true);
}

function stop() {
  if (!isOn()) return;
  clearInterval(ticker);
  cancelPlan();
  resetGestures();
  unmount();
  document.body.classList.remove("afti-mobile", "am-open", "am-side", "am-left", "am-nopad", "am-typing", "am-placing");
  ui.chat?._toggleNotifications();
  wake?.release?.().catch(() => {});
  wake = null;
  keepTrying(false);
  Hooks.callAll("afti.core.mobile", false);
}

const toggle = on => (on ? start() : stop());

/** Preferencias que solo cambian la colocación. */
function layout() {
  document.body.classList.toggle("am-left", get("mobileHand") === "left");
  document.body.classList.toggle("am-nopad", !get("mobilePad"));
}

/** Que la pantalla no se apague a media partida. Los navegadores solo lo permiten con https. */
async function stayAwake() {
  if (!isOn() || document.visibilityState !== "visible") return;
  try { wake = await navigator.wakeLock?.request("screen"); } catch { /* sin permiso o sin https */ }
}

/**
 * Foundry deja de intentar conectarse a los 5 segundos y se va a una página sin salida. Un teléfono pierde la red más rato
 * (se bloquea, cambia de wifi a datos): aquí se sigue intentando y, al volver, Foundry recarga la partida él solo.
 */
function keepTrying(on) {
  const io = game.socket?.io;
  if (typeof io?.reconnectionAttempts !== "function") return;
  io.reconnectionAttempts(on ? Infinity : 10);
  io.reconnectionDelayMax(on ? 3000 : 500);
}

function offer() {
  if (isOn() || !isPhone() || sessionStorage.getItem("afti-mobile-no")) return;
  const box = document.createElement("div");
  box.className = "am-offer";
  box.innerHTML = `<i class="fa-solid fa-mobile-screen-button"></i><h2>${L("OfferTitle")}</h2><p>${L("OfferText")}</p>
    <button type="button" class="am-btn primary tall" data-v="1">${L("OfferYes")}</button><button type="button" class="am-btn ghost" data-v="">${L("OfferNo")}</button>`;
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-v]");
    if (!b) return;
    box.remove();
    if (b.dataset.v) set("mobile", true); else sessionStorage.setItem("afti-mobile-no", "1");
  });
  document.body.append(box);
}

/* ------------------------------------------------------------------ */
/*  Barra de arriba y turno de combate                                 */
/* ------------------------------------------------------------------ */

function drawTop() {
  const box = el(".am-top");
  if (box) box.innerHTML = topHTML();
}
const drawTopSoon = foundry.utils.debounce(drawTop, 60);

function drawTurn() {
  const box = el(".am-turn");
  if (!box) return;
  const c = game.combat, list = c?.scene && c.scene !== canvas.scene ? [] : [...(c?.turns ?? [])].filter(t => game.user.isGM || (!t.hidden && !AFTI.core.visibility.conceals(t.token?.object)));       // quien está escondido no sale
  box.hidden = !list.length;
  if (!list.length) { myTurn = false; return; }
  const now = c.started && list.includes(c.combatant) ? c.combatant : null, mine = !!now?.isOwner && !game.user.isGM && (now.actor === hero() || now.players.includes(game.user));
  const pending = list.find(t => t.initiative === null && t.isOwner && t.actor === hero());
  const start = Math.max(0, list.indexOf(now)), order = [...list.slice(start), ...list.slice(0, start)];
  const button = pending ? `<button type="button" class="am-btn primary" data-am="initiative"><i class="fa-solid fa-dice-d20"></i> ${L("RollInit")}</button>`
    : mine ? `<button type="button" class="am-btn primary" data-am="endTurn"><i class="fa-solid fa-forward-step"></i> ${L("EndTurn")}</button>` : "";
  const token = mine ? now.token?.object : null, speed = token ? speedOf(token) : 0, used = speed ? usedOf(token) : 0;
  const walked = speed ? `<small class="am-walked ${gradeOf(used, speed)}"><i class="fa-solid fa-person-walking"></i> ${esc(used)} / ${esc(speed)}</small>` : "";
  box.classList.toggle("mine", mine);
  box.innerHTML = `<div class="am-order">${order.map(t => `<span class="${t === now ? "now" : ""} ${t.isDefeated ? "out" : ""} ${t.isOwner ? "own" : ""}" title="${esc(t.name)}"><img src="${esc(t.img ?? "icons/svg/mystery-man.svg")}" alt=""></span>`).join("")}</div>
    <b>${c.started ? (mine && now.actor === hero() ? L("YourTurn") : esc(now?.name ?? L("OtherTurn"))) : L("NotStarted")}${walked}</b>${button}`;
  if (mine && !myTurn) buzz([60, 60, 120]);
  myTurn = mine;
}
const drawTurnSoon = foundry.utils.debounce(drawTurn, 60);

/* ------------------------------------------------------------------ */
/*  Chat                                                               */
/* ------------------------------------------------------------------ */

function patchChat() {
  const proto = foundry.applications.sidebar.tabs.ChatLog.prototype;
  const should = proto._shouldShowNotifications, toggleN = proto._toggleNotifications;
  // Foundry solo enseña los mensajes sobre el mapa en pantallas de 1024 px o más.
  proto._shouldShowNotifications = function (options) {
    if (!isOn() || this.options.stream) return should.call(this, options);
    return sideOpen() !== "chat" && !ui.chat.popout?.rendered;
  };
  // Al abrir el chat pone el cursor en la caja de texto: en un móvil eso saca el teclado sin pedirlo.
  proto._toggleNotifications = function (...args) {
    const input = isOn() ? document.getElementById("chat-message") : null;
    if (!input) return toggleN.apply(this, args);
    input.focus = () => {};
    try { return toggleN.apply(this, args); } finally { delete input.focus; }
  };
}

function onMessage(message) {
  if (!isOn() || !message.visible) return;
  const heard = message.flags?.["afti-talkto"] && document.querySelector("#afti-talkto-overlay:not(.collapsed)");       // ya se lee en la conversación
  if (!message.isAuthor && sideOpen() !== "chat" && !heard) addUnread();
  const roll = message.isAuthor && message.isContentVisible ? message.rolls?.at(-1) : null;
  if (!roll || sideOpen() === "chat") return;
  const total = message.rolls.reduce((n, r) => n + (Number(r.total) || 0), 0);
  const title = String(message.flavor ?? "").replace(/<[^>]+>/g, " ").trim() || message.alias;
  toast({ title, big: total, small: message.rolls.map(r => r.formula).join(" · "), cls: roll.isCritical ? "good" : roll.isFumble ? "bad" : "" });
  if (roll.isCritical || roll.isFumble) buzz([40, 40, 40]);
}

/* ------------------------------------------------------------------ */
/*  Teclado y tamaño                                                   */
/* ------------------------------------------------------------------ */

/** Con el teclado abierto, las hojas se apoyan encima de él y la barra se esconde. */
function onViewport() {
  const v = window.visualViewport;
  if (!v) return;
  const kb = Math.max(0, window.innerHeight - v.height - v.offsetTop), typing = kb > 120;
  document.documentElement.style.setProperty("--am-kb", `${Math.round(kb)}px`);
  document.documentElement.style.setProperty("--am-vh", `${Math.round(v.height)}px`);
  if (!isOn() || document.body.classList.contains("am-typing") === typing) return;
  document.body.classList.toggle("am-typing", typing);
  if (sideOpen() === "chat") ui.chat?.scrollBottom?.();       // lo último sigue a la vista al salir o esconderse el teclado
}

/* ------------------------------------------------------------------ */

export function initMobile() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, { name: `AFTI.CORE.Settings.${key}.name`, hint: `AFTI.CORE.Settings.${key}.hint`, scope: "client", config: true, player: true, ...data });
  reg("mobile", { type: Boolean, default: false, onChange: toggle });
  reg("mobileHand", { type: String, default: "right", choices: { right: "AFTI.CORE.Mobile.Right", left: "AFTI.CORE.Mobile.Left" }, onChange: layout });
  reg("mobilePad", { type: Boolean, default: true, onChange: layout });

  listen();
  patchChat();
  patchNotifications();
  registerHero();
  registerDice();
  registerMore();
  defineActions({
    ...meActions, ...placeActions, ...nearbyActions, ...targetActions,
    go, goCancel: cancelPlan, stop: addStop, stopUndo: undoStop, center: () => centerOn(), chat: () => openSide("chat"),
    endTurn: () => game.combat?.nextTurn(), initiative: () => rollInitiative(hero())
  });

  addTile("hand", { icon: () => `fa-solid fa-hand-point-${get("mobileHand") === "left" ? "right" : "left"}`, order: 70, stay: true, label: () => L(get("mobileHand") === "left" ? "ToRight" : "ToLeft"), run: () => set("mobileHand", get("mobileHand") === "left" ? "right" : "left") });
  addTile("pad", { icon: "fa-solid fa-up-down-left-right", order: 71, stay: true, label: () => L(get("mobilePad") ? "HidePad" : "ShowPad"), run: () => set("mobilePad", !get("mobilePad")) });
  addTile("full", {
    icon: "fa-solid fa-expand", order: 72, label: () => L(document.fullscreenElement ? "ExitFull" : "Full"), test: () => !!document.documentElement.requestFullscreen,
    run: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
  });
  addTile("desktop", { icon: "fa-solid fa-desktop", order: 95, label: "AFTI.CORE.Mobile.Desktop", run: () => set("mobile", false) });
}

/** El aviso de que la ventana es pequeña no tiene sentido con esta interfaz. */
function patchNotifications() {
  const proto = foundry.applications.ui.Notifications.prototype, error = proto.error;
  proto.error = function (message, options) {
    if (typeof message === "string" && message.startsWith("ERROR.RESOLUTION") && (isOn() || get("mobile"))) return null;
    return error.call(this, message, options);
  };
}

export function readyMobile() {
  onViewport();
  window.visualViewport?.addEventListener("resize", onViewport);
  window.visualViewport?.addEventListener("scroll", onViewport);
  document.addEventListener("visibilitychange", stayAwake);
  // Al girar el teléfono, el mapa vuelve al personaje (cuando Foundry ya ha cambiado el tamaño del lienzo).
  matchMedia("(orientation: portrait)").addEventListener("change", () => setTimeout(() => { if (isOn() && canvas?.ready && myToken()) centerOn(); }, 400));
  if (get("mobile")) start(); else offer();

  Hooks.on("createChatMessage", onMessage);
  Hooks.on("renderChatMessageHTML", (message, html) => { if (message.isAuthor && message.isRoll) html.classList.add("am-own-roll"); });       // ya sale en grande
  for (const h of ["updateActor", "controlToken", "afti.core.mobileHero", "updateUser", "createActiveEffect", "deleteActiveEffect", "updateItem", "updateCombat", "createCombat", "deleteCombat", "createCombatant", "deleteCombatant"]) Hooks.on(h, () => isOn() && drawTopSoon());
  for (const h of ["updateCombat", "createCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "combatTurnChange", "canvasReady", "controlToken", "moveToken", "updateToken"]) Hooks.on(h, () => isOn() && drawTurnSoon());
  for (const h of ["updateActor", "controlToken", "afti.core.mobileHero", "canvasReady", "createToken", "deleteToken"]) Hooks.on(h, () => isOn() && drawAlt());
  Hooks.on("updateToken", (doc, changes) => { if (isOn() && ["x", "y", "elevation", "movementAction", "level"].some(k => k in changes)) drawAlt(); });
  Hooks.on("canvasReady", () => {
    if (!isOn()) return;
    resetGestures();
    canvas.tokens.activate();
    const t = myToken();
    if (t) { t.control({ releaseOthers: true }); centerOn(t); }
    drawTopSoon();
  });
  Hooks.on("collapseSidebar", (sidebar, collapsed) => { if (isOn() && collapsed && sideOpen()) closeSide(); });
}

/** Lo que usan los demás módulos: AFTI.core.mobile */
export const mobile = {
  get active() { return isOn(); },
  isPhone, open: openSheet, openSide, close: () => { closeSheet(); closeSide(); },
  /** Botones junto al pulgar según lo que hay cerca: fn(token) → [{ id, icon, label, distance, rect, run }] */
  nearby: addSource, refresh: refreshNearby,
  /** ¿El jugador ve ese punto o lo ha explorado? */
  known,
  /** Camino de un token hasta una posición, rodeando las paredes: [{x, y}], o null. */
  findPath,
  /** Botón grande en «Más»: { icon, label, order, test, run } */
  tile: addTile,
  get current() { return current() ?? sideOpen(); }
};
