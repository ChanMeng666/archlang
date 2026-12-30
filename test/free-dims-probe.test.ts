/**
 * The offline before/after review of free dimensions a shortened wall leaves behind (card RM9.368).
 *
 * The three drafts of the card's wall probe, then every near-miss that must stay NOT JUDGED instead
 * of being attached to the nearest line, then the statuses that must never read as a pass.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { type FreeDimsReport, renderFreeDims, reviewFreeDims } from "../scripts/probe-free-dims.js";
import { lint, makeVirtualWorld, resolvePlan } from "../src/index.js";

const plan = (...body: string[]) => `plan "Witness" {\n  units mm\n  grid 1\n  ${body.join("\n  ")}\n}\n`;
const wall = (x: number, id = "w") => `wall id=${id} exterior thickness 200 { (-100,0) (${x + 100},0) }`;
/** The same wall where another one meets its right end: that end keeps its square cap, so its last point is 100 mm back. */
const met = (x: number) => `wall id=w exterior thickness 200 { (-100,0) (${x},0) }`;
/** The same wall as a partition: an end over an exterior wall of the storey below keeps its cap, over a partition it stops. */
const inner = (x: number) => wall(x).replace("exterior", "partition");
const DIM = "dim (4100,-100)->(-100,-100) offset 500";

const compared = (before: string, after: string): FreeDimsReport => {
  const r = reviewFreeDims(before, after);
  expect(r.detail).toBeUndefined();
  expect(r.status).toBe("compared");
  return r;
};
/** One entry per endpoint that is not judged: `reason: about`. */
const reasons = (r: FreeDimsReport) => r.notJudged.map((n) => [n.reason, ...n.about].join(" "));
/** Shorten `w` beside `extra`, which stands in both drafts, and leave the dimension alone. */
const shortened = (extra: string) => {
  const w = extra.startsWith("wall ") ? met : wall;
  return compared(plan(w(4000), extra, DIM), plan(w(3400), extra, DIM));
};

describe("the three drafts of the wall probe", () => {
  const T1 = plan(wall(4000), DIM);
  const T2 = plan(wall(3400), DIM);
  const T3 = plan(wall(3400), DIM.replace("4100", "3500"));

  it("says nothing while nothing moved", () => {
    const r = compared(T1, T1);
    expect(r).toMatchObject({ suggestions: [], notJudged: [], held: 2, followed: 0, newDims: 0, other: [] });
  });

  it("points at the right end alone, 600 mm behind, though lint finds nothing in the draft", () => {
    expect(lint(T2)).toEqual([]);
    const r = compared(T1, T2);
    expect(r.notJudged).toEqual([]);
    expect(r.held).toBe(1);
    expect(r.suggestions).toHaveLength(1);
    const [s] = r.suggestions;
    expect(s).toMatchObject({
      level: null,
      endpoint: "from",
      wall: "w",
      was: { x: 4100, y: -100 },
      now: { x: 3500, y: -100 },
      delta: { dx: -600, dy: 0, distance: 600 },
      spanMm: 4200,
      spanIfMovedMm: 3600,
      region: { minX: 3300, minY: -300, maxX: 4300, maxY: 100 },
      nowThere: [],
    });
    expect(T2.slice(s!.source.span!.start, s!.source.span!.end)).toBe(DIM);
    expect(T2.slice(s!.wallSource.span!.start, s!.wallSource.span!.end)).toBe(wall(3400));
    expect(s!.source.line).toBe(5);
  });

  it("clears once the endpoint is moved to the new corner", () => {
    const r = compared(T1, T3);
    expect(r).toMatchObject({ suggestions: [], notJudged: [], held: 1, followed: 1 });
  });
});

