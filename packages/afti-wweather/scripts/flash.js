/**
 * De noche, el destello de un relámpago deja ver durante un instante lo que hay al aire libre: la escena se ve como de día,
 * en color, y vuelve a oscurecerse. Todo pasa en este navegador, sin tocar la escena:
 * - no queda en la niebla de guerra (Foundry no guarda lo explorado mientras dura) ni en la memoria de B.Fog;
 * - quien está escondido sigue escondido: B.Hide mira la luz que había antes del destello.
 */
import { MODULE_ID } from "./api.js";
import { isInsideNow } from "./effects.js";

const LIT_MS = 1000;      // lo que dura la luz
const GUARD_MS = 400;     // y un poco más, mientras se redibuja todo a oscuras

let state = null, timer = null;

/** Mientras dura el destello (y un momento después): la luz de antes, `{ darkness, globalLight }`. Si no, null. */
export const flashState = () => state;

const setting = key => game.settings.get(MODULE_ID, key);

function isNight() {
  const dark = canvas.environment?.darknessLevel ?? 0;
  return !!AFTI.wlight?.night?.isNight?.() || dark >= 0.5;
}

/** ¿La luz global de la escena ilumina ahora? Igual que lo calcula B.Hide. */
function globalLightNow() {
  const gl = canvas.environment?.globalLightSource, d = canvas.environment?.darknessLevel ?? 0;
  return !!gl?.active && d >= (gl.data.darkness?.min ?? 0) && d <= (gl.data.darkness?.max ?? 1);
}

/** El relámpago ilumina la escena en este navegador, si es de noche y el personaje que se sigue está al aire libre. */
export function lightUp() {
  if (!canvas.ready || !canvas.scene?.tokenVision || !setting("flashVision") || document.hidden) return;
  if (state?.lit) {                       // otro relámpago encima del anterior: dura un poco más
    clearTimeout(timer);
    timer = setTimeout(darken, LIT_MS);
    return;
  }
  if (!isNight() || isInsideNow()) return;
  clearTimeout(timer);
  state = { lit: true, darkness: canvas.environment.darknessLevel, globalLight: globalLightNow() };
  if (setting("reduceFlashes")) AFTI.wlight?.night?.fade?.(0.5);
  canvas.environment.initialize({ aftiFlash: "on", environment: { darknessLevel: 0, globalLight: { enabled: true } } });
  timer = setTimeout(darken, LIT_MS);
}

function darken() {
  clearTimeout(timer);
  if (!state?.lit) return;
  state.lit = false;
  if (canvas.ready) {
    try { AFTI.wlight?.night?.fade?.(setting("reduceFlashes") ? 1.2 : 0.6); } catch (err) { console.warn("AFTI | W.Weather | destello", err); }
    canvas.environment.initialize({ aftiFlash: "off", environment: { darknessLevel: canvas.scene._source.environment.darknessLevel } });
  }
  timer = setTimeout(() => { state = null; }, GUARD_MS);
}

/** Al cambiar de escena, sin esperar. */
export function stopFlash() {
  clearTimeout(timer);
  state = null;
}

/** Mientras hay luz, Foundry no guarda lo que se ve en la niebla de guerra. Se llama en «setup». */
export function patchFog() {
  const Fog = CONFIG.Canvas.fogManager;
  if (!Fog || Fog.prototype.aftiFlash) return;
  const commit = Fog.prototype.commit;
  Fog.prototype.commit = function (...args) {
    if (state) return;
    return commit.apply(this, args);
  };
  Fog.prototype.aftiFlash = true;
}
