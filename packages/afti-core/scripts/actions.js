/**
 * Acciones reutilizables: {type, target?, value?}. Las ejecuta un GM.
 * Tipos base: playSound, door, light, sound, token, travel, text, chat, journal, wait, pause, macro.
 *
 * Al registrar un tipo se describe cómo se edita (lo usa action-editor.js):
 *   target: {pick: "door"}            se elige en el mapa (trigger: true admite «quien lo activa»)
 *           {options: () => [...]}    se elige en una lista
 *           {uuid: true}              se arrastra un documento
 *   value:  {options: () => [...]}    lista de valores
 *           {number: {min, max, step}, unit}
 *           {fields: [...]}           formulario; el valor es un objeto
 */
import { playEffect, PRESETS, DEFAULT_SOUND, HEAR } from "./effects.js";
import { travel, companions, placeName } from "./travel.js";

const opts = (prefix, values) => () => values.map(v => ({ value: v, label: game.i18n.localize(`${prefix}.${v}`) }));
const TO = opts("AFTI.CORE.To", ["all", "trigger", "gm"]);

/** Texto corto entre comillas para los resúmenes. */
function quote(text) {
  const t = typeof text === "string" ? text.replace(/<[^>]+>/g, " ").trim() : "";
  return t ? `«${t.length > 30 ? `${t.slice(0, 29)}…` : t}»` : "";
}

