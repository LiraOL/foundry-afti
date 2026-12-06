const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Hueco del retrato en las fichas de D&D 5e: personaje, PNJ y vehículo. */
const PORTRAIT = ".sidebar .card > .portrait, .sheet-header > .left > .portrait, .sheet-sidebar > .portrait";

/** Botón «Imagen de TalkTo» sobre el retrato. En otras fichas queda la opción del menú de la cabecera. */
export function addSheetButton(sheet, element) {
  const actor = sheet.document;
  if (actor?.documentName !== "Actor" || !actor.isOwner || !sheet.isEditable) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  const box = root?.querySelector(PORTRAIT);
  if (!box || box.querySelector(".afti-talkto-portrait-btn")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-talkto-portrait-btn always-interactive";
  btn.dataset.tooltip = L("AFTI.TALKTO.Portrait");
  btn.setAttribute("aria-label", L("AFTI.TALKTO.Portrait"));
  btn.innerHTML = `<i class="fa-solid fa-comments" inert></i>`;
  btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); openPortraitDialog(actor); });
  box.append(btn);
}

/** Elegir la imagen que sale en las conversaciones (dueño del personaje o GM). */
export async function openPortraitDialog(actor) {
  if (!actor?.isOwner) return;
  const esc = AFTI.core.utils.escape;
  const api = AFTI.talkto;
  const current = api.poseOf(actor).img;
  const own = current === actor.img ? "" : current;
  const content = document.createElement("div");
  content.innerHTML = `<div class="afti-talkto-portrait-dlg">
    <img src="${esc(current)}" alt="">
    <div>
      <label>${L("AFTI.TALKTO.PortraitImage")}</label>
      <file-picker name="portrait" type="image" value="${esc(own)}"></file-picker>
      <p class="hint">${L("AFTI.TALKTO.PortraitHint")}</p>
      ${game.user.can("FILES_BROWSE") ? "" : `<p class="hint">${L("AFTI.TALKTO.NoUpload")}</p>`}
    </div></div>`;
  const path = await foundry.applications.api.DialogV2.wait({
    window: { title: `${L("AFTI.TALKTO.Portrait")}: ${actor.name}`, icon: "fa-solid fa-image-portrait" },
    position: { width: 480 }, content, rejectClose: false,
    render: (event, dialog) => {
      const picker = dialog.element.querySelector("file-picker");
      const img = dialog.element.querySelector(".afti-talkto-portrait-dlg > img");
      picker?.addEventListener("change", () => { img.src = picker.value || actor.img; });
    },
    buttons: [
      { action: "save", label: "AFTI.CORE.Save", icon: "fa-solid fa-save", default: true,
        callback: (event, button, dialog) => ({ path: dialog.element.querySelector("file-picker").value }) },
      { action: "clear", label: "AFTI.TALKTO.PortraitClear", icon: "fa-solid fa-rotate-left", callback: () => ({ path: "" }) }
    ]
  });
  if (!path || typeof path !== "object") return;
  await api.setPortrait(actor, path.path);
  ui.notifications.info(L("AFTI.TALKTO.PortraitSaved"));
}
