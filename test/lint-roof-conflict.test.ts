/** Two exterior heights on one ring, and what the room below actually reads. */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, lintWithCoverage, makeVirtualWorld } from "../src/index.js";
import { ringed } from "./tables/room-past-roof-plans.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, TWO_OWN_ROOFS, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const CODE = "W_ROOF_CONFLICT";
const WALL = "wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }";
const BASE = "roof overhang 400 wall main";
const GABLE = `${BASE} ridge x pitch 37 eaves 1250`;
const MONO = `${BASE} rise up pitch 37 eaves 1250 ceiling 1340 flat 2240`;
const BOX = "roof polygon (0,0) (9000,0) (9000,7000) (0,7000)";
const plan = (...lines: string[]) => `plan "Roof" {\nunits mm\n${lines.join("\n")}\n}\n`;
const over = (...lines: string[]) => plan(WALL, ...lines);
const room = (...lines: string[]) => over("room id=r at (0,0) size 9000x7000", ...lines);
const facts = (src: string) => describe(src, { facts: ["headroom"] }).headroom!.rooms[0]!;
function conflicts(src: string, world = makeVirtualWorld({})) {
  expect(compile(src, { world }).errors).toEqual([]);
  return lint(src, { world }).filter((d) => d.code === CODE);
}

suite("two roofs over one ring", () => {
  it("points at the second roof of #1732 and identifies the only lining, in either order", () => {
    const src = over(GABLE, MONO);
    const found = conflicts(src);
    expect(found).toHaveLength(1);
    const d = found[0]!;
    expect(d.severity).toBe("warning");
    expect(src.slice(d.span!.start, d.span!.end)).toBe(MONO);
    expect(d.hints![0]).toContain("`roof_1` and `roof_2`");
    expect(d.message).toContain("with no other roof above them, clear heights use the lining of this one");
    expect(conflicts(over(MONO, GABLE))[0]!.message).toContain("use the lining of the earlier one");
    const only = facts(room(MONO));
    expect(only.bands).toBeDefined();
    expect(facts(room(GABLE, MONO))).toEqual(only);
    expect(facts(room(MONO, GABLE))).toEqual(only);
  });

  it("explains missing and overlapping linings without choosing a roof by order", () => {
    const bare = room(GABLE, MONO.split(" ceiling")[0]!);
    expect(conflicts(bare)[0]!.message).toContain("Neither roof supplies");
    expect(facts(bare).omitted).toBe("no-lining");
    const both = room(`${GABLE} ceiling 1100`, MONO);
    expect(conflicts(both)[0]!.message).toContain("omitted");
    expect(facts(both).omitted).toBe("overlapping-ceilings");
  });

  it("ignores equal planes, even with a different overhang, lining or edge notation", () => {
    for (const b of [
      BASE,
      GABLE,
      GABLE.replace("400", "500"),
      `${GABLE} ceiling 1100`,
      GABLE.replace("ridge x", "edges eave verge eave verge"),
    ])
      expect(conflicts(over(GABLE, b))).toEqual([]);
    expect(conflicts(plan(`${BOX} ridge x pitch 45`, `${BOX} edges eave verge eave verge pitch 45`))).toEqual([]);
  });

  it("checks the whole common area, including a ridge where all outline corners agree", () => {
    for (const b of [
      GABLE.replace("37", "38"),
      GABLE.replace("1250", "1300"),
      GABLE.replace("ridge x", "ridge y"),
      MONO.replace("400", "700"),
    ])
      expect(conflicts(over(GABLE, b))).toHaveLength(1);
    // Every corner is at eaves height, and both gables reach the same height at the centre.
    const square = BOX.replaceAll("9000", "7000");
    expect(conflicts(plan(`${square} ridge x pitch 45`, `${square} ridge y pitch 45`))).toHaveLength(1);
    expect(conflicts(plan(`${BOX} ridge x pitch 45`, `${BOX} ridge x pitch 30`))).toHaveLength(1);
  });

  it("finds a difference that shows only where two edges cross", () => {
    // Each corner and ridge end of the hips has the gable's height, and the gable's own corners lie
    // outside the hips' outline. They part where the gable's ridge crosses that outline.
    const hips = `${BASE} edges eave eave eave eave pitch 37 eaves 1250`;
    const gable = GABLE.replace("overhang 400", "overhang 700");
    expect(conflicts(over(hips, gable))).toHaveLength(1);
    expect(conflicts(over(gable, hips))).toHaveLength(1);
  });

  it("accepts equality at the height tolerance", () => {
    for (const z of ["1250.0000005", "1250.000001"])
      expect(conflicts(over(GABLE, GABLE.replace("1250", z)))).toEqual([]);
    expect(conflicts(over(GABLE, GABLE.replace("1250", "1250.0000011")))).toHaveLength(1);
  });

  it("matches the polygon through a different start, winding and split edge, never by its box", () => {
    const a = `${BOX} ridge x pitch 40`;
    const b = "roof polygon (9000,7000) (9000,0) (0,0) (0,3500) (0,7000) ridge y pitch 40";
    expect(conflicts(plan(a, b))).toHaveLength(1);
    expect(conflicts(plan(a, "roof polygon (0,0) (9000,0) (0,7000) edges eave verge verge pitch 30"))).toEqual([]);
    expect(conflicts(plan(a, "roof polygon (0,0) (5000,0) (5000,7000) (0,7000) rise up pitch 20"))).toEqual([]);
  });

  it("handles a concave edge face and transformed imports", () => {
    const notch =
      "roof polygon (0,0) (9000,0) (9000,7000) (5000,7000) (5000,3000) (0,3000) edges eave verge verge verge verge verge";
    const child = plan(`${notch} pitch 35`, `${notch} pitch 45`);
    const world = makeVirtualWorld({ "m.arch": child });
    for (const suffix of ["rotate 90", "mirror x", "rotate 270 mirror y"]) {
      const found = conflicts(plan('import "m.arch" as m', `place m() as g at (0,0) ${suffix}`), world);
      expect(found).toHaveLength(1);
      expect(found[0]!.file).toBe("m.arch");
      expect(found[0]!.hints![0]).toContain("`g.roof_1` and `g.roof_2`");
    }
  });

  it("separates remodel states; headroom still sees both linings unless one is demolished", () => {
    for (const [a, b] of [
      ["existing", "new"],
      ["existing", "demolish"],
      ["demolish", "new"],
    ]) {
      const src = room(`${GABLE} ceiling 1100 status ${a}`, `${MONO} status ${b}`);
      expect(conflicts(src)).toEqual([]);
      // Since RM9.307 headroom reads no demolished roof, so only existing + new still overlap.
      expect(facts(src).omitted).toBe(a !== "demolish" && b !== "demolish" ? "overlapping-ceilings" : undefined);
    }
    expect(conflicts(over(`${GABLE} status new`, `${MONO} status new`))).toHaveLength(1);
    // A roof without a status is an existing one.
    expect(conflicts(over(GABLE, `${MONO} status existing`))).toHaveLength(1);
    expect(conflicts(over(`${GABLE} status existing`, MONO))).toHaveLength(1);
    expect(conflicts(over(GABLE, `${MONO} status demolish`))).toEqual([]);
  });

  it("leaves the wing and carried attic cases of #1370 and #1733 alone, and compares only within a storey", () => {
    for (const src of [
      GABLE_ATTIC,
      WING_ATTIC,
      SECTION_ATTIC,
      LOW_ATTIC,
      ringed("at (0,0) size 9000x7000"),
      TWO_OWN_ROOFS.replace("eaves 600", "eaves 700"),
    ])
      expect(conflicts(src)).toEqual([]);
  });

  it("reports a later roof once, on the first earlier one it contradicts, with the count", () => {
    const pairs = (src: string) =>
      conflicts(src).map((d) => [
        ...d
          .hints![0]!.split("`")
          .filter((_, i) => i % 2 === 1)
          .slice(0, 2),
        /contradicts (\d+) earlier roofs in all/.exec(d.message)?.[1],
      ]);
    expect(pairs(over(GABLE, GABLE, MONO))).toEqual([["roof_1", "roof_3", "2"]]);
    expect(pairs(over(GABLE, MONO, GABLE.replace("37", "45")))).toEqual([
      ["roof_1", "roof_2", undefined],
      ["roof_1", "roof_3", "2"],
    ]);
    // Twenty roofs, each unlike the rest: 19 warnings, where one per pair was 190.
    const many = Array.from({ length: 20 }, (_, i) => GABLE.replace("37", String(20 + i)));
    expect(pairs(over(...many)).map((p) => p[2])).toEqual([
      undefined,
      ...Array.from({ length: 18 }, (_, i) => String(i + 2)),
    ]);
    expect(pairs(over(GABLE, GABLE.replace("37", "45"), `${GABLE} status new`))).toEqual([
      ["roof_1", "roof_2", undefined],
    ]);
  });

  it("with several earlier roofs, says what clear heights read among all of them", () => {
    const steep = GABLE.replace("37", "45");
    const last = (...roofs: string[]) => conflicts(over(...roofs)).at(-1)!.message;
    expect(last(GABLE, GABLE, steep)).toContain("None of them supplies a ceiling lining");
    expect(last(GABLE, GABLE, MONO)).toContain("use the lining of this one");
    expect(last(MONO, GABLE, steep)).toContain("use the lining of the only one that declares it");
    expect(last(MONO, `${GABLE} ceiling 1100`, steep)).toContain("Clear heights are omitted");
  });

  it("two walls drawn on one ring are one ring, whatever their overhangs, start or thickness", () => {
    const second = (points: string, thickness = 400) =>
      `wall id=again exterior thickness ${thickness} { ${points} close }`;
    const same = "(0,0) (9000,0) (9000,7000) (0,7000)";
    const other = MONO.replace("400 wall main", "700 wall again");
    for (const wall of [second(same), second("(9000,7000) (9000,0) (0,0) (0,3500) (0,7000)"), second(same, 300)]) {
      const [d, ...more] = conflicts(over(wall, GABLE, other));
      expect(more).toEqual([]);
      expect(d!.message).toContain("over the same wall ring");
    }
    // A `verge` moves the gable edges alone, so neither outline's box holds the other's.
    const again = (roof: string) => roof.replace("wall main", "wall again");
    const crossed = (roof: string) => [roof, again(roof.replace("ridge x", "ridge y"))];
    const wide = GABLE.replace("overhang 400", "overhang 400 verge 800");
    const short = GABLE.replace("overhang 400", "overhang 400 verge 100");
    for (const [a, b] of [
      crossed(wide),
      crossed(short),
      [wide, again(MONO.replace("400", "600"))],
      [short, again(MONO.replace("400", "200"))],
    ])
      for (const pair of [
        [a!, b!],
        [b!, a!],
      ]) {
        const found = conflicts(over(second(same), ...pair));
        expect(found, pair.join("\n")).toHaveLength(1);
        expect(found[0]!.message).toContain("over the same wall ring");
      }
    expect(conflicts(over(second(same), wide, again(short)))).toEqual([]);
    // A slanted ring: the same overhang reaches further past an acute corner than past a square one.
    const corner = (id: string, thickness: number) =>
      `wall id=${id} exterior thickness ${thickness} { (0,0) (8000,0) (0,6000) close }`;
    const slant = (overhang: number, wall: string, pitch: number) =>
      `roof overhang ${overhang} wall ${wall} edges eave verge verge pitch ${pitch} eaves 1250`;
    for (const [m, n] of [
      [100, 700],
      [700, 100],
    ])
      expect(
        conflicts(plan(corner("main", 400), corner("again", 300), slant(m!, "main", 30), slant(n!, "again", 45))),
      ).toHaveLength(1);
    // Another ring, and the same planes on both, are no conflict.
    expect(conflicts(over(second("(0,0) (6000,0) (6000,7000) (0,7000)"), GABLE, other))).toEqual([]);
    expect(conflicts(over(second(same), GABLE, GABLE.replace("400 wall main", "700 wall again")))).toEqual([]);
  });

  it("keeps proven pairs and reports incomplete coverage on a crowded ring", () => {
    const src = over(MONO, ...Array<string>(450).fill(GABLE));
    expect(compile(src).errors).toEqual([]);
    const result = lintWithCoverage(src);
    const found = result.diagnostics.filter((d) => d.code === CODE);
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThan(450);
    expect(found.every((d) => d.hints![0]!.includes("`roof_1`"))).toBe(true);
    expect(result.coverage!.families.find((f) => f.family === "enclosure")!.skipped).toContainEqual(
      expect.objectContaining({ reason: "roof-conflict-budget" }),
    );
  }, 30_000);
});
