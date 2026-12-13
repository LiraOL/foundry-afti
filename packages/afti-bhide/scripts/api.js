export const MODULE_ID = "afti-bhide";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const setting = k => game.settings.get(MODULE_ID, k);

export const DEFAULT_MODIFIERS = { night: 2, dim: 2, dark: 5, fog: 3, rain: 1, storm: 2, snow: 1 };

export function modifiers() {
  return { ...DEFAULT_MODIFIERS, ...(setting("modifiers") ?? {}) };
}

/** Reglas: "2014" o "2024". En automático, según el ajuste de reglas de dnd5e. */
export function rules() {
  const r = setting("rules");
  if (r === "2014" || r === "2024") return r;
  try { return game.settings.get("dnd5e", "rulesVersion") === "legacy" ? "2014" : "2024"; } catch { return "2024"; }
}

export function state(tokenDoc) {
  return tokenDoc?.flags?.[MODULE_ID] ?? null;
}

/** Qué pasa si alguien que no lo ve choca con él: preguntar al GM, descubrirlo o seguir escondido. */
export const BUMPS = ["ask", "reveal", "stay"];

/** ¿Se puede pasar por su casilla mientras está escondido? (en el techo, volando alto…) */
export const passable = tokenDoc => { const st = state(tokenDoc); return !!st?.hidden && !!st.pass; };

export function bumpOf(tokenDoc) {
  const v = state(tokenDoc)?.bump;
  return BUMPS.includes(v) ? v : setting("bump");
}

/* ------------------------------------------------------------------ */
/*  Entorno                                                            */
/* ------------------------------------------------------------------ */

/** Nivel de luz en un punto: "bright", "dim" o "dark". */
export function lightLevel(point) {
  const scene = canvas.scene;
  // Durante el destello de un relámpago (W.Weather) cuenta la luz de antes: el destello no descubre a nadie.
  const flash = AFTI.core.has("afti-wweather") ? AFTI.wweather.flashState?.() : null;
  const darkness = flash?.darkness ?? canvas.environment?.darknessLevel ?? scene?.environment?.darknessLevel ?? 0;
  // La luz global que se usa de verdad: de noche, W.Light la corta.
  const gl = canvas.environment?.globalLightSource;
  let level = "dark";
  if (flash ? flash.globalLight : gl?.active && darkness >= (gl.data.darkness?.min ?? 0) && darkness <= (gl.data.darkness?.max ?? 1)) level = "bright";
  else if (darkness < 0.35) level = "bright";
  else if (darkness < 0.7) level = "dim";
  if (level === "bright") return level;
  for (const src of canvas.effects?.lightSources ?? []) {
    if (!src.active || src.isPreview || src.data?.disabled) continue;
    if (src === gl) continue;
    if (!src.shape?.contains?.(point.x, point.y)) continue;
    const d = Math.hypot(point.x - src.data.x, point.y - src.data.y);
    if (d <= (src.data.bright ?? 0)) return "bright";
    level = "dim";
  }
  return level;
}

function hideSpotBonus(point) {
  if (!AFTI.core.has("afti-binteract")) return 0;
  let best = 0;
  for (const tile of canvas.scene?.tiles ?? []) {
    const f = tile.flags?.["afti-binteract"];
    if (f?.type !== "hideSpot") continue;
    const gs = canvas.grid.size;
    const { x: cx, y: cy } = AFTI.core.utils.tileRect(tile).center;
    const reach = Math.max(tile.width, tile.height) / 2 + (Number(f.range ?? 1)) * gs;
    if (Math.hypot(point.x - cx, point.y - cy) <= reach) best = Math.max(best, Number(f.hideBonus ?? 2));
  }
  return best;
}

/**
 * Suma de modificadores del entorno en un punto (para quien se esconde).
 * @returns {{total:number, breakdown:{label:string,value:number}[], light:string}}
 */
export function environmentModifier(point, scene = canvas.scene) {
  const mods = modifiers();
  const out = [];
  const add = (label, value) => { if (value) out.push({ label, value }); };
  const p = { x: point.x, y: point.y, elevation: point.elevation ?? 0 };

  if (AFTI.core.has("afti-wclock") && AFTI.wclock.now().phase === "night") add(L("AFTI.BHIDE.Mod.night"), mods.night);
  const light = lightLevel(p);
  if (light === "dim") add(L("AFTI.BHIDE.Mod.dim"), mods.dim);
  if (light === "dark") add(L("AFTI.BHIDE.Mod.dark"), mods.dark);
  if (AFTI.core.has("afti-wweather") && !AFTI.wweather.isIndoor(p, scene)) {
    const w = AFTI.wweather.get(scene);
    if (["fog", "rain", "storm", "snow"].includes(w.type)) add(L(`AFTI.BHIDE.Mod.${w.type}`), mods[w.type]);
  }
  const spot = hideSpotBonus(p);
  if (spot) add(L("AFTI.BHIDE.Mod.hideSpot"), spot);
  for (const region of scene?.regions ?? []) {
    const zones = region.behaviors.filter(b => b.type === `${MODULE_ID}.zone` && !b.disabled);
    const flagMod = Number(region.flags?.[MODULE_ID]?.modifier ?? 0);
    if (!zones.length && !flagMod) continue;
    if (!region.testPoint(p)) continue;
    for (const z of zones) add(z.system.label || region.name, Number(z.system.modifier) || 0);
    if (flagMod) add(region.flags[MODULE_ID].label || region.name, flagMod);
  }
  return { total: out.reduce((s, x) => s + x.value, 0), breakdown: out, light };
}

