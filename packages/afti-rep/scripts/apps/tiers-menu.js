import * as R from "../api.js";

const { ApplicationV2 } = foundry.applications.api;
const L = k => game.i18n.localize(k);

/** Ajuste de niveles (umbrales y nombres) y multiplicador de precios por nivel. */
export class TiersMenu extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-rep-tiers",
    tag: "form",
    classes: ["afti-app", "afti-rep-tiers"],
    window: { title: "AFTI.REP.TiersTitle", icon: "fa-solid fa-layer-group" },
    position: { width: 520, height: "auto" },
    form: { handler: TiersMenu.#onSubmit, closeOnSubmit: true },
    actions: { defaults: TiersMenu.#onDefaults }
  };

  async _renderHTML() {
    const t = this.draft?.tiers ?? R.tiers();
    const p = this.draft?.prices ?? R.prices();
    const esc = AFTI.core.utils.escape;
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `
      <p class="afti-hint">${L("AFTI.REP.TiersHint")}</p>
      <table class="afti-rep-table">
        <thead><tr><th>${L("AFTI.REP.Tier.name")}</th><th>${L("AFTI.REP.UpTo")}</th><th>${L("AFTI.REP.PriceMult")}</th></tr></thead>
        <tbody>${R.TIER_IDS.map(id => `<tr>
          <td><input type="text" name="${id}.label" value="${esc(t[id].label ?? "")}" placeholder="${esc(L(`AFTI.REP.Tier.${id}`))}"></td>
          <td>${id === "ally" ? `<span class="afti-muted">${R.MAX}</span>` : `<input type="number" name="${id}.max" value="${t[id].max}" min="${R.MIN}" max="${R.MAX}" step="1">`}</td>
          <td><input type="number" name="${id}.price" value="${p[id] ?? ""}" min="0" step="0.05" placeholder="${L("AFTI.REP.NoSell")}"></td>
        </tr>`).join("")}</tbody>
      </table>
      <div class="afti-row">
        <button type="button" class="afti-btn" data-action="defaults"><i class="fa-solid fa-rotate-left"></i> ${L("AFTI.REP.Defaults")}</button>
        <span class="afti-grow"></span>
        <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
      </div>`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  static #onDefaults() {
    this.draft = { tiers: foundry.utils.deepClone(R.DEFAULT_TIERS), prices: { ...R.DEFAULT_PRICES } };
    this.render();
  }

  static async #onSubmit(event, form, formData) {
    const o = foundry.utils.expandObject(formData.object);
    const tiers = {};
    const prices = {};
    let last = R.MIN - 1;
    for (const id of R.TIER_IDS) {
      const max = id === "ally" ? R.MAX : Math.max(last + 1, R.clamp(o[id]?.max));
      tiers[id] = { max, label: String(o[id]?.label ?? "").trim() };
      last = max;
      const price = o[id]?.price;
      prices[id] = price === "" || price === null || price === undefined || Number.isNaN(Number(price)) ? null : Math.max(0, Number(price));
    }
    await game.settings.set(R.MODULE_ID, "tiers", tiers);
    await game.settings.set(R.MODULE_ID, "priceByTier", prices);
  }
}
