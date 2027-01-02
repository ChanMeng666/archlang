/**
 * Every limit `docs/passed-check.md` states has a plan in `test/claims/` that still shows it, or a reason here why
 * no plan can (card AF121). The format is in `test/helpers/claims.ts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PASSED_CHECK_PAGE } from "../scripts/gen-passed-check.js";
import { compile } from "../src/index.js";
import { claimProblems, pageLimits } from "./helpers/claims.js";

const read = (f: string): string => readFileSync(f, "utf8").replaceAll("\r\n", "\n");

/** Limits one plan cannot show, each with the reason. */
const EXEMPT: Readonly<Record<string, string>> = {
  L11: "lint takes no brief, so a plan cannot show a brief it was not given",
};

const limits = pageLimits(read(PASSED_CHECK_PAGE));
const cases = new Map(
  readdirSync("test/claims").map((f) => {
    expect(f, "a plan is named for its limit").toMatch(/^l\d+\.arch$/);
    return [f.slice(0, -".arch".length).toUpperCase(), read(`test/claims/${f}`)] as const;
  }),
);

it("the page, the plans and the exempt table agree, and every plan still shows its limit", () => {
  expect(limits.size).toBeGreaterThan(0);
  expect(cases.size + Object.keys(EXEMPT).length).toBe(limits.size);
  expect(claimProblems(limits, cases, EXEMPT)).toEqual([]);
});

it("each plan is short", () => {
  for (const [id, source] of cases) expect(source.trimEnd().split("\n").length, id).toBeLessThanOrEqual(30);
});

it("a deleted sentence, a changed sentence and a plan that starts to warn each fail with the reason", () => {
  const gone = new Map(limits);
  gone.delete("L1");
  expect(claimProblems(gone, cases, EXEMPT)).toEqual(["L1: test/claims/l1.arch shows a limit that is not on the page"]);

  const changed = new Map(limits).set("L1", `${limits.get("L1")} `);
  expect(claimProblems(changed, cases, EXEMPT)).toEqual([
    "L1: the first line of test/claims/l1.arch is not the page's sentence, word for word",
  ]);

  // The bed moved in front of the bedroom door: the door family reports it.
  const blocked = cases.get("L1")!.replace("anchor bottom-left", "anchor top");
  expect(blocked).not.toBe(cases.get("L1"));
  const warned = claimProblems(limits, new Map(cases).set("L1", blocked), EXEMPT);
  // The blocked door also narrows the walk, which L1's plan is silent on as well.
  expect(warned).toHaveLength(2);
  expect(warned[1]).toMatch(/^L1: the circulation family now reports W_\w+/);
  expect(warned[0]).toMatch(/^L1: the doors family now reports W_\w+.*delete test\/claims\/l1\.arch and the L1 line/);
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

  const one = (id: string, from: string, to: string): string[] => {
    const source = cases.get(id)!;
    expect(source.split(from), `${id}: ${from}`).toHaveLength(2);
    return claimProblems(limits, new Map(cases).set(id, source.replace(from, to)), EXEMPT);
  };
  expect(one("L10", "size 5000x4000", "size 5000x5000")).toHaveLength(2);
  expect(one("L7", "silent contents partial", "silent contents")).toEqual([
    expect.stringMatching(/^L7: the contents family's coverage is partial, not ran/),
  ]);
  expect(one("L4", "width 900", "width 1100")).toEqual([
    expect.stringMatching(/^L4: W_PATH_TOO_NARROW under accessibility-advisory is not reported/),
  ]);
  expect(one("L8", "silent contents", "quiet contents")).toEqual([
    expect.stringMatching(/^L8: "quiet contents" is not/),
  ]);
  expect(one("L2", " rotate 180", "")).toEqual([
    expect.stringMatching(/^L2: W_FIXTURE_BACK_TO_ROOM is reported 0 times, not/),
  ]);
  expect(one("L2", "in lobby anchor top flush", "in lobby anchor top flush rotate 180")).toEqual([
    expect.stringMatching(/^L2: W_FIXTURE_BACK_TO_ROOM is reported 2 times/),
  ]);
  expect(() => pageLimits("- **L1** a\n- **L1** b")).toThrow(/twice/);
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
