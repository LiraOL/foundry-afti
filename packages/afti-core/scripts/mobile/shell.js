/**
 * Interfaz para móvil: el armazón.
 *
 * Abajo hay una barra con cinco botones. Cada uno abre una hoja que sube desde abajo; todo lo que se pulsa a menudo
 * queda en la mitad inferior, al alcance del pulgar. La hoja se cierra con el mismo botón, arrastrándola hacia abajo
 * o con el gesto de «atrás» del teléfono.
 *
 * Una hoja es { title, icon, render(data) → { body, foot }, actions: { nombre(el, data) }, hooks: [] }.
 * En su HTML, `data-am="nombre"` llama a esa acción.
 */
export const MODULE_ID = "afti-core";
export const L = (k, d) => (d ? game.i18n.format(`AFTI.CORE.Mobile.${k}`, d) : game.i18n.localize(`AFTI.CORE.Mobile.${k}`));
export const esc = s => AFTI.core.utils.escape(s);

const sheets = new Map();
const common = {};              // acciones que sirven en cualquier parte
let root = null, sheetEl = null;
let open = null;                // { id, data }
let side = null;                // pestaña de la barra lateral que se está viendo
let unread = 0;

export const isOn = () => document.body.classList.contains("afti-mobile");
export const el = sel => root?.querySelector(sel) ?? null;
export const current = () => open?.id ?? null;

/** Vibración corta (Android). En iPhone no existe. */
export function buzz(pattern = 12) {
  try { navigator.vibrate?.(pattern); } catch { /* sin permiso */ }
}

/** Por delante de las ventanas abiertas ahora; las que se abran después saldrán encima. */
function toFront(node) {
  node.style.zIndex = String(++foundry.applications.api.ApplicationV2._maxZ);
}

/* ------------------------------------------------------------------ */
/*  Hojas                                                              */
/* ------------------------------------------------------------------ */

export function defineSheet(id, sheet) { sheets.set(id, sheet); }
export function defineActions(map) { Object.assign(common, map); }

export function openSheet(id, data = {}) {
  const sheet = sheets.get(id);
  if (!isOn() || !sheet) return;
  closeSide();
  const same = open?.id === id;
  open = { id, data };
  toFront(sheetEl);
  sheetEl.hidden = false;
  sheetEl.dataset.sheet = id;
  sheetEl.style.transform = "";
  draw({ keepScroll: same && !data.top });
  mark();
}

export function closeSheet() {
  if (!open) return;
  sheets.get(open.id)?.closed?.();
  open = null;
  sheetEl.hidden = true;
  if (sheetEl.contains(document.activeElement)) document.activeElement.blur();
  mark();
}

function draw({ keepScroll = true } = {}) {
  const sheet = sheets.get(open?.id);
  if (!sheet) return;
  const body = sheetEl.querySelector(".am-body"), top = body.scrollTop;
  let out;
  try { out = sheet.render(open.data) ?? {}; }
  catch (err) { console.error(`AFTI | móvil: hoja ${open.id}`, err); out = { body: `<p class="am-empty">${esc(err.message)}</p>` }; }
  body.innerHTML = out.body ?? "";
  sheetEl.querySelector(".am-foot").innerHTML = out.foot ?? "";
  sheet.drawn?.(sheetEl, open.data);
  body.scrollTop = keepScroll ? top : 0;
}

