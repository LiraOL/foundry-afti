/** Los objetivos marcados, en una tira bajo el turno: se ve a quién se va a apuntar sin abrir nada. */
import { el, esc, L, isOn, openSheet } from "./shell.js";
import { myToken } from "./who.js";
import { nameOf } from "./nearby.js";
import { centerOn } from "./route.js";

const list = () => [...game.user.targets].filter(t => !t.destroyed && t.visible);

export function drawTargets() {
  const box = el(".am-targets");
  if (!box) return;
  const all = canvas?.ready ? list() : [], mine = myToken();
  box.hidden = !all.length;
  box.innerHTML = !all.length ? "" : `<i class="fa-solid fa-bullseye" aria-label="${L("Targets")}"></i>${all.map(t => {
    const d = mine && t !== mine ? Math.round(AFTI.core.utils.distance(mine, t) * canvas.grid.distance * 10) / 10 : null;
    return `<span class="am-aim"><button type="button" data-am="aimSee" data-id="${t.id}"><img src="${esc(t.document.texture.src ?? "icons/svg/mystery-man.svg")}" alt=""><b>${esc(t === mine ? L("Me") : nameOf(t))}</b>${d === null ? "" : `<small>${d} ${esc(canvas.grid.units ?? "")}</small>`}</button>
      <button type="button" data-am="aimDrop" data-id="${t.id}" aria-label="${L("Untarget")}"><i class="fa-solid fa-xmark"></i></button></span>`;
  }).join("")}${all.length > 1 ? `<button type="button" class="am-aim-none" data-am="aimNone">${L("NoTargets")}</button>` : ""}`;
}
export const drawTargetsSoon = foundry.utils.debounce(drawTargets, 80);

export const targetActions = {
  aimSee: b => { const t = canvas.tokens.get(b.dataset.id); if (!t) return; centerOn(t); openSheet("token", { id: t.id, top: true }); },
  aimDrop: b => canvas.tokens.get(b.dataset.id)?.setTarget(false, { releaseOthers: false }),
  aimNone: () => { for (const t of list()) t.setTarget(false, { releaseOthers: false }); }
};

for (const h of ["targetToken", "updateToken", "deleteToken", "controlToken", "canvasReady", "sightRefresh"]) Hooks.on(h, () => { if (isOn()) drawTargetsSoon(); });
