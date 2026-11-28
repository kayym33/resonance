// What's playing, shared by the overview and the music page: polls
// Spotify every few seconds while the page is visible and sends the
// controls. listeners get "song" (redraw) or nothing new between polls.
import { SpotifyError } from "./spotify.js";

const SONG_INTERVAL_MS = 5 * 1000;

export class Music {
  constructor(spotify) {
    this.spotify = spotify;
    this.song = null;
    this.error = "";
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
    const before = JSON.stringify([this.song?.id, this.song?.playing, this.song?.device, this.song?.volume, this.error]);
    try {
      this.song = await this.spotify.current();
      this.error = "";
    } catch (error) {
      this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
    }
    const after = JSON.stringify([this.song?.id, this.song?.playing, this.song?.device, this.song?.volume, this.error]);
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
      } else if (name === "volume") {
        await this.spotify.volume(value);
        if (this.song) this.song = { ...this.song, volume: value };
      }
      this.error = "";
    } catch (error) {
      this.error = error instanceof SpotifyError ? error.message : "spotify unavailable";
    }
    this.changed();
    setTimeout(() => this.refresh(), 600);
  }
}
