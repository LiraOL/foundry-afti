/**
 * Reglas de Tak. No usa nada de Foundry: lo comparten la ventana, el GM que valida las jugadas y el trabajador que piensa.
 *
 * - Casilla: índice `fila * tamaño + columna`; la 0 es a1, abajo a la izquierda para quien lleva las claras.
 * - Pila: un texto de abajo arriba, una letra por pieza. Claras: w llana, S muro, C piedra angular. Oscuras: b, s, c.
 * - Jugada: { type: "F"|"S"|"C", sq } para poner, o { sq, dir, drops: [2, 1] } para mover una pila.
 * - Las partidas se guardan como una lista de jugadas en PTN, la notación habitual de Tak.
 */

/** Piedras y piedras angulares de cada persona. El 7×7 no tiene reglamento oficial: usa el recuento de la US Tak Association. */
export const SETS = { 3: [10, 0], 4: [15, 0], 5: [21, 1], 6: [30, 1], 7: [40, 2], 8: [50, 2] };
export const SIZES = Object.keys(SETS).map(Number);
export const DIRS = { "+": [0, 1], "-": [0, -1], ">": [1, 0], "<": [-1, 0] };
export const PIECE = [{ F: "w", S: "S", C: "C" }, { F: "b", S: "s", C: "c" }];

const WHITE = "wSC";
export const colorOf = p => (WHITE.includes(p) ? 0 : 1);
export const kindOf = p => (p === "w" || p === "b" ? "F" : p === "S" || p === "s" ? "S" : "C");
export const topOf = stack => stack[stack.length - 1];
const sum = a => a.reduce((x, y) => x + y, 0);

export class RuleError extends Error {
  constructor(code) { super(code); this.code = code; }
}

/** @returns partida nueva: { size, komi, board, reserve: [[piedras, angulares], …], ply, result } */
export function newGame({ size = 5, komi = 0 } = {}) {
  if (!SETS[size]) throw new RuleError("size");
  return { size, komi, board: Array(size * size).fill(""), reserve: [SETS[size].slice(), SETS[size].slice()], ply: 0, result: null };
}

export const turnOf = g => g.ply % 2;
/** Color de la piedra que se pone: en la primera jugada de cada uno, la del rival. */
export const placingColor = g => (g.ply < 2 ? 1 - turnOf(g) : turnOf(g));

/** Casilla vecina, o -1 si se sale. */
export function step(size, sq, dir) {
  const [dx, dy] = DIRS[dir], x = sq % size + dx, y = Math.floor(sq / size) + dy;
  return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x;
}

/** ¿Puede entrar `hand` (lo que queda en la mano, de abajo arriba) en esa casilla? */
export function canEnter(stack, hand) {
  if (!stack) return true;
  const kind = kindOf(topOf(stack));
  return kind === "F" || (kind === "S" && hand.length === 1 && kindOf(hand) === "C");
}

/** Deja `n` piezas de abajo de la mano. Si la piedra angular cae sobre un muro, lo aplasta. */
export function drop(stack, hand, n) {
  if (stack && kindOf(topOf(stack)) === "S") stack = stack.slice(0, -1) + PIECE[colorOf(topOf(stack))].F;
  return stack + hand.slice(0, n);
}

