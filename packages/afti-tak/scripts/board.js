/**
 * El tablero: dibujo en un canvas 2D, con perspectiva propia (o desde arriba), y qué casilla se toca.
 * Todo se pinta por código, sin imágenes. Las claras son cuadradas y las oscuras, octogonales con un rombo: se distinguen sin mirar el color.
 */
import { topOf, colorOf, kindOf, step, drop, squareName } from "./rules.js";

export const LOOKS = {
  wood: { cells: ["#b98249", "#8f5a31"], frame: "#4f2c17", edge: "#2c170b", line: "#d9a441", grain: "#3b1f0d", light: "#ecd6a6", dark: "#5a3420", mark: ["#a9804a", "#d9a441"] },
  marble: { cells: ["#e4e0d8", "#9aa3ad"], frame: "#3a414b", edge: "#1f242b", line: "#c9ccd1", grain: "#ffffff", light: "#faf3e0", dark: "#2b3340", mark: ["#b59a5e", "#8fb4d9"] },
  cloth: { cells: ["#3f7a5d", "#2f6249"], frame: "#6b4a22", edge: "#3a2610", line: "#e2c27a", grain: "#18382a", light: "#f0e2bd", dark: "#4a2540", mark: ["#a2854b", "#d58fb5"] }
};

const FLAT = 0.16, WALL = 0.62, FRAME = 0.42, SLAB = 0.24;
const TAU = Math.PI * 2;

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const shades = new Map();
/** Color más claro (f > 1) o más oscuro (f < 1). */
function shade(hex, f, alpha = 1) {
  const key = `${hex}${f.toFixed(2)}${alpha}`;
  if (!shades.has(key)) shades.set(key, `rgba(${rgb(hex).map(v => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)).join(",")},${alpha})`);
  return shades.get(key);
}
/** Azar fijo por casilla: la veta es siempre la misma. */
const noise = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** De metros de tablero (casilla = 1, centro en el origen, z hacia arriba) a píxeles. */
export class Camera {
  constructor(size, w, h, { top = false, flip = false, headroom = 0.9 } = {}) {
    Object.assign(this, { size, flip, top });
    const angle = (top ? 86 : 52) * Math.PI / 180;
    this.sin = Math.sin(angle); this.cos = Math.cos(angle);
    this.dist = (size + 1.2) * 2.5;
    this.k = 1; this.ox = 0; this.oy = 0;
    const half = size / 2 + FRAME, pts = [];
    for (const x of [-half, half]) for (const y of [-half, half]) pts.push(this.at(x, y, 0), this.at(x, y, -SLAB));
    if (!top) pts.push(this.at(0, half - FRAME - 0.5, headroom));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    this.k = Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.97;
    this.ox = w / 2 - (x0 + x1) / 2 * this.k;
    this.oy = h / 2 - (y0 + y1) / 2 * this.k;
  }
  at(x, y, z) {
    const f = this.dist / (this.dist + y * this.cos - z * this.sin);
    return [x * f * this.k + this.ox, -(y * this.sin + z * this.cos) * f * this.k + this.oy];
  }
  /** Tamaño en píxeles de una casilla a esa altura del tablero. */
  scale(y = 0, z = 0) { return this.dist / (this.dist + y * this.cos - z * this.sin) * this.k; }
  /** ¿Se ve desde la cámara una cara con esa normal? */
  faces(nx, ny, x, y, z) { return nx * -x + ny * (-this.dist * this.cos - y) > 0; }
  centre(sq) {
    const c = (this.size - 1) / 2, s = this.flip ? -1 : 1;
    return [(sq % this.size - c) * s, (Math.floor(sq / this.size) - c) * s];
  }
}

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
const fill = (ctx, pts, style) => { path(ctx, pts); ctx.fillStyle = style; ctx.fill(); };

/** Contorno de una pieza, en sentido antihorario: rectángulo con las esquinas cortadas, girado. */
function outline(x, y, a, b, cut, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[a - cut, -b], [a, -b + cut], [a, b - cut], [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut], [-a + cut, -b]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
}
const quad = (cam, x, y, r, z = 0) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([u, v]) => cam.at(x + u, y + v, z));

