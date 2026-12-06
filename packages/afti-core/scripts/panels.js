/**
 * Paneles de un PNJ (Tienda, Botín…): pestañas en su ficha de dnd5e y, además, una ventana propia
 * que los reúne (sirve con cualquier ficha y desde W.Control).
 *
 *   AFTI.core.panels.register("shop", { label, icon, order, test(actor), render(body, actor, host) })
 *   AFTI.core.panels.open(actor, "shop")
 *
 * Guardan al momento, sin botón: los campos no llevan «name» para que la ficha no los envíe como datos del actor.
 * Un campo con data-k conserva el foco al redibujar.
 */
const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const panels = new Map();
const hosts = new Set();        // paneles a la vista

const list = actor => [...panels.values()].filter(p => p.test(actor)).sort((a, b) => a.order - b.order);

/** Un panel dibujado en algún sitio. Se redibuja de una vez y nunca a mitad de un clic. */
class PanelHost {
  constructor(id, actor) {
    this.id = id;
    this.actor = actor;
    this.el = document.createElement("div");
    this.el.className = "afti-panel";
    this.el.dataset.panel = id;
    for (const type of ["change", "input", "submit"]) this.el.addEventListener(type, ev => ev.stopPropagation());
    this.el.addEventListener("focusin", ev => { this.focus = ev.target.dataset?.k ?? null; });
    this.el.addEventListener("pointerdown", () => {
      this.pressed = true;
      const free = () => setTimeout(() => {
        this.pressed = false;
        for (const fn of this.waiting.splice(0)) fn();
        if (this.pending) this.draw();
      }, 0);
      this.el.ownerDocument.addEventListener("pointerup", free, { once: true, capture: true });
      this.el.ownerDocument.addEventListener("pointercancel", free, { once: true, capture: true });
    });
    this.waiting = [];
    this.queue = Promise.resolve();
    hosts.add(this);
  }

  /** Guarda o hace algo, de uno en uno y nunca a mitad de un clic (guardar redibuja, y el clic se perdería). */
  run(fn) {
    const job = this.queue.then(async () => {
      if (this.pressed) await new Promise(r => this.waiting.push(r));
      return fn();
    });
    this.queue = job.catch(err => { console.error(`AFTI | panel ${this.id}`, err); ui.notifications.error(err.message); });
    return this.queue;
  }

  async draw() {
    if (this.pressed) { this.pending = true; return; }
    this.pending = false;
    const turn = this.turn = (this.turn ?? 0) + 1;
    const body = document.createElement("div");
    body.className = "afti-col afti-form afti-panel-body";
    try { await panels.get(this.id)?.render(body, this.actor, this); }
    catch (err) {
      console.error(`AFTI | panel ${this.id}`, err);
      body.innerHTML = `<p class="afti-empty">${AFTI.core.utils.escape(err.message)}</p>`;
    }
    if (turn !== this.turn) return;
    if (this.pressed) { this.pending = true; return; }
    const had = this.el.contains(this.el.ownerDocument.activeElement);
    const key = this.focus;
    this.el.replaceChildren(body);
    if (had && key) this.refocus(key);
  }

  refocus(key = this.focus) {
    const input = key ? this.el.querySelector(`[data-k="${CSS.escape(key)}"]`) : null;
    input?.focus({ preventScroll: true });
    if (input?.matches("input[type=text], input[type=number], input[type=search]")) input.select();
  }
}

/** Redibuja los paneles a la vista (de un PNJ, o todos). Los que ya no están se olvidan. */
const refresh = foundry.utils.debounce(() => {
  for (const h of hosts) {
    if (h.el.isConnected) h.draw();
    else hosts.delete(h);
  }
}, 60);

/* ------------------------------------------------------------------ */
/*  Pestañas en la ficha de PNJ de dnd5e                               */
/* ------------------------------------------------------------------ */

const tabId = id => `afti${id}`;

