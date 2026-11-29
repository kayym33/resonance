// The news page: this morning's BBC headlines, each with its one-line
// summary, by section. news.json is written when the site is deployed,
// every morning at 7 (.github/scripts/news.mjs).
import { esc } from "../../../js/ui.js";
import { pad, trail } from "../common.js";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export const name = "news";
export const watches = new Set(["news"]);

function updatedLabel(iso) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const today = new Date().toDateString() === when.toDateString();
  return `${today ? "today" : DAYS[when.getDay()]} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
}

function sectionHtml(section) {
  if (!section.items.length) return "";
  return `
    <section class="news-section">
      <span class="label">${esc(section.name)}</span>
      <ul>${section.items.map((item) => `
        <li><strong>${esc(item.title)}</strong>${item.summary ? `<span>${esc(item.summary)}</span>` : ""}</li>`).join("")}
      </ul>
    </section>`;
}

export function render(ctx, el) {
  const { data, error } = ctx.news;
  const sections = data?.sections?.filter((section) => section.items.length) ?? [];
  el.innerHTML = `
    ${trail(["news"])}
    ${data ? `<p class="summary muted">${esc(data.source ?? "")} · updated ${esc(updatedLabel(data.updated))}</p>` : ""}
    ${sections.length
      ? `<div class="news scroll">${sections.map(sectionHtml).join("")}</div>`
      : `<p class="none big-none">${esc(error || (data ? "no news this morning" : "getting the news..."))}</p>`}`;
}
