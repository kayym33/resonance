// Cooking timers. iOS pauses a home-screen app as soon as it's in the
// background, so each timer also asks the server to push a notification
// when it ends (scheduled_pushes); the countdown on screen is for while
// the app is open. Timers are saved, so they survive the app closing.
// A timer belongs to a recipe step, or has just a name (d4sh's timers view).
import { formatDuration } from "./recipes.js";
import { shorten, uuid } from "./ui.js";

const TIMERS_KEY = "t1ld3.timers";
// A finished timer stays on screen this long, then clears itself.
const DONE_LINGER_MS = 5 * 60 * 1000;

export function formatClock(seconds) {
  seconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${String(minutes).padStart(2, "0")}:${rest}`;
}

// Seconds left. A paused timer keeps what it had (pausedLeft, in ms).
export function secondsLeft(timer, now = Date.now()) {
  if (timer.doneAt) return 0;
  return (timer.pausedLeft ?? timer.endsAt - now) / 1000;
}

export function timerLabel(timer) {
  return timer.name ?? `${timer.recipeTitle} · step ${timer.stepNumber}`;
}

export class Timers {
  constructor(cloud) {
    this.cloud = cloud;
    try {
      this.list = JSON.parse(localStorage.getItem(TIMERS_KEY)) ?? [];
    } catch {
      this.list = [];
    }
    this.listeners = [];
    // The last push request for each timer, so they reach the server in order.
    this.pushes = new Map();
    setInterval(() => this.tick(), 1000);
  }

  save() {
    localStorage.setItem(TIMERS_KEY, JSON.stringify(this.list));
  }

  start(recipe, stepNumber, step, seconds) {
    return this.add({ recipeId: recipe.id, recipeTitle: recipe.title, stepNumber, step }, seconds);
  }

  // A timer of its own, with no recipe. Without a name it's "timer 1",
  // "timer 2" and so on: the first number not on show.
  startNamed(name, seconds) {
    const taken = new Set(this.list.map((timer) => timer.name));
    let number = 1;
    while (taken.has(`timer ${number}`)) number += 1;
    return this.add({ name: name.trim() || `timer ${number}` }, seconds);
  }

  add(details, seconds) {
    const timer = { id: uuid(), ...details, seconds, endsAt: Date.now() + seconds * 1000, pausedLeft: null, doneAt: null };
    this.list.push(timer);
    this.updated(timer);
    return timer;
  }

  // Pauses a running timer, or carries on with a paused one.
  togglePause(id) {
    const timer = this.list.find((item) => item.id === id);
    if (!timer || timer.doneAt) return;
    if (timer.pausedLeft == null) {
      timer.pausedLeft = Math.max(0, timer.endsAt - Date.now());
    } else {
      timer.endsAt = Date.now() + timer.pausedLeft;
      timer.pausedLeft = null;
    }
    this.updated(timer);
  }

  // More time. A finished timer starts again with just the extra.
  extend(id, seconds) {
    const timer = this.list.find((item) => item.id === id);
    if (!timer) return;
    if (timer.doneAt) {
      timer.doneAt = null;
      timer.endsAt = Date.now() + seconds * 1000;
    } else if (timer.pausedLeft != null) {
      timer.pausedLeft += seconds * 1000;
    } else {
      timer.endsAt += seconds * 1000;
    }
    this.updated(timer);
  }

  // The whole time again, from now. (Timers saved by an older version
  // don't know how long they were.)
  restart(id) {
    const timer = this.list.find((item) => item.id === id);
    if (!timer?.seconds) return;
    timer.endsAt = Date.now() + timer.seconds * 1000;
    timer.pausedLeft = null;
    timer.doneAt = null;
    this.updated(timer);
  }

  updated(timer) {
    this.save();
    this.changed();
    if (timer.pausedLeft != null) {
      this.push(timer.id, () => this.cloud.cancelPush(timer.id));
      return;
    }
    const { id, endsAt } = timer;
    const title = `${timer.name ?? timer.recipeTitle}: timer done`;
    const body = timer.name ? formatDuration(timer.seconds) : `step ${timer.stepNumber}: ${shorten(timer.step, 80)}`;
    this.push(id, () => this.cloud.schedulePush(id, endsAt, title, body));
  }

  // One request at a time per timer: a quick pause and resume mustn't
  // arrive the other way round.
  push(id, request) {
    if (!this.cloud.signedIn) return;
    const sent = (this.pushes.get(id) ?? Promise.resolve()).then(request).catch(() => {}).then(() => {
      if (this.pushes.get(id) === sent) this.pushes.delete(id);
    });
    this.pushes.set(id, sent);
  }

  running(recipeId, stepNumber) {
    return this.list.some((timer) => timer.recipeId === recipeId && timer.stepNumber === stepNumber && !timer.doneAt);
  }

  dismiss(id) {
    const timer = this.list.find((item) => item.id === id);
    this.list = this.list.filter((item) => item.id !== id);
    this.save();
    this.changed();
    if (timer && !timer.doneAt) this.push(id, () => this.cloud.cancelPush(id));
  }

  tick() {
    const now = Date.now();
    let changed = false;
    for (const timer of this.list) {
      if (!timer.doneAt && timer.pausedLeft == null && now >= timer.endsAt) {
        timer.doneAt = now;
        changed = true;
      }
    }
    const kept = this.list.filter((timer) => !timer.doneAt || now - timer.doneAt < DONE_LINGER_MS);
    if (kept.length !== this.list.length) {
      this.list = kept;
      changed = true;
    }
    if (changed) this.save();
    if (this.list.length) this.changed();
  }

  changed() {
    for (const listener of this.listeners) listener();
  }

  // One line per timer, for the strip above every view.
  lines() {
    const now = Date.now();
    return this.list.map((timer) => ({
      id: timer.id,
      done: Boolean(timer.doneAt),
      clock: timer.doneAt ? "done!" : formatClock(secondsLeft(timer, now)),
      label: timer.pausedLeft == null ? timerLabel(timer) : `${timerLabel(timer)} (paused)`,
    }));
  }
}
