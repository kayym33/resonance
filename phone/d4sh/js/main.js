// d4sh: t1ld3 on a desk screen. Full-screen pages, named in a tab bar
// along the bottom (or swiped between): home, music, weather, to-do,
// habits, calendar and the cookbook, in the order chosen in settings.
// Left alone for a while it goes calm (calm.js); a tap wakes it to the
// page it was on.
// It shares the phone app's sign-in and synced records (same site, same
// localStorage), so signing in on either signs in both.
import { applyAccent, SPECK_SHARE } from "../../js/accent.js";
import { Cloud } from "../../js/cloud.js";
import { Data } from "../../js/data.js";
import { Store, SyncEngine } from "../../js/store.js";
import { Timers } from "../../js/timers.js";
import { esc } from "../../js/ui.js";
import { renderCalm } from "./calm.js";
import { isEvening, renderEvening } from "./evening.js";
import { isMorning, renderMorning } from "./morning.js";
import { Stars } from "./stars.js";
import { fetchTrains, notSetUp, setTrainsReady, trainTime } from "./trains.js";
import { greetedToday, markGreeted, specksFor, themeColors, tickTask, WALL_NOTE, wallNote } from "./common.js";
import { HOME, loadLayout, saveLayout } from "./layout.js";
import { Music } from "./music.js";
import * as calendar from "./pages/calendar.js";
import * as cookbook from "./pages/cookbook.js";
import * as habits from "./pages/habits.js";
import * as music from "./pages/music.js";
import * as news from "./pages/news.js";
import * as overview from "./pages/overview.js";
import * as settings from "./pages/settings.js";
import * as todo from "./pages/todo.js";
import * as weatherPage from "./pages/weather.js";
import { pretend, Spotify } from "./spotify.js";
import { getWeather, searchCity } from "./weather.js";

// Every page in its default order; settings always comes last.
const ALL_PAGES = [overview, music, weatherPage, news, todo, habits, calendar, cookbook];
const STAGE = [1024, 600];
const SYNC_INTERVAL_MS = 60 * 1000;
const WEATHER_INTERVAL_MS = 15 * 60 * 1000;
// The news changes once a morning; checking every half hour picks it up.
const NEWS_INTERVAL_MS = 30 * 60 * 1000;
const TRAINS_INTERVAL_MS = 60 * 1000;
// A swipe this far (stage pixels), or this fast (px/ms), turns the page.
const SWIPE_DISTANCE = 120;
const SWIPE_SPEED = 0.5;
const NOISE = " .:;'`~*+-,";
const NOISE_COLUMNS = 200;
// The device's own city, if set here; otherwise the desktop's synced one.
const CITY_KEY = "d4sh.city";

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;

const cloud = new Cloud();
const store = new Store();
const sync = new SyncEngine(store, cloud);
const data = new Data(store);
const spotify = new Spotify();

const ctx = {
  cloud, store, sync, data, spotify,
  music: new Music(spotify, () => calm),
  timers: new Timers(cloud),
  night: false,
  weather: { data: null, error: "", editing: false },
  news: { data: null, error: "" },
  trains: { data: null, error: "" },
  place() {
    try {
      const saved = JSON.parse(localStorage.getItem(CITY_KEY));
      if (saved) return saved;
    } catch {
      // Fall through to the synced one.
    }
    const synced = data.setting("weather_location");
    return synced && typeof synced === "object" && "latitude" in synced ? synced : null;
  },
  ownCity: () => localStorage.getItem(CITY_KEY) !== null,
  clearOwnCity() {
    localStorage.removeItem(CITY_KEY);
    ctx.weather = { data: null, error: "", editing: false };
    refreshWeather();
  },
  layout: loadLayout(ALL_PAGES.map((page) => page.name)),
  setLayout(layout) {
    const restyle = layout.style !== ctx.layout.style;
    ctx.layout = layout;
    saveLayout(layout);
    if (restyle) applyStyle();
    const name = pages[current]?.name;
    buildTrack();
    go(Math.max(0, pages.findIndex((page) => page.name === name)), false);
  },
  // Redraws every page that shows `kind` (a synced kind, or "music",
  // "weather", "minute", "timers", "layout"); with none, every page.
  render(kind) {
    pages.forEach((page, index) => {
      if (!kind || page.watches.has(kind)) renderPage(index);
    });
    if (calm && kind !== "timers") renderCalm(ctx, $(".calm-body"));
    if (greeting && kind !== "timers") greeting.render(ctx, $(".morning"));
    if (!kind || kind === "setting") renderWallNote();
  },
};

