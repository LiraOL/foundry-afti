import * as A from "./api.js";

const L = k => game.i18n.localize(k);

/* ------------------------------------------------------------------ */
/*  Pinchar puntos en el mapa                                          */
/* ------------------------------------------------------------------ */

let picking = null;

/**
 * Activa el modo «pinchar en el mapa». onPoint({x, y}) por cada clic izquierdo; clic derecho o Esc termina.
 * @returns {Function} para terminar
 */
export function pickPoints(onPoint, { once = false, snap = true, onEnd } = {}) {
  stopPicking();
  const view = canvas.app.view;
  const handler = ev => {
    if (ev.button === 2) { stop(); return; }
    if (ev.button !== 0) return;
    ev.stopPropagation();
    let p = ev.getLocalPosition(canvas.stage);
    if (snap && !ev.shiftKey) p = canvas.grid.getCenterPoint(p);
    onPoint({ x: Math.round(p.x), y: Math.round(p.y) });
    if (once) stop();
  };
  const key = ev => { if (ev.key === "Escape") stop(); };
  const stop = () => {
    if (picking !== stop) return;
    canvas.stage.off("pointerdown", handler, null);
    window.removeEventListener("keydown", key, true);
    view.style.cursor = "";
    picking = null;
    onEnd?.();
  };
  canvas.stage.on("pointerdown", handler);
  window.addEventListener("keydown", key, true);
  view.style.cursor = "crosshair";
  picking = stop;
  ui.notifications.info(L(once ? "AFTI.WAUTO.PickOne" : "AFTI.WAUTO.PickMany"));
  return stop;
}

export function stopPicking() {
  picking?.();
}

export function pickPoint() {
  return new Promise(resolve => {
    let done = false;
    pickPoints(p => { done = true; resolve(p); }, { once: true, onEnd: () => { if (!done) resolve(null); } });
  });
}

/* ------------------------------------------------------------------ */
/*  Dibujo de rutas (solo GM, mientras el editor está abierto)         */
/* ------------------------------------------------------------------ */

let routeLayer = null;

export function drawRoutes(routes, { selected = null } = {}) {
  clearRoutes();
  if (!canvas.ready) return;
  routeLayer = new PIXI.Container();
  routeLayer.eventMode = "none";
  const gs = canvas.grid.size;
  for (const r of Object.values(routes)) {
    const sel = r.id === selected;
    const color = sel ? 0xffc85a : 0x6fb3ff;
    const g = new PIXI.Graphics();
    const P = r.points;
    if (P.length > 1) {
      g.lineStyle({ width: sel ? 6 : 3, color, alpha: sel ? 0.95 : 0.6 });
      g.moveTo(P[0].x, P[0].y);
      for (const p of P.slice(1)) g.lineTo(p.x, p.y);
      if (r.mode === "loop") g.lineTo(P[0].x, P[0].y);
    }
    routeLayer.addChild(g);
    P.forEach((p, i) => {
      const dot = new PIXI.Graphics();
      dot.beginFill(i === 0 ? 0x3ec46d : color, 0.95).lineStyle({ width: 2, color: 0x000000 }).drawCircle(0, 0, gs * 0.18).endFill();
      dot.position.set(p.x, p.y);
      const t = new PIXI.Text(`${i + 1}${p.wait ? ` · ${p.wait}s` : ""}`, {
        fontFamily: "Signika", fontSize: Math.max(14, gs * 0.22), fill: 0xffffff, stroke: 0x000000, strokeThickness: 4
      });
      t.anchor.set(0.5, 1.2);
      t.position.set(p.x, p.y - gs * 0.12);
      routeLayer.addChild(dot, t);
    });
    if (P.length) {
      const label = new PIXI.Text(r.name, { fontFamily: "Signika", fontSize: Math.max(16, gs * 0.26), fill: color, stroke: 0x000000, strokeThickness: 5 });
      label.anchor.set(0.5, -0.6);
      label.position.set(P[0].x, P[0].y);
      routeLayer.addChild(label);
    }
  }
  canvas.interface.addChild(routeLayer);
}

export function clearRoutes() {
  if (routeLayer && !routeLayer.destroyed) routeLayer.destroy({ children: true });
  routeLayer = null;
}

/* ------------------------------------------------------------------ */
/*  Fantasmas de la vista previa                                       */
/* ------------------------------------------------------------------ */

let ghostLayer = null;

export async function drawGhosts(T) {
  clearGhosts();
  if (!canvas.ready) return;
  const layer = ghostLayer = new PIXI.Container();
  layer.eventMode = "none";
  canvas.interface.addChild(layer);
  const gs = canvas.grid.size;
  for (const doc of canvas.scene.tokens) {
    const st = A.hasRoutine(doc) && !A.isTimer(A.routineOf(doc).current) ? A.stateAt(doc, T) : null;
    if (!st) continue;
    const center = st.center ?? A.centerOf(doc);
    const tex = await foundry.canvas.loadTexture(doc.texture.src).catch(() => null);
    if (layer.destroyed) return;
    const s = new PIXI.Sprite(tex ?? PIXI.Texture.WHITE);
    s.anchor.set(0.5);
    s.width = doc.width * gs * (doc.texture.scaleX || 1);
    s.height = doc.height * gs * (doc.texture.scaleY || 1);
    s.position.set(center.x, center.y);
    s.alpha = st.hidden ? 0.25 : 0.65;
    const ring = new PIXI.Graphics().lineStyle({ width: 3, color: st.hidden ? 0x888888 : 0xffc85a, alpha: 0.9 })
      .drawCircle(center.x, center.y, (Math.max(doc.width, doc.height) * gs) / 2);
    const t = new PIXI.Text(st.label || doc.name, { fontFamily: "Signika", fontSize: Math.max(13, gs * 0.18), fill: 0xffffff, stroke: 0x000000, strokeThickness: 4, align: "center", wordWrap: true, wordWrapWidth: gs * 3 });
    t.anchor.set(0.5, 0);
    t.position.set(center.x, center.y + (doc.height * gs) / 2 + 4);
    layer.addChild(ring, s, t);
  }
}

export function clearGhosts() {
  if (ghostLayer && !ghostLayer.destroyed) ghostLayer.destroy({ children: true });
  ghostLayer = null;
}
