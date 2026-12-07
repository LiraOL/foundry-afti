/**
 * Doble clic sobre tokens y marcadores encima de ellos (compartido por Loot, Shopy, TalkTo…).
 *
 * Foundry solo deja hacer doble clic en un token a quien puede ver su ficha. Aquí se permite también
 * cuando algún módulo ofrece una acción para ese token (saquear un cadáver, abrir una tienda, hablar),
 * sin dar permisos sobre el actor: la acción se pide al GM como siempre.
 *
 *   AFTI.core.tokenActions.register("loot", { label, icon, priority, gm, test(token, user), run(token, event) })
 *   AFTI.core.tokenActions.marker("shop", { priority, test(token) → { img, alpha } | null })
 *
 * - Una acción: se ejecuta. Varias: menú pequeño junto al cursor.
 * - Mayús + doble clic: el comportamiento normal (abrir la ficha), si se tiene permiso.
 * - `gm: false` → la acción no se ofrece al GM (él sigue abriendo la ficha).
 */
const L = k => game.i18n.localize(k);
const actions = new Map();
const markers = new Map();
const textures = new Map();
let menuEl = null;

function available(token, user = game.user) {
  const list = [];
  for (const a of actions.values()) {
    if (user.isGM && a.gm === false) continue;
    let ok = false;
    try { ok = !!a.test(token, user); } catch (err) { console.error(`AFTI | acción de token ${a.id}`, err); }
    if (ok) list.push(a);
  }
  return list.sort((a, b) => b.priority - a.priority);
}

async function run(action, token, event) {
  closeMenu();
  try { await action.run(token, event); } catch (err) { ui.notifications.warn(err.message ?? String(err)); }
}

/* ------------------------------------------------------------------ */
/*  Menú de elección                                                   */
/* ------------------------------------------------------------------ */

function closeMenu() {
  menuEl?.remove();
  menuEl = null;
}

function showMenu(token, list, event, openSheet) {
  closeMenu();
  const esc = foundry.utils.escapeHTML ?? (s => s);
  menuEl = document.createElement("div");
  menuEl.className = "afti-token-menu";
  const items = list.map((a, i) => `<button type="button" data-i="${i}"><i class="${a.icon}"></i> ${esc(L(a.label))}</button>`);
  if (openSheet) items.push(`<button type="button" data-i="sheet"><i class="fa-solid fa-id-card"></i> ${esc(L("AFTI.CORE.Sheet"))}</button>`);
  menuEl.innerHTML = `<div class="afti-token-menu-title">${esc(token.document.name)}</div>${items.join("")}`;
  const x = event?.clientX ?? event?.data?.originalEvent?.clientX ?? window.innerWidth / 2;
  const y = event?.clientY ?? event?.data?.originalEvent?.clientY ?? window.innerHeight / 2;
  menuEl.style.left = `${Math.min(x + 8, window.innerWidth - 220)}px`;
  menuEl.style.top = `${Math.min(y + 8, window.innerHeight - 40 - items.length * 40)}px`;
  menuEl.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-i]");
    if (!b) return;
    if (b.dataset.i === "sheet") { closeMenu(); openSheet(); return; }
    run(list[Number(b.dataset.i)], token, event);
  });
  document.body.append(menuEl);
  // Se cierra al pulsar fuera o con Escape.
  setTimeout(() => {
    const off = ev => { if (!menuEl?.contains(ev.target)) { closeMenu(); document.removeEventListener("pointerdown", off, true); } };
    document.addEventListener("pointerdown", off, true);
  }, 0);
}

document.addEventListener("keydown", ev => { if (ev.key === "Escape") closeMenu(); });

/* ------------------------------------------------------------------ */
/*  Parche del token                                                   */
/* ------------------------------------------------------------------ */

