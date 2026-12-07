/**
 * Cuánto se mueve un token: verde si le llega con su velocidad, amarillo si tendría que correr (la acción de Carrera)
 * y rojo si no le llega ni corriendo.
 *
 * - En el ordenador: los colores de la regla al arrastrar, y en la etiqueta «recorrido / velocidad».
 * - En combate: un letrero bajo el token con lo que lleva andado en el turno.
 * - En el móvil: el camino antes de confirmarlo (mobile/route.js).
 */
const MODULE_ID = "afti-core";
const L = k => game.i18n.localize(`AFTI.CORE.Move.${k}`);

export const COLORS = { ok: 0x4fc566, dash: 0xf2c934, no: 0xe5483f };
const ICONS = { dash: "fa-solid fa-person-running", no: "fa-solid fa-ban" };

/** Nombres con los que la gente escribe las unidades en la escena, y su medida en metros (en los manuales, 5 pies son 1,5 m). */
const UNITS = [
  ["ft", /^(ft\.?|feet|foot|'|pies?|p)$/i, 0.3], ["m", /^(m\.?|mts?\.?|met(re|er|ro)s?)$/i, 1],
  ["km", /^(km\.?|kil[oó]met\w+)$/i, 1000], ["mi", /^(mi\.?|miles?|millas?)$/i, 1609.344]
];
const metres = unit => UNITS.find(([id, re]) => id === unit || re.test(String(unit ?? "").trim()))?.[2] ?? null;

const tidy = n => Math.round(n * 10) / 10;
const text = n => (Number.isFinite(n) ? tidy(n).toLocaleString(game.i18n.lang) : "∞");

/** Velocidad del token en las unidades de la escena, según cómo se mueve (andar, volar…). 0 si no se sabe. */
export function speedOf(token, action) {
  const doc = token.document ?? token, mv = doc.actor?.system?.attributes?.movement;
  if (!mv) return 0;
  const type = action ?? doc.movementAction, types = CONFIG.DND5E?.movementTypes ?? {};
  let speed = Number(mv[type]) || 0;
  if (!types[type] || types[type].walkFallback) speed = Math.max(speed, Number(mv.walk) || 0);
  const from = metres(mv.units || globalThis.dnd5e?.utils?.defaultUnits?.("length") || "ft"), to = metres(doc.parent?.grid.units);
  return !from || !to || from === to ? speed : tidy(speed * from / to);
}

/** "ok", "dash", "no" o "" si no tiene velocidad. */
export const gradeOf = (total, speed) => (!speed ? "" : total <= speed + 0.1 ? "ok" : total <= speed * 2 + 0.1 ? "dash" : "no");

export const inCombat = token => !!(token.document ?? token).combatant?.parent?.started;

/** Lo andado en este turno. Fuera de combate no se cuenta. */
export function usedOf(token) {
  const doc = token.document ?? token;
  return inCombat(doc) ? tidy((doc.movementHistory ?? []).reduce((n, w) => n + (Number(w.cost) || 0), 0)) : 0;
}

/** Lo que cuesta llegar a cada punto de un camino (posiciones del token, con la de salida), terreno difícil incluido. */
export function costsOf(token, positions) {
  try {
    const path = token.createTerrainMovementPath(positions.map(p => ({ x: p.x, y: p.y, snapped: !canvas.grid.isGridless, explicit: true })), { preview: true });
    const at = token.measureMovementPath(path, { preview: true }).waypoints.filter((_, i) => !path[i].intermediate).map(w => w.cost);
    if (at.length === positions.length && at.every(Number.isFinite)) return at;
  } catch (err) { console.warn("AFTI | medir el camino", err); }
  return canvas.grid.measurePath(positions.map(p => token.document.getCenterPoint(p))).waypoints.map(w => w.distance);
}

/** Todo junto para un camino: { costs, cost, used, total, speed, grade, color, label } */
export function budget(token, positions) {
  const costs = costsOf(token, positions), cost = tidy(costs.at(-1) ?? 0), used = usedOf(token), speed = speedOf(token);
  const total = tidy(cost + used), grade = gradeOf(total, speed);
  return { costs, cost, used, total, speed, grade, color: COLORS[grade] ?? null, label: grade ? L(grade) : "" };
}

/** Camino troceado por colores: [{ a, b, color }]. points son los centros y costs lo que cuesta llegar a cada uno. */
export function tint(points, costs, { used = 0, speed = 0 } = {}, plain = 0xffd27a) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], c0 = costs[i - 1] + used, c1 = costs[i] + used;
    const cuts = speed ? [speed, speed * 2].filter(t => t > c0 + 0.01 && t < c1 - 0.01).map(t => (t - c0) / (c1 - c0)) : [];
    let from = 0;
    for (const to of [...cuts, 1]) {
      const at = f => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }), mid = c0 + (c1 - c0) * (from + to) / 2;
      out.push({ a: at(from), b: at(to), color: COLORS[gradeOf(mid, speed)] ?? plain });
      from = to;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Regla al arrastrar (ordenador)                                     */
