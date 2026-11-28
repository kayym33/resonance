// The habits page: today's ticks and streaks, and this week (Monday to
// Sunday) where past days can be ticked after the fact. The data and the
// streak maths follow resonance/habits.py: {name, created_at, done: [days]}.
import { addDays, dayFromIso } from "../../../js/events.js";
import { esc, today } from "../../../js/ui.js";
import { trail } from "../common.js";

const DONE_MESSAGE_SETTING = "habits_done_message";
const DEFAULT_DONE_MESSAGE = "all done today";

export const name = "habits";
export const watches = new Set(["habit", "setting", "minute"]);

export function habits(ctx) {
  return ctx.store.items("habit")
    .map(([id, data]) => ({
      id,
      name: String(data.name ?? ""),
      created_at: String(data.created_at ?? ""),
      done: new Set((Array.isArray(data.done) ? data.done : []).map(String).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))),
    }))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
}

// Days in a row up to today. Today not being done yet doesn't break the
// streak; it counts from yesterday until the day is over.
export function streak(done, day) {
  let cursor = done.has(day) ? day : addDays(day, -1);
  let count = 0;
  while (done.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function bestStreak(done) {
  let best = 0;
  let run = 0;
  let previous = null;
  for (const day of [...done].sort()) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

// Monday to Sunday of the week `day` is in.
export function weekDays(day) {
  const weekday = (dayFromIso(day).getDay() + 6) % 7;
  const monday = addDays(day, -weekday);
  return Array.from({ length: 7 }, (_, offset) => addDays(monday, offset));
}

function toggle(ctx, id, day) {
  const habit = habits(ctx).find((candidate) => candidate.id === id);
  if (!habit || day > today()) return;
  if (habit.done.has(day)) habit.done.delete(day);
  else habit.done.add(day);
  ctx.store.put("habit", habit.id, { name: habit.name, created_at: habit.created_at, done: [...habit.done].sort() });
}

export function render(ctx, el) {
  const day = today();
  const list = habits(ctx);
  const week = weekDays(day);
  const doneToday = list.filter((habit) => habit.done.has(day)).length;
  const message = String(ctx.data.setting(DONE_MESSAGE_SETTING) ?? "").trim() || DEFAULT_DONE_MESSAGE;
  const summary = !list.length ? ""
    : doneToday === list.length ? `<p class="summary accent">${esc(message)} ~</p>`
      : `<p class="summary"><strong>${esc(doneToday)}</strong> of ${esc(list.length)} done today</p>`;
  const head = week.map((date) => {
    const label = dayFromIso(date).toLocaleString("en-GB", { weekday: "short" }).toLowerCase().slice(0, 2);
    return `<span class="day${date === day ? " today" : ""}">${esc(label)}</span>`;
  }).join("");
  const rows = list.map((habit) => {
    const ticked = habit.done.has(day);
    const cells = week.map((date) => {
      const future = date > day;
      const on = habit.done.has(date);
      return `<button type="button" class="cell${on ? " on" : ""}${date === day ? " today" : ""}"${future ? " disabled" : ""}
        data-action="habit-toggle" data-id="${esc(habit.id)}" data-day="${date}" aria-label="${esc(habit.name)} ${date}">${future ? "·" : on ? "■" : "□"}</button>`;
    }).join("");
    const current = streak(habit.done, day);
    const best = bestStreak(habit.done);
    return `
      <li class="habit${ticked ? " ticked" : ""}">
        <button type="button" class="tick" data-action="habit-toggle" data-id="${esc(habit.id)}" data-day="${day}">
          <span class="box">${ticked ? "[x]" : "[ ]"}</span><span class="text">${esc(habit.name)}</span>
        </button>
        <span class="streak">${current ? `${esc(current)} day${current === 1 ? "" : "s"}` : "-"}<span class="muted"> · best ${esc(best)}</span></span>
        <span class="week">${cells}</span>
      </li>`;
  }).join("");
  el.innerHTML = `
    ${trail(["habits"])}
    ${summary}
    ${list.length
      ? `<div class="habit-head"><span></span><span class="label">streak</span><span class="week">${head}</span></div>
         <ul class="habit-list scroll">${rows}</ul>`
      : `<p class="none big-none">no habits yet ~ add them in the desktop's habits app</p>`}`;
}

export const actions = {
  "habit-toggle": (ctx, target) => toggle(ctx, target.dataset.id, target.dataset.day),
};
