import * as I from "./api.js";
import * as Z from "./zones.js";
import * as D from "./doors.js";
import * as S from "./secrets.js";
import * as Lib from "./library.js";
import * as O from "./options.js";
import { InteractConfig } from "./apps/config.js";
import { EventEditor } from "./apps/event-editor.js";
import { EventsApp, renderEvents, isEnabled, setEnabled } from "./apps/events-app.js";

const { MODULE_ID } = I;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
let markers = null;

/* ------------------------------------------------------------------ */
/*  Interactuar (jugador)                                              */
/* ------------------------------------------------------------------ */

/** Usa un objeto, o una zona con opciones. Si el GM le ha puesto opciones, sale el menú (en x, y de la pantalla). */
async function use(target, tokenLike, { x, y } = {}) {
  const doc = typeof target === "string" ? await fromUuid(target) : (target.document ?? target);
  if (!O.optionsOf(doc).length) return doc.documentName === "Tile" ? useNow(doc, tokenLike) : null;
  const d = doc.documentName === "Tile" ? I.dataOf(doc) : null;
  // Una trampa sin tirada propia solo tiene las opciones; lo demás se puede usar también como siempre.
  const base = d && (d.type !== "trap" || I.needsCheck(d)) ? { icon: I.ICONS[d.type], label: L(`AFTI.BINTERACT.Do.${d.type}`), run: () => useNow(doc, tokenLike) } : null;
  return O.openMenu(doc, tokenLike, { x, y, base });
}

async function useNow(tile, tokenLike) {
  const token = tokenLike?.document ?? tokenLike;
  const d = I.dataOf(tile);
  if (!d || !token) return null;
  if (d.type === "hideSpot" && AFTI.core.has("afti-bhide")) return AFTI.bhide.openHide(token);
  const rollNow = async () => {
    const rolls = await token.actor.rollSkill({ skill: d.check.skill });
    return rolls?.[0]?.total;
  };
  const ask = roll => AFTI.core.askGM(`${MODULE_ID}.use`, { target: tile.uuid, token: token.uuid, roll, userId: game.user.id });
  // Un cofre cerrado con llave: primero se mira si la lleva; la tirada, después.
  const locked = d.type === "container" && d.key && !d.unlocked;
  let roll = null;
  if (!locked && I.needsCheck(d) && !(d.once && d.used)) {
    roll = await rollNow();
    if (!Number.isFinite(roll)) return null;
  }
  let res = await ask(roll);
  if (res?.needRoll) {
    roll = await rollNow();
    if (!Number.isFinite(roll)) return null;
    res = await ask(roll);
  }
  if (!res?.ok && res?.reason) ui.notifications.warn(res.reason);
  return res;
}

const iconOf = doc => I.ICONS[doc.documentName === "Tile" ? I.dataOf(doc).type : doc.system.kind];

