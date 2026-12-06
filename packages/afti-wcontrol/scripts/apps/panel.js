const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "afti-wcontrol";
const L = k => game.i18n.localize(k);

/**
 * Panel a pantalla completa para tablet. Muestra las secciones registradas con
 * AFTI.core.ui.register() y vuelve a dibujar cada una cuando salta uno de sus hooks.
 */
export class ControlPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-wcontrol",
    classes: ["afti-wcontrol"],
    window: { frame: false, positioned: false },
    actions: {
      closePanel: ControlPanel.#onClose,
      pause: ControlPanel.#onPause,
      stopAll: ControlPanel.#onStopAll,
      toggleSection: ControlPanel.#onToggleSection,
      focus: ControlPanel.#onFocus,
      zoom: ControlPanel.#onZoom
    }
  };

  static PARTS = { main: { template: "modules/afti-wcontrol/templates/panel.hbs" } };

  /** Sección ampliada (o null). */
  focused = null;
  #hooks = [];
  #timers = new Map();

  async _prepareContext() {
    const hidden = new Set(game.settings.get(MODULE_ID, "hiddenSections"));
    const sections = AFTI.core.ui.list().map(s => ({
      id: s.id, icon: s.icon, label: L(s.label ?? s.id), pinned: !!s.pinned,
      hidden: !s.pinned && hidden.has(s.id)
    }));
    let visible = sections.filter(s => !s.hidden);
    if (this.focused) visible = visible.filter(s => s.id === this.focused || s.pinned);
    return {
      sections, visible, focused: this.focused,
      paused: game.paused, scale: game.settings.get(MODULE_ID, "scale"),
      sceneName: canvas.scene?.navName || canvas.scene?.name || ""
    };
  }

  _onRender(context, options) {
    this.#unhook();
    for (const s of context.visible) this.renderSection(s.id);
    // Escuchar los hooks de cada sección visible.
    for (const s of context.visible) {
      const section = AFTI.core.ui.get(s.id);
      for (const hook of new Set(section?.refreshOn ?? [])) {
        this.#hooks.push([hook, Hooks.on(hook, () => this.#queue(s.id))]);
      }
    }
    this.#hooks.push(["afti.core.uiChanged", Hooks.on("afti.core.uiChanged", () => this.render())]);
    this.#hooks.push(["pauseGame", Hooks.on("pauseGame", () => this.#refreshBar())]);
    this.#hooks.push(["canvasReady", Hooks.on("canvasReady", () => this.#refreshBar())]);
  }

  /** Se aparta para ver el mapa (elegir una puerta, localizar una zona…) y deja un botón para volver. */
  tuck(on = true) {
    if (!this.rendered) return;
    this.element.classList.toggle("tucked", on);
    document.getElementById("afti-wcontrol-back")?.remove();
    if (!on) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "afti-wcontrol-back";
    btn.className = "afti-btn primary";
    btn.innerHTML = `<i class="fa-solid fa-tablet-screen-button"></i> ${L("AFTI.WCONTROL.Back")}`;
    btn.addEventListener("click", () => this.tuck(false));
    document.body.append(btn);
  }

  _onClose(options) {
    document.getElementById("afti-wcontrol-back")?.remove();
    this.#unhook();
    for (const t of this.#timers.values()) clearTimeout(t);
    this.#timers.clear();
    super._onClose?.(options);
  }

  #unhook() {
    for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
    this.#hooks = [];
  }

  /** Agrupa varios avisos seguidos en un solo redibujado. */
  #queue(id) {
    clearTimeout(this.#timers.get(id));
    this.#timers.set(id, setTimeout(() => { this.#timers.delete(id); this.renderSection(id); }, 120));
  }

  /** Vuelve a dibujar una sola sección. */
  async renderSection(id) {
    if (!this.rendered) return;
    const body = this.element.querySelector(`[data-section-body="${id}"]`);
    const section = AFTI.core.ui.get(id);
    if (!body || !section) return;
    try {
      await section.render(body, { panel: this, focused: this.focused === id });
    } catch (err) {
      console.error(`AFTI | W.Control | sección ${id}`, err);
      body.innerHTML = `<p class="afti-empty"><i class="fa-solid fa-triangle-exclamation"></i> ${AFTI.core.utils.escape(err.message)}</p>`;
    }
  }

  #refreshBar() {
    if (!this.rendered) return;
    const btn = this.element.querySelector("[data-action=pause]");
    if (btn) {
      btn.classList.toggle("danger", game.paused);
      btn.innerHTML = game.paused
        ? `<i class="fa-solid fa-play"></i> <span>${L("AFTI.WCONTROL.Unpause")}</span>`
        : `<i class="fa-solid fa-pause"></i> <span>${L("AFTI.WCONTROL.Pause")}</span>`;
    }
    const scene = this.element.querySelector(".afti-wcontrol-scene");
    if (scene) scene.textContent = canvas.scene?.navName || canvas.scene?.name || "";
  }

  static #onClose() { this.close(); }

  static #onPause() { game.togglePause(!game.paused, { broadcast: true }); }

  static async #onStopAll() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.WCONTROL.StopAll"), L("AFTI.WCONTROL.StopAllConfirm"));
    if (ok) await AFTI.wcontrol.stopAll();
  }

  static async #onToggleSection(event, target) {
    const id = target.dataset.id;
    const hidden = new Set(game.settings.get(MODULE_ID, "hiddenSections"));
    if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
    if (this.focused === id) this.focused = null;
    await game.settings.set(MODULE_ID, "hiddenSections", [...hidden]);
    this.render();
  }

  static #onFocus(event, target) {
    const id = target.closest("[data-section]")?.dataset.section;
    this.focused = this.focused === id ? null : id;
    this.render();
  }

  static async #onZoom(event, target) {
    const cur = game.settings.get(MODULE_ID, "scale");
    const next = Math.round(Math.clamp(cur + Number(target.dataset.delta), 0.8, 2) * 10) / 10;
    await game.settings.set(MODULE_ID, "scale", next);
  }
}
