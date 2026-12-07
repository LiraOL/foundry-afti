/** Qué personaje lleva el jugador y cuál es su token en esta escena. */
let chosen = null;      // elegido a mano en la hoja del personaje

export function heroes() {
  const list = game.actors.filter(a => a.isOwner && (a.type === "character" || a === game.user.character));
  if (game.user.isGM) return canvas.tokens?.controlled[0]?.actor ? [canvas.tokens.controlled[0].actor] : list;
  return list.sort((a, b) => (b === game.user.character) - (a === game.user.character) || a.name.localeCompare(b.name));
}

export function hero() {
  if (chosen) {
    const a = fromUuidSync(chosen);
    if (a?.isOwner) return a;
    chosen = null;
  }
  const t = canvas.tokens?.controlled[0];
  if (t?.actor?.isOwner && (game.user.isGM || t.actor.type === "character" || !game.user.character)) return t.actor;
  return game.user.character ?? heroes()[0] ?? null;
}

export function choose(actor) {
  chosen = actor?.uuid ?? null;
  const t = myToken();
  if (t) t.control({ releaseOthers: true });
}

export function myToken() {
  if (!canvas?.ready) return null;
  const a = hero(), own = canvas.tokens.controlled.find(t => t.isOwner && (!a || t.actor === a));
  return own ?? a?.getActiveTokens(true)[0] ?? canvas.tokens.controlled[0] ?? null;
}
