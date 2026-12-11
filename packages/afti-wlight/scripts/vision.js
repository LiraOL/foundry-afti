import { MODULE_ID } from "./api.js";

/*
 * Noche: con la escena a oscuras, la luz global no cuenta y cada personaje ve según su ficha.
 * Sin visión en la oscuridad solo ve lo que esté iluminado; con ella ve hasta su alcance, en blanco y negro.
 * Todo se calcula en cada cliente, sin cambiar los tokens ni la escena.
 */

/** Modos de visión del token que la regla puede sustituir. Los demás (temblores, amplificar luz…) se respetan. */
const OWN_MODES = new Set(["", "basic", "darkvision", "monochromatic"]);
const GRAY_MODES = new Set(["darkvision", "monochromatic"]);

export const threshold = () => Math.clamp(Number(game.settings.get(MODULE_ID, "nightFrom")) || 0.7, 0.05, 1);

/** ¿Se aplica la regla en esta escena? La casilla de la escena manda sobre el ajuste del mundo. */
export function applies(scene = canvas.scene) {
  if (!scene?.tokenVision || game.system.id !== "dnd5e") return false;
  return scene.flags?.[MODULE_ID]?.night ?? game.settings.get(MODULE_ID, "night");
}

/** ¿Es de noche (o está a oscuras) en ese punto de la escena que se ve? */
export function isNight(point = null) {
  if (!applies()) return false;
  const from = threshold();
  if ((canvas.environment?.darknessLevel ?? 0) >= from) return true;
  // Una región más oscura que la escena (una cueva de día) también cuenta para quien está dentro.
  try { return !!point && canvas.effects.getDarknessLevel(point) >= from; } catch { return false; }
}

/** Alcances de la ficha en las unidades de la escena: en gris (visión en la oscuridad, vista ciega) y en color (visión verdadera). */
function senses(actor) {
  const s = actor?.system?.attributes?.senses;
  if (!s) return null;
  const ranges = s.ranges ?? s;
  const to = canvas.scene?.grid.units;
  const range = key => {
    const value = Math.max(0, Number(ranges[key]) || 0);
    if (!value || !s.units || !to || s.units === to) return value;
    const known = CONFIG.DND5E?.movementUnits ?? {};
    return s.units in known && to in known ? dnd5e.utils.convertLength(value, s.units, to, { strict: false }) : value;
  };
  return { gray: Math.max(range("darkvision"), range("blindsight")), color: range("truesight") };
}

/** Lo que ve un personaje a oscuras: `{range, gray}`, o null si la regla no le afecta. */
export function darkSight(tokenDoc) {
  const s = senses(tokenDoc?.actor);
  const mode = tokenDoc?.sight?.visionMode ?? "";
  if (!s || !OWN_MODES.has(mode)) return null;
  // Un token puesto a mano con visión en la oscuridad vale aunque la ficha no la tenga.
  const gray = Math.max(s.gray, GRAY_MODES.has(mode) ? Number(tokenDoc.sight.range) || 0 : 0);
  return s.color && s.color >= gray ? { range: s.color, gray: false } : { range: gray, gray: gray > 0 };
}

/** Visión nocturna de un token en el mapa, o null si ahora ve con su configuración normal. */
function nightSight(token) {
  return isNight(token.document.getVisionOrigin?.() ?? token.center) ? darkSight(token.document) : null;
}

const same = (a, b) => a?.range === b?.range && a?.gray === b?.gray;

let wasNight = null;

/** Vuelve a calcular la visión de los tokens a los que les haya cambiado. */
export function refresh() {
  if (!canvas.ready) return;
  // La oscuridad cambia poco a poco: se avisa a los paneles cuando de verdad se hace de noche o de día.
  const night = isNight();
  // El destello de un relámpago no cuenta como amanecer.
  if (night !== wasNight && !AFTI.wweather?.flashState?.()) { wasNight = night; Hooks.callAll("afti.wlight.vision"); }
  for (const token of canvas.tokens.placeables) {
    if (token.vision && !same(token._aftiNight, nightSight(token) ?? undefined)) token.initializeVisionSource();
  }
}
export const refreshSoon = foundry.utils.debounce(refresh, 100);

/** Cambió la regla (ajuste o escena): la luz global también depende de ella. */
export function reset() {
  if (!canvas.ready) return;
  canvas.environment.initialize();
  refresh();
}

/** Se llama en «init», antes de que Foundry cree el lienzo. */
export function patchGlobalLight() {
  const Base = CONFIG.Canvas.globalLightSourceClass;
  CONFIG.Canvas.globalLightSourceClass = class AftiGlobalLightSource extends Base {
    /** @override */
    _initialize(data) {
      super._initialize(data);
      if (!applies()) return;
      const { min = 0, max = 1 } = this.data.darkness ?? {};
      this.data.darkness = { min, max: Math.min(max, threshold() - 0.0001) };
    }
  };
}

/** Se llama en «setup»: visión del token y detección de otros tokens. */
export function patchVision() {
  const adjust = function (data) {
    try {
      const night = nightSight(this);
      this._aftiNight = night ?? undefined;
      if (!night) return data;
      data.radius = this.getLightRadius(night.range);
      if (night.gray) {
        data.visionMode = "darkvision";
        Object.assign(data, CONFIG.Canvas.visionModes.darkvision?.vision?.defaults ?? { saturation: -1 });
      } else if (GRAY_MODES.has(data.visionMode)) {
        data.visionMode = "basic";
        data.saturation = 0;
      }
    } catch (err) { console.error("AFTI | W.Light | visión", err); }
    return data;
  };
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, "CONFIG.Token.objectClass.prototype._getVisionSourceData", function (fn, ...args) { return adjust.call(this, fn(...args)); }, "WRAPPER");
  } else {
    const proto = CONFIG.Token.objectClass.prototype;
    const original = proto._getVisionSourceData;
    proto._getVisionSourceData = function (...args) { return adjust.call(this, original.apply(this, args)); };
  }
  // La detección usa el alcance guardado en el token: aquí se cambia por el de la noche.
  const basic = CONFIG.Canvas.detectionModes.basicSight;
  const test = basic.testVisibility;
  basic.testVisibility = function (source, mode, config) {
    const night = source.object?._aftiNight;
    return test.call(this, source, night ? { ...mode, range: night.range } : mode, config);
  };
}
