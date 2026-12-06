/**
 * Todos los ajustes de Afti Tools en una sola pestaña de «Configurar ajustes».
 *
 * - Cada módulo registra sus ajustes como siempre, en su propio espacio de nombres.
 * - En la ventana de Foundry, todo lo que empieza por «afti-» va a la pestaña «Afti Tools»,
 *   con el nombre del módulo delante («W.Weather · Volumen del clima»).
 * - Los jugadores solo ven los ajustes marcados como preferencia (`player: true` al registrarlos):
 *   volumen, destellos, calidad… Todo lo demás es solo para el GM.
 */
const TAB = { id: "afti-tools", label: "Afti Tools" };
const isAfti = ns => typeof ns === "string" && ns.startsWith("afti-");

/** Nombre corto del módulo (el que usa el registro de AFTI, o el título sin «Afti Tools · »). */
function shortName(namespace) {
  const reg = globalThis.AFTI?.modules?.[namespace];
  if (reg?.name) return reg.name;
  const title = game.modules.get(namespace)?.title ?? namespace;
  return title.replace(/^Afti Tools\s*[·:-]\s*/i, "");
}

/** Se llama al cargar el núcleo: agrupa la pestaña. */
export function patchSettingsConfig() {
  const SC = foundry.applications?.settings?.SettingsConfig;
  if (!SC?.prototype?._categorizeEntry || SC.prototype._aftiPatched) return;
  const original = SC.prototype._categorizeEntry;
  SC.prototype._categorizeEntry = function (namespace) {
    return isAfti(namespace) ? { ...TAB } : original.call(this, namespace);
  };
  SC.prototype._aftiPatched = true;
}

/** En «setup» (todos los ajustes ya registrados y el usuario conocido): etiquetas y visibilidad. */
export function prepareSettings() {
  const isGM = game.user?.isGM ?? false;
  for (const s of game.settings.settings.values()) {
    if (!isAfti(s.namespace) || !s.config) continue;
    if (!isGM && !s.player) {
      s.config = false;
      continue;
    }
    if (!s._aftiLabelled) {
      s.name = `${shortName(s.namespace)} · ${game.i18n.localize(s.name ?? s.key)}`;
      if (s.type instanceof foundry.data.fields.DataField) s.type.label = s.name;
      s._aftiLabelled = true;
    }
  }
  for (const m of game.settings.menus.values()) {
    if (!isAfti(m.namespace) || m._aftiLabelled) continue;
    m.name = `${shortName(m.namespace)} · ${game.i18n.localize(m.name ?? m.key)}`;
    m._aftiLabelled = true;
  }
}