export function patchTokenClicks() {
  const proto = CONFIG.Token.objectClass?.prototype;
  if (!proto || Object.prototype.hasOwnProperty.call(proto, "_aftiActions")) return;
  const canView = proto._canView;
  const clickLeft2 = proto._onClickLeft2;

  proto._canView = function (user, event) {
    const busy = !this.layer?.active || this.layer._draggedToken || canvas.controls?.ruler?.active
      || canvas.regions?._placementContext;
    if (!busy && actions.size && available(this, user).length) return true;
    return canView.call(this, user, event);
  };

  proto._onClickLeft2 = function (event) {
    const list = actions.size ? available(this, game.user) : [];
    const sheetOk = !!this.actor?.testUserPermission(game.user, "LIMITED");
    const shift = event?.shiftKey ?? event?.data?.originalEvent?.shiftKey;
    if (!list.length || (shift && sheetOk)) return clickLeft2.call(this, event);
    event?.stopPropagation?.();
    if (list.length === 1) return run(list[0], this, event);
    return showMenu(this, list, event, sheetOk ? () => clickLeft2.call(this, event) : null);
  };
  proto._aftiActions = true;
}

/* ------------------------------------------------------------------ */
/*  Marcadores                                                         */
/* ------------------------------------------------------------------ */

function texture(src) {
  if (textures.has(src)) return textures.get(src);
  const entry = { tex: null, promise: null };
  entry.promise = foundry.canvas.loadTexture(src).then(t => { entry.tex = t; refreshMarkers(); }).catch(() => null);
  textures.set(src, entry);
  return entry;
}

function markersFor(token) {
  const out = [];
  for (const m of markers.values()) {
    let r = null;
    try { r = m.test(token); } catch (err) { console.error(`AFTI | marcador ${m.id}`, err); }
    if (r?.img) out.push({ ...r, id: m.id, priority: m.priority });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

export function drawMarkers(token) {
  if (!token || token.destroyed || token.isPreview) return;
  const list = markersFor(token);
  let c = token.aftiMarkers;
  if (!list.length) {
    if (c && !c.destroyed) c.destroy({ children: true });
    token.aftiMarkers = null;
    return;
  }
  if (!c || c.destroyed) {
    c = token.aftiMarkers = token.addChild(new PIXI.Container());
    c.eventMode = "none";
    c.zIndex = 60;
  }
  c.removeChildren().forEach(ch => ch.destroy());
  const size = Math.max(22, Math.min(token.w, token.h) * 0.32);
  list.forEach((m, i) => {
    const { tex } = texture(m.img);
    if (!tex) return;
    const bg = new PIXI.Graphics().beginFill(0x15101f, 0.85).lineStyle(2, 0xd9a441, 0.95)
      .drawCircle(size / 2, size / 2, size / 2 + 2).endFill();
    const s = new PIXI.Sprite(tex);
    s.width = s.height = size * 0.78;
    s.position.set(size * 0.11, size * 0.11);
    const g = new PIXI.Container();
    g.addChild(bg, s);
    g.alpha = m.alpha ?? 1;
    g.position.set(token.w - size * 0.75 - i * (size + 4), -size * 0.35);
    c.addChild(g);
  });
}

const refreshMarkers = foundry.utils.debounce(() => {
  for (const t of canvas?.tokens?.placeables ?? []) drawMarkers(t);
}, 50);

/* ------------------------------------------------------------------ */

export const tokenActions = {
  /** range(token): hasta cuántas casillas vale (para ofrecerla en el móvil al acercarse; 2 si no se dice). */
  register(id, { label, icon = "fa-solid fa-hand-pointer", priority = 0, gm = true, range, test, run: fn } = {}) {
    if (typeof test !== "function" || typeof fn !== "function") throw new Error("tokenActions.register: faltan test o run");
    actions.set(id, { id, label: label ?? id, icon, priority, gm, range, test, run: fn });
  },
  unregister(id) { actions.delete(id); },
  /** Acciones disponibles para ese token y usuario (por prioridad). */
  available: (token, user = game.user) => available(token.object ?? token, user),
  marker(id, { priority = 0, test } = {}) {
    if (typeof test !== "function") throw new Error("tokenActions.marker: falta test");
    markers.set(id, { id, priority, test });
    refreshMarkers();
  },
  /** Vuelve a dibujar los marcadores (de un token o de todos). */
  refresh(token) {
    if (token) drawMarkers(token.object ?? token);
    else refreshMarkers();
  },
  closeMenu
};

Hooks.on("drawToken", token => drawMarkers(token));
Hooks.on("canvasReady", () => refreshMarkers());
Hooks.on("refreshToken", (token, flags) => { if (flags?.refreshSize) drawMarkers(token); });
Hooks.on("canvasTearDown", () => closeMenu());
