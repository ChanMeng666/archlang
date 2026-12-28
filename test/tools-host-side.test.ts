/** The offline host-side replay checks a door's directed wall, opening and panel against hand measurements. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { describe, resolvePlan } from "../src/index.js";
// @ts-expect-error Plain JavaScript checkout example. Vitest resolves the package to the public source entry.
import { compare, main, original } from "../tools/host-side/replay.mjs";

const source: string = original;
const line = "(split,0) (split,8000)";
const door = "door id=link barn on mid at 4000 width 900 swing in slide right open 0";
const at = (y: number) => source.replace("at 4000", "at " + y);
const cut = {
  centre: [4500, 4000],
  width: 900,
  along: 4000,
  jambs: [
    [4500, 3550],
    [4500, 4450],
  ],
};
const west = {
  ...cut,
  level: 1,
  instance: null,
  id: "link",
  host: "mid",
  hostInstance: null,
  start: [4500, 0],
  direction: [0, 1],
  length: 8000,
  thickness: 120,
  side: "right",
  normal: [-1, 0],
  face: [4440, 4000],
  oppositeFace: [4560, 4000],
  leaf: { open: 0, travel: 0, projectedCentre: [4500, 4000] },
};

it("reports the hand table at 15 mm, including every unpaired key and both swapped doors", () => {
  const out = vi.fn();
  const err = vi.fn();
  expect(main(["15"], out, err)).toBe(0);
  expect(err).not.toHaveBeenCalled();
  expect(out).toHaveBeenCalledTimes(1);
  const json = out.mock.calls[0]![0];
  expect(Buffer.byteLength(json)).toBeLessThan(20_000);
  const table = JSON.parse(json);
  expect(table.translated).toMatchObject({
    toleranceMm: 15,
    rows: [
      {
        status: "tracked",
        before: west,
        after: {
          host: "mid",
          along: 4000,
          face: [4940, 4000],
          oppositeFace: [5060, 4000],
          centre: [5000, 4000],
          jambs: [
            [5000, 3550],
            [5000, 4450],
          ],
        },
        delta: { centre: [500, 0], along: 0, jambs: [0, 0], sideChanged: false, withinTolerance: true },
      },
    ],
  });
  const reverse = {
    direction: [0, -1],
    start: [4500, 8000],
    along: 4000,
    jambs: [
      [4500, 4450],
      [4500, 3550],
    ],
  };
  expect(table.reversed.rows).toMatchObject([
    {
      status: "changed",
      after: { ...reverse, side: "right", normal: [1, 0], face: [4560, 4000] },
      delta: { reversed: true, sideChanged: true, centre: [0, 0], along: 0, jambs: [0, 0] },
    },
  ]);
  expect(table.sameFace.rows).toMatchObject([
    {
      status: "tracked",
      after: { ...reverse, side: "left", normal: [-1, 0], face: [4440, 4000] },
      delta: { reversed: true, sideChanged: false },
    },
  ]);
  expect(table.split.rows).toMatchObject([
    {
      status: "confirm",
      reason: "multiple host segments",
      after: {
        ...cut,
        host: "mid",
        segments: 2,
        segment: 0,
        length: 6000,
        candidates: [
          [
            { x: 4500, y: 0 },
            { x: 4500, y: 6000 },
          ],
          [
            { x: 4500, y: 6000 },
            { x: 4500, y: 8000 },
          ],
        ],
      },
    },
  ]);
  expect(table.replaced.rows).toMatchObject([
    {
      status: "confirm",
      reason: "different host",
      before: west,
      after: { ...cut, host: "newWall" },
    },
  ]);
  const shifted = {
    status: "changed",
    before: west,
    after: {
      along: 4016,
      centre: [4500, 4016],
      jambs: [
        [4500, 3566],
        [4500, 4466],
      ],
    },
    delta: { centre: [0, 16], along: 16, jambs: [16, 16], openChanged: false, withinTolerance: false },
  };
  expect(table.offset.rows).toMatchObject([shifted]);
  const upstairs = { status: "tracked", before: { ...west, level: 2 }, after: { ...west, level: 2 } };
  expect(table.storeys.rows).toMatchObject([shifted, upstairs]);
  expect(table.lost.rows).toMatchObject([
    { status: "confirm", before: west, after: null },
    upstairs,
    { status: "confirm", before: null, after: { level: 1, id: "other" } },
  ]);
  expect(table.leaf.rows).toMatchObject([
    {
      status: "tracked",
      before: west,
      after: { ...cut, leaf: { open: 1, travel: 900, projectedCentre: [4500, 4900] } },
      delta: { openChanged: true, along: 0, centre: [0, 0], jambs: [0, 0] },
    },
  ]);
  expect(table.swapped.rows).toMatchObject([
    { status: "confirm", neighbour: "next", before: west, after: { id: "link", along: 6000 }, delta: { along: 2000 } },
    {
      status: "confirm",
      neighbour: "link",
      before: { id: "next", along: 6000 },
      after: { id: "next", along: 4000 },
      delta: { along: -2000 },
    },
  ]);
});

it("uses the caller's inclusive centre tolerance in both directions, never to remap a door", () => {
  expect(compare(source, at(4016), 16).rows).toMatchObject([
    { status: "tracked", delta: { along: 16, withinTolerance: true } },
  ]);
  expect(compare(source, at(3984), 15.99).rows).toMatchObject([
    { status: "changed", delta: { along: -16, withinTolerance: false } },
  ]);
  const pair = source.replace(door, door + "\n" + door.replace("link", "next").replace("4000", "6000"));
  const swapped = pair.replace("id=link", "id=temp").replace("id=next", "id=link").replace("id=temp", "id=next");
  expect(compare(pair, swapped, 8000).rows).toMatchObject([
    { status: "confirm", neighbour: "next" },
    { status: "confirm", neighbour: "link" },
  ]);
  expect(compare(pair, pair.replace(door, ""), 8000).rows).toMatchObject([
    { status: "confirm", before: { id: "link" }, after: null },
    { status: "tracked", after: { id: "next" } },
  ]);
});

it("normalises an off-centre reversal and measures both jambs independently of centre tolerance", () => {
  const back = at(5000).replace(line, "(split,8000) (split,0)").replace("swing in", "swing out");
  expect(compare(at(3000), back, 0).rows).toMatchObject([
    {
      status: "tracked",
      after: {
        along: 5000,
        centre: [4500, 3000],
        jambs: [
          [4500, 3450],
          [4500, 2550],
        ],
      },
      delta: { reversed: true, along: 0, jambs: [0, 0] },
    },
  ]);
  expect(compare(at(3000), back.replace("5000 width 900", "4984 width 920"), 16).rows).toMatchObject([
    {
      status: "changed",
      after: { centre: [4500, 3016] },
      delta: { along: 16, width: 20, jambs: [6, 26], withinTolerance: true },
    },
  ]);
});

it("does not inherit the old wall even if its id survives on the nearer of two new runs", () => {
  const split = source.replace(
    line,
    "(split,0) (split,6000) }\n wall id=tail partition thickness 120 { (split,6000) (split,8000)",
  );
  for (const plan of [split, split.replaceAll("mid", "part")]) {
    expect(compare(source, plan, 8000).rows).toMatchObject([{ status: "confirm", after: { ...cut, length: 6000 } }]);
  }
  const upstairs = source.replace("level 1", "level 2");
  expect(compare(source, upstairs, 0).rows).toMatchObject([
    { status: "confirm", before: west, after: null },
    { status: "confirm", before: null, after: { level: 2 } },
  ]);
});

const placedPair = `plan "Pair" {
    units mm
    component pair() {
      wall id=mid partition thickness 120 { (0,0) (0,8000) }
      ${door}
    }
    level 1 {
      place pair() as first at (4500,0)
      place pair() as second at (9500,0)
    }
  }`;

it("identifies both competing walls when two placements exchange names", () => {
  const swapped = placedPair
    .replace("as first", "as temp")
    .replace("as second", "as first")
    .replace("as temp", "as second");
  expect(compare(placedPair, swapped, 15).rows).toMatchObject([
    {
      status: "confirm",
      otherWall: "second.mid",
      before: { id: "first.link" },
      after: { host: "first.mid", centre: [9500, 4000] },
    },
    {
      status: "confirm",
      otherWall: "first.mid",
      before: { id: "second.link" },
      after: { host: "second.mid", centre: [4500, 4000] },
    },
  ]);
});

it("reads the placed paths and resolved sides of two copies, mirrored and rotated", () => {
  const placed = placedPair.replace("at (9500,0)", "at (9500,0) rotate 90");
  const mirror = placed.replace("4500,0)", "4500,8000) mirror y");
  expect(compare(placed, mirror, 0).rows).toMatchObject([
    {
      status: "tracked",
      after: {
        instance: "first",
        hostInstance: "first",
        id: "first.link",
        host: "first.mid",
        side: "left",
        direction: [0, -1],
        normal: [-1, 0],
        face: [4440, 4000],
      },
      delta: { reversed: true, sideChanged: false },
    },
    {
      status: "tracked",
      after: {
        instance: "second",
        hostInstance: "second",
        id: "second.link",
        host: "second.mid",
        direction: [-1, 0],
        normal: [0, -1],
        face: [5500, -60],
        jambs: [
          [5950, 0],
          [5050, 0],
        ],
      },
    },
  ]);
  expect(compare(placed, placed.replace("as first", "as third"), 0).rows).toMatchObject([
    { status: "confirm", after: null },
    { status: "tracked", after: { instance: "second" } },
    { status: "confirm", before: null, after: { instance: "third" } },
  ]);
});

it("uses the unchanged east window as a control and ignores labels and an extra shell vertex", () => {
  const moved = source.replace("4500", "5000").replace("12000,0", "6000,0) (12000,0");
  for (const label of ["", "茶室"]) {
    const plan = moved.replace("West", label).replace("East", label);
    expect(resolvePlan(plan).ir?.elements.find((e) => e.kind === "window")).toMatchObject({
      id: "sun",
      width: 1200,
      host: { wallId: "shell" },
      at: { x: 12000, y: 4000 },
    });
    expect(compare(plan, source, 0).rows).toMatchObject([
      { status: "tracked", after: west, delta: { centre: [-500, 0] } },
    ]);
  }
});

it("returns unknown for missing readings, positional names or a cut inventory", () => {
  for (const tolerance of [undefined, null, -1, Infinity, Number.NaN, "0"]) {
    expect(compare(source, source, tolerance).status).toBe("unknown");
  }
  expect(compare(source, undefined, 0).status).toBe("unknown");
  expect(compare(source, "plan {", 0).status).toBe("unknown");
  const absolute = source.replace("on mid at 4000 width 900", "at (4500,4000) width 900 wall mid");
  expect(describe(absolute).ok).toBe(true);
  expect(compare(source, absolute, 0)).toMatchObject({ status: "unknown", reason: "missing door or host evidence" });
  const loop = source.replace(
    door,
    "for i in 0..2 {\n" + door.replace("id=link ", "").replace("4000", "(2000 + 2000*i)") + "\n}",
  );
  expect(compare(loop, loop, 0).rows).toMatchObject([{ status: "unknown" }, { status: "unknown" }]);
  const many = source.replace(
    door,
    "for i in 0..3 {\n" + door.replace("id=link ", "").replace("4000", "(1500 + 2000*i)") + "\n}",
  );
  expect(describe(many).doors).toHaveLength(3);
  expect(compare(source, many, 0)).toMatchObject({ status: "unknown", reason: "missing or oversized inventory" });
  const huge = source.replace("West", "茶".repeat(60_000));
  expect(compare(huge, source, 0)).toEqual({ status: "unknown", reason: "missing or oversized source" });
});

it("rejects omitted or extra arguments without echoing them", () => {
  for (const args of [[], ["-1"], ["15", "--ignore"], ["1".repeat(60_000)]]) {
    const out = vi.fn();
    const err = vi.fn();
    expect(main(args, out, err)).toBe(2);
    expect(out).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith("Usage: node tools/host-side/replay.mjs <tolerance-mm>");
  }
});

it("needs both jambs on the run and rejects a second cut claiming the same station in either draft", () => {
  const extra = source.replace(door, door + "\n" + door.replace("link", "next"));
  expect(compare(source, extra, 0).rows).toMatchObject([
    { status: "confirm", neighbour: "next" },
    { status: "confirm", before: null },
  ]);
  expect(compare(extra, at(4016), 16).rows).toMatchObject([
    { status: "confirm", neighbour: "next" },
    { status: "confirm", after: null },
  ]);
  expect(compare(source, at(7550), 3550).rows).toMatchObject([
    {
      status: "tracked",
      after: {
        jambs: [
          [4500, 7100],
          [4500, 8000],
        ],
      },
    },
  ]);
  expect(compare(source, at(7551), 3551).rows).toMatchObject([{ status: "confirm", reason: "jamb beyond host" }]);
});

it("reads at most two whole storeys of two doors, including eight unmatched rows at capacity", () => {
  const pair = source.replace(
    door,
    door +
      "\n" +
      door.replace("link", "next").replace("4000", "6000") +
      "\nfor i in 0..9 {\n furniture desk at (i*1000,7000) size 400x300\n}",
  );
  const both =
    pair.slice(0, pair.lastIndexOf("}")) + pair.slice(pair.indexOf("  level 1")).replace("level 1", "level 2");
  const full = both.padEnd(8192);
  expect(resolvePlan(full).levels.map((floor) => floor.ir?.elements.length)).toEqual([16, 16]);
  const disjoint = full.replaceAll("id=next", "id=away").replaceAll("id=link", "id=gone");
  const statuses = (result: { rows: { status: string }[] }) => result.rows.map((row) => row.status);
  expect(statuses(compare(full, full.replace("4500", "5000"), 0))).toEqual(Array(4).fill("tracked"));
  expect(statuses(compare(full, disjoint, 0))).toEqual(Array(8).fill("confirm"));
  expect(compare(full, both.replaceAll("0..9", "0..10"), 0)).toMatchObject({
    status: "unknown",
    reason: "missing or oversized inventory",
  });
  expect(compare(full + " ", full, 0).status).toBe("unknown");
});

const reverse = (s: string) => s.replace(line, "(split,8000) (split,0)").replaceAll("swing in", "swing out");
const neighbours = (link: number, next: number) =>
  at(link).replace("    window", door.replace("id=link", "id=next").replace("4000", String(next)) + "\n    window");

it("asks about a nearer old neighbour inside the supplied tolerance, even after reversal", () => {
  const pair = neighbours(4000, 6000);
  const swap = neighbours(6001, 3999);
  const questions = [
    { status: "confirm", neighbour: "next" },
    { status: "confirm", neighbour: "link" },
  ];
  for (const tolerance of [1, 15, 8000]) expect(compare(pair, swap, tolerance).rows).toMatchObject(questions);
  expect(compare(pair, swap, 0.99).rows).toMatchObject([{ status: "changed" }, { status: "changed" }]);
  // In the old direction the new stations are 6001.1 and 2999.1, one mm past each neighbour.
  expect(compare(neighbours(3000.1, 6000.1), reverse(neighbours(1998.9, 5000.9)), 1).rows).toMatchObject(questions);
  expect(compare(pair, neighbours(4100, 6100), 8000).rows).toMatchObject([
    { status: "tracked" },
    { status: "tracked" },
  ]);
  expect(
    compare(pair, swap.replace("next barn on mid at 3999 width 900", "next barn on mid at 3999 width 920"), 15).rows[1]
      .status,
  ).toBe("changed");
});

it("checks the old cut against a new neighbour using the caller's tolerance", () => {
  const added = neighbours(6000, 4001);
  expect(compare(source, added, 15).rows).toMatchObject([
    { status: "confirm", neighbour: "next", before: { id: "link", along: 4000 }, after: { id: "link", along: 6000 } },
    { status: "confirm", before: null, after: { id: "next", along: 4001 } },
  ]);
  expect(compare(source, added, 0.99).rows[0].status).toBe("changed");
});

const aux = "wall id=aux partition thickness 120 { (8000,0) (8000,8000) }";
const withAux = source.replace("    room id=west", aux + "\n    room id=west");

it("names a lost wall when the surviving host takes its exact place", () => {
  expect(compare(withAux, source.replace("4500", "8000"), 15).rows).toMatchObject([
    { status: "confirm", otherWall: "aux", before: west, after: { host: "mid", centre: [8000, 4000] } },
  ]);
});

it("names a wall with no door when its id trades places with the host", () => {
  const swap = withAux.replace("id=mid", "id=temp").replace("id=aux", "id=mid").replace("id=temp", "id=aux");
  expect(resolvePlan(withAux).ir?.walls.find((w) => w.id === "aux")?.openings).toHaveLength(0);
  for (const edit of [swap, swap.replace("(8000,0) (8000,8000)", "(8000,8000) (8000,0)")]) {
    expect(compare(withAux, edit, 15).rows).toMatchObject([
      {
        status: "confirm",
        otherWall: "aux",
        before: west,
        after: { host: "mid", centre: [8000, 4000] },
      },
    ]);
  }
  // Translating both partitions leaves the old host location empty.
  const moved = withAux.replace("4500", "8000").replace("(8000,0) (8000,8000)", "(11500,0) (11500,8000)");
  expect(compare(withAux, moved, 0).rows).toMatchObject([{ status: "tracked", delta: { centre: [3500, 0] } }]);
});

it("changes face on a swing edit alone", () => {
  expect(compare(source, source.replace("swing in", "swing out"), 0).rows).toMatchObject([
    {
      status: "changed",
      after: { ...cut, face: [4560, 4000] },
      delta: { reversed: false, sideChanged: true },
    },
  ]);
});

it("tracks the two new faces as a thickness change with a fixed centre", () => {
  expect(compare(source, source.replace("thickness 120", "thickness 100"), 0).rows).toMatchObject([
    {
      status: "changed",
      after: { ...cut, thickness: 100, face: [4450, 4000], oppositeFace: [4550, 4000] },
    },
  ]);
});

it("requires confirmation on a different axis even with the same length and centre", () => {
  expect(compare(source, source.replace(line, "(500,4000) (8500,4000)"), 0).rows).toMatchObject([
    {
      status: "confirm",
      after: { centre: [4500, 4000], direction: [1, 0], length: 8000 },
    },
  ]);
});

it("admits decimal equality at 16 mm and zero without hiding a real 0.001 mm overrun", () => {
  expect(compare(at(4090.1), at(4106.1), 16).rows).toMatchObject([
    {
      status: "tracked",
      delta: { withinTolerance: true, along: expect.closeTo(16, 9) },
    },
  ]);
  expect(compare(at(4090.1), at(4106.101), 16).rows).toMatchObject([
    { status: "changed", delta: { withinTolerance: false } },
  ]);
  expect(compare(at(3000.1), reverse(at(4999.9)), 0).rows).toMatchObject([
    {
      status: "tracked",
      delta: { reversed: true, withinTolerance: true, along: expect.closeTo(0, 9) },
    },
  ]);
  expect(compare(at(3000.1), reverse(at(4999.899)), 0).rows).toMatchObject([{ status: "changed" }]);
});

it("distinguishes a slide edit from a change in opening fraction and reads compiler defaults", () => {
  const open = source.replace("open 0", "open 0.5");
  expect(compare(open, open.replace("slide right", "slide left"), 0).rows).toMatchObject([
    {
      status: "tracked",
      before: { leaf: { projectedCentre: [4500, 4450] } },
      after: { ...cut, leaf: { projectedCentre: [4500, 3550] } },
      delta: { slideChanged: true, openChanged: false },
    },
  ]);
  const defaults = source.replace(" swing in slide right open 0", "");
  expect(compare(source, defaults, 0).rows).toMatchObject([
    {
      status: "tracked",
      after: { side: "right", leaf: { slide: "left", open: 0.5 } },
      delta: { slideChanged: true, openChanged: true },
    },
  ]);
  expect(compare(source, open, 0).rows).toMatchObject([{ delta: { slideChanged: false, openChanged: true } }]);
});

it("tracks a translation combined with a face-preserving reversal", () => {
  expect(compare(at(3000), reverse(at(5000)).replace("4500", "5000"), 0).rows).toMatchObject([
    {
      status: "tracked",
      after: { centre: [5000, 3000], face: [4940, 3000], along: 5000 },
      delta: { centre: [500, 0], reversed: true, sideChanged: false, along: 0 },
    },
  ]);
});

it("reports unknown for a hinged door or an oblique wall on otherwise valid plans", () => {
  const hinged = source.replace(" barn", "").replace(" slide right open 0", "");
  const oblique = source.replace(line, "(split,0) (5500,8000)");
  for (const plan of [hinged, oblique]) {
    expect(describe(plan).ok).toBe(true);
    expect(compare(source, plan, 15)).toEqual({
      status: "unknown",
      reason: "expected a single barn panel on a straight axis-aligned run",
    });
  }
});

it.skipIf(!existsSync("dist/index.js"))(
  "runs the documented replay command against the built package",
  () => {
    const result = spawnSync(process.execPath, ["tools/host-side/replay.mjs", "15"], {
      encoding: "utf8",
      timeout: 4500,
      maxBuffer: 20_000,
    });
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      translated: { rows: [{ status: "tracked", after: { centre: [5000, 4000] } }] },
      offset: { toleranceMm: 15, rows: [{ status: "changed", delta: { along: 16 } }] },
      split: { rows: [{ status: "confirm" }] },
    });
  },
  5000,
);
