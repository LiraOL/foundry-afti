/**
 * El paso del día a la noche, poco a poco. La luz global y la visión en la oscuridad se encienden o se apagan de golpe:
 * Foundry no tiene punto medio. Así que, justo antes del cambio, se guarda lo que se ve y se funde con lo que viene.
 * La imagen va pegada al mapa, no a la pantalla: se puede mover la vista mientras dura.
 */
import { MODULE_ID } from "./api.js";
import { applies, threshold } from "./vision.js";

const NAME = "afti-wlight-fade";
let sprite = null;

function drop() {
  foundry.canvas.animation.CanvasAnimation.terminateAnimation(NAME);
  if (sprite && !sprite.destroyed) sprite.destroy({ texture: true, baseTexture: true });
  sprite = null;
}

/** Lo que hay ahora mismo en pantalla, como imagen. */
function capture() {
  const { view } = canvas.app, copy = document.createElement("canvas");
  canvas.app.render();                 // el lienzo solo conserva la imagen hasta que el navegador la enseña
  copy.width = view.width;
  copy.height = view.height;
  copy.getContext("2d").drawImage(view, 0, 0);
  return copy;
}

/** Funde la imagen actual con lo que se dibuje a partir de ahora. */
export function fade(seconds = game.settings.get(MODULE_ID, "nightFade")) {
  if (!canvas.ready || !(seconds > 0) || document.hidden) return;
  const image = capture();
  drop();
  const { pivot, position, scale } = canvas.stage;
  sprite = new PIXI.Sprite(PIXI.Texture.from(image));
  sprite.eventMode = "none";
  sprite.position.set(pivot.x - position.x / scale.x, pivot.y - position.y / scale.y);
  sprite.width = canvas.app.screen.width / scale.x;
  sprite.height = canvas.app.screen.height / scale.y;
  canvas.stage.addChild(sprite);
  const mine = sprite;
  foundry.canvas.animation.CanvasAnimation.animate([{ parent: sprite, attribute: "alpha", to: 0 }], { name: NAME, duration: seconds * 1000 })
    .finally(() => { if (sprite === mine) drop(); });
}

/** Foundry avisa antes de aplicar la oscuridad nueva: si con ella se hace de noche o de día, ahí empieza el fundido. */
export function watchNight() {
  Hooks.on("configureCanvasEnvironment", config => {
    if (!canvas.ready || !applies() || config?.aftiFlash) return;      // el relámpago de W.Weather lleva su propio fundido
    const now = canvas.environment.darknessLevel ?? 0, next = config?.environment?.darknessLevel ?? canvas.scene.environment.darknessLevel, from = threshold();
    if (now >= from === next >= from) return;
    try { fade(); } catch (err) { console.warn("AFTI | W.Light | fundido", err); }
  });
  Hooks.on("canvasTearDown", drop);
}
