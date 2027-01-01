/** Two drafts with the same plan (AF138): which walls to check again for height and remodel status, and when a wall has no proven counterpart. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compile, impact } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import { compareReadings, compareWalls, main, read } from "../tools/quantity-review/wall-changes.mjs";

const dir = "tools/quantity-review/";
const low = readFileSync(`${dir}north-2700.arch`, "utf8");
const high = readFileSync(`${dir}north-3000.arch`, "utf8");
type Json = any;

const plan = (body: string, name = "P") => `plan "${name}" {\n  units mm\n${body}\n}\n`;
const wall = (id: string, from: string, to: string, clauses = "") =>
  `wall ${id && `id=${id} `}partition thickness 100 ${clauses} { (${from}) (${to}) }\n`;
const north = wall("n", "0,0", "6000,0", "height 2700");

const ids = (walls: Json[]) => walls.map((w) => w.id).sort();
/** One line per row: how it was paired, both sides' ids, and the fields that are not the same. */
const brief = (report: Json) =>
  report.rows.map((r: Json) =>
    [
      `${r.level ?? "-"} ${r.match}: ${ids(r.before)} > ${ids(r.after)}`,
      ...["value", "basis", "unknown"]
        .filter((kind) => r[kind]?.length)
        .map((kind) => `${kind} ${r[kind].map((f: Json) => f.field)}`),
    ].join("; "),
  );

/** Compare both ways round. Swapping the drafts swaps the sides and the signs and nothing else. */
function both(before: string, after: string) {
  for (const source of [before, after])
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const report = compareWalls(before, after);
  const back = compareWalls(after, before);
  const mirror: Record<string, string> = {
    "only before": "only after",
    "only after": "only before",
    split: "merged",
    merged: "split",
  };
  const facts = (r: Json, swap: boolean) =>
    r.rows
      .map((row: Json) =>
        JSON.stringify({
          level: row.level,
          match: swap ? (mirror[row.match] ?? row.match) : row.match,
          before: ids(swap ? row.after : row.before),
          after: ids(swap ? row.before : row.after),
          same: row.same,
          ...Object.fromEntries(
            ["value", "basis", "unknown"].map((kind) => [
              kind,
              row[kind]?.map((f: Json) => [
                f.field,
                swap ? f.after : f.before,
                swap ? f.before : f.after,
                f.deltaMm && (swap ? -f.deltaMm : f.deltaMm),
              ]),
            ]),
          ),
        }),
      )
      .sort();
  expect(facts(back, true)).toEqual(facts(report, false));
  expect(back.wallsUnchanged).toBe(report.wallsUnchanged);
  return report;
}

it("finds 300 mm on the north wall where impact lists no change", () => {
  const plain = impact(low, high);
  expect([plain.ok, plain.changed, plain.other_storeys]).toEqual([true, [], undefined]);
  expect(compile(low).svg).toBe(compile(high).svg);
  const report = both(low, high);
  expect(report).toMatchObject({ impactChanged: 0, wallsUnchanged: false, gaps: [] });
  const changed = report.rows.filter((r: Json) => r.value.length || r.basis.length);
  expect(changed).toHaveLength(1);
  expect(changed[0]).toMatchObject({
    level: 1,
    match: "matched",
    before: [{ id: "north", line: { from: [0, 0], to: [6000, 0], lengthMm: 6000 } }],
    value: [
      {
        field: "height",
        before: { mm: 2700, from: "wall", written: "height 2700" },
        after: { mm: 3000, from: "wall", written: "height 3000" },
        deltaMm: 300,
      },
    ],
  });
  // The upstairs wall of the same name is its own row.
  expect(report.rows.filter((r: Json) => r.level === 2)).toMatchObject([{ same: expect.arrayContaining(["height"]) }]);
});

it("finds a change made only upstairs", () => {
  const at = low.lastIndexOf("height 2700");
  const report = both(low, `${low.slice(0, at)}height 2950${low.slice(at + 11)}`);
  const changed = report.rows.filter((r: Json) => r.value.length);
  expect(changed).toMatchObject([{ level: 2, before: [{ id: "north" }], value: [{ field: "height", deltaMm: 250 }] }]);
});

