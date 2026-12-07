/**
 * Lo que el personaje tiene a mano: hablar, comprar, saquear, abrir una puerta, usar un objeto del mapa.
 * Sale en botones junto al pulgar y cambia al andar. Cada módulo aporta lo suyo:
 *
 *   AFTI.core.mobile.nearby("binteract", (token, { far }) => [{ id, icon, label, distance, rect, run }])
 * Con far, todo lo que el jugador puede ver, esté o no al alcance: sirve para acercarse al tocarlo.
 */
import { L, el, esc, isOn } from "./shell.js";
import { myToken } from "./who.js";
import { useDoor, seesDoor, seesToken } from "./gestures.js";

const MAX = 3;
const sources = new Map();
let now = [], next = null, nextTimer = null, spread = null;     // spread: lo que había al pulsar "+N"; al cambiar, se pliega

export const addSource = (id, fn) => sources.set(id, fn);

/** Lo que toca hacer ahora (tirar el daño tras un ataque): va el primero, y se quita al usarlo o al rato. */
export function setNext(step) {
  clearTimeout(nextTimer);
  next = step;
  if (step) nextTimer = setTimeout(() => setNext(null), 90000);
  refreshNearby();
}

/** El nombre que este jugador puede ver de un token. */
export function nameOf(token) {
  const d = token.document;
  return game.user.isGM || token.isOwner || (d.actor?.type === "character" && d.hasPlayerOwner) || d.actor?.testUserPermission(game.user, "LIMITED") || [CONST.TOKEN_DISPLAY_MODES.HOVER, CONST.TOKEN_DISPLAY_MODES.ALWAYS].includes(d.displayName) || AFTI.core.tokenActions.available(token).length
    ? d.name : L("Someone");
}

function doors(token) {
  if (!game.user.can("WALL_DOORS")) return [];
  const reach = 1 + Math.max(token.document.width, token.document.height) / 2;
  return canvas.walls.doors.map(w => ({ w, c: w.doorControl })).filter(({ c }) => c && seesDoor(c)).map(({ w, c }) => {
    const [x0, y0, x1, y1] = w.document.c, p = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    const isOpen = w.document.ds === CONST.WALL_DOOR_STATES.OPEN;
    return { id: `door.${w.id}`, icon: `fa-solid ${isOpen ? "fa-door-closed" : "fa-door-open"}`, label: L(isOpen ? "CloseDoor" : "OpenDoor"),
      distance: Math.hypot(p.x - token.center.x, p.y - token.center.y) / canvas.grid.size, run: () => useDoor(c) };
  }).filter(d => d.distance <= reach);
}

function tokens(token) {
  const out = [];
  for (const t of canvas.tokens.placeables) {
    if (t === token || t.isPreview || !seesToken(t)) continue;
    const distance = AFTI.core.utils.distance(token, t);
    for (const a of AFTI.core.tokenActions.available(t)) {
      if (distance > (a.range?.(t) ?? 2)) continue;
      out.push({ id: `${a.id}.${t.id}`, icon: a.icon, label: `${game.i18n.localize(a.label)} · ${t.document.name}`, distance, run: () => a.run(t) });
    }
  }
  return out;
}

function collect() {
  const token = isOn() ? myToken() : null, first = next ? [{ ...next, distance: -1 }] : [];
  if (!token) return first;
  const out = [...first, ...tokens(token), ...doors(token)];
  for (const [id, fn] of sources) {
    try { out.push(...fn(token, { far: false })); } catch (err) { console.error(`AFTI | móvil: ${id}`, err); }
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/** Objeto del mapa que hay bajo el dedo, si está al alcance. */
const under = (p, r) => r && p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
export const nearbyAt = p => now.find(n => under(p, n.rect)) ?? null;

/** Lo mismo, aunque esté lejos. */
export function farAt(p, token) {
  for (const [id, fn] of sources) {
    try { const n = fn(token, { far: true }).find(o => under(p, o.rect)); if (n) return n; } catch (err) { console.error(`AFTI | móvil: ${id}`, err); }
  }
  return null;
}

let last = "";
const ids = () => now.map(n => n.id).sort().join();
export function drawNearby(force = false) {
  const box = el(".am-near");
  if (!box || !canvas?.ready) return;
  now = collect();
  if (spread !== null && spread !== ids()) spread = null;
  const fit = spread !== null || now.length <= MAX ? now.length : MAX - 1;
  const html = now.slice(0, fit).map((n, i) => `<button type="button" class="am-near-btn" data-am="near" data-i="${i}"><i class="${n.icon}"></i><span>${esc(n.label)}</span></button>`).join("")
    + (now.length > MAX ? `<button type="button" class="am-near-btn am-near-more" data-am="nearMore" aria-label="${L(spread !== null ? "NearLess" : "NearMore")}"><i class="fa-solid fa-chevron-${spread !== null ? "down" : "up"}"></i>${spread !== null ? "" : `<span>+${now.length - fit}</span>`}</button>` : "");
  box.classList.toggle("spread", spread !== null);
  if (html === last && !force) return;
  last = html;
  box.innerHTML = html;
}

export const nearbyActions = {
  near: b => now[Number(b.dataset.i)]?.run(),
  nearMore: () => { spread = spread === null ? ids() : null; drawNearby(); }
};
export const refreshNearby = foundry.utils.debounce(drawNearby, 120);

for (const h of ["updateToken", "createToken", "deleteToken", "controlToken", "updateWall", "updateTile", "createTile", "deleteTile", "updateActor", "createActiveEffect", "deleteActiveEffect", "sightRefresh", "canvasReady", "updateSetting"]) {
  Hooks.on(h, () => { if (isOn()) refreshNearby(); });
}
