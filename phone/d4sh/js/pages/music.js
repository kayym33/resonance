// The music page: big art, the controls and the volume.
import { paintArt, trail } from "../common.js";
import { musicHtml, sleepLeft, tickMeter } from "./overview.js";

const ART_SIZE = 420;

export const name = "music";
export const watches = new Set(["music", "setting"]);

export function render(ctx, el) {
  el.innerHTML = `
    ${trail(["music"])}
    <section class="tile music big">${musicHtml(ctx, { cells: 20, big: true })}</section>`;
  const canvas = el.querySelector("canvas.art");
  if (canvas) paintArt(ctx, canvas, ART_SIZE);
}

export function tick(ctx, el) {
  tickMeter(ctx, el);
  const left = el.querySelector(".sleep .left");
  if (left && ctx.music.sleepAt) left.textContent = sleepLeft(ctx);
}
