// POST {key, text}: put a note on one person's wall (d4sh), from a link
// they share with someone who has no t1ld3 account (phone/note/). It only
// ever writes the "wall_note" setting, and answers {ok, at}.
// POST {key, check: at}: is the note sent at `at` still up? Answers
// {state: "up"}, {state: "seen", at} once it's been cleared (with when), or
// {state: "replaced"} when another note took its place. Never the text of
// any note: the link can't read anything else.
//
// Secrets: WALL_KEY (the long random key in the link) and WALL_USER (the
// t1ld3 user id whose wall it is). Changing WALL_KEY turns old links off.
// Deployed with --no-verify-jwt: the key is checked here instead, and the
// write uses the service role, which never leaves the server.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { CORS_HEADERS, json } from "../_shared/webpush.ts";

const MAX_TEXT = 140;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Compares digests byte by byte, so the time taken says nothing about how
// much of a guessed key was right.
async function sameKey(given: string, expected: string): Promise<boolean> {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [left, right] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ error: "use POST" }, 405);

  const wallKey = Deno.env.get("WALL_KEY") ?? "";
  const wallUser = Deno.env.get("WALL_USER") ?? "";
  if (wallKey.length < 32 || !UUID.test(wallUser)) return json({ error: "the wall isn't set up yet" }, 503);

  let message: { key?: unknown; text?: unknown; check?: unknown };
  try {
    message = await request.json();
  } catch {
    return json({ error: "send JSON: {key, text}" }, 400);
  }
  if (typeof message.key !== "string" || !(await sameKey(message.key, wallKey))) {
    return json({ error: "this link doesn't work any more" }, 401);
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  if (typeof message.check === "string") {
    const { data: row, error } = await admin.from("items")
      .select("data, deleted, server_updated_at")
      .eq("user_id", wallUser).eq("kind", "setting").eq("id", "wall_note")
      .maybeSingle();
    if (error) return json({ error: "couldn't check, try again" }, 500);
    // Clearing the note leaves a deleted row (a tombstone), dated when.
    if (!row || row.deleted) return json({ state: "seen", at: row?.server_updated_at ?? null });
    return json({ state: row.data?.value?.at === message.check ? "up" : "replaced" });
  }

  const text = typeof message.text === "string" ? message.text.trim().replace(/\s+/g, " ") : "";
  if (!text) return json({ error: "write a note first" }, 400);
  if (text.length > MAX_TEXT) return json({ error: `keep it under ${MAX_TEXT} characters` }, 400);
  // The same row the apps write (data.js saveSetting): kind "setting", id
  // the setting's name, data {value}. The server stamps server_updated_at,
  // so every device pulls it on its next sync.
  const at = new Date().toISOString();
  const { error } = await admin.from("items").upsert({
    user_id: wallUser,
    kind: "setting",
    id: "wall_note",
    data: { value: { text, at, from: "link" } },
    deleted: false,
    updated_at: at,
  }, { onConflict: "user_id,kind,id" });
  if (error) return json({ error: "couldn't put it up, try again" }, 500);
  return json({ ok: true, at });
});
