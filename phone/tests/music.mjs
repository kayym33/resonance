// Tests how often d4sh asks Spotify what's playing (d4sh/js/music.js), on a
// pretend clock. Run from the repo root: node phone/tests/music.mjs
let now = Date.UTC(2026, 11, 30);
let timers = [];
let lastId = 0;
Date.now = () => now;
globalThis.setTimeout = (run, ms) => {
  lastId += 1;
  timers.push({ id: lastId, at: now + ms, run });
  return lastId;
};
globalThis.clearTimeout = (id) => {
  timers = timers.filter((timer) => timer.id !== id);
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = { search: "", hostname: "localhost", href: "http://localhost/" };
globalThis.document = { visibilityState: "visible" };
const { Music } = await import("../d4sh/js/music.js");
const { SpotifyError } = await import("../d4sh/js/spotify.js");

let failures = 0;
function check(ok, name) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}
const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await new Promise((done) => { setImmediate(done); });
};
async function pass(seconds) {
  const end = now + seconds * 1000;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    if (!timers.length || timers[0].at > end) break;
    const timer = timers.shift();
    now = timer.at;
    timer.run();
    await settle();
  }
  now = end;
}
// A stand-in Spotify that counts what it's asked.
async function start({ playing = null, calm = false, length = 600 } = {}) {
  timers = [];
  const spotify = {
    connected: true, canSeePlaylists: false, calls: 0, limited: false, playing,
    answer(value) {
      this.calls += 1;
      if (this.limited) throw new SpotifyError("spotify says slow down", 429);
      return value;
    },
    async current() {
      return this.answer(this.playing === null ? null : {
        id: this.playing, playing: true, device: "echo", progressMs: 0, durationMs: length * 1000, fetchedAt: now,
      });
    },
    async devices() { return this.answer([{ id: "echo", name: "echo" }]); },
    async next() { this.answer(null); },
  };
  const music = new Music(spotify, () => calm);
  music.refresh();
  await settle();
  spotify.calls = 0;
  return { music, spotify };
}

let { music, spotify } = await start({ playing: "song" });
await pass(60);
check(spotify.calls === 12, `playing: every 5 seconds (${spotify.calls} a minute)`);

({ music, spotify } = await start());
await pass(60);
check(spotify.calls === 4, `nothing playing: every 30, with the devices (${spotify.calls} a minute)`);
spotify.playing = "song";
await pass(30);
check(music.song?.id === "song", "music started elsewhere shows within 30 seconds");

({ music, spotify } = await start({ playing: "song", calm: true }));
await pass(60);
check(spotify.calls === 2, `calm: every 30 (${spotify.calls} a minute)`);
({ music, spotify } = await start({ playing: "song", calm: true, length: 12 }));
spotify.playing = "after";
await pass(14);
check(music.song.id === "after", "calm: the next song shows soon after the last one ends");

({ music, spotify } = await start({ playing: "song" }));
spotify.limited = true;
await pass(5);
check(spotify.calls === 1 && music.error === "", "told to slow down once: no message");
await pass(29);
check(spotify.calls === 1, "and nothing asked for 30 seconds");
await pass(1);
check(spotify.calls === 2 && music.error === "spotify says slow down", "a second time in a row says so");
await pass(59);
check(spotify.calls === 2, "and waits a minute");
await pass(3600);
check(spotify.calls <= 14, `an hour of it asks little (${spotify.calls} in all, was 720)`);
music.refresh();
await settle();
check(music.waitUntil > now, "waking the screen doesn't skip the wait");
spotify.limited = false;
await pass(480);
check(music.error === "" && music.slowDowns === 0, "recovers by itself");
spotify.calls = 0;
await pass(60);
check(spotify.calls === 12, "and is back to every 5 seconds");

({ music, spotify } = await start({ playing: "song" }));
spotify.limited = true;
await music.control("next");
check(music.error === "spotify says slow down", "a tap that's refused says so straight away");
spotify.limited = false;
await music.control("next");
check(music.waitUntil === 0 && music.error === "", "a tap that works ends the wait");

console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
