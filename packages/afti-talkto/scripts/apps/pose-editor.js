const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "afti-talkto";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Editor de poses y ajustes de conversación de un actor. */
export class PoseEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ actor, ...options } = {}) {
    super({ id: `afti-talkto-poses-${actor.id}`, ...options });
    this.actor = actor;
    this.draft = null;
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["afti-app", "afti-talkto-editor"],
    window: { title: "AFTI.TALKTO.PoseEditor", icon: "fa-solid fa-masks-theater", resizable: true },
    position: { width: 620, height: 720 },
    form: { handler: PoseEditor.#onSubmit, closeOnSubmit: false, submitOnChange: false },
    actions: { addPose: PoseEditor.#onAdd, removePose: PoseEditor.#onRemove, pick: PoseEditor.#onPick, preview: PoseEditor.#onPreview, voiceTest: PoseEditor.#onVoiceTest }
  };

  static PARTS = { main: { template: "modules/afti-talkto/templates/pose-editor.hbs", scrollable: [".afti-talkto-poses"] } };

  get title() { return `${L("AFTI.TALKTO.PoseEditor")}: ${this.actor.name}`; }

  async _prepareContext() {
    const d = AFTI.talkto.talkData(this.actor);
    this.draft ??= foundry.utils.deepClone(d);
    const canBrowse = game.user.can("FILES_BROWSE");
    return {
      d: this.draft, isGM: game.user.isGM, canBrowse,
      isNPC: !this.actor.hasPlayerOwner,
      sides: { auto: L("AFTI.TALKTO.Side.auto"), left: L("AFTI.TALKTO.Side.left"), right: L("AFTI.TALKTO.Side.right") },
      poses: this.draft.poses.map((p, i) => ({
        ...p, index: i, isDefault: p.id === this.draft.defaultPose, thumb: p.img || this.draft.portrait || this.actor.img
      })),
      repliesText: (this.draft.replies ?? []).join("\n"),
      greetingsText: (this.draft.greetings ?? []).join("\n"),
      greetingModes: { random: L("AFTI.TALKTO.GreetingModes.random"), all: L("AFTI.TALKTO.GreetingModes.all") },
      languageOptions: AFTI.talkto.languages.active() ? AFTI.talkto.languages.optionsHTML(this.actor, this.draft.language) : "",
      actorId: this.actor.id,
      voices: [
        { value: "none", label: L("AFTI.TALKTO.Voices.none") },
        ...["low", "mid", "high"].map(k => ({ value: AFTI.talkto.VOICES[k], label: L(`AFTI.TALKTO.Voices.${k}`) }))
      ]
    };
  }

  /** Lee el formulario actual al borrador (para no perder cambios al añadir/borrar). */
  #readForm() {
    const fd = new foundry.applications.ux.FormDataExtended(this.element).object;
    const data = foundry.utils.expandObject(fd);
    const d = this.draft;
    if (game.user.isGM) {
      d.enabled = !!data.enabled;
      d.side = data.side ?? d.side;
      d.range = Number(data.range ?? d.range) || 0;
      d.background = data.background ?? "";
      d.requireApproval = !!data.requireApproval;
      const list = text => String(text ?? "").split("\n").map(s => s.trim()).filter(Boolean);
      d.replies = list(data.replies);
      d.greetings = list(data.greetings);
      d.greetingMode = data.greetingMode ?? d.greetingMode;
      d.language = data.language ?? d.language;       // sin Polyglot no hay selector: se conserva
    }
    d.displayName = data.displayName ?? d.displayName;
    d.voice = data.voice ?? "";
    d.portrait = String(data.portrait ?? d.portrait ?? "").trim();
    d.defaultPose = data.defaultPose ?? d.defaultPose;
    const poses = Object.values(data.poses ?? {});
    d.poses = poses.map((p, i) => ({
      id: d.poses[i]?.id ?? foundry.utils.randomID(),
      name: p.name || `${L("AFTI.TALKTO.Pose")} ${i + 1}`,
      img: p.img || "",
      scale: Number(p.scale) || 1,
      offsetX: Number(p.offsetX) || 0,
      offsetY: Number(p.offsetY) || 0,
      mirror: !!p.mirror
    }));
  }

  static #onAdd() {
    this.#readForm();
    const id = foundry.utils.randomID();
    const names = ["neutral", "happy", "angry", "sad", "surprised"];
    const n = this.draft.poses.length;
    this.draft.poses.push({
      id, name: L(`AFTI.TALKTO.PoseName.${names[n] ?? "neutral"}`),
      img: "", scale: 1, offsetX: 0, offsetY: 0, mirror: false
    });
    if (!this.draft.defaultPose) this.draft.defaultPose = id;
    this.render();
  }

  static #onRemove(event, target) {
    this.#readForm();
    this.draft.poses.splice(Number(target.dataset.index), 1);
    if (!this.draft.poses.some(p => p.id === this.draft.defaultPose)) this.draft.defaultPose = this.draft.poses[0]?.id ?? null;
    this.render();
  }

  static #onPick(event, target) {
    const input = this.element.querySelector(`[name="${target.dataset.target}"]`);
    const FP = foundry.applications.apps.FilePicker.implementation;
    new FP({
      type: target.dataset.type ?? "image", current: input?.value,
      callback: path => { if (input) { input.value = path; input.dispatchEvent(new Event("change")); } }
    }).browse();
  }

  /** Cuatro pitidos con el ritmo del texto letra a letra. */
  static #onVoiceTest() {
    const src = AFTI.talkto.voiceOf(this.element.querySelector("[name=voice]")?.value ?? "");
    if (!src) return;
    const volume = game.settings.get(MODULE_ID, "voiceVolume");
    for (let i = 0; i < 4; i++) setTimeout(() => foundry.audio.AudioHelper.play({ src, volume, loop: false }, false), i * 84);
  }

  static #onPreview(event, target) {
    const input = this.element.querySelector(`[name="${target.dataset.target}"]`);
    const img = target.closest(".afti-talkto-pose")?.querySelector("img");
    if (img && input) img.src = input.value || this.element.querySelector("[name=portrait]")?.value || this.actor.img;
  }

  static async #onSubmit() {
    this.#readForm();
    const d = this.draft;
    const flags = { displayName: d.displayName, portrait: d.portrait, poses: d.poses, defaultPose: d.defaultPose, voice: d.voice };
    if (game.user.isGM) Object.assign(flags, {
      enabled: d.enabled, side: d.side, range: d.range, background: d.background,
      requireApproval: d.requireApproval, replies: d.replies,
      greetings: d.greetings, greetingMode: d.greetingMode, language: d.language
    });
    await this.actor.update({ [`flags.${MODULE_ID}`]: flags }, { afti: { source: MODULE_ID } });
    ui.notifications.info(L("AFTI.TALKTO.Saved"));
  }
}
