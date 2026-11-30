// The music page: big art, the controls and the volume; a playlists view
// (the ones played lately, then the library's, big enough to read); and a stats view with the
// most-played artists and tracks and today's listening time.
import { esc } from "../../../js/ui.js";
import { paintArt, trail } from "../common.js";
import { SpotifyError } from "../spotify.js";
import { musicHtml, sleepLeft, tickMeter } from "./overview.js";

const ART_SIZE = 420;
const RANGES = [["short_term", "4 weeks"], ["medium_term", "6 months"], ["long_term", "1 year"]];
const TOP = 6;
// Top items change slowly; reread a period after this long.
const STATS_FRESH_MS = 60 * 60 * 1000;
const TODAY_FRESH_MS = 5 * 60 * 1000;

export const name = "music";
export const watches = new Set(["music", "setting"]);

// view: "player", "playlists" or "stats"; stats: per range {artists,
// tracks, at} or {error}; today: {ms, songs, capped, at} or {error}.
const state = { view: "player", range: "short_term", stats: {}, loading: null, today: null };

const VIEW_LINKS = `<button type="button" class="link" data-action="music-playlists">playlists ›</button><button type="button" class="link" data-action="music-stats">stats ›</button>`;

function playerHtml(ctx) {
  return `
    ${trail(["music"], VIEW_LINKS)}
    <section class="tile music big">${musicHtml(ctx, { cells: 20, big: true })}</section>`;
}

const BACK = `<button type="button" class="link" data-action="music-player">‹ player</button>`;

function playlistsHtml(ctx) {
  const { playlists, playlistsRecent } = ctx.music;
  let body;
  if (!ctx.spotify.connected) {
    body = `<p class="none">connect spotify on the music page first</p>`;
  } else if (!ctx.spotify.canSeePlaylists) {
    body = `<p class="none"><button type="button" class="link" data-action="spotify-connect">reconnect spotify to see your playlists</button></p>`;
  } else if (!playlists.length) {
    body = `<p class="none">getting your playlists...</p>`;
  } else {
    body = `
      <p class="hint">${playlistsRecent ? `<span class="lately">●</span> played lately, then the rest of yours` : "your playlists"} · tap one to play it</p>
      <div class="playlist-grid" data-noswipe>${playlists.map((playlist, index) => `
        <button type="button" data-action="music-play-playlist" data-uri="${esc(playlist.uri)}">${index < playlistsRecent ? `<span class="lately">●</span> ` : ""}${playlist.mix ? `<span class="mix">mix ·</span> ${esc(playlist.track)}` : esc(playlist.name)}</button>`).join("")}
      </div>`;
  }
  return `
    ${trail(["music", "music-player"], ["playlists"], BACK)}
    ${body}`;
}

function hoursText(ms) {
  const minutes = Math.round(ms / 60000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

function todayHtml() {
  const today = state.today;
  if (!today) return `<p class="today-listening muted">today: ...</p>`;
  if (today.error) return `<p class="today-listening muted">today: ${esc(today.error)}</p>`;
  if (!today.songs) return `<p class="today-listening muted">nothing played yet today</p>`;
  return `<p class="today-listening">today: <strong>${today.capped ? "at least " : ""}${esc(hoursText(today.ms))}</strong> <span class="muted">· ${esc(today.songs)}${today.capped ? "+" : ""} songs</span></p>`;
}

function statsHtml(ctx) {
  const chips = RANGES.map(([range, label]) => `
    <button type="button" class="chip${range === state.range ? " on" : ""}" data-action="music-range" data-range="${range}">${esc(label)}</button>`).join("");
  let body;
  if (!ctx.spotify.connected) {
    body = `<p class="none">connect spotify on the music page first</p>`;
  } else if (!ctx.spotify.canSeeStats) {
    body = `<p class="none"><button type="button" class="link" data-action="spotify-connect">reconnect spotify to see your stats</button></p>`;
  } else {
    const stats = state.stats[state.range];
    if (!stats || state.loading === state.range) body = `<p class="none">getting your stats...</p>`;
    else if (stats.error) body = `<p class="none error">${esc(stats.error)}</p>`;
    else body = `
      ${todayHtml()}
      <div class="stats">
        <section>
          <span class="label">top artists</span>
          <ol>${stats.artists.map((artist) => `<li><strong>${esc(artist)}</strong></li>`).join("") || `<li class="muted">nothing yet</li>`}</ol>
        </section>
        <section>
          <span class="label">top tracks</span>
          <ol>${stats.tracks.map((track) => `<li><strong>${esc(track.title)}</strong><span>${esc(track.artist)}</span></li>`).join("") || `<li class="muted">nothing yet</li>`}</ol>
        </section>
      </div>`;
  }
  return `
    ${trail(["music", "music-player"], ["stats"], BACK)}
    <div class="stats-ranges" data-noswipe>${chips}</div>
    ${body}`;
}

export function render(ctx, el) {
  el.innerHTML = state.view === "stats" ? statsHtml(ctx) : state.view === "playlists" ? playlistsHtml(ctx) : playerHtml(ctx);
  const canvas = el.querySelector("canvas.art");
  if (canvas) paintArt(ctx, canvas, ART_SIZE);
}

// The music tab, tapped while on music: back to the player.
export function onTabAgain(ctx) {
  if (state.view === "player") return;
  state.view = "player";
  ctx.render("music");
}

export function tick(ctx, el) {
  if (state.view !== "player") return;
  tickMeter(ctx, el);
  const left = el.querySelector(".sleep .left");
  if (left && ctx.music.sleepAt) left.textContent = sleepLeft(ctx);
}

async function loadToday(ctx) {
  if (!ctx.spotify.canSeeStats || (state.today && !state.today.error && Date.now() - state.today.at < TODAY_FRESH_MS)) return;
  try {
    state.today = { ...(await ctx.spotify.listenedToday()), at: Date.now() };
  } catch (error) {
    state.today = { error: error instanceof SpotifyError ? error.message : "couldn't get today's listening" };
  }
  ctx.render("music");
}

async function loadStats(ctx) {
  loadToday(ctx);
  const range = state.range;
  const cached = state.stats[range];
  if (!ctx.spotify.canSeeStats || (cached && !cached.error && Date.now() - cached.at < STATS_FRESH_MS)) return;
  state.loading = range;
  ctx.render("music");
  try {
    state.stats[range] = { ...(await ctx.spotify.top(range, TOP)), at: Date.now() };
  } catch (error) {
    state.stats[range] = { error: error instanceof SpotifyError ? error.message : "couldn't get your stats" };
  }
  if (state.loading === range) state.loading = null;
  ctx.render("music");
}

export const actions = {
  "music-playlists"(ctx) {
    state.view = "playlists";
    ctx.render("music");
    // Refresh what's been played lately on the way in.
    ctx.music.playlistsAt = 0;
    ctx.music.refresh();
  },
  "music-play-playlist"(ctx, target) {
    // Back to the player, to see it start (or pick a device if nothing's on).
    state.view = "player";
    ctx.music.control("playlist", target.dataset.uri);
  },
  "music-stats"(ctx) {
    state.view = "stats";
    ctx.render("music");
    loadStats(ctx);
  },
  "music-player"(ctx) {
    state.view = "player";
    ctx.render("music");
  },
  "music-range"(ctx, target) {
    state.range = target.dataset.range;
    ctx.render("music");
    loadStats(ctx);
  },
};