it("keeps a written 3000 apart from no height at all", () => {
  const written = plan(wall("n", "0,0", "6000,0", "height 3000"));
  const silent = plan(wall("n", "0,0", "6000,0"));
  const report = both(written, silent);
  expect(report.wallsUnchanged).toBe(false);
  expect(report.rows[0]).toMatchObject({ value: [], unknown: [] });
  expect(report.rows[0].basis).toEqual([
    {
      field: "height",
      before: { mm: 3000, from: "wall", written: "height 3000" },
      after: { mm: null, from: "not written", previewMm: 3000 },
    },
  ]);
  // Any other height has no written value to subtract from.
  const other = both(plan(north), silent);
  expect(other.wallsUnchanged).toBe(false);
  expect(other.rows[0]).toMatchObject({ value: [], basis: [], unknown: [{ reason: "not written after" }] });
  expect(other.rows[0].unknown[0].deltaMm).toBeUndefined();
  // With no height in either draft the gap is still listed.
  const neither = both(silent, `${silent}\n`);
  expect(neither.wallsUnchanged).toBe(true);
  expect(neither.rows[0].same).not.toContain("height");
  expect(neither.rows[0].unknown).toMatchObject([{ field: "height", reason: "not written in either draft" }]);
});

it("names who wrote the height", () => {
  const bare = wall("n", "0,0", "6000,0");
  const forms = {
    wall: plan(wall("n", "0,0", "6000,0", "height 3000")),
    plan: plan(`height 3000\n${bare}`),
    metres: plan(wall("n", "0,0", "6000,0", "height 3m")),
    let: plan(`let H = 3000\n${wall("n", "0,0", "6000,0", "height H")}`),
  };
  const all = Object.values(forms);
  for (const a of all)
    for (const b of all) expect(brief(both(a, b))).toEqual([`- matched: n > n${a === b ? "" : "; basis height"}`]);
  const storey = (clause: string, wallClause = "") =>
    plan(`height 2800\nlevel 1 ${clause} {\n${wall("n", "0,0", "6000,0", wallClause)}}`);
  const report = both(storey("height 3000"), storey(""));
  expect(report.rows[0].value).toMatchObject([
    { before: { mm: 3000, from: "storey" }, after: { mm: 2800, from: "plan" }, deltaMm: -200 },
  ]);
  expect(brief(both(storey("height 3000"), storey("height 3000", "height 3000")))).toEqual([
    "1 matched: n > n; basis height",
  ]);
  // The name of the let stayed and its number moved.
  const raised = both(forms.let, forms.let.replace("H = 3000", "H = 3300"));
  expect(raised.rows[0].value).toMatchObject([{ field: "height", deltaMm: 300 }]);
});

it("reports a category or a remodel status changed on its own", () => {
  const change = (from: string, to: string) => both(low, low.replace(from, to));
  const only = (report: Json) => report.rows.filter((r: Json) => r.value.length || r.basis.length);
  const category = change("id=east exterior", "id=east partition");
  expect(only(category)).toMatchObject([
    { before: [{ id: "east" }], value: [{ field: "category", before: "exterior", after: "partition" }], basis: [] },
  ]);
  const demolished = change("status existing", "status demolish");
  expect(only(demolished)).toMatchObject([
    {
      match: "matched",
      before: [{ id: "south" }],
      value: [{ field: "status", before: { value: "existing" }, after: { value: "demolish" } }],
    },
  ]);
  expect(only(change("status existing", "status new"))[0].value[0].after.value).toBe("new");
  // No status means existing. Taking the word away changes the basis only.
  expect(only(change("status existing ", ""))).toMatchObject([{ value: [], basis: [{ field: "status" }] }]);
  // Derived walls take their status from the one statement that makes them.
  const rooms = (status: string) =>
    plan(
      `room id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100 ${status}`,
    );
  expect(brief(both(rooms(""), rooms("status new")))).toEqual([
    "- matched: exterior > exterior; value status; unknown height",
    "- matched: a|b > a|b; value status; unknown height",
  ]);
});