// The stage and its pages

const track = $(".track");
let current = 0;
// The pages on show, in tab order.
let pages = [];

function buildTrack() {
  const byName = new Map(ALL_PAGES.map((page) => [page.name, page]));
  pages = [
    ...ctx.layout.order.filter((name) => !ctx.layout.hidden.includes(name)).map((name) => byName.get(name)),
    settings,
  ];
  track.innerHTML = pages.map((page) => `<section class="page page-${page.name}" aria-label="${esc(page.name)}"></section>`).join("");
  pages.forEach((_, index) => renderPage(index));
}

function fitStage() {
  const scale = Math.min(innerWidth / STAGE[0], innerHeight / STAGE[1]);
  root.style.setProperty("--scale", String(scale));
  return scale;
}

function pageElement(index) {
  return track.children[index];
}

function renderPage(index) {
  const el = pageElement(index);
  // Don't wipe out something being typed.
  if (el.contains(document.activeElement) && document.activeElement.matches("input")) return;
  pages[index].render(ctx, el);
}

function moveTrack(offset = 0, animate = true) {
  track.style.transition = animate ? "transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none";
  track.style.transform = `translateX(${-current * STAGE[0] + offset}px)`;
}

function go(index, animate = true) {
  current = Math.max(0, Math.min(pages.length - 1, index));
  moveTrack(0, animate);
  renderTabs();
  pages.forEach((_, page) => pageElement(page).setAttribute("aria-hidden", String(page !== current)));
}

function goHome() {
  go(Math.max(0, pages.findIndex((page) => page.name === HOME)));
}

// The tab bar: every page on show by name, the current one lit.
// Then a button to go calm straight away (besides the timeout in settings).
function renderTabs() {
  $(".tabs").innerHTML = pages.map((page, index) => `
    <button type="button" class="tab${index === current ? " on" : ""}${page === settings ? " settings-tab" : ""}" data-action="go" data-index="${index}"${index === current ? ' aria-current="page"' : ""}>${esc(page.name)}</button>`).join("")
    + `<button type="button" class="calm-button" data-action="calm-now" aria-label="go calm now">calm</button>`;
}

// Calm: after the chosen while untouched (never while a page is busy,
// i.e. cooking or showing running timers), cover everything with calm.js's quiet view. The first
// touch only wakes it, back to the page it was on; it doesn't also tap
// whatever was under it.

let calm = false;
let lastActivity = Date.now();

const stars = new Stars($(".calm-stars"));

function goCalm() {
  if (greeting) return;
  calm = true;
  renderCalm(ctx, $(".calm-body"));
  $(".calm").hidden = false;
  stars.start(specksFor(ctx));
}

function wake() {
  calm = false;
  stars.stop();
  $(".calm").hidden = true;
  // It's polled less often while calm, so catch up.
  ctx.music.refresh();
  maybeGreet();
}

// The greetings: the morning view (morning.js, 5am to noon) and welcome
// home (evening.js, weekdays 5pm to midnight). Each comes first once a day,
// the first time the screen is turned on or woken in its hours, in the
// .morning overlay. A tap goes home; so does its hours ending.
const GREETINGS = [
  { name: "morning", when: isMorning, render: renderMorning },
  { name: "evening", when: isEvening, render: renderEvening },
];
let greeting = null;

function maybeGreet() {
  if (greeting || !cloud.signedIn) return;
  const due = GREETINGS.find((item) => item.when() && !greetedToday(item.name));
  if (!due) return;
  markGreeted(due.name);
  greeting = due;
  calm = false;
  stars.stop();
  $(".calm").hidden = true;
  const el = $(".morning");
  due.render(ctx, el);
  el.hidden = false;
}

function endGreeting() {
  greeting = null;
  $(".morning").hidden = true;
  goHome();
}

