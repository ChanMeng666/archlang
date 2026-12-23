/**
 * Card RM9.308: `diffPlans` compares roofs and roof windows on every storey, paired by geometry
 * (`src/diff-roofs.ts`, whose header states the rule). Every case is also read the other way round.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe as suite, expect, it } from "vitest";
import { diffPlans, type PlanDiff } from "../src/diff.js";
import { makeVirtualWorld } from "../src/index.js";
import { runs } from "./setup/fast-check.js";
import { invertRoof, invertRoofWindow, sortKeys } from "./helpers/invert-roof-changes.js";

const flat = (...lines: string[]) =>
  `plan "R" {\n  units mm\n  room id=r at (0,0) size 9000x8000 label "Room"\n  ${lines.join("\n  ")}\n}\n`;
/** Two storeys with nothing but a room on the lower one: the roofs stand on level 2. */
const upper = (...lines: string[]) =>
  `plan "R" {\n  units mm\n  level 1 { room id=g at (0,0) size 9000x8000 label "Ground" }\n` +
  `  level 2 {\n    room id=u at (0,0) size 9000x8000 label "Attic"\n    ${lines.join("\n    ")}\n  }\n}\n`;
const rect = (x0: number, y0: number, x1: number, y1: number) =>
  `(${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1})`;
const gable = (x0: number, y0: number, x1: number, y1: number, tail = "ridge x pitch 30 eaves 2500") =>
  `roof polygon ${rect(x0, y0, x1, y1)} ${tail}`;

const byJson = (a: unknown, b: unknown) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
/** The diff, after checking that the other direction is its inverse and each side equals itself. */
function both(a: string, b: string): PlanDiff {
  const ab = diffPlans(a, b);
  const ba = diffPlans(b, a);
  expect(ab.diagnostics).toEqual([]);
  expect(ab.ok && ba.ok).toBe(true);
  expect(ba.roofs.map(invertRoof).sort(byJson)).toEqual(ab.roofs.map(sortKeys).sort(byJson));
  expect(ba.roofWindows.map(invertRoofWindow).sort(byJson)).toEqual(ab.roofWindows.map(sortKeys).sort(byJson));
  for (const s of [a, b]) {
    const d = diffPlans(s, s);
    expect([d.roofs, d.roofWindows, d.summary]).toEqual([[], [], []]);
  }
  return ab;
}
const kinds = (d: PlanDiff) => d.roofs.map((r) => `${r.idBefore ? `${r.idBefore}>` : ""}${r.id} ${r.change}`);

/** The reporter's remodel (#1909): three roofs with no id on the top storey, two of them re-cut to a
 *  shared line at y = 0, the third untouched. */
const HAUS = (north: number) => gable(-500, north, 9500, 8500, "ridge x pitch 26 eaves 1200");
const NORD = (south: number) => gable(0, -9000, 9000, south, "ridge y pitch 30 eaves 1200");
const VERANDA = gable(9500, 2000, 12000, 6000, "rise left pitch 8 eaves 2200");