/** Tablero y reservas tras la jugada, comprobando las reglas. */
function put(g, m) {
  const me = turnOf(g), board = g.board.slice(), reserve = [g.reserve[0].slice(), g.reserve[1].slice()];
  if (!m.drops) {
    const color = placingColor(g), i = m.type === "C" ? 1 : 0;
    if (!PIECE[0][m.type] || !(m.sq >= 0 && m.sq < board.length)) throw new RuleError("move");
    if (g.ply < 2 && m.type !== "F") throw new RuleError("first");
    if (board[m.sq]) throw new RuleError("busy");
    if (!reserve[color][i]) throw new RuleError("none");
    reserve[color][i]--;
    board[m.sq] = PIECE[color][m.type];
    return { board, reserve };
  }
  if (g.ply < 2) throw new RuleError("first");
  const from = board[m.sq], count = sum(m.drops);
  if (!from || colorOf(topOf(from)) !== me) throw new RuleError("notYours");
  if (!DIRS[m.dir] || !m.drops.length || m.drops.some(n => !Number.isInteger(n) || n < 1)) throw new RuleError("move");
  if (count > from.length || count > g.size) throw new RuleError("carry");
  let hand = from.slice(-count), sq = m.sq;
  board[sq] = from.slice(0, -count);
  for (const n of m.drops) {
    sq = step(g.size, sq, m.dir);
    if (sq < 0) throw new RuleError("edge");
    if (!canEnter(board[sq], hand)) throw new RuleError("blocked");
    board[sq] = drop(board[sq], hand, n);
    hand = hand.slice(n);
  }
  return { board, reserve };
}

/** Hace la jugada y devuelve la partida nueva (no toca la que recibe). Si no se puede, lanza RuleError. */
export function play(g, m) {
  if (g.result) throw new RuleError("over");
  const me = turnOf(g), next = { ...g, ...put(g, m), ply: g.ply + 1 };
  next.result = outcome(next, me);
  return next;
}

/** Camino de ese color entre dos lados opuestos: sus casillas, o null. Los muros no cuentan. */
export function road(board, size, color) {
  const mine = sq => { const s = board[sq]; return !!s && colorOf(topOf(s)) === color && kindOf(topOf(s)) !== "S"; };
  for (const vertical of [true, false]) {
    const from = new Map(), queue = [];
    for (let i = 0; i < size; i++) { const sq = vertical ? i : i * size; if (mine(sq)) { from.set(sq, -1); queue.push(sq); } }
    for (let q = 0; q < queue.length; q++) {
      const sq = queue[q];
      if ((vertical ? Math.floor(sq / size) : sq % size) === size - 1) {
        const path = [];
        for (let s = sq; s !== -1; s = from.get(s)) path.push(s);
        return path.reverse();
      }
      for (const dir in DIRS) {
        const to = step(size, sq, dir);
        if (to >= 0 && !from.has(to) && mine(to)) { from.set(to, sq); queue.push(to); }
      }
    }
  }
  return null;
}

/** Llanas a la vista de cada color: las que están encima de su pila. */
export function flats(board) {
  const n = [0, 0];
  for (const s of board) if (s && kindOf(topOf(s)) === "F") n[colorOf(topOf(s))]++;
  return n;
}

/** Fin de la partida tras una jugada de `me`: camino (si salen los dos, gana quien mueve), o recuento de llanas. */
function outcome(g, me) {
  for (const color of [me, 1 - me]) {
    const path = road(g.board, g.size, color);
    if (path) return { winner: color, kind: "road", road: path, score: score(g, color) };
  }
  if (!g.reserve.some(r => r[0] + r[1] === 0) && g.board.some(s => !s)) return null;
  const count = flats(g.board), total = [count[0], count[1] + g.komi];
  if (total[0] === total[1]) return { winner: null, kind: "flat", flats: total, score: 0 };
  const winner = total[0] > total[1] ? 0 : 1;
  return { winner, kind: "flat", flats: total, score: score(g, winner) };
}

/** Puntos del reglamento para jugar varias partidas: casillas del tablero más las piezas que le quedan a quien gana. */
export const score = (g, winner) => g.size * g.size + sum(g.reserve[winner]);

/* ------------------------------------------------------------------ */
/*  Jugadas posibles                                                   */
/* ------------------------------------------------------------------ */

const splits = new Map();
/** Formas de repartir `n` piezas en `parts` casillas, al menos una en cada una. */
function compositions(n, parts) {
  const key = n * 16 + parts;
  if (!splits.has(key)) {
    const out = [];
    if (parts === 1) out.push([n]);
    else for (let first = 1; first <= n - parts + 1; first++) for (const rest of compositions(n - first, parts - 1)) out.push([first, ...rest]);
    splits.set(key, out);
  }
  return splits.get(key);
}

