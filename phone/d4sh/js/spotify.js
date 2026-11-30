// Spotify in the browser: sign-in with PKCE (no client secret, like the
// desktop's backend.py), what's playing, and play/pause/skip. It controls
// whichever device is playing; the dashboard plays nothing itself.
//
// The redirect address (this page's folder, e.g.
// https://t1ld3.kaylamc.uk/d4sh/) must be listed under Redirect URIs in the
// Spotify app's dashboard. Spotify only allows http for 127.0.0.1, not
// localhost, so test locally at http://127.0.0.1:<port>/d4sh/.

// The desktop's app (resonance/constants.py); public by design.
const CLIENT_ID = "27ad76d41d944e17b2a571fd559f0e32";
// The playlist and top-items scopes came later (quick-start playlists,
// music stats): tokens from before them don't have them, so the music page
// offers to reconnect.
const SCOPES = "user-read-currently-playing user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-top-read user-read-recently-played";
const PLAYLIST_SCOPE = "playlist-read-private";
const STATS_SCOPE = "user-top-read";
const RECENT_SCOPE = "user-read-recently-played";
const TOKEN_KEY = "d4sh.spotify";
const PENDING_KEY = "d4sh.spotify-pending";
const REFRESH_MARGIN_S = 60;

// Tests point a locally served copy at a stand-in Spotify with
// ?spotify=<url>, like ?api= in ../js/config.js: only on localhost, and
// only to a local server.
function mockUrl() {
  const local = (host) => host === "localhost" || host === "127.0.0.1";
  const override = new URLSearchParams(location.search).get("spotify");
  if (!override || !local(location.hostname)) return null;
  try {
    return local(new URL(override).hostname) ? override.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}
const MOCK = mockUrl();
const ACCOUNTS_URL = MOCK ?? "https://accounts.spotify.com";
const API_URL = MOCK ? `${MOCK}/v1` : "https://api.spotify.com/v1";
const RETURN_PARAMS = ["code", "state", "error"];

export class SpotifyError extends Error {
  constructor(message, status = null) {
    super(message);
    // Spotify's HTTP status, when it answered with an error.
    this.status = status;
  }
}

// True when talking to a stand-in Spotify (tests only).
export const pretend = Boolean(MOCK);

// This page without Spotify's answer. The real Spotify needs the exact
// address it has on file (the folder alone); a stand-in keeps the test
// switches (?api=, ?spotify=) so they survive the round trip.
function redirectUri() {
  const url = new URL(MOCK ? location.href : new URL("./", location.href).href.split("?")[0]);
  for (const name of RETURN_PARAMS) url.searchParams.delete(name);
  url.hash = "";
  return url.href;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(length) {
  return base64url(crypto.getRandomValues(new Uint8Array(length))).slice(0, length);
}

function loadToken() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY)) || null;
  } catch {
    return null;
  }
}

function saveToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  else localStorage.removeItem(TOKEN_KEY);
}

export class Spotify {
  constructor() {
    this.token = loadToken();
    this.refreshing = null;
  }

  get connected() {
    return this.token !== null;
  }

  hasScope(scope) {
    return String(this.token?.scope ?? "").split(" ").includes(scope);
  }

  // Whether this sign-in can list the playlists played lately (see SCOPES).
  get canSeePlaylists() {
    return this.hasScope(PLAYLIST_SCOPE) && this.hasScope(RECENT_SCOPE);
  }

  // Whether this sign-in can read top artists and tracks, and recent plays.
  get canSeeStats() {
    return this.hasScope(STATS_SCOPE) && this.hasScope(RECENT_SCOPE);
  }