suite("roofs on every storey (#1909)", () => {
  it("pairs the reporter's three upper-storey roofs and reports the two outlines", () => {
    const d = both(upper(HAUS(-1340), NORD(-140), VERANDA), upper(HAUS(0), NORD(0), VERANDA));
    expect(d.roofs).toEqual([
      {
        id: "roof_1",
        level: 2,
        change: "resized",
        areaBeforeM2: 98.4,
        areaAfterM2: 85,
        edges: { top: 1340, bottom: 0, left: 0, right: 0 },
        // Half the depth times tan 26°, above the 1,200 mm eaves: 4,920 and 4,250 mm.
        ridgeBeforeMm: 3599.64,
        ridgeAfterMm: 3272.86,
      },
      {
        id: "roof_2",
        level: 2,
        change: "resized",
        areaBeforeM2: 79.74,
        areaAfterM2: 81,
        edges: { top: 0, bottom: 140, left: 0, right: 0 },
      },
    ]);
    expect(d.summary).toEqual([
      "Roof roof_1 on level 2: resized (98.4 m² → 85.0 m²; top edge +1340 mm); ridge 3600 mm → 3273 mm",
      "Roof roof_2 on level 2: resized (79.7 m² → 81.0 m²; bottom edge +140 mm)",
    ]);
  });

  it("a roof inserted ahead of the others is the only one reported, though every id shifts", () => {
    const extra = gable(-6000, 0, -3000, 3000, "rise left pitch 5 eaves 2200");
    const d = both(upper(HAUS(0), NORD(0), VERANDA), upper(extra, HAUS(0), NORD(0), VERANDA));
    expect(kinds(d)).toEqual(["roof_1 added"]);
    expect(d.roofs[0]).toEqual({
      id: "roof_1",
      level: 2,
      change: "added",
      areaAfterM2: 9,
      fallsAfterDeg: [90],
      pitchAfterDeg: 5,
      eavesAfterMm: 2200,
      ridgeAfterMm: 2462.47, // 3,000 mm at tan 5° above the eaves
    });
  });

  it("an insert and a re-cut together: the re-cut roof keeps its partner and says both ids", () => {
    const extra = gable(-6000, 0, -3000, 3000, "rise left pitch 5 eaves 2200");
    const d = both(upper(HAUS(-1340), VERANDA), upper(extra, HAUS(0), VERANDA));
    expect(kinds(d)).toEqual(["roof_1>roof_2 resized", "roof_1 added"]);
  });

  it("each storey is compared with the same storey; a storey on one side only adds or removes", () => {
    const three = (top: string) => upper(gable(0, 0, 9000, 8000)).replace(/\}\n$/, `  level 3 { ${top} }\n}\n`);
    const room = `room id=t at (0,0) size 4000x4000 label "Top"`;
    const d = both(upper(gable(0, 0, 9000, 8000)), three(`${room}\n ${gable(0, 0, 4000, 4000)}\n`));
    expect(d.roofs.map((r) => [r.level, r.change])).toEqual([[3, "added"]]);
  });

  it("a plan without levels stands beside the other side's lowest storey", () => {
    const one = flat(gable(0, 0, 9000, 8000));
    const levelled = `plan "R" {\n  units mm\n  level 4 {\n room id=r at (0,0) size 9000x8000 label "Room"\n ${gable(0, 0, 9000, 8000)}\n }\n}\n`;
    expect(both(one, levelled).roofs).toEqual([]);
  });
});

