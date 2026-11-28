// The calendar page: the next seven days side by side, starting today.
import { addDays, dayFromIso, eventSpan, sortEvents } from "../../../js/events.js";
import { esc, today } from "../../../js/ui.js";
import { eventState, nowMinutes, trail } from "../common.js";

const DAYS = 7;
// Events that fit in a column before "+n more".
const PER_DAY = 7;

export const name = "calendar";
export const watches = new Set(["event", "minute"]);

export function render(ctx, el) {
  const day = today();
  const minutes = nowMinutes();
  const days = Array.from({ length: DAYS }, (_, offset) => addDays(day, offset));
  const events = sortEvents(ctx.data.events().filter((event) => event.day >= day && event.day <= days[DAYS - 1]));
  const columns = days.map((date) => {
    const list = events.filter((event) => event.day === date);
    const shown = list.slice(0, PER_DAY);
    const when = dayFromIso(date);
    const weekday = date === day ? "today" : when.toLocaleString("en-GB", { weekday: "short" }).toLowerCase();
    return `
      <div class="column${date === day ? " today" : ""}">
        <div class="column-head"><span class="weekday">${esc(weekday)}</span> <span class="date">${esc(when.getDate())}</span></div>
        ${shown.length ? `<ul>${shown.map((event) => `
          <li class="${eventState(event, day, minutes)}">
            <span class="span">${esc(eventSpan(event))}</span>
            <span class="text">${esc(event.title)}</span>
          </li>`).join("")}</ul>` : `<p class="none">-</p>`}
        ${list.length > shown.length ? `<p class="more">+${list.length - shown.length} more</p>` : ""}
      </div>`;
  }).join("");
  const month = dayFromIso(day).toLocaleString("en-GB", { month: "long", year: "numeric" }).toLowerCase();
  el.innerHTML = `
    ${trail(["calendar"])}
    <p class="summary">${esc(month)}</p>
    <div class="week-grid">${columns}</div>`;
}