  // Off to Spotify's sign-in page; it comes back to this page with ?code=.
  async connect() {
    const verifier = randomString(64);
    const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const state = randomString(16);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
    const query = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      scope: SCOPES,
      redirect_uri: redirectUri(),
      code_challenge_method: "S256",
      code_challenge: challenge,
      state,
    });
    location.assign(`${ACCOUNTS_URL}/authorize?${query}`);
  }

  // On load: finishes a sign-in if Spotify just sent us back. Returns an
  // error message to show, or null.
  async finishConnect() {
    const params = new URLSearchParams(location.search);
    if (!params.has("code") && !params.has("error")) return null;
    const cleaned = new URL(location.href);
    for (const name of RETURN_PARAMS) cleaned.searchParams.delete(name);
    history.replaceState(null, "", cleaned.pathname + cleaned.search);
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(PENDING_KEY));
    } catch {
      pending = null;
    }
    sessionStorage.removeItem(PENDING_KEY);
    if (params.has("error")) return params.get("error") === "access_denied" ? "spotify sign-in cancelled" : `spotify: ${params.get("error")}`;
    if (!pending || pending.state !== params.get("state")) return "spotify sign-in didn't match; try again";
    try {
      await this.tokenRequest({
        grant_type: "authorization_code",
        code: params.get("code"),
        redirect_uri: redirectUri(),
        code_verifier: pending.verifier,
      });
      return null;
    } catch (error) {
      return error.message;
    }
  }

  disconnect() {
    this.token = null;
    saveToken(null);
  }

  async tokenRequest(fields) {
    let response;
    try {
      response = await fetch(`${ACCOUNTS_URL}/api/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }),
      });
    } catch {
      throw new SpotifyError("can't reach spotify");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 400) this.disconnect();
      throw new SpotifyError(`spotify sign-in: ${data.error_description || data.error || response.status}`);
    }
    this.token = {
      access_token: data.access_token,
      // A refresh may or may not hand out a new refresh token.
      refresh_token: data.refresh_token || this.token?.refresh_token,
      expires_at: Date.now() / 1000 + Number(data.expires_in ?? 3600),
      // What this sign-in allows (space-separated), to know what to offer.
      scope: data.scope ?? this.token?.scope ?? "",
    };
    saveToken(this.token);
  }

  async accessToken() {
    if (!this.token) throw new SpotifyError("not connected");
    if (this.token.expires_at - REFRESH_MARGIN_S < Date.now() / 1000) {
      this.refreshing ??= this.tokenRequest({ grant_type: "refresh_token", refresh_token: this.token.refresh_token })
        .finally(() => {
          this.refreshing = null;
        });
      await this.refreshing;
    }
    return this.token.access_token;
  }

  async api(method, path, body) {
    let response;
    try {
      const headers = { Authorization: `Bearer ${await this.accessToken()}` };
      if (body) headers["Content-Type"] = "application/json";
      response = await fetch(`${API_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (error) {
      if (error instanceof SpotifyError) throw error;
      throw new SpotifyError("can't reach spotify");
    }
    if (response.status === 401) {
      // Expired early; refresh once on the next call.
      if (this.token) this.token.expires_at = 0;
      throw new SpotifyError("spotify session expired");
    }
    if (response.status === 403) throw new SpotifyError("playback controls need spotify premium", 403);
    if (response.status === 404) throw new SpotifyError("start spotify on a device first", 404);
    if (response.status === 429) throw new SpotifyError("spotify says slow down", 429);
    if (!response.ok) throw new SpotifyError(`spotify error ${response.status}`, response.status);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  // What's playing, flattened like backend.get_current_song(), or null.
  async current() {
    const data = await this.api("GET", "/me/player?additional_types=episode");
    const item = data?.item;
    if (!item) return null;
    const images = item.album?.images ?? item.images ?? item.show?.images ?? [];
    // Images come largest first; the art is drawn small, so take ~300px.
    const image = images.find((candidate) => (candidate.width ?? 300) <= 320) ?? images[images.length - 1];
    return {
      id: item.id ?? item.uri,
      title: item.name,
      artist: (item.artists ?? []).map((artist) => artist.name).join(", ") || item.show?.name || "",
      image: image?.url ?? null,
      playing: Boolean(data.is_playing),
      progressMs: Number(data.progress_ms ?? 0),
      durationMs: Number(item.duration_ms ?? 0),
      device: data.device?.name ?? "",
      // null when the device doesn't let others set its volume.
      volume: data.device?.supports_volume === false ? null : data.device?.volume_percent ?? null,
      fetchedAt: Date.now(),
    };
  }

  play() { return this.api("PUT", "/me/player/play"); }
  pause() { return this.api("PUT", "/me/player/pause"); }
  next() { return this.api("POST", "/me/player/next"); }
  previous() { return this.api("POST", "/me/player/previous"); }
  volume(percent) { return this.api("PUT", `/me/player/volume?volume_percent=${Math.round(percent)}`); }

  // Speakers, computers and phones Spotify can play on right now (an Echo
  // shows up while it's online; a laptop or phone only while its Spotify
  // app is open). Restricted ones can't be controlled, so they're left out.
  async devices() {
    const data = await this.api("GET", "/me/player/devices");
    // Spotify returns them in no fixed order, so sort by name, or the
    // buttons swap places on every poll.
    return (data?.devices ?? [])
      .filter((device) => device.id && !device.is_restricted)
      .map((device) => ({ id: device.id, name: device.name, type: device.type, active: Boolean(device.is_active) }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  // Moves playback to a device and starts it: Spotify carries on with
  // whatever was last playing.
  playOn(deviceId) { return this.api("PUT", "/me/player", { device_ids: [deviceId], play: true }); }

  // The user's playlists, in their library's order (what they've pinned
  // or sorted to the top in Spotify comes first).
  // Spotify gives 50 at a time, so bigger libraries take a few pages.
  async playlists(limit = 20) {
    const playlists = [];
    while (playlists.length < limit) {
      const size = Math.min(50, limit - playlists.length);
      const data = await this.api("GET", `/me/playlists?limit=${size}&offset=${playlists.length}`);
      const items = data?.items ?? [];
      playlists.push(...items.filter((item) => item?.uri).map((item) => ({ uri: item.uri, name: item.name })));
      if (items.length < size || !data?.next) break;
    }
    return playlists.slice(0, limit);
  }

  // The last plays (up to 50, newest first), after `since` (ms) if given.
  async recent(since) {
    const query = `limit=50${since ? `&after=${Math.floor(since)}` : ""}`;
    const data = await this.api("GET", `/me/player/recently-played?${query}`);
    return (data?.items ?? []).map((item) => ({
      playedAt: item.played_at,
      durationMs: Number(item.track?.duration_ms ?? 0),
      context: item.context?.type === "playlist" ? item.context.uri : null,
      track: [item.track?.name, item.track?.artists?.[0]?.name].filter(Boolean).join(" – "),
    }));
  }

  // Playlists played lately (from the last 50 songs, so a few hours'
  // listening), most recent first, named from the library (up to its first
  // 200). Spotify's own (song radios, Daily Mixes) can't be read or named
  // by an app in development mode, even saved, so those are "mixes",
  // labelled with the song last played from them.
  async recentPlaylists(limit) {
    const [plays, library] = await Promise.all([this.recent(), this.playlists(200)]);
    const names = new Map(library.map((playlist) => [playlist.uri, playlist.name]));
    const seen = new Set();
    const recent = [];
    for (const { context, track } of plays) {
      if (!context || seen.has(context)) continue;
      seen.add(context);
      if (names.has(context)) recent.push({ uri: context, name: names.get(context) });
      else if (track) recent.push({ uri: context, name: `mix · ${track}`, track, mix: true });
    }
    return { recent: recent.slice(0, limit), library };
  }

  // Roughly how long you've listened today: the lengths of today's plays.
  // Spotify only gives the last 50, so 50 means "at least".
  async listenedToday() {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const plays = await this.recent(midnight.getTime());
    return { ms: plays.reduce((total, play) => total + play.durationMs, 0), songs: plays.length, capped: plays.length >= 50 };
  }

  // Most-played artists and tracks. range: "short_term" (about 4 weeks),
  // "medium_term" (6 months) or "long_term" (about a year).
  async top(range, limit) {
    const query = `time_range=${encodeURIComponent(range)}&limit=${limit}`;
    const [artists, tracks] = await Promise.all([
      this.api("GET", `/me/top/artists?${query}`),
      this.api("GET", `/me/top/tracks?${query}`),
    ]);
    return {
      artists: (artists?.items ?? []).map((artist) => artist.name),
      tracks: (tracks?.items ?? []).map((track) => ({ title: track.name, artist: (track.artists ?? []).map((artist) => artist.name).join(", ") })),
    };
  }

  // Plays a playlist (or album) from the start: on a device, or else on
  // whatever's active.
  playContext(uri, deviceId) {
    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : "";
    return this.api("PUT", `/me/player/play${query}`, { context_uri: uri });
  }
}
