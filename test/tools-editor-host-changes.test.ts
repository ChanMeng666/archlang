/**
 * The editor-host example's list of what an edit does to the diagnostics (`tools/editor-host/changes.mjs`,
 * card RM9.215; design `agent-design.md#editor-host`), shown before a confirm: new, fixed, how many
 * unchanged, and what each draft's check left unchecked, from `impact()`'s own `diagnostics` and
 * each draft's `lintWithCoverage()`. Held here: a warning that leaves Bedroom B and reaches
 * Bedroom A lists one new and one fixed, each with its draft and room, though both drafts hold the
 * same codes the same number of times; a comment-only edit and a kept warning list only a count;
 * a check that was skipped or cut short, rules that differ and a draft that does not resolve each
 * get their own note, keep both raw results and list nothing as new or fixed, and the edit is not
 * confirmed on an empty list; a check cut short by a real budget (and by any skip that is not a
 * plan skip), a check with no coverage, and two drafts whose coverage differs are refused the same
 * way; a warning on one of two copies made by one statement (rooms or walls), or filed twice at
 * one span on the upper storey of a stair shaft, cannot be paired and is not netted out; a
 * diagnostic with no span is listed with no object; a broken keep is listed apart; the document
 * changed after the preview is not written; and a revert lists the reverse.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, impact, lint, lintWithCoverage } from "../src/index.js";
import { LIMITS_ENTRIES } from "../src/error-catalog/limits.js";
import { SKIP_WHY } from "../src/lint/coverage.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import {
  LIMIT_CODES,
  NOTES,
  PLAN_SKIPS,
  RANGE_CODES,
  UNPAIRABLE_CAUSES,
  diagnosticList,
  presentDiagnostics,
  // @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
} from "../tools/editor-host/changes.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { REASONS, main, openEditor, previewEdit } from "../tools/editor-host/edit.mjs";

type Item = { draft: string; object: string | null; code: string; severity: string; level: number | null };
type Note = {
  kind: string;
  cause?: string;
  draft?: string | null;
  code?: string;
  ids?: string[];
  family?: string;
};
type Raw = { compile: { code?: string }[]; check: { ran: boolean; diagnostics: { code?: string }[] | null } };
type List = {
  compared: boolean;
  new: Item[] | null;
  fixed: Item[] | null;
  unchanged: { count: number } | null;
  keeps: { status: string; draft: string; keep: string; grade: unknown; changed: string[] }[] | null;
  unchecked: { original: unknown; candidate: unknown };
  notes: Note[];
  raw: { original: Raw; candidate: Raw };
};
type Preview = {
  candidate: string | null;
  diagnostics: List | null;
  blocked: { reason: string }[];
  confirmable: boolean;
};

const dir = new URL("../tools/editor-host/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const twoBedrooms = read("example/changes/two-bedrooms.arch");
const row = read("example/changes/row.arch");
const shaft = read("example/changes/shaft.arch");
const partitions = read("example/changes/partitions.arch");
const independent = read("example/doors/independent.arch");
const MOVE = { name: "win_x", value: "6500", target: "w1" };
const DOOR = { name: "front_w", value: "1000", target: "d_front", protect: ["d_inner"] };
const set = (src: string, name: string, value: string): string =>
  src.replace(new RegExp(`let ${name} = \\d+`), `let ${name} = ${value}`);
const kinds = (l: List): string[] => l.notes.map((n) => n.kind);
const codeCounts = (src: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const d of lint(src)) out[d.code!] = (out[d.code!] ?? 0) + 1;
  return out;
};

function storeOf(text: string) {
  const store = {
    text,
    writes: 0,
    read: () => store.text,
    write: (t: string) => {
      store.writes++;
      store.text = t;
    },
  };
  return store;
}

suite("a warning that moves from one room to another", () => {
  it("keeps both raw channels without reporting a spurious same-span conflict", () => {
    const src = independent.replace(
      "on hall.bottom at center width front_w swing into hall",
      "at (1500,3000) width front_w wall nosuch",
    );
    const list: List = diagnosticList(src, src);
    const code = "W_DOOR_OFF_WALL";
    expect(list.raw.original.compile.map((d) => d.code)).toEqual([code]);
    expect(list.raw.original.check.diagnostics!.map((d) => d.code)).toContain(code);
    expect(list.notes).toEqual([]);
    expect(list.compared).toBe(true);
    expect(list.unchanged!.count).toBe(2); // One door and W_NO_ENTRANCE.
  });

  it("lists one new and one fixed, though the codes and their counts are the same", () => {
    const p: Preview = previewEdit(twoBedrooms, MOVE);
    const after = p.candidate!;
    // The same codes, the same number of times: a count by code sees no change.
    expect(codeCounts(after)).toEqual(codeCounts(twoBedrooms));
    const l = p.diagnostics!;
    expect(l.compared).toBe(true);
    expect(l.new).toEqual([
      {
        draft: "candidate",
        object: "bed_a",
        code: "W_BEDROOM_NO_WINDOW",
        severity: "warning",
        level: null,
        channel: "lint",
      },
    ]);
    expect(l.fixed).toEqual([
      {
        draft: "original",
        object: "bed_b",
        code: "W_BEDROOM_NO_WINDOW",
        severity: "warning",
        level: null,
        channel: "lint",
      },
    ]);
    expect(l.unchanged).toEqual({ count: 1 });
    // The list is impact()'s own delta, not a second comparison.
    const r = impact(twoBedrooms, after);
    expect(l.new!.map((i) => [i.object, i.code])).toEqual(r.diagnostics.broke.map((d) => [d.element, d.code]));
    expect(l.fixed!.map((i) => [i.object, i.code])).toEqual(r.diagnostics.healed.map((d) => [d.element, d.code]));
    // Each entry goes back to its draft: the room is that draft's, and that draft returned the code.
    for (const i of [...l.new!, ...l.fixed!]) {
      const src = i.draft === "candidate" ? after : twoBedrooms;
      expect(describe(src).rooms.map((x) => x.id)).toContain(i.object);
      expect(l.raw[i.draft as "original" | "candidate"].check.diagnostics!.map((d) => d.code)).toContain(i.code);
    }
    // And it is not confirmed: the new warning blocks it, the backstop by code counts does not.
    expect(p.confirmable).toBe(false);
    const reasons = p.blocked.map((b) => b.reason);
    expect(reasons).toContain("new-diagnostics");
    expect(reasons).not.toContain("new-findings");
  }, 60_000);

  it("the editor shows it before a confirm, and the command lists it with --list", () => {
    const lines: string[] = presentDiagnostics(previewEdit(twoBedrooms, MOVE).diagnostics);
    expect(lines.slice(0, 3)).toEqual([
      "new in the candidate: W_BEDROOM_NO_WINDOW at bed_a",
      "fixed, was in the original: W_BEDROOM_NO_WINDOW at bed_b",
      "unchanged: 1",
    ]);
    let out = "";
    const code = main(
      [
        "--list",
        "--set",
        "win_x=6500",
        "--target",
        "w1",
        "tools/editor-host/example/changes/two-bedrooms.arch",
        "tools/editor-host/example/changes/row.arch",
      ],
      (t: string) => {
        out += t;
      },
      () => {},
    );
    expect(out).toBe(read("example/changes/session.txt"));
    expect(code).toBe(1);
  }, 60_000);

  it("a revert lists the reverse", () => {
    const after = set(twoBedrooms, "win_x", "6500");
    const back: List = diagnosticList(after, twoBedrooms);
    expect(back.new!.map((i) => [i.draft, i.object])).toEqual([["candidate", "bed_b"]]);
    expect(back.fixed!.map((i) => [i.draft, i.object])).toEqual([["original", "bed_a"]]);
  }, 60_000);
});

suite("what stays lists only a count", () => {
  const kept = independent.replace('label "Room"', 'label "Bedroom"');

  it("a comment-only edit: every span moves, nothing is new or fixed", () => {
    const after = `# a note above the plan\n${kept}`;
    const l: List = diagnosticList(kept, after);
    expect(lint(after).map((d) => d.code)).toEqual(lint(kept).map((d) => d.code));
    expect(l.compared).toBe(true);
    expect(l.new).toEqual([]);
    expect(l.fixed).toEqual([]);
    expect(l.unchanged).toEqual({ count: lint(kept).length });
    expect(l.notes).toEqual([]);
  }, 60_000);

  it("an existing warning kept through a door-width edit: the count, and no codes", () => {
    expect(lint(kept).map((d) => d.code)).toEqual(["W_BEDROOM_NO_WINDOW"]);
    const store = storeOf(kept);
    const editor = openEditor(store);
    const p: Preview = editor.preview(DOOR);
    expect(p.blocked).toEqual([]);
    expect(p.diagnostics!.unchanged).toEqual({ count: 1 });
    expect(Object.keys(p.diagnostics!.unchanged!)).toEqual(["count"]);
    const lines: string[] = presentDiagnostics(p.diagnostics);
    expect(lines.filter((l) => l.includes("W_BEDROOM_NO_WINDOW"))).toEqual([]);
    expect(lines).toContain("unchanged: 1");
    // Undo: confirm, revert, and the reverse list is the same count.
    expect(editor.confirm()).toMatchObject({ written: true });
    const written = store.text;
    expect(editor.revert()).toEqual({ ok: true, written: true });
    expect(store.text).toBe(kept);
    expect(diagnosticList(written, store.text).unchanged).toEqual({ count: 1 });
  }, 60_000);
});

suite("when the list cannot be made, it says why, keeps both results, and lets nothing through", () => {
  /** The edit on `independent.arch` that is otherwise written, with these checks. */
  const withChecks = (checks: object): Preview => previewEdit(independent, DOOR, { checks });

  it("the control: the same edit, both checks run, is confirmable on its empty list", () => {
    const p = withChecks({});
    expect(p.diagnostics!.compared).toBe(true);
    expect(p.diagnostics!.new).toEqual([]);
    expect(p.confirmable).toBe(true);
  }, 60_000);

  it("a check that was skipped", () => {
    const p = withChecks({ candidate: null });
    const l = p.diagnostics!;
    expect(kinds(l)).toEqual(["check-skipped"]);
    expect([l.new, l.fixed, l.unchanged]).toEqual([null, null, null]);
    expect(l.raw.candidate.check).toMatchObject({ ran: false, diagnostics: null });
    expect(l.raw.original.check.ran).toBe(true);
    expect(p.blocked).toEqual([{ reason: "diagnostics-not-compared", notes: ["check-skipped"] }]);
  }, 60_000);

  it("a check cut short", () => {
    const stops = {
      rules: "default",
      run: () => {
        throw new Error("worker stopped");
      },
    };
    const p = withChecks({ candidate: stops });
    expect(p.diagnostics!.notes).toEqual([{ kind: "check-truncated", draft: "candidate", cause: "failed" }]);
    expect(p.diagnostics!.new).toBe(null);
    expect(p.confirmable).toBe(false);
    // In the editor too: nothing is written.
    const store = storeOf(independent);
    const editor = openEditor(store, { checks: { candidate: stops } });
    editor.preview(DOOR);
    expect(editor.confirm()).toMatchObject({ written: false, reason: "diagnostics-not-compared" });
    expect(store.writes).toBe(0);
  }, 60_000);

  it("a check cut short by a real budget: the drawing is too crowded to measure for collisions", async () => {
    // Several heavy compiles and lints in one test: let the worker's messages through first.
    await settleWorkerRpc();
    // `n` walls of `n` thicknesses (so `dims auto walls` letters `n` figures) and `n` chairs: past
    // MAX_ANNOTATION_WORK, the annotation family files `annotation-budget` and judges nothing.
    const n = 1001;
    const walls = Array.from(
      { length: n },
      (_, i) => `  wall partition thickness ${10 + i} { (${i * 3000},-20000) (${i * 3000 + 2000},-20000) }`,
    );
    const chairs = Array.from(
      { length: n },
      (_, i) => `  furniture chair at (${(i % 40) * 500},${Math.floor(i / 40) * 500}) size 400x400`,
    );
    const crowd = `plan "B" {\n  units mm\n  dims auto walls\n  room id=r at (0,0) size 20000x20000 label "Hall" uses hall\n${walls.join("\n")}\n${chairs.join("\n")}\n}\n`;
    const l: List = diagnosticList(crowd, `# a note\n${crowd}`);
    expect(l.compared).toBe(false);
    expect([l.new, l.fixed, l.unchanged]).toEqual([null, null, null]);
    for (const draft of ["original", "candidate"])
      expect(l.notes).toContainEqual({
        kind: "check-truncated",
        draft,
        cause: "annotation-budget",
        family: "annotation",
      });
    expect(l.notes.filter((n) => n.kind === "check-truncated")).toHaveLength(2);
    expect(l.raw.original.check.ran).toBe(true);
  }, 120_000);

  it("every skip that is not a plan skip counts as a check cut short, a reason added later among them", async () => {
    // One diagnosticList() per reason: let the worker's messages through first.
    await settleWorkerRpc();
    // PLAN_SKIPS names only reasons the package has; every other one, in the package's order, is a cut.
    const reasons = Object.keys(SKIP_WHY);
    for (const r of PLAN_SKIPS) expect(reasons).toContain(r);
    expect(reasons.filter((r) => !PLAN_SKIPS.includes(r))).toEqual([
      "arrival-no-floor",
      "block-stair",
      "unsupported-host-geometry",
      "curved-approach",
      "enclosure-budget",
      "unmeasured-floor",
      "hint-budget",
      "annotation-budget",
      "curved-window-host",
      "curved-wc-wall",
      "curved-landing-wall",
      "stair-budget",
      "wide-wc-pan",
      "outdoor-budget",
      "net-area-cap",
      "net-area-budget",
      "enclosure-pieces",
      "chain-line-budget",
      "no-roof-plane",
      "roof-junction",
      "curved-opening-host",
      "slope-budget",
      "curved-room-under-roof",
      "overlapping-roofs",
      "roof-line-budget",
      "stair-roof-unclear",
      "door-void-budget",
      "roof-outline",
      "roof-conflict-budget",
      "curved-front-wall",
      "unsized-column",
      "front-budget",
      "furniture-budget",
      "plan-budget",
      "landing-door",
      "column-budget",
      "roof-not-carried",
      "stair-roof-height",
      "open-run-budget",
      "way-around-budget",
      "closed-ground-budget",
      "oblique-window-host",
      "walled-courts-budget",
      "arrival-budget",
      "opening-budget",
      "caller-skipped",
      "squat-pan",
    ]);
    const withSkip = (reason: string) => ({
      rules: "default",
      run: (s: string) => {
        const out = lintWithCoverage(s);
        const families = [
          ...out.coverage!.families,
          { family: "stairs", status: "partial", skipped: [{ reason, why: "" }] },
        ];
        return { diagnostics: out.diagnostics, coverage: { ...out.coverage!, families } };
      },
    });
    for (const reason of [...reasons, "a-reason-added-later"]) {
      const both = { original: withSkip(reason), candidate: withSkip(reason) };
      const l: List = diagnosticList(independent, set(independent, "front_w", "1000"), { checks: both });
      const cut = l.notes.filter((n) => n.kind === "check-truncated").map((n) => [n.draft, n.cause, n.family]);
      if (PLAN_SKIPS.includes(reason)) expect(cut).toEqual([]);
      else
        expect(cut).toEqual([
          ["original", reason, "stairs"],
          ["candidate", reason, "stairs"],
        ]);
      expect(l.compared).toBe(PLAN_SKIPS.includes(reason));
    }
  }, 120_000);

  it("a check that ran but reported no coverage, or coverage the host cannot read", () => {
    const plain = withChecks({ candidate: { rules: "default", run: (s: string) => lint(s) } });
    expect(plain.diagnostics!.notes).toEqual([{ kind: "coverage-missing", draft: "candidate", cause: "none" }]);
    expect(plain.diagnostics!.raw.candidate.check.ran).toBe(true);
    expect(plain.diagnostics!.new).toBe(null);
    expect(plain.blocked).toEqual([{ reason: "diagnostics-not-compared", notes: ["coverage-missing"] }]);
    for (const coverage of [
      { families: 3 },
      { families: [{ family: "rooms", status: "partial", skipped: 1 }], unclassifiedRooms: [] },
    ]) {
      const odd = withChecks({ original: { rules: "default", run: () => ({ diagnostics: [], coverage }) } });
      expect(odd.diagnostics!.notes).toEqual([{ kind: "coverage-missing", draft: "original", cause: "malformed" }]);
      expect(odd.confirmable).toBe(false);
    }
    // A check that is no check at all, or returns no list, is cut short; never thrown.
    for (const bad of [5, { rules: "default" }, { rules: "default", run: () => ({ coverage: null }) }]) {
      const p = withChecks({ candidate: bad });
      expect(p.diagnostics!.notes).toContainEqual({ kind: "check-truncated", draft: "candidate", cause: "failed" });
      expect(p.confirmable).toBe(false);
    }
  }, 60_000);

  it("a finding that got worse at the same door is not unchanged, and the edit is not confirmed", () => {
    // The leaf already meets the chair at 900 mm; at 1000 mm it runs further into it.
    const chair = independent.replace(/\n\}\n$/, "\n  furniture chair at (1400,2200) size 400x300\n}\n");
    const wider = set(chair, "front_w", "1000");
    const swing = (s: string) => lint(s).filter((d) => d.code === "W_SWING_OBSTRUCTED");
    expect([swing(chair).length, swing(wider).length]).toEqual([1, 1]);
    expect(swing(wider)[0]!.message).not.toBe(swing(chair)[0]!.message);
    // impact() calls it the same finding.
    expect(impact(chair, wider).diagnostics).toMatchObject({ broke: [], healed: [] });
    const store = storeOf(chair);
    const editor = openEditor(store);
    const p: Preview = editor.preview(DOOR);
    expect(p.diagnostics!.compared).toBe(false);
    expect(p.diagnostics!.unchanged).toBeNull();
    // The way out past the chair quotes the width of the door, so its text differs as well.
    expect(p.diagnostics!.notes).toEqual([
      { kind: "finding-changed", draft: null, code: "W_EXIT_APPROACH_BLOCKED", ids: ["d_front"], level: null },
      // What the chair leaves of the door is another width too.
      { kind: "finding-changed", draft: null, code: "W_PATH_TOO_NARROW", ids: ["hall"], level: null },
      { kind: "finding-changed", draft: null, code: "W_SWING_OBSTRUCTED", ids: ["d_front"], level: null },
    ]);
    expect(p.blocked).toEqual([{ reason: "diagnostics-not-compared", notes: ["finding-changed"] }]);
    expect(editor.confirm()).toMatchObject({ ok: false, written: false });
    expect(store.writes).toBe(0);
  }, 60_000);

  it("RM-D332: a door whose leaf now meets one more piece got worse, so it is not unchanged", () => {
    // The leaf already meets the chair; the edit moves a stool into its swing as well. Before the
    // rule named every piece, the warning still named only the chair, so both drafts read the same.
    const at = (x: number): string =>
      independent
        .replace("  let inner_w = 900\n", `  let inner_w = 900\n  let stool_x = ${x}\n`)
        .replace(
          /\n\}\n$/,
          "\n  furniture chair at (1400,2200) size 400x300\n  furniture id=stool stool at (stool_x,2000) size 300x300\n}\n",
        );
    const swing = (s: string) => lint(s).filter((d) => d.code === "W_SWING_OBSTRUCTED");
    expect(swing(at(100)).map((d) => d.message)).toEqual([
      `Door swing is obstructed — the swing needs 900 mm of clear radius but "chair" is 522 mm from the hinge (378 mm short).`,
    ]);
    expect(swing(at(1800)).map((d) => d.message)).toEqual([
      `Door swing is obstructed — the swing needs 900 mm of clear radius but "chair" is 522 mm from the hinge (378 mm short) and "stool" is 700 mm (200 mm short).`,
    ]);
    // impact() pairs it by code and door: the same finding.
    expect(impact(at(100), at(1800)).diagnostics).toMatchObject({ broke: [], healed: [] });
    const l: List = diagnosticList(at(100), at(1800));
    expect(l.compared).toBe(false);
    expect(l.unchanged).toBeNull();
    expect(l.notes).toEqual([
      { kind: "finding-changed", draft: null, code: "W_SWING_OBSTRUCTED", ids: ["d_front"], level: null },
    ]);
  }, 60_000);

  it("RM9.932: a plan put in `level 0 { }` has the same findings, and a text that changed is one change", () => {
    const flat = (w: number) => `plan "P" {\n  room id=r at (0,0) size ${w}x1000 uses bedroom\n}\n`;
    const wrapped = (w: number) =>
      `plan "P" {\n  level 0 {\n    room id=r at (0,0) size ${w}x1000 uses bedroom\n  }\n}\n`;
    for (const [a, b] of [
      [flat(2000), wrapped(2000)],
      [wrapped(2000), flat(2000)],
    ] as const)
      expect((diagnosticList(a, b) as List).notes.filter((n) => n.kind === "finding-changed")).toEqual([]);
    const small = (diagnosticList(flat(2000), wrapped(2100)) as List).notes.filter(
      (n) => n.code === "W_ROOM_TOO_SMALL",
    );
    expect(small).toEqual([
      { kind: "finding-changed", draft: null, code: "W_ROOM_TOO_SMALL", ids: ["r"], level: null },
    ]);
  }, 60_000);

  it("two rooms that trade the same two texts: one got worse, so they are not unchanged", () => {
    const pair = (mid: number): string => `plan "Swap" {
  units mm
  let mid = ${mid}
  room id=hall at (0,2000) size 3400x3000 label "Hall" uses hall
  room id=a at (0,0) size (mid) x 2000 label "Room" uses office
  room id=b at (mid,0) size (3400 - mid) x 2000 label "Room" uses office
  walls from rooms exterior 200 partition 100
  door on hall.bottom at center width 900
  door between hall and a at center width 700
  door between hall and b at center width 700
}
`;
    const small = (s: string) => lint(s).filter((d) => d.code === "W_ROOM_TOO_SMALL");
    const texts = (s: string) => small(s).map((d) => d.message);
    expect(texts(pair(1500))).toHaveLength(2);
    expect(texts(pair(1900))).toEqual(texts(pair(1500)).reverse());
    expect(impact(pair(1500), pair(1900)).diagnostics).toMatchObject({ broke: [], healed: [] });
    const l: List = diagnosticList(pair(1500), pair(1900));
    expect(l.compared).toBe(false);
    const changed = l.notes.filter((n) => n.kind === "finding-changed" && n.code === "W_ROOM_TOO_SMALL");
    expect(changed.map((n) => n.ids)).toEqual([["a"], ["b"]]);
  }, 60_000);

  it("a door widened until its findings go is listed as fixed, though a room has no use", () => {
    const narrow = set(independent, "front_w", "650");
    const codes = ["W_DOOR_CLEARANCE", "W_PATH_TOO_NARROW"];
    expect(lint(narrow).map((d) => d.code)).toEqual(codes);
    const p: Preview = previewEdit(narrow, { ...DOOR, value: "900" });
    expect(p.diagnostics!.fixed!.map((i) => i.code)).toEqual(codes);
    expect(p.diagnostics!.notes).toEqual([]);
    expect(p.blocked).toEqual([]);
    expect(p.confirmable).toBe(true);
  }, 60_000);

  it("a WC moved into a room the rule skips: the finding it leaves is not listed as fixed", () => {
    const baths = (x: number, skipped: boolean): string => `plan "Baths" {
  units mm
  let wc_x = ${x}
  room id=ba at (0,0) size 3000x3000 label "Bath" uses bath
  ${
    skipped
      ? 'room id=el polygon (3000,0) (7000,0) (7000,1500) (5000,1500) (5000,3000) (3000,3000) label "Bath 2" uses bath'
      : 'room id=el at (3000,0) size 4000x3000 label "Bath 2" uses bath'
  }
  walls from rooms exterior 200 partition 100
  door between ba and el at center width 800
  furniture wc id=w0 at (3200,2200) size 400x700
  furniture wc id=w1 at (wc_x,100) size 400x700 rotate 180
}
`;
    const back = (s: string) => lint(s).filter((d) => d.code === "W_FIXTURE_BACK_TO_ROOM").length;
    // In the L nothing judges its back; in a rectangle both WCs are judged, before the move and after.
    expect([back(baths(1000, true)), back(baths(5000, true))]).toEqual([1, 0]);
    expect([back(baths(1000, false)), back(baths(5000, false))]).toEqual([2, 2]);
    const l: List = diagnosticList(baths(1000, true), baths(5000, true));
    // The coverage is the same in both, so it alone would not say so.
    expect(l.unchecked.original).toEqual(l.unchecked.candidate);
    expect(l.compared).toBe(false);
    expect(l.fixed).toBeNull();
    expect(l.notes).toContainEqual(
      expect.objectContaining({ kind: "fixed-or-skipped", cause: "non-rectangular-room", ids: ["el"] }),
    );
  }, 60_000);

  it("the same move on an upper storey, which impact() lists under other_storeys and not in changed, is not a fix either", () => {
    const storeys = (x: number): string => `plan "Baths above" {
  units mm
  let wc_x = ${x}
  level 1 {
    room id=g at (0,0) size 7000x3000 label "Hall" uses hall
    walls from rooms exterior 200 partition 100
    door on g.bottom at center width 900
  }
  level 2 {
    room id=ba at (0,0) size 3000x3000 label "Bath" uses bath
    room id=el polygon (3000,0) (7000,0) (7000,1500) (5000,1500) (5000,3000) (3000,3000) label "Bath 2" uses bath
    walls from rooms exterior 200 partition 100
    door between ba and el at center width 800
    furniture wc id=w0 at (3200,2200) size 400x700
    furniture wc id=w1 at (wc_x,100) size 400x700 rotate 180
  }
}
`;
    const report = impact(storeys(1000), storeys(5000));
    expect(report.changed).toEqual([]);
    expect(report.other_storeys?.map((s) => [s.level, s.changed.map((c) => c.id)])).toEqual([[2, ["w1"]]]);
    expect(report.diagnostics.healed.map((d) => d.code)).toContain("W_FIXTURE_BACK_TO_ROOM");
    const l: List = diagnosticList(storeys(1000), storeys(5000));
    expect(l.compared).toBe(false);
    expect(l.fixed).toBeNull();
    expect(l.notes).toContainEqual(
      expect.objectContaining({ kind: "fixed-or-skipped", cause: "non-rectangular-room", ids: ["el"], level: 2 }),
    );
  }, 60_000);

  it("a compile that hit a limit: the report was cut short, so the check is too", () => {
    // LIMIT_CODES is the catalogue's limits family, exactly.
    expect([...LIMIT_CODES].sort()).toEqual(Object.keys(LIMITS_ENTRIES).sort());
    // 600 repeated `accTitle` lines: 500 warnings kept, then W_DIAGNOSTIC_LIMIT; the plan still draws.
    const flood = independent.replace(/\n\}\n$/, `\n${'  accTitle "a"\n'.repeat(600)}}\n`);
    const l: List = diagnosticList(flood, set(flood, "front_w", "1000"));
    expect(l.raw.original.compile.map((d) => d.code)).toContain("W_DIAGNOSTIC_LIMIT");
    expect(l.compared).toBe(false);
    for (const draft of ["original", "candidate"])
      expect(l.notes).toContainEqual({ kind: "check-truncated", draft, cause: "W_DIAGNOSTIC_LIMIT" });
  }, 60_000);

  it("a value out of the modelling range was refused, not a check cut short (RM9.283)", () => {
    // RANGE_CODES are limits-family codes that refuse a value, not a count that stopped the work.
    expect(RANGE_CODES.every((c: string) => LIMIT_CODES.includes(c))).toBe(true);
    const huge = independent.replace(
      '  room id=main at (3000,0) size 4000x3000 label "Room"\n',
      '  room id=main at (3000,0) size 4000x3000 label "Room"\n  stair id=s at (0,0) size 1000000000000x3000 dir up\n',
    );
    const l: List = diagnosticList(huge, set(huge, "front_w", "1000"));
    expect(l.raw.original.compile.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(l.compared).toBe(false);
    for (const draft of ["original", "candidate"]) {
      expect(l.notes).toContainEqual({ kind: "out-of-range", draft, cause: "E_OUT_OF_RANGE" });
      expect(l.notes).not.toContainEqual(expect.objectContaining({ kind: "check-truncated", draft }));
    }
    expect(presentDiagnostics(l)).toContain(`why out-of-range: ${NOTES["out-of-range"]}`);
  }, 60_000);

  it("a window that moves onto a curved wall beside another: the finding it leaves is not listed as fixed", () => {
    // w0 already stands on the curved bay, so the furniture rules' `curved-window-host` skip is in
    // both drafts' coverage, folded per storey: the coverage does not change when w1 joins it.
    const bay = `plan "Kitchen with a bay" {
  units mm
  grid 50
  let w1_at = 10
  wall id=shell exterior thickness 200 {
    (0,0)
    (6000,0)
    (6000,4000)
    (0,4000)
    arc (0,0) radius 2500 ccw
  }
  wall id=w_mid partition thickness 100 { (4000,0) (4000,4000) }
  room id=r_kitchen at (0,0) size 4000x4000 label "Kitchen" uses kitchen
  room id=r_living at (4000,0) size 2000x4000 label "Living Room" uses living
  door id=d_entry at (2000,4000) width 900 wall shell
  door id=d_mid at (4000,2000) width 800 wall w_mid
  window id=w1 on shell at w1_at% width 1400
  window id=w0 on shell at 84% width 1200
  furniture kitchen_sink against wall shell segment 0 offset 1200 in r_kitchen
  furniture fridge against wall shell segment 0 offset 2350 in r_kitchen
}
`;
    const after = set(bay, "w1_at", "95");
    // The fridge no longer stands in front of w1, because the rule passes over a curved wall.
    const r = impact(bay, after);
    expect(r.diagnostics.broke).toEqual([]);
    expect(r.diagnostics.healed.map((d) => [d.code, d.element])).toEqual([["W_FURNITURE_OVER_WINDOW", "fridge_2"]]);
    const skips = (src: string) =>
      lintWithCoverage(src).coverage!.families.flatMap((f) => (f.skipped ?? []).map((s) => `${f.family}:${s.reason}`));
    expect(skips(bay)).toEqual(skips(after));
    expect(skips(bay)).toContain("furniture:curved-window-host");
    const l: List = diagnosticList(bay, after);
    expect(l.compared).toBe(false);
    expect(l.fixed).toBe(null);
    for (const draft of ["original", "candidate"])
      expect(l.notes).toContainEqual({
        kind: "check-truncated",
        draft,
        cause: "curved-window-host",
        family: "furniture",
      });
    expect(previewEdit(bay, { name: "w1_at", value: "95", target: "w1" }).blocked).toContainEqual({
      reason: "diagnostics-not-compared",
      notes: ["check-truncated"],
    });
  }, 60_000);

  it("rules that differ between the drafts", () => {
    const older = { rules: "1.70.0", run: (s: string) => lintWithCoverage(s) };
    const p = withChecks({ original: older });
    expect(p.diagnostics!.notes).toEqual([
      { kind: "rules-differ", original: "1.70.0", candidate: "default", impact: "default" },
    ]);
    expect(p.diagnostics!.fixed).toBe(null);
    expect(p.blocked.map((b) => b.reason)).toEqual(["diagnostics-not-compared"]);
  }, 60_000);

  it("a candidate that does not resolve: both raw results kept", () => {
    const p: Preview = previewEdit(independent, { ...DOOR, value: "4000" });
    const l = p.diagnostics!;
    expect(kinds(l)).toEqual(["not-resolved"]);
    expect(l.notes[0]!.draft).toBe("candidate");
    expect(l.new).toBe(null);
    expect(l.raw.candidate.compile.map((d) => d.code)).toContain("E_OPENING_NIB");
    expect(l.raw.original.compile).toEqual([]);
    expect(l.unchecked.candidate).toBe(null);
  }, 60_000);

  it("the document changed after the preview is not written", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    expect(editor.preview(DOOR).diagnostics.compared).toBe(true);
    store.text = independent.replace('label "Room"', 'label "Bedroom"');
    expect(editor.confirm()).toEqual({ ok: false, written: false, reason: "stale" });
    expect(store.writes).toBe(0);
  }, 60_000);

  it("every reason and note is a closed set with its words", () => {
    expect(REASONS).toContain("diagnostics-not-compared");
    expect(REASONS).toContain("coverage-changed");
    expect(REASONS).toContain("door-shape-unread");
    expect(REASONS).toContain("keep-still-broken");
    expect(Object.keys(NOTES).sort()).toEqual(
      [
        "check-skipped",
        "check-truncated",
        "coverage-changed",
        "coverage-missing",
        "finding-changed",
        "fixed-or-skipped",
        "out-of-range",
        "not-resolved",
        "rules-differ",
        "unpairable",
      ].sort(),
    );
    expect(Object.keys(UNPAIRABLE_CAUSES).sort()).toEqual([
      "no-element",
      "renumbered",
      "same-span",
      "shared-statement",
    ]);
  });
});

