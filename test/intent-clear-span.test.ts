/** A brief can require the shorter clear span independently of the drawing's keeps. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  checkPredicates,
  compile,
  compileIntent,
  describe,
  feedbackForResult,
  intentFromJson,
  intentScope,
  validateIntent,
} from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { SHARED_PARTITION } from "./tables/clear-span-plans.js";

const lounge = SHARED_PARTITION;
const clearSpanMm = { min: 3600, source: "at least 3.6 m clear across the shorter side" };
const widthMm = { min: 3600, source: "at least 3.6 m wide on centrelines" };
const brief = { roomDimensions: [{ room: "lounge", clearSpanMm }] };
const path = "/roomDimensions/0/clearSpanMm";
const plan = (body: string) => `plan "Test" {\n units mm\n${body}\n}`;
const room = 'room id=lounge at (0,0) size 3600x4200 label "Living"';
const shell = "wall exterior thickness 200 { (0,0) (3600,0) (3600,4200) (0,4200) close }";
const withKeep = (source: string, min: number) => source.replace(/}\s*$/, `keep min clear lounge ${min}\n}`);

it("passes 3600 on centrelines but misses 3600 clear by 150 in the same compiled plan", () => {
  expect(compile(lounge).errors).toEqual([]);
  expect(describe(withKeep(lounge, 3600)).keeps).toMatchObject([
    { holds: false, measured_mm: 3450, residual_mm: -150, skipped_walls: 0 },
  ]);
  const both = { roomDimensions: [{ room: "lounge", widthMm, clearSpanMm }] };
  expect(intentFromJson(both)).toEqual({ intent: both, errors: [] });
  const r = validateIntent(lounge, both);
  expect(r).toMatchObject({ ok: false, satisfied: 1, total: 2, subscores: { area: 0.5 } });
  expect(r.measures).toMatchObject([
    { path: "/roomDimensions/0/widthMm", measured: [3600], residual: [0], pass: true },
    { path, what: '"Living" clear span', measured: [3450], residual: [-150], pass: false },
  ]);
  expect(r.violations).toMatchObject([{ code: "E_INTENT_ROOM_DIMENSION", gate: true }]);
  expect(r.violations[0]!.message).toContain("3450 mm between wall faces outside [3600, ∞] mm, 150 mm short");
  expect(feedbackForResult(r)[0]).toContain("wall faces");
  expect(intentScope(lounge, both, r)).toMatchObject({
    holds: false,
    unmet: [{ path }],
    unmeasured: [],
    bases: [
      { reads: expect.stringContaining("centrelines") },
      { path, reads: expect.stringContaining("shorter clear span") },
    ],
  });
});

it("keeps both misses for the same room and reports an upper overshoot", () => {
  const both = {
    roomDimensions: [
      { room: "Living", widthMm: { ...widthMm, min: 3700 } },
      { room: "lounge", clearSpanMm: { max: 3400, source: "at most 3400 mm clear" } },
    ],
  };
  const result = validateIntent(lounge, both);
  expect(result.measures).toMatchObject([
    { pass: false, residual: [-100] },
    { pass: false, residual: [50] },
  ]);
  expect(intentScope(lounge, both, result).unmet.map((m) => m.path)).toEqual([
    "/roomDimensions/0/widthMm",
    "/roomDimensions/1/clearSpanMm",
  ]);
});

it("the independent brief survives weakening or deleting a keep and still responds to the wall thickness", () => {
  const original = validateIntent(withKeep(lounge, 3600), brief);
  expect(original.ok).toBe(false);
  expect(describe(withKeep(lounge, 3300)).keeps?.[0]?.holds).toBe(true);
  expect(describe(lounge).keeps ?? []).toHaveLength(0);
  for (const candidate of [withKeep(lounge, 3300), lounge]) {
    const r = validateIntent(candidate, brief);
    expect(r.measures).toEqual(original.measures);
    expect(r.violations).toEqual(original.violations);
  }
  expect(validateIntent(lounge.replace("partition 100", "partition 200"), brief).measures?.[0]?.measured).toEqual([
    3400,
  ]);
});

it("accepts the limit exactly, with a partition carried through a perpendicular wall", () => {
  const joined = plan(`${room}\n${shell}\nwall partition thickness 100 { (1000,100) (1000,4100) }`);
  const requirement = {
    roomDimensions: [{ room: "Living", clearSpanMm: { min: 2450, max: 2450, source: "2450 clear" } }],
  };
  expect(describe(withKeep(joined, 2450)).keeps?.[0]).toMatchObject({ measured_mm: 2450, skipped_walls: 0 });
  expect(validateIntent(joined, requirement).measures).toMatchObject([{ measured: [2450], residual: [0], pass: true }]);
});

function refused(source: string, why: string, selector = "lounge") {
  const intent = { roomDimensions: [{ room: selector, clearSpanMm: { ...clearSpanMm, min: 1 } }] };
  const r = validateIntent(source, intent);
  expect(r.ok).toBe(false);
  expect(r.violations).toMatchObject([
    { code: "E_INTENT_UNMEASURED", gate: true, message: expect.stringContaining(why) },
  ]);
  expect(r.measures).toMatchObject([{ path, pass: false }]);
  expect(r.measures![0]).not.toHaveProperty("measured");
  expect(r.measures![0]).not.toHaveProperty("residual");
  expect(intentScope(source, intent, r)).toMatchObject({ holds: false, unmeasured: [path] });
}
it("refuses a circle", () => {
  refused(plan("room id=lounge circle at (0,0) radius 2500"), "not a rectangle");
});
it("refuses a selector with no match", () => {
  refused(lounge, "no room on any storey", "absent");
});
it("refuses an ambiguous label", () => {
  refused(lounge.replace('"Study"', '"Living"'), "more than one room", "Living");
});
it("refuses a room with no walls", () => {
  refused(plan(room), "no spanning walls");
});
it("refuses one open side even with three spanning walls", () => {
  refused(plan(`${room}\n${shell.replace(" close", "")}`), "open on at least one side");
});
it("refuses a wall that ends inside even when keep reports a number", () => {
  const src = plan(`${room}\n${shell}\nwall partition thickness 100 { (1000,0) (1000,2000) }`);
  expect(describe(withKeep(src, 1000)).keeps?.[0]).toMatchObject({
    holds: true,
    skipped_walls: 1,
    skipped: { not_spanning: 1 },
  });
  refused(src, "skipped_walls: 1");
});
it("refuses the four-corner polygon only for clear span", () => {
  const polygon = plan(`room id=lounge polygon (0,0) (3600,0) (3600,4200) (0,4200)\n${shell}`);
  expect(validateIntent(polygon, { roomDimensions: [{ room: "lounge", widthMm }] }).measures).toMatchObject([
    { measured: [3600], pass: true },
  ]);
  expect(compile(withKeep(polygon, 1)).diagnostics.map((d) => d.code)).toContain("E_KEEP_MEASURE");
  refused(polygon, "polygon");
});
it("refuses a specified direction at the JSON boundary", () => {
  const bad = intentFromJson({
    roomDimensions: [{ room: "lounge", clearSpanMm: { min: 1, source: "clear along x", direction: "x" } }],
  });
  expect(bad.intent).toBeNull();
  expect(bad.errors).toEqual([
    expect.stringContaining(`${path}/direction: unknown key: clearSpanMm measures the shorter span only`),
  ]);
});
it("does not credit a directional request passed directly by a library caller", () => {
  const directional = { min: 1, direction: "y", source: "clear along y" };
  const result = validateIntent(lounge, { roomDimensions: [{ room: "lounge", clearSpanMm: directional }] });
  expect(result.violations).toMatchObject([
    { code: "E_INTENT_UNMEASURED", message: expect.stringContaining("takes no direction") },
  ]);
});

it("keeps a half-lattice shortfall even when two decimal places would pass", () => {
  const source = lounge.replace("partition 100", "partition 100.001");
  const exact = { roomDimensions: [{ room: "lounge", clearSpanMm: { min: 3450, source: "at least 3450 clear" } }] };
  expect(describe(withKeep(source, 3450)).keeps?.[0]).toMatchObject({ measured_mm: 3449.9995, residual_mm: -0.0005 });
  expect(validateIntent(source, exact).measures).toMatchObject([
    { pass: false, measured: [3449.9995], residual: [-0.0005] },
  ]);
});

it("requires a quoted and bounded band", () => {
  expect(intentFromJson(brief)).toEqual({ intent: brief, errors: [] });
  expect(intentFromJson({ roomDimensions: [{ room: "lounge", clearSpanMm: {} }] }).errors).toEqual([
    `${path}/source: expected a string`,
    `${path}: expected at least one of min/max`,
  ]);
});
it("never infers the clear span from a summary without resolved walls", () => {
  expect(checkPredicates(compileIntent(brief), describe(lounge))).toMatchObject([
    { pass: false, detail: expect.stringContaining("summary alone") },
  ]);
});
it("reads the upper room's own walls even with the same id downstairs", () => {
  const source = plan(`level 1 {\nroom id=lounge at (0,0) size 6000x8000\n}\nlevel 2 {\n${room}\n${shell}\n}`);
  const r = validateIntent(source, { roomDimensions: [{ room: "Living", clearSpanMm }] });
  expect(r.measures).toMatchObject([{ level: 2, measured: [3400], pass: false }]);
  expect(r.violations[0]!.message).toContain("on level 2");
});
it("reads imperial lengths in mm", () => {
  const source = plan("room id=lounge at (0,0) size 12ftx14ft\nwalls from rooms exterior 6in partition 4in");
  expect(validateIntent(source, brief).measures).toMatchObject([{ measured: [3506], residual: [-94] }]);
});
it.each(["rotate 90", "mirror x", "rotate 90 mirror x"])("reads the shorter axis after %s", (transform) => {
  const source = plan(`component wing() {\n${room}\n${shell}\n}\nplace wing() as a at (8000,0) ${transform}`);
  const r = validateIntent(source, { roomDimensions: [{ room: "Living", clearSpanMm }] });
  expect(r.measures).toMatchObject([{ measured: [3400], residual: [-200] }]);
});
it.each([
  ["oblique", "wall partition thickness 100 { (1000,0) (2000,4200) }"],
  ["curved", "wall partition thickness 100 { (1000,0) arc (1000,4200) radius 3000 cw }"],
])("refuses %s walls in the room", (_, wall) => {
  refused(plan(`${room}\n${shell}\n${wall}`), "skipped segments");
});
it("says that a wall on the room's edge is not read", () => {
  const flush = plan(`room id=lounge at (100,100) size 3400x4000\n${shell}`);
  expect(describe(withKeep(flush, 3400)).keeps?.[0]).toMatchObject({ holds: true, measured_mm: 3400 });
  refused(flush, "only touches its edge");
});
it.each([{ min: Number.NaN }, { min: Number.POSITIVE_INFINITY }, { max: Number.NaN }, { min: 4000, max: 3000 }])(
  "never throws on, nor passes, a band no length meets: %j",
  (band) => {
    const r = validateIntent(lounge, { roomDimensions: [{ room: "lounge", clearSpanMm: { ...band, source: "x" } }] });
    expect(r.ok).toBe(false);
    expect(r.measures).toMatchObject([{ measured: [3450], pass: false }]);
  },
);
it("past the step budget it says so, instead of the walls it was still reading", () => {
  // Each of `n` stubs in the room is read against each of `n` curved walls outside it, twice.
  const many = (n: number) =>
    plan(
      [
        "room id=lounge at (0,0) size 100000x4200",
        "wall exterior thickness 200 { (0,0) (100000,0) (100000,4200) (0,4200) close }",
        ...Array.from(
          { length: n },
          (_, i) => `wall partition thickness 20 { (${100 + i * 40},1000) (${100 + i * 40},2000) }`,
        ),
        ...Array.from(
          { length: n },
          (_, i) => `wall partition thickness 20 { (${i * 3000},20000) arc (${i * 3000 + 1000},20000) radius 800 }`,
        ),
      ].join("\n"),
    );
  const said = (n: number) => validateIntent(many(n), brief).measures![0]!.clearSpanIssue;
  expect(said(1000)).toContain("skipped segments");
  expect(said(1700)).toBe("the measurement is over its counted cap");
}, 30_000);

it.each([
  { min: Number.NaN, max: 5000 },
  { min: 3000, max: Number.NaN },
])("blames a bound that is not a number, never the span inside the other one: %j", (band) => {
  const r = validateIntent(lounge, { roomDimensions: [{ room: "lounge", clearSpanMm: { ...band, source: "x" } }] });
  expect(r.measures).toMatchObject([{ measured: [3450], residual: [0], pass: false }]);
  expect(r.violations[0]!.message).toContain("a bound that is not a number");
  expect(r.violations[0]!.message).not.toMatch(/ mm (over|short)/);
});
it("a real miss beside a bound that is not a number keeps its length", () => {
  const clearSpan = { min: Number.NaN, max: 3400, source: "x" };
  const r = validateIntent(lounge, { roomDimensions: [{ room: "lounge", clearSpanMm: clearSpan }] });
  expect(r.measures).toMatchObject([{ residual: [50], pass: false }]);
  expect(r.violations[0]!.message).toContain("50 mm over");
});
it("the text report gives the reason there is no value, and a tiny miss in full", async () => {
  const dir = mkdtempSync(join(tmpdir(), "arch-clear-span-"));
  const json = join(dir, "brief.json");
  const lines = async (source: string) => {
    writeFileSync(join(dir, "p.arch"), source);
    const { stderr } = await runArch(["validate", join(dir, "p.arch"), "--intent", json]);
    return stderr.split("\n").filter((l) => l.startsWith("  measure "));
  };
  try {
    writeFileSync(
      json,
      JSON.stringify({ roomDimensions: [{ room: "lounge", clearSpanMm: { min: 3450, source: "x" } }] }),
    );
    expect(await lines(plan(room))).toEqual([
      expect.stringMatching(/clearSpanMm: "Living" clear span unmeasured \(no spanning walls .* · miss$/),
    ]);
    expect(await lines(lounge.replace("partition 100", "partition 100.001"))).toEqual([
      `  measure ${path}: "Living" clear span 3449.9995 mm, residual −0.0005 mm · miss`,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
