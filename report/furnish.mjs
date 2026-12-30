import assert from "node:assert/strict";
import { finish, describe, lint, LINT_PROFILE_NAMES, LINT_CODE_LAYERS } from "../dist/index.js";
import { seen, totals } from "./check.mjs";

let state = 47;
function next(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state % n;
}
const uses = [
  "bedroom",
  "living",
  "dining",
  "office",
  "kitchen",
  "bath",
  "wc",
  "living dining",
  "kitchen dining",
  "bedroom office",
];
const named = ["W_HOB_NO_LANDING", "W_BED_HEAD_AT_WINDOW", "W_ROOM_MISSING_DEFINING"];
const profiles = [undefined, ...LINT_PROFILE_NAMES];
const counts = { inputs: 0, changed: 0, added: 0, multiple: 0 };
const excluded = {},
  problems = [];
function diagnostics(s, profile) {
  const byCode = new Map();
  for (const d of lint(s, { profile })) {
    const key = JSON.stringify([d.level, d.code]);
    byCode.set(key, (byCode.get(key) ?? 0) + 1);
  }
  return byCode;
}
function verify(s) {
  assert(describe(s).ok, s);
  seen.add(s);
  counts.inputs++;
  const out = finish(s, { only: "furnish" });
  assert(describe(out.source).ok, s);
  if (out.changed) counts.changed++;
  assert.equal(finish(out.source, { only: "furnish" }).source, out.source);
  counts.added += out.changes.length;
  for (const profile of profiles) {
    const before = diagnostics(s, profile);
    for (const [key, after] of diagnostics(out.source, profile)) {
      const delta = after - (before.get(key) ?? 0);
      if (delta <= 0) continue;
      const [level, code] = JSON.parse(key);
      const notes = out.unresolved.filter(
        (u) =>
          (u.level ?? null) === level &&
          u.room === "a" &&
          (code === "W_ROOM_MISSING_DEFINING" ? /pieces were left out of/.test(u.reason) : u.codes?.includes(code)),
      );
      const reason =
        LINT_CODE_LAYERS[code] === "drafting"
          ? "drafting"
          : profile?.endsWith("-residential-advisory")
            ? "jurisdiction"
            : named.includes(code) && notes.length >= delta
              ? "named"
              : null;
      if (reason) {
        const k = [reason, profile ?? "default", code].join("/");
        excluded[k] = (excluded[k] ?? 0) + delta;
      } else problems.push({ s, out, level, profile, code, delta });
    }
  }
}
for (const use of uses)
  for (let i = 0; i < 12; i++) {
    const w = 1800 + 100 * next(34),
      h = 2000 + 100 * next(32);
    const walls = "walls from rooms exterior 200 partition 100";
    const door = i % 3 ? "door on a.bottom at center width 900" : "";
    const glass = i % 2 ? "window on a.top width 1200" : "";
    const room = `room id=a at (0,0) size ${w}x${h} uses ${use}
  ${walls}
  ${door}
  ${glass}`;
    if (i === 11) {
      counts.multiple++;
      verify(`plan "P" {
  level 0 { ${room} }
  level 1 { room id=a at (0,0) size 3100x3500 uses bedroom ${walls} }
}`);
    } else
      verify(`plan "P" {
  ${room}
}`);
  }
console.log("Furnish", counts, excluded, "unexplained gains", problems.length, JSON.stringify(problems.slice(0, 2)));
assert.equal(problems.length, 0);
totals();
