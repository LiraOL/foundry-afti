import * as S from "./api.js";
import { renderShopPanel, renderStockLoot } from "./apps/shop-panel.js";
import { renderShopView } from "./apps/shop-view.js";

const { MODULE_ID } = S;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.SHOPY.Settings.${key}.name`, hint: `AFTI.SHOPY.Settings.${key}.hint`, ...data
  });
  reg("defaultSellRatio", { scope: "world", config: true, type: Number, default: 0.5, range: { min: 0, max: 1, step: 0.05 } });
  reg("showOutOfStock", { scope: "world", config: true, type: Boolean, default: true });
  reg("shopIcon", {
    scope: "world", config: true, default: "icons/svg/coins.svg",
    type: new foundry.data.fields.FilePathField({ categories: ["IMAGE"], initial: "icons/svg/coins.svg" }),
    onChange: () => AFTI.core.tokenActions.refresh()
  });
  reg("showIcon", { scope: "world", config: true, type: Boolean, default: true, onChange: () => AFTI.core.tokenActions.refresh() });
}

/** Icono de una tienda: el suyo o el del mundo. */
export const shopIcon = shop => shop?.icon || game.settings.get(MODULE_ID, "shopIcon") || "icons/svg/coins.svg";

/** Doble clic de los jugadores y marcador encima de los PNJ con tienda. */
function registerTokenUse() {
  const tokenActions = AFTI.core.tokenActions;
  tokenActions.register("shop", {
    label: "AFTI.SHOPY.OpenShop", icon: "fa-solid fa-store", priority: 80, gm: false, range: token => AFTI.talkto.talkData(token.actor).range,
    test: (token, user) => !!token.actor && !token.actor.testUserPermission(user, "OWNER") && S.isShop(token.actor) && !AFTI.core.utils.isDead(token.actor),
    run: token => {
      if (!S.isOpenNow(token.actor)) return ui.notifications.warn(L("AFTI.SHOPY.ClosedNow", { name: S.getShop(token.actor).name || token.actor.name }));
      return AFTI.talkto.talk(token, { mode: "shop" });
    }
  });
  tokenActions.marker("shop", {
    priority: 40,
    test: token => {
      if (!game.settings.get(MODULE_ID, "showIcon")) return null;
      const shop = S.getShop(token.actor);
      if (!shop?.enabled || AFTI.core.utils.isDead(token.actor)) return null;
      return { img: shopIcon(shop), alpha: S.isOpenNow(token.actor) ? 1 : 0.45 };
    }
  });
}

function createApi() {
  return {
    getShop: S.getShop, isShop: S.isShop, isOpen: S.isOpenNow, restock: S.restock,
    /** Precio en cobre para ese comprador. */
    async price(npc, itemUuid, actor) {
      const entry = S.getShop(npc)?.items.find(e => e.uuid === itemUuid) ?? { uuid: itemUuid, price: null };
      return S.priceCp(npc, entry, actor);
    },
    formatCp: S.formatCp,
    /** Abre la tienda: el GM inicia una conversación en modo tienda. */
    async open(npc, { users } = {}) {
      npc = typeof npc === "string" ? await fromUuid(npc) : npc;
      if (!npc) return;
      if (!game.user.isGM) {
        const token = npc.getActiveTokens?.()[0] ?? null;
        return AFTI.talkto.talk(token, { mode: "shop" });
      }
      const s = AFTI.talkto.state();
      if (s.status === "open" && AFTI.talkto.npcs(s).includes(npc.uuid)) return AFTI.talkto.setMode("shop");
      if (users) return AFTI.talkto.start(npc, { users, mode: "shop" });
      return AFTI.talkto.openStartDialog(npc, { mode: "shop" });
    },
    openEditor: npc => AFTI.core.panels.open(npc, "shop"),
    buy: (shop, buyer, cart) => AFTI.core.askGM(`${MODULE_ID}.buy`, { shop: shop.uuid ?? shop, buyer: buyer.uuid ?? buyer, cart }),
    /** Vende a la tienda un objeto (itemId, qty) o varios ([{itemId, qty}]). */
    sell: (shop, seller, what, qty = 1) => AFTI.core.askGM(`${MODULE_ID}.sell`, {
      shop: shop.uuid ?? shop, seller: seller.uuid ?? seller, cart: Array.isArray(what) ? what : [{ itemId: what, qty }]
    }),
    /** Lo que paga por un objeto de un personaje: {unit} en cobre o {reason}. */
    offer: S.offer,
    haggle: (shop, actor, total) => AFTI.core.askGM(`${MODULE_ID}.haggle`, { shop: shop.uuid ?? shop, actor: actor.uuid ?? actor, total })
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "shopy", name: "Shopy", category: "economia", api });
  AFTI.core.registerQuery(`${MODULE_ID}.buy`, S.gmBuy);
  AFTI.core.registerQuery(`${MODULE_ID}.sell`, S.gmSell);
  AFTI.core.registerQuery(`${MODULE_ID}.haggle`, S.gmHaggle);

  // Acción común para W.Auto: abrir o cerrar la tienda.
  AFTI.core.actions.register("shop", async ({ target, value }) => {
    const npc = await fromUuid(target);
    const shop = S.getShop(npc);
    if (!shop) throw new Error(L("AFTI.SHOPY.Err.NoShop"));
    await S.saveShop(npc, { ...shop, closed: value === "close" });
    return true;
  }, {
    label: "AFTI.SHOPY.Action", icon: "fa-solid fa-store",
    target: { options: () => S.keepers().map(a => ({ value: a.uuid, label: a.name })) },
    value: { options: () => ["open", "close"].map(v => ({ value: v, label: game.i18n.localize(`AFTI.CORE.Door.${v}`) })) }
  });
});

Hooks.once("setup", () => {
  AFTI.core.panels.register("shop", { label: "AFTI.SHOPY.Tab", icon: "fa-solid fa-store", order: 10, render: renderShopPanel });
  if (AFTI.core.has("afti-loot")) AFTI.loot.registerSource("shop", { ...S.lootSource, panel: renderStockLoot });
  AFTI.talkto.registerMode("shop", renderShopView);
  AFTI.core.on("afti-shopy.changed", () => {
    const o = AFTI.talkto.overlay;
    if (o?.rendered && AFTI.talkto.state().mode === "shop") o.render();
  });
});

// El marcador cambia al abrir o cerrar la tienda, al cambiar su icono y con el horario. Si es la que se está viendo, también su ventana.
let wasOpen = null;
function refreshShops() {
  AFTI.core.tokenActions.refresh();
  const o = AFTI.talkto?.overlay, s = o?.rendered ? AFTI.talkto.state() : null;
  if (s?.mode !== "shop") return;
  const npc = fromUuidSync(s.shop ?? ""), open = npc ? S.isOpenNow(npc) : null;
  if (open !== wasOpen) o.render();
  wasOpen = open;
}
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) || foundry.utils.hasProperty(changes, "system.attributes.hp")) refreshShops();
});
Hooks.on("updateToken", (doc, changes) => {
  if ("delta" in changes || "actorId" in changes) refreshShops();
});
for (const h of ["createActiveEffect", "deleteActiveEffect"]) Hooks.on(h, refreshShops);      // estado «muerto»
Hooks.on("afti.wclock.hour", () => AFTI.core.tokenActions.refresh());

Hooks.on("afti.wclock.day", () => S.autoRestock());
Hooks.on("afti.wclock.jump", () => S.autoRestock());
Hooks.on("afti.wclock.hour", () => {
  const o = AFTI.talkto?.overlay;
  if (o?.rendered && AFTI.talkto.state().mode === "shop") o.render();
});

// Botón en la cabecera de la ficha (GM): editor de tienda.
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!game.user.isGM || sheet.document?.documentName !== "Actor") return;
  controls.push({
    icon: "fa-solid fa-store", label: "AFTI.SHOPY.Editor", action: "aftiShopEditor",
    onClick: () => AFTI.shopy.openEditor(sheet.document)
  });
});

// HUD del token del PNJ (GM): abrir tienda.
Hooks.on("renderTokenHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  const actor = hud.object?.actor;
  if (!S.isShop(actor) || root.querySelector(".afti-shopy-hud")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "control-icon afti-hud-btn afti-shopy-hud";
  btn.dataset.tooltip = L("AFTI.SHOPY.OpenShop");
  btn.innerHTML = `<i class="fa-solid fa-store"></i>`;
  btn.addEventListener("click", () => AFTI.shopy.open(actor));
  root.querySelector(".col.left")?.append(btn);
});

Hooks.once("ready", () => {
  S.mergeCopies().catch(err => console.error("AFTI | Shopy: copias de tiendas", err));
  registerTokenUse();
  AFTI.core.ui.register({
    id: "shopy", module: MODULE_ID, label: "AFTI.SHOPY.Title", icon: "fa-solid fa-store", order: 70,
    refreshOn: ["afti.shopy.purchase", "afti.shopy.sale", "afti.talkto.changed", "afti.wclock.hour"],
    render(element) {
      const shops = S.keepers([canvas.scene]).filter(a => S.isShop(a));
      if (!shops.length) { element.innerHTML = `<p class="afti-empty">${L("AFTI.SHOPY.NoShops")}</p>`; return; }
      element.innerHTML = `<ul class="afti-list">${shops.map(a => {
        const shop = S.getShop(a);
        const open = S.isOpenNow(a);
        return `<li data-uuid="${a.uuid}"><img src="${a.img}"><span class="afti-grow"><strong>${AFTI.core.utils.escape(shop.name || a.name)}</strong><br>
          <span class="afti-badge ${open ? "ok" : "danger"}">${L(open ? "AFTI.SHOPY.Open" : "AFTI.SHOPY.Closed")}</span>
          <span class="afti-muted">${shop.items.length} ${L("AFTI.SHOPY.Items")}</span></span>
          ${AFTI.core.utils.button({ action: "open", icon: "fa-solid fa-store", cls: "small" })}
          ${AFTI.core.utils.button({ action: "toggle", icon: shop.closed ? "fa-solid fa-lock-open" : "fa-solid fa-lock", cls: "small" })}
          ${AFTI.core.utils.button({ action: "restock", icon: "fa-solid fa-boxes-stacked", cls: "small" })}
          ${AFTI.core.utils.button({ action: "edit", icon: "fa-solid fa-pen", cls: "small" })}</li>`;
      }).join("")}</ul>`;
      element.querySelectorAll("li[data-uuid]").forEach(li => {
        const npc = fromUuidSync(li.dataset.uuid);
        li.querySelector("[data-afti-action=open]").addEventListener("click", () => AFTI.shopy.open(npc));
        li.querySelector("[data-afti-action=toggle]").addEventListener("click", () =>
          AFTI.core.actions.run({ type: "shop", target: npc.uuid, value: S.getShop(npc).closed ? "open" : "close" }));
        li.querySelector("[data-afti-action=restock]").addEventListener("click", () => S.restock(npc));
        li.querySelector("[data-afti-action=edit]").addEventListener("click", () => AFTI.shopy.openEditor(npc));
      });
    }
  });
  Hooks.callAll("afti.shopy.ready", AFTI.shopy);
});
