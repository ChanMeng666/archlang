/** RM9.689: count checks on failing briefs compared with 1.82.0 room assignments. */
import { expect, it } from "vitest";
import { type Intent, validateIntent } from "../src/index.js";
import { previousOwners, room } from "./helpers/intent-matching.js";

const src = `plan "P" {
  ${room("a", 0, 3000, "WC")}
  ${room("b", 3000, 3000, "WC")}
}`;
const wc = { concept: "wc" };
const bathroom = (min: number) => ({ concept: "bathroom", count: { min } });
type Entries = NonNullable<Intent["roomsInclude"]>;

function compareCounts(entries: Entries, before: boolean[], now: boolean[]) {
  // Both WCs match both concepts. In 1.82.0 the first two requested slots keep the rooms.
  const drawn = { concepts: ["wc", "bathroom"] };
  const owners = previousOwners([drawn, drawn], entries);
  expect(entries.map((e, k) => owners.filter((o) => o === k).length >= (e.count?.min ?? 1))).toEqual(before);

  const check = (roomsInclude: Entries, expected: boolean[]) => {
    const result = validateIntent(src, { roomsInclude });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.assertions.filter((a) => a.unread)).toEqual([]);
    expect(result.assertions.map((a) => a.pass)).toEqual(expected);
    expect(result.total).toBe(expected.length);
    expect(result.satisfied).toBe(expected.filter(Boolean).length);
    expect(result.ok).toBe(expected.every(Boolean));
    return result.assertions;
  };
  check([...entries].reverse(), [...now].reverse());
  return check(entries, now);
}

it("credits both rooms to the request for three, leaving the request for two unmet", () => {
  const checks = compareCounts([{ ...wc, count: { min: 2 } }, bathroom(3)], [true, false], [false, false]);
  expect(checks.map((a) => a.detail)).toEqual([
    'label: no room matching concept "wc" (needed 2, found 0)',
    'label: no room matching concept "bathroom" (needed 3, found 2)',
  ]);
});

it("can meet both single requests only by giving up the pair", () => {
  compareCounts([wc, wc, bathroom(2)], [true, true, false], [false, false, true]);
});

it("still meets both single requests when there is no competition for a pair", () => {
  compareCounts([wc, bathroom(1)], [true, true], [true, true]);
});
