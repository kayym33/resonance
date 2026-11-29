// The news page: this morning's BBC headlines, each with its one-line
// summary, by section. news.json is written when the site is deployed,
// every morning at 7 (.github/scripts/news.mjs). Tapping a story sends it
// to the phone app as a notification that opens the article.
import { esc } from "../../../js/ui.js";
import { marketsHtml, pad, trail } from "../common.js";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export const name = "news";
export const watches = new Set(["news"]);

function updatedLabel(iso) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const today = new Date().toDateString() === when.toDateString();
  return `${today ? "today" : DAYS[when.getDay()]} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
}

function storyHtml(ctx, item) {
  const { sending, sent } = ctx.news;
  const state = item.link === sending ? "sending to your phone..." : item.link === sent?.link ? sent.message : "";
  const inner = `<strong>${esc(item.title)}</strong>${item.summary ? `<span>${esc(item.summary)}</span>` : ""}${state ? `<em>${esc(state)}</em>` : ""}`;
  return item.link
    ? `<li><button type="button" class="story" data-action="news-send" data-link="${esc(item.link)}">${inner}</button></li>`
    : `<li><div class="story">${inner}</div></li>`;
}

function sectionHtml(ctx, section) {
  return `
    <section class="news-section">
      <span class="label">${esc(section.name)}</span>
      <ul>${section.items.map((item) => storyHtml(ctx, item)).join("")}</ul>
    </section>`;
}

export function render(ctx, el) {
  const scrolled = el.querySelector(".news")?.scrollTop ?? 0;
  const { data, error } = ctx.news;
  const sections = data?.sections?.filter((section) => section.items.length) ?? [];
  el.innerHTML = `
    ${trail(["news"])}
    ${data ? `<p class="summary muted">${esc(data.source ?? "")} · updated ${esc(updatedLabel(data.updated))} · tap a story to read it on your phone</p>` : ""}
    ${marketsHtml(data?.markets)}
    ${sections.length
      ? `<div class="news scroll">${sections.map((section) => sectionHtml(ctx, section)).join("")}</div>`
      : `<p class="none big-none">${esc(error || (data ? "no news this morning" : "getting the news..."))}</p>`}`;
  const list = el.querySelector(".news");
  if (list) list.scrollTop = scrolled;
}
