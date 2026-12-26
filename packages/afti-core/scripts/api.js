import { createActions } from "./actions.js";
import { AudioLayer } from "./audio.js";
import { visibility } from "./visibility.js";
import { tokenActions, popMenu } from "./token-actions.js";
import { renderActionList, describe, summary } from "./action-editor.js";
import { counter, ting } from "./counter.js";
import { pick, pickPoint, drawRect, locate, mapFocus } from "./map-tools.js";
import { search } from "./search.js";
import { movement } from "./movement.js";
import { playEffect } from "./effects.js";
import { actorPanels } from "./panels.js";
import { parties, partyOf } from "./parties.js";
import { pickItems, dropZone } from "./item-picker.js";
import { travel, companions, pickPlace, placeName } from "./travel.js";
import { mobile } from "./mobile/index.js";

export const MODULE_ID = "afti-core";
export const SOCKET = `module.${MODULE_ID}`;

const listeners = new Map();      // evento efímero -> Set<fn>
const layers = new Map();         // id -> AudioLayer
const sections = new Map();       // id -> sección de W.Control
let queue = Promise.resolve();

/** Mensaje recibido por el socket o emitido localmente. */
export function dispatch({ event, data, sender } = {}) {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of set) {
    try { fn(data, { sender, user: game.users.get(sender) }); }
    catch (err) { console.error(`AFTI | error en el oyente de ${event}`, err); }
  }
}

function debugOn() {
  try { return game.settings.get(MODULE_ID, "debug"); } catch { return false; }
}

/** Casillas de un recorrido medido. Sin cuadrícula, Foundry da spaces = 0: se usa la distancia. */
function gridSpaces(path) {
  if (canvas.grid.isGridless || !Number.isFinite(path.spaces)) return path.distance / (canvas.grid.distance || 1);
  return path.spaces;
}

export function createCoreApi() {
  const core = {
    MODULE_ID,

    /** Registra un módulo y crea AFTI[entry.key]. */
    register(entry) {
      if (!entry?.id || !entry?.key) throw new Error("AFTI.core.register necesita id y key");
      AFTI.modules[entry.id] = entry;
      AFTI[entry.key] = entry.api;
      core.log(MODULE_ID, `registrado ${entry.id}`);
      Hooks.callAll("afti.core.registered", entry);
      return entry;
    },

    /** true si el módulo está activo y registrado. */
    has(id) {
      return !!game.modules.get(id)?.active && !!AFTI.modules[id];
    },

    /** Solo el GM activo ejecuta automatismos. */
    isActiveGM() {
      return !!game.user?.isActiveGM;
    },

    /** Registra una consulta que ejecuta el GM activo. handler(data, {user}) */
    registerQuery(name, handler) {
      CONFIG.queries[name] = async (data, ctx = {}) => {
        core.log(MODULE_ID, `consulta ${name}`, data, ctx.user?.name);
        return handler(data ?? {}, ctx);
      };
    },

    /** Envía la consulta al GM activo y espera la respuesta. */
    async askGM(name, data = {}, { timeout = 20000 } = {}) {
      const gm = game.users.activeGM;
      if (!gm) throw new Error(game.i18n.localize("AFTI.CORE.NoGM"));
      if (!(name in CONFIG.queries)) throw new Error(`Consulta no registrada: ${name}`);
      if (gm.isSelf) return CONFIG.queries[name](data, { user: game.user, timeout });
      return gm.query(name, data, { timeout });
    },

    /** Mensaje efímero a todos los clientes (incluido este, salvo local:false). */
    broadcast(event, data = {}, { local = true } = {}) {
      const msg = { event, data, sender: game.user.id };
      game.socket.emit(SOCKET, msg);
      if (local) dispatch(msg);
    },

    /** Escucha mensajes efímeros. Devuelve una función para dejar de escuchar. */
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },

    /** Ejecuta en el GM de uno en uno; evita compras o repartos dobles. */
    gmQueue(fn) {
      const run = queue.then(() => fn());
      queue = run.catch(() => {});
      return run;
    },

    actions: createActions(),

    audio: {
      /** Capa de audio local: play, stop, fade, muffle(on), volume */
      layer(id, options = {}) {
        if (!layers.has(id)) layers.set(id, new AudioLayer(id, options));
        return layers.get(id);
      },
      layers,
      /** Efecto puntual para todos los clientes (GM): {src, volume, hear, range, point}. */
      effect: playEffect,
      ting
    },

    time: {
      /** "19:30" -> 1170 minutos desde medianoche. Acepta también números (minutos). */
      parse(value) {
        if (typeof value === "number") return value;
        const m = /^\s*(\d{1,2})(?::(\d{1,2}))?\s*$/.exec(String(value ?? ""));
        if (!m) return null;
        const h = Number(m[1]), min = Number(m[2] ?? 0);
        if (h > 24 || min > 59) return null;
        return h * 60 + min;
      },
      /** 1170 -> "19:30" */
      format(minutes) {
        const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
        return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
      },
      /** ¿Está m dentro del intervalo [from, to)? Admite intervalos que cruzan medianoche. */
      inRange(m, from, to) {
        if (from == null || to == null) return true;
        return from <= to ? (m >= from && m < to) : (m >= from || m < to);
      }
    },

    ui: {
      /** Registra una sección de W.Control. */
      register(section) {
        if (!section?.id) throw new Error("La sección necesita id");
        sections.set(section.id, { order: 100, icon: "fa-solid fa-circle", refreshOn: [], ...section });
        Hooks.callAll("afti.core.uiChanged", section);
      },
      unregister(id) { sections.delete(id); Hooks.callAll("afti.core.uiChanged", { id }); },
      get(id) { return sections.get(id); },
      /** Editor de listas de acciones (B.Interact, W.Auto…). */
      actionList: renderActionList,
      /** Nombre legible de un documento de la escena, y resumen de una lista de acciones. */
      describe, summary,
      /** Aviso animado con contador (Wallet, Rep). */
      counter,
      /** Menú pequeño junto al cursor. */
      menu: popMenu,
      /** Elegir en el mapa: un objeto, una casilla o un rectángulo. */
      pick, pickPoint, drawRect, locate, mapFocus,
      /** Elegir objetos buscando por nombre, o soltándolos en una zona. */
      pickItems, dropZone,
      /** Elegir un lugar de cualquier escena: {scene, level, x, y}. */
      pickPlace, placeName,
      /** Secciones de módulos activos, ordenadas. */
      list() {
        return [...sections.values()]
          .filter(s => !s.module || game.modules.get(s.module)?.active)
          .sort((a, b) => a.order - b.order);
      }
    },

    /** Visibilidad de tokens por cliente (reglas de B.Fog, B.Hide…). */
    visibility,
    tokenActions,
    /** Pestañas de un PNJ en su ficha y en una ventana propia (Tienda, Botín). */
    panels: actorPanels,
    /** Grupos de personajes: varios en el mismo mundo, uno en juego. */
    parties,
    /** Llevar tokens a un lugar de otra escena, con sus jugadores: travel(tokens, lugar). */
    travel, companions,
    /** Buscar lo escondido con Percepción (B.Hide, B.Interact). */
    search,
    /** Distancia recorrida, velocidad y si le llega: verde, amarillo (corriendo) o rojo. */
    movement,
    /** Interfaz para móvil: botones de lo que hay cerca y de «Más». */
    mobile,

    /** Registro con prefijo, visible si el ajuste debug está activo. */
    log(id, ...args) {
      if (debugOn()) console.log(`AFTI | ${id} |`, ...args);
    },

    utils: createUtils()
  };
  return core;
}