suite("a diagnostic that cannot be tied to one object", () => {
  it("two copies from one statement: impact() names each; the list will not tie one", () => {
    const after = set(row, "win_x", "6500");
    // The warning moves from one copy to the other, and impact() names the copy each is on (RM2.3).
    const r = impact(row, after);
    expect(r.diagnostics.broke.map((d) => [d.code, d.element])).toEqual([["W_BEDROOM_NO_WINDOW", "room_2"]]);
    expect(r.diagnostics.healed.map((d) => [d.code, d.element])).toEqual([["W_BEDROOM_NO_WINDOW", "room_3"]]);
    const l: List = diagnosticList(row, after);
    expect(l.compared).toBe(false);
    expect(l.new).toBe(null);
    expect(l.unchanged).toBe(null);
    expect(l.notes).toContainEqual(
      expect.objectContaining({
        kind: "unpairable",
        cause: "shared-statement",
        draft: "original",
        code: "W_BEDROOM_NO_WINDOW",
        ids: ["room_2", "room_3"],
      }),
    );
  }, 60_000);

  it("a stair shaft: what the lower flight's move raises is filed on the upper copy, twice at one span", () => {
    const after = set(shaft, "sx", "3000");
    const r = impact(shaft, after);
    // impact() sees the lower storey's stair move, and files the warnings on level 2's copy.
    expect(r.changed.map((c) => c.id)).toEqual(["s"]);
    expect(r.diagnostics.broke.map((d) => [d.code, d.element, d.level])).toEqual([
      ["W_SHAFT_FOOTPRINT_MISMATCH", "s", 2],
      ["W_STAIR_NO_LANDING", "s", 2],
      ["W_STAIR_NO_VOID", "s", 2],
    ]);
    const l: List = diagnosticList(shaft, after);
    expect(l.compared).toBe(false);
    expect(l.notes).toEqual([
      expect.objectContaining({
        kind: "unpairable",
        cause: "same-span",
        draft: "candidate",
        code: "W_STAIR_NO_LANDING",
      }),
    ]);
  }, 60_000);

  it("two partitions from one statement: the slit moves, impact() names each; the list will not tie one", () => {
    const after = set(partitions, "short_i", "1");
    // The slit moves from the partition on x 2700 to the one on x 5400.
    const slit = (src: string) => lint(src).filter((d) => d.code === "W_WALL_END_SHORT");
    expect(slit(partitions).map((d) => d.message)).not.toEqual(slit(after).map((d) => d.message));
    expect(slit(partitions)[0]!.message).toContain("on the line x 2700");
    expect(slit(after)[0]!.message).toContain("on the line x 5400");
    const r = impact(partitions, after);
    expect([r.diagnostics.broke, r.diagnostics.healed].map((ds) => ds.map((d) => [d.code, d.element]))).toEqual([
      [["W_WALL_END_SHORT", "partition_3"]],
      [["W_WALL_END_SHORT", "partition_2"]],
    ]);
    const l: List = diagnosticList(partitions, after);
    expect(l.compared).toBe(false);
    expect(l.new).toBe(null);
    for (const draft of ["original", "candidate"])
      expect(l.notes).toContainEqual(
        expect.objectContaining({
          kind: "unpairable",
          cause: "shared-statement",
          draft,
          code: "W_WALL_END_SHORT",
          ids: ["partition_2", "partition_3"],
        }),
      );
  }, 60_000);

  it("a diagnostic on `walls from rooms`: one element to impact(), many walls; it cannot be tied to one", () => {
    // No rule in the corpus files on that statement today; a check that does is refused all the same.
    const text = "walls from rooms exterior 200 partition 100";
    const start = twoBedrooms.indexOf(text);
    const onWalls = {
      rules: "default",
      run: (s: string) => {
        const out = lintWithCoverage(s);
        const span = { start, end: start + text.length };
        return { ...out, diagnostics: [...out.diagnostics, { code: "W_WALL_END_SHORT", severity: "warning", span }] };
      },
    };
    const l: List = diagnosticList(twoBedrooms, `${twoBedrooms}# a note\n`, { checks: { original: onWalls } });
    expect(l.compared).toBe(false);
    const note = l.notes.find((n) => n.kind === "unpairable")!;
    expect(note).toMatchObject({ cause: "shared-statement", draft: "original", code: "W_WALL_END_SHORT" });
    // The statement's element, and every wall it makes.
    expect(note.ids).toContain("walls_1");
    expect(note.ids).toContain("exterior");
    expect(note.ids!.length).toBeGreaterThan(2);
  }, 60_000);

  it("an id the resolver assigned moves to another room when a room ahead of it appears", () => {
    // Two bedrooms with no `id=`; a store behind an `if`, written ahead of them, takes an id first.
    const plan = (store: number) => `plan "Renumbered" {
  units mm
  let store = ${store}
  if store > 0 {
    room at (8000,0) size 2000x3000 label "Store" uses storage
  }
  room id=hall at (0,0) size 2000x3000 label "Hall" uses hall
  room at (2000,0) size 3000x3000 label "Bedroom A" uses bedroom
  room at (5000,0) size 3000x3000 label "Bedroom B" uses bedroom
  walls from rooms exterior 200 partition 100
  door id=d_front on hall.bottom at center width 900 swing into hall
  window id=w1 at (3500, 0) width 1200 wall exterior
}
`;
    const [before, after] = [plan(0), plan(1)];
    // Bedroom B's "no window" stays, but impact() pairs by id: fixed at room_3, new at room_4.
    const r = impact(before, after);
    expect(r.diagnostics.healed.filter((d) => d.code === "W_BEDROOM_NO_WINDOW").map((d) => d.element)).toEqual([
      "room_3",
    ]);
    expect(r.diagnostics.broke.filter((d) => d.code === "W_BEDROOM_NO_WINDOW").map((d) => d.element)).toEqual([
      "room_4",
    ]);
    const l: List = diagnosticList(before, after);
    expect(l.compared).toBe(false);
    expect([l.new, l.fixed]).toEqual([null, null]);
    // room_3 is Bedroom B in the original and Bedroom A in the candidate.
    expect(l.notes).toContainEqual({ kind: "unpairable", cause: "renumbered", draft: null, ids: ["room_3"] });
  }, 60_000);

  it("a change to a statement with a written id is not a renumbering", () => {
    // Bedroom B's own size, `id=bed_b` written: its statement's text changes, its id stays the author's.
    const after = twoBedrooms.replace(
      "room id=bed_b at (5000,0) size 3000x3000",
      "room id=bed_b at (5000,0) size 3100x3000",
    );
    expect(after).not.toBe(twoBedrooms);
    const l: List = diagnosticList(twoBedrooms, after);
    expect(l.notes.filter((n) => n.cause === "renumbered")).toEqual([]);
  }, 60_000);

  it("a written id that names another statement in each draft is a renumbering (RM9.283)", () => {
    // Bedroom B is written twice, `id=bed_b` in both branches of an `if` the edit flips: a deeper
    // room in one, a shallower in the other. Its "no window" reads the same in both drafts, and
    // impact() pairs it by the written id, so it would read as unchanged.
    const gated = twoBedrooms
      .replace("  let win_x = 3500\n", "  let win_x = 3500\n  let deep = 1\n")
      .replace(
        /( {2})(room id=bed_b at \(5000,0\) )size 3000x3000( [^\n]*)\n/,
        "$1if deep > 0 {\n$1  $2size 3000x3000$3\n$1} else {\n$1  $2size 3000x2500$3\n$1}\n",
      );
    const after = set(gated, "deep", "0");
    const r = impact(gated, after);
    expect([r.diagnostics.broke, r.diagnostics.healed]).toEqual([[], []]);
    const noWindow = (src: string) => lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW");
    expect(noWindow(after).map((d) => d.message)).toEqual(noWindow(gated).map((d) => d.message));
    const l: List = diagnosticList(gated, after);
    expect(l.compared).toBe(false);
    expect(l.notes).toContainEqual({ kind: "unpairable", cause: "renumbered", draft: null, ids: ["bed_b"] });
    // The same `if`, left as it is: the edit is elsewhere, and every statement keeps its id.
    expect(
      diagnosticList(gated, set(gated, "win_x", "3400")).notes.filter((n: Note) => n.cause === "renumbered"),
    ).toEqual([]);
  }, 60_000);

  it("a finding on a room-derived opening is named as impact() names it (RM9.283)", () => {
    // `open between a and b` derives an opening that resolves as `a|b:open`; impact() names it by
    // its clause. One finding there goes; the same text stays on the door.
    const plan = `plan "O" {
  units mm
  let w = 900
  room id=a at (0,0) size 3000x3000 label "A" uses living
  room id=b at (3000,0) size 3000x3000 label "B" uses dining
  walls from rooms exterior 200 partition 100 { open between a and b }
  door id=d on a.bottom at center width w swing into a
}
`;
    // impact() itself names the derived opening by its clause: room b made shallower changes it.
    const shallow = plan.replace('size 3000x3000 label "B"', 'size 3000x2500 label "B"');
    expect(impact(plan, shallow).changed.map((c) => c.id ?? c.name)).toContain("opening between a and b");
    const after = `${plan}# a note\n`;
    const spanOf = (text: string) => ({ start: plan.indexOf(text), end: plan.indexOf(text) + text.length });
    const onDoor = { code: "W_TEST", severity: "warning", message: "m", span: spanOf("door id=d on a.bottom") };
    const onOpening = { code: "W_TEST", severity: "warning", message: "m", span: spanOf("open between a and b") };
    const check = (extra: object[]) => ({
      rules: "default",
      run: (s: string) => {
        const out = lintWithCoverage(s);
        return { ...out, diagnostics: [...out.diagnostics, ...extra] };
      },
    });
    const report = impact(plan, after);
    const healed = {
      code: "W_TEST",
      severity: "warning",
      message: "m",
      element: "opening between a and b",
      channel: "lint",
    };
    const l: List = diagnosticList(plan, after, {
      impact: { ...report, diagnostics: { ...report.diagnostics, healed: [healed] } },
      checks: { original: check([onDoor, onOpening]), candidate: check([onDoor]) },
    });
    expect(l.notes).toEqual([]);
    expect(l.compared).toBe(true);
    expect(l.fixed).toEqual([expect.objectContaining({ code: "W_TEST", object: "opening between a and b" })]);
  }, 60_000);

  it("a diagnostic with no span is listed with no object, and said so", () => {
    // impact()'s own report, with the one diagnostic it names no element for (W_NO_ENTRANCE).
    const noDoor = independent.replace(/ {2}door id=d_front[^\n]*\n/, "");
    expect(lint(noDoor).map((d) => [d.code, d.span ?? null])).toEqual([["W_NO_ENTRANCE", null]]);
    const after = set(independent, "front_w", "1000");
    const report = impact(independent, after);
    const spanless = impact(independent, noDoor).diagnostics.broke;
    expect(spanless.map((d) => [d.code, d.element ?? null])).toEqual([["W_NO_ENTRANCE", null]]);
    const l: List = diagnosticList(independent, after, {
      impact: { ...report, diagnostics: { ...report.diagnostics, broke: spanless } },
    });
    expect(l.compared).toBe(true);
    expect(l.new).toEqual([expect.objectContaining({ code: "W_NO_ENTRANCE", object: null, draft: "candidate" })]);
    expect(l.notes).toEqual([
      { kind: "unpairable", cause: "no-element", draft: "candidate", code: "W_NO_ENTRANCE", level: null },
    ]);
    expect(presentDiagnostics(l)).toContain("new in the candidate: W_NO_ENTRANCE (no object)");
  }, 60_000);
});