function prism(ctx, cam, pts, z0, z1, color) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], nx = b[1] - a[1], ny = a[0] - b[0], len = Math.hypot(nx, ny);
    if (len < 1e-6 || !cam.faces(nx, ny, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z1)) continue;
    const f = 0.62 + 0.2 * Math.max(0, (-nx * 0.75 - ny * 0.35) / len);
    const side = [cam.at(a[0], a[1], z0), cam.at(b[0], b[1], z0), cam.at(b[0], b[1], z1), cam.at(a[0], a[1], z1)];
    fill(ctx, side, shade(color, f));
    ctx.strokeStyle = shade(color, f * 0.75); ctx.lineWidth = 0.6; ctx.stroke();
  }
  const top = pts.map(p => cam.at(p[0], p[1], z1));
  fill(ctx, top, shade(color, 1.06));
  ctx.strokeStyle = shade(color, 1.35, 0.7); ctx.lineWidth = 0.9; ctx.stroke();
}

/** Perfil de la piedra angular: [altura, radio]. */
const CAP = [[0, 0.27], [0.05, 0.28], [0.1, 0.25], [0.14, 0.17], [0.2, 0.155], [0.26, 0.2], [0.33, 0.225], [0.39, 0.19], [0.43, 0.14], [0.47, 0.15], [0.52, 0.2], [0.58, 0.215], [0.64, 0.195], [0.69, 0.14], [0.72, 0.05]];
function lathe(ctx, cam, x, y, z, color, mark) {
  const steps = 34, end = CAP[CAP.length - 1][0];
  for (let i = 0; i <= steps; i++) {
    const h = end * i / steps, j = Math.max(1, CAP.findIndex(p => p[0] >= h)), [h0, r0] = CAP[j - 1], [h1, r1] = CAP[j], r = r0 + (r1 - r0) * (h - h0) / (h1 - h0 || 1);
    const ring = Array.from({ length: 22 }, (_, k) => cam.at(x + Math.cos(k / 22 * TAU) * r, y + Math.sin(k / 22 * TAU) * r, z + h));
    const [cx] = cam.at(x, y, z + h), w = r * cam.scale(y, z + h), g = ctx.createLinearGradient(cx - w, 0, cx + w, 0), lit = r1 < r0 ? 1.12 : 0.86;
    g.addColorStop(0, shade(color, 0.72 * lit)); g.addColorStop(0.3, shade(color, 1.25 * lit)); g.addColorStop(1, shade(color, 0.5 * lit));
    fill(ctx, ring, Math.abs(h - 0.33) < end / steps / 2 ? shade(mark, 1) : g);
  }
}

/** Una pieza con la base a la altura z. */
function piece(ctx, cam, look, p, x, y, z, thick = FLAT) {
  const c = colorOf(p), color = c ? look.dark : look.light, mark = look.mark[c], kind = kindOf(p), cut = c ? 0.13 : 0.035;
  if (kind === "C") return lathe(ctx, cam, x, y, z, color, mark);
  if (kind === "S") {
    prism(ctx, cam, outline(x, y, 0.33, 0.085, c ? 0.05 : 0.015, 0.5), z, z + WALL, color);
    return;
  }
  prism(ctx, cam, outline(x, y, 0.32, 0.32, cut), z, z + thick, color);
  const zt = z + thick, small = c ? [[0.09, 0], [0, 0.09], [-0.09, 0], [0, -0.09]] : outline(0, 0, 0.21, 0.21, 0.02);
  path(ctx, small.map(([u, v]) => cam.at(x + u, y + v, zt)));
  if (c) { ctx.fillStyle = shade(mark, 1); ctx.fill(); } else { ctx.strokeStyle = shade(mark, 1, 0.75); ctx.lineWidth = Math.max(0.8, cam.k * 0.018); ctx.stroke(); }
}