describe("evidence that must survive", () => {
  const before = plan(wall(4000), DIM);

  it.each([
    ["across the old corner", "wall id=other partition thickness 100 { (4100,-3000) (4100,3000) }"],
    ["along the dimension", "wall id=other partition thickness 100 { (3800,-100) (9000,-100) }"],
    ["ending on the old corner", "wall id=other exterior thickness 200 { (4200,0) (9000,0) }"],
  ])("an unrelated wall drawn later %s clears nothing", (_, other) => {
    const r = compared(before, plan(wall(3400), other, DIM));
    expect(r.suggestions.map((s) => s.delta.distance)).toEqual([600]);
  });

  it("names what stands at the old point now", () => {
    const other = "wall id=other partition thickness 100 { (4100,-3000) (4100,3000) }";
    expect(compared(before, plan(wall(3400), other, DIM)).suggestions[0]!.nowThere).toEqual(['wall "other"']);
  });

  it("a column centred there only afterwards cannot clear the review", () => {
    const r = compared(before, plan(wall(3400), "column id=c at (3950,-300) size 300x400", DIM));
    expect(r.suggestions.map((s) => s.nowThere)).toEqual([['column "c"']]);
  });

  it("a point inside a column but 1 mm off its centre is still a wall end", () => {
    expect(shortened("column id=c at (3951,-300) size 300x400").suggestions).toHaveLength(1);
  });

  it("counts the column centre up to and including one lattice step", () => {
    const at = (y: number) => {
      const src = (x: number) =>
        plan(wall(x), "column id=c at (3950,-200) size 300x400", `dim (4100,${y})->(-100,${y}) offset 500`).replace(
          "grid 1",
          "grid 0",
        );
      return compared(src(4000), src(3400));
    };
    expect(reasons(at(0.001))).toEqual(['ambiguous-before wall "w" column "c"']);
    expect(at(0.002).suggestions).toHaveLength(1);
  });

  it("a line in both drafts that runs along the dimension is no rival for what it measures", () => {
    const r = shortened("wall id=other partition thickness 100 { (3000,-100) (9000,-100) }");
    expect(r.suggestions).toHaveLength(1);
  });

  it("a point of the end cap between its corners is on the same wall end", () => {
    const mid = "dim (4100,0)->(-100,0) offset 500";
    expect(compared(plan(wall(4000), mid), plan(wall(3400), mid)).suggestions).toHaveLength(1);
  });

  it.each([
    ["moving the other end by hand", "dim (4100,-100)->(-400,-100) offset 500", "from"],
    ["another offset and text", 'dim (4100,-100)->(-100,-100) offset 900 text "4200"', "from"],
    ["swapping the dimension's ends", "dim (-100,-100)->(4100,-100) offset -500", "to"],
  ])("still finds it after %s", (_, edited, endpoint) => {
    const r = compared(before, plan(wall(3400), edited));
    expect(r.suggestions.map((s) => [s.endpoint, s.delta.dx])).toEqual([[endpoint, -600]]);
  });

  it("follows the same end when the wall's two points are written the other way round", () => {
    const r = compared(before, plan("wall id=w exterior thickness 200 { (3500,0) (-100,0) }", DIM));
    expect(r.suggestions.map((s) => [s.endpoint, s.delta.dx])).toEqual([["from", -600]]);
    expect(r.held).toBe(1);
    const whole = compared(before, plan("wall id=w exterior thickness 200 { (4100,0) (-100,0) }", DIM));
    expect(whole).toMatchObject({ suggestions: [], notJudged: [], held: 2 });
  });

  it("reads the last leg of a bent wall, and an oblique one", () => {
    const bent = (y: number) => `wall id=w exterior thickness 200 { (-100,0) (4000,0) (4000,${y + 100}) }`;
    const tall = "dim (4100,3100)->(4100,-100) offset 500";
    const r = compared(plan(bent(3000), tall), plan(bent(2500), tall));
    expect(r.suggestions.map((s) => s.delta)).toEqual([{ dx: 0, dy: -500, distance: 500 }]);
    // 3-4-5: a point (x,y) written 100 mm on, as (4000,3000) at (4080,3060).
    const slant = (x: number, y: number) => `wall id=w exterior thickness 200 { (-80,-60) (${x + 80},${y + 60}) }`;
    const d = "dim (4080,3060)->(-80,-60) offset 500";
    const o = compared(plan(slant(4000, 3000), d), plan(slant(3600, 2700), d));
    expect(o.suggestions.map((s) => s.delta)).toEqual([{ dx: -400, dy: -300, distance: 500 }]);
  });
});

