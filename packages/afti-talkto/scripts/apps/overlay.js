const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "afti-talkto";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Escena de conversación: fondo, retratos a ambos lados y caja de diálogo. */
export class TalkOverlay extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-talkto-overlay",
    classes: ["afti-talkto-overlay"],
    window: { frame: false, positioned: false },
    actions: {
      say: TalkOverlay.#onSay, pose: TalkOverlay.#onPose,
      leave: TalkOverlay.#onLeave, end: TalkOverlay.#onEnd, speaker: TalkOverlay.#onSpeaker,
      audience: TalkOverlay.#onAudience, minimize: TalkOverlay.#onMinimize, reply: TalkOverlay.#onReply,
      mode: TalkOverlay.#onMode, volume: TalkOverlay.#onVolume, addNpc: TalkOverlay.#onAddNpc,
      removeNpc: TalkOverlay.#onRemoveNpc
    }
  };

  static PARTS = { main: { template: "modules/afti-talkto/templates/overlay.hbs" } };

  collapsed = false;
  #animated = null;     // última línea animada (time)
  #speakTimer = null;
  #speakSent = 0;
  #speakWho = null;     // a quién pertenece la última señal (el GM cambia de personaje)
  #hold = null;         // «Hablo yo» mantenido: repite la señal hasta soltarlo
  #front = null;        // quién estaba delante en el último dibujado
  #draft = "";          // texto a medio escribir (se conserva al redibujar)

  get api() { return AFTI.talkto; }

  async _prepareContext() {
    const s = this.api.state();
    const npcList = (s.npcs ?? []).map(n => n.actor);
    const npc = fromUuidSync(npcList[0]);
    const npcData = this.api.talkData(npc);
    const myActor = this.api.myActor(s);
    const dim = game.settings.get(MODULE_ID, "dimOthers");
    const front = this.api.currentSpeaker(s);      // uno solo: el que se ve delante de todos
    const sprite = (uuid, side, poseId, isNpc) => {
      const actor = fromUuidSync(uuid);
      if (!actor) return null;
      const d = this.api.talkData(actor);
      const pose = this.api.poseOf(actor, poseId);
      return {
        uuid, side, isNpc, name: d.displayName, img: pose.img,
        transform: `translate(${pose.offsetX || 0}px, ${pose.offsetY || 0}px) scale(${pose.scale || 1})${pose.mirror ? " scaleX(-1)" : ""}`,
        speaking: uuid === front,
        mine: uuid === myActor
      };
    };
    const left = [], right = [];
    for (const n of s.npcs ?? []) {
      const sp = sprite(n.actor, n.side ?? "right", n.pose, true);
      if (sp) (sp.side === "left" ? left : right).push(sp);
    }
    for (const p of s.participants ?? []) {
      const sp = sprite(p.actor, p.side, p.pose, false);
      if (sp) (sp.side === "left" ? left : right).push(sp);
    }
    const anySpeaking = [...left, ...right].some(x => x.speaking);
    for (const x of [...left, ...right]) x.dimmed = anySpeaking && !x.speaking;

    const names = Object.fromEntries([...left, ...right].map(x => [x.uuid, x.name]));
    // Cada uno solo ve las líneas que oyó (susurros y distancia).
    const log = this.api.heardLog(s).slice(-6).map((l, i, arr) => ({
      ...l, ...this.api.lineView(l, s), name: names[l.actor] ?? fromUuidSync(l.actor)?.name ?? "?", last: i === arr.length - 1,
      volIcon: l.volume && l.volume !== "normal" ? this.api.VOLUME_ICONS[l.volume] : null,
      volLabel: l.volume && l.volume !== "normal" ? L(`AFTI.TALKTO.Volume.${l.volume}`) : ""
    }));
    const last = log.at(-1);
    const speakerUuid = front ?? last?.actor;

    const mine = myActor ? fromUuidSync(myActor) : null;
    const myPoses = mine ? this.api.talkData(mine).poses.map(p => ({ ...p, active: p.id === this.#currentPose(s, myActor) })) : [];
    const trigger = game.settings.get(MODULE_ID, "speakTrigger");
    const modeRenderer = s.mode !== "talk" ? this.api.getMode(s.mode) : null;
    // PNJ cuyas poses maneja el GM: el que habla (o el primero).
    const voice = game.user.isGM ? (this.api.getVoice() ?? s.speaker) : null;
    const focusNpc = [voice, s.speaker].find(u => u && npcList.includes(u)) ?? npcList[0];
    const focusData = this.api.talkData(fromUuidSync(focusNpc));
    const vol = this.api.getVolume();
    const tongue = this.api.languages.active() ? this.#languageContext(game.user.isGM ? (voice ?? focusNpc) : myActor) : null;

    return {
      tongue,
      s, npcData, left, right, log, dim, front, collapsed: this.collapsed,
      // Todos los retratos miden lo mismo: el tamaño depende del lado con más gente.
      count: Math.max(1, left.length, right.length),
      fit: game.settings.get(MODULE_ID, "portraitFit"),
      title: npcList.map(u => this.api.talkData(fromUuidSync(u)).displayName).join(", "),
      background: npcData.background,
      speakerName: names[speakerUuid] ?? "",
      isGM: game.user.isGM, myActor, myPoses,
      showSpeakBtn: trigger !== "typing" && !!myActor, holding: !!this.#hold,
      people: [...left, ...right].map(x => ({
        uuid: x.uuid, name: x.name, active: front === x.uuid, selected: (voice ?? focusNpc) === x.uuid,
        removable: x.isNpc && npcList.length > 1
      })),
      showVolume: game.user.isGM || !!myActor,
      volumes: this.api.VOLUMES.map(v => ({ id: v, icon: this.api.VOLUME_ICONS[v], label: L(`AFTI.TALKTO.Volume.${v}`), active: v === vol })),
      focusNpc,
      audienceAll: s.audience === "all",
      replies: game.user.isGM ? npcData.replies : [],
      npcPoses: game.user.isGM ? focusData.poses.map(p => ({ ...p, active: p.id === this.#currentPose(s, focusNpc) })) : [],
      hasModeSlot: !!modeRenderer,
      modes: game.user.isGM ? [{ id: "talk", label: L("AFTI.TALKTO.Mode.talk") },
        ...(this.api.getMode("shop") ? [{ id: "shop", label: L("AFTI.TALKTO.Mode.shop") }] : [])].map(m => ({ ...m, active: m.id === s.mode })) : []
    };
  }

  /** Idiomas del personaje que habla y, para el GM, quién los entiende. */
  #languageContext(uuid) {
    const actor = uuid ? fromUuidSync(uuid) : null;
    return actor ? { options: this.api.languages.optionsHTML(actor), hint: this.#languageHint(actor) } : null;
  }

  #languageHint(actor) {
    const lang = this.api.languages.current(actor), esc = AFTI.core.utils.escape;
    const { yes, no } = this.api.understoodBy(lang, actor.uuid);
    if (this.api.languages.magic(actor).understood) return L("AFTI.TALKTO.Lang.Tongues");
    if (!game.user.isGM) return this.api.languages.magic(actor).understands ? L("AFTI.TALKTO.Lang.Comprehends") : "";
    if (!no.length || !yes.length) return L(no.length ? "AFTI.TALKTO.Lang.Nobody" : "AFTI.TALKTO.Lang.Everybody");
    return L("AFTI.TALKTO.Lang.NotBy", { names: esc(no.join(", ")) });
  }

  /** Actor por el que habla este usuario ahora (el GM, el de «Hablar como»). */
  #speakingActor() {
    const s = this.api.state();
    const uuid = game.user.isGM ? (this.element.querySelector("[name=sayAs]")?.value || s.npcs?.[0]?.actor) : this.api.myActor(s);
    return uuid ? fromUuidSync(uuid) : null;
  }

  /** El selector de idiomas sigue a quien habla. */
  #syncLanguage({ options = true } = {}) {
    const sel = this.element?.querySelector("[name=language]"), actor = sel ? this.#speakingActor() : null;
    if (!actor) return;
    if (options) sel.innerHTML = this.api.languages.optionsHTML(actor);
    this.element.querySelector(".afti-talkto-tongue .hint").innerHTML = this.#languageHint(actor);
  }

  #currentPose(s, uuid) {
    const n = (s.npcs ?? []).find(x => x.actor === uuid);
    if (n) return n.pose;
    return s.participants.find(p => p.actor === uuid)?.pose;
  }

  /** GM: el selector «hablar como» sigue al personaje elegido. */
  syncVoice() {
    if (!this.rendered) return;
    const v = this.api.getVoice();
    const sel = this.element.querySelector("[name=sayAs]");
    if (sel && v && [...sel.options].some(o => o.value === v)) sel.value = v;
    this.#syncLanguage();
  }

  /** Marca el volumen activo sin redibujar. */
  syncVolume() {
    if (!this.rendered) return;
    const v = this.api.getVolume();
    this.element.querySelectorAll("[data-action=volume]").forEach(b => b.classList.toggle("active", b.dataset.volume === v));
    this.element.querySelector(".afti-talkto-box")?.setAttribute("data-volume", v);
  }

  async _onRender(context) {
    const el = this.element;
    el.classList.toggle("collapsed", this.collapsed);
    el.style.setProperty("--afti-dim", String(1 - (context.dim ?? 0.5)));

    // GM: cambiar «hablar como» también cambia su voz en el chat.
    el.querySelector("[name=sayAs]")?.addEventListener("change", ev => this.api.setVoice(ev.target.value, { notify: false }));
    el.querySelector("[name=language]")?.addEventListener("change", ev => {
      const actor = this.#speakingActor();
      if (actor) this.api.languages.choose(actor, ev.target.value);
      this.#syncLanguage({ options: false });
    });
    this.syncVolume();

    // Quien pasa a tener la palabra sale al frente con una animación corta.
    if (context.front && context.front !== this.#front) el.querySelector(".afti-talkto-sprite.speaking")?.classList.add("enter");
    this.#front = context.front;

    // Entrada de texto: Enter envía; escribir activa «está hablando».
    const input = el.querySelector("[name=say]");
    if (input) {
      input.value = this.#draft;
      if (document.activeElement === input) input.setSelectionRange(input.value.length, input.value.length);
      input.addEventListener("keydown", ev => { if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); this.#send(input); } });
      // Con «input» y no con las teclas: así cuentan también el dictado, pegar y el teclado de la tablet.
      input.addEventListener("input", () => {
        this.#draft = input.value;
        const trig = game.settings.get(MODULE_ID, "speakTrigger");
        // El GM habla como el personaje elegido en «Hablar como» (puede cambiarlo sin que se redibuje).
        const who = game.user.isGM ? el.querySelector("[name=sayAs]")?.value : context.myActor;
        if (!who || trig === "button") return;
        // La señal caduca a los 6 s: se repite mientras siga escribiendo.
        if (!this.#speakTimer || who !== this.#speakWho || Date.now() - this.#speakSent > 3000) {
          if (this.#speakTimer && who !== this.#speakWho) this.api.speak(this.#speakWho, false);
          this.api.speak(who, true);
          this.#speakSent = Date.now();
          this.#speakWho = who;
        }
        clearTimeout(this.#speakTimer);
        this.#speakTimer = setTimeout(() => { this.api.speak(who, false); this.#speakTimer = null; }, 2500);
      });
    }

    // «Hablo yo»: se mantiene pulsado (ratón, dedo, o Espacio con el botón enfocado).
    const talkBtn = el.querySelector(".afti-talkto-hold");
    talkBtn?.addEventListener("pointerdown", ev => { if (ev.button === 0) { ev.preventDefault(); this.#startHold(); } });
    talkBtn?.addEventListener("contextmenu", ev => ev.preventDefault());       // pulsación larga en la tablet
    talkBtn?.addEventListener("keydown", ev => { if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); if (!ev.repeat) this.#startHold(); } });

    // La caja muestra siempre la última línea.
    const lines = el.querySelector(".afti-talkto-lines");
    if (lines) lines.scrollTop = lines.scrollHeight;

    // Efecto letra a letra en la última línea.
    const lastLine = el.querySelector(".afti-talkto-line.last .afti-talkto-text");
    const last = context.log.at(-1);
    if (lastLine && last && last.time !== this.#animated) {
      this.#animated = last.time;
      if (game.settings.get(MODULE_ID, "typewriter")) this.#typewriter(lastLine, last);
    }

    // Modo extra (Shopy).
    if (context.hasModeSlot) {
      const slot = el.querySelector(".afti-talkto-mode");
      const renderer = this.api.getMode(context.s.mode);
      try { await renderer?.(slot, context.s, this); } catch (err) { console.error(err); }
    }
  }

  #typewriter(node, line) {
    const full = node.textContent;
    node.textContent = "";
    const actor = fromUuidSync(line.actor);
    const voice = this.api.voiceOf(actor);
    const vol = game.settings.get(MODULE_ID, "voiceVolume");
    let i = 0;
    const step = () => {
      if (!node.isConnected) return;
      i += 2;
      node.textContent = full.slice(0, i);
      if (voice && i % 6 === 0) foundry.audio.AudioHelper.play({ src: voice, volume: vol, loop: false }, false);
      if (i < full.length) setTimeout(step, 28);
    };
    step();
  }

  async #send(input) {
    const text = input.value.trim();
    if (!text) return;
    const actor = this.#speakingActor(), uuid = actor?.uuid;
    if (!actor) return;
    input.value = this.#draft = "";
    // El mensaje va al chat como diálogo del personaje; el GM activo lo pasa a la caja.
    // El volumen (susurro, normal, grito) y los destinatarios los pone TalkTo al crear el mensaje.
    await this.api.sayAs(actor, text);
    // Se apaga un poco después, cuando la línea ya está en la caja (así el retrato no parpadea).
    if (this.#speakTimer) {
      clearTimeout(this.#speakTimer);
      this.#speakTimer = setTimeout(() => { this.api.speak(uuid, false); this.#speakTimer = null; }, 700);
    }
  }

  /** Actualiza iluminación sin redibujar. */
  refreshSpeaking() {
    if (!this.rendered) return;
    const front = this.#front = this.api.currentSpeaker();
    const sprites = [...this.element.querySelectorAll(".afti-talkto-sprite")];
    for (const sp of sprites) {
      sp.classList.remove("enter");
      sp.classList.toggle("speaking", sp.dataset.actor === front);
      sp.classList.toggle("dimmed", !!front && sp.dataset.actor !== front);
    }
    const speaker = sprites.find(sp => sp.dataset.actor === front);
    const nameEl = this.element.querySelector(".afti-talkto-name");
    if (nameEl && speaker) nameEl.textContent = speaker.dataset.name;
  }

  static #onSay() { this.#send(this.element.querySelector("[name=say]")); }

  #startHold() {
    const me = this.api.myActor();
    if (!me || this.#hold) return;
    const win = this.element.ownerDocument.defaultView;
    const stop = new AbortController();
    const end = () => this.#release();
    // Se suelta esté donde esté el puntero, y también si se cambia de ventana.
    for (const type of ["pointerup", "pointercancel", "blur"]) win.addEventListener(type, end, { signal: stop.signal, capture: true });
    win.addEventListener("keyup", ev => { if (ev.key === " " || ev.key === "Enter") end(); }, { signal: stop.signal, capture: true });
    this.#hold = { me, stop, timer: setInterval(() => this.api.speak(me, true), 3000) };      // la señal caduca a los 6 s
    this.api.speak(me, true);
    this.element.querySelector(".afti-talkto-hold")?.classList.add("active");
  }

  #release() {
    if (!this.#hold) return;
    const { me, stop, timer } = this.#hold;
    this.#hold = null;
    clearInterval(timer);
    stop.abort();
    this.api.speak(me, false);
    this.element?.querySelector(".afti-talkto-hold")?.classList.remove("active");
  }

  _onClose(options) {
    this.#release();
    this.#draft = "";
    this.#front = null;
    return super._onClose(options);
  }
  static async #onPose(event, target) {
    const actor = target.dataset.actor;
    await this.api.setPose(actor, target.dataset.pose).catch(e => ui.notifications.warn(e.message));
  }
  static async #onLeave() {
    const me = this.api.myActor();
    if (me) await this.api.leave(me).catch(e => ui.notifications.warn(e.message));
    this.close();
  }
  static async #onEnd() {
    if (await AFTI.core.utils.confirm(L("AFTI.TALKTO.End"), L("AFTI.TALKTO.EndConfirm"))) this.api.end();
  }
  static #onSpeaker(event, target) { this.api.setSpeaker(target.dataset.actor || null); }
  static #onAudience() { this.api.setAudience(this.api.state().audience === "all" ? "participants" : "all"); }
  static #onMinimize() { this.collapsed = !this.collapsed; this.render(); }
  static async #onReply(event, target) {
    const s = this.api.state();
    const uuid = this.element.querySelector("[name=sayAs]")?.value;
    const actor = fromUuidSync((s.npcs ?? []).some(n => n.actor === uuid) ? uuid : s.npcs?.[0]?.actor);
    await this.api.sayAs(actor, target.dataset.text);
  }
  static #onMode(event, target) { this.api.setMode(target.dataset.mode); }
  static #onVolume(event, target) { this.api.setVolume(target.dataset.volume); }
  static #onAddNpc() { this.api.addSelectedNpcs(); }
  static #onRemoveNpc(event, target) {
    event.stopPropagation();
    this.api.removeNpc(target.dataset.actor).catch(e => ui.notifications.warn(e.message));
  }
}
