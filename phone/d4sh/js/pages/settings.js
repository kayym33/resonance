// The settings page, always the last tab: the tabs' order and which show,
// the theme, how soon it goes calm, and this screen's weather city. All of
// it stays on this device (layout.js); the city too (d4sh.city).
import { esc } from "../../../js/ui.js";
import { CALM_CHOICES, HOME, moved, STYLES, toggled } from "../layout.js";
import { trail } from "../common.js";

export const name = "settings";
export const watches = new Set(["layout", "weather", "setting"]);

export function render(ctx, el) {
  const { order, hidden, calm, style } = ctx.layout;
  const rows = order.map((page, index) => {
    const off = hidden.includes(page);
    return `
      <li class="${off ? "off" : ""}">
        <span class="tab-name">${esc(page)}</span>
        <span class="spacer"></span>
        ${page === HOME
          ? `<span class="muted always">always on</span>`
          : `<button type="button" class="chip${off ? "" : " on"}" data-action="settings-toggle" data-page="${esc(page)}">${off ? "hidden" : "shown"}</button>`}
        <button type="button" class="arrow" data-action="settings-move" data-page="${esc(page)}" data-by="-1" aria-label="move ${esc(page)} up"${index === 0 ? " disabled" : ""}>^</button>
        <button type="button" class="arrow" data-action="settings-move" data-page="${esc(page)}" data-by="1" aria-label="move ${esc(page)} down"${index === order.length - 1 ? " disabled" : ""}>v</button>
      </li>`;
  }).join("");
  const place = ctx.place();
  const own = ctx.ownCity();
  el.innerHTML = `
    ${trail(["settings"])}
    <div class="settings">
      <section>
        <span class="label">tabs</span>
        <p class="hint">the order they sit in along the bottom. settings always comes last.</p>
        <ul class="tab-list">${rows}</ul>
      </section>
      <section>
        <span class="label">theme</span>
        <p class="hint">the look of this screen: colours, type and shapes.</p>
        <select class="theme-select" data-change="settings-style" data-noswipe aria-label="theme">${STYLES.map(([id, label]) => `
          <option value="${esc(id)}"${id === style ? " selected" : ""}>${esc(label)}${id === "terminal" ? " (default)" : ""}</option>`).join("")}
        </select>

        <span class="label gap">go calm after</span>
        <p class="hint">untouched this long, it shows just the time and a few quiet lines. a tap wakes it to home. never while cooking.</p>
        <div class="chips">${CALM_CHOICES.map(([seconds, label]) => `
          <button type="button" class="chip${seconds === calm ? " on" : ""}" data-action="settings-calm" data-value="${seconds}">${esc(label)}</button>`).join("")}
        </div>

        <span class="label gap">weather city</span>
        <p class="hint">${place
          ? `now: <strong>${esc(place.name)}</strong> ${own ? "(this screen only)" : "(from your desktop)"}`
          : "not set yet"}</p>
        <form data-form="city" class="city">
          <input name="city" placeholder="change city" autocomplete="off">
          <button type="submit" class="solid">set</button>
        </form>
        ${ctx.weather.error ? `<p class="error">${esc(ctx.weather.error)}</p>` : ""}
        ${own ? `<button type="button" class="link" data-action="settings-desktop-city">use the desktop's city instead</button>` : ""}
      </section>
    </div>`;
}

export const actions = {
  "settings-move": (ctx, target) => ctx.setLayout(moved(ctx.layout, target.dataset.page, Number(target.dataset.by))),
  "settings-toggle": (ctx, target) => ctx.setLayout(toggled(ctx.layout, target.dataset.page)),
  "settings-calm": (ctx, target) => ctx.setLayout({ ...ctx.layout, calm: Number(target.dataset.value) }),
  "settings-style": (ctx, target) => ctx.setLayout({ ...ctx.layout, style: target.value }),
  "settings-desktop-city": (ctx) => ctx.clearOwnCity(),
};