describe("what is not judged, and why", () => {
  it.each([
    ["the wall's centreline", "dim (4000,0)->(0,0) offset 500", ["no-wall-end", "no-wall-end"]],
    ["1 mm off the corner", "dim (4101,-100)->(-101,-100) offset 500", ["no-wall-end", "no-wall-end"]],
    ["a door's jambs", "dim (2450,-100)->(1550,-100) offset 500", ["no-wall-end", "no-wall-end"]],
    ["the side face", "dim (4100,-100)->(4100,-3000) offset 500", ['square-to-wall wall "w"', "no-wall-end"]],
  ])("a dimension to %s", (_, dim, want) => {
    const door = "door at (2000,0) width 900 wall w";
    const r = compared(plan(wall(4000), door, dim), plan(wall(3400), door, dim));
    expect(r.suggestions).toEqual([]);
    expect(reasons(r)).toEqual(want);
  });

  // The review samples: before the edit, two things already stood at that point.
  it.each([
    ["a positioning axis", "axes { x at 0, 4100 }", "axis 2"],
    ["a reserved void", "void id=v at (4100,-1000) size 1000x2000", 'void "v"'],
    ["the face of a wall it ran into", "wall id=t exterior thickness 200 { (4000,-3000) (4000,3000) }", 'wall "t"'],
    ["a wall ending there", "wall id=t exterior thickness 200 { (8000,0) (4200,0) }", 'wall "t"'],
    [
      "a curved wall's centreline",
      "wall id=t exterior thickness 200 { (5100,-1100) arc (5100,900) radius 1000 ccw }",
      'wall "t"',
    ],
    ["a column's side", "column id=c at (4100,-200) size 300x400", 'column "c"'],
    ["a column's centre", "column id=c at (3950,-300) size 300x400", 'column "c"'],
    [
      "a wall that starts there, along the dimension",
      "wall id=t partition thickness 100 { (4100,-100) (9000,-100) }",
      'wall "t"',
    ],
    ["a fence that starts there, along the dimension", "fence id=f { (4100,-100) (9000,-100) }", 'fence "f"'],
    ["a fence across it", "fence id=f { (4100,-3000) (4100,3000) }", 'fence "f"'],
    ["a room's edge", "room id=r at (4100,-1000) size 1000x2000", 'room "r"'],
    [
      "the jamb of a door in a wall drawn over it",
      "wall id=t exterior thickness 200 { (2000,0) (9000,0) }\n  door id=d at (4550,0) width 900 wall t",
      'door "d"',
    ],
  ])("%s at the old corner leaves the intent open", (_, extra, rival) => {
    const r = shortened(extra);
    expect(r.suggestions).toEqual([]);
    expect(reasons(r)).toEqual([`ambiguous-before wall "w" ${rival}`]);
  });

  it("another leg of the same wall at the old corner leaves the intent open", () => {
    // The hook's tip stops on the inner face of its own first leg, which is what the dimension measures.
    const hook = (y: number) =>
      `wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (2000,3000) (2000,${y}) }`;
    const clear = "dim (2100,100)->(2100,2900) offset 500";
    const r = compared(plan(hook(200), clear), plan(hook(1000), clear));
    expect(r.suggestions).toEqual([]);
    expect(reasons(r)).toEqual(['ambiguous-before wall "w" another leg of wall "w"', "no-wall-end"]);
  });

  it("a wall that took over a demolished wall's door is not its own rival", () => {
    const old =
      "wall id=old partition thickness 200 status demolish { (1000,0) (3000,0) }\n  door id=d at (2000,0) width 900";
    const src = plan(old, wall(4000), DIM);
    const { ir } = resolvePlan(src);
    // The premise: the standing wall is a copy, so it is not the object the drawn list holds.
    expect(ir!.drawn!.walls).not.toContain(ir!.walls.find((w) => w.id === "w"));
    expect(compared(src, plan(old, wall(3400), DIM)).suggestions.map((s) => s.delta.dx)).toEqual([-600]);
  });

  it.each([
    ["a closed ring", "wall id=w exterior thickness 200 { (0,0) (X,0) (X,3000) (0,3000) close }"],
    ["a curved wall", "wall id=w exterior thickness 200 { (0,0) arc (X,0) radius 3000 }"],
  ])("%s has no end to follow", (_, shape) => {
    const r = compared(plan(shape.replaceAll("X", "4000"), DIM), plan(shape.replaceAll("X", "3400"), DIM));
    expect(r.suggestions).toEqual([]);
    expect(reasons(r)).toEqual(["no-wall-end", "no-wall-end"]);
  });

  const before = plan(wall(4000), DIM);
  it.each([
    [
      "no written id",
      plan(wall(4000).replace("id=w ", ""), DIM),
      plan(wall(3400).replace("id=w ", ""), DIM),
      "wall-id-not-written",
    ],
    ["another id", before, plan(wall(3400, "x"), DIM), "wall-gone"],
    ["both ends moved", before, plan("wall id=w exterior thickness 200 { (500,0) (3400,0) }", DIM), "wall-reshaped"],
    [
      "a new position, moved whole",
      before,
      plan("wall id=w exterior thickness 200 { (0,500) (4000,500) }", DIM),
      "wall-reshaped",
    ],
    ["another thickness", before, plan(wall(3400).replace("200", "300"), DIM), "wall-reshaped"],
    [
      "turned off its line",
      before,
      plan("wall id=w exterior thickness 200 { (0,0) (3400,900) }", DIM),
      "wall-reshaped",
    ],
  ])("a wall with %s", (_, a, b, want) => {
    const r = compared(a, b);
    expect(r.suggestions).toEqual([]);
    expect(r.notJudged.map((n) => n.reason)).toEqual([want, want]);
  });

  it.each([
    ["deleted", "", "dim-unpaired", 0],
    ["rewritten at both ends", "dim (3500,-100)->(-300,-100) offset 500", "dim-unpaired", 1],
    ["moved somewhere else", "dim (3800,-100)->(-100,-100) offset 500", "endpoint-elsewhere", 0],
  ])("a dimension %s", (_, dim, want, newDims) => {
    const r = compared(before, plan(wall(3400), dim));
    expect(r.suggestions).toEqual([]);
    expect(r).toMatchObject({ held: 1, newDims });
    expect(r.notJudged.map((n) => n.reason)).toEqual([want]);
  });

  it("a new dimension that only shares the old corner is not the deleted one", () => {
    const next = "wall id=n exterior thickness 200 { (4200,0) (9000,0) }";
    const r = compared(before, plan(wall(3400), next, "dim (4100,-100)->(9000,-100) offset 500"));
    expect(r.suggestions).toEqual([]);
    expect(r).toMatchObject({ held: 1, newDims: 1 });
    expect(r.notJudged.map((n) => n.reason)).toEqual(["dim-unpaired"]);
  });

  it("two dimensions on the same two points are not told apart", () => {
    const r = compared(plan(wall(4000), DIM, DIM), plan(wall(3400), DIM, DIM));
    expect(r.suggestions).toEqual([]);
    expect(r.notJudged.map((n) => n.reason)).toEqual(["dim-unpaired", "dim-unpaired"]);
  });

  it("a dimension the compiler attaches itself is not a free one, and is counted", () => {
    const own = ["dim faces (4000,0)->(0,0) offset 500", "dim clear (4000,0)->(0,0) offset 900"];
    const cross = "wall id=a exterior thickness 200 { (0,-2000) (0,-300) }";
    expect(compared(plan(wall(4000), cross, ...own), plan(wall(3400), cross, ...own))).toMatchObject({
      suggestions: [],
      notJudged: [],
      newDims: 0,
      notFree: 2,
    });
    const zero = plan(wall(4000), "dim (4100,-100)->(4100,-100) offset 500");
    const r = compared(zero, zero);
    expect(r).toMatchObject({ notJudged: [], notFree: 1 });
    expect(renderFreeDims(r)).toContain("1 dimension(s) of the before draft not looked at");
  });
});

