/**
 * Aviso animado de dinero: al cambiar las monedas de un personaje aparece la diferencia
 * (+5 po) durante un segundo y después el total cuenta hacia arriba o hacia abajo.
 * El dibujo y la animación son del núcleo (AFTI.core.ui.counter).
 */
import { MODULE_ID, COINS, toCopper, coinValues } from "./api.js";

const snapshots = new Map();  // actorId -> monedas conocidas
const setting = k => game.settings.get(MODULE_ID, k);
const abbr = k => game.i18n.localize(CONFIG.DND5E?.currencies?.[k]?.abbreviation ?? k);
const gold = money => toCopper(money) / (coinValues().gp || 100);

function coinsOf(actor) {
  const c = actor?.system?.currency ?? {};
  return Object.fromEntries(COINS.map(k => [k, Number(c[k]) || 0]));
}

/** ¿Este cliente debe ver el aviso de ese actor? */
function wants(actor) {
  const mode = setting("hud");
  if (mode === "off" || !actor?.hasPlayerOwner || actor.isToken) return false;
  if (game.user.isGM) return mode === "all" || mode === "mine";   // el GM ve el del grupo
  return mode === "all" || actor.isOwner;
}

const ting = o => AFTI.core.audio.ting({ ...o, volume: (o.volume ?? 1) * setting("hudVolume") });

/** Sube: dos notas hacia arriba. Baja: una nota más grave. */
function chime(up) {
  if (up) { ting({ freq: 1760 }); ting({ freq: 2350, delay: 0.07, volume: 0.8 }); }
  else ting({ freq: 1180, volume: 0.8 });
}

function show(actor, before, after) {
  const delta = COINS.map(k => [k, after[k] - before[k]]).filter(([, v]) => v);
  if (!delta.length) return;
  const from = gold(before), to = gold(after);
  const decimals = [from, to].some(n => !Number.isInteger(Math.round(n * 100) / 100)) ? 2 : 0;
  const esc = AFTI.core.utils.escape;
  AFTI.core.ui.counter({
    id: `wallet.${actor.id}`, img: actor.img, name: actor.name, from, to,
    delta: delta.map(([k, v]) => `<span class="coin-${k}">${v > 0 ? "+" : "−"}${Math.abs(v)} ${esc(abbr(k))}</span>`).join(" "),
    icon: "fa-solid fa-coins", unit: abbr("gp"),
    format: n => n.toLocaleString(game.i18n.lang, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    sound: chime, tick: up => ting({ freq: up ? 2600 : 1500, volume: 0.25 })
  });
}

/* ------------------------------------------------------------------ */

export function initHud() {
  for (const a of game.actors) if (a.hasPlayerOwner) snapshots.set(a.id, coinsOf(a));

  Hooks.on("updateActor", (actor, changes) => {
    if (!foundry.utils.hasProperty(changes, "system.currency")) return;
    const after = coinsOf(actor);
    const before = snapshots.get(actor.id);
    snapshots.set(actor.id, after);
    if (!before || !wants(actor)) return;
    show(actor, before, after);
  });
  Hooks.on("createActor", actor => snapshots.set(actor.id, coinsOf(actor)));
}

/** Prueba visual: `AFTI.wallet.preview(actor, {gp: 5})`. */
export function preview(actor, delta = { gp: 5 }) {
  const before = coinsOf(actor);
  const after = { ...before };
  for (const k of COINS) after[k] = Math.max(0, before[k] + (Number(delta[k]) || 0));
  show(actor, before, after);
}
