import * as A from "../api.js";
import { drawGhosts, clearGhosts } from "../canvas.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Vista previa de la jornada: línea temporal y fantasmas en el mapa, sin tocar nada. */
export class PreviewApp extends ApplicationV2 {
  constructor({ scene = canvas.scene, ...options } = {}) {
    super({ id: `afti-wauto-preview-${scene.id}`, ...options });
    this.scene = scene;
    this.day = A.dayStart(game.time.worldTime);
    this.sec = A.secOfDay(game.time.worldTime);
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wauto-preview"],
    window: { title: "AFTI.WAUTO.PreviewTitle", icon: "fa-solid fa-film", resizable: true },
    position: { width: 520, height: 600 },
    actions: { jump: PreviewApp.#onJump, now: PreviewApp.#onNow, play: PreviewApp.#onPlay }
  };

  get title() { return `${L("AFTI.WAUTO.PreviewTitle")}: ${this.scene.name}`; }

  async _renderHTML() {
    const esc = AFTI.core.utils.escape;
    const { spd, spm } = A.dayCfg();
    const routes = A.routesOf(this.scene);
    const items = A.preview(this.scene, this.day, this.day + spd);
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `
      <p class="afti-hint">${L("AFTI.WAUTO.PreviewHint")}</p>
      <div class="afti-row afti-wauto-scrub">
        <strong class="afti-wauto-time">${A.hhmm(this.sec)}</strong>
        <input type="range" name="t" min="0" max="${spd - spm}" step="${spm * 5}" value="${this.sec}" class="afti-grow">
        <button type="button" class="afti-btn small" data-action="play"><i class="fa-solid ${this.timer ? "fa-pause" : "fa-play"}"></i></button>
        <button type="button" class="afti-btn small" data-action="now" data-tooltip="${L("AFTI.WAUTO.Now")}"><i class="fa-solid fa-clock-rotate-left"></i></button>
      </div>
      <ul class="afti-list afti-wauto-timeline">${items.map(it => {
        const s = A.secOfDay(it.time);
        const who = it.token ? esc(it.token.name) : `<i class="fa-solid fa-bell"></i> ${L("AFTI.WAUTO.SceneEvent")}`;
        const step = it.step ? { ...it.step, routeName: routes[it.step.route]?.name } : { do: "action", actions: A.actionsOf(it.event) };
        return `<li data-action="jump" data-sec="${s}" class="${s <= this.sec ? "past" : ""}">
          <strong class="afti-wauto-time">${A.hhmm(s)}</strong><span class="afti-grow">${who} · ${A.stepText(step)}</span></li>`;
      }).join("")}</ul>
      ${items.length ? "" : `<p class="afti-empty">${L("AFTI.WAUTO.NothingScheduled")}</p>`}`;
    return div;
  }

  _replaceHTML(result, content) {
    const list = content.querySelector(".afti-wauto-timeline");
    const scroll = list?.scrollTop ?? 0;
    content.replaceChildren(result);
    const nl = content.querySelector(".afti-wauto-timeline");
    if (nl) nl.scrollTop = scroll;
  }

  _onRender() {
    const range = this.element.querySelector("[name=t]");
    range?.addEventListener("input", ev => {
      this.sec = Number(ev.currentTarget.value);
      this.element.querySelector(".afti-wauto-scrub .afti-wauto-time").textContent = A.hhmm(this.sec);
      this.#ghosts();
    });
    range?.addEventListener("change", () => this.render());
    this.#ghosts();
  }

  #ghosts = foundry.utils.throttle(() => {
    if (canvas.scene === this.scene) drawGhosts(this.day + this.sec);
  }, 60);

  _onClose(options) {
    super._onClose(options);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    clearGhosts();
  }

  static #onJump(event, target) {
    this.sec = Number(target.dataset.sec);
    this.render();
  }

  static #onNow() {
    this.sec = A.secOfDay(game.time.worldTime);
    this.render();
  }

  /** Reproduce el día: 10 minutos de juego cada 0,2 s. */
  static #onPlay() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      return this.render();
    }
    const { spd, spm } = A.dayCfg();
    this.timer = setInterval(() => {
      this.sec = (this.sec + spm * 10) % spd;
      const range = this.element?.querySelector("[name=t]");
      if (range) range.value = this.sec;
      const label = this.element?.querySelector(".afti-wauto-scrub .afti-wauto-time");
      if (label) label.textContent = A.hhmm(this.sec);
      this.#ghosts();
    }, 200);
    this.render();
  }
}