suite("one change at a time", () => {
  const base = gable(0, 0, 9000, 8000);
  const one = (after: string) => both(flat(base), flat(after)).roofs;

  it("pitch, and the ridge it lifts", () => {
    expect(one(gable(0, 0, 9000, 8000, "ridge x pitch 45 eaves 2500"))).toEqual([
      {
        id: "roof_1",
        change: "changed",
        pitchBeforeDeg: 30,
        pitchAfterDeg: 45,
        ridgeBeforeMm: 4809.4, // 2,500 + 4,000 · tan 30°
        ridgeAfterMm: 6500,
      },
    ]);
  });
  it("eaves height", () => {
    expect(one(gable(0, 0, 9000, 8000, "ridge x pitch 30 eaves 2800"))).toMatchObject([
      { change: "changed", eavesBeforeMm: 2500, eavesAfterMm: 2800, ridgeBeforeMm: 4809.4, ridgeAfterMm: 5109.4 },
    ]);
  });
  it("the directions the planes fall in", () => {
    const [r, ...rest] = both(
      flat(gable(0, 0, 8000, 8000)),
      flat(gable(0, 0, 8000, 8000, "ridge y pitch 30 eaves 2500")),
    ).roofs;
    expect(rest).toEqual([]);
    expect(r).toEqual({ id: "roof_1", change: "changed", fallsBeforeDeg: [0, 180], fallsAfterDeg: [90, 270] });
    const mono = (dir: string) => flat(gable(0, 0, 8000, 8000, `rise ${dir} pitch 10 eaves 2500`));
    // `rise up` climbs towards the top of the page, so it falls down it.
    expect(both(mono("up"), mono("right")).roofs).toEqual([
      { id: "roof_1", change: "changed", fallsBeforeDeg: [180], fallsAfterDeg: [270] },
    ]);
  });
  // RM9.207: the depth is 8,000; `up` is the side the page's top edge belongs to.
  const sided = (tail: string) => gable(0, 0, 9000, 8000, `ridge x pitch 37 eaves 2500 ${tail}`);
  const side = (fallDeg: number, pitchDeg: number, eavesMm: number) => ({ fallDeg, pitchDeg, eavesMm });
  it("a gable's two sides swapped, though its falls, steepest pitch, lowest eaves and ridge are the same", () => {
    const swapped = gable(0, 0, 9000, 8000, "ridge x pitch 25 eaves 2500 up pitch 37");
    const d = both(flat(sided("up pitch 25")), flat(swapped));
    expect(d.roofs).toEqual([
      {
        id: "roof_1",
        change: "changed",
        sidesBefore: [side(0, 25, 2500), side(180, 37, 2500)],
        sidesAfter: [side(0, 37, 2500), side(180, 25, 2500)],
      },
    ]);
    expect(d.summary).toEqual([
      "Roof roof_1: sides up 25° from 2500 mm and down 37° from 2500 mm → up 37° from 2500 mm and down 25° from 2500 mm",
    ]);
  });
  it("the two sides' values swapped, on the upper storey: one row (what RM9.381's report rests on)", () => {
    const plan = (tail: string) => upper(gable(0, 0, 9000, 8000, `ridge x ${tail}`));
    const [north, south] = ["pitch 25 eaves 2500", "pitch 37 eaves 1250"];
    const d = both(plan(`${south} up ${north}`), plan(`${south} down ${north} up ${south}`));
    expect(d.roofs).toEqual([
      {
        id: "roof_1",
        level: 2,
        change: "changed",
        sidesBefore: [side(0, 25, 2500), side(180, 37, 1250)],
        sidesAfter: [side(0, 37, 1250), side(180, 25, 2500)],
      },
    ]);
    expect(d.summary).toHaveLength(1);
  });
  it("one side's pitch or eaves height, and a side given its own", () => {
    const [before, down] = [[side(0, 25, 2500), side(180, 37, 2500)], side(180, 37, 2500)];
    const from = (tail: string) => both(flat(sided("up pitch 25")), flat(sided(tail))).roofs;
    expect(from("up pitch 30")).toMatchObject([{ sidesBefore: before, sidesAfter: [side(0, 30, 2500), down] }]);
    expect(from("up pitch 25 eaves 2700")).toMatchObject([
      { sidesBefore: before, sidesAfter: [side(0, 25, 2700), down] },
    ]);
    // The same roof with its sides alike has one pitch, read in each direction.
    const [alike] = from("");
    expect(alike).toMatchObject({ sidesBefore: before, sidesAfter: [side(0, 37, 2500), down] });
    expect(Object.keys(alike!).filter((k) => /pitch|eaves/.test(k))).toEqual([]);
    // Written on a side, but the common values again: a plain gable.
    expect(both(flat(sided("up pitch 37")), flat(sided(""))).roofs).toEqual([]);
  });
  it("sides nearer each other than the tolerance keep their own figures", () => {
    const from = (a: string, b: string) => both(flat(sided(a)), flat(sided(b))).roofs;
    // 2 mm on one side is no change, whichever side of the 10 mm between the two it falls.
    expect(from("up eaves 2510", "up eaves 2512")).toEqual([]);
    expect(from("up pitch 37.04", "up pitch 37.06")).toEqual([]);
    // 18 mm on one side is one, though both heights are within 10 mm of the other side's.
    expect(from("up eaves 2491", "up eaves 2509")).toMatchObject([
      {
        change: "changed",
        sidesBefore: [side(0, 37, 2491), side(180, 37, 2500)],
        sidesAfter: [side(0, 37, 2509), side(180, 37, 2500)],
      },
    ]);
    // The same 2 mm on a roof 20 m away: still that roof, moved.
    const far = gable(20000, 0, 29000, 8000, "ridge x pitch 37 eaves 2500 up eaves 2512");
    expect(both(flat(sided("up eaves 2510")), flat(far)).roofs).toMatchObject([
      { id: "roof_1", change: "moved", offset: { dx: 20000, dy: 0 } },
    ]);
  });
  it.each([
    ["mirror x", 0, 180],
    ["mirror y", 180, 0],
    ["rotate 90", 90, 270],
  ])("a side changed in an imported file placed with `%s`, on the upper storey", (placement, up, down) => {
    const roofs = (from: number, to: number) => {
      const wing = (eaves: number) => flat(sided(`up pitch 25 eaves ${eaves}`));
      const world = makeVirtualWorld({ "a.arch": wing(from), "b.arch": wing(to) });
      const plan = (file: string) =>
        upper(`place wing() as w at (20000,20000) ${placement}`).replace(
          "  units mm\n",
          `  units mm\n  import "${file}.arch" as wing\n`,
        );
      const d = diffPlans(plan("a"), plan("b"), { world });
      expect(d.diagnostics).toEqual([]);
      return d.roofs;
    };
    const byFall = (eaves: number) => [side(up, 25, eaves), side(down, 37, 2500)].sort((a, b) => a.fallDeg - b.fallDeg);
    const [r, ...rest] = roofs(2700, 2900);
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ level: 2, change: "changed", sidesBefore: byFall(2700), sidesAfter: byFall(2900) });
    expect(roofs(2700, 2700)).toEqual([]);
  });
  it("a roof with unlike sides added", () => {
    const d = both(flat(), flat(sided("up pitch 25")));
    expect(d.roofs).toMatchObject([{ change: "added", sidesAfter: [side(0, 25, 2500), side(180, 37, 2500)] }]);
    expect(d.summary[0]).toContain("sides up 25° from 2500 mm and down 37° from 2500 mm");
  });
  it("planes declared on an outline that had none", () => {
    const d = both(flat(`roof polygon ${rect(0, 0, 9000, 8000)}`), flat(base));
    expect(d.roofs).toEqual([
      {
        id: "roof_1",
        change: "changed",
        fallsAfterDeg: [0, 180],
        pitchAfterDeg: 30,
        eavesAfterMm: 2500,
        ridgeAfterMm: 4809.4,
      },
    ]);
    expect(d.summary).toEqual([
      "Roof roof_1: falls none → up and down, pitch none → 30°, eaves none → 2500 mm, ridge none → 4809 mm",
    ]);
  });
  it("a move, near and far", () => {
    expect(one(gable(300, -200, 9300, 7800))).toEqual([
      { id: "roof_1", change: "moved", offset: { dx: 300, dy: -200 } },
    ]);
    expect(one(gable(20000, 0, 29000, 8000))).toEqual([
      { id: "roof_1", change: "moved", offset: { dx: 20000, dy: 0 } },
    ]);
  });
  it("a roof far away with other planes is another roof", () => {
    expect(one(gable(20000, 0, 29000, 8000, "ridge x pitch 31 eaves 2500")).map((r) => r.change)).toEqual([
      "removed",
      "added",
    ]);
  });
  it("nothing within the tolerances, and nothing for an outline written another way", () => {
    expect(one(gable(0, 0, 9000, 8009))).toEqual([]);
    expect(one(gable(0, 0, 9000, 8000, "ridge x pitch 30 eaves 2510"))).toEqual([]);
    expect(one(gable(0, 0, 9000, 8011)).map((r) => r.change)).toEqual(["resized"]);
    const plain = (pts: string) => flat(`roof polygon ${pts}`);
    const L = "(0,0) (9000,0) (9000,4000) (4000,4000) (4000,8000) (0,8000)";
    expect(both(plain(L), plain("(4000,8000) (0,8000) (0,3000) (0,0) (9000,0) (9000,4000) (4000,4000)")).roofs).toEqual(
      [],
    );
    expect(both(plain(L), plain("(0,8000) (4000,8000) (4000,4000) (9000,4000) (9000,0) (0,0)")).roofs).toEqual([]);
  });
  it("figures round the same way in both directions", () => {
    const r = one("roof polygon (0,-12.125) (9000,-12.125) (9000,8000) (0,8000) ridge x pitch 30 eaves 2500");
    expect(r).toMatchObject([{ change: "resized", edges: { top: -12.13, bottom: 0 } }]);
    expect(one(gable(0.5, 0, 9010.5, 8000))).toMatchObject([{ change: "resized", edges: { left: 0.5, right: 10.5 } }]);
    const back = both(flat(gable(0, 0, 9010.5, 8000)), flat(base));
    expect(back.summary[0]).toContain("right edge -11 mm");
    expect(both(flat(base), flat(gable(0, 0, 9010.5, 8000))).summary[0]).toContain("right edge +11 mm");
  });
  it("which vertex an outline is written from decides nothing", () => {
    const start = (pts: string, k: number) => {
      const p = pts.split(" ");
      return [...p.slice(k), ...p.slice(0, k)].join(" ");
    };
    const tail = "ridge x pitch 30 eaves 2500";
    // 10 mm on one side and 20 mm on the other: a move seen from one corner only is a new outline.
    const b = rect(10, 0, 9020, 8000);
    const seen = [0, 1, 2, 3].flatMap((i) =>
      [0, 1, 2, 3].map((k) =>
        JSON.stringify(
          both(
            flat(`roof polygon ${start(rect(0, 0, 9000, 8000), i)} ${tail}`),
            flat(`roof polygon ${start(b, k)} ${tail}`),
          ).roofs,
        ),
      ),
    );
    expect(new Set(seen).size).toBe(1);
    expect(JSON.parse(seen[0]!)).toMatchObject([{ change: "moved", offset: { dx: 15, dy: 0 } }]);
  });
  it("a roof marked for demolition is gone; new and existing are not told apart", () => {
    expect(one(`${base} status new`)).toEqual([]);
    const gone = both(flat(base, "roof_window at (2000,2000) width 780 length 1180"), flat(`${base} status demolish`));
    expect(kinds(gone)).toEqual(["roof_1 removed"]);
    expect(gone.roofWindows.map((w) => w.change)).toEqual(["removed"]);
  });
});