/** Grosor de las llanas de esa pila: las muy altas se aprietan para que quepan. */
const thickness = stack => (stack.length > 11 ? 1.8 / stack.length : FLAT);
/** Altura a la que queda la siguiente pieza. */
const heightOf = stack => stack.length * thickness(stack);
/** Altura total que se ve. */
function visible(stack) {
  if (!stack) return 0;
  const kind = kindOf(topOf(stack)), t = thickness(stack);
  return (stack.length - 1) * t + (kind === "F" ? t : kind === "S" ? WALL : CAP[CAP.length - 1][0]);
}

function shadow(ctx, cam, x, y, h, soft = 1) {
  const d = 0.07 + h * 0.1;
  for (let i = 0; i < 3; i++) fill(ctx, outline(x + d, y - d * 0.55, 0.32 + i * 0.045 * soft, 0.32 + i * 0.045 * soft, 0.12).map(p => cam.at(p[0], p[1], 0)), `rgba(0,0,0,${0.13 / soft})`);
}

function pile(ctx, cam, look, stack, x, y, z0 = 0) {
  const t = thickness(stack);
  for (let i = 0; i < stack.length; i++) piece(ctx, cam, look, stack[i], x, y, z0 + i * t, t);
}

/* ------------------------------------------------------------------ */
/*  Tablero vacío                                                      */
/* ------------------------------------------------------------------ */

function base(ctx, cam, look, { coords = true } = {}) {
  const n = cam.size, half = n / 2, out = half + FRAME;
  const slab = outline(0, 0, out, out, 0.12);
  const under = slab.map(p => cam.at(p[0] + 0.06, p[1] - 0.14, -SLAB));
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = cam.k * 0.3; ctx.shadowOffsetY = cam.k * 0.08; fill(ctx, under, "rgba(0,0,0,0.5)"); ctx.restore();
  prism(ctx, cam, slab, -SLAB, 0, look.frame);
  for (let i = 0; i < 26; i++) {       // veta del marco
    const y = -out + (i + noise(i)) * (2 * out / 26), w = noise(i + 40) * 0.5 + 0.3, x = (noise(i + 80) * 2 - 1) * (out - 1);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(...cam.at(s * (half + 0.04), y, 0)); ctx.lineTo(...cam.at(s * (out - 0.05), y + 0.02, 0)); ctx.strokeStyle = shade(look.edge, 1, 0.25); ctx.lineWidth = 1; ctx.stroke(); }
    if (Math.abs(y) > half + 0.04 && Math.abs(y) < out - 0.03) { ctx.beginPath(); ctx.moveTo(...cam.at(x - w, y, 0)); ctx.lineTo(...cam.at(x + w, y, 0)); ctx.stroke(); }
  }
  const inlay = (r, width, alpha) => { path(ctx, quad(cam, 0, 0, r)); ctx.strokeStyle = shade(look.line, 1, alpha); ctx.lineWidth = Math.max(1, cam.k * width); ctx.stroke(); };
  for (let sq = 0; sq < n * n; sq++) {
    const [x, y] = cam.centre(sq), tone = (sq % n + Math.floor(sq / n)) % 2, cell = quad(cam, x, y, 0.5);
    fill(ctx, cell, shade(look.cells[tone], 0.94 + noise(sq) * 0.12));
    ctx.save(); path(ctx, cell); ctx.clip();
    for (let i = 0; i < 6; i++) {
      const v = -0.5 + (i + noise(sq * 7 + i)) / 6, bend = (noise(sq * 5 + i) - 0.5) * 0.16, across = tone === 1;
      const p = (u, w) => cam.at(x + (across ? w : u), y + (across ? u : w), 0);
      ctx.beginPath(); ctx.moveTo(...p(-0.5, v)); ctx.quadraticCurveTo(...p(0, v + bend), ...p(0.5, v + bend / 3));
      ctx.strokeStyle = shade(look.grain, 1, 0.1 + noise(sq + i * 9) * 0.1); ctx.lineWidth = Math.max(0.6, cam.k * 0.012); ctx.stroke();
    }
    ctx.restore();
    path(ctx, cell); ctx.strokeStyle = shade(look.edge, 1, 0.45); ctx.lineWidth = 1; ctx.stroke();
  }
  inlay(half + 0.05, 0.03, 0.95); inlay(out - 0.07, 0.012, 0.6);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const c = half + FRAME / 2 + 0.01; fill(ctx, [[0.1, 0], [0, 0.1], [-0.1, 0], [0, -0.1]].map(([u, v]) => cam.at(sx * c + u, sy * c + v, 0)), shade(look.line, 1, 0.9)); }
  if (coords) {
    ctx.fillStyle = shade(look.line, 1.2); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = 0; i < n; i++) {
      const [x] = cam.centre(i), [, y] = cam.centre(i * n), r = half + FRAME / 2 + 0.02;
      ctx.font = `600 ${cam.scale(-r) * 0.2}px "Signika", sans-serif`; ctx.fillText("abcdefgh"[i], ...cam.at(x, -r, 0));
      ctx.font = `600 ${cam.scale(y) * 0.2}px "Signika", sans-serif`; ctx.fillText(String(i + 1), ...cam.at(-r, y, 0));
    }
  }
  const [gx, gy] = cam.at(-half * 0.5, half * 0.5, 0), g = ctx.createRadialGradient(gx, gy, 0, gx, gy, cam.k * n * 0.95);
  g.addColorStop(0, "rgba(255,244,214,0.2)"); g.addColorStop(0.6, "rgba(255,244,214,0)"); g.addColorStop(1, "rgba(0,0,0,0.2)");
  fill(ctx, slab.map(p => cam.at(p[0], p[1], 0)), g);
}

