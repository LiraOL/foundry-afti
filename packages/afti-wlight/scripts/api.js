export const MODULE_ID = "afti-wlight";
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

/** Curva por defecto: interpolación lineal entre puntos (hora 0..24). */
export const DEFAULT_CURVE = [
  { hour: 0, darkness: 1, color: null },
  { hour: 6, darkness: 0.6, color: "#ff9a4d" },
  { hour: 8, darkness: 0, color: null },
  { hour: 18, darkness: 0.1, color: null },
  { hour: 20, darkness: 0.6, color: "#b585d6" },
  { hour: 22, darkness: 1, color: null }
];
/** Intensidad del tinte de color en los puntos que lo tienen. */
const TINT = 0.45;

export function sceneConfig(scene) {
  const f = scene?.flags?.[MODULE_ID] ?? {};
  const curve = Array.isArray(f.curve) && f.curve.length ? f.curve : DEFAULT_CURVE;
  return {
    enabled: f.enabled ?? true,
    indoor: f.indoor ?? false,
    night: f.night ?? game.settings.get(MODULE_ID, "night"),
    transitionSeconds: Number.isFinite(f.transitionSeconds) ? f.transitionSeconds : 10,
    curve: curve.map(p => ({ hour: Math.clamp(Number(p.hour) || 0, 0, 24), darkness: Math.clamp(Number(p.darkness) || 0, 0, 1), color: p.color || null }))
      .sort((a, b) => a.hour - b.hour)
  };
}

function hueOf(color) {
  try { return foundry.utils.Color.from(color).hsv[0]; } catch { return 0; }
}

/** Hora decimal (0..24) aunque el calendario tenga otra duración de día. */
function hourFraction(worldTime) {
  const n = AFTI.wclock.now(worldTime);
  const d = game.time.calendar?.days ?? {};
  const mph = d.minutesPerHour ?? 60, hpd = d.hoursPerDay ?? 24;
  return ((n.hour + n.minute / mph) / hpd) * 24;
}

/** Valor de la curva a esa hora: {darkness, hue, intensity}. */
export function curveAt(curve, h) {
  const n = curve.length;
  if (!n) return { darkness: 0, hue: 0, intensity: 0 };
  let i = -1;
  for (let k = 0; k < n; k++) if (curve[k].hour <= h) i = k;
  const prev = i >= 0 ? curve[i] : curve[n - 1];
  const ph = i >= 0 ? prev.hour : prev.hour - 24;
  const next = i + 1 < n ? curve[i + 1] : curve[0];
  const nh = i + 1 < n ? next.hour : next.hour + 24;
  const t = nh === ph ? 0 : Math.clamp((h - ph) / (nh - ph), 0, 1);
  const ia = prev.color ? TINT : 0, ib = next.color ? TINT : 0;
  const hueSrc = (t < 0.5 ? prev.color ?? next.color : next.color ?? prev.color);
  return {
    darkness: prev.darkness + (next.darkness - prev.darkness) * t,
    intensity: ia + (ib - ia) * t,
    hue: hueSrc ? hueOf(hueSrc) : 0
  };
}

/** Oscuridad (y tinte) que debería tener la escena a esa hora. null si no se gestiona. */
export function targetAt(worldTime = game.time.worldTime, scene = canvas.scene) {
  if (!scene || !AFTI.wclock) return null;
  const cfg = sceneConfig(scene);
  if (!cfg.enabled || cfg.indoor) return null;
  const v = curveAt(cfg.curve, hourFraction(worldTime));
  if (game.settings.get(MODULE_ID, "weatherDarkness") && AFTI.core.has("afti-wweather")) {
    v.darkness += Number(AFTI.wweather.darkness(scene)) || 0;
  }
  v.darkness = Math.clamp(v.darkness, 0, 1);
  return v;
}

export function darknessAt(worldTime, scene) {
  return targetAt(worldTime, scene)?.darkness ?? scene?.environment?.darknessLevel ?? 0;
}

/** Oscuridad guardada en la escena. Durante la transición, `scene.environment` da el valor a medias. */
export const darknessOf = scene => scene._source.environment?.darknessLevel ?? scene.environment.darknessLevel;

/** Aplica la oscuridad y el tinte a la escena (GM). */
export async function apply(scene = game.scenes.active, { force = false, animate = true } = {}) {
  if (!scene || !game.user.isGM) return;
  const target = targetAt(game.time.worldTime, scene);
  await applySchedules(scene);
  if (!target) return;
  const env = scene.environment;
  const cur = darknessOf(scene);
  const update = {};
  if (!env.darknessLock && (force || Math.abs(cur - target.darkness) >= 0.015)) update["environment.darknessLevel"] = Math.round(target.darkness * 1000) / 1000;
  const intensity = Math.round(target.intensity * 100) / 100;
  if (force || Math.abs((env.base?.intensity ?? 0) - intensity) >= 0.02 || (intensity > 0 && Math.abs((env.base?.hue ?? 0) - target.hue) > 0.01)) {
    update["environment.base.intensity"] = intensity;
    if (intensity > 0) update["environment.base.hue"] = Math.round(target.hue * 1000) / 1000;
  }
  if (foundry.utils.isEmpty(update)) return;
  const ms = animate ? sceneConfig(scene).transitionSeconds * 1000 : 0;
  await scene.update(update, { ...stamp(), animateDarkness: ms > 0 && "environment.darknessLevel" in update ? ms : undefined });
  Hooks.callAll("afti.wlight.applied", scene, target.darkness);
}

/** ¿Debería estar encendida esta luz ahora? null si no tiene horario. */
export function scheduledOn(light, worldTime = game.time.worldTime) {
  const s = light.getFlag?.(MODULE_ID, "schedule") ?? light.flags?.[MODULE_ID]?.schedule;
  if (!s) return null;
  const n = AFTI.wclock.now(worldTime);
  if (Array.isArray(s.phases) && s.phases.length) return s.phases.includes(n.phase);
  const on = AFTI.core.time.parse(s.on), off = AFTI.core.time.parse(s.off);
  if (on === null || off === null) return null;
  const mph = game.time.calendar?.days?.minutesPerHour ?? 60;
  return AFTI.core.time.inRange(n.hour * mph + n.minute, on, off);
}

/** Enciende y apaga las luces con horario de la escena. */
export async function applySchedules(scene) {
  if (!scene || !game.user.isGM) return;
  for (const light of scene.lights) {
    const on = scheduledOn(light);
    if (on === null || light.hidden === !on) continue;
    try { await AFTI.core.actions.run({ type: "light", target: light.uuid, value: on }); }
    catch (err) { console.error("AFTI | W.Light | horario", err); }
  }
}
