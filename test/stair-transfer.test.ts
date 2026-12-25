/** RM9.226. The same two flights, changing only what lies between them. */
import { describe as suite, it, expect } from "vitest";
import { compile, describe, lint, lintWithCoverage, resolvePlan } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { stairNoTransfer } from "../src/lint/rules/stair-transfer.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { makeVirtualWorld, type World } from "../src/world.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import {
  add,
  barrierCases,
  defect,
  divided,
  door,
  footWall,
  headWall,
  heightCases,
  imported,
  middle,
  panel,
  quietPlans,
  split,
  wellCases,
} from "./tables/stair-transfer-plans.js";

const code = "W_STAIR_NO_TRANSFER";
function checkTransfer(src: string, expected: number, world?: World) {
  const opts = world ? { world } : {};
  expect(compile(src, opts).errors).toEqual([]);
  expect(describe(src, opts).vertical?.reachable_levels).toEqual([1, 2, 3]);
  const ds = lint(src, opts);
  expect(ds.filter((d) => d.code === "W_STAIR_NO_LANDING")).toEqual([]);
  expect(ds.filter((d) => d.code === code).map((d) => d.level)).toEqual(expected === 1 ? [2] : []);
}

suite("which parts of a landing block the walk", () => {
  for (const [name, src, count] of [...barrierCases, ...heightCases, ...wellCases]) {
    it(name, () => checkTransfer(src, count), 10_000);
  }
  for (const [name, cut, count] of [
    ["solid", "", 1],
    ["open", "opening at (2250,1000) width 900 wall p", 0],
  ] as const) {
    it(`imported partition, ${name}`, () => {
      checkTransfer(imported, count, makeVirtualWorld({ "panel.arch": panel(cut) }));
    }, 10_000);
  }
});

function findings(src: string) {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === code);
}

suite("changing straight flights", () => {
  it("one room across the wall relays both ways in the graph, with or without the door", () => {
    for (const src of [defect, door]) {
      const plan = describe(src);
      expect(plan.vertical?.reachable_levels).toEqual([1, 2, 3]);
      expect(plan.levels![1]!.circulation?.entranceId).toBe("s1");
      expect(lint(src).some((d) => d.code === "W_STAIR_NO_LANDING")).toBe(false);
    }
    expect(findings(split)).toHaveLength(1);
    const ds = findings(defect);
    expect(ds).toHaveLength(1);
    expect(ds[0]).toMatchObject({ level: 2, severity: "warning" });
    expect(ds[0]!.message).toContain('"Landing" on level 2');
    expect(ds[0]!.message).toContain("level 1");
    expect(ds[0]!.message).toContain("level 3");
    expect(ds[0]!.message).not.toMatch(/s1|s2|h2/);
    expect(ds[0]!.hints?.join(" ")).toMatch(/s1.*s2/);
    expect(lint(door)).toEqual([]);
  });

  it("two rooms, no way into the second one: the storey above is already reported", () => {
    expect(describe(divided).vertical?.reachable_levels).toEqual([1, 2]);
    expect(
      lint(divided)
        .filter((d) => d.code === "W_NO_ENTRANCE")
        .map((d) => d.level),
    ).toEqual([3]);
    expect(findings(divided)).toEqual([]);
    const unreachable = defect.replace(
      'room id=h2 at (100,100) size 5800x7800 label "Landing"',
      'room id=h2 at (100,100) size 2100x7800 label "West"\n    room id=h2b at (2300,100) size 3600x7800 label "East"',
    );
    expect(lint(unreachable).some((d) => d.level === 2 && d.code === "W_ROOM_UNREACHABLE")).toBe(true);
    expect(findings(unreachable)).toEqual([]);
  });

  for (const [end, src] of [
    ["head", headWall],
    ["foot", footWall],
  ] as const) {
    it(`does not repeat a wall at the ${end}`, () => {
      expect(
        lint(src)
          .filter((d) => d.code === "W_STAIR_NO_LANDING" && d.level === 2)
          .map((d) => d.message),
      ).toEqual([expect.stringContaining("at its " + end)]);
      expect(findings(src)).toEqual([]);
    });
  }

  for (const [name, src] of quietPlans) it(name, () => expect(findings(src)).toEqual([]));

  it("reads the two short edges on horizontal flights in either source order", () => {
    const across = split
      .replaceAll("(1000,3000)", "(3000,1000)")
      .replaceAll("(2500,3000)", "(3000,2500)")
      .replaceAll("1000x3000", "3000x1000")
      .replace("(2250,100) (2250,7900)", "(100,2250) (7900,2250)");
    expect(findings(across)).toHaveLength(1);
    expect(findings(across.replace(/(stair id=s1 .*dir down)\s+(stair id=s2 .*dir up)/, "$2\n    $1"))).toHaveLength(1);
    expect(findings(across.replace("(7900,2250)", "(7899,2250)"))).toEqual([]);
  });

  it("reads a door beside its partition's line as the way through it is drawn as (RM8.8d)", () => {
    const at = (x: number) => findings(add(`door at (${x},1000) width 900 wall p`));
    // 120 mm off a 100 mm wall it is still on it, and the wall is cut; 151 mm off it is not.
    expect(at(2250)).toEqual([]);
    expect(at(2370)).toEqual([]);
    expect(at(2401)).toHaveLength(1);
  });

  it("does not repeat a hole in the arrival landing", () => {
    const hole = add("void id=hole at (1200,2400) size 500x500");
    expect(lint(hole).some((d) => d.level === 2 && d.code === "W_STAIR_HEAD_VOID")).toBe(true);
    expect(findings(hole)).toEqual([]);
  });

  it("a run itself can complete the barrier", () => {
    const end = "wall id=p partition thickness 100 { (1500,6000) (1500,7900) }";
    const side = "wall id=q partition thickness 100 { (100,4500) (1000,4500) }";
    // The west wall to the stair and a return to the south would enclose its foot,
    // not its head. Closing the east side instead isolates the arriving end.
    const east = "wall id=r partition thickness 100 { (2000,4500) (2250,4500) (2250,100) }";
    expect(findings(middle(side + "\n" + east))).toHaveLength(1);
    expect(findings(middle(side + "\n" + end))).toEqual([]);
  });

  it("a lost nav grid is not a failed transfer", () => {
    const { ir, levels } = resolvePlan(split);
    const st = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[1]!;
    const ctx = buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building);
    expect(stairNoTransfer.check(ctx)).toEqual([]);
  });

  it("declines before allocating a large arrangement", () => {
    const many = add(
      Array.from(
        { length: 135 },
        (_, i) =>
          `wall id=x${i} partition thickness 1 { (${4000 + i * 15},${300 + i * 10}) (${4000 + i * 15},${3000 + i * 10}) }`,
      ).join("\n"),
    );
    const { coverage } = lintWithCoverage(many);
    expect(coverage!.families.find((f) => f.family === "stairs")!.skipped).toContainEqual(
      expect.objectContaining({ reason: "stair-budget", levels: [2] }),
    );
    expect(findings(many)).toEqual([]);
  }, 10_000);
});

// Measured before the rule, including every storey's SVG and compile diagnostics.
// Was eabe4d57 until this new file's rooms were widened to share an edge. Taken again on sources without the rule.
const baseline = [
  ["next-flight.clean.arch", "6681667c5f8e70b45401d1233036941d898a562e394cc56a169cd262630b0cad"],
] as const;
it("keeps the whole payload of the door twin", () => {
  expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, door)).toBe(baseline[0][1]);
});
