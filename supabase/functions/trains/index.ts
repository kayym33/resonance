// GET ?from=PTK&to=GLC&rows=4: the next trains from a station (only those
// calling at `to`, if given), from National Rail's Live Departure Board on
// the Rail Data Marketplace. Used by d4sh's home page on weekday mornings.
//
// The marketplace key stays here, as the RAIL_KEY secret; RAIL_URL can
// override the product's base address. Deployed with --no-verify-jwt like
// push, so browsers' CORS preflights get through; the user's token is
// checked here instead, so only signed-in t1ld3 users can spend the key.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { CORS_HEADERS, json } from "../_shared/webpush.ts";

const DEFAULT_URL = "https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120";
// Stations are three-letter CRS codes (Partick is PTK, Glasgow Central GLC).
const CRS = /^[A-Z]{3}$/;
const MAX_ROWS = 10;

type Service = {
  std?: string;
  etd?: string;
  platform?: string;
  isCancelled?: boolean;
  destination?: { locationName?: string }[];
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (request.method !== "GET") return json({ error: "use GET" }, 405);
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "sign in first" }, 401);
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) return json({ error: "sign in again" }, 401);

  const params = new URL(request.url).searchParams;
  const from = (params.get("from") ?? "").toUpperCase();
  const to = (params.get("to") ?? "").toUpperCase();
  const rows = Math.min(MAX_ROWS, Math.max(1, Number(params.get("rows")) || 4));
  if (!CRS.test(from) || (to && !CRS.test(to))) return json({ error: "stations are three-letter codes" }, 400);

  const key = Deno.env.get("RAIL_KEY");
  if (!key) return json({ error: "trains aren't set up yet (RAIL_KEY)" }, 503);
  const base = (Deno.env.get("RAIL_URL") ?? DEFAULT_URL).replace(/\/$/, "");
  const query = new URLSearchParams({ numRows: String(rows) });
  if (to) {
    query.set("filterCrs", to);
    query.set("filterType", "to");
  }
  let board: { locationName?: string; trainServices?: Service[] | null };
  try {
    const response = await fetch(`${base}/GetDepartureBoard/${from}?${query}`, {
      headers: { "x-apikey": key },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return json({ error: `national rail said ${response.status}` }, 502);
    board = await response.json();
  } catch {
    return json({ error: "can't reach national rail" }, 502);
  }
  const trains = (board.trainServices ?? []).map((service) => ({
    time: service.std ?? "",
    // "On time", "Delayed", "Cancelled" or an expected time like "07:45".
    expected: service.etd ?? "",
    platform: service.platform ?? null,
    destination: (service.destination ?? []).map((place) => place.locationName).filter(Boolean).join(" & "),
    cancelled: Boolean(service.isCancelled) || /cancel/i.test(service.etd ?? ""),
  }));
  return json({ station: board.locationName ?? from, trains, updated: new Date().toISOString() });
});
