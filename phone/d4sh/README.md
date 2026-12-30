# d4sh

t1ld3 on a little screen: a dashboard for a cheap 7-inch tablet in kiosk
mode, at <https://t1ld3.kaylamc.uk/d4sh/>. It signs into the same t1ld3
account as the desktop and phone apps, and controls Spotify on whatever
device is playing (an Echo, the laptop, a phone).

It's part of the phone site: the same plain JS modules, no build step, the
same service worker (`../sw.js`) and the same GitHub Pages deploy.

## Pages

Swipe between them or tap the tab bar. Each tablet keeps its own tab order
and hidden tabs (**settings**); home can't be hidden.

- **home**: the time, weather (with "rain from 16:00" when rain's likely
  later today), now playing, today's events and the first to-dos.
- **music**: big art and controls, volume, a sleep timer (15/30/60 min,
  then pause), **switch** to move what's playing to another device, and
  **playlists** (8 big buttons: the ones in your last 50 songs first, marked
  with a dot, then the rest of your library's order). Spotify's own
  playlists (song radios, Daily Mixes) can't be read by apps in development
  mode, even saved, so one played lately shows as **mix · <song – artist>**
  (the song last played from it) and still starts when tapped, if Spotify
  allows it. With nothing playing,
  it lists the devices to start on.
- **weather**: the next hours and days.
- **news**: this morning's BBC headlines (5 tech, 5 business, 3 Scotland,
  3 UK) with their one-line summaries, and a markets row. Tap a story to
  send it to the phone as a notification that opens the article.
- **to-do**, **habits**, **calendar**, **cookbook** (with a cooking mode,
  big timers, and a **timers** view for several at once, named or not: tap
  a preset or dial in a time, then +1 min, pause, restart or cancel each;
  recipe steps' timers show there too), **settings** (tab order, the theme, when to go calm, the
  weather city).

**Themes** (settings, per tablet): terminal (t1ld3's own look, the default),
CRT, paper, soft, bold and cute & pink. Each sets its own colours for day
and night, type and shapes.

A **wall note** (sent from the phone app's today page, the desktop's
`wall <note>`, or the note link below) opens big over everything with a
dog-clicker click. **keep** (or a tap anywhere) shrinks it to a small note in
the bottom right, which opens big again when tapped; **clear** takes it down
everywhere.

After a while untouched it goes **calm**: just the time and three quiet
lines. A tap wakes it back to the page it was on. The first time it's turned on or woken between 5am and noon, a
**morning view** comes first: weather, today's plans, what's left, the top
headlines and the markets. One tap goes home, and it shows once a day.
On weekdays the first time from 5pm to midnight, **welcome home** comes
first the same way: tonight's weather (down to how cold, and any rain),
what's left to do, and what's still on tonight and tomorrow.

## Setting up a tablet

Tested on a 2019 Amazon Fire 7 (Fire OS 7.3) with Fully Kiosk Browser.

1. Update the tablet and **Silk** first. Old browser engines can't run d4sh
   and show a blank page with just the tab bar's line.
2. In the Spotify dashboard (the desktop app's Spotify app), add
   `https://t1ld3.kaylamc.uk/d4sh/` under **Redirect URIs**, with the
   trailing slash, and **Save**.
3. Install **Fully Kiosk Browser** from fully-kiosk.com (the APK; the Fire
   needs "apps from unknown sources" allowed for Silk). Start URL
   `https://t1ld3.kaylamc.uk/d4sh`, keep the screen on, launch on boot,
   landscape.
4. Sign in with the t1ld3 account, then connect Spotify on the music page.
   An Echo shows up as a device once Spotify is linked in the Alexa app.

**After an update:** GitHub Pages lets browsers keep files for 10 minutes
and Fully keeps its own cache, so a new version can take a while to show.
Clear Fully's cache (Fully's menu → Settings → Advanced Web Settings) and
reload.

## How it works

- `js/main.js` builds the pages (`js/pages/*.js`, each exporting `name`,
  `watches`, `render`, maybe `tick`), handles swiping, calm mode, the
  morning view and every `data-action` button. `ctx.render(kind)` redraws
  the pages that watch that kind.
- `js/layout.js` holds this screen's own arrangement in localStorage (not
  synced). New pages go on the end of a saved order, before settings.
