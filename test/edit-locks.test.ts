/**
 * An edited room width is compared once with its parent. Each requested lock ends in one of three
 * columns, and a refused, stale or stopped edit hands back neither a patch nor a new source.
 * The shared wall's spans are worked out by hand: 200 mm outside walls, a 100 mm partition.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { compile, describe, edit, type EditRequest, type EditResult } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { impactOf, type ImpactReport } from "../src/impact.js";
import { sketch } from "./tables/edit.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { openGrant } from "../tools/editor-host/grant.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { startingPlan } from "../tools/editor-host/shared-wall.mjs";

// The real comparison, counted. A test may replace one answer.
vi.mock("../src/impact.js", async (original) => {
  const real = await original<typeof import("../src/impact.js")>();
  return { ...real, impactOf: vi.fn(real.impactOf) };
});
const compared = vi.mocked(impactOf);
beforeEach(() => void compared.mockClear());

function refused(result: EditResult, reason: string) {
  expect(result).toMatchObject({ ok: false, written: false, reason });
  for (const key of ["source", "span", "span_unit", "replacement", "old", "target"]) {
    expect(result).not.toHaveProperty(key);
  }
}
const none = (...unchecked: string[]) => ({ requested: true, checked: false, unchanged: [], changed: [], unchecked });

const shared: string = startingPlan();
const fixed = ["entry", "west", "east"];
const slide = { room: "living", set: "size.w=4050", old: "4300", via: "wall_x" };
const clear = (source: string) => (describe(source).keeps ?? []).map((k) => [k.targets[0], k.measured_mm, k.holds]);
const inner = (source: string) => describe(source).doors.find((d) => d.id === "inner")?.centreline_at;

it("slides the shared wall 250 mm and keeps the entrance and both windows", () => {
  const result = edit(shared, shared, { ...slide, lock: fixed });
  expect(compared).toHaveBeenCalledTimes(1);
  if (!result.ok) throw new Error(result.reason);
  expect(result).toMatchObject({
    written: false,
    before_mm: 4300,
    after_mm: 4050,
    locks: { requested: true, checked: true, unchanged: fixed, changed: [], unchecked: [] },
    impact: { ok: true, lock: { ok: true, checked: true, locked: fixed } },
  });
  expect(result.source).toBe(shared.replace("4300", "4050"));
  expect(compile(result.source).errors).toEqual([]);
  // living: x - 100 - 50. study: 8000 - x - 50 - 100. The original keeps hold on both sides.
  expect(clear(shared)).toEqual([
    ["living", 4150, true],
    ["study", 3550, true],
  ]);
  expect(clear(result.source)).toEqual([
    ["living", 3900, true],
    ["study", 3800, true],
  ]);
  expect([inner(shared), inner(result.source)]).toEqual([
    { x: 4300, y: 2500 },
    { x: 4050, y: 2500 },
  ]);
  expect(result.impact.changed.map((c) => [c.id ?? c.name, c.change])).toEqual([
    ["inner", "moved"],
    ["living", "resized"],
    ["study", "resized"],
    ['the partition between "living" and "study"', "moved"],
  ]);
});

it("refuses the same edit once the whole living room is locked, and still shows the comparison", () => {
  const result = edit(shared, shared, { ...slide, lock: [...fixed, "living"] });
  refused(result, "lock-changed");
  expect(compared).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({
    locks: { requested: true, checked: true, unchanged: fixed, changed: ["living"], unchecked: [] },
    impact: { ok: true, lock: { violations: [{ id: "living" }] } },
  });
});

it("leaves the choice and the write to the host, which checks the pair again", () => {
  const result = edit(shared, shared, { ...slide, lock: fixed });
  if (!result.ok) throw new Error(result.reason);
  const original = { source: shared };
  for (const [choose, write, answer, mayWrite] of [
    ["never", true, "try-only", false],
    ["auto", false, "next-draft", false],
    ["auto", true, "next-draft", true],
    ["each", true, "needs-yes", false],
  ] as const) {
    const { grant, decide } = openGrant(original, { choose, write, expires: 10 });
    expect(decide(grant, original, { source: result.source }, 1)).toMatchObject({
      answer,
      mayWrite,
      difference: { spans: { living: 3900, study: 3800 } },
    });
  }
}, 30_000);

it("sorts repeated locks into three columns, each in the order first asked", () => {
  const request = { room: "r_hall", set: "size.w=3200", old: "3000", via: "split" };
  const lock = ["door_2", "w_main", "d_front", "gone", "w_main", "r_main", "door_2", "r_hall"];
  const result = edit(sketch, sketch, { ...request, lock });
  refused(result, "lock-changed");
  expect(result.locks).toEqual({
    requested: true,
    checked: true,
    unchanged: ["w_main", "r_main"],
    changed: ["d_front", "r_hall"],
    unchecked: ["door_2", "gone"],
  });
  // With nothing changed, one id that cannot be checked is still enough.
  const unsure = edit(sketch, sketch, { ...request, lock: ["r_main", "door_2"] });
  refused(unsure, "lock-unchecked");
  expect(unsure.locks).toMatchObject({ checked: true, unchanged: ["r_main"], unchecked: ["door_2"] });
  expect(edit(sketch, sketch, { ...request, lock: ["r_main", "w_main", "r_main"] })).toMatchObject({
    ok: true,
    locks: { unchanged: ["r_main", "w_main"], changed: [], unchecked: [] },
  });
});

const walled = (body: string) => `plan "E" {\nlet p=3000\nroom id=r at (0,0) size p x 4000\n${body}\n}`;
const follows = "wall id=w partition thickness 100 { (p,5000) (p,9000) }";
const by = (width: number, lock?: string[]): EditRequest => ({
  room: "r",
  set: `size.w=${width}`,
  old: "3000",
  via: "p",
  ...(lock ? { lock } : {}),
});

const literal = (body: string) => walled(body).replace("let p=3000\n", "").replace("size p x", "size 3000 x");
const edge = follows.replaceAll("(p", "(r.right");
// The parent's source, the request, and the reads of the wall that must say so.
const followers = [
  ["the parameter", walled(follows), "p", 2],
  ["the room's edge", walled(edge), "p", 0],
  ["the edge of a literal room", literal(edge), undefined, 0],
] as const;

for (const width of [2990, 2995, 2999, 3001, 3005, 3010]) {
  for (const [what, source, via, wallReads] of followers) {
    it(`reports a wall that follows ${what} to ${width}, which impact lists only when it is locked`, () => {
      const locked = edit(source, source, { ...by(width, ["w"]), via });
      refused(locked, "lock-changed");
      expect(locked.locks).toMatchObject({ checked: true, unchanged: [], changed: ["w"], unchecked: [] });
      const free = edit(source, source, { ...by(width), via });
      refused(free, "unreported-wall");
      expect(free).toMatchObject({ wall: "w", line: via ? 4 : 3, locks: { requested: false } });
      expect(free.reads?.filter((r) => r.kind === "wall").map((r) => r.reported) ?? []).toEqual(
        Array(wallReads).fill(false),
      );
      expect(free.impact!.changed.map((c) => c.id)).toEqual(["r"]);
    });
  }
}

it("locates the wall and each parameter read in a CR-only file", () => {
  const source = walled(follows).replaceAll("\n", "\r");
  const result = edit(source, source, by(3005));
  refused(result, "unreported-wall");
  expect(result).toMatchObject({ wall: "w", line: 4 });
  expect(result.reads?.map((r) => r.line)).toEqual([3, 4, 4]);
});

it("accepts a wall that follows by more than 10 mm, or that stays", () => {
  for (const [, source, via, wallReads] of followers) {
    for (const width of [2989, 3011]) {
      const result = edit(source, source, { ...by(width), via });
      expect(result.ok).toBe(true);
      expect(result.reads?.filter((r) => r.kind === "wall" && r.reported) ?? []).toHaveLength(wallReads);
      expect(result.impact!.changed.map((c) => c.id)).toEqual(["r", "w"]);
    }
  }
  // It stays exactly where it was, so impact holds it, at any distance.
  for (const x of ["p - p", "r.right - p"]) {
    const still = walled(`wall id=w partition thickness 100 { (${x},5000) (0,9000) }`);
    const result = edit(still, still, by(3005, ["w"]));
    expect(result).toMatchObject({ ok: true, impact: { held: [{ id: "w" }] }, locks: { unchanged: ["w"] } });
  }
});

const run = "{ (0,5000) (9000,5000) }";
for (const [what, wall, locked] of [
  ["height", `wall id=w partition thickness 100 height X ${run}`, "lock-changed"],
  ["hatch scale", `wall id=w partition thickness 100 material brick scale (X / 3000) ${run}`, "lock-changed"],
  ["hatch angle", `wall id=w partition thickness 100 material brick angle (X / 100) ${run}`, "lock-changed"],
  // impact has a row for the move, which does not mention the height.
  ["height of a moving wall", "wall id=w partition thickness 100 height X { (X,5000) (X,9000) }", "lock-changed"],
  [
    "position of a wall to be demolished",
    "wall id=w partition thickness 100 status demolish { (X,5000) (X,9000) }",
    "lock-unchecked",
  ],
] as const) {
  it(`refuses to change the ${what} without a word from impact`, () => {
    for (const [source, via] of [
      [walled(wall.replaceAll("X", "p")), "p"],
      [walled(wall.replaceAll("X", "r.right")), "p"],
      [literal(wall.replaceAll("X", "r.right")), undefined],
    ] as const) {
      const free = edit(source, source, { ...by(3200), via });
      // A demolished wall that names the parameter is refused before the comparison.
      if (what.startsWith("position") && source.includes("(p,")) {
        refused(free, "unreported-read");
        continue;
      }
      refused(free, "unreported-wall");
      expect(free).toMatchObject({ wall: "w", line: via ? 4 : 3 });
      for (const read of free.reads ?? []) expect(read.reported).toBe(read.kind === "room");
      refused(edit(source, source, { ...by(3200, ["w"]), via }), locked);
    }
  });
}

it("needs a word on every wall one statement made", () => {
  // The first wall moves 8 mm, the second 16.
  const loop = "for i in 1..3 { wall partition thickness 100 { (p * i,5000) (p * i,9000) } }";
  const source = walled(loop);
  const result = edit(source, source, by(3008));
  refused(result, "unreported-wall");
  expect(result).toMatchObject({ wall: "partition_1" });
  expect(result.impact!.changed.filter((c) => c.kind === "wall")).toHaveLength(1);
  expect(edit(source, source, by(3011)).ok).toBe(true);
});

it("refuses a lock that is not a list of ids before reading the draft", () => {
  const source = walled(follows);
  const sparse = new Array<string>(1);
  for (const lock of ["rw", "", 5, 0, null, {}, new Set(["w"]), [null], [5], ["w", 5], sparse]) {
    const result = edit(source, source, { ...by(3200), lock: lock as unknown as string[] });
    refused(result, "invalid-lock");
    expect(result.locks).toEqual(none());
  }
  expect(compared).not.toHaveBeenCalled();
});

it("lists every lock as unchecked when an edit stops before the comparison", () => {
  const lock = ["r", "w", "r"];
  const source = walled(follows);
  const later = `${source}\n`;
  // The old number still reads 3000: only the draft has changed since the preview.
  expect(edit(source, source, by(3200))).toMatchObject({ ok: true });
  compared.mockClear();
  for (const [current, request, reason] of [
    [later, by(3200, lock), "changed-draft"],
    [source, { ...by(3200, lock), old: "3001" }, "changed-number"],
    [source, { ...by(3200, lock), via: undefined }, "parameter"],
    [source, by(99_999_999, lock), "out-of-range"],
    [source, by(3200, ["r", "w", "\uD800"]), "invalid-text"],
  ] as const) {
    const result = edit(current, source, request);
    refused(result, reason);
    expect(result).not.toHaveProperty("impact");
    expect(result.locks).toEqual(none(...new Set(request.lock)));
  }
  const empty = edit(source, source, by(3200, []));
  refused(empty, "empty-lock");
  expect(empty.locks).toEqual(none());
  expect(compared).not.toHaveBeenCalled();
});

it("certifies nothing when the comparison did not run to its end", () => {
  const source = walled("column id=c at (0,0) size 200x200");
  const real = compared.getMockImplementation()!;
  const cut = (change: (r: ImpactReport) => ImpactReport) =>
    compared.mockImplementationOnce((...args) => change(real(...args)));
  // As checkLocks answers when its budget ends: both failure lists are empty.
  cut((r) => ({ ...r, lock: { ...r.lock!, ok: false, checked: false, violations: [], refused: [] } }));
  const budget = edit(source, source, by(3200, ["c", "r"]));
  refused(budget, "lock-unchecked");
  expect(budget.locks).toEqual(none("c", "r"));
  // A side that did not resolve, whatever its lock says.
  cut((r) => ({ ...r, ok: false }));
  const failed = edit(source, source, by(3200, ["c"]));
  refused(failed, "comparison-failed");
  expect(failed.locks).toEqual(none("c"));
  cut((r) => ({ ...r, ok: false }));
  refused(edit(source, source, by(3200)), "comparison-failed");
  // `ok`, with nothing in `changed` because the elements were not compared.
  const skip = (r: ImpactReport): ImpactReport => {
    const elements = { ...r.coverage.elements, status: "not_compared" as const, reason: "budget" as const };
    return { ...r, changed: [], held: [], coverage: { ...r.coverage, elements } };
  };
  for (const lock of [undefined, ["c"]]) {
    cut(skip);
    const skipped = edit(source, source, by(3200, lock));
    refused(skipped, "comparison-failed");
    expect(skipped.locks).toEqual(lock ? none("c") : { requested: false });
  }
});

it("stops at the step budget without a patch, a new source or a comparison", () => {
  const source = walled("");
  const lock = Array.from({ length: MAX_EVAL_STEPS / 400 }, (_, i) => `n${i}`);
  const many = edit(source, source, by(3200, lock));
  refused(many, "step-limit");
  expect(many.locks).toEqual(none(...lock));
  const long = `${source} #${"x".repeat(MAX_EVAL_STEPS)}`;
  const text = edit(long, long, by(3200, ["r"]));
  refused(text, "step-limit");
  expect(text.locks).toEqual(none("r"));
  expect(compared).not.toHaveBeenCalled();
}, 30_000);
