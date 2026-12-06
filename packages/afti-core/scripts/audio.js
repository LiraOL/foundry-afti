/**
 * Capa de audio local (solo este cliente). Un sonido en bucle a la vez, con fundidos,
 * volumen propio y efecto amortiguado (filtro paso bajo) para interiores.
 */
export class AudioLayer {
  constructor(id, { context = "environment", volume = 1 } = {}) {
    this.id = id;
    this.contextName = context;
    this._volume = volume;     // volumen de la capa (0..1)
    this._gain = 1;            // multiplicador temporal (p. ej. interiores)
    this._muffled = false;
    this.sound = null;
    this.src = null;
    this._token = 0;
  }

  get context() {
    return game.audio[this.contextName] ?? game.audio.environment;
  }

  get target() {
    return Math.clamp(this._volume * this._gain, 0, 1);
  }

  /**
   * Reproduce src en bucle; si ya suena, solo ajusta volumen.
   * gain y muffle (opcionales) se aplican solo al sonido nuevo: el anterior se desvanece tal como estaba.
   */
  async play(src, { volume, gain, muffle, fade = 1500, loop = true } = {}) {
    if (volume !== undefined) this._volume = volume;
    if (!src) return this.stop({ fade });
    if (this.sound && this.src === src && this.sound.playing) {
      if (gain !== undefined) this._gain = gain;
      if (muffle !== undefined && !!muffle !== this._muffled) this.muffle(muffle);
      return this.sound.fade(this.target, { duration: fade });
    }
    const token = ++this._token;
    const old = this.sound;
    if (old) old.stop({ fade, volume: 0 }).catch(() => {});
    if (gain !== undefined) this._gain = gain;
    if (muffle !== undefined) this._muffled = !!muffle;
    const sound = new foundry.audio.Sound(src, { context: this.context });
    this.sound = sound;
    this.src = src;
    try {
      await sound.load();
      if (token !== this._token) return sound.stop?.();
      await sound.play({ loop, volume: 0 });
      this._applyMuffle();
      await sound.fade(this.target, { duration: fade });
    } catch (err) {
      console.warn(`AFTI | capa ${this.id}: no se pudo reproducir ${src}`, err);
    }
    return sound;
  }

  /** Sonido puntual (no en bucle) que no sustituye al actual. */
  async oneShot(src, { volume = 1, muffle = false } = {}) {
    if (!src) return null;
    const sound = await foundry.audio.AudioHelper.play({ src, volume: Math.clamp(volume * this._volume, 0, 1), loop: false }, false);
    if (muffle && typeof sound?.applyEffects === "function") {
      try { sound.applyEffects([AudioLayer.lowpass(sound.context)]); } catch (err) { console.warn("AFTI | no se pudo aplicar el filtro", err); }
    }
    return sound;
  }

  static lowpass(context) {
    return new foundry.audio.BiquadFilterEffect(context, { type: "lowpass", intensity: 6 });
  }

  async stop({ fade = 1500 } = {}) {
    this._token++;
    const s = this.sound;
    this.sound = null;
    this.src = null;
    if (s?.playing) await s.stop({ fade, volume: 0 }).catch(() => {});
  }

  /** Fundido a un volumen de capa. */
  async fade(volume, ms = 1500) {
    this._volume = volume;
    if (this.sound?.playing) await this.sound.fade(this.target, { duration: ms });
  }

  /** Multiplicador temporal (p. ej. volumen interior) con fundido. */
  async gain(value, ms = 1500) {
    this._gain = value;
    if (this.sound?.playing) await this.sound.fade(this.target, { duration: ms });
  }

  /** Cambia el volumen sin fundido. */
  volume(v) {
    if (v === undefined) return this._volume;
    this._volume = v;
    if (this.sound?.playing) this.sound.volume = this.target;
    return v;
  }

  /** Activa o quita el efecto amortiguado. */
  muffle(on = true) {
    this._muffled = !!on;
    this._applyMuffle();
  }

  _applyMuffle() {
    const s = this.sound;
    if (!s?.playing || typeof s.applyEffects !== "function") return;
    try {
      const effects = this._muffled ? [AudioLayer.lowpass(s.context)] : [];
      s.applyEffects(effects);
    } catch (err) {
      console.warn("AFTI | no se pudo aplicar el filtro", err);
    }
  }
}