/* ------------------------------------------------------------------ */
/*  Quién ve a quién                                                   */
/* ------------------------------------------------------------------ */

function center(token) {
  const t = token.object ?? token;
  if (t.center) return { x: t.center.x, y: t.center.y, elevation: t.document?.elevation ?? 0 };
  const gs = canvas.grid.size;
  return { x: token.x + token.width * gs / 2, y: token.y + token.height * gs / 2, elevation: token.elevation ?? 0 };
}

export function darkvisionOf(actor) {
  const s = actor?.system?.attributes?.senses;
  return Number(s?.ranges?.darkvision ?? s?.darkvision ?? 0) || 0;
}

export function passiveOf(actor) {
  return Number(actor?.system?.skills?.prc?.passive ?? 10);
}

/** Lo que el GM (o quien se esconde) ha decidido para ese actor: "sees" (lo ve siempre), "blind" (nunca) o "auto". */
export function chosenFor(tokenDoc, actor) {
  const st = state(tokenDoc);
  if (!st || !actor) return "auto";
  return (st.sees ?? []).includes(actor.id) ? "sees" : (st.blind ?? []).includes(actor.id) ? "blind" : "auto";
}

/**
 * ¿El observador detecta al escondido?
 * @returns {{visible:boolean, dc:number, passive:number, breakdown:{label,value}[]}}
 */
export function canSee(observer, target) {
  const obs = observer.document ?? observer;
  const tgt = target.document ?? target;
  const st = state(tgt);
  const base = { visible: true, dc: 0, passive: passiveOf(obs.actor), breakdown: [] };
  if (!st?.hidden) return base;
  if (st.force === "visible") return { ...base, forced: "visible" };
  const chosen = chosenFor(tgt, obs.actor);       // lo decidido a mano manda sobre las tiradas
  if (chosen === "sees") return { ...base, chosen };
  if (chosen === "blind") return { ...base, visible: false, chosen, dc: Infinity };
  if (st.force === "hidden") return { ...base, visible: false, forced: "hidden", dc: Infinity };
  // Un valor puesto a mano por el GM es la CD tal cual: el entorno no lo cambia.
  const env = st.method === "fixed" ? { total: 0, breakdown: [] } : environmentModifier(center(tgt), tgt.parent);
  const breakdown = [...env.breakdown];
  // Con visión en la oscuridad, la oscuridad cuenta como penumbra.
  let obsMod = 0;
  if (env.light === "dark" && darkvisionOf(obs.actor) > 0) {
    const m = modifiers();
    obsMod = -(m.dark - m.dim);
    breakdown.push({ label: L("AFTI.BHIDE.Mod.darkvision"), value: obsMod });
  }
  const dc = Number(st.roll ?? 0) + env.total + obsMod;
  const passive = passiveOf(obs.actor);
  const found = isFoundBy(tgt, obs.actor);       // lo descubrió con una tirada
  return { visible: found || passive >= dc, found, dc, passive, roll: st.roll, breakdown };
}

/** ¿Ese actor ya lo ha descubierto con una tirada de Percepción? */
export function isFoundBy(tokenDoc, actor) {
  return !!actor && (state(tokenDoc)?.found ?? []).includes(actor.id);
}

/** ¿Va en el mismo grupo que algún personaje de ese usuario? */
export function isAlly(user, tokenDoc) {
  const party = tokenDoc.actor ? AFTI.core.utils.party(tokenDoc.actor) : [];
  return party.some(a => a.id === tokenDoc.actor.id) && party.some(a => a.testUserPermission(user, "OWNER"));
}

/** Tokens con los que este cliente mira: controlados o, si no, los suyos en la escena. */
export function observersFor(user = game.user) {
  const controlled = canvas.tokens?.controlled?.filter(t => t.actor) ?? [];
  if (controlled.length) return controlled;
  return (canvas.tokens?.placeables ?? []).filter(t => t.actor && t.document.testUserPermission(user, "OWNER") && !t.document.hidden);
}
