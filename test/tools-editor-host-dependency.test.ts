/**
 * A shared door type changes and the host goes over the doors made from it (card AF58). Every round is set
 * against a whole recomputation this file does itself, from `describe()` and `lint()` of both states. One
 * round resolves each state once and compares them once; a repair is one AF35 proposal.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it, vi } from "vitest";
import { compile, describe, impact, lint, makeVirtualWorld, resolvePlan } from "../src/index.js";
import {
  copies,
  eventFor,
  exampleFlat,
  heavierFrame,
  localRepair,
  openRounds,
  present,
  sharedRepair,
  // @ts-expect-error plain repository example outside the TypeScript program
} from "../tools/editor-host/dependency.mjs";

type Flat = { entry: string; files: Record<string, string> };
type Row = { level: number | null; id: string; change: string };
type Found = { level: number | null; code: string; object?: string | null; message: string };
type User = { level: number | null; instance: string; component: string };
type Round = {
  event: string;
  answer: string;
  reason: { code: string; codes?: string[]; round?: string; chosen?: unknown; field?: string };
  changed: Row[];
  netAreas: { level: number | null; id: string; net_area_m2: { delta: number } }[];
  broke: Found[];
  healed: Found[];
  fresh: Found[];
  gone: Found[];
  still: Found[];
  affected: (User & { rows: Row[]; broke: Found[] })[];
  unaffected: User[];
  elsewhere: { broke: Found[]; healed: Found[] };
  recheck: User[];
  doubt: { code: string }[];
  chosen?: { copy: string; files: string };
  repairs: { copy: string; answer: string; reasons: string[] }[];
};

const ENTRY = "flat.arch";
const DOORS = "lib/doors.arch";
const NOTES = "lib/notes.arch";
const TOOL = "test";
const flat: Flat = exampleFlat();
const HEAVIER = heavierFrame(flat.files[DOORS]);
const swap = (text: string, old: string, next: string) => {
  expect(text.split(old)).toHaveLength(2);
  return text.replace(old, next);
};
const withFile = (base: Flat, file: string, text: string): Flat => ({
  ...base,
  files: { ...base.files, [file]: text },
});
const names = (users: User[]) => users.map((u) => u.instance).sort();
const open = (base: Flat = flat, more: object = {}) =>
  openRounds(base, { tool: TOOL, allow: copies, protect: ["door_b.leaf"], choose: true, ...more });
/** `impact()`, and how often the host asked for it. */
const counted = () => {
  const compare = vi.fn(impact);
  return { compare, calls: () => compare.mock.calls.length };
};

/**
 * The whole plan worked out again on each side, with nothing of the host's: which doors, rooms, windows,
 * pieces and walls read differently, and which findings came or went. A wall is listed twice, as the host lists it.
 */
