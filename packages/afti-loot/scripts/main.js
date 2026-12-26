import * as Lt from "./api.js";
import { LootApp } from "./apps/loot-app.js";
import { renderLootPanel } from "./apps/loot-panel.js";
import { registerMystery, mysteryApi } from "./mystery.js";

const { MODULE_ID } = Lt;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.LOOT.Settings.${key}.name`, hint: `AFTI.LOOT.Settings.${key}.hint`, ...data
  });
  reg("autoOnDefeat", { scope: "world", config: true, type: Boolean, default: true, onChange: () => refreshSoon() });
  reg("lootRange", { scope: "world", config: true, type: Number, default: 2, range: { min: 1, max: 12, step: 1 } });
  reg("defaultMode", {
    scope: "world", config: true, type: String, default: "free",
    choices: { free: "AFTI.LOOT.Mode.free", assign: "AFTI.LOOT.Mode.assign" }
  });
  reg("lootIcon", {
    scope: "world", config: true, type: new foundry.data.fields.FilePathField({ categories: ["IMAGE"] }),
    default: "icons/svg/chest.svg", onChange: () => AFTI.core.tokenActions.refresh()
  });
}

/* ------------------------------------------------------------------ */
/*  API                                                                */
/* ------------------------------------------------------------------ */

async function open(target, { force = false } = {}) {
  const doc = await Lt.resolve(target);
  if (!doc) return null;
  if (!force && !Lt.canOpen(doc)) {
    ui.notifications.warn(L("AFTI.LOOT.Err.NotOpen"));
    return null;
  }
  return LootApp.open(doc);
}

const uuidOf = x => (typeof x === "string" ? x : (x?.document ?? x)?.uuid);

function createApi() {
  return {
    ITEM_TYPES: Lt.ITEM_TYPES,
    /** Otro módulo aporta objetos al botín de un PNJ (Shopy: lo que tiene a la venta). */
    registerSource: Lt.registerSource,
    isLootable: Lt.isLootable, items: Lt.itemsOf, currency: Lt.currencyOf, isEmpty: Lt.isEmpty, nearby: Lt.nearby,
    async makeLootable(token, options) {
      if (!game.user.isGM) throw new Error(L("AFTI.LOOT.Err.GMOnly"));
      return Lt.makeLootable(token, options);
    },
    async unmakeLootable(token) {
      if (!game.user.isGM) throw new Error(L("AFTI.LOOT.Err.GMOnly"));
      return Lt.unmakeLootable(token);
    },
    open,
    openNearby,
    /** Objetos que los jugadores no saben qué hacen hasta que los usan. */
    mystery: mysteryApi,
    /** Coge un objeto (modo libre) para el actor. */
    take: (token, itemId, actor, qty = null) => AFTI.core.askGM(`${MODULE_ID}.take`, { source: uuidOf(token), itemId, actor: uuidOf(actor), qty }),
    /** Asigna un objeto (modo reparto): GM o el repartidor elegido. */
    assign: (token, itemId, actor, qty = null) => AFTI.core.askGM(`${MODULE_ID}.assign`, { source: uuidOf(token), itemId, actor: uuidOf(actor), qty }),
    /** Reparte las monedas entre los actores (por defecto, el grupo). */
    splitCoins: (token, actors = AFTI.core.utils.party()) => AFTI.core.askGM(`${MODULE_ID}.splitCoins`, { source: uuidOf(token), actors: actors.map(uuidOf) }),
    /** Muestra el botín a jugadores (todos los activos por defecto). */
    async show(target, users = game.users.filter(u => !u.isGM && u.active).map(u => u.id)) {
      const doc = await Lt.resolve(target);
      if (!doc) return;
      if (Lt.isAlive(doc)) return ui.notifications.warn(L("AFTI.LOOT.StillAlive", { name: Lt.nameOf(doc) }));
      if (Lt.isContainerTile(doc) && game.user.isGM) await Lt.markOpened(doc, users);
      AFTI.core.broadcast(`${MODULE_ID}.open`, { target: doc.uuid, users }, { local: false });
    }
  };
}

/** Abre el botín más cercano al token del usuario. */
async function openNearby(tokenLike) {
  const token = (tokenLike?.document ?? tokenLike) ?? AFTI.core.utils.userToken()?.document;
  if (!token) return ui.notifications.warn(L("AFTI.LOOT.SelectToken"));
  const list = Lt.nearby(token, 2);
  if (!list.length) return ui.notifications.info(L("AFTI.LOOT.NothingNear"));
  if (list.length === 1) return open(list[0]);
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.LOOT.Title"), icon: "fa-solid fa-sack-dollar" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.LOOT.Choose")}</p>`,
    buttons: list.slice(0, 6).map(d => ({ action: d.uuid, label: Lt.nameOf(d), icon: "fa-solid fa-sack-dollar" }))
  });
  const doc = list.find(d => d.uuid === choice);
  if (doc) return open(doc);
}

/* ------------------------------------------------------------------ */
/*  Doble clic y marcador de cofre (núcleo: tokenActions)               */
/* ------------------------------------------------------------------ */

