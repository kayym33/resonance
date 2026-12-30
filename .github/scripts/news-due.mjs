// Whether the morning deploy should go ahead (.github/workflows/phone.yml):
// yes when the news on the site is from before the last 7am in London.
// Going by the news itself, not the time, means a run GitHub starts hours
// late still counts, and the spare ones after it do nothing.
//
//   node .github/scripts/news-due.mjs   (prints go=true or go=false)
import { pathToFileURL } from "node:url";

const NEWS_URL = "https://t1ld3.kaylamc.uk/d4sh/news.json";
const NEWS_HOUR = 7;

// The day a moment's news belongs to: its date in London, where a day
// starts at 7am.
function newsDay(moment) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
    }).formatToParts(moment).map(({ type, value }) => [type, Number(value)]),
  );
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour - NEWS_HOUR)).toISOString().slice(0, 10);
}

// news: the site's news.json, or null if it couldn't be read.
export function newsDue(news, now = new Date()) {
  const updated = new Date(news?.updated ?? NaN);
  // No stories means every feed failed last time: try again.
  if (Number.isNaN(updated.getTime()) || !news.sections?.length) return true;
  return newsDay(updated) < newsDay(now);
}

async function liveNews() {
  try {
    // A new address each time, so no cache answers with an old copy.
    const response = await fetch(`${NEWS_URL}?at=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`go=${newsDue(await liveNews())}`);
}
