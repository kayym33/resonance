// The weather page: now, the next hours and the next days. Also the city
// form, used here and on the overview.
import { dayLabel } from "../../../js/events.js";
import { esc, today } from "../../../js/ui.js";
import { trail } from "../common.js";

export const name = "weather";
export const watches = new Set(["weather", "setting"]);

export function cityForm(ctx) {
  return `
    <form data-form="city" class="city">
      <input name="city" placeholder="your city" autocomplete="off">
      <button type="submit" class="solid">set</button>
      ${ctx.place() ? `<button type="button" data-action="city-cancel">x</button>` : ""}
    </form>
    ${ctx.weather.error ? `<p class="error">${esc(ctx.weather.error)}</p>` : ""}`;
}

const rain = (chance) => (chance === null || chance === undefined ? "" : `${chance}%`);

export function render(ctx, el) {
  const { data: weather, error, editing } = ctx.weather;
  let body;
  if (editing || !ctx.place()) {
    body = `<div class="weather-now">${cityForm(ctx)}</div>`;
  } else if (!weather) {
    body = `<p class="muted">${esc(error || "getting the weather...")}</p>`;
  } else {
    const day = today();
    body = `
      <div class="weather-now">
        <pre class="icon" aria-hidden="true">${esc(weather.icon.join("\n"))}</pre>
        <div class="temp">${esc(weather.temperature)}°</div>
        <div class="what">${esc(weather.description)}</div>
        <div class="more">feels ${esc(weather.feelsLike)}° · hi ${esc(weather.high)} · lo ${esc(weather.low)}</div>
        <div class="more">sunrise ${esc(weather.sunrise.slice(11, 16))} · sunset ${esc(weather.sunset.slice(11, 16))}</div>
        <div class="more"><button type="button" class="link" data-action="city-edit">${esc(weather.location)}</button></div>
      </div>
      <div class="forecast">
        <span class="label">next hours</span>
        <ul class="hours">${weather.hours.map((hour) => `
          <li><span class="when">${esc(hour.time)}</span><span class="deg">${esc(hour.temperature)}°</span><span class="text">${esc(hour.description)}</span><span class="rain">${esc(rain(hour.rain))}</span></li>`).join("")}
        </ul>
        <span class="label">next days</span>
        <ul class="days">${weather.days.map((forecast) => `
          <li><span class="when">${esc(dayLabel(forecast.day, day))}</span><span class="deg">${esc(forecast.high)}° / ${esc(forecast.low)}°</span><span class="text">${esc(forecast.description)}</span><span class="rain">${esc(rain(forecast.rain))}</span></li>`).join("")}
        </ul>
      </div>`;
  }
  el.innerHTML = `${trail(["weather"])}<div class="weather-page">${body}</div>`;
}
