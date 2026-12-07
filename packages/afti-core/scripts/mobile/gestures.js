/**
 * El mapa con los dedos. Foundry lo maneja todo con el ratón (botón derecho para mover, rueda para acercar), así que
 * en el móvil los toques sobre el mapa no le llegan: se traducen aquí.
 *
 *   un dedo            mover el mapa; desde el propio token, llevarlo
 *   dos dedos          acercar y alejar
 *   toque              token, puerta, objeto o chincheta; en el suelo, ir allí
 *   mantener pulsado   señalar ese punto a los demás
 */
import { isOn, buzz, L, el, closeSheet } from "./shell.js";
import { myToken } from "./who.js";
import { planTo, planBeside, planHits, cancelPlan, hasPlan, routing, go } from "./route.js";
import { nearbyAt, farAt } from "./nearby.js";

const SLOP = 10, LONG = 500;
const fingers = new Map();      // pointerId → {x, y}
let g = null;                   // gesto en curso
let frame = 0;

const view = () => canvas?.app?.view;
const toWorld = (x, y) => {
  const { pivot, scale, position } = canvas.stage;
  return { x: pivot.x + (x - position.x) / scale.x, y: pivot.y + (y - position.y) / scale.y };
};
const mid = () => {
  const l = [...fingers.values()];
  return { x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length };
};
const spread = () => {
  const [a, b] = [...fingers.values()];
  return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
};

/* ------------------------------------------------------------------ */
/*  Colocar la zona de un conjuro                                      */
/* ------------------------------------------------------------------ */

const placingNow = () => !!(canvas?.regions?._placementContext || canvas?.tokens?._placementContext || (typeof view()?.onwheel === "function" && canvas.templates?.preview?.children.length));
let placing = false, spot = null;

