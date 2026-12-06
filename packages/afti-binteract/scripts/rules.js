/** Reglas comunes de los eventos: a quién afectan y freno a los que se disparan unos a otros sin fin. */
const runs = new Map();      // clave -> instantes de las últimas ejecuciones
const MAX = 6, WINDOW = 4000;

/** ¿Ese actor cuenta? who: all, players (personajes de jugadores) o npcs. */
export function who(rule, actor) {
  if (!rule || rule === "all") return true;
  const pc = !!actor?.hasPlayerOwner;
  return rule === "players" ? pc : !pc;
}

/** false si el mismo evento se ha repetido demasiado en pocos segundos (bucle de acciones). */
export function guard(key) {
  const now = Date.now();
  const list = (runs.get(key) ?? []).filter(t => now - t < WINDOW);
  if (list.length >= MAX) {
    ui.notifications.warn(game.i18n.localize("AFTI.BINTERACT.Loop"));
    return false;
  }
  runs.set(key, [...list, now]);
  return true;
}
