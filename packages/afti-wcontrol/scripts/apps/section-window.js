import { MODULE_ID, draw, listen } from "../sections.js";

const { ApplicationV2 } = foundry.applications.api;
const L = k => game.i18n.localize(k);
const open = new Map();        // id de sección -> ventana

/**
 * Una sección de W.Control fuera del panel: en una ventana del sistema, que se puede llevar a otro monitor,
 * o en una ventana normal dentro de Foundry si se vuelve a acoplar.
 */
export class SectionWindow extends ApplicationV2 {
  constructor(sectionId) {
    super({ id: `afti-wcontrol-${sectionId}` });
    this.sectionId = sectionId;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wcontrol-window"],
    window: { icon: "fa-solid fa-tablet-screen-button", resizable: true },
    position: { width: 460, height: 560 }
  };

  #stop = null;

  static isOpen(id) { return open.has(id); }
  static get(id) { return open.get(id) ?? null; }
  static all() { return [...open.values()]; }

  /** Saca una sección. Si ya está fuera, la trae al frente. */
  static async open(id, { detach = true } = {}) {
    if (!AFTI.core.ui.get(id)) return null;
    let app = open.get(id);
    if (app?.rendered) { app.bringToFront(); app.element.ownerDocument.defaultView.focus(); return app; }
    app = new SectionWindow(id);
    open.set(id, app);
    await app.render({ force: true });
    Hooks.callAll("afti.wcontrol.windows");
    if (detach) {
      try { await app.detachWindow(); }          // si el navegador bloquea las ventanas, se queda dentro de Foundry
      catch (err) { console.warn("AFTI | W.Control", err); }
    }
    return app;
  }

  get title() { return L(AFTI.core.ui.get(this.sectionId)?.label ?? this.sectionId); }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-wcontrol-body";
    div.dataset.sectionBody = this.sectionId;
    div.style.zoom = game.settings.get(MODULE_ID, "scale");
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  get body() { return this.element?.querySelector("[data-section-body]") ?? null; }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    this.#stop?.();
    this.#stop = listen(this.sectionId, () => this.draw());
    await this.draw();
  }

  draw() { return draw(this.sectionId, this.body, { panel: this, focused: true }); }

  _onClose(options) {
    this.#stop?.();
    open.delete(this.sectionId);
    super._onClose?.(options);
    Hooks.callAll("afti.wcontrol.windows");
  }
}