it("lists the other wall marks and never reads a hatch as construction", () => {
  const before = plan(wall("n", "0,0", "6000,0", "material brick height 2700"));
  expect(both(before, before.replace("brick", "concrete")).rows[0].value).toEqual([
    {
      field: "hatch",
      before: { drawn: "brick scale 1 angle 0", written: "brick" },
      after: { drawn: "concrete scale 1 angle 0", written: "concrete" },
    },
  ]);
  // Neither word is a hatch, so both draw the default one. The words still differ.
  const cmu = before.replace("brick", "cmu");
  const words = both(cmu, cmu.replace("cmu", "timber"));
  expect(words).toMatchObject({ wallsUnchanged: false, rows: [{ value: [] }] });
  expect(words.rows[0].basis).toEqual([
    {
      field: "hatch",
      before: { drawn: "poche scale 1 angle 0", written: "cmu" },
      after: { drawn: "poche scale 1 angle 0", written: "timber" },
    },
  ]);
  expect(brief(both(plan(north), plan(wall("n", "0,0", "6000,0", "height 2700 load_bearing"))))).toEqual([
    "- matched: n > n; value load_bearing",
  ]);
  const { notRead } = compareWalls(low, high);
  expect(notRead.map((g: Json) => g.property)).toEqual([
    "level.height",
    "level.clear",
    "level.slab",
    "wall construction",
  ]);
});

it("offers a renamed or renumbered wall as a candidate only", () => {
  const renamed = both(plan(north), plan(north.replace("id=n", "id=m")));
  expect(renamed).toMatchObject({ wallsUnchanged: false, rows: [{ match: "candidate", value: [], basis: [] }] });
  // Generated names follow the order of the statements.
  const first = wall("", "0,0", "6000,0", "height 2700");
  const second = wall("", "0,4000", "6000,4000", "height 2400");
  const moved = both(plan(first + second), plan(second + first.replace("2700", "3000")));
  expect(brief(moved)).toEqual([
    "- candidate: partition_1 > partition_2; value height",
    "- candidate: partition_2 > partition_1",
  ]);
  expect(moved.rows[0].value[0].deltaMm).toBe(300);
  // Typed names keep their walls in any order.
  const [a, b] = [wall("a", "0,0", "6000,0", "height 2700"), wall("b", "0,4000", "6000,4000", "height 2400")];
  expect(both(plan(a + b), plan(b + a)).wallsUnchanged).toBe(true);
  // Two walls that exchange names keep no claim to either.
  const swapped = both(plan(a + b), plan(a.replace("id=a", "id=b") + b.replace("id=b", "id=a")));
  expect(brief(swapped)).toEqual(["- ambiguous: a,b > a,b"]);
  // Another project can use the same names on the same lines.
  const other = both(plan(a), plan(a, "Q"));
  expect(other).toMatchObject({ wallsUnchanged: false, rows: [{ match: "candidate" }] });
});

