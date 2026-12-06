import * as S from "./api.js";
import { ShopEditor } from "./apps/shop-editor.js";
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
    label: "AFTI.SHOPY.OpenShop", icon: "fa-solid fa-store", priority: 80, gm: false,
    test: (token, user) => !!token.actor && !token.actor.testUserPermission(user, "OWNER") && S.isShop(token.actor),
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
      if (!shop?.enabled) return null;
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
    openEditor: npc => new ShopEditor({ actor: npc }).render({ force: true }),
    buy: (shop, buyer, cart) => AFTI.core.askGM(`${MODULE_ID}.buy`, { shop: shop.uuid ?? shop, buyer: buyer.uuid ?? buyer, cart }),
    sell: (shop, seller, itemId, qty) => AFTI.core.askGM(`${MODULE_ID}.sell`, { shop: shop.uuid ?? shop, seller: seller.uuid ?? seller, itemId, qty }),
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
    await npc.setFlag(MODULE_ID, "shop", { ...shop, closed: value === "close" });
    AFTI.core.broadcast("afti-shopy.changed", { shop: npc.uuid });
    return true;
  }, {
    label: "AFTI.SHOPY.Action", icon: "fa-solid fa-store",
    target: { options: () => game.actors.filter(a => S.getShop(a)).map(a => ({ value: a.uuid, label: a.name })) },
    value: { options: () => ["open", "close"].map(v => ({ value: v, label: game.i18n.localize(`AFTI.CORE.Door.${v}`) })) }
  });
});

Hooks.once("setup", () => {
  AFTI.talkto.registerMode("shop", renderShopView);
  AFTI.core.on("afti-shopy.changed", () => {
    const o = AFTI.talkto.overlay;
    if (o?.rendered && AFTI.talkto.state().mode === "shop") o.render();
  });
});

// El marcador cambia al abrir o cerrar la tienda, al cambiar su icono y con el horario.
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) AFTI.core.tokenActions.refresh();
});
Hooks.on("updateToken", (doc, changes) => {
  if ("delta" in changes || "actorId" in changes) AFTI.core.tokenActions.refresh();
});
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
  registerTokenUse();
  AFTI.core.ui.register({
    id: "shopy", module: MODULE_ID, label: "AFTI.SHOPY.Title", icon: "fa-solid fa-store", order: 70,
    refreshOn: ["afti.shopy.purchase", "afti.shopy.sale", "afti.talkto.changed", "afti.wclock.hour"],
    render(element) {
      const shops = game.actors.filter(a => S.isShop(a));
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
