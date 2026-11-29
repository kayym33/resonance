// This screen's own arrangement, kept on the device (not synced): the
// order of the tabs, which are hidden, and how long it waits before going
// calm. Home can't be hidden, since waking from calm lands there. Later
// device-only preferences (such as a theme) belong here too.
const KEY = "d4sh.layout";
export const HOME = "home";
// [seconds, label]; 0 never goes calm.
export const CALM_CHOICES = [[30, "30s"], [60, "1 min"], [300, "5 min"], [0, "never"]];
const DEFAULT_CALM = 60;
// [id, label]: the look (d4sh.css, :root[data-style]). terminal is t1ld3's own.
export const STYLES = [
  ["terminal", "terminal"],
  ["crt", "CRT"],
  ["paper", "paper"],
  ["soft", "soft"],
  ["bold", "bold"],
  ["cute", "cute & pink"],
];
export const DEFAULT_STYLE = "terminal";

// names: every page's name, in the default order.
export function loadLayout(names) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    saved = {};
  }
  const known = new Set(names);
  const order = (Array.isArray(saved.order) ? saved.order : []).filter((name) => known.has(name));
  // Pages added since the order was saved go on the end.
  for (const name of names) if (!order.includes(name)) order.push(name);
  const hidden = (Array.isArray(saved.hidden) ? saved.hidden : []).filter((name) => known.has(name) && name !== HOME);
  const calm = CALM_CHOICES.some(([seconds]) => seconds === saved.calm) ? saved.calm : DEFAULT_CALM;
  const style = STYLES.some(([id]) => id === saved.style) ? saved.style : DEFAULT_STYLE;
  return { order: [...new Set(order)], hidden, calm, style };
}

export function saveLayout(layout) {
  localStorage.setItem(KEY, JSON.stringify(layout));
}

// A copy with `name` moved one place earlier (by -1) or later (by 1).
export function moved(layout, name, by) {
  const order = [...layout.order];
  const from = order.indexOf(name);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return layout;
  [order[from], order[to]] = [order[to], order[from]];
  return { ...layout, order };
}

export function toggled(layout, name) {
  if (name === HOME) return layout;
  const hidden = layout.hidden.includes(name) ? layout.hidden.filter((item) => item !== name) : [...layout.hidden, name];
  return { ...layout, hidden };
}