it("asks about a split even when one piece keeps the name", () => {
  const piece = (id: string, from: string, to: string, height = 2700) => wall(id, from, to, `height ${height}`);
  const kept = both(plan(north), plan(piece("n", "0,0", "2500,0") + piece("n2", "2500,0", "6000,0", 3000)));
  expect(brief(kept)).toEqual(["- split: n > n,n2"]);
  expect(kept.rows[0].after.map((w: Json) => w.height.mm)).toEqual([2700, 3000]);
  // One piece drawn from its other end, and unnamed pieces.
  expect(brief(both(plan(north), plan(piece("", "0,0", "2500,0") + piece("", "6000,0", "2500,0"))))).toEqual([
    "- split: n > partition_1,partition_2",
  ]);
  // A gap or an overlap does not fill the line.
  for (const at of ["3000,0", "2000,0"])
    expect(brief(both(plan(north), plan(piece("a", "0,0", "2500,0") + piece("b", at, "6000,0"))))).toEqual([
      "- ambiguous: n > a,b",
    ]);
  const bent = plan("wall id=l partition thickness 100 { (0,0) (3000,0) (3000,3000) }");
  expect(brief(both(bent, plan(wall("x", "0,0", "3000,0") + wall("y", "3000,0", "3000,3000"))))).toEqual([
    "- split: l > x,y",
  ]);
  const arc = (id: string, from: string, to: string) =>
    `wall id=${id} partition thickness 100 { (${from}) arc (${to}) radius 2000 cw }\n`;
  const [whole, half] = [arc("q", "0,0", "4000,0"), arc("r", "0,0", "2000,-2000")];
  const halves = half + arc("s", "2000,-2000", "4000,0");
  expect(brief(both(plan(whole), plan(halves)))).toEqual(["- split: q > r,s"]);
  for (const turn of ["rotate 90", "rotate 180 mirror x", "rotate 270 mirror x"]) {
    const placed = (body: string) => plan(`component K() {\n${body}}\nplace K() as k at (0,0) ${turn}`);
    expect(brief(both(placed(whole), placed(halves)))).toEqual(["- split: k.q > k.r,k.s"]);
  }
  // Two pieces that both cover the top, and a piece of the same circle that q never reaches.
  expect(brief(both(plan(whole), plan(half + arc("s", "586,-1414", "4000,0"))))).toEqual(["- ambiguous: q > r,s"]);
  expect(brief(both(plan(half), plan(arc("t", "4000,0", "2000,2000"))))).toEqual([
    "- only before: r > ",
    "- only after:  > t",
  ]);
  // Across the angle where atan2 wraps round.
  const across = arc("u", "586,1414", "586,-1414");
  expect(brief(both(plan(across), plan(half)))[0]).toMatch(/^- candidate: u > r/);
});

it("finds a short wall along a longer one whichever draft it is in", () => {
  // The short wall ends 6 mm off the long line. Extended, it runs far away from the other end.
  const report = both(plan(north), plan(wall("m", "0,0", "300,6", "height 2700")));
  expect(brief(report)).toEqual(["- candidate: n > m; value line"]);
});

it("measures a two-point wall once, with or without close", () => {
  const closed = plan(north.replace("(6000,0)", "(6000,0) close"));
  const report = both(plan(north), closed);
  expect(report.wallsUnchanged).toBe(true);
  expect(report.rows[0].after[0].line.lengthMm).toBe(6000);
  const ring = plan("wall id=r partition thickness 100 { (0,0) (3000,0) (3000,4000) close }");
  expect(compareWalls(ring, ring).rows[0].before[0].line.lengthMm).toBe(12_000);
});

it("leaves openings to impact", () => {
  const bare = plan(north);
  const pierced = both(bare, plan(`${north}window id=w on n at 3000 width 1200`));
  expect(pierced.wallsUnchanged).toBe(true);
  expect(pierced.impactChanged).toBeGreaterThan(0);
  const open = (width: number) =>
    plan(
      `room id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100 { open between a and b width ${width} }`,
    );
  const wider = both(open(900), open(1200));
  expect(wider.wallsUnchanged).toBe(true);
  expect(wider.impactChanged).toBeGreaterThan(0);
});

it("does not choose between two equal candidates", () => {
  const twins = wall("a", "0,0", "6000,0", "height 2700") + wall("b", "6000,0", "0,0", "height 2700");
  const report = both(plan(north), plan(twins));
  expect(report.wallsUnchanged).toBe(false);
  expect(brief(report)).toEqual(["- ambiguous: n > a,b"]);
  expect(report.rows[0].value).toBeUndefined();
  // Generated names on coincident walls say nothing about which is which.
  const unnamed = (x: number, y: number) =>
    plan(wall("", "0,0", "6000,0", `height ${x}`) + wall("", "0,0", "6000,0", `height ${y}`));
  expect(brief(both(unnamed(2700, 3000), unnamed(3000, 2700)))).toEqual([
    "- ambiguous: partition_1,partition_2 > partition_1,partition_2",
  ]);
  expect(compareWalls(unnamed(2700, 3000), unnamed(2700, 3000)).wallsUnchanged).toBe(true);
});

