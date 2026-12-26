/** El rival automático piensa aparte, para que el mapa y la ventana no se paren. */
import { replay, toPTN } from "./rules.js";
import { think } from "./ai.js";

self.onmessage = ({ data: { id, game, level } }) => {
  try {
    const g = replay(game);
    self.postMessage({ id, ptn: toPTN(g, think(g, level)) });
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
