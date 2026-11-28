// The to-do page: every open to-do, in two columns; tap to tick.
import { esc } from "../../../js/ui.js";
import { openTasks, taskRow, trail } from "../common.js";

export const name = "to-do";
export const watches = new Set(["task"]);

export function render(ctx, el) {
  const left = openTasks(ctx);
  const done = ctx.data.tasks().length - left.length;
  el.innerHTML = `
    ${trail(["to-do"])}
    <p class="summary"><strong>${esc(left.length)}</strong> left · ${esc(done)} done</p>
    ${left.length ? `<ul class="task-list scroll">${left.map(taskRow).join("")}</ul>` : `<p class="none big-none">all done ~</p>`}`;
}
