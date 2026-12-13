const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = s => AFTI.core.utils.escape(s);

/** Ventana del jugador: motivo rápido + frase opcional. */
export class CallDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-callgm-dialog",
    classes: ["afti-app", "afti-callgm-dialog"],
    window: { title: "AFTI.CALLGM.Button", icon: "fa-solid fa-hand" },
    position: { width: 420 },
    actions: { send: CallDialog.#onSend }
  };
  static PARTS = { main: { template: "modules/afti-callgm/templates/dialog.hbs" } };

  async _prepareContext() {
    return { reasons: AFTI.callgm.reasons(), allowText: game.settings.get("afti-callgm", "allowText") };
  }

  static async #onSend(event, target) {
    const text = this.element.querySelector("[name=text]")?.value ?? "";
    const res = await AFTI.callgm.call(target.dataset.reason, text);
    if (res) this.close();
  }
}

/** Lista de avisos para los GM (ventana y sección de W.Control). */
export class CallListApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-callgm-list",
    classes: ["afti-app", "afti-callgm-list"],
    window: { title: "AFTI.CALLGM.ListTitle", icon: "fa-solid fa-bell", resizable: true },
    position: { width: 460, height: "auto" }
  };
  static PARTS = { main: { template: "modules/afti-callgm/templates/list.hbs" } };

  static context() {
    const reasons = Object.fromEntries(AFTI.callgm.reasons().map(r => [r.id, r]));
    const calls = AFTI.callgm.pending().map(c => {
      const r = reasons[c.reason] ?? { label: c.reason, icon: "fa-solid fa-bell" };
      const user = game.users.get(c.user);
      const actor = c.actor ? fromUuidSync(c.actor) : null;
      return {
        ...c, reasonLabel: r.label, icon: r.icon, urgent: !!r.urgent,
        userName: user?.name ?? "?", actorName: actor?.name ?? "",
        hour: new Date(c.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };
    });
    const players = game.users.filter(u => !u.isGM).sort((a, b) => b.active - a.active || a.name.localeCompare(b.name)).map(u => ({ id: u.id, name: u.name, active: u.active }));
    return { calls, quick: AFTI.callgm.quickReplies(), players };
  }

  async _prepareContext() { return CallListApp.context(); }

  _onRender() { CallListApp.bind(this.element); }

  /** Dibuja la lista dentro de un elemento cualquiera (W.Control). */
  static async renderInto(element) {
    element.innerHTML = await foundry.applications.handlebars.renderTemplate("modules/afti-callgm/templates/list.hbs", CallListApp.context());
    CallListApp.bind(element);
  }

  static bind(root) {
    // Aviso del GM a todos o a un jugador, sin que nadie haya llamado.
    const box = root.querySelector("[data-notice]");
    if (box) {
      const input = box.querySelector("[name=notice]");
      const send = async () => {
        const text = input.value.trim();
        if (!text) return;
        const to = box.querySelector("[name=noticeTo]").value;
        input.value = "";
        await AFTI.callgm.notice(text, to ? [to] : []);
      };
      box.querySelector("[data-notice-send]").addEventListener("click", send);
      input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); send(); } });
    }
    root.querySelectorAll("[data-call-action]").forEach(btn => btn.addEventListener("click", async () => {
      const id = btn.closest("[data-call-id]").dataset.callId;
      const act = btn.dataset.callAction;
      if (act === "quick") return AFTI.callgm.reply(id, btn.dataset.text);
      if (act === "write") {
        const input = btn.closest("[data-call-id]").querySelector("[name=reply]");
        if (input?.value.trim()) return AFTI.callgm.reply(id, input.value.trim());
        return;
      }
      if (act === "seen") return AFTI.callgm.setStatus(id, "seen");
      if (act === "done") return AFTI.callgm.setStatus(id, "done");
    }));
  }
}

export { esc };