export function createActions() {
  const handlers = new Map();
  const stamp = () => ({ afti: { source: "afti-core" } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

  const actions = {
    register(type, handler, { label, icon, target, value, summary } = {}) {
      handlers.set(type, { handler, label: label ?? type, icon: icon ?? "fa-solid fa-bolt", target, value, summary });
    },
    types() {
      return [...handlers.entries()].map(([type, h]) => ({ type, label: h.label, icon: h.icon, target: h.target, value: h.value }));
    },
    has(type) { return handlers.has(type); },
    spec(type) { return handlers.get(type) ?? null; },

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
        ui.notifications.error(`${game.i18n.localize(h.label)}: ${err.message}`);
        return null;
      }
    }
  };

  function sanitize(ctx) {
    try { return JSON.parse(JSON.stringify(ctx)); } catch { return {}; }
  }

  async function doc(uuid, documentName) {
    const d = await AFTI.core.utils.fromUuid(uuid);
    if (!d) throw new Error(uuid ? game.i18n.format("AFTI.CORE.NotFound", { uuid }) : game.i18n.localize("AFTI.CORE.NoTarget"));
    if (documentName && d.documentName !== documentName) throw new Error(`${uuid} no es ${documentName}`);
    return d;
  }

  const bool = v => v === true || v === "true" || v === "on" || v === 1 || v === "1";

  /** Usuarios a los que va algo: null = todos. */
  /** gms: en «quien lo activa», ¿también los GM? (el chat y los sonidos, sí; una ventana de texto solo estorba). */
  async function recipients(to, context, { gms = true } = {}) {
    if (to === "gm") return AFTI.core.utils.gmIds();
    if (to !== "trigger") return null;
    const actor = context?.actor ? await AFTI.core.utils.fromUuid(context.actor) : null;
    const owners = actor?.hasPlayerOwner ? AFTI.core.utils.ownersOf(actor).map(u => u.id) : [];
    const own = [...new Set([...owners, ...(context?.userId ? [context.userId] : [])])];
    return gms || !own.length ? [...new Set([...own, ...AFTI.core.utils.gmIds()])] : own;
  }

  actions.register("playSound", async ({ value }, context) => {
    const v = typeof value === "string" ? { src: value } : (value ?? {});
    if (!v.src) throw new Error(game.i18n.localize("AFTI.CORE.NoSound"));
    return playEffect({ ...v, users: v.hear === "trigger" ? await recipients("trigger", context) : null, scene: context.scene ?? canvas.scene?.id, point: context.point ?? null });
  }, {
    label: "AFTI.CORE.Action.playSound", icon: "fa-solid fa-bell",
    value: { fields: [
      { name: "src", type: "sound", options: PRESETS, initial: DEFAULT_SOUND },
      { name: "volume", type: "range", label: "AFTI.CORE.Field.volume", min: 0.05, max: 1, step: 0.05, initial: 0.8 },
      { name: "hear", type: "select", label: "AFTI.CORE.Field.hear", options: HEAR, initial: "scene" },
      { name: "range", type: "number", label: "AFTI.CORE.Field.range", min: 1, max: 200, initial: 12, when: v => v.hear === "near" }
    ] }
  });

  actions.register("door", async ({ target, value }) => {
    const wall = await doc(target, "Wall");
    const S = CONST.WALL_DOOR_STATES;
    let ds = { open: S.OPEN, close: S.CLOSED, closed: S.CLOSED, lock: S.LOCKED, locked: S.LOCKED, unlock: S.CLOSED }[value];
    if (value === "toggle") ds = wall.ds === S.OPEN ? S.CLOSED : S.OPEN;
    if (ds === undefined) throw new Error(`door: valor ${value}`);
    return wall.update({ ds }, stamp());
  }, {
    label: "AFTI.CORE.Action.door", icon: "fa-solid fa-door-open", target: { pick: "door" },
    value: { options: opts("AFTI.CORE.Door", ["open", "close", "toggle", "lock", "unlock"]) }
  });

  const onOff = () => [
    { value: true, label: game.i18n.localize("AFTI.CORE.OnOff.on") }, { value: false, label: game.i18n.localize("AFTI.CORE.OnOff.off") },
    { value: "toggle", label: game.i18n.localize("AFTI.CORE.OnOff.toggle") }
  ];

  actions.register("light", async ({ target, value }) => {
    const light = await doc(target, "AmbientLight");
    const on = value === "toggle" ? light.hidden : bool(value);
    return light.update({ hidden: !on }, stamp());
  }, { label: "AFTI.CORE.Action.light", icon: "fa-solid fa-lightbulb", target: { pick: "light" }, value: { options: onOff } });

  actions.register("sound", async ({ target, value }) => {
    const sound = await doc(target, "AmbientSound");
    const on = value === "toggle" ? sound.hidden : bool(value);
    return sound.update({ hidden: !on }, stamp());
  }, { label: "AFTI.CORE.Action.sound", icon: "fa-solid fa-volume-high", target: { pick: "sound" }, value: { options: onOff } });

  actions.register("token", async ({ target, value }, context) => {
    const token = await doc(target === "trigger" ? context?.token : target, "Token");
    if (value === "show") return token.update({ hidden: false }, stamp());
    if (value === "hide") return token.update({ hidden: true }, stamp());
    if (value && typeof value === "object" && Number.isFinite(value.x)) {
      // «displace»: aparece allí; no lo paran las paredes ni pisa lo que haya en medio. (Con update() Foundry lo haría andando.)
      return token.move({ x: value.x, y: value.y, action: "displace" }, { ...stamp(), animate: false });
    }
    throw new Error(`token: valor ${JSON.stringify(value)}`);
  }, {
    label: "AFTI.CORE.Action.token", icon: "fa-solid fa-user", target: { pick: "token", trigger: true },
    value: { options: opts("AFTI.CORE.TokenDo", ["show", "hide"]), point: "AFTI.CORE.TokenDo.move" }
  });

  // Quien lo activa pasa a otra escena, solo o con su grupo. Las acciones siguientes cuentan con el token que ha llegado.
  actions.register("travel", async ({ value }, context) => {
    const token = await doc(context?.token, "Token");
    const [first] = await travel(value?.party ? companions(token) : [token], value?.place, { userId: context?.userId });
    if (first && context) Object.assign(context, { token: first.uuid, scene: first.parent.uuid, point: undefined });
    return true;
  }, {
    label: "AFTI.CORE.Action.travel", icon: "fa-solid fa-person-walking-arrow-right", summary: a => (placeName(a.value?.place) ? `→ ${placeName(a.value.place)}` : ""),
    value: { fields: [
      { name: "place", type: "place" },
      { name: "party", type: "checkbox", label: "AFTI.CORE.Travel.Party", initial: false }
    ] }
  });

  actions.register("text", async ({ value }, context) => {
    const v = typeof value === "string" ? { text: value } : (value ?? {});
    if (!v.text) return null;
    const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(String(v.text).replace(/\n/g, "<br>"), { secrets: false });
    AFTI.core.broadcast("afti-core.showText", { title: v.title || game.i18n.localize("AFTI.CORE.Action.text"), html, users: await recipients(v.to, context, { gms: false }) });
    return true;
  }, {
    label: "AFTI.CORE.Action.text", icon: "fa-solid fa-scroll", summary: a => quote(a.value?.title || a.value?.text || a.value),
    value: { fields: [
      { name: "title", type: "text", label: "AFTI.CORE.Field.title" },
      { name: "text", type: "textarea", label: "AFTI.CORE.Field.text" },
      { name: "to", type: "select", label: "AFTI.CORE.Field.to", options: TO, initial: "all" }
    ] }
  });

  actions.register("chat", async ({ value }, context) => {
    const v = value && typeof value === "object" ? value : { text: value };
    const content = String(v.text ?? "");
    if (!content) return null;
    const speaker = context?.speaker ?? ChatMessage.getSpeaker({ alias: context?.alias ?? "Afti" });
    const whisper = await recipients(v.to, context);
    return ChatMessage.create({ content, speaker, ...(whisper ? { whisper } : {}) });
  }, {
    label: "AFTI.CORE.Action.chat", icon: "fa-solid fa-comment", summary: a => quote(a.value?.text ?? a.value),
    value: {
      normalize: v => (v && typeof v === "object" ? v : { text: v ?? "" }),
      fields: [
        { name: "text", type: "textarea", label: "AFTI.CORE.Field.text" },
        { name: "to", type: "select", label: "AFTI.CORE.Field.to", options: TO, initial: "all" }
      ]
    }
  });

  // Muestra el texto de una página de diario a los usuarios indicados (o a todos).
  actions.register("journal", async ({ target, value }, context) => {
    const page = await doc(target);
    const html = page.text?.content ?? page.content ?? "";
    const enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { secrets: false });
    const users = Array.isArray(value) ? value : value === "all" ? null : (context?.userId ? [context.userId] : null);
    AFTI.core.broadcast("afti-core.showText", { title: page.name, html: enriched, users });
    return true;
  }, {
    label: "AFTI.CORE.Action.journal", icon: "fa-solid fa-book-open", target: { uuid: true, hint: "AFTI.CORE.ActionEditor.DropPage" },
    value: { options: () => [{ value: null, label: game.i18n.localize("AFTI.CORE.To.trigger") }, { value: "all", label: game.i18n.localize("AFTI.CORE.To.all") }] }
  });

  actions.register("wait", async ({ value }) => {
    await AFTI.core.utils.sleep(Math.clamp(Number(value) || 0, 0, 60) * 1000);
    return true;
  }, { label: "AFTI.CORE.Action.wait", icon: "fa-solid fa-hourglass-half", summary: a => `${Number(a.value) || 0} s`, value: { number: { min: 0.5, max: 60, step: 0.5 }, unit: "AFTI.CORE.Seconds", initial: 2 } });

  actions.register("pause", async ({ value }) => {
    game.togglePause(value !== "resume", { broadcast: true });
    return true;
  }, { label: "AFTI.CORE.Action.pause", icon: "fa-solid fa-pause", value: { options: opts("AFTI.CORE.Pause", ["pause", "resume"]) } });

  actions.register("macro", async ({ target, value }, context) => {
    const macro = await doc(target, "Macro");
    const args = (value && typeof value === "object") ? value : {};
    return macro.execute({ ...args, aftiContext: context });
  }, { label: "AFTI.CORE.Action.macro", icon: "fa-solid fa-code", target: { uuid: true, hint: "AFTI.CORE.ActionEditor.DropMacro" } });

  return actions;
}