describe("storeys and instances", () => {
  it("the same id on another storey is another wall", () => {
    const src = (one: number, two: number) =>
      plan(`level 1 { ${inner(one)}\n ${DIM} }`, `level 2 { ${inner(two)}\n ${DIM} }`);
    expect(compared(src(4000, 4000), src(4000, 3400)).suggestions.map((s) => s.level)).toEqual([2]);
    expect(compared(src(4000, 4000), src(3400, 4000)).suggestions.map((s) => s.level)).toEqual([1]);
    const gone = compared(src(4000, 4000), plan(`level 1 { ${inner(4000)}\n ${DIM} }`));
    expect(gone.suggestions).toEqual([]);
    expect(gone.notJudged.map((n) => [n.level, n.reason])).toEqual([
      [2, "wall-gone"],
      [2, "wall-gone"],
    ]);
  });

  const parts = (a: number, b: number, atB: string, root = "") =>
    plan(
      `component A() { ${wall(a)}\n ${DIM} }`,
      `component B() { ${wall(b)} }`,
      "place A() as a at (0,0)",
      `place B() as b at ${atB}`,
      root,
    );

  it("names the instance, and leaves the one that did not change alone", () => {
    const r = compared(parts(4000, 4000, "(0,9000)"), parts(3400, 4000, "(0,9000)"));
    expect(r.suggestions.map((s) => [s.instance, s.wall, s.delta.dx])).toEqual([["a", "a.w", -600]]);
    expect(compared(parts(4000, 4000, "(0,9000)"), parts(4000, 3400, "(0,9000)"))).toMatchObject({
      suggestions: [],
      held: 2,
    });
  });

  it("measures a mirrored, turned instance in plan coordinates", () => {
    const src = (x: number) =>
      plan(`component A() { ${wall(x)}\n ${DIM} }`, "place A() as a at (1000,2000) rotate 90 mirror x");
    const [s] = compared(src(4000), src(3400)).suggestions;
    expect(s!.delta.distance).toBe(600);
    expect(Math.abs(s!.delta.dy)).toBe(600);
    expect(s!.source.line).toBe(5);
  });

  it("a mirrored and turned column competes only on its own storey", () => {
    const src = (x: number) =>
      plan(
        `component A() { ${inner(x)}\n column id=c at (3950,-300) size 300x400\n ${DIM} }`,
        `component B() { ${inner(x)}\n ${DIM} }`,
        "level 1 { place A() as a at (1000,2000) rotate 90 mirror x }",
        "level 2 { place B() as b at (1000,2000) rotate 90 mirror x }",
      );
    const r = compared(src(4000), src(3400));
    expect(reasons(r)).toEqual(['ambiguous-before wall "a.w" column "a.c"']);
    expect(r.suggestions.map((s) => s.level)).toEqual([2]);
  });

  it("two instances at the same coordinates are not told apart", () => {
    for (const after of [parts(3400, 4000, "(0,0)"), parts(4000, 3400, "(0,0)")]) {
      const r = compared(parts(4000, 4000, "(0,0)"), after);
      expect(r.suggestions).toEqual([]);
      expect(r.notJudged.map((n) => n.reason)).toEqual(["ambiguous-before", "ambiguous-before"]);
    }
  });

  it("a dimension of the plan is not attached to a wall inside an instance", () => {
    const at = "dim (4100,8900)->(-100,8900) offset 500";
    const r = compared(parts(4000, 4000, "(0,9000)", at), parts(4000, 3400, "(0,9000)", at));
    expect(r.suggestions).toEqual([]);
    expect(reasons(r)).toEqual(['other-instance wall "b.w"', 'other-instance wall "b.w"']);
  });

  it("gives an imported statement's file with its span", () => {
    const main = plan('import "a.arch": A', "place A() as a at (0,0)");
    const mod = (x: number) => makeVirtualWorld({ "a.arch": plan(`component A() { ${wall(x)}\n ${DIM} }`) });
    const worlds = { worldBefore: mod(4000), worldAfter: mod(3400) };
    const r = reviewFreeDims(main, main, worlds);
    expect(r.detail).toBeUndefined();
    expect(r.suggestions.map((s) => [s.source.file, s.source.line])).toEqual([["a.arch", undefined]]);
  });
});