/** Compendios que se están creando (para no crear dos veces el mismo). */
const packsMaking = {};

/** Nombre de un objeto sin identificar para los jugadores, y el de verdad. */
const unidentified = item => item?.system?.identified === false;
const itemName = item => (unidentified(item) && item.system.unidentified?.name) || (item?.name ?? "");
const realItemName = item => item?._source?.name ?? item?.name ?? "";

function createUtils() {
  return {
    loc(key, data) {
      return data ? game.i18n.format(key, data) : game.i18n.localize(key);
    },
    escape(str) {
      return String(str ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
    /** Nombre que ven los jugadores de un objeto: el de «sin identificar», si lo está. Vale con el documento, sus datos o su entrada en un índice. */
    itemName,
    /** Su nombre de verdad. */
    realItemName,
    /** GM: el nombre de verdad de un objeto sin identificar, para ponerlo detrás del que ven los jugadores. */
    realNameTag(item) {
      const real = realItemName(item);
      if (!game.user.isGM || !unidentified(item) || real === itemName(item)) return "";
      return ` <span class="afti-real-name" data-tooltip="${game.i18n.localize("AFTI.CORE.RealName")}"><i class="fa-solid fa-eye"></i> ${this.escape(real)}</span>`;
    },
    /** ¿Son lo mismo para un jugador? Uno sin identificar no se junta con otro que ya sabe qué es. */
    sameItem(a, b) {
      return a.type === b.type && realItemName(a) === realItemName(b) && itemName(a) === itemName(b) && unidentified(a) === unidentified(b);
    },
    /** Actor objetivo: token controlado, si no el personaje asignado. */
    targetActor(user = game.user) {
      if (user.isSelf) {
        const t = canvas?.tokens?.controlled?.[0];
        if (t?.actor) return t.actor;
      }
      return user.character ?? null;
    },
    /** Token del usuario en la escena visible: controlado o el de su personaje. */
    userToken(user = game.user) {
      if (user.isSelf) {
        const t = canvas?.tokens?.controlled?.[0];
        if (t) return t;
      }
      const actor = user.character;
      if (!actor || !canvas?.ready) return null;
      return actor.getActiveTokens(true)[0] ?? null;
    },
    /** ¿Está muerto ahora mismo? Estado «muerto», o un PNJ sin puntos de golpe. */
    isDead(actor) {
      if (!actor) return false;
      if (actor.statuses?.has(CONFIG.specialStatusEffects?.DEFEATED ?? "dead")) return true;
      const hp = actor.system?.attributes?.hp;
      return actor.type !== "character" && !!hp && Number(hp.max) > 0 && Number(hp.value) <= 0;
    },
    /** Usuarios GM. */
    gmIds() { return game.users.filter(u => u.isGM).map(u => u.id); },
    /** Miembros del grupo: el de ese personaje o, sin él, el de este usuario (el GM: el que está en juego). */
    party: actor => partyOf(actor),
    /** Usuarios jugadores propietarios de un actor. */
    ownersOf(actor) {
      return game.users.filter(u => !u.isGM && actor?.testUserPermission(u, "OWNER"));
    },
    /** Distancia en casillas entre dos tokens (borde a borde aproximado). */
    distance(a, b) {
      const ta = a?.object ?? a, tb = b?.object ?? b;
      if (!ta?.center || !tb?.center || !canvas?.grid) return Infinity;
      const path = canvas.grid.measurePath([ta.center, tb.center]);
      const spaces = gridSpaces(path);
      const sizeA = Math.max(ta.document.width, ta.document.height);
      const sizeB = Math.max(tb.document.width, tb.document.height);
      return Math.max(0, spaces - (sizeA - 1) / 2 - (sizeB - 1) / 2);
    },
    /** Distancia en casillas de un token a un punto. */
    distanceToPoint(token, point) {
      const t = token?.object ?? token;
      if (!t?.center || !canvas?.grid) return Infinity;
      const path = canvas.grid.measurePath([t.center, point]);
      const spaces = gridSpaces(path);
      return Math.max(0, spaces - (Math.max(t.document.width, t.document.height) - 1) / 2);
    },
    /** Rectángulo y centro de una loseta en el mapa. Su posición es la del punto de anclaje (normalmente el centro), no la esquina. */
    tileRect(tile) {
      const d = tile?.document ?? tile;
      const { width, height } = d;
      const a = Math.toRadians(d.rotation ?? 0);
      const ox = (0.5 - (d.texture?.anchorX ?? 0.5)) * width, oy = (0.5 - (d.texture?.anchorY ?? 0.5)) * height;
      const center = { x: d.x + ox * Math.cos(a) - oy * Math.sin(a), y: d.y + ox * Math.sin(a) + oy * Math.cos(a) };
      return { x: center.x - width / 2, y: center.y - height / 2, width, height, center };
    },
    async fromUuid(uuid) {
      if (!uuid) return null;
      try { return await fromUuid(uuid); } catch { return null; }
    },
    sleep(ms) { return new Promise(r => setTimeout(r, ms)); },
    /** Plantilla .hbs */
    render(path, data) {
      return foundry.applications.handlebars.renderTemplate(path, data);
    },
    /** Botón táctil genérico en HTML. */
    button({ action, icon, label, cls = "", data = {}, title = "" }) {
      const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${String(v).replace(/"/g, "&quot;")}"`).join(" ");
      return `<button type="button" class="afti-btn ${cls}" ${action ? `data-afti-action="${action}"` : ""} ${attrs} title="${title}">`
        + `${icon ? `<i class="${icon}"></i>` : ""}${label ? `<span>${label}</span>` : ""}</button>`;
    },
    /** Sección «Afti Tools» de la barra de ajustes (la crea si no existe). */
    settingsSection(root) {
      let section = root.querySelector(".afti-tools-section");
      if (section) return section;
      section = document.createElement("section");
      section.classList.add("afti-tools-section", "flexcol");
      section.innerHTML = `<h4 class="divider">Afti Tools</h4>`;
      const settings = root.querySelector("section.settings");
      if (settings) settings.after(section); else root.prepend(section);
      return section;
    },
    /** Pregunta sí/no táctil. */
    async confirm(title, content) {
      return foundry.applications.api.DialogV2.confirm({ window: { title }, content: `<p>${content}</p>`, rejectClose: false });
    },
    /**
     * Compendio del mundo de un módulo (llaves, tintas…). Si falta, lo crea el GM; a los demás les devuelve null.
     * @param {{name:string, label:string, type?:string}} meta   name: identificador (queda «world.<name>»)
     */
    worldPack({ name, label, type = "Item" }) {
      const have = game.packs.get(`world.${name}`);
      if (have || !game.user.isGM) return Promise.resolve(have ?? null);
      packsMaking[name] ??= foundry.documents.collections.CompendiumCollection.createCompendium({ name, label, type, package: "world" })
        .finally(() => { delete packsMaking[name]; });
      return packsMaking[name];
    },
    /** Muestra HTML en una ventana simple. */
    showHTML(title, html) {
      return new foundry.applications.api.DialogV2({
        window: { title }, classes: ["afti-app"], content: `<div class="afti-prose">${html}</div>`,
        buttons: [{ action: "ok", label: "OK", default: true }]
      }).render({ force: true });
    }
  };
}