suite("what a rule stopped judging is not listed as fixed", () => {
  // The front door behind an `if`: switched off, the plan has no way in.
  const gated = twoBedrooms
    .replace("  let win_x = 3500\n", "  let win_x = 3500\n  let front = 1\n")
    .replace(/ {2}(door id=d_front[^\n]*)\n/, "  if front > 0 {\n    $1\n  }\n");

  it("the coverage differs: W_ROOM_VIA_PRIVATE goes because the privacy rules skip the plan", () => {
    const off = set(gated, "front", "0");
    // impact() reports it healed at Bedroom B: the rule filed `no-entrance` and stopped judging.
    const r = impact(gated, off);
    expect(r.diagnostics.healed.map((d) => [d.code, d.element])).toEqual([["W_ROOM_VIA_PRIVATE", "bed_b"]]);
    const skips = (src: string) =>
      lintWithCoverage(src)
        .coverage!.families.filter((f) => f.family === "privacy")
        .flatMap((f) => (f.skipped ?? []).map((s) => s.reason));
    expect(skips(gated)).toEqual([]);
    expect(skips(off)).toEqual(["no-entrance"]);
    const p: Preview = previewEdit(gated, { name: "front", value: "0", target: "d_front" });
    const l = p.diagnostics!;
    expect(l.compared).toBe(false);
    expect(l.notes).toEqual([{ kind: "coverage-changed" }]);
    expect([l.new, l.fixed, l.unchanged]).toEqual([null, null, null]);
    expect(presentDiagnostics(l).some((line: string) => line.startsWith("fixed"))).toBe(false);
    expect(p.blocked.slice(-2)).toEqual([
      { reason: "diagnostics-not-compared", notes: ["coverage-changed"] },
      { reason: "coverage-changed" },
    ]);
    // Switched back on: the reverse, refused the same way.
    expect(diagnosticList(off, gated).notes).toEqual([{ kind: "coverage-changed" }]);
  }, 60_000);
});

