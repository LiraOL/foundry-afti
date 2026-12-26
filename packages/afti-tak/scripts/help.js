/** Cómo se juega, con dibujos. Texto propio: las reglas son las de Tak, de James Ernest y Patrick Rothfuss. */
import * as R from "./rules.js";
import { picture } from "./board.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(`AFTI.TAK.${k}`, d) : game.i18n.localize(`AFTI.TAK.${k}`));

/** Tablero de ejemplo: { a1: "w", … }. */
const board = (size, cells) => {
  const out = Array(size * size).fill("");
  for (const [k, v] of Object.entries(cells)) out[R.fromPTN(size, k).sq] = v;
  return out;
};
const sq = (size, name) => R.fromPTN(size, name).sq;

function pictures() {
  const road = board(5, { a3: "w", b3: "bw", c3: "w", c2: "bbC", d2: "w", e2: "w", a5: "b", b4: "b", d4: "b", d3: "S", e4: "bwb", b1: "s" });
  const walls = board(5, { b2: "w", c2: "s", b4: "b", c4: "S", d4: "b", d1: "w" });
  const before = board(5, { b3: "bwbw", c3: "b", d3: "w" });
  const after = board(5, { b3: "b", c3: "bw", d3: "wbw" });
  const crush = board(5, { b3: "bwC", d3: "s", c3: "b" });
  return {
    goal: [{ size: 5, board: road, road: R.road(road, 5, 0) }],
    pieces: [{ size: 3, board: board(3, { a2: "w", b2: "S", c2: "C", a1: "b", b1: "s", c1: "c" }) }],
    move: [{ size: 5, board: before, sel: sq(5, "b3"), targets: [sq(5, "c3"), sq(5, "d3")] }, { size: 5, board: after, last: [sq(5, "b3"), sq(5, "c3"), sq(5, "d3")] }],
    walls: [{ size: 5, board: walls }],
    cap: [{ size: 5, board: crush, sel: sq(5, "b3"), targets: [sq(5, "c3"), sq(5, "d3")] }, { size: 5, board: R.play({ ...R.newGame({ size: 5 }), board: crush, ply: 2 }, R.fromPTN(5, "2b3>11")).board, last: [sq(5, "b3"), sq(5, "c3"), sq(5, "d3")] }]
  };
}

export class RulesApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "afti-tak-rules", classes: ["afti-app", "afti-tak-rules"], window: { title: "AFTI.TAK.Rules", icon: "fa-solid fa-circle-question", resizable: true }, position: { width: 620, height: 720 } };
  static #app = null;
  static open() { return (RulesApp.#app ??= new RulesApp()).render({ force: true }); }
  async _renderHTML() { return null; }
  _replaceHTML(result, content) {
    const pics = pictures(), look = game.settings.get("afti-tak", "look");
    const sets = R.SIZES.map(n => `<tr><th>${n}×${n}${n === 7 ? " *" : ""}</th><td>${R.SETS[n][0]}</td><td>${R.SETS[n][1]}</td></tr>`).join("");
    content.innerHTML = ["goal", "start", "pieces", "move", "walls", "cap", "end", "tak", "score"].map(k => `<section data-part="${k}"><h3>${L(`Help.${k}Title`)}</h3><p>${L(`Help.${k}`)}</p></section>`).join("")
      + `<section><h3>${L("Help.setsTitle")}</h3><table><thead><tr><th>${L("Size")}</th><th>${L("Help.stones")}</th><th>${L("Help.caps")}</th></tr></thead><tbody>${sets}</tbody></table><p class="afti-hint">* ${L("Help.seven")}</p></section>
      <section><h3>${L("Help.controlsTitle")}</h3><p>${L("Help.controls")}</p><p>${L("Help.keys")}</p></section>
      <p class="afti-hint tak-credit">${L("Credit")}</p>`;
    for (const [part, list] of Object.entries(pics)) {
      const row = document.createElement("div");
      row.className = "tak-shots";
      row.append(...list.map(v => picture({ ...v, look, w: 270, h: v.size === 3 ? 200 : 190 })));
      content.querySelector(`[data-part="${part}"]`).append(row);
    }
  }
}