/** Token del jugador más cercano a ese botín, o null si ninguno está a mano. */
function reachFor(doc, user = game.user) {
  const range = Lt.setting("lootRange");
  const mine = canvas.tokens.placeables.filter(t => t.document !== doc && t.actor?.testUserPermission(user, "OWNER"));
  let best = null, bestD = Infinity;
  for (const t of mine) {
    const d = AFTI.core.utils.distance(t, doc);
    if (d < bestD) { best = t; bestD = d; }
  }
  return { token: best, distance: bestD, ok: bestD <= range };
}

function registerTokenUse() {
  AFTI.core.tokenActions.register("loot", {
    label: "AFTI.LOOT.Title", icon: "fa-solid fa-sack-dollar", priority: 100, range: () => Lt.setting("lootRange"),
    test: token => Lt.isLootable(token.document) && Lt.canOpen(token.document) && !Lt.isEmpty(token.document),
    run: token => {
      const doc = token.document;
      if (!game.user.isGM) {
        const r = reachFor(doc);
        if (!r.ok) return ui.notifications.warn(L("AFTI.LOOT.TooFar", { name: Lt.nameOf(doc), n: Lt.setting("lootRange") }));
      }
      return open(doc);
    }
  });
  // En el móvil: los cofres del mapa. Las criaturas ya salen por la acción de arriba.
  AFTI.core.mobile.nearby("loot", (token, { far } = {}) => Lt.nearby(token.document, far ? Infinity : 2).filter(d => d.documentName === "Tile" && !d.hidden).map(d => {
    const rect = AFTI.core.utils.tileRect(d);
    return { id: `loot.${d.id}`, icon: "fa-solid fa-sack-dollar", label: Lt.nameOf(d), rect, distance: AFTI.core.utils.distanceToPoint(token, rect.center), run: () => open(d) };
  }));
  AFTI.core.tokenActions.marker("loot", {
    priority: 100,
    test: token => {
      const doc = token.document;
      if (!Lt.isLootable(doc) || Lt.isEmpty(doc) || (!game.user.isGM && !Lt.canOpen(doc))) return null;
      return { img: Lt.setting("lootIcon") || "icons/svg/chest.svg" };
    }
  });
}

const refreshSoon = foundry.utils.debounce(() => {
  LootApp.refreshAll();
  AFTI.core.tokenActions.refresh();
}, 100);

/* ------------------------------------------------------------------ */
/*  Hooks                                                              */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  registerSettings();
  registerMystery();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "loot", name: "Loot", category: "economia", api });
  AFTI.core.registerQuery(`${MODULE_ID}.take`, (data, ctx) => Lt.gmTake({ ...data, assign: false }, ctx));
  AFTI.core.registerQuery(`${MODULE_ID}.assign`, (data, ctx) => Lt.gmTake({ ...data, assign: true }, ctx));
  AFTI.core.registerQuery(`${MODULE_ID}.splitCoins`, Lt.gmSplitCoins);

  // Acción común: convertir en botín o enseñarlo a los jugadores.
  AFTI.core.actions.register("loot", async ({ target, value }) => {
    const doc = await Lt.resolve(target);
    if (!doc) throw new Error(L("AFTI.LOOT.Err.NotLoot"));
    if (value === "off") return Lt.unmakeLootable(doc);
    if (!Lt.isLootable(doc)) await Lt.makeLootable(doc);
    if (value === "show") await api.show(doc);
    return true;
  }, {
    label: "AFTI.LOOT.Action", icon: "fa-solid fa-sack-dollar", target: { pick: "token" },
    value: { options: () => ["on", "show", "off"].map(v => ({ value: v, label: game.i18n.localize(`AFTI.LOOT.ActionDo.${v}`) })) }
  });

  game.keybindings.register(MODULE_ID, "openNearby", {
    name: "AFTI.LOOT.Keybinding", editable: [{ key: "KeyL", modifiers: ["Shift"] }],
    onDown: () => { openNearby(); return true; }
  });
});

Hooks.once("setup", () => AFTI.core.panels.register("loot", { label: "AFTI.LOOT.Title", icon: "fa-solid fa-sack-dollar", order: 20, render: renderLootPanel }));