function recomputed(before: Flat, after: Flat) {
  const read = ({ entry, files }: Flat) => {
    const world = makeVirtualWorld(files);
    const facts = describe(files[entry]!, { world }) as unknown as Record<string, unknown>;
    const storeys = (Array.isArray(facts.levels) ? facts.levels : [facts]) as Record<string, unknown>[];
    const items = new Map<string, string>();
    for (const storey of storeys)
      for (const kind of ["rooms", "doors", "windows", "furniture"])
        for (const item of (storey[kind] ?? []) as { id: string }[])
          items.set(`${storey.level ?? null} ${item.id}`, JSON.stringify(item));
    const walls = new Map<string, string>();
    const plan = resolvePlan(files[entry]!, { world });
    for (const { level, ir } of plan.levels.length ? plan.levels : [{ level: null, ir: plan.ir! }])
      for (const { id, category, thickness, points, closed, openings } of ir.walls)
        for (const row of [id, `wall ${id}`])
          walls.set(`${level} ${row}`, JSON.stringify({ category, thickness, points, closed, openings }));
    const all = [...compile(files[entry]!, { world }).diagnostics, ...lint(files[entry]!, { world })];
    return { items, walls, found: all.map((d) => `${d.level ?? null} ${d.code} ${d.message}`) };
  };
  const [was, now] = [read(before), read(after)];
  const less = (a: string[], b: string[]) => {
    const left = [...b];
    return a.filter((x) => {
      const at = left.indexOf(x);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
  };
  return {
    changed: (["items", "walls"] as const)
      .flatMap((of) =>
        [...new Set([...was[of].keys(), ...now[of].keys()])].filter((id) => was[of].get(id) !== now[of].get(id)),
      )
      .sort(),
    same: [...now.items.keys()].filter((id) => was.items.get(id) === now.items.get(id)),
    broke: less(now.found, was.found).sort(),
    healed: less(was.found, now.found).sort(),
  };
}
const rows = (round: Round) => round.changed.map((r) => `${r.level} ${r.id}`).sort();
const said = (list: Found[]) => list.map((f) => `${f.level} ${f.code} ${f.message}`).sort();
/** One round against the whole recomputation, item by item. */
function expectSameAsWhole(round: Round, before: Flat, after: Flat) {
  const whole = recomputed(before, after);
  expect(rows(round)).toEqual(whole.changed);
  expect(said(round.fresh)).toEqual(whole.broke);
  expect(said(round.gone)).toEqual(whole.healed);
  return whole;
}

suite("a heavier frame on the shared room door", () => {
  const after = withFile(flat, DOORS, HEAVIER);
  const event = eventFor("heavier-frame", flat, DOORS, HEAVIER, TOOL);

  it("counts the existing unhosted entry door once when the shared frame changes", () => {
    const src = swap(flat.files[ENTRY]!, "wall exterior hinge", "wall nosuch hinge");
    const base = withFile(flat, ENTRY, src);
    const round: Round = open(base).handle(eventFor("frame", base, DOORS, HEAVIER, TOOL));
    expect(round.still.filter((d) => d.code === "W_DOOR_OFF_WALL")).toEqual([
      expect.objectContaining({ message: expect.stringContaining("d_entry") }),
    ]);
    expect(round.still.map((d) => d.code)).toContain("W_NO_ENTRANCE");
  });

  it("opens one round for the two doors made from it, and agrees with the whole plan worked out again", () => {
    const host = open();
    const round: Round = host.handle(event);
    expect(round).toMatchObject({ answer: "round", reason: { code: "types-changed", types: ["room_door"] } });
    expect(round.affected.map((u) => [u.instance, u.component, u.rows.map((r) => r.id)])).toEqual([
      ["door_a", "room_door", ["door_a.leaf", "partition_2", "wall partition_2"]],
      ["door_b", "room_door", ["door_b.leaf", "partition_2", "wall partition_2"]],
    ]);
    expect(round.unaffected).toEqual([{ level: null, instance: "door_s", component: "store_door" }]);
    const whole = expectSameAsWhole(round, flat, after);
    expect(whole.changed).toEqual([
      "null door_a.leaf",
      "null door_b.leaf",
      "null partition_2",
      "null wall partition_2",
    ]);
    // Only the narrower of the two is now too narrow to walk through, and the finding stands at its room.
    expect(round.elsewhere.broke).toMatchObject([{ code: "W_PATH_TOO_NARROW", object: "bed_a" }]);
    expect(round.broke).toEqual(round.elsewhere.broke);
    expect(said(round.fresh)).toEqual(said(round.broke));
    expect(round.still).toEqual([]);
    // What the round leaves alone reads the same in the whole recomputation, the third door included.
    expect(whole.same).toContain("null door_s.leaf");
    expect(whole.same).toHaveLength(8);
    expect(host.state().files[DOORS]).toBe(HEAVIER);
  }, 30_000);

  it("tries the repair in the plan and the repair in the library, each on its own copy", () => {
    const host = open();
    const round: Round = host.handle(event);
    const shared = host.repair(round, "shared", sharedRepair, { copy: "local", edits: localRepair });
    // The library repair mends it, and widens bedroom B's door as well, which was not to change.
    expect(shared).toMatchObject({ answer: "refused", reasons: [{ code: "lock-changed", ids: ["door_b.leaf"] }] });
    expect(shared.changed.map((r: Row) => r.id).sort()).toEqual([
      "door_a.leaf",
      "door_b.leaf",
      "partition_2",
      "wall partition_2",
    ]);
    expect(shared.alternative).toMatchObject({ answer: "in-scope", needs: copies.local });
    const local = host.repair(round, "local", localRepair);
    expect(local).toMatchObject({ answer: "next-draft", reasons: [], left: [] });
    // The wall both doors stand in is cut anew for bedroom A's door, and for nothing else.
    expect(local.changed).toEqual(
      ["partition_2", "door_a.leaf", "wall partition_2"].map((id) => ({ level: null, id, change: "changed" })),
    );
    expect(local.writes).toEqual([{ file: ENTRY, line: 15, old: "room_door(800)", new: "room_door(900)" }]);
    expect(round.chosen).toMatchObject({ copy: "local" });
    expect(round.repairs).toEqual([
      { copy: "shared", answer: "refused", reasons: ["lock-changed"] },
      { copy: "local", answer: "next-draft", reasons: [] },
    ]);
    // The repaired plan, worked out whole: bedroom A's leaf is 800 mm again, so against the plan before the
    // event only bedroom B's door differs, and nothing is newly wrong.
    const whole = recomputed(flat, local.candidate);
    expect(whole).toMatchObject({
      changed: ["null door_b.leaf", "null partition_2", "null wall partition_2"],
      broke: [],
      healed: [],
    });
    // With nothing protected the library repair passes too, but the round has its draft already.
    const free = open(flat, { protect: [] });
    const again: Round = free.handle(event);
    expect(free.repair(again, "shared", sharedRepair)).toMatchObject({ answer: "next-draft" });
    expect(free.repair(again, "local", localRepair)).toMatchObject({
      answer: "try-only",
      reasons: [{ code: "already-chosen", chosen: { copy: "shared" } }],
    });
    expect(again.chosen).toMatchObject({ copy: "shared" });
  }, 30_000);

  it("computes on the copies the host allowed and on no other, and leaves the host's files as they were", () => {
    const { compare, calls } = counted();
    const mine: Flat = structuredClone(flat);
    const host = open(mine, { allow: { local: copies.local }, compare });
    const round: Round = host.handle(event);
    const asked = calls();
    expect(host.repair(round, "shared", sharedRepair)).toMatchObject({
      answer: "refused",
      reasons: [{ code: "copy-not-allowed" }],
    });
    expect(host.repair(round, "constructor", localRepair)).toMatchObject({ reasons: [{ code: "copy-not-allowed" }] });
    expect(calls()).toBe(asked);
    // The allowed copy holds one door: an edit there that reaches another is outside it.
    const other = [{ file: ENTRY, old: "room_door(900)", new: "room_door(1000)" }];
    expect(host.repair(round, "local", other).reasons.map((r: { code: string }) => r.code)).toContain(
      "outside-statement",
    );
    // A repair that stays inside the copy and mends nothing is a trial and no draft.
    const moved = [{ file: ENTRY, old: "as door_a at (1900,1400)", new: "as door_a at (1500,1400)" }];
    const trial = host.repair(round, "local", moved);
    expect(trial).toMatchObject({ answer: "try-only" });
    expect(trial.reasons).toMatchObject([{ code: "not-mended", left: [{ code: "W_PATH_TOO_NARROW" }] }]);
    expect(round.chosen).toBeUndefined();
    // Without the right to choose, the mending repair is a trial too.
    const looking = open(flat, { choose: false });
    const seen: Round = looking.handle(event);
    expect(looking.repair(seen, "local", localRepair)).toMatchObject({
      answer: "try-only",
      reasons: [{ code: "trial-only" }],
    });
    expect(seen.chosen).toBeUndefined();
    expect(mine).toEqual(flat);
    expect(event).toEqual(eventFor("heavier-frame", flat, DOORS, HEAVIER, TOOL));
  }, 30_000);
});

suite("changes that start nothing", () => {
  it("starts no round for a file the plan does not read, a comment, or an event that changes nothing", () => {
    const { compare, calls } = counted();
    const host = open(flat, { compare });
    const notes = `${flat.files[NOTES]}# a note\n`;
    expect(host.handle(eventFor("notes", flat, NOTES, notes, TOOL))).toMatchObject({
      answer: "no-task",
      reason: { code: "not-read" },
    });
    const comment = swap(flat.files[DOORS]!, "# The room door", "# The standard room door");
    const round: Round = host.handle(eventFor("comment", flat, DOORS, comment, TOOL));
    expect(round).toMatchObject({ answer: "no-task", reason: { code: "resolves-the-same" } });
    expect(recomputed(flat, withFile(flat, DOORS, comment))).toMatchObject({ changed: [], broke: [], healed: [] });
    const none = host.handle(eventFor("none", host.state(), DOORS, comment, TOOL));
    expect(none).toMatchObject({ answer: "no-task", reason: { code: "no-change" } });
    expect(calls()).toBe(0);
    // The host's copy follows both files all the same: the next event starts from them.
    expect(host.state().files).toMatchObject({ [NOTES]: notes, [DOORS]: comment });
    expect(host.rounds.filter((r: Round) => r.answer === "round")).toEqual([]);
  }, 30_000);

  it("goes over the store door alone when only its type changes", () => {
    const host = open();
    const text = swap(
      flat.files[DOORS]!,
      "width 800 wall partition hinge left swing out",
      "width 850 wall partition hinge left swing out",
    );
    const round: Round = host.handle(eventFor("store", flat, DOORS, text, TOOL));
    expect(round).toMatchObject({ answer: "round", reason: { types: ["store_door"] } });
    expect(names(round.affected)).toEqual(["door_s"]);
    expect(names(round.unaffected)).toEqual(["door_a", "door_b"]);
    expectSameAsWhole(round, flat, withFile(flat, DOORS, text));
    // Nothing broke, so there is nothing for a repair to mend.
    expect(host.repair(round, "local", localRepair)).toMatchObject({
      answer: "refused",
      reasons: [{ code: "nothing-to-mend" }],
    });
  }, 30_000);

  it("chooses once for one change, however often it is delivered", () => {
    const host = open();
    const event = eventFor("heavier-frame", flat, DOORS, HEAVIER, TOOL);
    const round: Round = host.handle(event);
    expect(host.repair(round, "local", localRepair)).toMatchObject({ answer: "next-draft" });
    const { chosen } = round;
    for (const again of [event, { ...event, id: "heavier-frame-again" }]) {
      const second: Round = host.handle(again);
      expect(second).toMatchObject({
        answer: "no-task",
        reason: { code: "already-applied", round: "heavier-frame", chosen },
      });
      expect(host.repair(second, "local", localRepair)).toMatchObject({
        answer: "refused",
        reasons: [{ code: "no-round" }],
      });
    }
    expect(host.repair(round, "local", localRepair)).toMatchObject({
      answer: "try-only",
      reasons: [{ code: "already-chosen" }],
    });
    expect(round.chosen).toBe(chosen);
    expect(host.rounds.filter((r: Round) => r.chosen)).toHaveLength(1);
    // The same id for another change is refused, not taken for the first.
    const other = eventFor("heavier-frame", host.state(), DOORS, flat.files[DOORS]!, TOOL);
    expect(host.handle(other)).toMatchObject({ answer: "refused", reason: { code: "event-id-reused" } });
    expect(host.state().files[DOORS]).toBe(HEAVIER);
  }, 30_000);

  it("ends a change that keeps coming back: the third time round is the first again", () => {
    const { compare, calls } = counted();
    const host = open(flat, { compare });
    const first: Round = host.handle(eventFor("on", flat, DOORS, HEAVIER, TOOL));
    host.repair(first, "local", localRepair);
    const back: Round = host.handle(eventFor("off", host.state(), DOORS, flat.files[DOORS]!, TOOL));
    expect(back).toMatchObject({ answer: "round", broke: [], healed: [{ code: "W_PATH_TOO_NARROW" }], fresh: [] });
    // The first round is about a plan nobody holds any more: it takes no repair, and so chooses nothing.
    const late = open(flat);
    const old: Round = late.handle(eventFor("on", flat, DOORS, HEAVIER, TOOL));
    late.handle(eventFor("off", late.state(), DOORS, flat.files[DOORS]!, TOOL));
    expect(late.repair(old, "local", localRepair)).toMatchObject({
      answer: "refused",
      reasons: [{ code: "superseded" }],
    });
    expect(old.chosen).toBeUndefined();
    expectSameAsWhole(back, withFile(flat, DOORS, HEAVIER), flat);
    const asked = calls();
    const third: Round = host.handle(eventFor("on-again", host.state(), DOORS, HEAVIER, TOOL));
    expect(third).toMatchObject({
      answer: "no-task",
      reason: { code: "already-handled", round: "on", chosen: first.chosen },
    });
    expect(calls()).toBe(asked);
    expect(host.state().files[DOORS]).toBe(HEAVIER);
    expect(host.rounds.filter((r: Round) => r.chosen)).toEqual([first]);
    // Not the same step once another file differs: it is judged afresh.
    host.handle(eventFor("off-2", host.state(), DOORS, flat.files[DOORS]!, TOOL));
    host.handle(eventFor("notes", host.state(), NOTES, `${flat.files[NOTES]}# a note\n`, TOOL));
    expect(host.handle(eventFor("on-3", host.state(), DOORS, HEAVIER, TOOL))).toMatchObject({ answer: "round" });
  }, 30_000);
});

suite("where the host stops, and where it goes over the whole plan", () => {
  it("stops on the compiler's word when the library imports the plan, or a type places itself", () => {
    const host = open();
    const loop = swap(flat.files[DOORS]!, "units mm", `units mm\n  import "../${ENTRY}": *`);
    const round: Round = host.handle(eventFor("loop", flat, DOORS, loop, TOOL));
    expect(round).toMatchObject({ answer: "stopped", reason: { code: "cannot-resolve", side: "after" } });
    expect(round.reason.codes).toContain("E_IMPORT_CYCLE");
    const itself = swap(
      flat.files[DOORS]!,
      "door id=leaf at (0, 0) width w",
      "place room_door(w) as inner at (0, 0)\n    door id=leaf at (0, 0) width w",
    );
    const deep: Round = host.handle(eventFor("itself", flat, DOORS, itself, TOOL));
    expect(deep).toMatchObject({ answer: "stopped" });
    expect(deep.reason.codes).toContain("E_RECURSION");
    // The host keeps the last library that resolved, and a stopped round takes no repair.
    expect(host.state()).toEqual(flat);
    expect(host.repair(round, "local", localRepair)).toMatchObject({
      answer: "refused",
      reasons: [{ code: "no-round" }],
    });
  }, 30_000);

  it("names a door placed inside another type, and one imported under another name", () => {
    // `framed` places `room_door`, the plan's own `pair` places `framed`, and bedroom A's door is an `rd`.
    const doors = swap(
      flat.files[DOORS]!,
      "  component store_door",
      "  component framed(w) {\n    place room_door(w) as in at (0, 0)\n  }\n  component store_door",
    );
    let entry = swap(
      flat.files[ENTRY]!,
      "room_door, store_door",
      "room_door, room_door as rd, store_door, framed as cased",
    );
    entry = swap(entry, "place room_door(800)", "place rd(800)");
    entry = swap(entry, "place room_door(900) as door_b at (3600,1400)", "place pair() as door_b at (3600,1400)");
    entry = swap(
      entry,
      "  wall exterior",
      "  component pair() {\n    place cased(900) as one at (0, 0)\n  }\n  wall exterior",
    );
    const nested: Flat = { entry: ENTRY, files: { ...flat.files, [ENTRY]: entry, [DOORS]: doors } };
    const next = heavierFrame(doors);
    const round: Round = open(nested).handle(eventFor("nested", nested, DOORS, next, TOOL));
    expect(round).toMatchObject({ answer: "round", reason: { types: ["room_door", "rd"] } });
    expect(round.affected.map((u) => [u.instance, u.component, u.rows.map((r) => r.id)])).toEqual([
      ["door_a", "rd", ["door_a.leaf", "partition_2", "wall partition_2"]],
      ["door_b.one.in", "room_door", ["door_b.one.in.leaf", "partition_2", "wall partition_2"]],
    ]);
    // The set a changed door stands in is not called untouched.
    expect(names(round.unaffected)).toEqual(["door_s"]);
    expectSameAsWhole(round, nested, withFile(nested, DOORS, next));
  }, 30_000);

  const FRAME = swap(
    swap(flat.files[DOORS]!, "units mm", "units mm\n  let FRAME = 0"),
    "width w wall",
    "width (w - FRAME) wall",
  );
  const framed = withFile(flat, DOORS, FRAME);
  const lighter = swap(FRAME, "let FRAME = 0", "let FRAME = 100");
  const undecided = (...args: Parameters<typeof impact>) => ({
    ...impact(...args),
    id_deltas: [{ status: "undecided", level: null, before: "door_1", candidates: ["door_1"] }],
  });
  const cases: [string, Flat, () => { text: string; from?: Flat; more?: object }][] = [
    // No type's own text changed, and both doors did.
    ["outside-the-changed-types", framed, () => ({ text: lighter })],
    // The event was written against another library than the host holds.
    ["base-differs", flat, () => ({ text: HEAVIER, from: framed })],
    // The library reads a file it did not read before.
    ["imports-differ", flat, () => ({ text: swap(HEAVIER, "units mm", 'units mm\n  import "notes.arch": note') })],
    // The comparison could not say which automatic id became which.
    ["unattributed", flat, () => ({ text: HEAVIER, more: { compare: undecided } })],
    [
      "ids-not-compared",
      flat,
      () => ({
        text: HEAVIER,
        more: { compare: (...a: Parameters<typeof impact>) => ({ ...impact(...a), id_deltas: "later" }) },
      }),
    ],
  ];
  it.each(cases)(
    "goes over the whole plan when the doors cannot be named: %s",
    (code, base, make) => {
      const { text, from = base, more } = make();
      const host = open(base, more);
      const round: Round = host.handle(eventFor("e", from, DOORS, text, TOOL));
      expect(round).toMatchObject({ answer: "full-check", reason: { code } });
      expect(round.doubt.map((d) => d.code)).toEqual([code]);
      // Every door is to be gone over, none is called untouched, and the lists are the whole plan's.
      expect(names(round.recheck)).toEqual(["door_a", "door_b", "door_s"]);
      expect(round.unaffected).toEqual([]);
      expect(round.affected).toBeUndefined();
      const whole = expectSameAsWhole(round, base, withFile(base, DOORS, text));
      expect(whole.changed).toEqual([
        "null door_a.leaf",
        "null door_b.leaf",
        "null partition_2",
        "null wall partition_2",
      ]);
      expect(whole.broke).toHaveLength(1);
      expect(host.repair(round, "local", localRepair)).toMatchObject({
        answer: "refused",
        reasons: [{ code: "doors-not-named" }],
      });
      expect(host.state().files[DOORS]).toBe(text);
    },
    30_000,
  );

  it("takes a wall for the doors' own only when their openings are all that changed in it", () => {
    // The partition both bedroom doors stand in is placed from the library too, by a type that does not change.
    const doors = swap(
      flat.files[DOORS]!,
      "  component store_door",
      "  component long_wall() {\n    wall id=w partition thickness 100 { (0,0) (9000,0) }\n  }\n  component store_door",
    );
    const entry = swap(
      swap(flat.files[ENTRY]!, "room_door, store_door", "room_door, store_door, long_wall"),
      "wall partition thickness 100 { (0,1400) (9000,1400) }",
      "place long_wall() as long at (0,1400)",
    );
    const placed = withFile(withFile(flat, DOORS, doors), ENTRY, entry);
    const heavier = heavierFrame(doors);
    const only: Round = open(placed).handle(eventFor("e", placed, DOORS, heavier, TOOL));
    expect(only).toMatchObject({ answer: "round", reason: { types: ["room_door"] } });
    expect(only.affected.map((u) => u.rows.map((r) => r.id))).toEqual([
      ["door_a.leaf", "long.w", "wall long.w"],
      ["door_b.leaf", "long.w", "wall long.w"],
    ]);
    // The set whose wall was cut is neither made from the changed type nor as it was.
    expect(names(only.unaffected)).toEqual(["door_s"]);
    expectSameAsWhole(only, placed, withFile(placed, DOORS, heavier));

    // The same wall, thicker by a word of the library's as well: that is no door's doing.
    const named = swap(
      swap(doors, "units mm", "units mm\n  let T = 100"),
      "thickness 100 { (0,0)",
      "thickness T { (0,0)",
    );
    const base = withFile(placed, DOORS, named);
    const both = swap(heavierFrame(named), "let T = 100", "let T = 150");
    const round: Round = open(base).handle(eventFor("e", base, DOORS, both, TOOL));
    expect(round).toMatchObject({ answer: "full-check", reason: { code: "outside-the-changed-types" } });
    const stray = (round.doubt[0] as unknown as { rows: Row[] }).rows.map((r) => r.id);
    expect(stray).toEqual(expect.arrayContaining(["long.w", "wall long.w"]));
    // The whole plan worked out again names the rooms too, for their floor. The host lists those on their own.
    const whole = recomputed(base, withFile(base, DOORS, both));
    const floors = round.netAreas.map((r) => `${r.level} ${r.id}`);
    expect(floors.sort()).toEqual(["null bed_a", "null bed_b", "null hall", "null store"]);
    expect([...rows(round), ...floors]).toEqual(expect.arrayContaining(whole.changed));
    expect(said(round.fresh)).toEqual(whole.broke);
    expect(said(round.gone)).toEqual(whole.healed);
  }, 30_000);

  it("answers unknown when the comparison did not finish, and opens no round", () => {
    for (const compare of [
      () => ({ ok: false }),
      () => {
        throw new Error("stopped");
      },
      () => ({ ok: true }),
    ]) {
      const host = open(flat, { compare });
      const round: Round = host.handle(eventFor("e", flat, DOORS, HEAVIER, TOOL));
      expect(round).toMatchObject({ answer: "unknown", reason: { code: "not-compared" } });
      expect(host.state()).toEqual(flat);
    }
  }, 30_000);

  it("refuses an event it cannot take at its word", () => {
    const host = open();
    const event = eventFor("e", flat, DOORS, HEAVIER, TOOL);
    const answers = (changed: object) => host.handle({ ...event, ...changed });
    expect(answers({ tool: "1.0.0" })).toMatchObject({ answer: "refused", reason: { code: "wrong-tool" } });
    expect(answers({ text: `${HEAVIER} ` })).toMatchObject({ answer: "refused", reason: { code: "text-differs" } });
    expect(answers({ permit: { write: true } })).toMatchObject({
      answer: "refused",
      reason: { code: "unexpected-field" },
    });
    expect(answers({ to: undefined })).toMatchObject({ answer: "unknown", reason: { code: "missing", field: "to" } });
    expect(host.handle(null)).toMatchObject({ answer: "unknown", reason: { code: "unreadable" } });
    // A file the host has never held, under a name every object has: nothing thrown. Written against an
    // empty file it is a new file nobody reads; written against a text, the host cannot say what it was.
    for (const file of ["constructor", "__proto__", "toString"]) {
      const strange = eventFor(
        `strange-${file}`,
        { files: {} as Record<string, string> },
        file,
        'plan "x" {\n}\n',
        TOOL,
      );
      expect(open().handle(strange)).toMatchObject({ answer: "no-task", reason: { code: "not-read" } });
      expect(open().handle({ ...strange, from: "0" })).toMatchObject({
        answer: "unknown",
        reason: { code: "file-not-held" },
      });
    }
    // The library under a name the host does not hold: never "no task".
    expect(answers({ id: "moved", file: "lib/door-types.arch" })).toMatchObject({
      answer: "unknown",
      reason: { code: "file-not-held" },
    });
    expect(answers({ id: "case", file: "lib/Doors.arch" })).toMatchObject({
      answer: "refused",
      reason: { code: "path-differs-in-case", held: DOORS },
    });
    // The same file under another spelling is refused, not taken for a file nobody reads.
    for (const file of [`./${DOORS}`, `lib/../${DOORS}`, `/${DOORS}`, "lib//doors.arch", "lib\\doors.arch"])
      expect(answers({ id: file, file })).toMatchObject({ answer: "refused", reason: { code: "path-not-plain" } });
    // None of the deliveries above was taken, so none holds the id: the true one opens its round.
    expect(host.handle(event)).toMatchObject({ answer: "round" });
    expect(host.handle({ ...event, text: flat.files[DOORS], to: event.from, from: event.to })).toMatchObject({
      answer: "refused",
      reason: { code: "event-id-reused" },
    });
    const own = eventFor("own", host.state(), ENTRY, `${flat.files[ENTRY]}\n`, TOOL);
    expect(host.handle(own)).toMatchObject({ answer: "refused", reason: { code: "not-a-dependency" } });
    expect(host.state()).toEqual(withFile(flat, DOORS, HEAVIER));
    expect(host.rounds.every((r: Round) => r.repairs.length === 0)).toBe(true);
  }, 30_000);
});

suite("what a round counts, and which round a delivery belongs to", () => {
  const body = flat.files[ENTRY]!.split("\n").slice(3, -2).join("\n");
  const storeys = `plan "Two storeys" {\n  units mm\n  import "${DOORS}": room_door, store_door\n  level 1 "Ground" height 2800 {\n${body}\n  }\n  level 2 "First" height 2800 {\n${body}\n  }\n}\n`;
  const two: Flat = { entry: ENTRY, files: { ...flat.files, [ENTRY]: storeys } };

  it("does not take one storey mended for two", () => {
    const host = open(two, { protect: [], allow: { local: { kind: "instance", level: 1, instance: "door_a" } } });
    const round: Round = host.handle(eventFor("e", two, DOORS, HEAVIER, TOOL));
    // The same words at a room of the same id, once a storey.
    expect(round.fresh.map((f) => [f.level, f.code])).toEqual([
      [1, "W_PATH_TOO_NARROW"],
      [2, "W_PATH_TOO_NARROW"],
    ]);
    expect(round.broke.map((f) => [f.level, f.object])).toEqual([
      [1, "bed_a"],
      [2, "bed_a"],
    ]);
    const ground = storeys.indexOf("room_door(800)");
    expect(storeys.indexOf("room_door(800)", ground + 1)).toBeGreaterThan(ground);
    const old = storeys.slice(ground, storeys.indexOf('level 2 "First"'));
    const result = host.repair(round, "local", [
      { file: ENTRY, old, new: old.replace("room_door(800)", "room_door(900)") },
    ]);
    expect(result).toMatchObject({ answer: "try-only", reasons: [{ code: "not-mended" }] });
    expect(result.left).toMatchObject([{ level: 2, code: "W_PATH_TOO_NARROW" }]);
    expect(round.chosen).toBeUndefined();
  }, 30_000);

  it("lists a keep the change broke", () => {
    const entry = swap(
      flat.files[ENTRY]!,
      "  place room_door(800)",
      "  keep equal width door_a.leaf door_s.leaf\n  place room_door(800)",
    );
    const kept = withFile(flat, ENTRY, entry);
    const round: Round = open(kept).handle(eventFor("e", kept, DOORS, HEAVIER, TOOL));
    expect(round.answer).toBe("round");
    expect(round.broke).toContainEqual({
      level: null,
      code: "keep",
      object: null,
      message: "equal width door_a.leaf door_s.leaf",
    });
    expect(round.fresh.map((f) => f.code).sort()).toEqual(["W_KEEP_VIOLATED", "W_PATH_TOO_NARROW"]);
    expectSameAsWhole(round, kept, withFile(kept, DOORS, HEAVIER));
  }, 30_000);

  it("lists a finding that was there and reads worse now, and lets a repair take it away", () => {
    // The frame is heavy already: bedroom A's walk is 640 mm before the event and 590 mm after.
    const narrow = withFile(flat, DOORS, HEAVIER);
    const worse = swap(HEAVIER, "width (w - 100) wall", "width (w - 150) wall");
    const host = open(narrow, { protect: [] });
    const round: Round = host.handle(eventFor("e", narrow, DOORS, worse, TOOL));
    // `impact()` pairs it with the one before and counts it unchanged.
    expect(round.broke.some((f) => f.object === "bed_a")).toBe(false);
    expect(round.fresh.filter((f) => f.message.includes('"Bedroom A"')).map((f) => f.code)).toEqual([
      "W_PATH_TOO_NARROW",
    ]);
    expect(round.gone.map((f) => f.code)).toEqual(["W_PATH_TOO_NARROW"]);
    expectSameAsWhole(round, narrow, withFile(narrow, DOORS, worse));
    expect(present(round)).toContain("stood before and reads differently now: W_PATH_TOO_NARROW");
    // Ordering one door wider leaves the other findings of the event: a trial.
    expect(host.repair(round, "local", localRepair)).toMatchObject({
      answer: "try-only",
      reasons: [{ code: "not-mended" }],
    });
    const lighter = [{ file: DOORS, old: "width (w - 150) wall", new: "width w wall" }];
    expect(host.repair(round, "shared", lighter)).toMatchObject({ answer: "next-draft", left: [], added: [] });
  }, 30_000);

  it("lets a repair mend what stood before the event, where the event added nothing", () => {
    const narrow = withFile(flat, DOORS, HEAVIER);
    const host = open(narrow, { protect: [] });
    // The store door changes; bedroom A's narrow walk was there and is still there.
    const text = swap(
      HEAVIER,
      "width 800 wall partition hinge left swing out",
      "width 850 wall partition hinge left swing out",
    );
    const round: Round = host.handle(eventFor("store", narrow, DOORS, text, TOOL));
    expect(round).toMatchObject({
      answer: "round",
      fresh: [],
      broke: [],
      still: [{ level: null, code: "W_PATH_TOO_NARROW" }],
    });
    expect(present(round)).toContain("still there: W_PATH_TOO_NARROW");
    // A repair that takes nothing away is a trial; one that mends the old finding is the draft.
    const moved = [{ file: ENTRY, old: "as door_a at (1900,1400)", new: "as door_a at (1500,1400)" }];
    expect(host.repair(round, "local", moved)).toMatchObject({
      answer: "try-only",
      reasons: [{ code: "mends-nothing" }],
    });
    expect(host.repair(round, "local", localRepair)).toMatchObject({ answer: "next-draft" });
  }, 30_000);

  it("ties a second delivery to the round that made that very step, while its files stand", () => {
    const host = open();
    const event = eventFor("a", flat, DOORS, HEAVIER, TOOL);
    const round: Round = host.handle(event);
    host.repair(round, "local", localRepair);
    // Another file moves on. The plan does not read it, so the round's draft still stands.
    host.handle(eventFor("n", host.state(), NOTES, `${flat.files[NOTES]}# a note\n`, TOOL));
    expect(host.handle(event)).toMatchObject({ reason: { code: "already-applied", round: "a", chosen: round.chosen } });
    // The same text reached from another text is not that round's step.
    const base = withFile(flat, DOORS, `${flat.files[DOORS]}# another base\n`);
    expect(host.handle(eventFor("b", base, DOORS, HEAVIER, TOOL))).toMatchObject({
      reason: { code: "already-applied", round: null, chosen: null },
    });
    // A file the round read has changed since: the round is named, its draft is not handed on.
    const entry = swap(
      flat.files[ENTRY]!,
      "room_door, store_door\n",
      `room_door, store_door\n  import "${NOTES}": note\n`,
    );
    const both = withFile(flat, ENTRY, entry);
    const read = open(both);
    const again = eventFor("a", both, DOORS, HEAVIER, TOOL);
    const first: Round = read.handle(again);
    expect(read.repair(first, "local", localRepair)).toMatchObject({ answer: "next-draft" });
    read.handle(eventFor("n", read.state(), NOTES, `${flat.files[NOTES]}# a note\n`, TOOL));
    expect(read.handle(again)).toMatchObject({
      reason: { code: "already-applied", round: "a", chosen: null, since: "its files have changed" },
    });
    expect(read.repair(first, "local", localRepair)).toMatchObject({
      answer: "refused",
      reasons: [{ code: "superseded" }],
    });
  }, 30_000);
});

suite("events that move nothing drawn", () => {
  it("keeps an open round open over a comment and an unread file, and says what is not mended yet", () => {
    const host = open(flat, { protect: [] });
    const round: Round = host.handle(eventFor("a", flat, DOORS, HEAVIER, TOOL));
    const comment = host.handle(eventFor("c", host.state(), DOORS, `${HEAVIER}# checked\n`, TOOL));
    expect(comment).toMatchObject({ answer: "no-task", reason: { code: "resolves-the-same" } });
    expect(comment.carried).toMatchObject([{ round: "a", fresh: [{ code: "W_PATH_TOO_NARROW" }], still: [] }]);
    expect(present(comment)).toContain("round a is still open; not mended: W_PATH_TOO_NARROW");
    host.handle(eventFor("n", host.state(), NOTES, `${flat.files[NOTES]}# a note\n`, TOOL));
    // The repair is tried on the files the host holds now, comment and note included.
    const result = host.repair(round, "local", localRepair);
    expect(result.answer).toBe("next-draft");
    expect(result.candidate.files[DOORS]).toBe(`${HEAVIER}# checked\n`);
    expect(result.candidate.files[NOTES]).toBe(`${flat.files[NOTES]}# a note\n`);
    // Chosen, the round is no longer carried.
    const again = host.handle(eventFor("c2", host.state(), DOORS, `${HEAVIER}# checked twice\n`, TOOL));
    expect(again.carried).toBeUndefined();
  }, 30_000);

  it("starts no task when two imports of the library change places", () => {
    const part = (name: string) =>
      `plan "${name}" {\n  units mm\n  component ${name}_one() { furniture desk at (0,0) size 100x100 }\n}\n`;
    const two = 'import "a.arch": a_one\n  import "b.arch": b_one';
    const lib = swap(flat.files[DOORS]!, "units mm", `units mm\n  ${two}`);
    const base: Flat = {
      entry: ENTRY,
      files: { ...flat.files, [DOORS]: lib, "lib/a.arch": part("a"), "lib/b.arch": part("b") },
    };
    const turned = swap(lib, two, 'import "b.arch": b_one\n  import "a.arch": a_one');
    const round: Round = open(base).handle(eventFor("swap", base, DOORS, turned, TOOL));
    expect(round).toMatchObject({ answer: "no-task", reason: { code: "resolves-the-same" } });
    expectSameAsWhole({ ...round, changed: [], fresh: [], gone: [] }, base, withFile(base, DOORS, turned));
  }, 30_000);

  it("goes over the whole plan when only the compiler's own word changed", () => {
    // Nothing drawn moves; the compiler warns of the library's reassignment.
    const text = swap(flat.files[DOORS]!, "units mm", "units mm\n  let spare = 1\n  spare = 2");
    const round: Round = open().handle(eventFor("warn", flat, DOORS, text, TOOL));
    expect(round).toMatchObject({ answer: "full-check", reason: { code: "findings-differ" }, changed: [] });
    expect(round.fresh.map((f) => f.code)).toEqual(["W_REASSIGN_DEPRECATED"]);
    expectSameAsWhole(round, flat, withFile(flat, DOORS, text));
  }, 30_000);

  it("takes a path as the host writes it, and gives out lists of the caller's own", () => {
    const UP = `../${DOORS}`;
    const up: Flat = {
      entry: "plans/flat.arch",
      files: { "plans/flat.arch": swap(flat.files[ENTRY]!, `"${DOORS}"`, `"${UP}"`), [UP]: flat.files[DOORS]! },
    };
    const host = openRounds(up, { tool: TOOL, allow: copies, protect: [], choose: true });
    const round: Round = host.handle(eventFor("up", up, UP, HEAVIER, TOOL));
    expect(round.reason.code).not.toBe("path-not-plain");
    // The list of rounds is a copy: emptying it takes no round from the host.
    host.rounds.length = 0;
    expect(host.rounds).toHaveLength(1);
    const flatHost = open(flat, { protect: [] });
    const first: Round = flatHost.handle(eventFor("a", flat, DOORS, HEAVIER, TOOL));
    flatHost.repair(first, "local", localRepair);
    const twice = flatHost.handle(eventFor("a", flat, DOORS, HEAVIER, TOOL));
    twice.reason.chosen.files = "overwritten";
    expect(first.chosen?.files).not.toBe("overwritten");
    // Said for a person: which round a repeated delivery belongs to, which keep broke, and on one line each.
    expect(present(twice).split("\n")[0]).toBe("a: no-task (already-applied, round a)");
    const forged = { ...first, event: "x\nheavier-frame: no-task (no-change)" };
    expect(present(forged).split("\n")[0]).toBe("x heavier-frame: no-task (no-change): round (types-changed)");
    const entry = swap(
      flat.files[ENTRY]!,
      "  place room_door(800)",
      "  keep equal width door_a.leaf door_s.leaf\n  place room_door(800)",
    );
    const kept = withFile(flat, ENTRY, entry);
    expect(present(open(kept).handle(eventFor("k", kept, DOORS, HEAVIER, TOOL)))).toContain(
      "keep equal width door_a.leaf door_s.leaf",
    );
  }, 30_000);
});

suite("two storeys, and doors turned and mirrored", () => {
  it("names each storey's doors apart, a mirrored and a turned one among them", () => {
    const body = flat.files[ENTRY]!.split("\n").slice(3, -2).join("\n");
    const upper = body
      .replace(
        "place room_door(800) as door_a at (1900,1400)",
        "place room_door(800) as door_a at (2700,1400) mirror x",
      )
      .replace("place room_door(900) as door_b at (3600,1400)", "place store_door() as door_b at (3600,1400)");
    const entry = `plan "Two storeys" {\n  units mm\n  import "${DOORS}": room_door, store_door\n  level 1 "Ground" height 2800 {\n${body}\n  }\n  level 2 "First" height 2800 {\n${upper}\n  }\n}\n`;
    const two: Flat = { entry: ENTRY, files: { ...flat.files, [ENTRY]: entry } };
    const round: Round = open(two).handle(eventFor("e", two, DOORS, HEAVIER, TOOL));
    expect(round).toMatchObject({ answer: "round" });
    expect(round.affected.map((u) => `${u.level} ${u.instance}`)).toEqual(["1 door_a", "1 door_b", "2 door_a"]);
    expect(round.unaffected.map((u) => `${u.level} ${u.instance}`)).toEqual(["1 door_s", "2 door_b", "2 door_s"]);
    const whole = expectSameAsWhole(round, two, withFile(two, DOORS, HEAVIER));
    expect(whole.changed).toEqual([
      "1 door_a.leaf",
      "1 door_b.leaf",
      "1 partition_2",
      "1 wall partition_2",
      "2 door_a.leaf",
      "2 partition_2",
      "2 wall partition_2",
    ]);
  }, 30_000);
});

suite("the command", () => {
  const SOURCE = readFileSync(fileURLToPath(new URL("../tools/editor-host/dependency.mjs", import.meta.url)), "utf8");

  it("starts no timer, server or report, and prints what the README shows", () => {
    expect(SOURCE).not.toMatch(
      /setTimeout|setInterval|setImmediate|node:(http|https|net|dgram|worker_threads|child_process|fs)|fetch\(|WebSocket|sendBeacon/,
    );
    vi.useFakeTimers();
    try {
      const host = open();
      const round: Round = host.handle(eventFor("heavier-frame", flat, DOORS, HEAVIER, TOOL));
      host.repair(round, "shared", sharedRepair, { copy: "local", edits: localRepair });
      host.repair(round, "local", localRepair);
      expect(vi.getTimerCount()).toBe(0);
      expect(present(round)).toBe(
        [
          "heavier-frame: round (types-changed)",
          "  door_a  made from room_door; changed door_a.leaf, partition_2, wall partition_2; new: nothing",
          "  door_b  made from room_door; changed door_b.leaf, partition_2, wall partition_2; new: nothing",
          "  new, at something that did not change: W_PATH_TOO_NARROW at bed_a",
          "  as it was  door_s",
          "  repair on the shared copy: refused (lock-changed)",
          "  repair on the local copy: next-draft",
        ].join("\n"),
      );
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);
});

suite("a changed type that takes floor from the room around it", () => {
  const library = (fixed: number) => `plan "Parts" {
  component screen(t) {
    wall id=w partition thickness t { (0,0) (0,2000) }
  }
  component fixed() {
    wall id=w partition thickness ${fixed} { (0,0) (0,2000) }
  }
}
`;
  const plan = `plan "Hall" {
  import "parts.arch": screen, fixed
  room id=hall at (0,0) size 6000x4000
  place screen(100) as one at (2000,1000)
  place fixed() as two at (4000,1000)
}
`;
  it("names the room beside the round, whose doors stay named", () => {
    const base: Flat = { entry: "hall.arch", files: { "hall.arch": plan, "parts.arch": library(100) } };
    const round = open(base).handle(eventFor("thicker", base, "parts.arch", library(200), TOOL));
    expect(round).toMatchObject({ answer: "round", affected: [{ instance: "two" }] });
    // By hand: 100 mm more wall over 2000 mm.
    expect(round.netAreas).toEqual([
      { level: null, id: "hall", name: "hall", net_area_m2: { before: 23.6, after: 23.4, delta: -0.2 } },
    ]);
    expect(present(round)).toContain("net area changed, outline the same: hall (23.6 → 23.4 m²)");
  });

  it("says nothing of it when no net area changed", () => {
    const round = open().handle(eventFor("heavier", flat, DOORS, HEAVIER, TOOL));
    expect(round.netAreas).toEqual([]);
    expect(present(round)).not.toContain("net area");
  });
});
