// Page 1: everything at a glance. The time and weather, what's playing,
// what's left today and the first to-dos.
import { addDays, eventSpan, sortEvents } from "../../../js/events.js";
import { esc, longDate, today } from "../../../js/ui.js";
import { clockHtml, eventState, meterHtml, nowMinutes, openTasks, paintArt, taskRow } from "../common.js";
import { TRAINS, trainsReady, trainTime } from "../trains.js";
import { rainText } from "../weather.js";
import { cityForm } from "./weather.js";

const ART_SIZE = 220;
const METER_CELLS = 11;
// Rows that fit in each bottom tile.
const ROWS = 4;

export const name = "home";
export const watches = new Set(["task", "event", "setting", "music", "weather", "minute", "trains"]);

function weatherHtml(ctx) {
  const { data: weather, error, editing } = ctx.weather;
  if (editing || !ctx.place()) return cityForm(ctx);
  if (!weather) return `<p class="muted">${esc(error || "getting the weather...")}</p>`;
  return `
    <pre aria-hidden="true">${esc(weather.icon.join("\n"))}</pre>
    <div>
      <div class="temp">${esc(weather.temperature)}°</div>
      <div class="what">${esc(weather.description)}</div>
      ${rainText(weather) ? `<div class="rain">${esc(rainText(weather))}</div>` : ""}
      <div class="more">feels ${esc(weather.feelsLike)}° · hi ${esc(weather.high)} · lo ${esc(weather.low)}</div>
      <div class="more"><button type="button" class="link" data-action="city-edit">${esc(weather.location)}</button></div>
    </div>`;
}

export function musicHtml(ctx, { cells, big = false } = {}) {
  const { song, error } = ctx.music;
  if (!ctx.spotify.connected) {
    return `
      <div class="empty">
        <pre aria-hidden="true">   .-.\n  (   )\n   '-'~</pre>
        <p>${esc(error || "spotify isn't connected")}</p>
        <button type="button" data-action="spotify-connect">connect spotify</button>
      </div>`;
  }
  if (!song) {
    const { devices, starting, pending } = ctx.music;
    const hint = starting ? `starting on ${starting.name}...`
      : pending ? (devices.length ? `play ${pending.name} on:` : "no devices on spotify right now")
      : devices.length ? "play on:" : "play something on spotify";
    const buttons = starting ? "" : devices.map((device) => `<button type="button" data-action="spotify-play-on" data-device="${esc(device.id)}">${esc(device.name)}</button>`).join("");
    const cancel = pending ? `<button type="button" class="cancel" data-action="spotify-pick-cancel">cancel</button>` : "";
    return `
      <canvas class="art" aria-hidden="true"></canvas>
      <div class="info">
        <span class="label">now playing</span>
        <div class="title muted">nothing playing</div>
        <div class="device ${error ? "error" : ""}">${esc(error || hint)}</div>
        ${big && !pending && !starting ? playlistsHtml(ctx) : ""}
        ${buttons || cancel ? `<div class="play-on">${buttons}${cancel}</div>` : ""}
      </div>`;
  }
  const { picking, starting } = ctx.music;
  const where = starting ? `moving to ${starting.name}...` : song.device ? `on ${song.device}` : "";
  const canSwitch = !error && !starting && !picking;
  return `
    <canvas class="art" aria-hidden="true"></canvas>
    <div class="info">
      <span class="label">${song.playing ? "now playing" : "paused"}</span>
      <div class="title">${esc(song.title)}</div>
      <div class="artist">${esc(song.artist)}</div>
      <div class="device-row">
        <div class="device ${error ? "error" : ""}">${esc(error || where)}</div>
        ${canSwitch ? `<button type="button" class="link switch" data-action="spotify-pick">switch</button>` : ""}
      </div>
      ${big && !picking ? playlistsHtml(ctx) : ""}
      <div class="meter" data-cells="${cells}">${meterHtml(ctx.music.progress(), song.durationMs, cells)}</div>
      ${big ? volumeHtml(song) : ""}
      ${big && !picking ? sleepHtml(ctx) : ""}
      ${picking ? pickerHtml(ctx.music.devices) : `
      <div class="controls">
        <button type="button" data-action="spotify-previous" aria-label="previous">|&lt;&lt;</button>
        <button type="button" data-action="spotify-toggle" aria-label="${song.playing ? "pause" : "play"}">${song.playing ? "||" : "&gt;"}</button>
        <button type="button" data-action="spotify-next" aria-label="next">&gt;&gt;|</button>
      </div>`}
    </div>`;
}

// In place of the controls while choosing where to move the music:
// every other device, and a way back.
function pickerHtml(devices) {
  const others = devices.filter((device) => !device.active);
  const buttons = others.map((device) => `<button type="button" data-action="spotify-play-on" data-device="${esc(device.id)}">${esc(device.name)}</button>`).join("");
  return `
      <div class="play-on picker">
        ${buttons || `<span class="none">no other devices on spotify right now</span>`}
        <button type="button" class="cancel" data-action="spotify-pick-cancel">cancel</button>
      </div>`;
}

// Quick-start playlists (music page): the first few from the library, in
// one row (long names are cut short).
const PLAYLISTS_SHOWN = 4;
function playlistsHtml(ctx) {
  if (!ctx.spotify.canSeePlaylists) {
    return `<div class="playlists"><button type="button" class="link" data-action="spotify-connect">reconnect spotify to see your playlists</button></div>`;
  }
  const shown = ctx.music.playlists.slice(0, PLAYLISTS_SHOWN);
  if (!shown.length) return "";
  return `<div class="playlists" data-noswipe>${shown.map((playlist) => `<button type="button" class="chip" data-action="spotify-playlist" data-uri="${esc(playlist.uri)}">${esc(playlist.name)}</button>`).join("")}</div>`;
}

