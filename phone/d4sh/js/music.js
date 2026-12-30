// What's playing, shared by the overview and the music page: polls
// Spotify while the page is visible (every few seconds while something's
// playing, less often when idle or calm) and sends the controls. listeners get "song" (redraw) or nothing new between polls.
import { SpotifyError } from "./spotify.js";

const SONG_INTERVAL_MS = 5 * 1000;
// With nothing playing, or the screen calm, there's little to keep up with.
const IDLE_INTERVAL_MS = 30 * 1000;
// Told to slow down (429), polling stops for this long, doubling each time
// in a row up to the longest. Spotify's Retry-After would say how long, but
// it doesn't let web pages read it.
const SLOW_DOWN_MS = 30 * 1000;
const SLOW_DOWN_MAX_MS = 8 * 60 * 1000;
const SLEEP_KEY = "d4sh.sleep";
// Recently played playlists change slowly; reread them this often.
const PLAYLIST_INTERVAL_MS = 10 * 60 * 1000;
const PLAYLISTS_SHOWN = 8;
// How long "starting on ..." shows before giving up on the device.
const START_WAIT_MS = 15 * 1000;
// The device picker closes by itself if left open this long.
const PICK_WAIT_MS = 30 * 1000;
// A failed tap's message outlasts the next few polls.
const ERROR_HOLD_MS = 6 * 1000;

export class Music {
  // isCalm: whether the screen is showing the calm view now.
  constructor(spotify, isCalm = () => false) {
    this.spotify = spotify;
    this.isCalm = isCalm;
    this.song = null;
    this.error = "";
    // When a tap last failed (see ERROR_HOLD_MS).
    this.errorAt = 0;
    // When nothing's playing: where it could play, and the one just tapped.
    this.devices = [];
    this.starting = null;
    // While choosing where to move what's playing: when the picker opened.
    this.picking = null;
    // The sleep timer: when to pause, or null.
    this.sleepAt = Number(localStorage.getItem(SLEEP_KEY)) || null;
    // Quick-start playlists, and one waiting for a device to play on.
    this.playlists = [];
    // How many of them (from the front) were played lately.
    this.playlistsRecent = 0;
    this.playlistsAt = 0;
    this.pending = null;
    this.timer = null;
    // How many polls or taps in a row were told to slow down, and when to
    // poll again.
    this.slowDowns = 0;
    this.waitUntil = 0;
    this.listeners = [];
  }

  changed() {
    for (const listener of this.listeners) listener();
  }

  // The position now, counting on from the last poll while playing.
  progress() {
    const song = this.song;
    if (!song) return 0;
    const elapsed = song.playing ? Date.now() - song.fetchedAt : 0;
    return Math.min(song.durationMs, song.progressMs + elapsed);
  }

  slowDown() {
    const now = Date.now();
    // Already waiting: a tap in the meantime doesn't make it longer.
    if (now < this.waitUntil) return;
    this.waitUntil = now + Math.min(SLOW_DOWN_MAX_MS, SLOW_DOWN_MS * 2 ** this.slowDowns);
    this.slowDowns += 1;
  }

  // How long until the next poll.
  nextPoll() {
    let wait = IDLE_INTERVAL_MS;
    if (this.error || this.starting || this.picking || this.pending) wait = SONG_INTERVAL_MS;
    else if (this.song?.playing) {
      // Calm shows the song, so look again soon after this one ends.
      const left = this.song.durationMs - this.progress() + 1000;
      wait = this.isCalm() ? Math.min(IDLE_INTERVAL_MS, Math.max(SONG_INTERVAL_MS, left)) : SONG_INTERVAL_MS;
    }
    return Math.max(wait, this.waitUntil - Date.now());
  }

  schedule() {
    clearTimeout(this.timer);
    if (document.visibilityState === "visible") this.timer = setTimeout(() => this.refresh(), this.nextPoll());
  }

