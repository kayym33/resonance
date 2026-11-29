// What's playing, shared by the overview and the music page: polls
// Spotify every few seconds while the page is visible and sends the
// controls. listeners get "song" (redraw) or nothing new between polls.
import { SpotifyError } from "./spotify.js";

const SONG_INTERVAL_MS = 5 * 1000;
// How long "starting on ..." shows before giving up on the device.
const START_WAIT_MS = 15 * 1000;
// The device picker closes by itself if left open this long.
const PICK_WAIT_MS = 30 * 1000;

export class Music {
  constructor(spotify) {
    this.spotify = spotify;
    this.song = null;
    this.error = "";
    // When nothing's playing: where it could play, and the one just tapped.
    this.devices = [];
    this.starting = null;
    // While choosing where to move what's playing: when the picker opened.
    this.picking = null;
    this.timer = null;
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

  async refresh() {
    clearTimeout(this.timer);
    if (!this.spotify.connected) {
      this.song = null;
      this.changed();
      return;
    }
    const state = () => JSON.stringify([this.song?.id, this.song?.playing, this.song?.device, this.song?.volume, this.error, this.devices, this.starting?.name, Boolean(this.picking)]);
    const before = state();
    try {
      this.song = await this.spotify.current();
      this.error = "";
      const now = Date.now();
      // Done once it's playing on the chosen device (or given up on).
      if (this.starting && ((this.song && this.song.device === this.starting.name) || now - this.starting.at > START_WAIT_MS)) this.starting = null;
      if (this.picking && now - this.picking > PICK_WAIT_MS) this.picking = null;
      // Nothing playing, or choosing where to move it: list the devices.
      this.devices = !this.song || this.picking ? await this.spotify.devices() : [];
    } catch (error) {
      this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
    }
    const after = state();
    if (before !== after) this.changed();
    if (document.visibilityState === "visible") this.timer = setTimeout(() => this.refresh(), SONG_INTERVAL_MS);
  }

  async control(name, value) {
    try {
      if (name === "toggle") {
        if (this.song?.playing) await this.spotify.pause();
        else await this.spotify.play();
        // Show it straight away; the next poll confirms.
        if (this.song) this.song = { ...this.song, playing: !this.song.playing, progressMs: this.progress(), fetchedAt: Date.now() };
      } else if (name === "next") {
        await this.spotify.next();
      } else if (name === "previous") {
        await this.spotify.previous();
      } else if (name === "pick") {
        this.picking = Date.now();
        this.devices = await this.spotify.devices();
      } else if (name === "pick-cancel") {
        this.picking = null;
      } else if (name === "play-on") {
        const device = this.devices.find((candidate) => candidate.id === value);
        this.picking = null;
        this.starting = { name: device?.name ?? "that device", at: Date.now() };
        this.changed();
        await this.spotify.playOn(value);
      } else if (name === "volume") {
        await this.spotify.volume(value);
        if (this.song) this.song = { ...this.song, volume: value };
      }
      this.error = "";
    } catch (error) {
      this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
      this.starting = null;
      this.picking = null;
    }
    this.changed();
    // A device that's just been woken takes a moment to report back.
    setTimeout(() => this.refresh(), name === "play-on" ? 1500 : 600);
  }
}