it("leaves ordinary edits matched", () => {
  const [a, b] = [wall("a", "0,0", "3000,0"), wall("b", "3000,0", "6000,0")];
  // Sliding the joint moves both lines. Neither wall took the other's place.
  const slid = plan(a.replace("3000,0", "3500,0") + b.replace("3000,0", "3500,0"));
  expect(brief(both(plan(a + b), slid))).toEqual([
    "- matched: a > a; value line; unknown height",
    "- matched: b > b; value line; unknown height",
  ]);
  expect(brief(both(plan(north), plan(north.replaceAll(",0)", ",500)"))))).toEqual(["- matched: n > n; value line"]);
  // Replacing a wall leaves the old one drawn on the same line.
  const gone = north.replace("height 2700", "height 2700 status demolish");
  const replaced = plan(gone + wall("new", "0,0", "6000,0", "height 2700 status new"));
  expect(brief(both(plan(north), replaced))).toEqual(["- matched: n > n; value status", "- only after:  > new"]);
});

it("reads a wall drawn from its other end, and walls in turned and mirrored parts", () => {
  const way = (from: string, to: string, side: string) => plan(wall("n", from, to, `height 2700 retaining ${side}`));
  const forth = way("0,0", "6000,0", "left");
  // Left of one direction is right of the other.
  expect(brief(both(forth, way("6000,0", "0,0", "right")))).toEqual(["- matched: n > n; basis line,retaining"]);
  expect(brief(both(forth, way("6000,0", "0,0", "left")))).toEqual(["- matched: n > n; value retaining; basis line"]);
  const arc = (from: string, to: string, dir: string, height: number) =>
    plan(`wall id=q partition thickness 100 height ${height} { (${from}) arc (${to}) radius 2000 ${dir} }`);
  expect(brief(both(arc("0,0", "3000,0", "cw", 2700), arc("3000,0", "0,0", "ccw", 2800)))).toEqual([
    "- matched: q > q; value height; basis line",
  ]);
  // The same ends, bowed the other way, is another line.
  expect(brief(both(arc("0,0", "3000,0", "cw", 2700), arc("0,0", "3000,0", "ccw", 2700)))).toEqual([
    "- matched: q > q; value line",
  ]);
  const ring = (points: string) => plan(`wall id=r partition thickness 100 height 2700 { ${points} close }`);
  expect(brief(both(ring("(0,0) (3000,0) (3000,3000)"), ring("(3000,3000) (0,0) (3000,0)")))).toEqual([
    "- matched: r > r; basis line",
  ]);

  const turns = [0, 90, 180, 270].flatMap((rotate) => ["", " mirror x"].map((mirror) => `rotate ${rotate}${mirror}`));
  const parts = (height: number, order = turns) =>
    plan(
      `component K() {\n${wall("p", "0,0", "900,0", `height ${height} retaining left`)}${wall("", "0,300", "900,300")}}\n${order
        .map((turn) => `place K() as k${turns.indexOf(turn)} at (${turns.indexOf(turn) * 3000},0) ${turn}`)
        .join("\n")}`,
    );
  const report = both(parts(2700), parts(3000, [...turns].reverse()));
  const named = report.rows.filter((r: Json) => r.before[0].id.endsWith(".p"));
  expect(named.map((r: Json) => r.before[0].instance).sort()).toEqual(turns.map((_, i) => `k${i}`));
  for (const row of named)
    expect(row).toMatchObject({ match: "matched", value: [{ field: "height", deltaMm: 300 }], basis: [] });
  expect(report.rows).toHaveLength(16);
});