// The sleep timer (music page): pause Spotify after a while.
const SLEEP_CHOICES = [15, 30, 60];
export function sleepLeft(ctx) {
  const left = Math.max(0, Math.ceil((ctx.music.sleepAt - Date.now()) / 60000));
  return `stops in ${left} min`;
}
function sleepHtml(ctx) {
  if (ctx.music.sleepAt) {
    return `<div class="sleep" data-noswipe><span class="muted">sleep</span><span class="left">${esc(sleepLeft(ctx))}</span><button type="button" class="link" data-action="sleep-set" data-value="0">cancel</button></div>`;
  }
  return `<div class="sleep" data-noswipe><span class="muted">sleep</span>${SLEEP_CHOICES.map((minutes) => `<button type="button" class="chip" data-action="sleep-set" data-value="${minutes}">${minutes}m</button>`).join("")}</div>`;
}

// Ten cells; tapping one sets the volume to it.
const VOLUME_CELLS = 10;
function volumeHtml(song) {
  if (song.volume === null || song.volume === undefined) return "";
  const filled = Math.round((song.volume / 100) * VOLUME_CELLS);
  const cells = Array.from({ length: VOLUME_CELLS }, (_, index) => {
    const on = index < filled;
    return `<button type="button" class="cell${on ? " on" : ""}" data-action="spotify-volume" data-value="${(index + 1) * 10}" aria-label="volume ${(index + 1) * 10}">${on ? "█" : "░"}</button>`;
  }).join("");
  return `<div class="volume" data-noswipe><span class="muted">vol</span><span class="cells">${cells}</span><span class="muted">${esc(song.volume)}</span></div>`;
}

function eventsHtml(ctx) {
  const day = today();
  const tomorrow = addDays(day, 1);
  const minutes = nowMinutes();
  const events = sortEvents(ctx.data.events().filter((event) => event.day === day || event.day === tomorrow));
  const todays = events.filter((event) => event.day === day && eventState(event, day, minutes) !== "past");
  const tomorrows = events.filter((event) => event.day === tomorrow);
  const rows = [
    ...todays.map((event) => ({ event, span: eventSpan(event), state: eventState(event, day, minutes) })),
    ...tomorrows.map((event) => ({ event, span: `tmrw ${event.start ?? "all day"}`, state: "" })),
  ];
  const shown = rows.slice(0, todays.length ? ROWS : ROWS - 1);
  const hidden = rows.length - shown.length;
  return `
    <span class="label">today</span>
    ${todays.length ? "" : `<p class="none">nothing else on today</p>`}
    <ul>${shown.map(({ event, span, state }) => `
      <li class="${state}"><span class="span">${esc(span)}</span><span class="text">${esc(event.title)}</span></li>`).join("")}
    </ul>
    ${hidden > 0 ? `<p class="more">+${hidden} more</p>` : ""}`;
}

// Weekday mornings only (trains.js): the next few trains, red if cancelled,
// with the expected time when it's running late.
function trainsHtml(ctx) {
  const { data, error } = ctx.trains;
  const trains = data?.trains ?? [];
  const rows = trains.map((train) => {
    const late = /^\d\d:\d\d$/.test(train.expected) && train.expected !== train.time;
    return `
      <li class="${train.cancelled ? "cancelled" : ""}">
        <span class="span">${esc(train.time)}${late ? ` <em>${esc(train.expected)}</em>` : ""}</span>
        <span class="text">${esc(train.destination)}</span>
      </li>`;
  }).join("");
  const empty = error || (data ? "no trains soon" : "getting the trains...");
  return `
    <span class="label">${esc(TRAINS.label)}</span>
    ${trains.length ? `<ul>${rows}</ul>` : `<p class="none">${esc(empty)}</p>`}`;
}

function tasksHtml(ctx) {
  const left = openTasks(ctx);
  const shown = left.slice(0, ROWS);
  return `
    <span class="label">to do · ${left.length} left</span>
    ${left.length ? "" : `<p class="none">all done ~</p>`}
    <ul>${shown.map(taskRow).join("")}</ul>
    ${left.length > shown.length ? `<p class="more">+${left.length - shown.length} more</p>` : ""}`;
}

export function render(ctx, el) {
  const trains = trainTime() && trainsReady();
  el.innerHTML = `
    <div class="top">
      <section class="tile clock" aria-label="time and weather">
        <div class="time">${clockHtml()}</div>
        <div class="date">${esc(longDate())}</div>
        <div class="weather">${weatherHtml(ctx)}</div>
      </section>
      <section class="tile music" aria-label="now playing">${musicHtml(ctx, { cells: METER_CELLS })}</section>
    </div>
    <div class="bottom${trains ? " commute" : ""}">
      <section class="tile events" aria-label="calendar">${eventsHtml(ctx)}</section>
      ${trains ? `<section class="tile trains" aria-label="trains">${trainsHtml(ctx)}</section>` : ""}
      <section class="tile tasks" aria-label="to-dos">${tasksHtml(ctx)}</section>
    </div>`;
  const canvas = el.querySelector("canvas.art");
  if (canvas) paintArt(ctx, canvas, ART_SIZE);
}

export function tick(ctx, el) {
  const time = el.querySelector(".time");
  if (time) time.innerHTML = clockHtml();
  tickMeter(ctx, el);
}

export function tickMeter(ctx, el) {
  const meter = el.querySelector(".meter");
  if (meter && ctx.music.song) meter.innerHTML = meterHtml(ctx.music.progress(), ctx.music.song.durationMs, Number(meter.dataset.cells));
}
