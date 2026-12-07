import * as I from "./api.js";
import * as Z from "./zones.js";
import * as D from "./doors.js";
import * as S from "./secrets.js";
import * as Lib from "./library.js";
import { InteractConfig } from "./apps/config.js";
import { EventEditor } from "./apps/event-editor.js";
import { EventsApp, renderEvents, isEnabled, setEnabled } from "./apps/events-app.js";

const { MODULE_ID } = I;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
let markers = null;

/* ------------------------------------------------------------------ */
/*  Interactuar (jugador)                                              */
/* ------------------------------------------------------------------ */

async function use(target, tokenLike) {
  const tile = typeof target === "string" ? await fromUuid(target) : (target.document ?? target);
  const token = tokenLike?.document ?? tokenLike;
  const d = I.dataOf(tile);
  if (!d || !token) return null;
  if (d.type === "hideSpot" && AFTI.core.has("afti-bhide")) return AFTI.bhide.openHide(token);
  let roll = null;
  if (d.check?.skill && !(d.once && d.used)) {
    const rolls = await token.actor.rollSkill({ skill: d.check.skill });
    roll = rolls?.[0]?.total;
    if (!Number.isFinite(roll)) return null;
  }
  const res = await AFTI.core.askGM(`${MODULE_ID}.use`, { target: tile.uuid, token: token.uuid, roll, userId: game.user.id });
  if (!res?.ok && res?.reason) ui.notifications.warn(res.reason);
  return res;
}

async function interact(tokenLike = canvas.tokens?.controlled[0]) {
  const token = tokenLike?.document ?? tokenLike;
  if (!token?.actor) return ui.notifications.warn(L("AFTI.BINTERACT.SelectToken"));
  const tiles = I.inRange(token);
  if (!tiles.length) return ui.notifications.info(L("AFTI.BINTERACT.NothingNear"));
  if (tiles.length === 1) return use(tiles[0], token);
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BINTERACT.Interact"), icon: "fa-solid fa-hand-pointer" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BINTERACT.Choose")}</p>`,
    buttons: tiles.slice(0, 6).map(t => ({ action: t.id, label: I.labelOf(t), icon: I.ICONS[I.dataOf(t).type] }))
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

function drawMarkers() {
  markers?.destroy({ children: true });
  markers = null;
  if (!canvas.ready) return;
  const c = new PIXI.Container();
  c.name = "afti-binteract-markers";
  c.eventMode = "none";
  for (const b of Z.list()) {
    const { kind } = b.system;
    if (game.user.isGM) drawMarker(c, kind, Z.centerOf(b.parent), { off: b.disabled, faded: !!I.detectDC(b) && !I.detectedList(b).length });
    else if (kind !== "zone" && !(kind === "pass" && !b.system.marker) && !b.disabled && iSee(b)) drawMarker(c, kind, Z.centerOf(b.parent));
  }
  if (game.user.isGM) {
    for (const w of D.list()) {
      const m = D.centerOf(w), [x0, y0, x1, y1] = w.c, len = Math.hypot(x1 - x0, y1 - y0) || 1, d = canvas.grid.size * 0.42;
      drawMarker(c, "door", { x: m.x - (y1 - y0) / len * d, y: m.y + (x1 - x0) / len * d }, { off: !D.dataOf(w).enabled });
    }
  }
  markers = canvas.interface.addChild(c);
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
  Z.defineBehavior();
  D.init();
  S.register();
  Lib.register();
  const api = {
    use, interact, isDetected: I.isDetected, reset: I.reset, dataOf: I.dataOf, inRange: I.inRange,
    trigger: Z.trigger, zones: Z, doors: D, secrets: S,
    /** Compendio de trampas: las que vienen hechas y las guardadas. */
    library: { ready: Lib.ready, saved: Lib.saved, place: Lib.place, save: Lib.saveZone, open: () => Lib.LibraryApp.open() },
    /** Eventos: la ventana con todos, crear uno ("plate", "trap", "pass", "zone", "door", "tile") y editarlo. */
    openEvents: () => EventsApp.open(), createEvent: kind => EventEditor.create(kind), editEvent: doc => EventEditor.edit(doc),
    openConfig: tile => new InteractConfig({ tile: tile.document ?? tile }).render({ force: true }),
    TYPES: I.TYPES, ICONS: I.ICONS
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "binteract", name: "B.Interact", category: "exploracion", api });
  AFTI.core.registerQuery(`${MODULE_ID}.use`, data => AFTI.core.gmQueue(() => I.gmUse(data)));
  AFTI.core.registerQuery(`${MODULE_ID}.askPass`, data => Z.askPass(data));
  registerActions();
  game.keybindings.register(MODULE_ID, "interact", {
    name: "AFTI.BINTERACT.Interact", editable: [{ key: "KeyE", modifiers: ["Shift"] }],
    onDown: () => { interact(); return true; }
  });
});

// En el móvil, lo que está al alcance sale en un botón y también se usa tocándolo.
Hooks.once("ready", () => AFTI.core.mobile.nearby(MODULE_ID, (token, { far } = {}) => I.inRange(token.document, far ? Infinity : 0)
  .filter(t => !t.hidden && I.dataOf(t).type !== "trap" && !(I.dataOf(t).once && I.dataOf(t).used))
  .map(t => ({ id: t.id, icon: I.ICONS[I.dataOf(t).type], label: I.labelOf(t), distance: I.distanceSquares(token.document, t), rect: AFTI.core.utils.tileRect(t), run: () => use(t, token) }))));

Hooks.on("canvasReady", () => drawMarkers());
Hooks.on("canvasTearDown", () => { markers?.destroy({ children: true }); markers = null; });
Hooks.on("refreshTile", onRefreshTile);
for (const h of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "createRegion", "updateRegion", "deleteRegion", "updateWall", "deleteWall"]) Hooks.on(h, () => drawMarkersSoon());
Hooks.on("updateTile", (doc, changed) => {
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) doc.object?.renderFlags.set({ refresh: true });
});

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
  const near = I.inRange(doc).length;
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
