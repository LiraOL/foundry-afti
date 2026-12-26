/**
 * Rival automático: busca unas jugadas por delante (negamax con poda alfa-beta) y valora el tablero
 * por lo cerca que está cada color de cerrar un camino y por las llanas a la vista. Tampoco usa nada de Foundry.
 */
import { legalMoves, play, turnOf, topOf, colorOf, kindOf, DIRS, step } from "./rules.js";

const WIN = 1e6;
/** depth: jugadas por delante; ms: tiempo; noise: cuánto se equivoca; blind: cuántas veces no ve venir la jugada del rival. */
export const LEVELS = { 1: { depth: 2, ms: 400, noise: 26, blind: 0.35 }, 2: { depth: 2, ms: 1500, noise: 5, blind: 0 }, 3: { depth: 6, ms: 3000, noise: 0, blind: 0 } };

const tables = new Map();
/** Vecinas de cada casilla, calculadas una vez por tamaño. */
function neighbours(size) {
  if (!tables.has(size)) tables.set(size, Array.from({ length: size * size }, (_, sq) => Object.keys(DIRS).map(d => step(size, sq, d)).filter(t => t >= 0)));
  return tables.get(size);
}

/** Casillas que le faltan a un color para unir dos lados: propias 0, vacías 1, llanas del rival 2, muros y angulares del rival no pasan. */
function distance(cost, size, near, vertical) {
  const dist = new Float64Array(size * size).fill(Infinity), rings = [[], []];
  let best = Infinity;
  for (let i = 0; i < size; i++) { const sq = vertical ? i : i * size; if (cost[sq] < dist[sq]) { dist[sq] = cost[sq]; (rings[cost[sq]] ??= []).push(sq); } }
  for (let d = 0; d < rings.length; d++) for (const ring = rings[d] ?? []; ring.length;) {
    const sq = ring.pop();
    if (dist[sq] !== d) continue;
    if ((vertical ? Math.floor(sq / size) : sq % size) === size - 1) { best = d; return best; }
    for (const to of near[sq]) { const v = d + cost[to]; if (v < dist[to]) { dist[to] = v; (rings[v] ??= []).push(to); } }
  }
  return best;
}

/** Lo que vale estar a esas casillas de un camino, para quien espera y para quien mueve ahora, que va una por delante. */
const CLOSE = [[400, 95, 44, 21, 9, 3], [400, 400, 110, 50, 23, 9, 3]];
const SURE = 50000;       // le toca y solo le falta una casilla vacía: gana en la siguiente

/** Valor de la posición para el color `me`: positivo si va mejor. */
export function evaluate(g, me) {
  const { board, size } = g, near = neighbours(size), cost = [new Array(board.length), new Array(board.length)];
  const mid = (size - 1) / 2, total = [0, g.komi * 14];
  let empty = 0;
  for (let sq = 0; sq < board.length; sq++) {
    const stack = board[sq];
    if (!stack) { cost[0][sq] = cost[1][sq] = 1; empty++; continue; }
    const top = topOf(stack), color = colorOf(top), kind = kindOf(top);
    cost[color][sq] = kind === "S" ? 2 : 0;
    cost[1 - color][sq] = kind === "F" ? 2 : 9;
    const centre = size - Math.abs(sq % size - mid) - Math.abs(Math.floor(sq / size) - mid);
    total[color] += (kind === "F" ? 14 : kind === "C" ? 9 : 3) + centre * (kind === "C" ? 2 : 0.8);
    // Dentro de la pila: las propias debajo le dan fuerza; las del rival están presas, pero estorban.
    for (let i = Math.max(0, stack.length - 1 - size); i < stack.length - 1; i++) total[color] += colorOf(stack[i]) === color ? 4 : 1.5;
  }
  const flat = Math.min(empty, ...g.reserve.map(r => r[0] + r[1]));
  if (flat < size) for (const s of board) if (s && kindOf(topOf(s)) === "F") total[colorOf(topOf(s))] += (size - flat) * 3;       // al final, mandan las llanas
  const mover = turnOf(g);
  for (const color of [0, 1]) {
    const d = [distance(cost[color], size, near, true), distance(cost[color], size, near, false)].sort((a, b) => a - b), table = CLOSE[color === mover ? 1 : 0];
    if (color === mover && d[0] <= 1 && g.reserve[color][0]) total[color] += SURE;
    total[color] += (table[d[0]] ?? 0) + (table[d[1]] ?? 0) * 0.35;
  }
  return total[me] - total[1 - me];
}

