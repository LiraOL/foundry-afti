const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const COINS = ["pp", "gp", "ep", "sp", "cp"];
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Ventana con un campo por moneda. Misma validación que los comandos. */
export class WalletApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ mode = "pay", target = null, actor = null, ...options } = {}) {
    super(options);
    this.mode = mode;
    this.targetName = target;
    this.actorUuid = actor?.uuid ?? null;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wallet-app"],
    tag: "form",
    window: { title: "AFTI.WALLET.Title", icon: "fa-solid fa-coins", resizable: true },
    position: { width: 440, height: "auto" },
    form: { handler: WalletApp.#onSubmit, closeOnSubmit: false },
    actions: { mode: WalletApp.#onMode, undo: WalletApp.#onUndo, step: WalletApp.#onStep }
  };

  static PARTS = { main: { template: "modules/afti-wallet/templates/wallet.hbs" } };

  #targets() {
    if (game.user.isGM) {
      const list = AFTI.core.utils.party().map(a => ({ uuid: a.uuid, name: a.name }));
      for (const t of canvas.tokens?.controlled ?? []) {
        if (t.actor?.system?.currency && !list.some(x => x.uuid === t.actor.uuid)) list.unshift({ uuid: t.actor.uuid, name: t.actor.name });
      }
      return list;
    }
    const a = AFTI.core.utils.targetActor();
    return a ? [{ uuid: a.uuid, name: a.name }] : [];
  }

  async _prepareContext() {
    const targets = this.#targets();
    if (!this.actorUuid) {
      const byName = this.targetName && targets.find(t => t.name.toLowerCase().startsWith(this.targetName.toLowerCase()));
      this.actorUuid = byName?.uuid ?? targets[0]?.uuid ?? null;
    }
    const actor = this.actorUuid && this.actorUuid !== "party" ? fromUuidSync(this.actorUuid) : null;
    const aliases = { ...game.settings.get("afti-wallet", "aliases") };
    const letterOf = Object.fromEntries(Object.entries(aliases).map(([l, k]) => [k, l]));
    const balance = actor ? AFTI.wallet.balance(actor) : null;
    const coins = COINS.map(k => ({
      key: k,
      label: L(`AFTI.WALLET.Coin.${k}`),
      letter: letterOf[k] ?? k,
      dnd: game.i18n.localize(CONFIG.DND5E.currencies[k]?.abbreviation ?? k),
      have: balance?.[k] ?? null
    }));
    const log = actor ? AFTI.wallet.log(actor).slice(-10).reverse().map(e => ({
      ...e,
      text: AFTI.wallet.format(e.kind === "pay" && e.paid ? e.paid : Object.fromEntries(COINS.map(k => [k, Math.abs(e.delta[k] || 0)]))),
      icon: { earn: "fa-plus", pay: "fa-minus", undo: "fa-rotate-left" }[e.kind] ?? "fa-circle",
      date: new Date(e.time).toLocaleString()
    })) : [];
    const canEarn = game.user.isGM || game.settings.get("afti-wallet", "earnMode") !== "gm";
    return {
      mode: this.mode, isEarn: this.mode === "earn", isPay: this.mode === "pay", canEarn,
      coins, targets, actorUuid: this.actorUuid, isGM: game.user.isGM, log,
      payTargets: AFTI.core.utils.party().filter(a => a.uuid !== this.actorUuid).map(a => ({ uuid: a.uuid, name: a.name })),
      balanceText: balance ? AFTI.wallet.format(balance) : ""
    };
  }

  _onRender() {
    this.element.querySelector("[name=actor]")?.addEventListener("change", ev => {
      this.actorUuid = ev.target.value;
      this.render();
    });
  }

  static #onMode(event, target) {
    this.mode = target.dataset.mode;
    this.render();
  }

  static #onStep(event, target) {
    const input = this.element.querySelector(`[name=${target.dataset.coin}]`);
    input.value = Math.max(0, (Number(input.value) || 0) + Number(target.dataset.step));
  }

  static async #onUndo(event, target) {
    const actor = fromUuidSync(this.actorUuid);
    if (!actor) return;
    await AFTI.wallet.undo(actor, target.dataset.id);
    this.render();
  }

  static async #onSubmit(event, form, formData) {
    const data = formData.object;
    const money = {};
    for (const k of COINS) {
      const raw = String(data[k] ?? "").trim();
      if (raw === "") { money[k] = 0; continue; }
      const n = Number(raw);
      if (!Number.isInteger(n)) return ui.notifications.warn(L("AFTI.WALLET.Error.Invalid"));
      if (n < 0) return ui.notifications.warn(L("AFTI.WALLET.Error.Negative"));
      money[k] = n;
    }
    if (COINS.every(k => !money[k])) return ui.notifications.warn(L("AFTI.WALLET.Error.Zero"));
    const reason = data.reason ?? "";
    try {
      if (data.actor === "party") {
        if (this.mode === "earn") await AFTI.wallet.split(AFTI.core.utils.party(), money, { reason });
        else await AFTI.wallet.doPay(money, { actors: AFTI.core.utils.party(), reason });
      } else {
        const actor = fromUuidSync(data.actor);
        if (!actor) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
        if (this.mode === "earn") await AFTI.wallet.doEarn(money, { actors: [actor], reason });
        else if (data.to) {
          const to = fromUuidSync(data.to);
          await AFTI.wallet.transfer(actor, to, money, { reason });
        } else await AFTI.wallet.doPay(money, { actors: [actor], reason });
      }
      form.reset();
      this.render();
    } catch (err) {
      ui.notifications.error(err.message);
    }
  }
}