suite("a pairing that is not unique is not made", () => {
  it("a roof cut in half is one removed and two added", () => {
    const d = both(flat(gable(0, 0, 9000, 8000)), flat(gable(0, 0, 4500, 8000), gable(4500, 0, 9000, 8000)));
    expect(d.roofs.map((r) => r.change)).toEqual(["removed", "added", "added"]);
  });
  it("two equal canopies that both jump elsewhere are not guessed at", () => {
    const c = (x: number, y: number) => gable(x, y, x + 1000, y + 1000, "rise up pitch 5 eaves 2200");
    const d = both(flat(c(0, 0), c(3000, 0)), flat(c(0, 5000), c(3000, 5000)));
    expect(d.roofs.map((r) => r.change)).toEqual(["removed", "removed", "added", "added"]);
  });
  it("a new roof beside the old one marked for demolition compares with the old one", () => {
    const old = gable(0, 0, 9000, 8000);
    const d = both(flat(old), flat(gable(0, 0, 9000, 8000, "ridge x pitch 45 eaves 2500"), `${old} status demolish`));
    expect(d.roofs).toMatchObject([{ id: "roof_1", change: "changed", pitchBeforeDeg: 30, pitchAfterDeg: 45 }]);
  });
  it("the shared area is the outlines', not their boxes'", () => {
    // Two L shapes filling opposite corners of one 9 m square: the same box, 18 m² of 72 m² shared.
    const a = "(0,0) (9000,0) (9000,3000) (3000,3000) (3000,9000) (0,9000)";
    const b = "(9000,9000) (0,9000) (0,6000) (6000,6000) (6000,0) (9000,0)";
    const d = both(flat(`roof polygon ${a}`), flat(`roof polygon ${b}`));
    expect(d.roofs.map((r) => r.change)).toEqual(["removed", "added"]);
  });
});

