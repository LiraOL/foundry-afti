import * as S from "../api.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Editor de tienda: arrastrar objetos, precio, existencias, horario. */
export class ShopEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ actor, ...options } = {}) {
    super({ id: `afti-shopy-editor-${actor.id}`, ...options });
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-shopy-editor"],
    window: { title: "AFTI.SHOPY.Editor", icon: "fa-solid fa-store", resizable: true },
    position: { width: 720, height: 760 },
    form: { handler: ShopEditor.#onSubmit, closeOnSubmit: false },
    actions: { remove: ShopEditor.#onRemove, restock: ShopEditor.#onRestock }
  };

  static PARTS = { main: { template: "modules/afti-shopy/templates/editor.hbs", scrollable: [".afti-shopy-items"] } };

  get title() { return `${L("AFTI.SHOPY.Editor")}: ${this.actor.name}`; }

  async _prepareContext() {
    const shop = S.getShop(this.actor) ?? S.defaultShop(this.actor);
    const items = [];
    for (const [i, e] of shop.items.entries()) {
      const item = await fromUuid(e.uuid);
      items.push({
        ...e, index: i, name: item?.name ?? `⚠ ${e.uuid}`, img: item?.img ?? "icons/svg/hazard.svg",
        base: item ? S.formatCp(S.basePriceCp(item)) : "—", missing: !item,
        price: e.price ?? "", unlimited: e.stock === -1
      });
    }
    const defaultIcon = game.settings.get(S.MODULE_ID, "shopIcon");
    return { shop, items, hoursOn: !!shop.hours, defaultIcon, iconPreview: shop.icon || defaultIcon };
  }

  _onRender() {
    // Arrastrar objetos (barra lateral, compendios, fichas) a la zona.
    const zone = this.element.querySelector(".afti-shopy-drop");
    zone?.addEventListener("dragover", ev => { ev.preventDefault(); zone.classList.add("over"); });
    zone?.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone?.addEventListener("drop", ev => this.#onDrop(ev));
  }

  async #onDrop(event) {
    event.preventDefault();
    this.element.querySelector(".afti-shopy-drop")?.classList.remove("over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    let uuids = [];
    if (data.type === "Item" && data.uuid) uuids = [data.uuid];
    else if (data.type === "Folder" && data.uuid) {
      const folder = await fromUuid(data.uuid);
      uuids = (folder?.contents ?? []).filter(d => d.documentName === "Item").map(d => d.uuid);
    } else if (data.type === "Compendium") {
      const pack = game.packs.get(data.collection ?? data.id);
      if (pack?.documentName === "Item") uuids = (await pack.getIndex()).map(i => i.uuid);
    }
    if (!uuids.length) return ui.notifications.warn(L("AFTI.SHOPY.DropItems"));
    await this.#save();
    const shop = S.getShop(this.actor) ?? S.defaultShop(this.actor);
    for (const uuid of uuids) {
      const existing = shop.items.find(e => e.uuid === uuid);
      if (existing) { if (existing.stock !== -1) { existing.stock += 1; existing.maxStock = Math.max(existing.maxStock ?? 0, existing.stock); } }
      else shop.items.push({ uuid, price: null, stock: 1, maxStock: 1 });
    }
    await this.actor.setFlag(S.MODULE_ID, "shop", shop);
    this.render();
  }

  #readForm() {
    const fd = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    const shop = S.getShop(this.actor) ?? S.defaultShop(this.actor);
    const items = Object.values(fd.items ?? {}).map((x, i) => {
      const old = shop.items[i] ?? {};
      const unlimited = !!x.unlimited;
      const price = x.price === "" || x.price === null || x.price === undefined ? null : Math.max(0, Number(x.price));
      return {
        uuid: old.uuid, price: Number.isFinite(price) ? price : null,
        stock: unlimited ? -1 : Math.max(0, Math.floor(Number(x.stock) || 0)),
        maxStock: unlimited ? -1 : Math.max(0, Math.floor(Number(x.maxStock) || 0))
      };
    }).filter(x => x.uuid);
    const hoursOn = !!fd.hoursOn;
    return {
      ...shop,
      enabled: !!fd.enabled, name: fd.name ?? shop.name, icon: (fd.icon ?? shop.icon ?? "").trim(),
      priceMultiplier: Math.max(0, Number(fd.priceMultiplier) || 1),
      sellRatio: Math.min(1, Math.max(0, Number(fd.sellRatio) || 0)),
      hours: hoursOn ? { open: fd.open || "08:00", close: fd.close || "19:00" } : null,
      restockDays: Number(fd.restockDays) > 0 ? Number(fd.restockDays) : null,
      items
    };
  }

  async #save() {
    if (!this.rendered) return;
    await this.actor.setFlag(S.MODULE_ID, "shop", this.#readForm());
  }

  static async #onSubmit() {
    await this.#save();
    ui.notifications.info(L("AFTI.SHOPY.Saved"));
    this.render();
  }

  static async #onRemove(event, target) {
    const shop = this.#readForm();
    shop.items.splice(Number(target.dataset.index), 1);
    await this.actor.setFlag(S.MODULE_ID, "shop", shop);
    this.render();
  }

  static async #onRestock() {
    await this.#save();
    await S.restock(this.actor);
    this.render();
  }
}
