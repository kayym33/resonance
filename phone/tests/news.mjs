// Tests when the morning deploy goes ahead (.github/scripts/news-due.mjs).
// Run from the repo root: node phone/tests/news.mjs
import { newsDue } from "../../.github/scripts/news-due.mjs";

let failures = 0;
function check(ok, name) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}
const due = (updated, now) => newsDue({ updated, sections: [{ name: "tech", items: [] }] }, new Date(now));

// Winter: London is on UTC.
check(!due("2026-12-29T07:10:00Z", "2026-12-30T06:07:00Z"), "winter: 6am is too early");
check(due("2026-12-29T07:10:00Z", "2026-12-30T07:07:00Z"), "winter: just after 7am goes");
check(!due("2026-12-30T07:10:00Z", "2026-12-30T08:07:00Z"), "a spare run after it does nothing");
check(due("2026-12-29T13:50:00Z", "2026-12-30T13:44:00Z"), "a run hours late still goes");
check(due("2026-12-13T09:00:00Z", "2026-12-15T00:44:00Z"), "even after midnight, for the day before");
check(!due("2026-12-15T00:45:00Z", "2026-12-15T06:07:00Z"), "then waits for 7am");
check(due("2026-12-15T00:45:00Z", "2026-12-15T07:07:00Z"), "and goes again that morning");
check(due("2026-12-03T22:37:29Z", "2026-12-30T13:44:00Z"), "weeks old goes");
// Summer: London is an hour ahead.
check(due("2026-07-01T06:10:00Z", "2026-07-02T06:07:00Z"), "summer: 06:07 UTC is after 7am");
check(!due("2026-07-01T06:10:00Z", "2026-07-02T05:59:00Z"), "summer: 05:59 UTC is before it");
check(!due("2026-07-02T06:10:00Z", "2026-07-02T07:07:00Z"), "summer: once a day");
// No news to go by.
check(newsDue(null), "goes when the news can't be read");
check(newsDue({ updated: "nonsense", sections: [{}] }), "goes when its date can't be read");
check(newsDue({ updated: new Date().toISOString(), sections: [] }), "goes when no feed worked last time");

console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
