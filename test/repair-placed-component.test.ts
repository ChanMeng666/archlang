/**
 * RM9.554: `repair` works on the drawn plan, but a statement inside a `place`d component is written
 * in the component's own coordinates. The number repair writes must be the one that draws the piece
 * where repair put it, whichever way the instance is moved, turned or mirrored; and a statement two
 * storeys draw is not rewritten for one of them.
 */
import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import { applyFixes } from "../src/fix-apply.js";
import type { RFurniture } from "../src/ir.js";
import { lint } from "../src/lint.js";
import { type RepairResult, repair } from "../src/repair.js";

const ROOM = `room id=q at (0,0) size 5000x4000 uses bedroom
    wall id=w exterior thickness 300 { (0,0) (5000,0) (5000,4000) (0,4000) close }`;
const OPENINGS = `door id=d on w at 7000 width 900
    window id=n on w at 2500 width 1200`;

/** One room as component `c`, placed once as `u`. */
const placed = (body: string, where: string, before = ""): string => `plan "r2" {
  units mm
  component c() {
    ${ROOM}
    ${body}
  }
  ${before}
  place c() as u ${where}
}`;

/** The eight ways a `place` can turn and mirror an instance. */
const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270"].flatMap((r) => [r, `${r} mirror x`]);

/** The furniture lines of a source, one space between words. */
const written = (source: string): string[] =>
  source
    .split("\n")
    .filter((l) => l.trim().startsWith("furniture"))
    .map((l) => l.trim());

const furniture = (source: string, level?: number): RFurniture[] => {
  const { ir, levels } = resolvePlan(source);
  const plan = level === undefined ? ir! : levels.find((l) => l.level === level)!.ir;
  return plan.elements.filter((e): e is RFurniture => e.kind === "furniture");
};

/** Every change says where its own output draws the piece. */
const expectTrue = (r: RepairResult): void => {
  for (const c of r.changes) {
    const f = furniture(r.source).find((x) => x.id === c.id || x.id.endsWith(`.${c.id}`))!;
    expect({ x: f.at.x, y: f.at.y }).toEqual(c.to);
    if (c.toRotate !== undefined) expect(f.rotate ?? 0).toBe(c.toRotate);
  }
};

const FAULTS = /^W_(FURNITURE|FIXTURE|DOORWAY|SWING)/;
const faults = (source: string): string[] =>
  lint(source)
    .map((d) => d.code!)
    .filter((c) => FAULTS.test(c));