export function legalMoves(g) {
  if (g.result) return [];
  const { board, size } = g, me = turnOf(g), out = [], color = placingColor(g), [stones, caps] = g.reserve[color];
  for (let sq = 0; sq < board.length; sq++) {
    const stack = board[sq];
    if (!stack) {
      if (stones) out.push({ type: "F", sq });
      if (g.ply >= 2) { if (stones) out.push({ type: "S", sq }); if (caps) out.push({ type: "C", sq }); }
      continue;
    }
    if (g.ply < 2 || colorOf(topOf(stack)) !== me) continue;
    const cap = kindOf(topOf(stack)) === "C", max = Math.min(stack.length, size);
    for (const dir in DIRS) {
      let free = 0, wall = false;
      for (let to = step(size, sq, dir); to >= 0 && free < max; to = step(size, to, dir)) {
        if (canEnter(board[to], "ww")) { free++; continue; }
        wall = cap && kindOf(topOf(board[to])) === "S";
        break;
      }
      for (let n = 1; n <= max; n++) {
        for (let parts = 1; parts <= Math.min(n, free); parts++) for (const drops of compositions(n, parts)) out.push({ sq, dir, drops });
        // La piedra angular, sola, puede dar un paso más y aplastar el muro.
        if (wall && free + 1 <= n) for (const drops of free ? compositions(n - 1, free) : n === 1 ? [[]] : []) out.push({ sq, dir, drops: [...drops, 1] });
      }
    }
  }
  return out;
}

/** ¿Ganaría `color` por camino si le tocara mover ahora? Es lo que se avisa con «Tak». */
export function threatens(g, color) {
  if (g.result || g.ply < 2) return false;
  const now = { ...g, ply: g.ply + (turnOf(g) === color ? 0 : 1) };
  return legalMoves(now).some(m => m.type !== "S" && road(put(now, m).board, g.size, color));
}

/* ------------------------------------------------------------------ */
/*  Notación (PTN)                                                     */
/* ------------------------------------------------------------------ */

export const squareName = (size, sq) => "abcdefgh"[sq % size] + (Math.floor(sq / size) + 1);

/** Jugada en PTN: a1, Sb2, Cc3, 3c3>12, c3-*. */
export function toPTN(g, m) {
  const name = squareName(g.size, m.sq);
  if (!m.drops) return (m.type === "F" ? "" : m.type) + name;
  const count = sum(m.drops);
  let last = m.sq;
  for (let i = 0; i < m.drops.length; i++) last = step(g.size, last, m.dir);
  const wall = last >= 0 && g.board[last] && kindOf(topOf(g.board[last])) === "S";
  return `${count > 1 ? count : ""}${name}${m.dir}${m.drops.length > 1 ? m.drops.join("") : ""}${wall ? "*" : ""}`;
}

export function fromPTN(size, text) {
  const s = String(text).trim().replace(/[*'"?!]+$/, "");
  let m = /^([FSC]?)([a-h])([1-8])$/.exec(s);
  const square = (file, rank) => {
    const x = "abcdefgh".indexOf(file), y = Number(rank) - 1;
    if (x >= size || y >= size) throw new RuleError("move");
    return y * size + x;
  };
  if (m) return { type: m[1] || "F", sq: square(m[2], m[3]) };
  m = /^([1-8]?)([a-h])([1-8])([+\-<>])([1-8]*)$/.exec(s);
  if (!m) throw new RuleError("move");
  const count = Number(m[1] || 1), drops = m[5] ? [...m[5]].map(Number) : [count];
  if (sum(drops) !== count) throw new RuleError("move");
  return { sq: square(m[2], m[3]), dir: m[4], drops };
}

/** Partida tras las primeras `upTo` jugadas de la lista. */
export function replay({ size, komi, moves }, upTo = moves.length) {
  let g = newGame({ size, komi });
  for (let i = 0; i < upTo; i++) g = play(g, fromPTN(size, moves[i]));
  return g;
}
