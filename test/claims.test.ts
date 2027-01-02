/**
 * Every limit `docs/passed-check.md` states has a plan in `test/claims/` that still shows it, or a reason here why
 * no plan can (card AF121). The format is in `test/helpers/claims.ts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PASSED_CHECK_PAGE } from "../scripts/gen-passed-check.js";
import { compile } from "../src/index.js";
import { claimProblems, numberProblems, pageLimits } from "./helpers/claims.js";

const read = (f: string): string => readFileSync(f, "utf8").replaceAll("\r\n", "\n");

/** Limits one plan cannot show, each with the reason. */
const EXEMPT: Readonly<Record<string, string>> = {
  L11: "lint takes no brief, so a plan cannot show a brief it was not given",
};

/** The highest number ever given to a limit. */
const ISSUED = 11;
/** Numbers taken off the page, each with what ended the limit. They are never used again. */
const RETIRED: Readonly<Record<string, string>> = {};

const limits = pageLimits(read(PASSED_CHECK_PAGE));
const cases = new Map(
  readdirSync("test/claims").map((f) => {
    expect(f, "a plan is named for its limit").toMatch(/^l\d+\.arch$/);
    return [f.slice(0, -".arch".length).toUpperCase(), read(`test/claims/${f}`)] as const;
  }),
);

/** What the check says of one plan alone, its text changed to `source`. */
const alone = (id: string, source: string): string[] =>
  claimProblems(new Map([[id, limits.get(id)!]]), new Map([[id, source]]), {});
/** The same, with the one place that reads `from` changed to `to`. */
const one = (id: string, from: string, to: string): string[] => {
  const source = cases.get(id)!;
  expect(source.split(from), `${id}: ${from}`).toHaveLength(2);
  return alone(id, source.replace(from, to));
};

it("the page, the plans and the exempt table agree, and every plan still shows its limit", () => {
  expect(limits.size).toBeGreaterThan(0);
  expect(cases.size + Object.keys(EXEMPT).length).toBe(limits.size);
  expect(claimProblems(limits, cases, EXEMPT)).toEqual([]);
});

it("each plan is short", () => {
  for (const [id, source] of cases) expect(source.trimEnd().split("\n").length, id).toBeLessThanOrEqual(30);
});

it("a deleted sentence and a changed one, each fail with the reason", () => {
  const gone = new Map(limits);
  gone.delete("L1");
  expect(claimProblems(gone, cases, EXEMPT)).toEqual(["L1: test/claims/l1.arch shows a limit that is not on the page"]);

  const changed = new Map(limits).set("L1", `${limits.get("L1")} `);
  expect(claimProblems(changed, cases, EXEMPT)).toEqual([
    "L1: the first line of test/claims/l1.arch is not the page's sentence, word for word",
  ]);
});

it("a plan that starts to warn, or stops, fails with the code and what to do next", () => {
  // The page's picture: a bed moved in front of the bedroom door.
  const warned = one("L1", "anchor bottom-left", "anchor top");
  expect(warned.join("\n")).toMatch(
    /^L1: W_\w+ on \w+ is now reported under the default rules\..*delete test\/claims\/l1\.arch/,
  );

  // A warning of any family counts, not only of the one the sentence is about.
  for (const [id, from, to, code] of [
    ["L2", "door on lobby.bottom at center width 1000", "door on lobby.bottom at center width 650", "W_DOOR_CLEARANCE"],
    ["L7", "door on front.bottom at center width 1000", "door on front.bottom at center width 650", "W_DOOR_CLEARANCE"],
    ["L8", "furniture bed in bed", "furniture desk in bed", "W_ROOM_MISSING_DEFINING"],
    ["L9", "window on living.right at center width 1800", "", "W_HABITABLE_NO_WINDOW"],
  ] as const) {
    const found = one(id, from, to);
    expect(found.join("\n"), id).toContain(`${id}: ${code} on `);
    expect(found.every((f) => f.includes("is now reported under the default rules"))).toBe(true);
  }

  // One that stops coming is caught too: the desk turned back, the bed head moved off the window.
  expect(one("L2", "in annex anchor top flush size 2400x900", "in annex anchor top flush size 2400x900 rotate 180")).toEqual([
    expect.stringMatching(/^L2: W_FIXTURE_BACK_TO_ROOM on at_wall is not reported under the default rules/),
  ]);
  expect(one("L3", "at (6500,5900)", "at (8300,5900)")).toEqual([
    expect.stringMatching(/^L3: W_BED_HEAD_AT_WINDOW on head_on is not reported/),
  ]);
  for (const [from, to, lost] of [
    ["start width 800 swing into wc", "start width 860 swing into wc", "W_DOOR_CLEARANCE on to_wc"],
    ["wc at (6000,0) size 2000x2000", "wc at (6000,0) size 3000x2000", "W_ROOM_TOO_SMALL on wc"],
    ["pan wc at (7280,100)", "pan wc at (7200,100)", "W_WC_SIDE_CLEARANCE on pan"],
    ["at (1200,3400)", "at (1200,3000)", "W_EXIT_APPROACH_BLOCKED on front"],
    ["at (4150,700)", "at (4000,700)", "W_STAIR_SIDE_ENTRY on to_store"],
  ] as const)
    expect(one("L4", from, to).join("\n")).toContain(`L4: ${lost} is not reported under accessibility-advisory`);
});

