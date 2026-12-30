// The cookbook page: every recipe, one recipe, cooking mode (one step at a
// time, with "you'll need" and timers), and a timers view for as many
// timers at once as you like, recipe or not. Recipes come from the phone's
// port of recipes.py, so amounts scale the same way everywhere. In cooking
// mode a swipe changes step instead of page.
import { cookedLabel, factor, formatDuration, ingredientsForStep, SERVING_CHOICES, stepTimer, summary } from "../../../js/recipes.js";
import { formatClock, secondsLeft, timerLabel } from "../../../js/timers.js";
import { esc, today } from "../../../js/ui.js";
import { trail } from "../common.js";

export const name = "cookbook";
export const watches = new Set(["recipe", "timers"]);

// view: "list", "recipe", "cooking" or "timers"; back: the view the timers
// were opened from; custom: seconds on the timers view's own-time dial;
// timerName: what's typed there, kept across redraws.
const state = { view: "list", id: null, step: 0, servings: 2, back: "list", custom: 5 * 60, timerName: "" };

const PRESET_MINUTES = [1, 3, 5, 10, 15, 20, 30, 45];
const DIAL_STEPS = [[-300, "-5m"], [-60, "-1m"], [-10, "-10s"], [10, "+10s"], [60, "+1m"], [300, "+5m"]];
const DIAL_LIMITS = [10, 12 * 60 * 60];
const TIMERS_LINK = `<button type="button" class="link" data-action="timers-open">timers ›</button>`;

function recipes(ctx) {
  return ctx.data.recipes().sort((a, b) => Number(b.favourite) - Number(a.favourite));
}

function picker(selected) {
  return `<span class="picker"><span class="muted">for</span>${SERVING_CHOICES.map((choice) => `
    <button type="button" class="chip${choice === selected ? " on" : ""}" data-action="cook-servings" data-value="${choice}">${choice}</button>`).join("")}</span>`;
}

function renderList(ctx) {
  const list = recipes(ctx);
  return `
    ${trail(["cookbook"], TIMERS_LINK)}
    ${list.length
      ? `<ul class="recipe-grid scroll">${list.map((recipe) => `
          <li><button type="button" class="recipe-card" data-action="cook-open" data-id="${esc(recipe.id)}">
            <span class="title">${recipe.favourite ? `<span class="star">★</span> ` : ""}${esc(recipe.title)}</span>
            <span class="muted">${esc(summary(recipe) || " ")}</span>
          </button></li>`).join("")}</ul>`
      : `<p class="none big-none">no recipes yet ~ add them on the phone or desktop</p>`}`;
}

function renderRecipe(ctx, recipe) {
  const scale = factor(recipe, state.servings);
  return `
    ${trail(["cookbook", "cook-list"], [recipe.title], TIMERS_LINK)}
    <div class="recipe-head">
      <span class="muted">${esc([summary(recipe), cookedLabel(recipe.last_cooked, today())].filter(Boolean).join("  ·  "))}</span>
      <span class="spacer"></span>
      ${picker(state.servings)}
      <button type="button" class="star-button${recipe.favourite ? " on" : ""}" data-action="cook-favourite" aria-label="favourite">${recipe.favourite ? "★" : "☆"}</button>
      ${recipe.steps.length ? `<button type="button" class="solid" data-action="cook-start">cook -&gt;</button>` : ""}
    </div>
    <div class="recipe-body">
      <div class="scroll">
        <span class="label">ingredients</span>
        <ul class="ingredients">${recipe.ingredients.map((item) => `<li>${esc(item.format(scale))}</li>`).join("") || `<li class="muted">none listed</li>`}</ul>
        ${recipe.notes ? `<span class="label">notes</span><p class="notes">${esc(recipe.notes)}</p>` : ""}
      </div>
      <div class="scroll">
        <span class="label">steps</span>
        <ol class="steps">${recipe.steps.map((step, index) => `<li><span class="number">${index + 1}</span><span>${esc(step)}</span></li>`).join("") || `<li class="muted">no steps</li>`}</ol>
      </div>
    </div>`;
}

