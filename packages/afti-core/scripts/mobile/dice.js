/** Bandeja de dados: se tocan los dados que se quieren, se ajusta el modificador y se tira. */
import { L, esc, defineSheet, redraw } from "./shell.js";
import { hero } from "./who.js";

const FACES = [4, 6, 8, 10, 12, 20, 100];
const pool = new Map();
let mod = 0, adv = 0, recent = [];

function formula() {
  const parts = FACES.filter(f => pool.get(f)).map(f => {
    const n = pool.get(f);
    return f === 20 && n === 1 && adv ? `2d20${adv > 0 ? "kh" : "kl"}` : `${n}d${f}`;
  });
  if (!parts.length) parts.push(adv ? `2d20${adv > 0 ? "kh" : "kl"}` : "1d20");       // sin elegir nada: un d20
  return parts.join(" + ") + (mod ? ` ${mod > 0 ? "+" : "-"} ${Math.abs(mod)}` : "");
}

async function roll(text) {
  const actor = hero(), r = await new Roll(text, actor?.getRollData?.() ?? {}).evaluate();
  recent = [text, ...recent.filter(x => x !== text)].slice(0, 4);
  await r.toMessage({ speaker: ChatMessage.getSpeaker(actor ? { actor } : {}) });
  pool.clear(); mod = 0; adv = 0;
  redraw();
}

export function registerDice() {
  defineSheet("dice", {
    render: () => ({
      body: `${recent.length ? `<h3>${L("Recent")}</h3><section class="am-chips">${recent.map(t => `<button type="button" class="am-chip" data-am="again" data-f="${esc(t)}">${esc(t)}</button>`).join("")}</section>` : ""}
        <section class="am-dice">${FACES.map(f => `<button type="button" data-am="die" data-f="${f}" class="${pool.get(f) ? "on" : ""}"><i class="fa-solid fa-dice-${f === 100 ? "d10" : `d${f}`}"></i><b>d${f}</b>${pool.get(f) ? `<em>${pool.get(f)}</em>` : ""}</button>`).join("")}
          <button type="button" data-am="clear" class="ghost"><i class="fa-solid fa-eraser"></i><b>${L("Clear")}</b></button></section>
        <section class="am-row am-mod"><button type="button" class="am-btn" data-am="mod" data-n="-1">−</button><b>${mod >= 0 ? "+" : "−"}${Math.abs(mod)}</b><button type="button" class="am-btn" data-am="mod" data-n="1">+</button></section>`,
      foot: `<div class="am-seg">${[[-1, "Dis"], [0, "Normal"], [1, "Adv"]].map(([v, k]) => `<button type="button" data-am="adv" data-v="${v}" class="${v === adv ? "on" : ""} ${v < 0 ? "bad" : v > 0 ? "good" : ""}">${L(k)}</button>`).join("")}</div>
        <div class="am-row"><button type="button" class="am-btn primary grow tall" data-am="roll"><i class="fa-solid fa-dice-d20"></i> <span>${L("Roll")} ${esc(formula())}</span></button></div>`
    }),
    actions: {
      die: b => { const f = Number(b.dataset.f); pool.set(f, (pool.get(f) ?? 0) + 1); redraw(); },
      clear: () => { pool.clear(); mod = 0; adv = 0; redraw(); },
      mod: b => { mod = Math.clamp(mod + Number(b.dataset.n), -50, 50); redraw(); },
      adv: b => { adv = Number(b.dataset.v); if (adv && !pool.size) pool.set(20, 1); redraw(); },
      roll: () => roll(formula()),
      again: b => roll(b.dataset.f)
    }
  });
}