function activity(event) {
  lastActivity = Date.now();
  // A big note sits over calm and the greetings; its taps are its own.
  if (!calm && !greeting) return;
  if (event.target.closest?.(".note-big")) return;
  event.preventDefault();
  event.stopPropagation();
  if (greeting) endGreeting();
  else wake();
  // Swallow the click (or key) this touch would otherwise make.
  swallowClick = true;
  setTimeout(() => {
    swallowClick = false;
  }, 500);
}
document.addEventListener("pointerdown", activity, true);
document.addEventListener("keydown", activity, true);

// Swiping: a horizontal drag moves the pages with the finger (or mouse);
// vertical drags are left to scroll lists. Cooking mode keeps its swipes.

let drag = null;
let swallowClick = false;

function swipeStart(event) {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  if (event.target.closest("input, [data-noswipe]")) return;
  drag = { x: event.clientX, y: event.clientY, time: Date.now(), axis: null, scale: fitStage() };
}

function swipeMove(event) {
  if (!drag) return;
  const dx = (event.clientX - drag.x) / drag.scale;
  const dy = (event.clientY - drag.y) / drag.scale;
  if (!drag.axis && Math.hypot(dx, dy) > 10) drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
  if (drag.axis !== "x") return;
  drag.dx = dx;
  if (pages[current].keepsSwipes?.()) return;
  // Resist past the first and last pages.
  const edge = (current === 0 && dx > 0) || (current === pages.length - 1 && dx < 0);
  moveTrack(edge ? dx / 4 : dx, false);
}

function swipeEnd() {
  if (!drag) return;
  const { axis, dx = 0, time } = drag;
  drag = null;
  if (axis !== "x") return;
  swallowClick = true;
  setTimeout(() => {
    swallowClick = false;
  }, 0);
  const fast = Math.abs(dx) / Math.max(1, Date.now() - time) > SWIPE_SPEED;
  const turn = Math.abs(dx) > SWIPE_DISTANCE || (fast && Math.abs(dx) > 30) ? (dx < 0 ? 1 : -1) : 0;
  if (turn && pages[current].onSwipe?.(ctx, turn)) {
    moveTrack();
    return;
  }
  go(current + turn);
}

track.addEventListener("pointerdown", swipeStart);
window.addEventListener("pointermove", swipeMove);
window.addEventListener("pointerup", swipeEnd);
window.addEventListener("pointercancel", () => {
  drag = null;
  moveTrack();
});
// A drag ends in a click on whatever it started on; that isn't a tap.
document.addEventListener("click", (event) => {
  if (swallowClick) {
    event.stopPropagation();
    event.preventDefault();
  }
}, true);

document.addEventListener("keydown", (event) => {
  if (swallowClick || event.target.matches?.("input")) return;
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    const turn = event.key === "ArrowRight" ? 1 : -1;
    if (!pages[current].onSwipe?.(ctx, turn)) go(current + turn);
  }
});

// Theme: the synced choice, and in auto, night between sunset and sunrise
// (from the weather; 7pm to 7am until it arrives), like the desktop.

function isNight() {
  const theme = data.setting("theme");
  if (theme === "day" || theme === "night") return theme === "night";
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const sunrise = ctx.weather.data?.sunrise?.slice(11, 16) || "07:00";
  const sunset = ctx.weather.data?.sunset?.slice(11, 16) || "19:00";
  return clock < sunrise || clock >= sunset;
}

function applyTheme(force = false) {
  const night = isNight();
  if (!force && night === ctx.night) return;
  ctx.night = night;
  root.dataset.theme = night ? "night" : "day";
  $('meta[name="theme-color"]').content = themeColors(ctx).background;
  applyAccent(data.setting("accent"), night);
  fillNoise();
  // The album art is drawn in the theme's colours.
  ctx.render("music");
}

// The look (layout.js STYLES, d4sh.css): terminal is the default and has no
// data-style. The noise, the art and calm's stars are redrawn in its colours.
function applyStyle() {
  const style = ctx.layout.style;
  if (style && style !== "terminal") root.dataset.style = style;
  else delete root.dataset.style;
  $('meta[name="theme-color"]').content = themeColors(ctx).background;
  fillNoise();
  ctx.render();
  if (calm) stars.start(specksFor(ctx));
}

