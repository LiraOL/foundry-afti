/** Fecha y hora: día, mes, año y hora del calendario del mundo. */
const { DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const months = () => game.time.calendar.months?.values ?? [];
/**
 * ¿Es bisiesto? Se mira en el calendario ya convertido y no con `isLeapYear`: en Foundry 14 las dos cuentas no coinciden
 * (la conversión adelanta un año los bisiestos), y la que se ve en pantalla es la de la conversión.
 */
const isLeap = year => {
  const cal = game.time.calendar;
  return !!cal.timeToComponents(cal.componentsToTime({ year, day: Math.floor(cal.days.daysPerYear / 2) })).leapYear;
};
/** Días de ese mes (cuenta los bisiestos). Sin meses en el calendario, los del año. */
export function daysIn(year, month) {
  const m = months()[month], d = game.time.calendar.days;
  if (!m) return isLeap(year) ? d.daysPerLeapYear : d.daysPerYear;
  return isLeap(year) ? m.leapDays ?? m.days : m.days;
}

/** Tiempo del mundo de una fecha. El año es el que se ve (con el año cero del calendario) y el día empieza en 1. */
export function dateToTime({ year, month = 0, day = 1, hour = 0, minute = 0, second = 0 }) {
  const cal = game.time.calendar;
  const y = year - (cal.years?.yearZero ?? 0);
  let dayOfYear = Math.clamp(day, 1, daysIn(y, month)) - 1;
  for (let m = 0; m < month; m++) dayOfYear += daysIn(y, m);
  let time = cal.componentsToTime({ year: y, day: dayOfYear, hour, minute, second });
  // Ajuste del día que falta o sobra cerca de los bisiestos (ver isLeap).
  const { secondsPerMinute, minutesPerHour, hoursPerDay } = cal.days;
  for (let i = 0; i < 10; i++) {
    const c = cal.timeToComponents(time);
    const off = c.year === y ? dayOfYear - c.day : Math.sign(y - c.year);
    if (!off) break;
    time += off * secondsPerMinute * minutesPerHour * hoursPerDay;
  }
  return time;
}

/** «3 días y 4 h», «20 min»… */
export function spanText(seconds) {
  const { secondsPerMinute: spm, minutesPerHour: mph, hoursPerDay: hpd } = game.time.calendar.days;
  let min = Math.round(Math.abs(seconds) / spm);
  const days = Math.floor(min / (mph * hpd)); min -= days * mph * hpd;
  const h = Math.floor(min / mph); min -= h * mph;
  return [
    days ? L(days === 1 ? "AFTI.WCLOCK.Span.day" : "AFTI.WCLOCK.Span.days", { n: days }) : "", h ? `${h} h` : "", min && !days ? `${min} min` : ""
  ].filter(Boolean).join(" ") || "0 min";
}

export async function dateDialog() {
  if (!game.user.isGM) return;
  const api = AFTI.wclock, esc = AFTI.core.utils.escape;
  const n = api.now();
  const list = months();
  const read = form => {
    const t = AFTI.core.time.parse(form.elements.time.value);
    const year = Number(form.elements.year.value), month = Number(form.elements.month?.value ?? 0), day = Number(form.elements.day.value);
    if (t === null || !Number.isInteger(year) || !Number.isInteger(day) || day < 1) return null;
    return dateToTime({ year, month, day, hour: Math.floor(t / 60), minute: t % 60 });
  };
  const time = await DialogV2.prompt({
    window: { title: "AFTI.WCLOCK.GoTo", icon: "fa-solid fa-calendar-day" }, classes: ["afti-app", "afti-wclock-dateapp"],
    rejectClose: false, position: { width: 440 },
    content: `<div class="afti-wclock-dateform">
        <label><span>${L("AFTI.WCLOCK.Date.Day")}</span><input type="number" name="day" min="1" max="${daysIn(n.year, n.month ?? 0)}" step="1" value="${list.length ? n.day : n.dayOfYear + 1}"></label>
        ${list.length ? `<label class="wide"><span>${L("AFTI.WCLOCK.Date.Month")}</span><select name="month">${list.map((m, i) => `<option value="${i}" ${i === n.month ? "selected" : ""}>${esc(L(m.name))}</option>`).join("")}</select></label>` : ""}
        <label><span>${L("AFTI.WCLOCK.Date.Year")}</span><input type="number" name="year" step="1" value="${n.displayYear}"></label>
        <label><span>${L("AFTI.WCLOCK.Date.Time")}</span><input type="text" name="time" inputmode="numeric" placeholder="19:30" value="${api.timeText(n)}" autofocus></label>
      </div>
      <div class="afti-row">
        <button type="button" class="afti-btn small" data-day="-1"><i class="fa-solid fa-angle-left"></i> ${L("AFTI.WCLOCK.Date.Prev")}</button>
        <button type="button" class="afti-btn small" data-day="1">${L("AFTI.WCLOCK.Date.Next")} <i class="fa-solid fa-angle-right"></i></button>
      </div>
      <p class="afti-wclock-preview"></p>`,
    ok: { label: L("AFTI.WCLOCK.Date.Set"), icon: "fa-solid fa-check", callback: (ev, button) => read(button.form) },
    render: (ev, dialog) => {
      const root = dialog.element, form = root.querySelector("form"), el = form.elements;
      const out = root.querySelector(".afti-wclock-preview"), ok = root.querySelector("button[data-action=ok]");
      const show = () => {
        const year = Number(el.year.value) - (game.time.calendar.years?.yearZero ?? 0);
        const max = daysIn(Number.isFinite(year) ? year : n.year, Number(el.month?.value ?? 0));
        el.day.max = max;
        if (Number(el.day.value) > max) el.day.value = max;
        const t = read(form);
        if (ok) ok.disabled = t === null;
        out.classList.toggle("bad", t === null);
        if (t === null) { out.textContent = L("AFTI.WCLOCK.BadTime"); return; }
        const d = api.now(t), cur = api.now(), diff = t - cur.worldTime + cur.second;
        out.classList.toggle("back", diff < 0);
        out.textContent = `${api.dateText(d)}, ${api.timeText(d)} · ${diff === 0 ? L("AFTI.WCLOCK.Date.Now") : L(diff > 0 ? "AFTI.WCLOCK.Date.Forward" : "AFTI.WCLOCK.Date.Back", { span: spanText(diff) })}`;
      };
      for (const b of root.querySelectorAll("[data-day]")) b.addEventListener("click", () => {
        const t = read(form);
        if (t === null) return;
        const d = api.now(t + Number(b.dataset.day) * api.hours(game.time.calendar.days.hoursPerDay));
        if (el.month) { el.month.value = String(d.month); el.day.max = daysIn(d.year, d.month); }
        el.day.value = list.length ? d.day : d.dayOfYear + 1;
        el.year.value = d.displayYear;
        show();
      });
      for (const i of root.querySelectorAll("input, select")) i.addEventListener("input", show);
      show();
    }
  });
  const cur = api.now();
  if (typeof time !== "number" || time === cur.worldTime - cur.second) return;      // la misma hora
  return api.advance(time - cur.worldTime);
}
