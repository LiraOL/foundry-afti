/**
 * Globos en el mapa: lo que se dice en una conversación sale sobre el token de quien habla, y unos puntos mientras
 * escribe. Solo los ve quien lo oye. Lo que se susurra no sale en el mapa.
 */
const MODULE_ID = "afti-talkto";
const shown = new Map();       // id del token -> { el, timer, text }
const enabled = () => game.settings.get(MODULE_ID, "bubbles");

/** Encima del token, centrado, con el tamaño de la interfaz de la escena. */
function place(el, token) {
  const scale = canvas.dimensions.uiScale ?? 1;
  el.style.left = `${token.x + token.w / 2}px`;
  el.style.top = `${token.y - 6 * scale}px`;
  el.style.setProperty("--ui", scale);
}

function show(token, el, ms, text) {
  const box = canvas.hud?.bubbles?.element ?? document.getElementById("chat-bubbles");
  if (!box) return;
  hideBubble(token.id);
  place(el, token);
  box.append(el);
  shown.set(token.id, { el, text, timer: setTimeout(() => hideBubble(token.id), ms) });
}

/**
 * Globo con lo que se dice. `view`: cómo lo lee este usuario ({text, fontStyle}).
 * `inside`: está en la conversación, así que sabe quién habla aunque no lo tenga a la vista.
 */
export function showText(token, view, { vol = "normal", inside = false } = {}) {
  if (!enabled() || vol === "whisper" || !token || !view?.text) return;
  if (!token.visible && (!inside || token.document.hidden)) return;
  const el = document.createElement("div");
  el.className = `afti-talk-bubble vol-${vol}`;
  const text = document.createElement("span");
  text.textContent = view.text;
  if (view.fontStyle) text.style.cssText = view.fontStyle;
  el.append(text);
  show(token, el, Math.clamp(1800 + view.text.length * 60, 3000, 12000), true);
}

/** Puntos «está hablando». Se repiten mientras escribe; si hay un globo con texto, se deja leer. */
export function showDots(token) {
  if (!enabled() || !token?.visible || shown.get(token.id)?.text) return;
  const el = document.createElement("div");
  el.className = "afti-talk-bubble dots";
  el.innerHTML = "<i></i><i></i><i></i>";
  show(token, el, 6000, false);        // la señal caduca, como en la conversación
}

export function hideBubble(id) {
  const b = shown.get(id);
  if (!b) return;
  clearTimeout(b.timer);
  shown.delete(id);
  b.el.remove();
}
/** Solo los puntos (al dejar de escribir); el globo con texto se queda hasta que dé tiempo a leerlo. */
export function hideDots(id) { if (shown.get(id)?.text === false) hideBubble(id); }
export function clearBubbles({ dots = false } = {}) { for (const id of [...shown.keys()]) (dots ? hideDots : hideBubble)(id); }

export function initBubbles() {
  // El globo sigue al token.
  Hooks.on("refreshToken", token => { const b = shown.get(token.id); if (b) place(b.el, token); });
  Hooks.on("deleteToken", doc => hideBubble(doc.id));
  Hooks.on("canvasTearDown", () => clearBubbles());
}