Hooks.once("ready", () => {
  registerTokenUse();
  AFTI.core.on("afti-shopy.changed", () => refreshSoon());
  // El GM (u otro módulo vía GM) abre el botín a ciertos jugadores.
  AFTI.core.on(`${MODULE_ID}.open`, ({ target, users }, { user }) => {
    if (!user?.isGM) return;
    if (!users || users.includes(game.user.id)) open(target, { force: true });
  });
  // Contenedor de B.Interact usado con éxito.
  AFTI.core.on("afti-binteract.openLoot", async ({ target, users }, { user }) => {
    if (!user?.isGM) return;
    if (game.user.isActiveGM) {
      const doc = await Lt.resolve(target);
      if (doc) await Lt.markOpened(doc, users ?? []);
    }
    if (!users || users.includes(game.user.id)) open(target, { force: true });
  });

  AFTI.core.ui.register({
    id: "loot", module: MODULE_ID, label: "AFTI.LOOT.Title", icon: "fa-solid fa-sack-dollar", order: 82,
    refreshOn: ["updateToken", "updateTile", "canvasReady", "afti.loot.taken", "afti.loot.emptied", "afti.loot.lootable"],
    render(element) {
      const esc = AFTI.core.utils.escape;
      const b = AFTI.core.utils.button;
      const scene = canvas.scene;
      const docs = [...(scene?.tokens ?? []), ...(scene?.tiles ?? [])].filter(d => Lt.isLootable(d));
      element.innerHTML = `
        <label class="afti-row"><input type="checkbox" name="auto" ${Lt.setting("autoOnDefeat") ? "checked" : ""}> ${L("AFTI.LOOT.Settings.autoOnDefeat.name")}</label>
        ${docs.length ? `<ul class="afti-list">${docs.map(d => {
          const n = Lt.itemsOf(d).length;
          const coins = Lt.hasCoins(Lt.currencyOf(d));
          return `<li data-uuid="${d.uuid}"><img src="${Lt.imgOf(d)}"><span class="afti-grow"><strong>${esc(Lt.nameOf(d))}</strong><br>
            <span class="afti-muted">${L("AFTI.LOOT.Summary", { n })}${coins ? ` · <i class="fa-solid fa-coins"></i>` : ""} · ${L(`AFTI.LOOT.Mode.${Lt.modeOf(d)}`)}</span></span>
            ${b({ action: "open", icon: "fa-solid fa-box-open", cls: "small" })}
            ${b({ action: "show", icon: "fa-solid fa-eye", cls: "small", title: L("AFTI.LOOT.ShowPlayers") })}</li>`;
        }).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.LOOT.NoneOnScene")}</p>`}`;
      element.querySelector("[name=auto]").addEventListener("change", ev => game.settings.set(MODULE_ID, "autoOnDefeat", ev.currentTarget.checked));
      element.querySelectorAll("li[data-uuid]").forEach(li => {
        li.querySelector("[data-afti-action=open]").addEventListener("click", () => open(li.dataset.uuid));
        li.querySelector("[data-afti-action=show]").addEventListener("click", () => AFTI.loot.show(li.dataset.uuid));
      });
    }
  });
});

Hooks.on("updateToken", (doc, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) || "delta" in changes) refreshSoon();
});
Hooks.on("updateTile", (doc, changes) => { if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) refreshSoon(); });
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, "system.currency") || foundry.utils.hasProperty(changes, "system.attributes.hp")) refreshSoon();
});
for (const h of ["createActiveEffect", "deleteActiveEffect"]) Hooks.on(h, () => refreshSoon());   // estado «muerto»
for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, item => { if (item.parent?.documentName === "Actor") refreshSoon(); });

// HUD del token. GM: abrir o convertir en botín. Jugador (su token): botín cercano.
Hooks.on("renderTokenHUD", (hud, html) => {
  const doc = hud.object?.document;
  if (!doc) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-loot-hud")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  if (game.user.isGM) {
    const on = Lt.isLootable(doc);
    const down = AFTI.core.utils.isDead(doc.actor);
    btn.className = `control-icon afti-hud-btn afti-loot-hud ${on ? "active" : ""}`;
    btn.dataset.tooltip = L(on || Lt.isAlive(doc) ? "AFTI.LOOT.Open" : "AFTI.LOOT.MakeLootable");
    btn.innerHTML = `<i class="fa-solid fa-sack-dollar"></i>${down && !on ? `<span class="afti-loot-dot"></span>` : ""}`;
    btn.addEventListener("click", async () => {
      if (Lt.isAlive(doc) && doc.actor) return AFTI.core.panels.open(doc.actor, "loot");      // aún vive: se prepara su botín
      if (!on) await Lt.makeLootable(doc);
      open(doc);
    });
    root.querySelector(".col.right")?.append(btn);
  } else {
    if (!doc.isOwner) return;
    const near = Lt.nearby(doc, 2).length;
    if (!near) return;
    btn.className = "control-icon afti-hud-btn afti-loot-hud active";
    btn.dataset.tooltip = `${L("AFTI.LOOT.Nearby")} (${near})`;
    btn.innerHTML = `<i class="fa-solid fa-sack-dollar"></i>`;
    btn.addEventListener("click", () => openNearby(doc));
    root.querySelector(".col.left")?.append(btn);
  }
});

// HUD de losetas (GM): contenido del cofre.
Hooks.on("renderTileHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const doc = hud.object?.document;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!doc || root.querySelector(".afti-loot-hud")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-loot-hud ${Lt.isLootable(doc) ? "active" : ""}`;
  btn.dataset.tooltip = L("AFTI.LOOT.TileContents");
  btn.innerHTML = `<i class="fa-solid fa-sack-dollar"></i>`;
  btn.addEventListener("click", () => open(doc, { force: true }));
  root.querySelector(".col.right")?.append(btn);
});
