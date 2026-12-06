export const MODULE_ID = "afti-wweather";
export const TYPES = ["clear", "fog", "rain", "storm", "snow"];
export const ICONS = {
  clear: "fa-solid fa-sun", fog: "fa-solid fa-smog", rain: "fa-solid fa-cloud-rain",
  storm: "fa-solid fa-cloud-bolt", snow: "fa-solid fa-snowflake"
};
/** Oscuridad extra a intensidad máxima. */
const DARKNESS = { clear: 0, fog: 0.1, rain: 0.15, storm: 0.3, snow: 0.1 };
const SOUND_DIR = `modules/${MODULE_ID}/sounds`;
/** Sonidos por clima. Cada uno tiene su variante de interior («…In»): lo que se oye bajo techo. */
export const SOUND_KEYS = ["clear", "night", "fog", "rain", "storm", "snow", "thunder"];
export const DEFAULT_SOUNDS = {
  clear: `${SOUND_DIR}/ambience.ogg`,
  night: `${SOUND_DIR}/ambience-night.ogg`,
  fog: `${SOUND_DIR}/wind-soft.ogg`,
  rain: `${SOUND_DIR}/rain.ogg`,
  storm: `${SOUND_DIR}/storm.ogg`,
  snow: `${SOUND_DIR}/wind.ogg`,
  thunder: `${SOUND_DIR}/thunder.ogg`,
  clearIn: `${SOUND_DIR}/ambience-in.ogg`,
  nightIn: `${SOUND_DIR}/ambience-night-in.ogg`,
  fogIn: `${SOUND_DIR}/wind-soft-in.ogg`,
  rainIn: `${SOUND_DIR}/rain-in.ogg`,
  stormIn: `${SOUND_DIR}/storm-in.ogg`,
  snowIn: `${SOUND_DIR}/wind-in.ogg`,
  thunderIn: `${SOUND_DIR}/thunder-in.ogg`
};

const DEFAULT_STATE = { global: { type: "clear", intensity: 0.5 }, scenes: {} };

export function state() {
  const s = game.settings.get(MODULE_ID, "state") ?? {};
  return { global: { ...DEFAULT_STATE.global, ...(s.global ?? {}) }, scenes: { ...(s.scenes ?? {}) } };
}

/** ¿La escena no muestra clima? (marcada sin clima, o interior en W.Light) */
export function sceneDisabled(scene) {
  if (!scene) return true;
  return !!scene.getFlag(MODULE_ID, "disabled") || sceneIndoor(scene);
}

/** ¿Escena entera de interior (aquí o en W.Light)? Sin efectos visuales; el clima de fuera se oye desde dentro. */
export function sceneIndoor(scene) {
  return !!(scene?.getFlag(MODULE_ID, "indoor") || scene?.getFlag("afti-wlight", "indoor"));
}

/** Regiones de interior de la escena: las que tienen «Suprimir clima» activo. */
export function indoorRegions(scene = canvas.scene) {
  return (scene?.regions ?? []).filter(r => r.behaviors.some(b => b.type === "suppressWeather" && !b.disabled));
}

/** Convierte una región en interior (añade «Suprimir clima» si no lo tiene). */
export async function makeIndoor(region) {
  if (!region || region.behaviors.some(b => b.type === "suppressWeather")) return region;
  await region.createEmbeddedDocuments("RegionBehavior", [{ type: "suppressWeather", name: game.i18n.localize("AFTI.WWEATHER.IndoorZone") }]);
  if (!region.name || /^(Region|Región)/i.test(region.name)) await region.update({ name: game.i18n.localize("AFTI.WWEATHER.IndoorZone"), color: "#d9a441" });
  return region;
}

