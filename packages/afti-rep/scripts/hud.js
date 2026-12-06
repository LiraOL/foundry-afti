/**
 * Aviso animado de reputación: al subir o bajar aparece la diferencia (+5) durante un segundo
 * y después el valor, la barra y el nivel se mueven hasta el nuevo. Igual que el de Wallet.
 */
import * as R from "./api.js";

const ting = o => AFTI.core.audio.ting({ length: 0.5, partials: [[1, 1], [2, 0.3], [3, 0.12]], ...o, volume: (o.volume ?? 1) * R.setting("hudVolume") });

/** Sube: acorde cálido hacia arriba. Baja: dos notas hacia abajo. */
function chord(up) {
  const notes = up ? [523, 659, 784] : [494, 392];
  notes.forEach((freq, i) => ting({ freq, delay: i * 0.09, volume: 0.9 }));
}

/** ¿Este cliente debe ver el aviso? */
function wants({ key, actor, party }) {
  const mode = R.setting("hud");
  if (mode === "off" || !R.isVisible(key)) return false;
  return R.concerns({ actor, party }) || (mode === "all" && !(party && !R.concerns({ party })));      // nunca lo de otro grupo
}

export function showChange(data) {
  const { key, value, from, delta, actor } = data;
  if (!wants(data)) return;
  // Un cambio del grupo se muestra a cada jugador con la reputación de su personaje.
  const mine = !game.user.isGM && !actor ? game.user.character : null;
  const to = mine ? R.get(key, mine) : value;
  const start = mine ? R.clamp(to - (value - from)) : from;
  const who = actor ? game.actors.get(actor)?.name : data.party && game.user.isGM && AFTI.core.parties.many() ? AFTI.core.parties.get(data.party)?.name : "";
  AFTI.core.ui.counter({
    id: `rep.${key}.${actor ?? data.party ?? ""}`, img: R.imgOf(key), name: who ? `${R.labelOf(key)} · ${who}` : R.labelOf(key),
    delta: `<i class="fa-solid ${delta > 0 ? "fa-arrow-trend-up" : "fa-arrow-trend-down"}"></i> ${delta > 0 ? "+" : "−"}${Math.abs(delta)} ${game.i18n.localize("AFTI.REP.Title").toLowerCase()}`,
    from: start, to, icon: "fa-solid fa-handshake", bar: { min: R.MIN, max: R.MAX },
    badge: v => { const id = R.tier(v); return { text: R.tierLabel(id), cls: `tier-${id}` }; },
    format: v => { const n = Math.round(v); return n < 0 ? `−${-n}` : String(n); },
    sound: chord, tick: up => ting({ freq: up ? 1046 : 587, length: 0.12, volume: 0.2 })
  });
}
