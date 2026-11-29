// Calm mode: after a while untouched, the screen shows just the time and
// three quiet lines (what's on, what's playing, what's left), with no noise
// or boxes. main.js decides when; this draws it.
import { addDays, sortEvents } from "../../js/events.js";
import { esc, today } from "../../js/ui.js";
import { eventState, nowMinutes, openTasks, pad, wallNote } from "./common.js";
import { habits } from "./pages/habits.js";

function nextEvent(ctx) {
  const day = today();
  const minutes = nowMinutes();
  const events = sortEvents(ctx.data.events().filter((event) => event.day === day || event.day === addDays(day, 1)));
  const now = events.find((event) => eventState(event, day, minutes) === "now");
  if (now) return `<span class="dot">●</span> ${esc(now.title)}${now.end ? ` until ${esc(now.end)}` : " now"}`;
  const later = events.find((event) => event.day === day && event.start && eventState(event, day, minutes) === "");
  if (later) return `${esc(later.title)} at ${esc(later.start)}`;
  const tomorrow = events.find((event) => event.day !== day);
  if (tomorrow) return `nothing else today · ${esc(tomorrow.title)} tomorrow${tomorrow.start ? ` at ${esc(tomorrow.start)}` : ""}`;
  return "nothing else today";
}

function dayLine(ctx, now) {
  const weekday = now.toLocaleString("en-GB", { weekday: "long" }).toLowerCase();
  const weather = ctx.weather.data;
  return weather ? `${weekday} · ${weather.temperature}° and ${weather.description}` : weekday;
}

export function leftLine(ctx) {
  const left = openTasks(ctx).length;
  const list = habits(ctx);
  const parts = [left ? `${left} thing${left === 1 ? "" : "s"} to do` : "nothing to do"];
  if (list.length) parts.push(`${list.filter((habit) => habit.done.has(today())).length} of ${list.length} habits`);
  return parts.join(" · ");
}

export function renderCalm(ctx, el) {
  const now = new Date();
  const song = ctx.music.song;
  const note = wallNote(ctx);
  el.innerHTML = `
    <div class="calm-inner">
      <div class="calm-time">${pad(now.getHours())}<span class="colon">:</span>${pad(now.getMinutes())}</div>
      <div class="calm-day">${esc(dayLine(ctx, now))}</div>
      <div class="calm-lines">
        ${note ? `<div class="note">✎ ${esc(note.text)}</div>` : ""}
        <div>${nextEvent(ctx)}</div>
        ${song?.playing ? `<div class="muted">♪ ${esc(song.title)}${song.artist ? ` — ${esc(song.artist)}` : ""}</div>` : ""}
        <div class="muted">${esc(leftLine(ctx))}</div>
      </div>
    </div>`;
}