const drawSoon = foundry.utils.debounce(() => {
  if (!open) return;
  if (sheetEl.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return;
  draw();
}, 60);

/** Vuelve a dibujar la hoja si está abierta. No mientras se escribe en ella. */
export function refreshSheet(...ids) {
  if (open && ids.includes(open.id)) drawSoon();
}

export const redraw = () => open && draw();

/* ------------------------------------------------------------------ */
/*  Barra lateral de Foundry (chat, diarios…) a pantalla completa      */
/* ------------------------------------------------------------------ */

export function openSide(tab) {
  if (!isOn()) return;
  closeSheet();
  side = tab;
  document.body.classList.add("am-side");
  document.body.dataset.amSide = tab;
  toFront(document.getElementById("ui-right"));
  ui.sidebar.changeTab(tab, "primary");
  ui.sidebar.expand();
  if (tab === "chat") { setUnread(0); sendButton(); ui.chat.scrollBottom?.({ waitImages: true }); }
  mark();
}

/** Botón de enviar junto a la caja del chat: hay teclados de móvil cuyo «Intro» no manda el mensaje. */
function sendButton() {
  const form = document.querySelector("#chat .chat-form");
  if (!form || form.querySelector(".am-send")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "am-send";
  b.setAttribute("aria-label", L("Send"));
  b.innerHTML = `<i class="fa-solid fa-paper-plane"></i>`;
  b.addEventListener("pointerdown", ev => ev.preventDefault());       // sin esto se cierra el teclado
  b.addEventListener("click", () => form.querySelector("#chat-message .ProseMirror, #chat-message [contenteditable=true]")
    ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));      // sin keyCode: el editor descarta el 13 en Android
  form.append(b);
}

export function closeSide() {
  if (!side) return;
  side = null;
  document.body.classList.remove("am-side");
  delete document.body.dataset.amSide;
  document.getElementById("ui-right").style.zIndex = "";
  document.activeElement?.blur?.();
  ui.sidebar.collapse();
  mark();
}

export const sideOpen = () => side;

export function setUnread(n) {
  unread = n;
  const b = el(".am-nav [data-tab=chat]");
  if (b) b.dataset.count = n ? (n > 9 ? "9+" : String(n)) : "";
}
export const addUnread = () => setUnread(unread + 1);

/* ------------------------------------------------------------------ */
/*  Barra inferior                                                     */
/* ------------------------------------------------------------------ */

const TABS = [
  { id: "hero", icon: "fa-solid fa-user-shield" }, { id: "acts", icon: "fa-solid fa-hand-fist" },
  { id: "dice", icon: "fa-solid fa-dice-d20" }, { id: "chat", icon: "fa-solid fa-comments" }, { id: "more", icon: "fa-solid fa-grip" }
];

function onTab(id) {
  buzz(8);
  const showing = id === "chat" ? side === "chat" : open?.id === id;
  if (showing) return id === "chat" ? closeSide() : closeSheet();
  if (id === "chat") return openSide("chat");
  openSheet(id, { top: true });
}

function mark() {
  const now = side === "chat" ? "chat" : side ? "more" : open?.id;
  root?.querySelectorAll(".am-nav [data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === now));
  document.body.classList.toggle("am-open", !!(open || side));
}

/* ------------------------------------------------------------------ */
/*  Avisos                                                             */
/* ------------------------------------------------------------------ */

let toastTimer = null;
/** Aviso grande arriba: el resultado de una tirada propia. Se pulsa para ir al chat. */
export function toast({ title = "", big = "", small = "", cls = "" }) {
  const t = el(".am-toast");
  if (!t) return;
  clearTimeout(toastTimer);
  t.className = `am-toast show ${cls}`;
  t.innerHTML = `<b>${esc(big)}</b><span><strong>${esc(title)}</strong><small>${esc(small)}</small></span>`;
  toastTimer = setTimeout(() => t.classList.remove("show"), 4500);
}

/* ------------------------------------------------------------------ */
/*  Montaje                                                            */
/* ------------------------------------------------------------------ */

async function onClick(ev) {
  const b = ev.target.closest("[data-am]");
  if (!b || b.disabled) return;
  const inSheet = sheetEl.contains(b), name = b.dataset.am;
  const fn = (inSheet && sheets.get(open?.id)?.actions?.[name]) || common[name];
  if (!fn) return;
  buzz(8);
  try { await fn(b, open?.data ?? {}, ev); }
  catch (err) { if (err) ui.notifications.warn(err.message ?? String(err)); }
}

/** Arrastrar la hoja hacia abajo para cerrarla. */
function grab(handle) {
  let from = null, dy = 0;
  handle.addEventListener("pointerdown", ev => { from = ev.clientY; dy = 0; handle.setPointerCapture(ev.pointerId); });
  handle.addEventListener("pointermove", ev => {
    if (from === null) return;
    dy = Math.max(0, ev.clientY - from);
    sheetEl.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (from === null) return;
    from = null;
    sheetEl.style.transform = "";
    if (dy > 70 || dy < 4) closeSheet();      // un toque en el asa también la cierra
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", () => { from = null; sheetEl.style.transform = ""; });
}

export function mount() {
  root = document.createElement("div");
  root.id = "afti-mobile";
  root.innerHTML = `
    <div class="am-top"></div>
    <div class="am-turn" hidden></div>
    <div class="am-targets" hidden></div>
    <button type="button" class="am-toast" data-am="chat" aria-live="polite"></button>
    <div class="am-thumb"><div class="am-near"></div><div class="am-alt" hidden></div><div class="am-pad"></div></div>
    <div class="am-ask" hidden></div>
    <section class="am-sheet" hidden>
      <div class="am-grab" role="button" aria-label="${L("Close")}"><i></i></div>
      <div class="am-body"></div>
      <div class="am-foot"></div>
    </section>
    <nav class="am-nav">${TABS.map(t => `<button type="button" data-tab="${t.id}"><i class="${t.icon}"></i><span>${L(`Tab.${t.id}`)}</span></button>`).join("")}</nav>`;
  document.body.append(root);
  sheetEl = root.querySelector(".am-sheet");
  root.addEventListener("click", onClick);
  root.querySelector(".am-nav").addEventListener("click", ev => {
    const b = ev.target.closest("[data-tab]");
    if (b) onTab(b.dataset.tab);
  });
  root.addEventListener("input", ev => sheets.get(open?.id)?.input?.(ev.target, open.data));
  root.addEventListener("keydown", ev => {
    ev.stopPropagation();                       // las teclas de Foundry no actúan mientras se escribe aquí
    if (ev.key === "Enter" && ev.target.matches("input")) sheets.get(open?.id)?.enter?.(ev.target, open.data);
  });
  grab(root.querySelector(".am-grab"));
}

export function unmount() {
  closeSheet();
  closeSide();
  root?.remove();
  document.querySelector(".am-send")?.remove();
  root = sheetEl = null;
}

/* ------------------------------------------------------------------ */
/*  Gesto de «atrás»                                                   */
/* ------------------------------------------------------------------ */

function topWindow() {
  return [...foundry.applications.instances.values()]
    .filter(a => a.rendered && a.options.window?.frame && a.element?.matches(".application") && a.element.offsetParent !== null)
    .sort((a, b) => Number(b.element.style.zIndex) - Number(a.element.style.zIndex))[0] ?? null;
}

/** Cierra lo que esté más arriba. Devuelve si había algo que cerrar. */
export function closeTop() {
  const ask = el(".am-ask");
  if (ask && !ask.hidden) { Hooks.callAll("afti.core.mobileCancel"); return true; }
  const win = topWindow(), z = Number(win?.element.style.zIndex ?? -1);
  const mine = Number((side ? document.getElementById("ui-right") : sheetEl)?.style.zIndex ?? 0);
  if (win && !((open || side) && mine > z)) { win.close(); return true; }
  if (open) { closeSheet(); return true; }
  if (side) { closeSide(); return true; }
  return Hooks.call("afti.core.mobileBack") === false;       // un módulo tenía algo a la vista y lo ha apartado
}

window.addEventListener("popstate", ev => {
  if (!isOn() || !closeTop()) return;
  ev.stopImmediatePropagation();                // si no, Foundry pregunta si se quiere salir de la partida
  history.pushState(null, null, location.href);
}, true);
