/**
 * Luz para leer, en la casilla del token del lector.
 *   bright: se lee bien · dim: más oscuro y teñido por la luz · dark: negro (solo se ve la tinta que brilla)
 *   grey: a oscuras con visión en la oscuridad, en blanco y negro.
 * Con una antorcha o una hoguera (luz animada de fuego) la página parpadea.
 * La luz de la escena es la que está guardada (_source), no la que se dibuja en cada navegador: el destello de un
 * relámpago (W.Weather) cambia un momento hasta los datos de la escena en memoria, y así nunca deja leer.
 */
import { MODULE_ID, tokenOf } from "./books.js";

const FIRE = new Set(["torch", "flame", "fairy", "witchwave"]);
const NORMAL = Object.freeze({ mode: "bright", flicker: false, color: null });

export function darkvisionOf(actor) {
  const s = actor?.system?.attributes?.senses;
  return Number(s?.ranges?.darkvision ?? s?.darkvision ?? 0) || 0;
}

/** Oscuridad y luz global de la escena, tal como están guardadas (con la noche de W.Light, que corta la luz global). */
function sceneLight(scene = canvas.scene) {
  const env = scene?._source?.environment ?? scene?.environment ?? {}, g = env.globalLight ?? {};
  const darkness = Number(env.darknessLevel) || 0;
  let max = g.darkness?.max ?? 1;
  const night = AFTI.wlight?.night;
  if (night?.applies?.(scene) && night.threshold) max = Math.min(max, night.threshold() - 0.0001);
  return { darkness, global: !!g.enabled && darkness >= (g.darkness?.min ?? 0) && darkness <= max };
}

/** Luz en un punto: { level, flicker, color }. */
export function lightAt(point) {
  const { darkness, global } = sceneLight();
  const gl = canvas.environment?.globalLightSource;
  if (global || darkness < 0.35) return { level: "bright", flicker: false, color: null };
  let level = darkness < 0.7 ? "dim" : "dark", best = null, bestD = Infinity;
  for (const src of canvas.effects?.lightSources ?? []) {
    if (!src.active || src.isPreview || src.data?.disabled || src === gl) continue;
    if (!src.shape?.contains?.(point.x, point.y)) continue;
    const d = Math.hypot(point.x - src.data.x, point.y - src.data.y);
    const bright = d <= (src.data.bright ?? 0);
    if (bright) level = "bright";
    else if (level === "dark") level = "dim";
    // La luz que manda es la más cercana relativa a su alcance.
    const rel = d / Math.max(1, src.data.dim || src.data.bright || 1);
    if (rel < bestD) { bestD = rel; best = src; }
  }
  const anim = best?.data?.animation?.type;
  return {
    level,
    flicker: !!best && FIRE.has(anim),
    color: best?.data?.color ? foundry.utils.Color.from(best.data.color).css : (best ? "#ffb35a" : null)
  };
}

/** Cómo ve la página este personaje ahora mismo: { mode, flicker, color }. */
export function readingLight(actor) {
  if (!game.settings.get(MODULE_ID, "needLight") || !canvas?.ready || !canvas.scene) return NORMAL;
  const token = tokenOf(actor);
  if (!token) return NORMAL;                            // sin token en la escena que se ve, no se puede saber
  if (game.user.isGM && !canvas.tokens.controlled.includes(token)) return NORMAL;
  const { level, flicker, color } = lightAt(token.center);
  const dv = darkvisionOf(actor) > 0;
  if (level === "bright") return { mode: "bright", flicker, color: flicker ? color : null };
  if (level === "dim") return { mode: dv ? "bright" : "dim", flicker, color };
  return { mode: dv ? "grey" : "dark", flicker: false, color: null };
}

/** Avisa (con poco retraso) cuando puede haber cambiado la luz. Devuelve la función para dejar de escuchar. */
export function watchLight(fn) {
  const soon = foundry.utils.debounce(fn, 120);
  const ids = [
    ["lightingRefresh", soon], ["refreshToken", soon], ["updateAmbientLight", soon], ["createAmbientLight", soon],
    ["deleteAmbientLight", soon], ["controlToken", soon], ["canvasReady", soon], ["afti.wlight.vision", soon]
  ].map(([h, f]) => [h, Hooks.on(h, f)]);
  return () => { for (const [h, id] of ids) Hooks.off(h, id); };
}