/** Primero lo que suele ser bueno: así la poda corta antes. */
function ordered(g) {
  const { size, board } = g, mid = (size - 1) / 2;
  const rank = m => {
    if (m.drops) return 3 + m.drops.length + (board[step(size, m.sq, m.dir)] ? 2 : 0);
    const near = neighbours(size)[m.sq].filter(t => board[t]).length;
    return (m.type === "F" ? 7 : m.type === "C" ? 6 : 1) + near - (Math.abs(m.sq % size - mid) + Math.abs(Math.floor(m.sq / size) - mid)) * 0.5;
  };
  return legalMoves(g).map(m => [rank(m), m]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

class Timeout extends Error {}

function search(g, depth, alpha, beta, until) {
  if (performance.now() > until) throw new Timeout();
  const me = turnOf(g);
  for (const m of ordered(g)) {
    const next = play(g, m);
    const value = next.result ? (next.result.winner === null ? 0 : next.result.winner === me ? WIN + depth : -WIN - depth)
      : depth <= 1 ? evaluate(next, me) : -search(next, depth - 1, -beta, -alpha, until);
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  return alpha;
}

/** Elige una jugada. `random` se puede cambiar en las pruebas. */
export function think(g, level = 2, { random = Math.random, ms = LEVELS[level].ms } = {}) {
  const opt = LEVELS[level], me = turnOf(g), until = performance.now() + ms;
  if (g.ply < 2) {
    // La primera piedra es del rival: a una esquina libre, lo más lejos posible de la otra.
    const n = g.size, corners = [0, n - 1, n * (n - 1), n * n - 1].filter(sq => !g.board[sq]);
    const other = g.board.findIndex(Boolean), far = sq => (other < 0 ? 0 : Math.abs(sq % n - other % n) + Math.abs(Math.floor(sq / n) - Math.floor(other / n)));
    const best = Math.max(...corners.map(far));
    return pick(corners.filter(sq => far(sq) === best).map(sq => ({ type: "F", sq })), random);
  }
  let list = ordered(g).map(m => {
    const next = play(g, m);
    return { m, next, value: next.result ? (next.result.winner === me ? WIN * 2 : next.result.winner === null ? 0 : -WIN * 2) : evaluate(next, me) };
  }).sort((a, b) => b.value - a.value);
  if (list[0].value >= WIN) return list[0].m;
  const deep = random() < opt.blind ? 1 : opt.depth;
  for (let depth = 2; depth <= deep; depth++) {
    try {
      let alpha = -Infinity;
      const values = new Map();
      for (const e of list) {
        // Con ruido hace falta el valor de verdad de cada una; sin él, basta con saber que no mejora.
        const window = opt.noise > 1 ? -Infinity : alpha;
        values.set(e, e.next.result ? e.value : -search(e.next, depth - 1, -Infinity, -window, until));
        alpha = Math.max(alpha, values.get(e));
      }
      list = list.map(e => ({ ...e, value: values.get(e) })).sort((a, b) => b.value - a.value);
      if (Math.abs(list[0].value) >= WIN) break;
    } catch (err) {
      if (!(err instanceof Timeout)) throw err;
      break;
    }
  }
  // Sin ruido, las que no mejoran salen empatadas con la mejor sin serlo: la buena es la primera.
  if (opt.noise <= 1 || Math.abs(list[0].value) >= WIN) return list[0].m;
  return list.map(e => ({ m: e.m, v: e.value + (random() - 0.5) * 2 * opt.noise })).reduce((a, b) => (b.v > a.v ? b : a)).m;
}

const pick = (list, random) => list[Math.floor(random() * list.length)];