// Two rows of faint marks across the top that slowly drift.

let noiseCells = [];

function noiseGlyph(specks) {
  if (Math.random() >= 0.18) return " ";
  const mark = esc(NOISE[1 + Math.floor(Math.random() * (NOISE.length - 1))]);
  if (Math.random() >= SPECK_SHARE) return mark;
  return `<b style="color:${specks[Math.floor(Math.random() * specks.length)]};font-weight:400">${mark}</b>`;
}

function fillNoise() {
  const specks = specksFor(ctx);
  noiseCells = Array.from({ length: 2 }, () => Array.from({ length: NOISE_COLUMNS }, () => noiseGlyph(specks)));
  drawNoise();
}

function driftNoise() {
  const specks = specksFor(ctx);
  for (const row of noiseCells) {
    for (let count = 0; count < 4; count += 1) row[Math.floor(Math.random() * row.length)] = noiseGlyph(specks);
  }
  drawNoise();
}

function drawNoise() {
  $(".noise").innerHTML = noiseCells.map((row) => row.join("")).join("\n");
}

// Weather

async function refreshWeather() {
  const where = ctx.place();
  if (where) {
    try {
      ctx.weather.data = await getWeather(where);
      ctx.weather.error = "";
    } catch {
      ctx.weather.error = "weather unavailable";
    }
  }
  ctx.render("weather");
  applyTheme();
}

// News: written at deploy time each morning (see pages/news.js).

async function refreshNews() {
  try {
    const response = await fetch("news.json", { cache: "no-store" });
    if (!response.ok) throw new Error(String(response.status));
    ctx.news = { ...ctx.news, data: await response.json(), error: "" };
  } catch {
    // Keep the last news shown; only say so if there's none.
    if (!ctx.news.data) ctx.news.error = "no news yet: it arrives at 7am";
  }
  ctx.render("news");
}

async function sendStory(link) {
  const story = ctx.news.data?.sections?.flatMap((section) => section.items).find((item) => item.link === link);
  if (!story || ctx.news.sending) return;
  ctx.news.sending = link;
  ctx.render("news");
  let message;
  try {
    const sent = await cloud.sendPush(story.title, story.summary || "tap to read", link);
    message = sent ? "sent to your phone" : "no phone has notifications on";
  } catch {
    message = "couldn't send it: try again";
  }
  ctx.news.sending = null;
  ctx.news.sent = { link, message };
  ctx.render("news");
  setTimeout(() => {
    if (ctx.news.sent?.link === link) {
      ctx.news.sent = null;
      ctx.render("news");
    }
  }, 4000);
}

// Trains (trains.js): only fetched on weekday mornings, when home shows them.

async function refreshTrains() {
  if (!trainTime() || !cloud.signedIn) {
    if (ctx.trains.data || ctx.trains.error) {
      ctx.trains = { data: null, error: "" };
      ctx.render("trains");
    }
    return;
  }
  try {
    ctx.trains = { data: await fetchTrains(cloud), error: "" };
    setTrainsReady(true);
  } catch (error) {
    if (notSetUp(error)) setTrainsReady(false);
    ctx.trains = { data: ctx.trains.data, error: error.message || "trains unavailable" };
  }
  ctx.render("trains");
}

// Cooking timers: a strip over the noise, and a beep when one ends.

let audio = null;

function beep() {
  try {
    audio ??= new AudioContext();
    for (let index = 0; index < 3; index += 1) {
      const start = audio.currentTime + index * 0.35;
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      tone.connect(gain).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.3);
    }
  } catch {
    // No sound here.
  }
}

// Browsers keep sound off until the page has been touched, so a sound
// asked for before that would wait and play on the next tap, late. The
// first touch wakes the audio; until then, nothing plays.
document.addEventListener("pointerdown", () => {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
  } catch {
    // No sound here.
  }
}, true);

