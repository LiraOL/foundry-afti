/**
 * Elegir cosas en el mapa con un clic o arrastrando, sin cambiar de capa ni de herramienta.
 * Mientras dura, W.Control se aparta y las ventanas se ocultan; al terminar vuelven.
 */
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const GOLD = 0xd9a441;
let current = null;       // función que cancela la selección en curso

/** Aparta (o recupera) lo que tape el mapa. W.Control escucha el hook. */
export function mapFocus(on = true) {
  Hooks.callAll("afti.core.mapFocus", on);
}

/** Oculta las ventanas tal como están (sin minimizarlas: su animación puede dejarlas a medio abrir). */
function hideWindows() {
  const v2 = [...foundry.applications.instances.values()].filter(a => a.rendered && a.hasFrame).map(a => a.element);
  const v1 = Object.values(ui.windows ?? {}).map(a => a.element?.[0]);
  const list = [...v2, ...v1].filter(el => el?.ownerDocument === document);      // las separadas en su propia ventana no estorban
  list.forEach(el => el.classList.add("afti-aside"));
  return () => list.forEach(el => el.classList.remove("afti-aside"));
}

/** Sesión sobre el lienzo: cartel, cursor, dibujo temporal y eventos del ratón. */
function session({ hint, down, move, up }) {
  current?.();
  return new Promise(resolve => {
    const view = canvas.app.view;
    const g = canvas.interface.addChild(new PIXI.Graphics());
    g.eventMode = "none";
    const banner = document.createElement("div");
    banner.className = "afti-map-banner";
    banner.innerHTML = `<i class="fa-solid fa-crosshairs"></i> <span>${AFTI.core.utils.escape(hint)}</span>
      <button type="button" class="afti-btn small">${L("AFTI.CORE.Cancel")}</button>`;
    document.body.append(banner);
    mapFocus(true);
    const restore = hideWindows();
    const cursor = view.style.cursor;
    view.style.cursor = "crosshair";
    let dragging = false;

    const point = ev => canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
    const stop = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
    const done = value => {
      if (current !== cancel) return;
      current = null;
      for (const [type, fn] of listeners) window.removeEventListener(type, fn, true);
      Hooks.off("canvasTearDown", tear);
      banner.remove();
      if (!g.destroyed) g.destroy();
      view.style.cursor = cursor;
      restore();
      mapFocus(false);
      resolve(value);
    };
    const cancel = () => done(null);
    const ctx = { g, done };
    const listeners = [
      ["pointerdown", ev => {
        if (ev.target !== view || ev.button !== 0) return;       // el botón derecho sigue moviendo el mapa
        stop(ev); dragging = true; down?.(point(ev), ev, ctx);
      }],
      ["pointermove", ev => { if (dragging || ev.target === view) { if (dragging) stop(ev); move?.(point(ev), ev, ctx); } }],
      ["pointerup", ev => { if (!dragging || ev.button !== 0) return; stop(ev); dragging = false; up?.(point(ev), ev, ctx); }],
      ["keydown", ev => { if (ev.key === "Escape") { stop(ev); cancel(); } }]
    ];
    for (const [type, fn] of listeners) window.addEventListener(type, fn, true);
    banner.querySelector("button").addEventListener("click", cancel);
    const tear = Hooks.on("canvasTearDown", cancel);
    current = cancel;
    move?.({ x: NaN, y: NaN }, null, ctx);                        // primer dibujado
  });
}

/* ------------------------------------------------------------------ */
/*  Elegir un objeto                                                   */
/* ------------------------------------------------------------------ */

function segmentDistance(p, [x0, y0, x1, y1]) {
  const dx = x1 - x0, dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - x0 - t * dx, p.y - y0 - t * dy);
}

function rectDistance(p, r) {
  return Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.width), Math.max(r.y - p.y, 0, p.y - r.y - r.height));
}

const byCenter = layer => () => layer().map(o => ({ doc: o.document, center: o.center, distance: p => Math.hypot(p.x - o.center.x, p.y - o.center.y) }));
const byBounds = layer => () => layer().map(o => ({ doc: o.document, center: o.center, rect: o.bounds, distance: p => rectDistance(p, o.bounds) }));

/** Qué se puede elegir de cada tipo. */
const KINDS = {
  door: () => canvas.walls.placeables.filter(w => w.document.door > 0)
    .map(w => ({ doc: w.document, center: w.center, line: w.document.c, distance: p => segmentDistance(p, w.document.c) })),
  light: byCenter(() => canvas.lighting.placeables),
  sound: byCenter(() => canvas.sounds.placeables),
  token: byBounds(() => canvas.tokens.placeables),
  tile: byBounds(() => canvas.tiles.placeables),
  region: () => canvas.regions.placeables.map(r => ({ doc: r.document, center: r.center, rect: r.bounds, distance: p => rectDistance(p, r.bounds) }))
};

