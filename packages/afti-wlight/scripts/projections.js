import { MODULE_ID } from "./api.js";

/**
 * Proyecciones de ventana: capa decorativa local (PIXI) en cada cliente.
 * La luz sale en la dirección de la rotación de la luz ambiental y gira con el sol:
 * −60° al amanecer, 0° a mediodía, +60° al atardecer. Más larga con el sol bajo.
 * No escribe en la base de datos ni afecta a la visión.
 */
export class Projections {
  container = null;

  draw() {
    this.destroy();
    if (!canvas.ready || !canvas.primary) return;
    const c = new PIXI.Container();
    c.name = "afti-wlight-projections";
    c.elevation = 0;
    c.sortLayer = 550;      // entre losetas (500) y dibujos (600)
    c.sort = 0;
    c.zIndex = 0;
    c.eventMode = "none";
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

  refresh() {
    const c = this.container;
    if (!c || c.destroyed || !AFTI.wclock) return;
    c.removeChildren().forEach(ch => ch.destroy());
    const daylight = AFTI.wclock.daylight();
    if (daylight <= 0.02) return;
    const high = game.settings.get(MODULE_ID, "quality") === "high";
    const offset = ((AFTI.wclock.sunAngle() - 270) / 90) * 60;           // −60..60
    const lengthFactor = 1 + 1.5 * (1 - daylight);                       // sombras largas con sol bajo
    const fade = daylight < 0.25 ? daylight / 0.25 : 1;
    const gs = canvas.grid.size;

    for (const light of canvas.lighting?.placeables ?? []) {
      const doc = light.document;
      const p = doc.getFlag(MODULE_ID, "projection");
      if (!p?.enabled) continue;   // independiente de si la lámpara está encendida
      const len = (Number(p.length) || 3) * gs * lengthFactor;
      const wid = (Number(p.width) || 1) * gs;
      const alpha = Math.clamp(Number(p.alpha ?? 0.35), 0, 1) * fade;
      const color = foundry.utils.Color.from(p.color || "#ffd27a");
      // rotación 0 = hacia abajo (sur) en Foundry.
      const a = Math.toRadians((doc.rotation ?? 0) + 90 + offset);
      const base = Math.toRadians((doc.rotation ?? 0));
      const dx = Math.cos(a), dy = Math.sin(a);
      const ux = Math.cos(base), uy = Math.sin(base);
      const g = new PIXI.Graphics();
      const steps = high ? 4 : 1;
      for (let i = 0; i < steps; i++) {
        const k = 1 - i / (steps + 1);       // capas más cortas y más opacas
        const L = len * k, W = wid * (1 - i * 0.08);
        const x = doc.x, y = doc.y;
        const pts = [
          x - ux * W / 2, y - uy * W / 2,
          x + ux * W / 2, y + uy * W / 2,
          x + ux * W / 2 * 1.15 + dx * L, y + uy * W / 2 * 1.15 + dy * L,
          x - ux * W / 2 * 1.15 + dx * L, y - uy * W / 2 * 1.15 + dy * L
        ];
        g.beginFill(color, alpha / steps * (high ? 1.6 : 1)).drawPolygon(pts).endFill();
      }
      g.blendMode = PIXI.BLEND_MODES.ADD;
      if (high) g.filters = [new PIXI.BlurFilter(gs / 10)];
      c.addChild(g);
    }
  }
}