// A dog-training clicker (the press, then the release), for a new wall
// note: a burst of noise ringing at a high pitch, dying away in a few ms.
function clicker() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") return;
    const rate = audio.sampleRate;
    [[0, 3400, 1], [0.075, 2700, 0.7]].forEach(([offset, pitch, loudness]) => {
      const start = audio.currentTime + 0.02 + offset;
      const length = Math.round(rate * 0.04);
      const buffer = audio.createBuffer(1, length, rate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) {
        const fade = Math.exp(-index / (rate * 0.005));
        samples[index] = fade * ((Math.random() * 2 - 1) * 0.6 + Math.sin((2 * Math.PI * pitch * index) / rate) * 0.4);
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = pitch;
      filter.Q.value = 3;
      const gain = audio.createGain();
      gain.gain.value = 2.2 * loudness;
      source.connect(filter).connect(gain).connect(audio.destination);
      source.start(start);
    });
  } catch {
    // No sound here.
  }
}

let doneTimers = null;

function renderTimers() {
  const lines = ctx.timers.lines();
  const finished = new Set(lines.filter((line) => line.done).map((line) => line.id));
  // Only beep for timers that end while the page is open.
  if (doneTimers && [...finished].some((id) => !doneTimers.has(id))) beep();
  doneTimers = finished;
  const strip = $(".timers");
  strip.hidden = !lines.length;
  strip.innerHTML = lines.map((line) => `
    <button type="button" class="timer${line.done ? " done" : ""}" data-action="timer-dismiss" data-id="${esc(line.id)}">
      <strong>${esc(line.clock)}</strong> ${esc(line.label)} <span class="muted">x</span></button>`).join("");
}

// A note sent to the wall (common.js). A new one opens big, over everything,
// and clicks; "keep" (or a tap anywhere) shrinks it to a small note in the
// corner, which opens big again when tapped, and "clear" takes it down
// everywhere. Per tablet: d4sh.note-heard is the last note it clicked for
// (so a reload stays quiet, and one that came while it was off clicks when
// it wakes) and d4sh.note-kept the last one shrunk (so an unread note is
// still big after a reload).
const HEARD_KEY = "d4sh.note-heard";
const KEPT_KEY = "d4sh.note-kept";
let noteOpened = false;

function noteId(note) {
  return note ? String(note.at ?? note.text) : "";
}

// Longer notes get smaller type, so all 140 characters fit.
function noteSize(text) {
  if (text.length <= 22) return "short";
  return text.length <= 90 ? "medium" : "long";
}

function noteWhen(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const clock = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = new Date().toDateString() === date.toDateString();
  return today ? clock : `${date.toLocaleDateString("en-GB", { weekday: "short" }).toLowerCase()} ${clock}`;
}

// A note should arrive in seconds, not at the next minute's sync, so this
// asks for just the note's timestamp every few seconds while the screen is
// on, and runs the full sync only when it differs from ours.
const NOTE_CHECK_MS = 5 * 1000;
let checkingNote = false;

async function checkWallNote() {
  if (checkingNote || sync.busy || !cloud.signedIn || document.visibilityState !== "visible") return;
  checkingNote = true;
  try {
    const rows = await cloud.request("GET", "/rest/v1/items?select=updated_at&kind=eq.setting&id=eq.wall_note");
    const remote = rows?.[0]?.updated_at;
    const local = store.records.setting?.[WALL_NOTE]?.updated_at;
    if (remote && (!local || Date.parse(remote) !== Date.parse(local))) sync.syncNow();
  } catch {
    // The minute's sync shows any problem.
  } finally {
    checkingNote = false;
  }
}

function renderWallNote() {
  const note = wallNote(ctx);
  const id = noteId(note);
  const heard = localStorage.getItem(HEARD_KEY);
  // The first time, take whatever's up as already heard.
  if (heard === null) localStorage.setItem(HEARD_KEY, id);
  else if (note && id !== heard) {
    localStorage.setItem(HEARD_KEY, id);
    clicker();
  }
  const big = Boolean(note) && (noteOpened || localStorage.getItem(KEPT_KEY) !== id);
  const small = $(".wall-note");
  small.hidden = !note || big;
  small.innerHTML = note && !big ? `<span class="text">${esc(note.text)}</span>` : "";
  const full = $(".note-big");
  full.hidden = !big;
  full.innerHTML = big ? `
    <div class="note-card" role="dialog" aria-label="a note for you">
      <div class="note-head"><span class="label">a note for you</span><span class="muted">${esc(noteWhen(note.at))}</span></div>
      <p class="note-text ${noteSize(note.text)}">${esc(note.text)}</p>
      <div class="note-buttons">
        <button type="button" class="solid" data-action="wall-keep">keep</button>
        <button type="button" data-action="wall-clear">clear</button>
      </div>
    </div>` : "";
}

