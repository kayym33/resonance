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

export async function fetchTrains(cloud) {
  const query = new URLSearchParams({ from: TRAINS.from, to: TRAINS.to, rows: String(TRAINS.rows) });
  return cloud.request("GET", `/functions/v1/trains?${query}`);
}
