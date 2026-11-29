// The morning view: the first time d4sh is turned on (or woken) between 5am
// and noon, a "good morning" screen comes first: the weather and any rain,
// today's plans, what's left to do and the top headlines. A tap goes home.
// It shows once a day; main.js decides when, this draws it.
import { sortEvents } from "../../js/events.js";
import { esc, longDate, today } from "../../js/ui.js";
import { leftLine } from "./calm.js";
import { marketsHtml, wallNote } from "./common.js";
import { rainText } from "./weather.js";

const SHOWN_KEY = "d4sh.morning";
const FIRST_HOUR = 5;
const LAST_HOUR = 12;
// Headlines from these news sections, one each.
const NEWS_SECTIONS = ["tech", "business"];
const EVENTS = 3;

export function isMorning(now = new Date()) {
  return now.getHours() >= FIRST_HOUR && now.getHours() < LAST_HOUR;
}

export function shownToday() {
  return localStorage.getItem(SHOWN_KEY) === today();
}

export function markShown() {
  localStorage.setItem(SHOWN_KEY, today());
}

function weatherLines(ctx) {
  const weather = ctx.weather.data;
  if (!weather) return "";
  const rain = rainText(weather);
  return `
    <div class="morning-weather">${esc(weather.temperature)}° and ${esc(weather.description)} <span class="muted">· hi ${esc(weather.high)} · lo ${esc(weather.low)}</span></div>
    <div class="${rain ? "rain" : "muted"}">${esc(rain ?? "no rain today")}</div>`;
}

function eventLines(ctx) {
  const events = sortEvents(ctx.data.events().filter((event) => event.day === today()));
  if (!events.length) return `<li class="muted">nothing on today</li>`;
  const shown = events.slice(0, EVENTS).map((event) => `
    <li><span class="when">${esc(event.start ?? "all day")}</span>${esc(event.title)}</li>`).join("");
  const more = events.length - EVENTS;
  return shown + (more > 0 ? `<li class="muted">+${more} more</li>` : "");
}

function newsLines(ctx) {
  const sections = ctx.news.data?.sections ?? [];
  return NEWS_SECTIONS.map((name) => {
    const story = sections.find((section) => section.name === name)?.items[0];
    return story ? `<li><span class="label">${esc(name)}</span>${esc(story.title)}</li>` : "";
  }).join("");
}

export function renderMorning(ctx, el) {
  const name = ctx.data.displayName().split(/\s+/)[0]?.toLowerCase();
  const news = newsLines(ctx);
  el.innerHTML = `
    <div class="morning-main">
      <h1>good morning${name ? `, ${esc(name)}` : ""}</h1>
      <div class="morning-date">${esc(longDate())}</div>
      ${weatherLines(ctx)}
      <div class="muted morning-left">${esc(leftLine(ctx))}</div>
      ${wallNote(ctx) ? `<div class="note">✎ ${esc(wallNote(ctx).text)}</div>` : ""}
    </div>
    <div class="morning-side">
      <span class="label">today</span>
      <ul class="morning-events">${eventLines(ctx)}</ul>
      ${news ? `<span class="label">headlines</span><ul class="morning-news">${news}</ul>` : ""}
      ${ctx.news.data?.markets?.length ? `<span class="label">markets</span>${marketsHtml(ctx.news.data.markets, "markets morning-markets")}` : ""}
    </div>
    <p class="morning-hint">tap to start</p>`;
}