export function patchSheets() {
  const Sheet = globalThis.dnd5e?.applications?.actor?.NPCActorSheet;
  if (!Sheet?.TABS || !Sheet.PARTS || !panels.size) return;
  for (const p of [...panels.values()].sort((a, b) => a.order - b.order)) {
    const id = tabId(p.id);
    if (Sheet.TABS.some(t => t.tab === id)) continue;
    Sheet.TABS.push({ tab: id, label: p.label, icon: p.icon, condition: actor => game.user.isGM && p.test(actor) });
    Sheet.PARTS[id] = {
      container: { classes: ["tab-body"], id: "tabs" },
      template: "modules/afti-core/templates/sheet-panel.hbs", scrollable: [""]
    };
  }
  Hooks.on("renderNPCActorSheet", (sheet, element) => {
    const root = element instanceof HTMLElement ? element : element[0];
    sheet.aftiPanels ??= new Map();
    for (const p of panels.values()) {
      const section = root.querySelector(`section.tab[data-tab="${tabId(p.id)}"]`);
      if (!section || section.querySelector(":scope > .afti-panel")) continue;
      let host = sheet.aftiPanels.get(p.id);
      const typing = !!host?.typing;
      if (!host) {
        host = new PanelHost(p.id, sheet.actor);
        host.el.addEventListener("focusin", () => { host.typing = true; });
        host.el.addEventListener("focusout", ev => { if (host.el.isConnected && ev.relatedTarget) host.typing = host.el.contains(ev.relatedTarget); });
        sheet.aftiPanels.set(p.id, host);
      }
      hosts.add(host);
      section.replaceChildren(host.el);      // el mismo elemento: no se pierde lo que se está haciendo
      if (host.scroll) section.scrollTop = host.scroll;
      section.addEventListener("scroll", () => { if (section.isConnected) host.scroll = section.scrollTop; });
      if (typing && sheet.tabGroups.primary === tabId(p.id)) host.refocus();
      host.draw();
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Ventana propia                                                     */
/* ------------------------------------------------------------------ */

class ActorPanels extends ApplicationV2 {
  constructor({ actor, tab, ...options } = {}) {
    super({ id: `afti-panels-${actor.uuid.replace(/\./g, "-")}`, ...options });
    this.actor = actor;
    this.tab = tab;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-panels"],
    window: { title: "Afti Tools", icon: "fa-solid fa-store", resizable: true },
    position: { width: 760, height: 780 },
    actions: { panelTab: ActorPanels.#onTab }
  };

  get title() { return this.actor.name; }

  async _renderHTML() {
    const tabs = list(this.actor);
    const on = tabs.find(p => p.id === this.tab) ?? tabs[0];
    const frag = document.createElement("div");
    frag.className = "afti-col";
    frag.innerHTML = `<nav class="afti-tabs">${tabs.map(p => `<button type="button" class="afti-btn ${p === on ? "primary" : ""}" data-action="panelTab" data-tab="${p.id}">
      <i class="${p.icon}"></i> ${L(p.label)}</button>`).join("")}</nav>`;
    if (on) {
      const host = new PanelHost(on.id, this.actor);
      await host.draw();
      frag.append(host.el);
    }
    return frag;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  static #onTab(event, target) { this.tab = target.dataset.tab; this.render(); }
}

/* ------------------------------------------------------------------ */

export const actorPanels = {
  register(id, { label, icon = "fa-solid fa-circle", order = 100, test = a => a?.type === "npc", render }) {
    panels.set(id, { id, label, icon, order, test, render });
  },
  has: id => panels.has(id),
  open(actor, tab) {
    const id = `afti-panels-${actor.uuid.replace(/\./g, "-")}`;
    const app = foundry.applications.instances.get(id) ?? new ActorPanels({ actor });
    if (tab) app.tab = tab;
    return app.render({ force: true });
  },
  refresh
};

for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "updateToken"]) Hooks.on(h, () => { if (hosts.size) refresh(); });