suite("roof windows", () => {
  const roof = gable(0, 0, 9000, 8000);
  const win = (x: number, y: number, w = 780, l = 1180, tail = "") =>
    `roof_window at (${x},${y}) width ${w} length ${l}${tail}`;
  const pair = (a: string[], b: string[]) => both(upper(roof, ...a), upper(roof, ...b));

  it("added, removed, moved and resized, on the upper storey", () => {
    expect(pair([], [win(2000, 2000)]).roofWindows).toEqual([
      { id: "roof_window_1", level: 2, change: "added", roof: "roof_1", widthAfterMm: 780, lengthAfterMm: 1180 },
    ]);
    const moved = pair([win(2000, 2000)], [win(2100, 2000)]);
    expect(moved.roofWindows).toEqual([
      { id: "roof_window_1", level: 2, change: "moved", roof: "roof_1", offset: { dx: 100, dy: 0 } },
    ]);
    expect(moved.summary).toEqual(["Roof window roof_window_1 on level 2: moved 100 mm right"]);
    expect(pair([win(2000, 2000)], [win(6000, 2000)]).roofWindows).toMatchObject([
      { change: "moved", offset: { dx: 4000, dy: 0 } },
    ]);
    expect(pair([win(2000, 2000)], [win(2000, 2000, 940, 1180)]).roofWindows).toEqual([
      { id: "roof_window_1", level: 2, change: "resized", roof: "roof_1", widthBeforeMm: 780, widthAfterMm: 940 },
    ]);
  });
  it("a window inserted ahead shifts ids and reports only itself", () => {
    const d = pair([win(4000, 2000), win(6000, 2000)], [win(2000, 2000), win(4000, 2000), win(6000, 2000)]);
    expect(d.roofWindows.map((w) => [w.id, w.change])).toEqual([["roof_window_1", "added"]]);
  });
  it("a host renumbered by an insert is the same host; another roof is a re-host", () => {
    const far = gable(-9000, 0, -5000, 4000);
    const w = win(2000, 2000);
    expect(both(flat(roof, w), flat(far, roof, w)).roofWindows).toEqual([]);
    const b = gable(0, 0, 9000, 8000, "ridge x pitch 20 eaves 5500");
    const a = gable(0, 0, 9000, 8000);
    const d = both(flat(a, b, `${w} roof roof_1`), flat(a, b, `${w} roof roof_2`));
    expect(d.roofs).toEqual([]);
    expect(d.roofWindows).toEqual([{ id: "roof_window_1", change: "rehosted", roof: "roof_2", roofBefore: "roof_1" }]);
    expect(d.summary).toEqual(["Roof window roof_window_1: re-hosted: roof roof_1 → roof roof_2"]);
  });
  it("distinguishes a lost host from one that kept its geometry under a different number", () => {
    const w = "roof_window id=w at (2000,2000) width 780 length 1180";
    const left = gable(0, 0, 4500, 8000);
    const right = gable(4500, 0, 9000, 8000);
    const split = both(flat(roof, w), flat(left, right, w));
    expect(split.roofWindows).toEqual([{ id: "w", change: "rehosted", roofBefore: "roof_1", roof: "roof_1" }]);
    expect(split.summary.at(-1)).toBe("Roof window w: re-hosted: roof roof_1 (removed) → roof roof_1");

    const far = gable(-9000, 0, -1000, 8000);
    const moved = both(flat(roof, w), flat(far, roof, w.replace("(2000,", "(-3000,")));
    expect(moved.summary.at(-1)).toContain("re-hosted: roof roof_1 (now roof_2) → roof roof_1");
  });

  it("names the former host's new number even when the window moves to a third number", () => {
    const far = gable(-9000, 0, -1000, 8000);
    const east = gable(10000, 0, 19000, 8000);
    const w = (x: number) => win(x, 2000).replace("roof_window", "roof_window id=w");
    const d = both(flat(roof, east, w(2000)), flat(far, roof, east, w(12000)));
    expect(d.summary.at(-1)).toContain("re-hosted: roof roof_1 (now roof_2) → roof roof_3");
  });

  it("a window id written on both sides pairs wherever it went", () => {
    const named = (x: number, w: number) => win(x, 2000, w).replace("roof_window", "roof_window id=velux");
    expect(pair([named(2000, 780)], [named(7000, 940)]).roofWindows).toMatchObject([
      { id: "velux", change: "resized", offset: { dx: 5000, dy: 0 }, widthBeforeMm: 780, widthAfterMm: 940 },
    ]);
  });
  it("a row shifted past itself is a tie, reported as removes and adds", () => {
    const row = (x: number) => [win(x, 2000), win(x + 1500, 2000)];
    expect(pair(row(2000), row(2700)).roofWindows.map((w) => w.change)).toEqual([
      "removed",
      "removed",
      "added",
      "added",
    ]);
  });
  it("does not accumulate a list of every accepted pair of tied windows", () => {
    // Observe the old pass's hits.push([a, b]) directly. Heap deltas depend on GC timing.
    const n = 64;
    const row = (y: number) => flat(roof, ...Array.from({ length: n }, (_, i) => win(200 + i * 130, y, 100, 100)));
    const a = row(1000);
    const b = row(2000);
    const push = Array.prototype.push;
    let longest = 0;
    let planted: number;
    let d: PlanDiff;
    try {
      Array.prototype.push = function (this: unknown[], ...items: unknown[]) {
        const length = push.apply(this, items);
        if (Array.isArray(items[0]) && items[0].length === 2) longest = Math.max(longest, length);
        return length;
      };
      // Positive control for the previous storage strategy.
      const hits: number[][] = [];
      for (let i = 0; i < n * n; i++) hits.push([Math.floor(i / n), i % n]);
      planted = longest;
      longest = 0;
      d = diffPlans(a, b);
    } finally {
      Array.prototype.push = push;
    }
    expect(planted).toBe(n * n);
    expect(d.roofWindows).toHaveLength(2 * n);
    expect(longest).toBeLessThanOrEqual(2 * n);
  });

  it("two long rows of equal windows that all tie are still compared", () => {
    const row = (y: number) =>
      Array.from({ length: 1200 }, (_, i) => `roof_window at (${150 + i * 200},${y}) width 100 length 100 roof roof_1`);
    const roof = gable(0, 0, 250000, 8000);
    const d = diffPlans(flat(roof, ...row(1000)), flat(roof, ...row(2000)));
    expect([d.roofsOmitted, d.roofs.length, d.roofWindows.length]).toEqual([undefined, 0, 2400]);
  }, 60_000);
});

