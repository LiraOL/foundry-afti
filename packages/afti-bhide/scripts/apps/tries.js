/** Campos del límite de intentos: casilla, por personaje y para todo el grupo. */
const L = k => game.i18n.localize(k);

/** attr: "name" en un formulario, "data-try" en la lista de escondidos. */
export function triesFields({ on, person, party }, attr = "data-try") {
  const num = (key, value) => `<label class="afti-row"><span>${L(`AFTI.BHIDE.Tries.${key}`)}</span><input type="number" ${attr}="${key}" value="${value || ""}" min="0" max="99" placeholder="∞" ${on ? "" : "disabled"}></label>`;
  return `<div class="afti-bhide-tries"><label class="afti-row"><input type="checkbox" ${attr}="limit" ${on ? "checked" : ""}> <strong>${L("AFTI.BHIDE.Tries.limit")}</strong></label>
    ${num("person", person)}${num("party", party)}</div>`;
}

/** En un formulario, la casilla activa los números. */
export function bindTries(root) {
  const box = root.querySelector("[name=limit]");
  box?.addEventListener("change", () => root.querySelectorAll("[name=person], [name=party]").forEach(i => { i.disabled = !box.checked; }));
}

export function readTries(form) {
  const { limit, person, party } = form.elements;
  return { on: limit.checked, person: Number(person.value) || 0, party: Number(party.value) || 0 };
}