describe("repair inside a placed component", () => {
  it("writes the bed's position in the component's coordinates", () => {
    const r = repair(
      placed(`${OPENINGS}\n    furniture bed id=b1 at (100,1000) size 2000x1500 rotate 270`, "at (1000,500)"),
    );
    expect(written(r.source)).toEqual(["furniture id=b1 bed at (150, 1000) size 2000x1500 rotate 270"]);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ from: { x: 1100, y: 1500 }, to: { x: 1150, y: 1500 } });
    expect(r.changes[0]!.reason).toContain('written in the coordinates of component "c", placed as "u"');
    expect(faults(r.source)).toEqual([]);
  });

  it("turns a bathtub to the `rotate` that `fix` writes", () => {
    const src = placed("furniture bathtub id=t at (4150,1500) size 700x1700 rotate 270", "at (9000,500) rotate 90");
    const r = repair(src);
    expect(written(r.source)).toEqual(["furniture id=t bathtub at (4150, 1500) size 700x1700 rotate 90"]);
    expectTrue(r);
    const fixes = lint(src).flatMap((d) => (d.code === "W_FIXTURE_BACK_TO_ROOM" ? (d.fixes ?? []) : []));
    expect(applyFixes(src, fixes).output).toContain("size 700x1700 rotate 90");
    expect(faults(r.source)).toEqual([]);
  });

  // [what, the statements in the component, what repair writes whatever the frame]
  const BODIES: [string, string, string[]][] = [
    [
      "`at`, out of a wall",
      "furniture bed id=b at (100,1000) size 2000x1500 rotate 270",
      ["furniture id=b bed at (150, 1000) size 2000x1500 rotate 270"],
    ],
    [
      "`at`, back to the room",
      "furniture wc id=b at (150,1000) size 700x400 rotate 90",
      ["furniture id=b wc at (150, 1000) size 700x400 rotate 270"],
    ],
    [
      "`anchor`, re-expressed as an `inset`",
      "furniture wardrobe id=b in q anchor left size 600x1500",
      ["furniture id=b wardrobe in q anchor left inset 150 size 600x1500"],
    ],
    [
      "`anchor … flush`, measured from the wall's face",
      "furniture table id=a at (150,1600) size 200x900\n    furniture chest_of_drawers id=b in q anchor left flush size 500x900",
      [
        "furniture id=a table at (150, 1600) size 200x900",
        "furniture id=b chest_of_drawers in q anchor left flush inset 200 size 500x900",
      ],
    ],
    [
      "`centered`, which becomes an `at`",
      "furniture table id=a at (1600,1200) size 1000x1600\n    furniture table id=b in q centered size 1000x1000",
      [
        "furniture id=a table at (1600, 1200) size 1000x1600",
        "furniture id=b table at (2600, 1500) size 1000x1000 in q",
      ],
    ],
    [
      "`anchor` with a derived turn, which becomes an `at` and a `rotate`",
      "furniture chest_of_drawers id=a at (150,1100) size 500x800 rotate 270\n    furniture wc id=b in q anchor left flush size 700x400",
      [
        "furniture id=a chest_of_drawers at (150, 1100) size 500x800 rotate 270",
        "furniture id=b wc at (150, 1900) size 700x400 rotate 270 in q",
      ],
    ],
  ];
  for (const [what, body, want] of BODIES)
    it(`writes the same statement in every frame: ${what}`, () => {
      for (const frame of FRAMES) {
        const r = repair(placed(body, `at (9000,500)${frame}`));
        expect(written(r.source), frame).toEqual(want);
        expect(r.changes.length, frame).toBeGreaterThan(0);
        expectTrue(r);
        expect(repair(r.source).source, frame).toBe(r.source);
        expect(r.source, frame).not.toContain("u.q");
      }
    });

  it("composes nested places, and reads a room of the inner one", () => {
    const r = repair(`plan "n" {
  component c() {
    ${ROOM}
    furniture table id=t at (3300,3000) size 1000x900
  }
  component o() {
    place c() as i at (100,200) rotate 90 mirror x
    furniture wardrobe id=z in i.q anchor top size 1500x600
  }
  place o() as u at (9000,500) rotate 90
}`);
    expect(written(r.source)).toEqual([
      "furniture id=t table at (3300, 2950) size 1000x900",
      "furniture id=z wardrobe in i.q anchor top inset 150 size 1500x600",
    ]);
    expectTrue(r);
    expect(faults(r.source)).toEqual([]);
  });

  it("reports a turn stated by `facing` with the component's own `rotate`", () => {
    const r = repair(
      placed(
        "furniture counter id=b at (150,1500) size 600x600 facing k\n    furniture table id=k at (150,3000) size 600x500",
        "at (9000,500) rotate 90",
      ),
    );
    const said = r.unresolved.find((u) => u.id === "b")?.reason ?? "";
    expect(said).toContain("replace it with `rotate 270`");
  });
});

describe("repair of a statement that draws on two storeys", () => {
  const storeys = (upper: string): string => `plan "s" {
  component c() {
    ${ROOM}
    furniture bed id=b at (100,1000) size 2000x1500 rotate 270
  }
  level 0 { place c() as u at (1000,500) }
  level 1 { ${upper} }
}`;

  it("leaves it as written and reports it on both", () => {
    const src = storeys("place c() as v at (3000,500) rotate 180");
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.map((u) => [u.level, u.id])).toEqual([
      [0, "u.b"],
      [1, "v.b"],
    ]);
    expect(r.unresolved[0]!.reason).toContain("expands to 2 pieces (u.b, and 1 on other storeys)");
    expect(r.unresolved[1]!.reason).toContain("expands to 2 pieces (v.b, and 1 on other storeys)");
  });

  it("still repairs one that a storey only names in an untaken `if`", () => {
    const r = repair(storeys("room id=r at (0,0) size 4000x3000 if 1 == 2 { place c() as v at (0,0) }"));
    expect(written(r.source)).toEqual(["furniture id=b bed at (150, 1000) size 2000x1500 rotate 270"]);
    expect(r.unresolved).toEqual([]);
  });
});