/**
 * El usuario elige un objeto de la escena con un clic. Devuelve el documento, o null si cancela.
 * @param {string|string[]} kinds   door, light, sound, token, tile, region
 * @param {{hint?:string, none?:string, filter?:(doc)=>boolean}} [options]   none: aviso si no hay nada que elegir
 */
export async function pick(kinds, { hint, none, filter } = {}) {
  if (!canvas.ready) return null;
  kinds = [kinds].flat();
  const all = kinds.flatMap(k => KINDS[k]?.() ?? []).filter(c => !filter || filter(c.doc));
  if (!all.length) {
    ui.notifications.warn(none ?? L(`AFTI.CORE.Map.None.${kinds[0]}`));
    return null;
  }
  const gs = canvas.grid.size;
  const nearest = p => {
    let best = null, min = gs * 0.6;
    for (const c of all) { const d = c.distance(p); if (d < min || (d === min && best && c.rect && best.rect && c.rect.width < best.rect.width)) { min = d; best = c; } }
    return best;
  };
  const draw = (g, hover) => {
    g.clear();
    const s = canvas.dimensions.uiScale;
    for (const c of all) {
      const on = c === hover;
      g.lineStyle((on ? 6 : 3) * s, GOLD, on ? 1 : 0.7).beginFill(GOLD, on ? 0.3 : 0.08);
      if (c.rect) g.drawRoundedRect(c.rect.x, c.rect.y, c.rect.width, c.rect.height, 8 * s);
      else g.drawCircle(c.center.x, c.center.y, gs * 0.35);
      g.endFill();
      if (c.line) g.lineStyle((on ? 10 : 6) * s, GOLD, on ? 1 : 0.7).moveTo(c.line[0], c.line[1]).lineTo(c.line[2], c.line[3]);
    }
  };
  return session({
    hint: hint ?? L(`AFTI.CORE.Map.Pick.${kinds[0]}`),
    move: (p, ev, { g }) => draw(g, nearest(p)),
    up: (p, ev, { done }) => { const c = nearest(p); if (c) done(c.doc); }
  });
}

/** El usuario elige una casilla. Devuelve su esquina superior izquierda {x, y}, o null. */
export async function pickPoint({ hint } = {}) {
  const r = await drawRect({ hint: hint ?? L("AFTI.CORE.Map.Point"), single: true });
  return r ? { x: r.x, y: r.y } : null;
}

/** Rectángulo entre dos puntos, ajustado a casillas (Mayús: libre). */
function cells(a, b, free) {
  const gs = canvas.grid.size;
  let x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  if (free || canvas.grid.isGridless) {
    if (x1 - x0 < gs / 4 && y1 - y0 < gs / 4) { x0 = a.x - gs / 2; y0 = a.y - gs / 2; x1 = x0 + gs; y1 = y0 + gs; }
  } else {
    const tl = canvas.grid.getTopLeftPoint({ x: x0, y: y0 }), br = canvas.grid.getTopLeftPoint({ x: x1, y: y1 });
    x0 = tl.x; y0 = tl.y; x1 = br.x + canvas.grid.sizeX; y1 = br.y + canvas.grid.sizeY;
  }
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
}

/** El usuario dibuja un rectángulo: un clic es una casilla, arrastrar abarca varias. Devuelve {x, y, width, height} o null. */
export async function drawRect({ hint, single = false } = {}) {
  if (!canvas.ready) return null;
  let start = null;
  return session({
    hint: hint ?? L("AFTI.CORE.Map.Rect"),
    down: p => { start = p; },
    move: (p, ev, { g }) => {
      g.clear();
      if (!Number.isFinite(p.x)) return;
      const r = cells(single ? p : (start ?? p), p, ev?.shiftKey);
      g.lineStyle(4 * canvas.dimensions.uiScale, GOLD, 1).beginFill(GOLD, 0.25).drawRect(r.x, r.y, r.width, r.height).endFill();
    },
    up: (p, ev, { done }) => done(cells(single ? p : (start ?? p), p, ev.shiftKey))
  });
}

/** Centra la vista en un punto y lo señala. */
export async function locate(point) {
  if (!canvas.ready || !point) return;
  mapFocus(true);
  await canvas.animatePan({ x: point.x, y: point.y, scale: Math.max(canvas.stage.scale.x, 0.8), duration: 400 });
  canvas.controls.drawPing(point, { style: "pulse", user: game.user });
}