describe("three different defects stay apart", () => {
  it("a contradicted number and a failed face projection are quoted under their own kinds", () => {
    const wrong = DIM.replace("offset 500", 'offset 500 text "3600"');
    const lost = "dim faces (4000,5000)->(0,5000) offset 500";
    const r = compared(plan(wall(4000), wrong, lost), plan(wall(3400), wrong, lost));
    expect(r.suggestions).toHaveLength(1);
    expect(r.other.map((o) => [o.kind, o.code])).toEqual([
      ["face-projection-failed", "W_DIM_NO_WALL"],
      ["number-contradicts-coordinates", "W_DIM_TEXT_MISMATCH"],
    ]);
  });
});

describe("not compared is never a pass", () => {
  const good = plan(wall(4000), DIM);
  const bad = plan(wall(4000), "dim (nope,0)->(0,0)");
  const heavy = plan("for i in 0..3000 { for j in 0..3000 { let x = i + j } }");

  it.each([
    ["no before draft", null, good, "no-baseline"],
    ["a before draft with errors", bad, good, "before-unresolved"],
    ["an after draft with errors", good, bad, "after-unresolved"],
    ["a draft past the step budget", good, heavy, "over-budget"],
  ])("%s", { timeout: 60_000 }, (_, a, b, status) => {
    const r = reviewFreeDims(a, b);
    expect(r).toMatchObject({ status, suggestions: [], notJudged: [], held: 0 });
    expect(renderFreeDims(r)).toContain(`NOT COMPARED (${status})`);
  });

  it("the comparison itself is bounded, and says so", () => {
    // Every dimension is tested against every wall end: both drafts resolve, the product does not fit.
    const src = plan(
      "for i in 0..2500 { wall partition thickness 100 { (i * 300,0) (i * 300,200) } }",
      "for i in 0..2500 { dim (i * 300,900)->(i * 300 + 100,900) offset 500 }",
    );
    expect(resolvePlan(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(reviewFreeDims(src, src).status).toBe("over-budget");
  }, 60_000);

  it("curves are charged like straight lines", () => {
    // One wall of 1500 arcs, and 1200 dimensions on the end of another: few lines, many curves.
    const arcs = Array.from({ length: 1500 }, (_, i) => `arc (${(i + 1) * 300},9000) radius 400`).join(" ");
    const src = plan(
      wall(4000),
      `wall id=wavy exterior thickness 200 { (0,9000) ${arcs} }`,
      "for i in 1..1200 { dim (4100,-100)->(-1000 - i,-100) offset 500 }",
    );
    expect(resolvePlan(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(reviewFreeDims(src, src).status).toBe("over-budget");
  }, 60_000);

  it("the text lists what was not judged and never says it passed", () => {
    const text = renderFreeDims(shortened("axes { x at 0, 4100 }"));
    expect(text).toContain("NOT JUDGED dim from (4100,-100) (before draft, line 6:3, UTF-16");
    expect(text).not.toMatch(/pass|ok\b/i);
  });
});

describe("the command", () => {
  const dir = mkdtempSync(join(tmpdir(), "free-dims-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name: string, text?: string) => {
    const path = join(dir, name);
    if (text !== undefined) writeFileSync(path, text);
    return path;
  };
  const run = (...args: string[]) => {
    const r = spawnSync(process.execPath, ["--import", "tsx", "scripts/probe-free-dims.ts", ...args], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
    });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };

  it("exits 0 when it compared, 2 with no before draft, 3 when it cannot be run", () => {
    const a = file("a.arch", plan(wall(4000), DIM));
    const b = file("b.arch", plan(wall(3400), DIM));
    const ok = run(a, b, "--json");
    expect(ok.code).toBe(0);
    expect(JSON.parse(ok.out)).toMatchObject({ status: "compared", suggestions: [{ endpoint: "from" }] });

    const none = run(file("absent.arch"), b);
    expect(none).toMatchObject({ code: 2, err: "" });
    expect(none.out).toContain("NOT COMPARED (no-baseline)");
    expect(none.out).toContain(file("absent.arch"));
    const missing = file("missing draft.arch");
    const json = run(missing, b, "--json");
    expect(json).toMatchObject({ code: 2, err: "" });
    expect(JSON.parse(json.out)).toMatchObject({ status: "no-baseline", detail: expect.stringContaining(missing) });

    for (const bad of [run(a), run(a, file("absent.arch")), run(dir, b)]) {
      expect(bad).toMatchObject({ code: 3, out: "" });
      expect(bad.err).toContain("usage:");
      expect(bad.err).not.toMatch(/\n\s+at /);
    }
  }, 60_000);
});