- `js/spotify.js` signs in with PKCE in the browser (no secret; the desktop
  app's client ID) and keeps the token in localStorage, with its `scope`.
  The playlist scopes came later, so an older sign-in gets a "reconnect
  spotify" link on the music page. `devices()` sorts by name, because
  Spotify lists them in no fixed order and the buttons would swap on every
  poll.
- `js/music.js` polls while visible: every 5 seconds with something
  playing, every 30 with nothing on or the screen calm (and soon after a
  song ends). Told to slow down (429), it stops for 30 seconds, doubling up
  to 8 minutes; only a second one in a row, or a failed tap, shows a
  message. The desktop app uses the same client ID, so both count towards
  Spotify's limit. `tests/music.mjs` tests the timing. It also holds the device
  list, the "starting on ..." and picker states, the sleep timer
  (localStorage `d4sh.sleep`) and the playlists. The sleep timer only fires
  while the tablet is on: timers stop when the screen is switched off.
- **News and markets** come from `news.json`, which
  `.github/scripts/news.mjs` writes while the site deploys. The browser
  can't read the BBC feeds itself (no CORS). The markets are the last two
  closes from Yahoo's unofficial chart API (no key); if it fails, the row
  is left out. `.github/workflows/phone.yml` deploys every morning after 7 UK
  time: GitHub can start scheduled runs hours late, so the cron fires a few
  times, and its `when` job (`.github/scripts/news-due.mjs`, tested by
  `tests/news.mjs`) lets one through if the live news is from before the
  last 7am in London. `news.json` is generated, never
  committed (it's in `.gitignore`).
- **Sending a story** calls the `push` edge function with `{title, body,
  url}`. The function only accepts https links, and the service worker
  opens a link to another site with `openWindow` instead of navigating the
  app. After changing the function, deploy it:
  `npx supabase functions deploy push --no-verify-jwt --yes`.
- **The note link** (`../note/`, at `https://t1ld3.kaylamc.uk/note/#<key>`)
  lets someone without a t1ld3 account put up a wall note. It calls the
  `wall` edge function with the key from after the `#` (browsers never
  send that part to the site); the function checks it against the
  `WALL_KEY` secret and writes only the `wall_note` setting of the
  `WALL_USER` account, with the service role. The page then asks every 10
  seconds (`{key, check: at}`) whether that note is still up, and shows
  "seen" once it's cleared (or "a newer note is up now"); the function
  never sends back any note's text. To set it up, or to turn an
  old link off, set a new key:
  `npx supabase secrets set WALL_KEY=<openssl rand -hex 24> WALL_USER=<user id> --yes`,
  then `npx supabase functions deploy wall --no-verify-jwt --yes`.
- **Notes arrive in seconds:** every 5 seconds while the screen is on,
  `checkWallNote` asks for just the note's `updated_at` and runs the full
  sync when it differs (everything else still syncs every minute).
- **The click** for a new note is synthesised with Web Audio (`clicker()` in
  `main.js`). `d4sh.note-heard` remembers the last note clicked for, so a
  reload is quiet and a note that came while the screen was off clicks
  when it wakes; `d4sh.note-kept` the last one shrunk, so an unread note is
  still big after a reload. The big note (`.note-big`, over calm and the
  morning view) takes its own taps: they don't wake calm. Browsers keep sound off until the page is touched, so
  after a reload it stays silent until the first tap.
- **Greetings**: the morning view (`js/morning.js`) and welcome home
  (`js/evening.js`), listed in `GREETINGS` in `main.js` with the hours each
  is for. One is shown on load, on `visibilitychange`, on waking from calm,
  or after a gap of more than 5 minutes between the 1-second ticks, since
  not every tablet reports the screen coming on. `d4sh.morning` and
  `d4sh.evening` in localStorage remember the day each was shown. Both draw
  into the `.morning` overlay and share its styles.
- **Themes** are `:root[data-style="<id>"]` blocks at the end of
  `d4sh.css` (ids in `STYLES` in `js/layout.js`; terminal has no
  `data-style`). Each sets the colour variables for day and, with
  `[data-theme="night"]`, night, then its own type and shapes. Canvases (the
  album art, calm's stars) read the colours from CSS (`themeColors()` in
  `common.js`); `--speck` gives a theme its own accent for them (and
  `!important` on `--accent` beats the preset `applyAccent` sets inline),
  and `--star-marks` its own starfield marks. Avoid `:is()`/`:where()` and
  newer CSS: Fully Kiosk uses the system WebView, which can lag behind Silk.
- New files must go in `SHELL` in `../sw.js`, or d4sh breaks offline.

## Testing locally

Serve `phone/` and open `http://127.0.0.1:<port>/d4sh/`:

```bash
cd phone && python3 -m http.server 8771 --bind 127.0.0.1
```

- `?page=<name>` opens on that page.
- `?api=<url>` and `?spotify=<url>` point it at stand-in servers for the
  t1ld3 API and Spotify. They only work on localhost and with a local
  server, so a link can't send a sign-in elsewhere. Spotify only allows
  `http` redirects for `127.0.0.1`, not `localhost`.
- For the news page, write a `news.json` first:
  `node .github/scripts/news.mjs phone/d4sh/news.json` (then delete it).