suite("laws", () => {
  it("every example equals itself, roofs included", () => {
    const dir = join(__dirname, "../examples");
    let roofed = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".arch"))) {
      const src = readFileSync(join(dir, f), "utf8");
      if (!/^\s*roof /m.test(src) || /^\s*import /m.test(src)) continue;
      const d = diffPlans(src, src);
      expect([f, d.ok, d.roofs, d.roofWindows, d.roofsOmitted]).toEqual([f, true, [], [], undefined]);
      roofed++;
    }
    expect(roofed).toBeGreaterThan(5);
  }, 60_000);

  it("random roofs: either direction is the other's inverse, and a shuffle changes nothing", () => {
    const n = (max: number) => fc.integer({ min: 0, max }).map((v) => v * 500);
    const one = fc
      .tuple(
        n(16),
        n(16),
        fc.integer({ min: 2, max: 12 }),
        fc.integer({ min: 2, max: 12 }),
        fc.constantFrom("ridge x", "ridge y", "rise up"),
        fc.constantFrom(20, 35),
        fc.constantFrom("", " pitch 25", " pitch 35"),
      )
      .map(([x, y, w, h, dir, p, own]) => {
        const at = own && dir !== "rise up" ? `${dir === "ridge x" ? " up" : " left"}${own}` : "";
        return gable(x, y, x + w * 500, y + h * 500, `${dir} pitch ${p} eaves 2500${at}`);
      });
    const list = fc.array(one, { minLength: 0, maxLength: 5 });
    fc.assert(
      fc.property(list, list, (a, b) => {
        both(flat(...a), flat(...b));
        expect(diffPlans(flat(...a), flat(...[...a].reverse())).roofs).toEqual([]);
      }),
      { numRuns: runs(60) },
    );
  }, 60_000);

  it("past its step budget it reports that it did not compare, and still returns", () => {
    // Two combs of 1,500 teeth: every edge pair is read for the shared area.
    const comb = (d: number) => {
      const pts = ["(0,0)", `(${3000 * 20},0)`];
      for (let i = 3000; i > 0; i--) pts.push(`(${i * 20},${i % 2 ? 5000 + d : 5000})`);
      return flat(`roof polygon ${pts.join(" ")}`);
    };
    const d = diffPlans(comb(300), comb(600));
    expect(d.ok).toBe(true);
    expect([d.roofs, d.roofWindows, d.roofsOmitted]).toEqual([[], [], "budget"]);
    expect(d.summary).toEqual(["Roofs and roof windows not compared (comparison budget exhausted)"]);
  }, 60_000);
});