  async refresh() {
    clearTimeout(this.timer);
    if (!this.spotify.connected) {
      this.song = null;
      this.changed();
      return;
    }
    if (Date.now() < this.waitUntil) {
      this.schedule();
      return;
    }
    const state = () => JSON.stringify([this.song?.id, this.song?.playing, this.song?.device, this.song?.volume, this.error, this.devices, this.starting?.name, Boolean(this.picking), this.playlists, this.pending?.uri]);
    const before = state();
    try {
      this.song = await this.spotify.current();
      const now = Date.now();
      // A tap's error stays a few seconds, long enough to read.
      if (now - this.errorAt > ERROR_HOLD_MS) this.error = "";
      // Done once it's playing on the chosen device (or given up on).
      if (this.starting && ((this.song && this.song.device === this.starting.name) || now - this.starting.at > START_WAIT_MS)) this.starting = null;
      if (this.picking && now - this.picking > PICK_WAIT_MS) this.picking = null;
      // Nothing playing, or choosing where to move it: list the devices.
      this.devices = !this.song || this.picking ? await this.spotify.devices() : [];
      if (this.pending && now - this.pending.at > PICK_WAIT_MS) this.pending = null;
      if (this.spotify.canSeePlaylists && now - this.playlistsAt > PLAYLIST_INTERVAL_MS) {
        this.playlistsAt = now;
        const { recent, library } = await this.spotify.recentPlaylists(PLAYLISTS_SHOWN);
        // The ones played lately first, then the library fills the rest.
        const lately = new Set(recent.map((playlist) => playlist.uri));
        this.playlists = [...recent, ...library.filter((playlist) => !lately.has(playlist.uri))].slice(0, PLAYLISTS_SHOWN);
        this.playlistsRecent = recent.length;
      }
      this.slowDowns = 0;
    } catch (error) {
      const slow = error instanceof SpotifyError && error.status === 429;
      if (slow) this.slowDown();
      // One missed poll isn't worth a message; being held off for longer is.
      if (!slow || this.slowDowns > 1) this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
    }
    const after = state();
    if (before !== after) this.changed();
    this.schedule();
  }

  // Pause in `minutes` (null turns the timer off).
  setSleep(minutes) {
    this.sleepAt = minutes ? Date.now() + minutes * 60 * 1000 : null;
    if (this.sleepAt) localStorage.setItem(SLEEP_KEY, String(this.sleepAt));
    else localStorage.removeItem(SLEEP_KEY);
    this.changed();
  }

  // Called every second: pauses once the sleep timer is up.
  checkSleep() {
    if (!this.sleepAt || Date.now() < this.sleepAt) return;
    this.setSleep(null);
    if (this.song?.playing) this.control("pause");
  }

  // Starts a playlist. Spotify may refuse its own mixes to an app like
  // this one, with a 403 or 404 that would otherwise read as "needs
  // premium" or "start spotify first".
  async playContext(uri, deviceId, mix) {
    try {
      await this.spotify.playContext(uri, deviceId ?? undefined);
    } catch (error) {
      if (mix && error instanceof SpotifyError && [403, 404].includes(error.status)) {
        throw new SpotifyError("spotify won't let d4sh start that mix, sorry");
      }
      throw error;
    }
  }

  async control(name, value) {
    try {
      if (name === "toggle") {
        if (this.song?.playing) await this.spotify.pause();
        else await this.spotify.play();
        // Show it straight away; the next poll confirms.
        if (this.song) this.song = { ...this.song, playing: !this.song.playing, progressMs: this.progress(), fetchedAt: Date.now() };
      } else if (name === "pause") {
        await this.spotify.pause();
        if (this.song) this.song = { ...this.song, playing: false, progressMs: this.progress(), fetchedAt: Date.now() };
      } else if (name === "next") {
        await this.spotify.next();
      } else if (name === "previous") {
        await this.spotify.previous();
      } else if (name === "pick") {
        this.picking = Date.now();
        this.devices = await this.spotify.devices();
      } else if (name === "pick-cancel") {
        this.picking = null;
        this.pending = null;
      } else if (name === "playlist") {
        const playlist = this.playlists.find((candidate) => candidate.uri === value);
        if (this.song) {
          // Something's on: play it there.
          await this.playContext(value, null, playlist?.mix);
        } else {
          // Nothing's on: ask where (the device buttons, see play-on).
          this.pending = { uri: value, name: playlist?.name ?? "it", mix: Boolean(playlist?.mix), at: Date.now() };
          this.devices = await this.spotify.devices();
        }
      } else if (name === "play-on") {
        const device = this.devices.find((candidate) => candidate.id === value);
        const pending = this.pending;
        this.picking = null;
        this.pending = null;
        this.starting = { name: device?.name ?? "that device", at: Date.now() };
        this.changed();
        if (pending) await this.playContext(pending.uri, value, pending.mix);
        else await this.spotify.playOn(value);
      } else if (name === "volume") {
        await this.spotify.volume(value);
        if (this.song) this.song = { ...this.song, volume: value };
      }
      this.error = "";
      // Spotify answered, so there's no need to hold off any more.
      this.slowDowns = 0;
      this.waitUntil = 0;
    } catch (error) {
      if (error instanceof SpotifyError && error.status === 429) this.slowDown();
      this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
      this.errorAt = Date.now();
      this.starting = null;
      this.picking = null;
      this.pending = null;
    }
    this.changed();
    // A device that's just been woken takes a moment to report back.
    setTimeout(() => this.refresh(), name === "play-on" || name === "playlist" ? 1500 : 600);
  }
}
