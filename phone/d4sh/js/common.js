// Pieces more than one page uses: the header trail, times, event states,
// the album art and the to-do tick.
import { preset, speckColors } from "../../js/accent.js";
import { minutesOf } from "../../js/events.js";
import { esc, today } from "../../js/ui.js";
import { drawArt, loadImage } from "./art.js";

// The terminal theme's colours, the fallback when CSS can't be read.
export const PAPER = {
  day: { background: "#E7E7DD", ink: "#111210", muted: "#6B6C63" },
  night: { background: "#121311", ink: "#E7E7DD", muted: "#8F9086" },
};

// "t1ld3 / music", with the accent on the 1. parts are [label, action?, data?].
// parts: [label, action?, data?] each; a string last is extra HTML for the
// right-hand end (e.g. a link to a page's other view).
export function trail(...parts) {
  const extra = typeof parts[parts.length - 1] === "string" ? parts.pop() : "";
  const crumbs = parts.map(([label, action, data = {}]) => {
    if (!action) return `<span>${esc(label)}</span>`;
    const attributes = Object.entries(data).map(([key, value]) => ` data-${key}="${esc(value)}"`).join("");
    return `<button type="button" class="crumb" data-action="${esc(action)}"${attributes}>${esc(label)}</button>`;
  });
  return `<div class="trail"><span class="home">t<span class="one">1</span>ld3</span>${crumbs.map((crumb) => `<span class="slash">/</span>${crumb}`).join("")}${extra ? `<span class="trail-extra">${extra}</span>` : ""}</div>`;
}

export function pad(value) {
  return String(value).padStart(2, "0");
}

export function clockHtml(now = new Date()) {
  return `${pad(now.getHours())}<span class="colon">:</span>${pad(now.getMinutes())}<span class="seconds">${pad(now.getSeconds())}</span>`;
}

export function formatMs(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}

// The greetings (the morning view, welcome home) show once a day each:
// localStorage `d4sh.<name>` holds the day one was last shown.
export function greetedToday(name) {
  return localStorage.getItem(`d4sh.${name}`) === today();
}

export function markGreeted(name) {
  localStorage.setItem(`d4sh.${name}`, today());
}

export function nowMinutes(now = new Date()) {
  return now.getHours() * 60 + now.getMinutes();
}

// "past", "now" or "" for an event on `day`, at `minutes` past midnight.
// An event without an end counts as an hour long.
export function eventState(event, day, minutes) {
  if (event.day !== day || !event.start) return "";
  const start = minutesOf(event.start);
  const end = event.end ? minutesOf(event.end) : start + 60;
  if (end <= minutes) return "past";
  return start <= minutes ? "now" : "";
}

// A text progress bar: elapsed ━━━━──── total.
export function meterHtml(progressMs, durationMs, cells) {
  const filled = durationMs ? Math.round((progressMs / durationMs) * cells) : 0;
  return `${formatMs(progressMs)} <b>${"━".repeat(filled)}</b>${"─".repeat(cells - filled)} ${formatMs(durationMs)}`;
}

const images = new Map();

function cachedImage(url) {
  if (!images.has(url)) {
    images.set(url, loadImage(url).catch((error) => {
      images.delete(url);
      throw error;
    }));
    // Keep a few; tracks change all day.
    if (images.size > 8) images.delete(images.keys().next().value);
  }
  return images.get(url);
}

// Draws the current song's art (or a quiet field with no song) into a
// canvas `size` pixels square, in the current theme and accent.
export async function paintArt(ctx, canvas, size) {
  const song = ctx.music.song;
  let image = null;
  if (song?.image) {
    try {
      image = await cachedImage(song.image);
    } catch {
      image = null;
    }
  }
  if (!canvas.isConnected) return;
  const accentName = ctx.data.setting("accent");
  const accent = preset(accentName);
  const rows = 7;
  const forced = cssVar("--speck");
  const figure = forced ? Array(rows).fill(forced)
    : accent.stripes
      ? Array.from({ length: rows }, (_, row) => accent.stripes[Math.min(accent.stripes.length - 1, Math.floor((row * accent.stripes.length) / rows))])
      : Array(rows).fill(accent.mark[ctx.night ? 1 : 0]);
  const theme = themeColors(ctx);
  try {
    drawArt(canvas, image, {
      seed: song?.id ?? "nothing",
      size,
      night: theme.dark,
      colors: { background: theme.background, ink: theme.ink, muted: theme.muted, specks: specksFor(ctx), figure },
    });
  } catch {
    // The image couldn't be read (no CORS): show it plain instead.
    const img = document.createElement("img");
    img.className = canvas.className;
    img.alt = "";
    img.src = song.image;
    canvas.replaceWith(img);
  }
}

// To-do rows that tick when tapped: struck through for a moment, then
// saved as done (and gone).
const TICK_MS = 700;
export const ticking = new Set();

export function taskRow(task) {
  const ticked = ticking.has(task.id);
  return `<li class="task${ticked ? " ticked" : ""}" data-action="task-tick" data-id="${esc(task.id)}">
    <span class="box">${ticked ? "[x]" : "[ ]"}</span><span class="text">${esc(task.text)}</span></li>`;
}

export function openTasks(ctx) {
  return ctx.data.tasks().filter((task) => !task.done || ticking.has(task.id));
}

export function tickTask(ctx, id) {
  const task = ctx.data.tasks().find((candidate) => candidate.id === id);
  if (!task || task.done || ticking.has(id)) return;
  ticking.add(id);
  ctx.render("task");
  setTimeout(() => {
    ticking.delete(id);
    ctx.data.saveTask({ ...task, done: true });
  }, TICK_MS);
}

// The markets' last close and daily change, from news.json (news page and
// the morning view).
const CURRENCY = { USD: "$", GBP: "£", EUR: "€" };
export function marketsHtml(markets, className = "markets") {
  if (!markets?.length) return "";
  return `<ul class="${className}">${markets.map((market) => {
    const price = market.price.toLocaleString("en-GB", market.currency ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
    const up = market.change >= 0;
    return `<li><span class="name">${esc(market.name)}</span><span class="price">${esc(CURRENCY[market.currency] ?? "")}${esc(price)}</span><span class="change ${up ? "up" : "down"}">${up ? "▲" : "▼"}${esc(Math.abs(market.change).toFixed(1))}%</span></li>`;
  }).join("")}</ul>`;
}

// A note on the wall: the synced setting "wall_note" ({text, at, from}),
// sent from the phone app's today page or the desktop's `wall <note>`.
export const WALL_NOTE = "wall_note";
export function wallNote(ctx) {
  const note = ctx.data.setting(WALL_NOTE);
  return note && typeof note === "object" && String(note.text ?? "").trim() ? note : null;
}

// The current theme's colours (d4sh.css), for things drawn on canvases.
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function isDark(hex) {
  const value = parseInt(hex.replace("#", "").slice(0, 6), 16);
  const [red, green, blue] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}

export function themeColors(ctx) {
  const fallback = PAPER[ctx.night ? "night" : "day"];
  const background = cssVar("--background") || fallback.background;
  return { background, ink: cssVar("--ink") || fallback.ink, muted: cssVar("--muted") || fallback.muted, dark: isDark(background) };
}

// Accent specks: a theme with its own colours (CRT, cute) sets --speck;
// otherwise the accent preset's.
export function specksFor(ctx) {
  const forced = cssVar("--speck");
  return forced ? [forced] : speckColors(ctx.data.setting("accent"), ctx.night);
}
