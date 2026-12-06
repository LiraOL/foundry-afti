/**
 * Acciones reutilizables: {type, target?, value?}. Las ejecuta un GM.
 * Tipos base: door, light, sound, token, macro, chat, journal.
 */
export function createActions() {
  const handlers = new Map();
  const SRC = { afti: { source: "afti-core" } };

  const actions = {
    register(type, handler, { label, icon } = {}) {
      handlers.set(type, { handler, label: label ?? type, icon: icon ?? "fa-solid fa-bolt" });
    },
    types() {
      return [...handlers.entries()].map(([type, h]) => ({ type, label: h.label, icon: h.icon }));
    },
    has(type) { return handlers.has(type); },

    /** Ejecuta una acción o un array de acciones. En jugadores, la pide al GM. */
    async run(action, context = {}) {
      if (Array.isArray(action)) {
        const results = [];
        for (const a of action) results.push(await actions.run(a, context));
        return results;
      }
      if (!action?.type) return null;
      if (!game.user.isGM) {
        return AFTI.core.askGM("afti-core.runAction", { action, context: sanitize(context) });
      }
      const h = handlers.get(action.type);
      if (!h) {
        ui.notifications.warn(game.i18n.format("AFTI.CORE.UnknownAction", { type: action.type }));
        return null;
      }
      try {
        const result = await h.handler(action, context);
        Hooks.callAll("afti.core.action", action, context, result);
        return result ?? true;
      } catch (err) {
        console.error("AFTI | error en la acción", action, err);
        ui.notifications.error(`${action.type}: ${err.message}`);
        return null;
      }
    }
  };

  function sanitize(ctx) {
    try { return JSON.parse(JSON.stringify(ctx)); } catch { return {}; }
  }

  async function doc(uuid, documentName) {
    const d = await AFTI.core.utils.fromUuid(uuid);
    if (!d) throw new Error(game.i18n.format("AFTI.CORE.NotFound", { uuid }));
    if (documentName && d.documentName !== documentName) throw new Error(`${uuid} no es ${documentName}`);
    return d;
  }

  const bool = v => v === true || v === "true" || v === "on" || v === 1 || v === "1";

  actions.register("door", async ({ target, value }) => {
    const wall = await doc(target, "Wall");
    const S = CONST.WALL_DOOR_STATES;
    let ds = { open: S.OPEN, close: S.CLOSED, closed: S.CLOSED, lock: S.LOCKED, locked: S.LOCKED, unlock: S.CLOSED }[value];
    if (value === "toggle") ds = wall.ds === S.OPEN ? S.CLOSED : S.OPEN;
    if (ds === undefined) throw new Error(`door: valor ${value}`);
    return wall.update({ ds }, SRC);
  }, { label: "AFTI.CORE.Action.door", icon: "fa-solid fa-door-open" });

  actions.register("light", async ({ target, value }) => {
    const light = await doc(target, "AmbientLight");
    const on = value === "toggle" ? light.hidden : bool(value);
    return light.update({ hidden: !on }, SRC);
  }, { label: "AFTI.CORE.Action.light", icon: "fa-solid fa-lightbulb" });

  actions.register("sound", async ({ target, value }) => {
    const sound = await doc(target, "AmbientSound");
    const on = value === "toggle" ? sound.hidden : bool(value);
    return sound.update({ hidden: !on }, SRC);
  }, { label: "AFTI.CORE.Action.sound", icon: "fa-solid fa-volume-high" });

  actions.register("token", async ({ target, value }) => {
    const token = await doc(target, "Token");
    if (value === "show") return token.update({ hidden: false }, SRC);
    if (value === "hide") return token.update({ hidden: true }, SRC);
    if (value && typeof value === "object" && Number.isFinite(value.x)) {
      return token.update({ x: value.x, y: value.y }, { ...SRC, animate: false });
    }
    throw new Error(`token: valor ${JSON.stringify(value)}`);
  }, { label: "AFTI.CORE.Action.token", icon: "fa-solid fa-user" });

  actions.register("macro", async ({ target, value }, context) => {
    const macro = await doc(target, "Macro");
    const args = (value && typeof value === "object") ? value : {};
    return macro.execute({ ...args, aftiContext: context });
  }, { label: "AFTI.CORE.Action.macro", icon: "fa-solid fa-code" });

  actions.register("chat", async ({ value }, context) => {
    const content = String(value ?? "");
    if (!content) return null;
    const speaker = context?.speaker ?? ChatMessage.getSpeaker({ alias: context?.alias ?? "Afti" });
    return ChatMessage.create({ content, speaker });
  }, { label: "AFTI.CORE.Action.chat", icon: "fa-solid fa-comment" });

  // Muestra el texto de una página de diario a los usuarios indicados (o a todos).
  actions.register("journal", async ({ target, value }, context) => {
    const page = await doc(target);
    const html = page.text?.content ?? page.content ?? "";
    const enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { secrets: false });
    const users = Array.isArray(value) ? value : (context?.userId ? [context.userId] : null);
    AFTI.core.broadcast("afti-core.showText", { title: page.name, html: enriched, users });
    return true;
  }, { label: "AFTI.CORE.Action.journal", icon: "fa-solid fa-book-open" });

  return actions;
}