let pendingDraw = null;
/** GM: activa la herramienta de regiones; la próxima región que dibuje será un interior. */
export function drawIndoor() {
  if (!game.user.isGM || !canvas.ready) return;
  if (pendingDraw) Hooks.off("createRegion", pendingDraw);
  pendingDraw = Hooks.on("createRegion", (region, options, userId) => {
    if (userId !== game.user.id) return;
    Hooks.off("createRegion", pendingDraw);
    pendingDraw = null;
    makeIndoor(region).then(() => ui.notifications.info(game.i18n.localize("AFTI.WWEATHER.IndoorCreated")));
  });
  ui.controls.activate({ control: "regions", tool: "rectangle" });
  ui.notifications.info(game.i18n.localize("AFTI.WWEATHER.DrawIndoorHint"));
}

function resolve(scene, s = state()) {
  const w = (scene && s.scenes[scene.id]) || s.global;
  return { type: TYPES.includes(w.type) ? w.type : "clear", intensity: Math.clamp(Number(w.intensity ?? 0.5), 0, 1), override: !!(scene && s.scenes[scene.id]) };
}

/** Clima efectivo de una escena: la excepción de la escena o el global. */
export function get(scene = canvas.scene) {
  if (sceneDisabled(scene)) return { type: "clear", intensity: 0, disabled: true };
  return resolve(scene);
}

/**
 * Clima que se oye en la escena. Igual que get(), salvo en los interiores de W.Light:
 * allí se oye el clima de fuera (con la variante de interior). null = silencio (escena marcada «sin clima»).
 */
export function audible(scene = canvas.scene) {
  if (!scene || scene.getFlag(MODULE_ID, "disabled")) return null;
  return { ...resolve(scene), indoorScene: sceneIndoor(scene) };
}

/** Efecto nativo de Foundry para ese clima. */
export function nativeEffect(w) {
  switch (w.type) {
    case "fog": return CONFIG.weatherEffects.fog ? "fog" : "";
    case "rain": return w.intensity >= 0.8 && CONFIG.weatherEffects.rainStorm ? "rainStorm" : "rain";
    case "storm": return "rainStorm";
    case "snow": return w.intensity >= 0.75 && CONFIG.weatherEffects.blizzard ? "blizzard" : "snow";
    default: return "";
  }
}

export function darkness(scene = canvas.scene) {
  const w = get(scene);
  return (DARKNESS[w.type] ?? 0) * (0.5 + 0.5 * w.intensity);
}

/** Cambia el clima (GM). Sin scene: global. Con scene: excepción para esa escena. */
export async function set(type, intensity, { scene = null } = {}) {
  if (!game.user.isGM) throw new Error(game.i18n.localize("AFTI.CORE.OnlyGM"));
  if (!TYPES.includes(type)) throw new Error(`Clima desconocido: ${type}`);
  const s = state();
  const value = { type, intensity: Math.clamp(Number(intensity ?? 0.6), 0, 1) };
  if (scene) s.scenes[scene.id ?? scene] = value;
  else s.global = value;
  await game.settings.set(MODULE_ID, "state", s);
}

/** Quita la excepción de una escena (vuelve al global). */
export async function clearScene(scene) {
  const s = state();
  delete s.scenes[scene.id ?? scene];
  await game.settings.set(MODULE_ID, "state", s);
}

/** Pone el efecto nativo en la escena según el estado (GM activo). */
export async function syncScene(scene) {
  if (!scene || !game.user.isGM) return;
  const w = get(scene);
  const effect = w.disabled ? "" : nativeEffect(w);
  if ((scene.weather ?? "") !== effect) await scene.update({ weather: effect }, { afti: { source: MODULE_ID } });
}

/** ¿El punto está bajo techo? Regiones con el comportamiento nativo «Suprimir clima». */
export function isIndoor(point, scene = canvas.scene) {
  if (!scene || !point) return false;
  const p = { x: point.x, y: point.y, elevation: point.elevation ?? 0 };
  for (const region of scene.regions) {
    const suppress = region.behaviors.some(b => b.type === "suppressWeather" && !b.disabled);
    if (suppress && region.testPoint(p)) return true;
  }
  return false;
}