async function interact(tokenLike = canvas.tokens?.controlled[0]) {
  const token = tokenLike?.document ?? tokenLike;
  if (!token?.actor) return ui.notifications.warn(L("AFTI.BINTERACT.SelectToken"));
  const tiles = [...O.zonesFor(token), ...I.inRange(token)];
  if (!tiles.length) return ui.notifications.info(L("AFTI.BINTERACT.NothingNear"));
  if (tiles.length === 1) return use(tiles[0], token);
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BINTERACT.Interact"), icon: "fa-solid fa-hand-pointer" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BINTERACT.Choose")}</p>`,
    buttons: tiles.slice(0, 6).map(t => ({ action: t.id, label: I.labelOf(t), icon: iconOf(t) }))
  });
  const tile = tiles.find(t => t.id === choice);
  if (tile) return use(tile, token);
}

/* ------------------------------------------------------------------ */
/*  Marcadores en el mapa                                              */
/* ------------------------------------------------------------------ */

function myActors() {
  return game.actors.filter(a => a.isOwner && a.hasPlayerOwner);
}

/** ¿Este cliente debe ver el secreto? */
function iSee(doc) {
  if (game.user.isGM || !I.detectDC(doc)) return true;
  return myActors().some(a => I.isDetected(doc, a));
}

/** Trampa: triángulo. Placa: losa. Paso: círculo verde con una flecha. Zona y puerta con evento: círculo con un rayo (solo el GM). */
function drawMarker(c, kind, p, { faded = false, off = false } = {}) {
  const gs = canvas.grid.size, g = new PIXI.Graphics();
  const alpha = off ? 0.2 : faded ? 0.45 : 0.85;
  const text = (str, size, dy = 0) => {
    const t = new PIXI.Text(str, { fontFamily: "Signika", fontSize: size, fontWeight: "bold", fill: 0xffffff });
    t.anchor.set(0.5);
    t.position.set(p.x, p.y + dy);
    t.alpha = off ? 0.4 : 1;
    return t;
  };
  if (kind === "trap") {
    const s = gs * 0.45;
    g.beginFill(0xc0392b, alpha).lineStyle(3, 0xffffff, alpha).drawPolygon([p.x, p.y - s, p.x + s, p.y + s * 0.8, p.x - s, p.y + s * 0.8]).endFill();
    c.addChild(g, text("!", s, s * 0.22));
  } else if (kind === "plate") {
    const s = gs * 0.62;
    g.beginFill(0x8a7a5a, alpha * 0.8).lineStyle(3, 0xd9a441, alpha).drawRoundedRect(p.x - s / 2, p.y - s / 2, s, s, gs * 0.08).endFill();
    g.lineStyle(2, 0x2a2116, alpha).drawRoundedRect(p.x - s * 0.36, p.y - s * 0.36, s * 0.72, s * 0.72, gs * 0.05);
    c.addChild(g);
  } else if (kind === "pass") {
    const r = gs * 0.3, w = r * 0.55;
    g.beginFill(0x2f6b3a, alpha * 0.9).lineStyle(3, 0xbfe8c2, alpha).drawCircle(p.x, p.y, r).endFill();
    g.lineStyle({ width: Math.max(3, gs * 0.05), color: 0xffffff, alpha, cap: "round", join: "round" }).moveTo(p.x - w, p.y).lineTo(p.x + w, p.y).moveTo(p.x + w * 0.2, p.y - w * 0.75).lineTo(p.x + w, p.y).lineTo(p.x + w * 0.2, p.y + w * 0.75);
    c.addChild(g);
  } else {
    const r = gs * (kind === "door" ? 0.17 : 0.24);
    g.beginFill(kind === "door" ? 0x2a1f3d : 0x2b5570, alpha).lineStyle(2, 0xd9a441, alpha).drawCircle(p.x, p.y, r).endFill();
    c.addChild(g, text("⚡", r * 1.2));
  }
}

/**
 * Sitio del mapa que responde al ratón. Con doble clic o clic derecho, edit (GM); con un clic, click (jugador).
 * No tapa a los tokens, ni hace nada con otra herramienta o si el jugador no ve ese punto.
 */
let down = null, tap = { spot: "", at: 0 };       // el último clic: fuera de la función, porque las marcas se vuelven a dibujar entre uno y otro
function hotspot(c, rect, { edit, click, seen }) {
  const h = new PIXI.Container();
  h.eventMode = "static";
  h.cursor = "pointer";
  h.hitArea = {
    contains: (x, y) => x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height
      && !!canvas.tokens?.active && game.activeTool === "select" && !canvas.tokens._placementContext && !canvas.regions?._placementContext
      && !canvas.tokens.placeables.some(t => t.visible && t.bounds.contains(x, y)) && (!seen || seen())
  };
  const spot = `${rect.x}|${rect.y}`, when = ev => ev.nativeEvent?.timeStamp ?? performance.now();
  h.on("pointerdown", ev => {
    if (![0, 2].includes(ev.button)) return;
    const now = when(ev), twice = ev.button === 0 && tap.spot === spot && now - tap.at < 400;
    tap = { spot, at: ev.button === 0 ? now : 0 };
    down = { spot, button: ev.button, at: now, x: ev.clientX, y: ev.clientY, token: AFTI.core.utils.userToken() };
    if (!edit || !twice) return;
    tap.at = 0;
    down = null;
    ev.stopPropagation();
    edit();
  });
  h.on("pointerup", ev => {
    const d = down;
    down = null;
    if (!d || d.spot !== spot || d.button !== ev.button || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6 || when(ev) - d.at > 450) return;       // era arrastrar el mapa, o señalar
    if (d.button === 2) edit?.();
    else click?.(d.token, { x: ev.clientX, y: ev.clientY });
  });
  c.addChild(h);
}

const around = (p, s) => ({ x: p.x - s / 2, y: p.y - s / 2, width: s, height: s });

/** Un jugador ha pulsado algo: con opciones sale el menú; si no, se usa si está a mano. */
function onClick(doc, token, at) {
  if (!token) return ui.notifications.warn(L("AFTI.BINTERACT.SelectToken"));
  if (O.optionsOf(doc).length || O.near(token.document, doc)) return use(doc, token, at);
  return ui.notifications.info(L("AFTI.BINTERACT.Err.TooFar"));
}

/** Las losetas con algo que hacer: el GM las edita y los jugadores las usan. */
function tileSpots(c) {
  for (const t of canvas.scene.tiles) {
    const d = I.dataOf(t);
    if (!d) continue;
    const rect = I.rectOf(t);
    if (game.user.isGM) { hotspot(c, rect, { edit: () => EventEditor.edit(t) }); continue; }
    if (t.hidden || !iSee(t) || (d.type === "trap" && !d.options?.length) || (d.once && d.used)) continue;
    hotspot(c, rect, { click: (token, at) => onClick(t, token, at), seen: () => I.tilePoints(t).some(p => canvas.visibility.testVisibility(p, { tolerance: 2 })) });
  }
}

function drawMarkers() {
  markers?.destroy({ children: true });
  markers = null;
  if (!canvas.ready) return;
  const c = new PIXI.Container();
  c.name = "afti-binteract-markers";
  c.eventMode = "passive";
  const gs = canvas.grid.size;
  tileSpots(c);
  for (const b of Z.list()) {
    const { kind } = b.system, p = Z.centerOf(b.parent);
    if (game.user.isGM) {
      drawMarker(c, kind, p, { off: b.disabled, faded: !!I.detectDC(b) && !I.detectedList(b).length });
      hotspot(c, around(p, gs * 0.9), { edit: () => EventEditor.edit(b) });
    } else if (kind !== "zone" && !(kind === "pass" && !b.system.marker) && !b.disabled && iSee(b)) {
      drawMarker(c, kind, p);
      if (O.optionsOf(b).length) hotspot(c, I.rectOf(b), { click: (token, at) => onClick(b, token, at) });
    }
  }
  if (game.user.isGM) {
    for (const w of D.list()) {
      const m = D.centerOf(w), [x0, y0, x1, y1] = w.c, len = Math.hypot(x1 - x0, y1 - y0) || 1, d = canvas.grid.size * 0.42;
      const p = { x: m.x - (y1 - y0) / len * d, y: m.y + (x1 - x0) / len * d };
      drawMarker(c, "door", p, { off: !D.dataOf(w).enabled });
      hotspot(c, around(p, gs * 0.36), { edit: () => EventEditor.edit(w) });
    }
  }
  markers = canvas.interface.addChild(c);
  markers.updateTransform();       // si no, no responden al ratón hasta el siguiente fotograma
}

const drawMarkersSoon = foundry.utils.debounce(drawMarkers, 60);

/* Losetas secretas: ocultas en los clientes que no las han detectado. */
function onRefreshTile(tile) {
  const d = I.dataOf(tile.document);
  if (!d?.detect || game.user.isGM) return;
  if (!iSee(tile.document) && tile.mesh) tile.mesh.visible = false;
}

/* ------------------------------------------------------------------ */
/*  Acciones propias: daño y otro evento                               */
/* ------------------------------------------------------------------ */

function registerActions() {
  const T = "AFTI.BINTERACT.Trap.FIELDS";
  const entries = key => Object.entries(CONFIG.DND5E[key]).map(([value, v]) => ({ value, label: v.label }));
  const hasSave = v => (v.ability ?? "dex") !== "";
  AFTI.core.actions.register("damage", async ({ value }, context) => {
    const token = context?.token ? await fromUuid(context.token) : null;
    return Z.hurt(token, value ?? {});
  }, {
    label: "AFTI.BINTERACT.Action.damage", icon: "fa-solid fa-burst",
    summary: a => [a.value?.formula ? `${a.value.formula} ${L("AFTI.BINTERACT.Damage")}` : "", a.value?.status ? L(CONFIG.statusEffects.find?.(s => s.id === a.value.status)?.name ?? CONFIG.statusEffects[a.value.status]?.name ?? a.value.status) : ""].filter(Boolean).join(" + "),
    value: { fields: [
      { name: "formula", type: "text", label: `${T}.damage.label`, initial: "2d6" },
      { name: "type", type: "select", label: `${T}.damageType.label`, options: () => entries("damageTypes"), initial: "piercing" },
      { name: "ability", type: "select", label: `${T}.saveAbility.label`, options: () => [{ value: "", label: L("AFTI.BINTERACT.NoSave") }, ...entries("abilities")], initial: "dex" },
      { name: "dc", type: "number", label: "AFTI.BINTERACT.Field.dc", min: 1, max: 40, initial: 13, when: hasSave },
      { name: "half", type: "checkbox", label: "AFTI.BINTERACT.Action.half", initial: true, when: hasSave },
      {
        name: "status", type: "select", label: "AFTI.BINTERACT.Action.status", initial: "",
        options: () => [{ value: "", label: L("AFTI.CORE.None") }, ...Object.values(CONFIG.statusEffects).filter(s => s.id && s.name).map(s => ({ value: s.id, label: L(s.name) })).sort((a, b) => a.label.localeCompare(b.label))]
      }
    ] }
  });
  AFTI.core.actions.register("event", async ({ target, value }, context) => {
    const doc = target ? await fromUuid(target) : null;
    if (!doc) throw new Error(L("AFTI.BINTERACT.Err.NoEvent"));
    if (value !== "fire") return setEnabled(doc, value === "toggle" ? !isEnabled(doc) : value !== "off");
    if (doc.documentName === "Wall") return D.run(doc, "open", { userId: context?.userId });
    return Z.trigger(doc, context?.token ? await fromUuid(context.token) : null, { userId: context?.userId });
  }, {
    label: "AFTI.BINTERACT.Action.event", icon: "fa-solid fa-bolt",
    target: { options: () => [...Z.list(), ...D.list()].map(d => ({ value: d.uuid, label: d.documentName === "Wall" ? AFTI.core.ui.describe(d.uuid) : I.labelOf(d) })) },
    value: { options: () => ["on", "off", "toggle", "fire"].map(v => ({ value: v, label: L(`AFTI.BINTERACT.EventDo.${v}`) })) }
  });
}

/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "detectRange", {
    name: "AFTI.BINTERACT.Settings.detectRange.name", hint: "AFTI.BINTERACT.Settings.detectRange.hint",
    scope: "world", config: true, type: Number, default: 6, range: { min: 1, max: 30, step: 1 }
  });
  game.settings.register(MODULE_ID, "passive", {
    name: "AFTI.BINTERACT.Settings.passive.name", hint: "AFTI.BINTERACT.Settings.passive.hint", scope: "world", config: true, type: Boolean, default: true
  });
  Z.defineBehavior();
  D.init();
  S.register();
  Lib.register();
  const api = {
    use, interact, isDetected: I.isDetected, reset: I.reset, dataOf: I.dataOf, inRange: I.inRange,
    trigger: Z.trigger, zones: Z, doors: D, secrets: S, options: O,
    /** Compendio de trampas: las que vienen hechas y las guardadas. */
    library: { ready: Lib.ready, saved: Lib.saved, place: Lib.place, save: Lib.saveZone, open: () => Lib.LibraryApp.open() },
    /** Eventos: la ventana con todos, crear uno ("plate", "trap", "pass", "zone", "door", "tile") y editarlo. */
    openEvents: () => EventsApp.open(), createEvent: kind => EventEditor.create(kind), editEvent: doc => EventEditor.edit(doc),
    openConfig: tile => new InteractConfig({ tile: tile.document ?? tile }).render({ force: true }),
    TYPES: I.TYPES, ICONS: I.ICONS, labelOf: I.labelOf, centerOf: I.centerOf
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "binteract", name: "B.Interact", category: "exploracion", api });
  AFTI.core.registerQuery(`${MODULE_ID}.use`, ({ free, ...data }) => AFTI.core.gmQueue(() => I.gmUse(data)));
  AFTI.core.registerQuery(`${MODULE_ID}.option`, data => AFTI.core.gmQueue(() => O.gmOption(data)));
  AFTI.core.registerQuery(`${MODULE_ID}.askPass`, data => Z.askPass(data));
  registerActions();
  game.keybindings.register(MODULE_ID, "interact", {
    name: "AFTI.BINTERACT.Interact", editable: [{ key: "KeyE", modifiers: ["Shift"] }],
    onDown: () => { interact(); return true; }
  });
});

// En el móvil, lo que está al alcance sale en un botón y también se usa tocándolo.
Hooks.once("ready", () => AFTI.core.mobile.nearby(MODULE_ID, (token, { far } = {}) => {
  const tiles = I.inRange(token.document, far ? Infinity : 0, { walls: !far }).filter(t => {
    const d = I.dataOf(t);
    return !t.hidden && (!far || I.tilePoints(t).some(p => AFTI.core.mobile.known(p))) && (d.type !== "trap" || d.options?.length) && !(d.once && d.used);
  });
  return [...O.zonesFor(token.document, { far }), ...tiles].map(t => ({ id: t.id, icon: iconOf(t), label: I.labelOf(t), distance: I.distanceSquares(token.document, t), rect: I.rectOf(t), run: () => use(t, token) }));
}));

Hooks.on("canvasReady", () => drawMarkers());
Hooks.on("canvasTearDown", () => { markers?.destroy({ children: true }); markers = null; });
Hooks.on("refreshTile", onRefreshTile);
for (const h of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "createRegion", "updateRegion", "deleteRegion", "updateWall", "deleteWall"]) Hooks.on(h, () => drawMarkersSoon());
Hooks.on("updateTile", (doc, changed) => {
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) doc.object?.renderFlags.set({ refresh: true });
  if (I.dataOf(doc) || foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) drawMarkersSoon();
});
for (const h of ["createTile", "deleteTile"]) Hooks.on(h, doc => { if (I.dataOf(doc)) drawMarkersSoon(); });

// Botón de eventos en los controles de tokens y de regiones (GM).
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  for (const key of ["tokens", "regions"]) {
    if (!controls[key]?.tools) continue;
    controls[key].tools.aftiEvents = {
      name: "aftiEvents", title: "AFTI.BINTERACT.Events", icon: "fa-solid fa-bolt", order: 102, button: true, visible: true, onChange: () => EventsApp.open()
    };
  }
});
// En la ventana de una puerta o del comportamiento de la región: el editor del evento.
Hooks.on("getHeaderControlsWallConfig", (app, controls) => {
  if (!game.user.isGM || !app.document.door) return;
  controls.push({ icon: "fa-solid fa-bolt", label: "AFTI.BINTERACT.DoorEvent", action: "aftiDoorEvent", onClick: () => EventEditor.edit(app.document) });
});
Hooks.on("getHeaderControlsRegionBehaviorConfig", (app, controls) => {
  if (!game.user.isGM || app.document.type !== Z.TYPE) return;
  controls.push({ icon: "fa-solid fa-bolt", label: "AFTI.BINTERACT.EditEvent", action: "aftiZoneEvent", onClick: () => EventEditor.edit(app.document) });
});

// Configuración en la cabecera del tile (GM).
Hooks.on("getHeaderControlsTileConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-hand-pointer", label: "AFTI.BINTERACT.ConfigTitle", action: "aftiBInteract", onClick: () => AFTI.binteract.openConfig(app.document) });
});
// HUD de la loseta (GM) y del token (Interactuar).
Hooks.on("renderTileHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-binteract-hud")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-binteract-hud ${I.dataOf(hud.object.document) ? "active" : ""}`;
  btn.dataset.tooltip = L("AFTI.BINTERACT.ConfigTitle");
  btn.innerHTML = `<i class="fa-solid fa-hand-pointer"></i>`;
  btn.addEventListener("click", () => AFTI.binteract.openConfig(hud.object.document));
  root.querySelector(".col.right, .col.left")?.append(btn);
});
Hooks.on("renderTokenHUD", (hud, html) => {
  const doc = hud.object?.document;
  if (!doc?.actor || !doc.isOwner) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-binteract-use")) return;
  const near = I.inRange(doc).length + O.zonesFor(doc).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-binteract-use ${near ? "active" : ""}`;
  btn.dataset.tooltip = `${L("AFTI.BINTERACT.Interact")}${near ? ` (${near})` : ""}`;
  btn.innerHTML = `<i class="fa-solid fa-hand-pointer"></i>`;
  btn.addEventListener("click", () => interact(doc));
  root.querySelector(".col.left")?.append(btn);
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "binteract", module: MODULE_ID, label: "AFTI.BINTERACT.Title", icon: "fa-solid fa-hand-pointer", order: 92,
    refreshOn: EventsApp.HOOKS,
    render: element => renderEvents(element)
  });
  Hooks.callAll("afti.binteract.ready", AFTI.binteract);
});