it("never says unchanged when a storey or a draft was not read", () => {
  const { coverage } = impact(low, high);
  const [a, b] = [read(low), read(low)];
  expect(compareReadings(a, b, coverage).wallsUnchanged).toBe(true);
  const ground = { ...a, storeys: [1], walls: a.walls.filter((w: Json) => w.level === 1) };
  const missed = compareReadings(ground, ground, coverage);
  expect(missed.wallsUnchanged).toBe(false);
  expect(missed.gaps).toContainEqual({ side: "before", level: 2, reason: "walls not read" });
  const skipped = { ...coverage, other_storeys: { status: "not_compared", reason: "budget", before: [], after: [] } };
  expect(compareReadings(a, b, skipped).gaps).toContainEqual({ side: "after", level: 2, reason: "plan not compared" });
  expect(compareReadings(a, b, undefined).wallsUnchanged).toBe(false);

  const oneStorey = `${low.slice(0, low.indexOf("  level 2"))}}\n`;
  expect(both(low, oneStorey)).toMatchObject({
    wallsUnchanged: false,
    gaps: [{ side: "before", level: 2, reason: "storey only in this draft" }],
  });
  // A storey renumbered is a question, even with the same wall on it.
  const on = (n: number) => plan(`level ${n} {\n${north}}`);
  expect(brief(both(on(1), on(2)))).toEqual(["1 only before: n > ", "2 only after:  > n"]);

  const broken = compareWalls(low, low.replace("thickness 200", "thickness"));
  expect(broken).toMatchObject({ wallsUnchanged: false, rows: [], gaps: [{ side: "after" }] });
  expect(broken.gaps[0].reason).toMatch(/^does not resolve: E_/);
  const crowd = plan(`for i in 0..1001 { wall partition thickness 50 { (i*100,0) (i*100,500) } }`);
  expect(compareWalls(crowd, crowd).gaps[0].reason).toBe("more than 1000 walls");
  const corners = plan(
    `for i in 0..900 { wall partition thickness 50 { (i*300,0) (i*300+200,0) (i*300+200,400) (i*300,400) (i*300,200) } }`,
  );
  expect(compareWalls(corners, corners).gaps[0].reason).toBe("more than 4000 wall points");
  expect(compareWalls(low, `${low}#${"x".repeat(65_536)}`).gaps[0].reason).toBe("missing or oversized source");
  const long = plan(wall("w".repeat(129), "0,0", "900,0"));
  expect(compareWalls(long, long).gaps[0].reason).toBe("a name over 128 characters");
});

it("finds nothing between a draft and itself", () => {
  const remodel = readFileSync("examples/remodel.arch", "utf8");
  for (const source of [low, high, remodel, plan("")]) {
    const report = both(source, source);
    expect(report).toMatchObject({ wallsUnchanged: true, impactChanged: 0, gaps: [] });
    for (const row of report.rows) expect(row).toMatchObject({ match: "matched", value: [], basis: [] });
  }
  expect(compareWalls(remodel, `${remodel}\n# a note\n`).wallsUnchanged).toBe(true);
});

it("prints the report and says why it cannot", () => {
  const run = (...args: string[]) => {
    const [out, err] = [vi.fn(), vi.fn()];
    return { code: main(args, out, err), out: out.mock.calls.flat(), err: err.mock.calls.flat() };
  };
  const files = [`${dir}north-2700.arch`, `${dir}north-3000.arch`];
  const good = run(...files);
  expect([good.code, good.err]).toEqual([0, []]);
  expect(JSON.parse(good.out[0])).toEqual(compareWalls(low, high));
  expect(run(files[0]!)).toMatchObject({ code: 1, out: [], err: [expect.stringContaining("usage:")] });
  expect(run(...files, "extra").code).toBe(1);
  expect(run(files[0]!, `${dir}missing.arch`)).toMatchObject({ code: 1, out: [] });
  const unread = run(files[0]!, `${dir}README.md`);
  expect(unread.code).toBe(1);
  expect(JSON.parse(unread.out[0])).toMatchObject({ wallsUnchanged: false, gaps: [{ side: "after" }] });
});
