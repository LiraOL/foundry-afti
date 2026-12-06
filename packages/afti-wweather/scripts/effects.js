import { MODULE_ID, DEFAULT_SOUNDS, get, audible, isIndoor } from "./api.js";

const setting = k => game.settings.get(MODULE_ID, k);

/* ------------------------------------------------------------------ */
/*  Punto de escucha: token controlado o token del personaje            */
/* ------------------------------------------------------------------ */

export function listenerToken() {
  return canvas.tokens?.controlled?.[0] ?? game.user.character?.getActiveTokens?.(false, false)?.[0] ?? null;
}

function listenerPoint() {
  const t = listenerToken();
  if (!t) return null;
  return { x: t.center.x, y: t.center.y, elevation: t.document.elevation ?? 0 };
}

/* ------------------------------------------------------------------ */
/*  Sonido local                                                       */
/* ------------------------------------------------------------------ */

let inside = null;

export function layer() {
  return AFTI.core.audio.layer(MODULE_ID, { context: "environment", volume: setting("volume") });
}

export function sounds() {
  return { ...DEFAULT_SOUNDS, ...(setting("sounds") ?? {}) };
}

export function isInsideNow() { return !!inside; }

/**
 * Qué sonar para una clave. Bajo techo, la variante «…In» si existe; si no, la de fuera
 * amortiguada y a la mitad. gain ya incluye el ajuste «Volumen bajo techo».
 */
export function pickSound(key, indoors, all = sounds()) {
  const alt = indoors ? all[`${key}In`] : "";
  if (alt) return { src: alt, muffle: false, gain: setting("indoorVolume") };
  return { src: all[key] ?? "", muffle: !!indoors, gain: indoors ? setting("indoorVolume") * 0.5 : 1 };
}

function isNight() {
  try { return AFTI.wclock?.now?.()?.phase === "night"; } catch { return false; }
}

/** Recalcula el sonido de este cliente (tipo de clima, dentro o fuera, día o noche). */
export function updateSound({ fade = 1500 } = {}) {
  if (!canvas.ready) return;
  const w = audible(canvas.scene);
  const pt = listenerPoint();
  const now = !!w?.indoorScene || (pt ? isIndoor(pt) : false);
  if (now !== inside) {
    const first = inside === null;
    inside = now;
    if (!first) Hooks.callAll("afti.wweather.indoorChanged", inside);
  }
  const l = layer();
  if (!w || setting("volume") <= 0) return l.stop({ fade });
  const all = sounds();
  // De noche, el ambiente despejado son grillos (si hay sonido de noche).
  const key = w.type === "clear" && isNight() && (all.night || all.nightIn) ? "night" : w.type;
  const s = pickSound(key, inside, all);
  const vol = setting("volume") * (0.45 + 0.55 * w.intensity);
  l.play(s.src, { volume: vol, gain: s.gain, muffle: s.muffle, fade });
}

/* ------------------------------------------------------------------ */
/*  Niebla alrededor del token                                         */
/* ------------------------------------------------------------------ */

let fogTexture = null;
function radialTexture() {
  if (fogTexture) return fogTexture;
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.45, "rgba(255,255,255,0)");
  g.addColorStop(0.8, "rgba(255,255,255,0.7)");
  g.addColorStop(1, "rgba(255,255,255,1)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  fogTexture = PIXI.Texture.from(c);
  return fogTexture;
}

export class FogOverlay {
  container = null;

  draw() {
    this.destroy();
    if (!canvas.ready || !canvas.primary) return;
    const c = new PIXI.Container();
    c.name = "afti-wweather-fog";
    c.elevation = Infinity;
    c.sortLayer = 1001;          // encima del clima nativo
    c.sort = 0;
    c.zIndex = 0;
    c.eventMode = "none";
    this.hole = c.addChild(new PIXI.Sprite(radialTexture()));
    this.hole.anchor.set(0.5);
    this.rest = c.addChild(new PIXI.Graphics());
    this.container = canvas.primary.addChild(c);
    this.refresh();
  }

  destroy() {
    if (this.container && !this.container.destroyed) {
      this.container.parent?.removeChild(this.container);
      this.container.destroy({ children: true });
    }
    this.container = null;
  }

  /** Muestra la niebla si el clima es niebla y estamos fuera. */
  refresh() {
    const c = this.container;
    if (!c || c.destroyed) return;
    const w = get(canvas.scene);
    const t = listenerToken();
    const active = w.type === "fog" && !w.disabled && !!t;
    const pt = t ? { x: t.center.x, y: t.center.y, elevation: t.document.elevation } : null;
    if (!active || isIndoor(pt)) { c.visible = false; return; }
    c.visible = true;
    const r = Math.max(1, setting("fogRadius")) * canvas.grid.size;
    const outer = r / 0.45;                  // la parte clara del degradado llega al 45 %
    this.hole.width = this.hole.height = outer * 2;
    this.hole.position.set(pt.x, pt.y);
    const alpha = 0.55 + 0.4 * w.intensity;
    c.alpha = alpha;
    const d = canvas.dimensions.rect;
    const x0 = pt.x - outer, x1 = pt.x + outer, y0 = pt.y - outer, y1 = pt.y + outer;
    const g = this.rest;
    g.clear().beginFill(0xffffff, 1);
    g.drawRect(d.x, d.y, d.width, Math.max(0, y0 - d.y));                       // arriba
    g.drawRect(d.x, y1, d.width, Math.max(0, d.y + d.height - y1));             // abajo
    g.drawRect(d.x, y0, Math.max(0, x0 - d.x), y1 - y0);                         // izquierda
    g.drawRect(x1, y0, Math.max(0, d.x + d.width - x1), y1 - y0);                // derecha
    g.endFill();
  }
}

/* ------------------------------------------------------------------ */
/*  Relámpagos                                                         */
/* ------------------------------------------------------------------ */

export function flash({ strength = 1 } = {}) {
  const reduce = setting("reduceFlashes");
  const el = document.createElement("div");
  el.className = "afti-wweather-flash";
  const peak = (reduce ? 0.12 : 0.65) * strength * (inside ? 0.35 : 1);
  el.style.setProperty("--peak", String(peak));
  el.style.animationDuration = reduce ? "1.6s" : "0.7s";
  document.body.append(el);
  setTimeout(() => el.remove(), 2000);
  // Trueno con retraso; bajo techo, el de interior (o el de fuera amortiguado).
  const delay = 400 + Math.random() * 2200;
  setTimeout(() => {
    const s = pickSound("thunder", inside);
    if (!s.src) return;
    layer().oneShot(s.src, { volume: s.gain, muffle: s.muffle });
  }, delay);
}