it("a missing plan, a plan that is not needed, a wrong fact and an unread expectation fail too", () => {
  const without = new Map(cases);
  without.delete("L2");
  expect(claimProblems(limits, without, EXEMPT)).toEqual([
    expect.stringMatching(/^L2: .*there is no test\/claims\/l2/),
  ]);
  expect(claimProblems(limits, cases, { ...EXEMPT, L2: "no reason" })).toEqual([
    expect.stringMatching(/^L2: it has a plan/),
  ]);
  expect(claimProblems(limits, cases, { ...EXEMPT, L99: "no reason" })).toEqual(["L99: exempt, but not on the page"]);

  const line2 = (id: string, to: string): string[] => {
    const lines = cases.get(id)!.split("\n");
    lines[1] = `# expect: ${to}`;
    return alone(id, lines.join("\n"));
  };
  expect(line2("L10", "describe rooms.0.area_m2 = 18.24")).toEqual([
    expect.stringMatching(/^L10: rooms\.0\.area_m2 is 20, not 18\.24/),
  ]);
  expect(line2("L7", "ran contents")).toEqual([
    expect.stringMatching(/^L7: the contents family's coverage is partial, not ran/),
  ]);
  expect(line2("L8", "ran content")).toEqual([expect.stringMatching(/^L8: no rule family is called content/)]);
  expect(line2("L8", "quiet contents")).toEqual([expect.stringMatching(/^L8: "quiet contents" is not/)]);
  expect(() => pageLimits("- **L1** a\n- **L1** b")).toThrow(/twice/);
});

it("a number is given to one limit and never used again", () => {
  expect(numberProblems(limits, ISSUED, RETIRED)).toEqual([]);
  const gone = new Map(limits);
  gone.delete("L11");
  expect(numberProblems(gone, ISSUED, RETIRED)).toEqual([expect.stringMatching(/^L11: gone from the page.*RETIRED/)]);
  expect(numberProblems(gone, ISSUED, { ...RETIRED, L11: "lifted" })).toEqual([]);
  expect(numberProblems(limits, ISSUED, { ...RETIRED, L11: "lifted" })).toEqual([
    expect.stringMatching(/^L11: retired \(lifted\), so give the new limit L12/),
  ]);
  expect(numberProblems(new Map(limits).set("L12", "new"), ISSUED, RETIRED)).toEqual([
    expect.stringMatching(/^L12: a new number, so raise ISSUED/),
  ]);
});

it("L6's plan prints the room's area and no name", () => {
  const { svg } = compile(cases.get("L6")!);
  const inRoom = [...svg.matchAll(/<text x="2000" [^>]*>([^<]*)</g)].map((m) => m[1]);
  expect(inRoom).toEqual(["14.4 m²"]);
  expect(svg).not.toContain("r1");
});

it("L5's plan prints a wall thickness on a room's floor", () => {
  const { svg } = compile(cases.get("L5")!);
  const at = [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>(?:100|200)</g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
  // The building is 9000 by 6000 mm to the wall centrelines, so a point 100 mm inside is on a floor.
  expect(at.some(([x, y]) => x! > 100 && x! < 8900 && y! > 100 && y! < 5900)).toBe(true);
});