suite("keeps are listed apart from the diagnostics", () => {
  it("a broken hard keep: impact() takes its W_KEEP_VIOLATED out of the diagnostics; the list names the keep", () => {
    const kept = read("example/doors/kept-equal.arch");
    const after = set(kept, "front_w", "1000");
    const r = impact(kept, after);
    expect(r.diagnostics.broke).toEqual([]);
    const l: List = diagnosticList(kept, after);
    expect(l.new).toEqual([]);
    expect(l.keeps).toEqual([
      {
        status: "broke",
        draft: "candidate",
        keep: "equal width d_front d_inner",
        grade: "hard",
        level: null,
        occurrence: 1,
        changed: ["d_front"],
      },
    ]);
    expect(presentDiagnostics(l)).toContain("keep broken, in the candidate: equal width d_front d_inner");
    // The reverse: it healed, in the original.
    const back: List = diagnosticList(after, kept);
    expect(back.keeps!.map((k) => [k.status, k.draft])).toEqual([["healed", "original"]]);
    // A plan with no keep lists none.
    expect(diagnosticList(independent, set(independent, "front_w", "1000")).keeps).toEqual([]);
  }, 60_000);
});

suite("the program", () => {
  it("changes.mjs imports compile, impact, lintWithCoverage and resolvePlan from the package root, and nothing else", () => {
    const text = read("changes.mjs");
    const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
    expect(specifiers).toEqual(["@chanmeng666/archlang"]);
    expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
    const root = text.match(/^import \{([^}]*)\} from "@chanmeng666\/archlang"/m)?.[1];
    expect(root?.split(",").map((s) => s.trim())).toEqual(["compile", "impact", "lintWithCoverage", "resolvePlan"]);
  });
});
