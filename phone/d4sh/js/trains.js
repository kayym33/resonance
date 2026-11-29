// Trains on home, on weekday mornings: the next few from Partick to Glasgow
// Central, from the `trains` edge function (supabase/functions/trains), which
// holds the National Rail key. Change the stations here (CRS codes).
export const TRAINS = { from: "PTK", to: "GLC", label: "trains to central", rows: 4 };
// Monday to Friday, 6:00 to 9:59.
const DAYS = new Set([1, 2, 3, 4, 5]);
const FIRST_HOUR = 6;
const LAST_HOUR = 10;

export function trainTime(now = new Date()) {
  return DAYS.has(now.getDay()) && now.getHours() >= FIRST_HOUR && now.getHours() < LAST_HOUR;
}

// The column stays hidden until the server's trains function has answered
// once with trains (it needs a National Rail key and a deploy first).
const READY_KEY = "d4sh.trains-ready";
export function trainsReady() {
  return localStorage.getItem(READY_KEY) === "1";
}
export function setTrainsReady(ready) {
  if (ready) localStorage.setItem(READY_KEY, "1");
  else localStorage.removeItem(READY_KEY);
}
// Not deployed (404) or no key yet (503): not set up, so hide the column.
export function notSetUp(error) {
  return error?.status === 404 || error?.status === 503;
}

export async function fetchTrains(cloud) {
  const query = new URLSearchParams({ from: TRAINS.from, to: TRAINS.to, rows: String(TRAINS.rows) });
  return cloud.request("GET", `/functions/v1/trains?${query}`);
}