function renderCooking(ctx, recipe) {
  state.step = Math.max(0, Math.min(state.step, recipe.steps.length - 1));
  const step = recipe.steps[state.step];
  const last = state.step === recipe.steps.length - 1;
  const scale = factor(recipe, state.servings);
  const needed = ingredientsForStep(recipe, step);
  const seconds = stepTimer(step);
  const dots = recipe.steps.map((_, index) => (index <= state.step ? "■" : "□")).join(" ");
  const start = seconds && !ctx.timers.running(recipe.id, state.step + 1)
    ? `<button type="button" data-action="cook-timer" data-seconds="${seconds}">start ${esc(formatDuration(seconds))} timer</button>`
    : "";
  return `
    ${trail(["cookbook", "cook-list"], [recipe.title, "cook-recipe"], ["cooking"], TIMERS_LINK)}
    <div class="recipe-head">
      <span class="label">step ${state.step + 1} of ${recipe.steps.length}  <span class="step-dots">${dots}</span></span>
      <span class="spacer"></span>
      ${picker(state.servings)}
    </div>
    <div class="cooking">
      <div class="cook-main">
        <p class="step">${esc(step)}</p>
        <div class="timer-row">${start}${bigTimers(ctx, recipe)}</div>
        <p class="next-step">${last ? "last step" : `next: ${esc(recipe.steps[state.step + 1])}`}</p>
      </div>
      <div class="cook-side">
        ${needed.length ? `<span class="label">you'll need</span><ul class="ingredients">${needed.map((item) => `<li>${esc(item.format(scale))}</li>`).join("")}</ul>` : ""}
      </div>
    </div>
    <div class="cook-buttons">
      <span class="muted">swipe or tap</span>
      <span class="spacer"></span>
      ${state.step > 0 ? `<button type="button" data-action="cook-step" data-by="-1">&lt;- back</button>` : ""}
      ${last
        ? `<button type="button" class="solid" data-action="cook-finish">done ~</button>`
        : `<button type="button" class="solid" data-action="cook-step" data-by="1">next -&gt;</button>`}
    </div>`;
}

// This recipe's timers, big: counting down, then "done!" (tap to clear).
// A running one isn't a button, so a stray tap can't cancel it.
function bigTimers(ctx, recipe) {
  return ctx.timers.list.filter((timer) => timer.recipeId === recipe.id).map((timer) => {
    const done = Boolean(timer.doneAt);
    const attributes = done ? `role="button" tabindex="0" data-action="timer-dismiss" data-id="${esc(timer.id)}"` : "";
    return `
      <div class="big-timer${done ? " done" : ""}" data-timer="${esc(timer.id)}" ${attributes}>
        <span class="clock">${esc(done ? "done!" : formatClock(secondsLeft(timer)))}</span>
        <span class="what">step ${esc(timer.stepNumber)} timer${done ? " · tap to clear" : timer.pausedLeft != null ? " · paused" : ""}</span>
      </div>`;
  }).join("");
}

// The timers view: set one on the left (a preset starts straight away),
// everything that's running on the right, recipe steps' timers included.
function renderTimers(ctx) {
  return `
    ${trail(["cookbook", "cook-list"], ["timers"], `<button type="button" class="link" data-action="timers-back">‹ back</button>`)}
    <div class="timers-view">
      <div class="timer-new">
        <label class="label" for="timer-name">name (optional)</label>
        <input id="timer-name" type="text" maxlength="24" autocomplete="off" enterkeyhint="done" placeholder="pasta" value="${esc(state.timerName)}">
        <span class="label">tap to start</span>
        <div class="timer-presets">${PRESET_MINUTES.map((minutes) => `
          <button type="button" data-action="timer-start" data-seconds="${minutes * 60}">${minutes} min</button>`).join("")}</div>
        <span class="label">or your own time</span>
        <div class="timer-own">
          <span class="clock">${formatClock(state.custom)}</span>
          <button type="button" class="solid" data-action="timer-start" data-seconds="${state.custom}">start</button>
        </div>
        <div class="timer-dial">${DIAL_STEPS.map(([by, label]) => `
          <button type="button" class="chip" data-action="timer-dial" data-by="${by}">${label}</button>`).join("")}</div>
      </div>
      <div class="timer-list scroll" data-drawn="${esc(timersDrawn(ctx))}">${timerRows(ctx)}</div>
    </div>`;
}

function timerRows(ctx) {
  if (!ctx.timers.list.length) return `<p class="none">no timers running ~</p>`;
  return `<ul>${ctx.timers.list.map((timer) => {
    const done = Boolean(timer.doneAt);
    const paused = !done && timer.pausedLeft != null;
    const button = (action, label, extra = "") => `<button type="button" data-action="${action}" data-id="${esc(timer.id)}"${extra}>${label}</button>`;
    return `
      <li class="timer-line${done ? " done" : paused ? " paused" : ""}" data-timer="${esc(timer.id)}">
        <div class="timer-what">
          <span class="clock">${esc(done ? "done!" : formatClock(secondsLeft(timer)))}</span>
          <span class="name">${esc(timerLabel(timer))}${paused ? " · paused" : ""}</span>
        </div>
        <div class="timer-buttons">
          ${button("timer-extend", "+1 min")}
          ${done ? "" : button("timer-pause", paused ? "resume" : "pause")}
          ${timer.seconds ? button("timer-restart", "restart") : ""}
          ${button("timer-dismiss", done ? "clear" : "x", done ? "" : ` aria-label="cancel"`)}
        </div>
      </li>`;
  }).join("")}</ul>`;
}

// Which timers are drawn, and as what: running, paused or done.
function timersDrawn(ctx) {
  return ctx.timers.list.map((timer) => `${timer.id}:${timer.doneAt ? "done" : timer.pausedLeft != null ? "paused" : "on"}`).join(",");
}

// The countdowns tick without redrawing the page under your finger.
export function tick(ctx, el) {
  // The page isn't redrawn while a name is being typed, so a timer that
  // ends meanwhile is caught here.
  const list = el.querySelector(".timer-list");
  if (list && list.dataset.drawn !== timersDrawn(ctx)) {
    list.dataset.drawn = timersDrawn(ctx);
    list.innerHTML = timerRows(ctx);
  }
  for (const box of el.querySelectorAll(".big-timer:not(.done), .timer-line:not(.done)")) {
    const timer = ctx.timers.list.find((candidate) => candidate.id === box.dataset.timer);
    if (timer && !timer.doneAt) box.querySelector(".clock").textContent = formatClock(secondsLeft(timer));
  }
}

export function render(ctx, el) {
  const recipe = state.id ? ctx.data.recipe(state.id) : null;
  if (state.view === "timers") {
    const typed = el.querySelector("#timer-name");
    if (typed) state.timerName = typed.value;
    const scrolled = el.querySelector(".timer-list")?.scrollTop ?? 0;
    el.innerHTML = renderTimers(ctx);
    el.querySelector(".timer-list").scrollTop = scrolled;
    el.classList.remove("cooking-mode");
    return;
  }
  if (!recipe) state.view = "list";
  if (state.view === "cooking" && !recipe.steps.length) state.view = "recipe";
  el.innerHTML = state.view === "list" ? renderList(ctx)
    : state.view === "recipe" ? renderRecipe(ctx, recipe)
      : renderCooking(ctx, recipe);
  el.classList.toggle("cooking-mode", state.view === "cooking");
}

// Cooking mode takes the swipes.
export function onSwipe(ctx, direction) {
  if (state.view !== "cooking") return false;
  step(ctx, direction);
  return true;
}

export function keepsSwipes() {
  return state.view === "cooking";
}

// Cooking, or timers left up while they run, stops the dashboard going calm.
export function busy(ctx) {
  return state.view === "cooking" || (state.view === "timers" && ctx.timers.list.length > 0);
}

// The timers' buttons: put the keyboard away first, because a page with
// its input focused isn't redrawn.
function redrawTimers(ctx) {
  document.activeElement?.blur();
  ctx.render("timers");
}

function step(ctx, by) {
  const recipe = ctx.data.recipe(state.id);
  if (!recipe) return;
  state.step = Math.max(0, Math.min(recipe.steps.length - 1, state.step + by));
  ctx.render("recipe");
}

export const actions = {
  "cook-open"(ctx, target) {
    const recipe = ctx.data.recipe(target.dataset.id);
    if (!recipe) return;
    state.id = recipe.id;
    state.view = "recipe";
    state.step = 0;
    state.servings = recipe.servings;
    ctx.render("recipe");
  },
  "cook-list"(ctx) {
    state.view = "list";
    ctx.render("recipe");
  },
  "cook-recipe"(ctx) {
    state.view = "recipe";
    ctx.render("recipe");
  },
  "cook-start"(ctx) {
    state.view = "cooking";
    state.step = 0;
    ctx.render("recipe");
  },
  "cook-step"(ctx, target) {
    step(ctx, Number(target.dataset.by));
  },
  "cook-servings"(ctx, target) {
    state.servings = Number(target.dataset.value);
    ctx.render("recipe");
  },
  "cook-favourite"(ctx) {
    const recipe = ctx.data.recipe(state.id);
    if (recipe) ctx.data.saveRecipe({ ...recipe, favourite: !recipe.favourite });
  },
  "cook-timer"(ctx, target) {
    const recipe = ctx.data.recipe(state.id);
    if (!recipe) return;
    ctx.timers.start(recipe, state.step + 1, recipe.steps[state.step], Number(target.dataset.seconds));
    ctx.render("recipe");
  },
  "timers-open"(ctx) {
    state.back = state.view;
    state.view = "timers";
    ctx.render("timers");
  },
  "timers-back"(ctx) {
    document.activeElement?.blur();
    state.view = state.back;
    ctx.render("recipe");
  },
  "timer-start"(ctx, target) {
    const input = document.querySelector("#timer-name");
    const name = input.value;
    input.value = "";
    ctx.timers.startNamed(name, Number(target.dataset.seconds));
    redrawTimers(ctx);
  },
  "timer-dial"(ctx, target) {
    state.custom = Math.max(DIAL_LIMITS[0], Math.min(DIAL_LIMITS[1], state.custom + Number(target.dataset.by)));
    redrawTimers(ctx);
  },
  "timer-pause"(ctx, target) {
    ctx.timers.togglePause(target.dataset.id);
    redrawTimers(ctx);
  },
  "timer-extend"(ctx, target) {
    ctx.timers.extend(target.dataset.id, 60);
    redrawTimers(ctx);
  },
  "timer-restart"(ctx, target) {
    ctx.timers.restart(target.dataset.id);
    redrawTimers(ctx);
  },
  "cook-finish"(ctx) {
    const recipe = ctx.data.recipe(state.id);
    state.view = "recipe";
    if (recipe) ctx.data.saveRecipe({ ...recipe, last_cooked: today() });
    ctx.render("recipe");
  },
};
