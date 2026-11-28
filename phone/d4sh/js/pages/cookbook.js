// The cookbook page: every recipe, one recipe, and cooking mode (one step
// at a time, with "you'll need" and timers). Recipes come from the phone's
// port of recipes.py, so amounts scale the same way everywhere. In cooking
// mode a swipe changes step instead of page.
import { cookedLabel, factor, formatDuration, ingredientsForStep, SERVING_CHOICES, stepTimer, summary } from "../../../js/recipes.js";
import { formatClock } from "../../../js/timers.js";
import { esc, today } from "../../../js/ui.js";
import { trail } from "../common.js";

export const name = "cookbook";
export const watches = new Set(["recipe", "timers"]);

const state = { view: "list", id: null, step: 0, servings: 2 };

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
    ${trail(["cookbook"])}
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
    ${trail(["cookbook", "cook-list"], [recipe.title])}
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
    ${trail(["cookbook", "cook-list"], [recipe.title, "cook-recipe"], ["cooking"])}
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
        <span class="clock">${esc(done ? "done!" : formatClock((timer.endsAt - Date.now()) / 1000))}</span>
        <span class="what">step ${esc(timer.stepNumber)} timer${done ? " · tap to clear" : ""}</span>
      </div>`;
  }).join("");
}

// The countdowns tick without redrawing the page under your finger.
export function tick(ctx, el) {
  for (const box of el.querySelectorAll(".big-timer:not(.done)")) {
    const timer = ctx.timers.list.find((candidate) => candidate.id === box.dataset.timer);
    if (timer) box.querySelector(".clock").textContent = formatClock((timer.endsAt - Date.now()) / 1000);
  }
}

export function render(ctx, el) {
  const recipe = state.id ? ctx.data.recipe(state.id) : null;
  if (!recipe) state.view = "list";
  if (state.view === "cooking" && !recipe.steps.length) state.view = "recipe";
  el.innerHTML = state.view === "list" ? renderList(ctx)
    : state.view === "recipe" ? renderRecipe(ctx, recipe)
      : renderCooking(ctx, recipe);
  el.classList.toggle("cooking-mode", state.view === "cooking");
}

// Cooking mode takes the swipes, and stops the dashboard wandering home.
export function onSwipe(ctx, direction) {
  if (state.view !== "cooking") return false;
  step(ctx, direction);
  return true;
}

export function busy() {
  return state.view === "cooking";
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
  "cook-finish"(ctx) {
    const recipe = ctx.data.recipe(state.id);
    state.view = "recipe";
    if (recipe) ctx.data.saveRecipe({ ...recipe, last_cooked: today() });
    ctx.render("recipe");
  },
};
