/** Efectos de sonido puntuales para todos los clientes (acción «Reproducir un sonido»). */
const MODULE_ID = "afti-core";
const EVENT = `${MODULE_ID}.effect`;
const NAMES = ["bell", "bigbell", "alarm", "click", "stone", "dart", "magic", "gong"];
const file = n => `modules/${MODULE_ID}/sounds/${n}.wav`;

export const DEFAULT_SOUND = file(NAMES[0]);
export const PRESETS = () => NAMES.map(n => ({ value: file(n), label: game.i18n.localize(`AFTI.CORE.Sound.${n}`) }));
export const HEAR = () => ["scene", "near", "trigger", "all"].map(v => ({ value: v, label: game.i18n.localize(`AFTI.CORE.Hear.${v}`) }));

/**
 * @param {object} o
 * @param {string} o.src
 * @param {number} [o.volume=0.8]
 * @param {"scene"|"near"|"trigger"|"all"} [o.hear="scene"]
 * @param {number} [o.range=12]     casillas, con hear: "near" (más bajo cuanto más lejos)
 * @param {{x,y}} [o.point]         de dónde viene
 * @param {string} [o.scene]        id o UUID de la escena
 * @param {string[]|null} [o.users]
 */
export function playEffect({ src, volume = 0.8, hear = "scene", range = 12, point = null, scene = canvas.scene?.id, users = null }) {
  AFTI.core.broadcast(EVENT, { src, volume, hear, range, point, scene: scene?.split(".").at(-1), users });
  return true;
}

/** Cuánto oye este cliente: 0 a 1. */
function loudness({ hear, range, point, scene, users }) {
  if (hear === "all") return 1;
  if (hear === "trigger") return !users || users.includes(game.user.id) ? 1 : 0;
  if (canvas.scene?.id !== scene) return 0;
  if (hear !== "near" || !point || game.user.isGM) return 1;
  const mine = canvas.tokens.controlled.length ? canvas.tokens.controlled : canvas.tokens.placeables.filter(t => t.document.isOwner);
  const d = Math.min(...mine.map(t => Math.hypot(t.center.x - point.x, t.center.y - point.y) / canvas.grid.size));
  return d <= range ? 1 - 0.75 * (d / range) : 0;
}

export function initEffects() {
  game.settings.register(MODULE_ID, "effectsVolume", {
    name: "AFTI.CORE.Settings.effectsVolume.name", hint: "AFTI.CORE.Settings.effectsVolume.hint",
    scope: "client", player: true, config: true, type: Number, default: 0.8, range: { min: 0, max: 1, step: 0.05 }
  });
  AFTI.core.on(EVENT, (data, { user }) => {
    if (!user?.isGM || !data.src) return;
    const v = Math.clamp((Number(data.volume) || 0) * loudness(data) * game.settings.get(MODULE_ID, "effectsVolume"), 0, 1);
    // Con el sonido aún bloqueado por el navegador no se guarda para después: sonaría a destiempo.
    if (v > 0 && !game.audio.locked) foundry.audio.AudioHelper.play({ src: data.src, volume: v, channel: "environment", loop: false }, false);
    Hooks.callAll("afti.core.effect", data, v);
  });
}
