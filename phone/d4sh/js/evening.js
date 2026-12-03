// Welcome home: the evening's greeting, like the morning view. The first
// time d4sh is turned on (or woken) on a weekday from 5pm to midnight, it
// comes first: tonight's weather, what's left to do, and what's on tonight
// and tomorrow. A tap goes home. It shows once a day; main.js decides when
// (with the morning view), this draws it, in the morning view's layout.
import { addDays, sortEvents } from "../../js/events.js";
import { esc, longDate, today } from "../../js/ui.js";
import { leftLine } from "./calm.js";
import { eventState, nowMinutes } from "./common.js";
import { rainText } from "./weather.js";

// Monday to Friday, 17:00 until midnight.
const DAYS = new Set([1, 2, 3, 4, 5]);
const FIRST_HOUR = 17;
// Tomorrow's events to list.
const TOMORROW = 3;

export function isEvening(now = new Date()) {
  return DAYS.has(now.getDay()) && now.getHours() >= FIRST_HOUR;
}

function weatherLines(ctx) {
  const weather = ctx.weather.data;
  if (!weather) return "";
  // The coldest of the next hours (the forecast keeps about 12).
  const temperatures = (weather.hours ?? []).map((hour) => hour.temperature);
  const low = temperatures.length ? ` <span class="muted">· down to ${esc(Math.min(...temperatures))}° tonight</span>` : "";
  // rainText covers the rest of today, which is tonight by now.
  const rain = rainText(weather)?.replace("all day", "all evening");
  return `
    <div class="morning-weather">${esc(weather.temperature)}° and ${esc(weather.description)}${low}</div>
    <div class="${rain ? "rain" : "muted"}">${esc(rain ?? "dry tonight")}</div>`;
}

// Today's timed events that haven't finished, then tomorrow's first few.
function eventLists(ctx) {
  const day = today();
  const minutes = nowMinutes();
  const tomorrowDay = addDays(day, 1);
  const events = sortEvents(ctx.data.events());
  const tonight = events.filter((event) => event.day === day && event.start && eventState(event, day, minutes) !== "past");
  const tomorrow = events.filter((event) => event.day === tomorrowDay);
  const line = (when, title) => `<li><span class="when">${esc(when)}</span>${esc(title)}</li>`;
  const tonightHtml = tonight.length
    ? tonight.map((event) => line(eventState(event, day, minutes) === "now" ? "now" : event.start, event.title)).join("")
    : `<li class="muted">nothing on tonight</li>`;
  const more = tomorrow.length - TOMORROW;
  const tomorrowHtml = tomorrow.length
    ? tomorrow.slice(0, TOMORROW).map((event) => line(event.start ?? "all day", event.title)).join("")
      + (more > 0 ? `<li class="muted">+${more} more</li>` : "")
    : `<li class="muted">nothing on tomorrow</li>`;
  return { tonightHtml, tomorrowHtml };
}

export function renderEvening(ctx, el) {
  const name = ctx.data.displayName().split(/\s+/)[0]?.toLowerCase();
  const { tonightHtml, tomorrowHtml } = eventLists(ctx);
  el.innerHTML = `
    <div class="morning-main">
      <h1>welcome home${name ? `, ${esc(name)}` : ""}</h1>
      <div class="morning-date">${esc(longDate())}</div>
      ${weatherLines(ctx)}
      <div class="muted morning-left">${esc(leftLine(ctx))}</div>
    </div>
    <div class="morning-side">
      <span class="label">tonight</span>
      <ul class="morning-events">${tonightHtml}</ul>
      <span class="label">tomorrow</span>
      <ul class="morning-events">${tomorrowHtml}</ul>
    </div>
    <p class="morning-hint">tap to start</p>`;
}
