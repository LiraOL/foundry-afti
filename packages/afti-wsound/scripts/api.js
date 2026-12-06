export const MODULE_ID = "afti-wsound";
const get = k => game.settings.get(MODULE_ID, k);

/** Prioridad por defecto según la condición: combate > zona > clima > hora > escena. */
export function defaultPriority(when = {}) {
  if (when.combat === true) return 500;
  if (when.region) return 400;
  if (when.weather) return 300;
  if (when.phase) return 200;
  return 100;
}

export function normalizeRule(r, i = 0) {
  const when = { combat: null, phase: null, weather: null, region: null, ...(r?.when ?? {}) };
  return {
    id: r?.id || `r${i + 1}`,
    priority: Number.isFinite(Number(r?.priority)) && r?.priority !== "" && r?.priority !== null ? Number(r.priority) : defaultPriority(when),
    when, music: r?.music || null, ambience: r?.ambience || null,
    fade: Number.isFinite(Number(r?.fade)) ? Number(r.fade) : 2000
  };
}

/** Reglas de la escena más las generales. */
export function rulesFor(scene) {
  const local = (scene?.getFlag(MODULE_ID, "rules") ?? []).map((r, i) => ({ ...normalizeRule(r, i), source: "scene" }));
  const global = (get("globalRules") ?? []).map((r, i) => ({ ...normalizeRule(r, i), source: "global" }));
  return [...local, ...global];
}

/** Situación actual de la escena. tokens: tokens que cuentan para las zonas. */
export function context(scene, tokens = []) {
  const combat = game.combats?.some(c => c.started && (!c.scene || c.scene.id === scene?.id)) ?? false;
  const phase = AFTI.core.has("afti-wclock") ? AFTI.wclock.now().phase : null;
  const weather = AFTI.core.has("afti-wweather") ? AFTI.wweather.get(scene).type : null;
  const regions = new Set();
  for (const t of tokens) {
    const doc = t.document ?? t;
    const obj = doc.object;
    const p = obj ? { x: obj.center.x, y: obj.center.y, elevation: doc.elevation ?? 0 }
      : { x: doc.x + (doc.width * (scene.grid.size ?? 100)) / 2, y: doc.y + (doc.height * (scene.grid.size ?? 100)) / 2, elevation: doc.elevation ?? 0 };
    for (const r of scene?.regions ?? []) if (r.testPoint(p)) regions.add(r.id);
  }
  return { combat, phase, weather, regions };
}

const okList = (cond, value) => cond == null || cond === "" || (Array.isArray(cond) ? (cond.length === 0 || cond.includes(value)) : cond === value);

export function matches(rule, ctx) {
  const w = rule.when;
  if (w.combat === true && !ctx.combat) return false;
  if (w.combat === false && ctx.combat) return false;
  if (!okList(w.phase, ctx.phase)) return false;
  if (!okList(w.weather, ctx.weather)) return false;
  if (w.region && !ctx.regions.has(w.region)) return false;
  return true;
}

/** Regla ganadora para una propiedad ("music" o "ambience"). */
export function winner(rules, ctx, prop) {
  return rules.filter(r => r[prop] && matches(r, ctx)).sort((a, b) => b.priority - a.priority)[0] ?? null;
}

/** Tokens de los jugadores en la escena (para las zonas de la música). */
export function partyTokens(scene) {
  return (scene?.tokens ?? []).filter(t => t.actor?.hasPlayerOwner && !t.hidden);
}

/* ------------------------------------------------------------------ */
/*  Reproducción de listas de Foundry (GM activo)                      */
/* ------------------------------------------------------------------ */

export async function playUuid(uuid) {
  const doc = uuid ? await fromUuid(uuid) : null;
  if (!doc) return false;
  if (doc.documentName === "Playlist") { if (!doc.playing) await doc.playAll(); return true; }
  if (doc.documentName === "PlaylistSound") { if (!doc.playing) await doc.parent.playSound(doc); return true; }
  return false;
}

export async function stopUuid(uuid) {
  const doc = uuid ? await fromUuid(uuid) : null;
  if (!doc) return;
  if (doc.documentName === "Playlist") { if (doc.playing) await doc.stopAll(); }
  else if (doc.documentName === "PlaylistSound") { if (doc.playing) await doc.parent.stopSound(doc); }
}

export function isPlaying(uuid) {
  const doc = uuid ? fromUuidSync(uuid) : null;
  return !!doc?.playing;
}

/** Opciones de música: listas completas y canciones sueltas. */
export function musicOptions(selected) {
  const esc = AFTI.core.utils.escape;
  return game.playlists.contents.map(p => `<optgroup label="${esc(p.name)}">
    <option value="${p.uuid}" ${selected === p.uuid ? "selected" : ""}>▶ ${esc(p.name)} (${game.i18n.localize("AFTI.WSOUND.WholePlaylist")})</option>
    ${p.sounds.contents.map(s => `<option value="${s.uuid}" ${selected === s.uuid ? "selected" : ""}>♪ ${esc(s.name)}</option>`).join("")}
  </optgroup>`).join("");
}

export function musicName(uuid) {
  const doc = uuid ? fromUuidSync(uuid) : null;
  if (!doc) return null;
  return doc.documentName === "PlaylistSound" ? `${doc.parent.name} · ${doc.name}` : doc.name;
}