/* ------------------------------------------------------------------ */

const on = () => game.settings.get(MODULE_ID, "moveColors");
const mine = token => game.user.isGM || token.isOwner;

/** Se hace al final del arranque: la clase de D&D 5e ya está puesta y se amplía. */
function patchRuler() {
  const Base = CONFIG.Token.rulerClass;
  if (!Base || Base.aftiMove) return;
  const gradeAt = (ruler, w) => {
    if (!on() || !mine(ruler.token) || !w.previous || CONFIG.Token.movement.actions[w.action]?.teleport) return "";
    return gradeOf(w.measurement?.cost ?? 0, speedOf(ruler.token, w.action));
  };
  const paint = (ruler, w, style) => {
    const g = gradeAt(ruler, w);
    if (g && style && style.color !== undefined) style.color = COLORS[g];
    return style;
  };
  CONFIG.Token.rulerClass = class AftiTokenRuler extends Base {
    static aftiMove = true;
    _getSegmentStyle(w) { return paint(this, w, super._getSegmentStyle(w)); }
    _getGridHighlightStyle(w, offset) { return paint(this, w, super._getGridHighlightStyle(w, offset)); }
    _getWaypointStyle(w) { const s = super._getWaypointStyle(w); return s?.radius ? paint(this, w, s) : s; }
    _getWaypointLabelContext(w, state) {
      const ctx = super._getWaypointLabelContext(w, state), g = ctx ? gradeAt(this, w) : "";
      if (!g) return ctx;
      ctx.cssClass = `${ctx.cssClass ?? ""} afti-move ${g}`;
      const shown = ctx.cost ?? ctx.distance;
      if (shown && !w.next) shown.total = `${shown.total} / ${text(speedOf(this.token, w.action))}`;
      if (ICONS[g] && !w.next) ctx.action = { ...ctx.action, img: null, icon: ICONS[g] };
      return ctx;
    }
  };
}

/* ------------------------------------------------------------------ */
/*  Letrero bajo el token en combate                                   */
/* ------------------------------------------------------------------ */

function drawBadge(token) {
  if (!token || token.destroyed || token.isPreview) return;
  const now = on() && mine(token) && inCombat(token) && (token.controlled || game.combat?.combatant?.tokenId === token.id);
  const speed = now ? speedOf(token) : 0, used = speed ? usedOf(token) : 0;
  const label = speed ? `${text(used)} / ${text(speed)} ${canvas.grid.units ?? ""}`.trim() : "", grade = gradeOf(used, speed);
  let c = token.aftiMove;
  if (c && (c.destroyed || c.aftiKey !== `${label}|${grade}`)) { if (!c.destroyed) c.destroy({ children: true }); c = token.aftiMove = null; }
  if (!label) return;
  if (!c) {
    c = token.aftiMove = token.addChild(new PIXI.Container());
    c.eventMode = "none";
    c.aftiKey = `${label}|${grade}`;
    const t = new PIXI.Text(label, { fontFamily: "Signika", fontSize: 18, fontWeight: "bold", fill: COLORS[grade] });
    const g = new PIXI.Graphics().beginFill(0x15101f, 0.88).lineStyle(2, COLORS[grade], 0.95).drawRoundedRect(-8, -3, t.width + 16, t.height + 6, 9).endFill();
    c.addChild(g, t);
    c.scale.set(canvas.dimensions.uiScale);
  }
  // Debajo del token; si lleva el nombre a la vista, debajo del nombre.
  const name = token.nameplate?.visible ? token.nameplate.height + 2 : 0;
  c.position.set((token.w - (c.width - 16 * c.scale.x)) / 2, token.h + 8 * c.scale.y + name);
}

const drawBadges = foundry.utils.debounce(() => { for (const t of canvas?.tokens?.placeables ?? []) drawBadge(t); }, 60);

/* ------------------------------------------------------------------ */

export function initMovement() {
  game.settings.register(MODULE_ID, "moveColors", {
    name: "AFTI.CORE.Settings.moveColors.name", hint: "AFTI.CORE.Settings.moveColors.hint",
    scope: "client", config: true, player: true, type: Boolean, default: true, onChange: drawBadges
  });
  Hooks.once("setup", patchRuler);
  for (const h of ["updateCombat", "createCombat", "deleteCombat", "createCombatant", "deleteCombatant", "combatTurnChange", "controlToken", "canvasReady", "updateActor", "moveToken", "updateToken"]) Hooks.on(h, drawBadges);
  Hooks.on("refreshToken", (token, flags) => { if (flags?.refreshSize || flags?.refreshNameplate || flags?.refreshState) drawBadge(token); });
}

/** Para otros módulos y macros: AFTI.core.movement */
export const movement = { COLORS, speedOf, usedOf, gradeOf, costsOf, budget, tint, inCombat };
