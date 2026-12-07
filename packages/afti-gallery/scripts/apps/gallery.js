const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const CATEGORIES = ["rol", "economia", "mundo", "exploracion", "control"];

export class GalleryApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-gallery",
    classes: ["afti-app", "afti-gallery-app"],
    window: { title: "Afti Tools", icon: "fa-solid fa-toolbox", resizable: true },
    position: { width: 860, height: 680 },
    actions: {
      category: GalleryApp.#onCategory,
      copy: GalleryApp.#onCopy,
      activate: GalleryApp.#onActivate,
      deactivate: GalleryApp.#onDeactivate,
      openModule: GalleryApp.#onOpen,
      openSettings: GalleryApp.#onSettings,
      reload: GalleryApp.#onReload
    }
  };

  static PARTS = { main: { template: "modules/afti-gallery/templates/gallery.hbs", scrollable: [".afti-gallery-cards"] } };

  category = "all";
  search = "";

  async _prepareContext() {
    const api = AFTI.gallery;
    const catalog = await api.loadCatalog();
    const showPlanned = game.settings.get("afti-gallery", "showPlanned");
    const L = k => game.i18n.localize(k);
    const cards = catalog.map(entry => {
      const state = api.stateOf(entry);
      const missing = api.missingDeps(entry);
      const installed = game.modules.get(entry.id);
      return {
        ...entry,
        state,
        stateLabel: L(`AFTI.GALLERY.State.${state}`),
        categoryLabel: L(`AFTI.GALLERY.Category.${entry.category}`),
        installedVersion: installed?.version,
        missing: missing.map(d => ({ ...d, label: game.modules.get(d.id)?.title ?? d.id })),
        canActivate: state === "installed" && game.user.isGM,
        canOpen: api.hasWindow(entry.id) || api.hasSettings(entry.id),
        hasSettings: api.hasSettings(entry.id),
        image: entry.image || "icons/svg/item-bag.svg",
        searchText: `${entry.name} ${entry.description} ${entry.id}`.toLowerCase(),
        hidden: (state === "planned" && !showPlanned)
      };
    }).filter(c => !c.hidden);
    return {
      cards,
      categories: [{ id: "all", label: L("AFTI.GALLERY.Category.all") },
        ...CATEGORIES.map(id => ({ id, label: L(`AFTI.GALLERY.Category.${id}`) }))]
        .map(c => ({ ...c, active: c.id === this.category })),
      search: this.search,
      isGM: game.user.isGM
    };
  }

  _onRender(context, options) {
    const input = this.element.querySelector("input[name=search]");
    input?.addEventListener("input", ev => { this.search = ev.target.value; this.#applyFilter(); });
    this.#applyFilter();
  }

  #applyFilter() {
    const q = this.search.trim().toLowerCase();
    for (const card of this.element.querySelectorAll(".afti-gallery-card")) {
      const okCat = this.category === "all" || card.dataset.category === this.category;
      const okText = !q || card.dataset.search.includes(q);
      card.style.display = okCat && okText ? "" : "none";
    }
  }

  static #entry(target) {
    const id = target.closest("[data-id]")?.dataset.id;
    return AFTI.gallery.loadCatalog().then(list => list.find(e => e.id === id));
  }

  static #onCategory(event, target) {
    this.category = target.dataset.category;
    this.element.querySelectorAll("[data-action=category]").forEach(b => b.classList.toggle("active", b === target));
    this.#applyFilter();
  }
  static async #onCopy(event, target) { AFTI.gallery.copyManifest(await GalleryApp.#entry(target)); }
  static async #onActivate(event, target) { AFTI.gallery.activate((await GalleryApp.#entry(target)).id); }
  static async #onDeactivate(event, target) { AFTI.gallery.deactivate((await GalleryApp.#entry(target)).id); }
  static async #onSettings(event, target) { AFTI.gallery.openSettings(await GalleryApp.#entry(target)); }
  static async #onOpen(event, target) { AFTI.gallery.openModule(await GalleryApp.#entry(target)); }
  static async #onReload() { await AFTI.gallery.loadCatalog({ force: true }); this.render(); }
}