/** Foundry y D&D 5e colocan las zonas con el ratón: se imita uno en el punto que marca el dedo. */
function mouse(type, p, init = {}) {
  const ev = new PointerEvent(type, { clientX: p.x, clientY: p.y, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerdown" ? 1 : 0, ...init });
  ev.aftiPass = true;
  view().dispatchEvent(ev);
}

function startPlacing() {
  placing = true;
  cancelPlan();
  closeSheet();
  const ask = el(".am-ask");
  ask.dataset.kind = "place";
  ask.hidden = false;
  ask.innerHTML = `<button type="button" class="am-btn ghost" data-am="placeCancel" aria-label="${L("Cancel")}"><i class="fa-solid fa-xmark"></i></button>
    <button type="button" class="am-btn" data-am="placeTurn" data-dir="-1" aria-label="${L("Turn")}"><i class="fa-solid fa-rotate-left"></i></button>
    <button type="button" class="am-btn" data-am="placeTurn" data-dir="1" aria-label="${L("Turn")}"><i class="fa-solid fa-rotate-right"></i></button>
    <button type="button" class="am-btn primary grow" data-am="placeOk"><i class="fa-solid fa-check"></i> <span>${L("Place")}</span></button>`;
  for (const b of ask.querySelectorAll("[data-am=placeTurn]")) b.addEventListener("pointerdown", holdTurn);
  document.body.classList.add("am-placing");
  ui.notifications.info(L("PlaceHint"));
  spot = { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
  mouse("pointermove", spot);
}

function stopPlacing() {
  placing = false;
  document.body.classList.remove("am-placing");
  const ask = el(".am-ask");
  if (ask?.dataset.kind === "place") { ask.hidden = true; ask.innerHTML = ""; delete ask.dataset.kind; }
}

/** Se mira cada poco si hay una zona esperando: ni Foundry ni el sistema avisan de ello. */
export function watchPlacing() {
  const now = isOn() && canvas?.ready && placingNow();
  if (now && !placing) startPlacing();
  else if (!now && placing) stopPlacing();
}

/** Gira la zona 15°, como la rueda del ratón con Mayúsculas. */
const turn = b => placing && view().dispatchEvent(new WheelEvent("wheel", { deltaY: 100 * Number(b.dataset.dir), shiftKey: true, bubbles: true, cancelable: true, clientX: spot.x, clientY: spot.y }));

/** Con el botón mantenido sigue girando. */
function holdTurn(ev) {
  const b = ev.currentTarget;
  let timer = setTimeout(() => { timer = setInterval(() => turn(b), 110); }, 350);
  const end = () => {
    clearTimeout(timer);
    clearInterval(timer);
    for (const t of ["pointerup", "pointercancel"]) window.removeEventListener(t, end, true);
  };
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, end, true);
}

export const placeActions = {
  placeOk: () => { mouse("pointermove", spot); mouse("pointerdown", spot); mouse("pointerup", spot); buzz(15); },
  placeTurn: b => turn(b),
  placeCancel: () => cancelPlacing()
};

function cancelPlacing() {
  if (canvas.regions?._placementContext) canvas.regions._cancelPlacement();
  else if (canvas.tokens?._placementContext) canvas.tokens._cancelPlacement();
  else view().oncontextmenu?.(new MouseEvent("contextmenu", { cancelable: true }));
  stopPlacing();
}
Hooks.on("afti.core.mobileCancel", () => { if (placing) cancelPlacing(); });

/* ------------------------------------------------------------------ */
/*  Toques                                                             */
/* ------------------------------------------------------------------ */

/** isVisible se calcula al momento; visible puede ir un instante por detrás cuando alguien se acaba de esconder. */
export const seesToken = t => t.visible && t.isVisible;

function tokenAt(p, r) {
  const hits = canvas.tokens.placeables.filter(t => seesToken(t) && !t.isPreview
    && p.x >= t.x - r && p.x <= t.x + t.w + r && p.y >= t.y - r && p.y <= t.y + t.h + r);
  const d = t => Math.hypot(t.center.x - p.x, t.center.y - p.y);
  return hits.sort((a, b) => d(a) - d(b))[0] ?? null;
}

function tap(x, y) {
  const p = toWorld(x, y), r = 10 / canvas.stage.scale.x;       // los dedos no apuntan tan fino como el ratón
  document.activeElement?.blur?.();
  closeSheet();       // con una hoja abierta, tocar el mapa la cierra y hace lo de siempre
  if (planHits(p)) return go();
  const mine = myToken();
  const token = tokenAt(p, 0) ?? tokenAt(p, r);
  if (routing() && mine) {
    buzz(8);
    return token && token !== mine && planBeside(token.bounds, mine) ? undefined : planTo(p, mine);
  }
  if (token) {
    cancelPlan();
    buzz(8);
    if (token === mine && !token.controlled) return token.control({ releaseOthers: true });
    return Hooks.callAll("afti.core.mobileToken", token);
  }
  const wide = Math.clamp(26 / canvas.stage.scale.x, 30, canvas.grid.size * 0.42);       // menos de media casilla: el centro de la de al lado es «ir allí»
  const door = canvas.walls.doors.map(w => w.doorControl).filter(c => c && seesDoor(c) && Math.hypot(c.center.x - p.x, c.center.y - p.y) < wide)
    .sort((a, b) => Math.hypot(a.center.x - p.x, a.center.y - p.y) - Math.hypot(b.center.x - p.x, b.center.y - p.y))[0];
  if (door) { cancelPlan(); buzz(12); return useDoor(door); }
  const thing = nearbyAt(p);
  if (thing) { cancelPlan(); buzz(12); return thing.run(); }
  const note = canvas.notes?.placeables.find(n => n.visible && n.entry && Math.hypot(n.x - p.x, n.y - p.y) < Math.max(wide, (n.document.iconSize ?? 40) / 2));
  if (note) { cancelPlan(); return note.entry.sheet.render(true, { pageId: note.page?.id }); }
  if (!canvas.dimensions.rect.contains(p.x, p.y)) return cancelPlan();
  if (!mine) return;
  buzz(8);
  const far = farAt(p, mine);       // un cofre o una palanca: se va al lado, no encima
  if (!far || !planBeside(far.rect, mine)) planTo(p, mine);
}

/** Las puertas secretas no existen para un jugador, aunque la escena no use la visión de los tokens. */
export const seesDoor = control => control.visible && (game.user.isGM || control.wall.document.door !== CONST.WALL_DOOR_TYPES.SECRET);

/** El mismo camino que el clic: las puertas con llave o con evento se enteran. */
export function useDoor(control) {
  return control._onMouseDown({ button: 0, stopPropagation() {}, preventDefault() {} });
}

/* ------------------------------------------------------------------ */
/*  Gestos                                                             */
/* ------------------------------------------------------------------ */

function anchor() {
  const m = mid();
  g.world = toWorld(m.x, m.y);
  g.scale = canvas.stage.scale.x;
  g.spread = spread();
}

function pan() {
  frame = 0;
  if (!g || !fingers.size || !canvas.ready) return;
  const m = mid(), { position } = canvas.stage, d = canvas.dimensions;
  const scale = g.spread && fingers.size > 1 ? Math.clamp(g.scale * spread() / g.spread, d.scale.min, d.scale.max) : g.scale;
  canvas.pan({ x: g.world.x - (m.x - position.x) / scale, y: g.world.y - (m.y - position.y) / scale, scale });
}

function onDown(ev) {
  fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  foundry.canvas.animation.CanvasAnimation.terminateAnimation("canvas.animatePan");
  if (fingers.size > 1) {
    clearTimeout(g?.timer);
    if (g?.kind === "token") cancelPlan();
    g = { kind: "pan", moved: true };
    anchor();
    return;
  }
  const { clientX: x, clientY: y } = ev, t = tokenAt(toWorld(x, y), 0);
  g = { kind: placing ? "place" : t && t === myToken() ? "token" : "pan", x, y, moved: false, trail: [] };
  anchor();
  if (!placing) g.timer = setTimeout(() => {
    if (!g || g.moved) return;
    g.kind = "done";
    if (!game.user.hasPermission("PING_CANVAS")) return;
    buzz(30);
    canvas.ping(g.world);
  }, LONG);
}

function onMove(ev) {
  const f = fingers.get(ev.pointerId);
  f.x = ev.clientX; f.y = ev.clientY;
  if (!g || g.kind === "done") return;
  if (!g.moved) {
    if (Math.hypot(f.x - g.x, f.y - g.y) < SLOP) return;
    g.moved = true;
    clearTimeout(g.timer);
    if (g.kind === "token") cancelPlan();       // se empieza de nuevo desde el token
  }
  if (g.kind === "place") { spot = { x: f.x, y: Math.max(40, f.y - 40) }; return mouse("pointermove", spot); }   // por encima del dedo, para verlo
  if (g.kind === "token") {
    const now = Date.now();
    if (now - (g.last ?? 0) < 90) return;
    g.last = now;
    return planTo(toWorld(f.x, f.y));
  }
  g.trail?.push({ t: ev.timeStamp, x: f.x, y: f.y });
  if (g.trail?.length > 6) g.trail.shift();
  frame ||= requestAnimationFrame(pan);
}

function onUp(ev, cancelled = false) {
  const f = fingers.get(ev.pointerId);
  fingers.delete(ev.pointerId);
  if (!g) return;
  clearTimeout(g.timer);
  if (fingers.size) { g = { kind: "pan", moved: true }; anchor(); return; }
  const done = g;
  g = null;
  if (cancelled || done.kind === "done" || done.kind === "place") return;
  if (!done.moved) return tap(f.x, f.y);
  if (done.kind === "token") {
    planTo(toWorld(f.x, f.y));
    return hasPlan() ? go() : undefined;
  }
  // Un empujón: el mapa sigue un poco.
  const a = done.trail?.[0], dt = a ? ev.timeStamp - a.t : 0;
  if (a && dt > 20 && dt < 160) {
    const k = 160 / dt / canvas.stage.scale.x, { pivot } = canvas.stage;
    const dx = (f.x - a.x) * k, dy = (f.y - a.y) * k;
    if (Math.hypot(dx, dy) * canvas.stage.scale.x > 30) canvas.animatePan({ x: pivot.x - dx, y: pivot.y - dy, duration: 350, easing: foundry.canvas.animation.CanvasAnimation.easeOutCircle });
  }
}

function handle(ev) {
  if (!isOn() || ev.aftiPass || !canvas?.ready) return;
  const mine = fingers.has(ev.pointerId);
  if (!mine && ev.target !== view()) return;
  ev.stopImmediatePropagation();
  if (ev.type === "pointerdown") { if (ev.button === 0) onDown(ev); }
  else if (!mine) return;
  else if (ev.type === "pointermove") onMove(ev);
  else onUp(ev, ev.type === "pointercancel");
}

/** Antes de que Foundry monte el mapa: así estos oyentes van delante de los suyos. */
export function listen() {
  for (const t of ["pointerdown", "pointermove", "pointerup", "pointercancel", "pointerover", "pointerout"]) window.addEventListener(t, handle, true);
  // Dos toques en el título de una ventana la minimizarían: aquí ocupan toda la pantalla.
  window.addEventListener("dblclick", ev => { if (isOn() && ev.target.closest?.(".window-header")) ev.stopImmediatePropagation(); }, true);
  // Con el dedo en el mapa, que el navegador no intente desplazar ni ampliar la página.
  for (const t of ["touchstart", "touchmove"]) window.addEventListener(t, ev => { if (isOn() && ev.target === view() && ev.cancelable) ev.preventDefault(); }, { capture: true, passive: false });
}

export function resetGestures() {
  clearTimeout(g?.timer);
  fingers.clear();
  g = null;
}