/* ------------------------------------------------------------------ */
/*  Partida                                                            */
/* ------------------------------------------------------------------ */

/**
 * Pinta una posición.
 * v: { board, look, last, targets, sel, cursor, road, ghost: {sq, p}, hand: {stack, x, y, z} }
 */
function scene(ctx, cam, v) {
  const look = LOOKS[v.look] ?? LOOKS.wood;
  const wash = (sq, color) => { const [x, y] = cam.centre(sq); fill(ctx, quad(cam, x, y, 0.485), color); };
  const ring = (sq, color, width = 0.04, r = 0.46) => { const [x, y] = cam.centre(sq); path(ctx, quad(cam, x, y, r)); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, cam.k * width); ctx.stroke(); };
  for (const sq of v.last ?? []) wash(sq, "rgba(255,226,130,0.3)");
  for (const sq of v.road ?? []) wash(sq, "rgba(255,214,90,0.55)");
  if (v.sel >= 0) ring(v.sel, "#ffe08a");
  for (const sq of v.targets ?? []) { wash(sq, "rgba(120,220,140,0.28)"); ring(sq, "#9df0ae"); }
  if (v.cursor >= 0) ring(v.cursor, "#ffffff", 0.03, 0.42);

  const items = v.board.flatMap((stack, sq) => (stack ? [{ stack, sq, at: cam.centre(sq) }] : []));
  if (v.ghost && !v.board[v.ghost.sq]) items.push({ stack: v.ghost.p, sq: v.ghost.sq, at: cam.centre(v.ghost.sq), ghost: true });
  if (v.hand) items.push({ stack: v.hand.stack, at: [v.hand.x, v.hand.y], z: v.hand.z, hand: true });
  // De lejos a cerca y, en cada fila, de los lados al centro.
  items.sort((a, b) => b.at[1] - a.at[1] || Math.abs(b.at[0]) - Math.abs(a.at[0]) || (a.hand ? 1 : 0) - (b.hand ? 1 : 0));
  for (const it of items) if (!it.ghost) shadow(ctx, cam, ...it.at, it.hand ? it.z : 0, it.hand ? 1.8 : 1);
  for (const it of items) {
    ctx.globalAlpha = it.ghost ? 0.55 : 1;
    pile(ctx, cam, look, it.stack, ...it.at, it.z ?? 0);
    ctx.globalAlpha = 1;
  }

  const label = (text, x, y, z) => {
    const [px, py] = cam.at(x, y, z), r = Math.max(8, cam.k * 0.15);
    ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fillStyle = "rgba(18,14,22,0.88)"; ctx.fill(); ctx.strokeStyle = "#d9a441"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = `700 ${r * 1.25}px "Signika", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, px, py + r * 0.06);
  };
  for (const it of items) {
    if (it.ghost || it.stack.length < 2) continue;
    if (cam.top && !it.hand) {       // desde arriba no se ve el canto: una tira con las capas, de abajo arriba
      const h = Math.min(0.11, 0.86 / it.stack.length);
      [...it.stack].forEach((p, i) => { const [x, y] = it.at, pts = [[0.37, -0.43 + i * h], [0.46, -0.43 + i * h], [0.46, -0.43 + (i + 0.86) * h], [0.37, -0.43 + (i + 0.86) * h]].map(([a, b]) => cam.at(x + a, y + b, 0)); fill(ctx, pts, colorOf(p) ? look.dark : look.light); ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.lineWidth = 0.8; ctx.stroke(); });
    } else if (it.hand || it.sq === v.count || it.stack.length > 5) label(String(it.stack.length), it.at[0] + 0.42, it.at[1], (it.z ?? 0) + visible(it.stack) * 0.6);
  }
  if (v.road?.length) {       // el camino que gana, por encima de las piezas
    ctx.save();
    ctx.beginPath();
    v.road.forEach((sq, i) => { const [x, y] = cam.centre(sq), p = cam.at(x, y, visible(v.board[sq])); if (i) ctx.lineTo(...p); else ctx.moveTo(...p); });
    ctx.lineCap = ctx.lineJoin = "round"; ctx.shadowColor = "#ffcf5a"; ctx.shadowBlur = cam.k * 0.25;
    ctx.strokeStyle = "rgba(255,206,84,0.9)"; ctx.lineWidth = cam.k * 0.09; ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = "#fff6d8"; ctx.lineWidth = cam.k * 0.03; ctx.stroke();
    ctx.restore();
  }
}

/** Aire que hay que dejar por arriba para que quepan las pilas de la fila del fondo. */
function headroom({ board, size, flip }) {
  const tall = board.reduce((h, s, sq) => { const row = Math.floor(sq / size), back = flip ? row : size - 1 - row; return s && back < 2 ? Math.max(h, visible(s) - back * 0.8) : h; }, 0);
  return Math.max(0.9, Math.ceil(tall * 2) / 2);
}

/** Prepara un canvas a la resolución de la pantalla. */
function fit(canvas, w, h) {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Dibujo fijo (tarjeta del chat y reglas): canvas con una posición. */
export function picture({ size, w = 240, h = 170, coords = false, ...view }) {
  const canvas = document.createElement("canvas"), ctx = fit(canvas, w, h), cam = new Camera(size, w, h, { ...view, headroom: headroom({ size, ...view }) });
  canvas.className = "tak-picture";
  canvas.style.aspectRatio = `${w} / ${h}`;
  base(ctx, cam, LOOKS[view.look] ?? LOOKS.wood, { coords });
  scene(ctx, cam, view);
  return canvas;
}

/** Una pieza suelta, para los botones. */
export function pieceIcon(p, look, w = 44, h = 44) {
  const canvas = document.createElement("canvas"), ctx = fit(canvas, w, h), cam = new Camera(1, w, h, {});
  canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  cam.k = w * 1.12; cam.ox = w / 2; cam.oy = h * (kindOf(p) === "F" ? 0.62 : 0.76);
  piece(ctx, cam, LOOKS[look] ?? LOOKS.wood, p, 0, 0, 0);
  return canvas;
}

const inside = ([px, py], pts) => {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
/** Envolvente convexa: la silueta de una pila. */
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => {
    const out = [];
    for (const q of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = t => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

export class Board {
  #base = null; #key = ""; #frame = 0;
  constructor(canvas, { onLand } = {}) {
    this.canvas = canvas; this.onLand = onLand;
    this.view = { size: 5, board: Array(25).fill(""), look: "wood" };
    this.w = this.h = 0;
  }
  resize(w, h) {
    if (w < 40 || h < 40 || (w === this.w && h === this.h)) return;
    this.w = w; this.h = h;
    this.ctx = fit(this.canvas, w, h);
    this.draw();
  }
  set(view) { this.view = { ...this.view, ...view }; this.draw(); }
  draw() {
    if (!this.ctx) return;
    const v = { ...this.view, headroom: headroom(this.view) }, key = [v.size, v.look, v.flip, v.top, v.headroom, this.w, this.h, this.canvas.width].join();
    if (key !== this.#key) {
      this.#key = key;
      this.cam = new Camera(v.size, this.w, this.h, v);
      this.#base = document.createElement("canvas");
      base(fit(this.#base, this.w, this.h), this.cam, LOOKS[v.look] ?? LOOKS.wood);
    }
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.ctx.drawImage(this.#base, 0, 0, this.w, this.h);
    scene(this.ctx, this.cam, v);
  }

  /** Casilla que hay en ese punto del canvas, contando lo que sobresalen las pilas. -1 si ninguna. */
  pick(x, y) {
    const { cam, view } = this;
    if (!cam) return -1;
    const cells = view.board.map((stack, sq) => ({ stack, sq, at: cam.centre(sq) })).sort((a, b) => a.at[1] - b.at[1] || Math.abs(a.at[0]) - Math.abs(b.at[0]));
    for (const c of cells) if (c.stack && !cam.top && inside([x, y], hull([...quad(cam, ...c.at, 0.32), ...quad(cam, ...c.at, 0.3, visible(c.stack))]))) return c.sq;
    return cells.find(c => inside([x, y], quad(cam, ...c.at, 0.5)))?.sq ?? -1;
  }

  /** Mano parada encima de una casilla. */
  handAt(sq, stack) {
    const [x, y] = this.cam?.centre(sq) ?? [0, 0];
    return { stack, x, y, z: heightOf(this.view.board[sq] || "") + 0.28 };
  }

  #tween(ms, fn) {
    return new Promise(resolve => {
      const t0 = performance.now(), end = () => { cancelAnimationFrame(this.#frame); clearTimeout(guard); fn(1); resolve(); };
      const guard = setTimeout(end, ms + 400);       // con la pestaña oculta no hay fotogramas
      const tick = now => { const t = (now - t0) / ms; if (t >= 1) return end(); fn(ease(Math.max(0, t))); this.#frame = requestAnimationFrame(tick); };
      this.#frame = requestAnimationFrame(tick);
    });
  }

  /** Enseña una jugada: de la posición `prev` a la que deja `m`. */
  async animate(prev, m, piecePlaced) {
    if (!this.ctx || still() || document.hidden) return void this.onLand?.();
    this.draw();
    const { cam } = this, clear = { targets: [], sel: -1, ghost: null, road: null, cursor: -1 };
    if (!m.drops) {
      const [x, y] = cam.centre(m.sq);
      await this.#tween(240, t => this.set({ ...clear, board: prev.board, last: [], hand: { stack: piecePlaced, x, y, z: (1 - t * t) * 1.3 } }));
      this.onLand?.();
      return void this.set({ hand: null });
    }
    const board = prev.board.slice(), count = m.drops.reduce((a, b) => a + b);
    let hand = board[m.sq].slice(-count), sq = m.sq;
    board[sq] = board[sq].slice(0, -count);
    let z0 = heightOf(board[sq]);
    for (const n of m.drops) {
      const to = step(prev.size, sq, m.dir), [x0, y0] = cam.centre(sq), [x1, y1] = cam.centre(to), z1 = heightOf(board[to]), peak = Math.max(z0, z1) + 0.4;
      await this.#tween(260, t => this.set({ ...clear, board, last: [], hand: { stack: hand, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, z: z0 + (z1 - z0) * t + (peak - Math.max(z0, z1)) * 4 * t * (1 - t) } }));
      board[to] = drop(board[to], hand, n);
      hand = hand.slice(n);
      z0 = heightOf(board[to]);
      sq = to;
      this.onLand?.();
    }
    this.set({ hand: null, board });
  }
}

/** Descripción de una casilla para quien no ve el tablero. */
export function describe(size, board, sq, L) {
  const stack = board[sq], name = squareName(size, sq);
  if (!stack) return `${name}: ${L("Empty")}`;
  return `${name}: ${L(`Piece.${colorOf(topOf(stack))}${kindOf(topOf(stack))}`)}${stack.length > 1 ? `, ${L("PileOf", { n: stack.length })}` : ""}`;
}
