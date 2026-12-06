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

const suppressors = region => region.behaviors.filter(b => b.type === "suppressWeather");

/** ¿Esa región es un interior ahora mismo? (tiene «Suprimir clima» activo) */
export const isIndoorRegion = region => suppressors(region).some(b => !b.disabled);

/** Regiones de interior de la escena: las que tienen «Suprimir clima» activo. */
export function indoorRegions(scene = canvas.scene) {
  return (scene?.regions ?? []).filter(isIndoorRegion);
}

/**
 * Regiones de la escena para el panel del GM.
 * - zones: las que son o han sido interior; own = solo sirven para eso (se pueden borrar sin perder nada más).
 * - others: el resto (trampas, sonidos…), que también se pueden marcar como interior.
 */
export function regionList(scene = canvas.scene) {
  const zones = [], others = [];
  for (const region of scene?.regions ?? []) {
    const n = suppressors(region).length;
    const row = {
      region, on: isIndoorRegion(region), own: n > 0 && n === region.behaviors.size,
      parts: region.shapes.filter(s => !s.hole).length
    };
    if (n) zones.push(row);
    else if (!region.behaviors.some(b => b.type.startsWith("afti-binteract."))) others.push(row);      // placas y trampas: no pintan nada aquí
  }
  return { zones, others };
}

/** Nombre libre para una zona nueva: «Interior 1», «Interior 2»… */
function zoneName(scene) {
  const base = game.i18n.localize("AFTI.WWEATHER.IndoorZone");
  const used = new Set(scene.regions.map(r => r.name));
  let i = 1;
  while (used.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

/** Marca o desmarca una región como interior. Al desmarcarla solo se desactiva «Suprimir clima»: la región no se borra. */
export async function setIndoor(region, on = true) {
  if (!region) return region;
  const list = suppressors(region);
  if (!on) {
    const updates = list.filter(b => !b.disabled).map(b => ({ _id: b.id, disabled: true }));
    if (updates.length) await region.updateEmbeddedDocuments("RegionBehavior", updates);
    return region;
  }
  if (isIndoorRegion(region)) return region;
  if (list.length) {
    await region.updateEmbeddedDocuments("RegionBehavior", [{ _id: list[0].id, disabled: false }]);
    return region;
  }
  await region.createEmbeddedDocuments("RegionBehavior", [{ type: "suppressWeather", name: game.i18n.localize("AFTI.WWEATHER.IndoorZone") }]);
  if (!region.name || /^(Region|Región)/i.test(region.name)) await region.update({ name: zoneName(region.parent), color: "#d9a441" });
  return region;
}

/** Convierte una región en interior. */
export const makeIndoor = region => setIndoor(region, true);

/** Selecciona una región en el mapa (capa de regiones, herramienta de selección) y centra la vista en ella. */
export async function selectRegion(region, { pan = true } = {}) {
  if (!canvas.ready || region?.parent !== canvas.scene) return;
  cancelDraw();
  await ui.controls.activate({ control: "regions", tool: "select" });
  const object = region.object;
  if (!object) return;
  object.control({ releaseOthers: true });
  if (pan) AFTI.core.ui.mapFocus(true);
  if (pan) await canvas.animatePan({ x: object.center.x, y: object.center.y, duration: 400 });
}

/**
 * Separa una región con varias partes en una región por parte, con los mismos comportamientos.
 * La original se queda con la primera parte (así no se rompe nada que apunte a ella).
 */
export async function splitRegion(region) {
  const src = region.toObject();
  const solid = src.shapes.filter(s => !s.hole);
  if (solid.length < 2) return [region];
  cancelDraw();
  const only = part => foundry.utils.deepClone(src.shapes.filter(s => s === part || s.hole));
  const { _id, _shapeConstraints, shapes, behaviors, ...base } = src;
  const data = solid.slice(1).map((part, i) => ({
    ...foundry.utils.deepClone(base), name: `${src.name} (${i + 2})`, shapes: only(part),
    behaviors: behaviors.map(({ _id: id, ...b }) => foundry.utils.deepClone(b))
  }));
  const made = await region.parent.createEmbeddedDocuments("Region", data);
  if (made.length !== data.length) return [region, ...made];   // algo lo impidió: la original no se toca
  await region.update({ shapes: only(solid[0]) });
  return [region, ...made];
}

let pendingDraw = null;
/** Olvida el «dibujar interior» pendiente. */
export function cancelDraw() {
  if (pendingDraw === null) return;
  Hooks.off("createRegion", pendingDraw);
  pendingDraw = null;
  AFTI.core.ui.mapFocus(false);
}

/** GM: activa la herramienta de regiones; la próxima región que dibuje será un interior nuevo e independiente. */
export async function drawIndoor() {
  if (!game.user.isGM || !canvas.ready) return;
  cancelDraw();
  AFTI.core.ui.mapFocus(true);
  await ui.controls.activate({ control: "regions", tool: "rectangle" });
  // Con una región seleccionada (o su ventana abierta), Foundry añade el dibujo a esa región en vez de crear otra.
  canvas.regions.releaseAll();
  for (const r of canvas.regions.placeables) if (r.sheet.rendered) await r.sheet.close();
  pendingDraw = Hooks.on("createRegion", async (region, options, userId) => {
    if (userId !== game.user.id) return;
    cancelDraw();
    await setIndoor(region, true);
    await selectRegion(region, { pan: false });     // deja la herramienta de selección: ya se puede pinchar cualquier zona
    ui.notifications.info(game.i18n.localize("AFTI.WWEATHER.IndoorCreated"));
  });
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
