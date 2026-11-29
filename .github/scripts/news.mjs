// The morning news for d4sh: a few stories from BBC News's RSS feeds,
// each with its one-line summary, plus the markets' last closing prices
// (from Yahoo Finance's unofficial chart API, no key), written as JSON
// next to the dashboard.
// Run while the phone site is deployed (.github/workflows/phone.yml), since
// browsers can't read the feeds directly (no CORS). Never fails the deploy:
// a feed that can't be fetched is just left out.
//
//   node .github/scripts/news.mjs phone/d4sh/news.json
import { writeFileSync } from "node:fs";

// [section, BBC feed, how many stories]; earlier sections win when the
// same story is in several feeds.
const FEEDS = [
  ["tech", "technology", 5],
  ["business", "business", 5],
  ["scotland", "scotland", 3],
  ["uk", "uk", 3],
];
// Older stories only fill in when there aren't enough recent ones.
const FRESH_HOURS = 36;
// [name shown, Yahoo symbol, whether it's an index (no currency sign)].
const MARKETS = [
  ["S&P 500", "^GSPC", true],
  ["Nasdaq", "^IXIC", true],
  ["JPMorgan", "JPM", false],
  ["Nvidia", "NVDA", false],
  ["Apple", "AAPL", false],
  ["Microsoft", "MSFT", false],
];

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
function decode(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(\w+|#39);/g, (whole, name) => ENTITIES[name] ?? whole);
}

function field(item, tag) {
  const match = item.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return match ? decode(match[1]).replace(/\s+/g, " ").trim() : "";
}

function parse(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    title: field(item, "title"),
    summary: field(item, "description"),
    // The same story keeps its address across feeds; tracking bits differ.
    key: field(item, "link").split(/[?#]/)[0],
    link: field(item, "link").split(/[?#]/)[0],
    published: new Date(field(item, "pubDate")).toISOString(),
  })).filter((story) => story.title && story.key);
}

async function fetchFeed(feed) {
  const response = await fetch(`https://feeds.bbci.co.uk/news/${feed}/rss.xml`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${feed}: HTTP ${response.status}`);
  return parse(await response.text());
}

const seen = new Set();
const sections = [];
const freshSince = Date.now() - FRESH_HOURS * 3600 * 1000;
for (const [name, feed, count] of FEEDS) {
  let stories;
  try {
    stories = await fetchFeed(feed);
  } catch (error) {
    console.warn(`skipped ${name}: ${error.message}`);
    continue;
  }
  // The same story can be listed twice under different addresses, so
  // match on the headline too.
  const unseen = stories.filter((story) => !seen.has(story.key) && !seen.has(story.title.toLowerCase()));
  const fresh = unseen.filter((story) => Date.parse(story.published) >= freshSince);
  const picked = [];
  for (const story of [...fresh, ...unseen.filter((story) => !fresh.includes(story))]) {
    if (picked.length === count || seen.has(story.key) || seen.has(story.title.toLowerCase())) continue;
    picked.push(story);
    seen.add(story.key);
    seen.add(story.title.toLowerCase());
  }
  sections.push({ name, items: picked.map(({ title, summary, link, published }) => ({ title, summary, link, published })) });
}

// The last close and the change on the close before. Yahoo's chart API is
// unofficial: if it stops answering, the markets row just goes away.
async function fetchMarket([name, symbol, index]) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (d4sh news)" }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = (await response.json())?.chart?.result?.[0];
  const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter((value) => typeof value === "number");
  const times = result?.timestamp ?? [];
  if (closes.length < 2) throw new Error("not enough prices");
  const [previous, last] = closes.slice(-2);
  return {
    name,
    price: Math.round(last * 100) / 100,
    change: Math.round(((last - previous) / previous) * 1000) / 10,
    currency: index ? null : result.meta?.currency ?? null,
    day: times.length ? new Date(times[times.length - 1] * 1000).toISOString().slice(0, 10) : null,
  };
}

const markets = [];
for (const market of MARKETS) {
  try {
    markets.push(await fetchMarket(market));
  } catch (error) {
    console.warn(`skipped ${market[0]}: ${error.message}`);
  }
}

const out = process.argv[2] ?? "news.json";
writeFileSync(out, JSON.stringify({ updated: new Date().toISOString(), source: "BBC News", sections, markets }, null, 1));
console.log(`wrote ${out}: ${sections.map((section) => `${section.name} ${section.items.length}`).join(", ")}, markets ${markets.length}`);