// Sign-in, shared with the phone app

function renderSignIn() {
  const overlay = $(".overlay");
  overlay.hidden = cloud.signedIn;
  if (cloud.signedIn || overlay.querySelector("form")) return;
  overlay.innerHTML = `
    <form data-form="sign-in">
      <pre aria-hidden="true">  .-------.  \n  | t1ld3 |  \n  '-------'  </pre>
      <p class="muted">sign in with your t1ld3 account</p>
      <input name="email" type="email" autocomplete="username" placeholder="email" required>
      <input name="password" type="password" autocomplete="current-password" placeholder="password" required>
      <p class="error" hidden></p>
      <button type="submit" class="solid">sign in</button>
    </form>`;
}

function renderStatus() {
  const words = { offline: "offline", error: "sync error" };
  $(".status").textContent = words[sync.status] ?? "";
  $(".status").title = sync.message;
}

// Taps and forms, by name. Pages add their own.

const ACTIONS = {
  // Tapping the tab you're on takes that page back to its first view.
  go: (_, target) => {
    const index = Number(target.dataset.index);
    if (index === current) pages[index].onTabAgain?.(ctx);
    else go(index);
  },
  "task-tick": (_, target) => tickTask(ctx, target.dataset.id),
  "timer-dismiss": (_, target) => ctx.timers.dismiss(target.dataset.id),
  "spotify-connect": () => spotify.connect().catch(() => {
    ctx.music.error = "spotify sign-in needs https or 127.0.0.1";
    ctx.render("music");
  }),
  "spotify-toggle": () => ctx.music.control("toggle"),
  "spotify-next": () => ctx.music.control("next"),
  "spotify-previous": () => ctx.music.control("previous"),
  "spotify-volume": (_, target) => ctx.music.control("volume", Number(target.dataset.value)),
  "spotify-play-on": (_, target) => ctx.music.control("play-on", target.dataset.device),
  "spotify-pick": () => ctx.music.control("pick"),
  "spotify-playlist": (_, target) => ctx.music.control("playlist", target.dataset.uri),
  "spotify-pick-cancel": () => ctx.music.control("pick-cancel"),
  "news-send": (_, target) => sendStory(target.dataset.link),
  "sleep-set": (_, target) => ctx.music.setSleep(Number(target.dataset.value) || null),
  "wall-clear": () => {
    noteOpened = false;
    data.saveSetting(WALL_NOTE, null);
  },
  "wall-keep": () => {
    noteOpened = false;
    localStorage.setItem(KEPT_KEY, noteId(wallNote(ctx)));
    renderWallNote();
  },
  "wall-open": () => {
    noteOpened = true;
    renderWallNote();
  },
  "calm-now": () => goCalm(),
  "city-edit": () => {
    ctx.weather.editing = true;
    ctx.render("weather");
    pageElement(current).querySelector('form[data-form="city"] input')?.focus();
  },
  "city-cancel": () => {
    ctx.weather.editing = false;
    ctx.weather.error = "";
    document.activeElement?.blur();
    ctx.render("weather");
  },
  ...Object.assign({}, ...[...ALL_PAGES, settings].map((page) => page.actions ?? {})),
};

const FORMS = {
  async "sign-in"(form) {
    const error = form.querySelector(".error");
    const submit = form.querySelector("button[type=submit]");
    error.hidden = true;
    submit.disabled = true;
    submit.textContent = "signing in...";
    try {
      const session = await cloud.signIn(form.elements.email.value.trim(), form.elements.password.value);
      sync.adoptUser(session.user_id);
      await sync.syncNow();
      $(".overlay").innerHTML = "";
      renderSignIn();
      ctx.render();
      refreshWeather();
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = "sign in";
    }
  },
  async city(form) {
    const name = form.elements.city.value.trim();
    if (!name) return;
    form.elements.city.blur();
    try {
      const place = await searchCity(name);
      if (!place) {
        ctx.weather.error = `couldn't find ${name}`;
        ctx.render("weather");
        return;
      }
      localStorage.setItem(CITY_KEY, JSON.stringify(place));
      form.elements.city.value = "";
      ctx.weather = { data: null, error: "", editing: false };
      ctx.render("weather");
      refreshWeather();
    } catch {
      ctx.weather.error = "can't reach the weather server";
      ctx.render("weather");
    }
  },
};

// Dropdowns: data-change names the action, like data-action on buttons.
document.addEventListener("change", (event) => {
  const target = event.target.closest?.("[data-change]");
  if (target) ACTIONS[target.dataset.change]?.(ctx, target);
});

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (target && !target.disabled) ACTIONS[target.dataset.action]?.(ctx, target);
});

document.addEventListener("submit", (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  FORMS[form.dataset.form]?.(form);
});

// Keep it current

store.listeners.push((kinds) => {
  if (kinds.has("setting")) {
    applyTheme(true);
    if (!localStorage.getItem(CITY_KEY) && !ctx.weather.data) refreshWeather();
  }
  for (const kind of kinds) ctx.render(kind);
});
sync.listeners.push(() => {
  renderStatus();
  renderSignIn();
});
ctx.music.listeners.push(() => ctx.render("music"));
// Timers tell us every second while any exist. The strip redraws each
// time; pages only when one starts, pauses, ends or is cleared (they tick
// the countdowns themselves).
let timerStates = "";
ctx.timers.listeners.push(() => {
  renderTimers();
  const states = ctx.timers.list.map((timer) => `${timer.id}:${Boolean(timer.doneAt)}:${timer.pausedLeft != null}`).join(",");
  if (states !== timerStates) {
    timerStates = states;
    ctx.render("timers");
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  maybeGreet();
  refreshTrains();
  sync.syncNow();
  ctx.music.refresh();
  ctx.render();
});

window.addEventListener("resize", fitStage);

let lastMinute = null;
// Timers stop while the screen is off, so a long gap between ticks means
// it has just been switched back on (not every tablet says so).
const ASLEEP_MS = 5 * 60 * 1000;
let lastTick = Date.now();
setInterval(() => {
  if (Date.now() - lastTick > ASLEEP_MS) maybeGreet();
  lastTick = Date.now();
  pages.forEach((page, index) => page.tick?.(ctx, pageElement(index)));
  if (calm) renderCalm(ctx, $(".calm-body"));
  ctx.music.checkSleep();
  // Left up past its hours (noon, or midnight), a greeting gives way.
  if (greeting && !greeting.when()) endGreeting();
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== lastMinute) {
    lastMinute = minute;
    // Events move from "next" to "now" to gone, and the day turns over.
    ctx.render("minute");
    applyTheme();
  }
  const wait = ctx.layout.calm * 1000;
  const busy = pages.some((page) => page.busy?.(ctx));
  if (busy) lastActivity = Date.now();
  if (!calm && wait && !drag && cloud.signedIn && Date.now() - lastActivity > wait) goCalm();
}, 1000);
setInterval(driftNoise, 1500);
setInterval(() => {
  if (document.visibilityState === "visible") sync.syncNow();
}, SYNC_INTERVAL_MS);
setInterval(checkWallNote, NOTE_CHECK_MS);
setInterval(refreshWeather, WEATHER_INTERVAL_MS);
setInterval(refreshNews, NEWS_INTERVAL_MS);
setInterval(refreshTrains, TRAINS_INTERVAL_MS);

// The phone app's service worker covers this folder too, so it opens offline.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});

buildTrack();
fitStage();
applyStyle();
applyTheme(true);
const spotifyProblem = await spotify.finishConnect();
if (spotifyProblem) ctx.music.error = spotifyProblem;
// A stand-in Spotify (?spotify=, local tests only) connects by itself.
else if (pretend && !spotify.connected) await spotify.connect();
// ?page=<name> opens on that page (handy for testing).
const startPage = new URLSearchParams(location.search).get("page");
go(Math.max(0, pages.findIndex((page) => page.name === startPage)), false);
renderSignIn();
maybeGreet();
renderTimers();
renderWallNote();
renderStatus();
if (cloud.signedIn) sync.syncNow();
refreshWeather();
refreshNews();
refreshTrains();
ctx.music.refresh();
