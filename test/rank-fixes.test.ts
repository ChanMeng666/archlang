/** rankFixes; cmdFix pick-one reduction (rankFixes + applyFixes); L1's pick (l1Fixes). */

import { describe, expect, it } from "vitest";
import { l1Fixes, l1Pipeline } from "../eval/l1.js";
import { openingMoveFix } from "../src/fix-producers.js";
import { applyFixes, compile, rankFixes } from "../src/index.js";
import type { Applicability, Diagnostic, FixEdit, FixSuggestion } from "../src/index.js";

/**
 * `rankFixes` orders the mutually-exclusive fix ALTERNATIVES on one diagnostic by
 * a deterministic cost tuple, lexicographically:
 *   1. applicability rank (machine-applicable < maybe-incorrect < placeholder/unspecified)
 *   2. total edit magnitude (UTF-16 code units removed plus inserted — smallest wins)
 *   3. earliest edit start offset
 *   4. original array index (stability)
 * Alternatives that all move one opening (`opening-move`) skip 2 and 3: their producer lists the nearer first (RM9.1095).
 * It is pure (returns a new array, never mutates) and the identity on singletons.
 */

const edit = (start: number, end: number, newText: string): FixEdit => ({ span: { start, end }, newText });

const sug = (title: string, edits: FixEdit[], applicability: Applicability = "machine-applicable"): FixSuggestion => ({
  title,
  applicability,
  edits,
});

const titles = (fixes: FixSuggestion[]) => rankFixes(fixes).map((f) => f.title);

describe("rankFixes", () => {
  it("is the identity on an empty array and a singleton", () => {
    expect(rankFixes([])).toEqual([]);
    const one = [sug("only", [edit(5, 5, "x")])];
    expect(rankFixes(one)).toEqual(one);
  });

  it("orders by applicability first (machine-applicable before maybe-incorrect)", () => {
    // The maybe-incorrect one has the smaller magnitude and earlier offset, yet
    // applicability dominates the tuple, so the machine-applicable one still wins.
    const fixes = [
      sug("maybe", [edit(0, 0, "a")], "maybe-incorrect"),
      sug("machine", [edit(10, 20, "aaaaaaaaaa")], "machine-applicable"),
    ];
    expect(titles(fixes)).toEqual(["machine", "maybe"]);
  });

  it("ranks placeholder/unspecified below the applicable tiers", () => {
    const fixes = [
      sug("placeholder", [edit(0, 0, "a")], "has-placeholders"),
      sug("unspecified", [edit(0, 0, "a")], "unspecified"),
      sug("maybe", [edit(50, 60, "longer edit here")], "maybe-incorrect"),
    ];
    expect(titles(fixes)[0]).toBe("maybe");
  });

  it("breaks an applicability tie by smallest total edit magnitude", () => {
    // small: removes 1, inserts 1 = 2. big: removes 4, inserts 5 = 9. Multi-edit
    // sums across edits: 2+3 = 5, still less than 9.
    const fixes = [
      sug("big", [edit(10, 14, "hello")]),
      sug("small", [edit(0, 1, "x")]),
      sug("multi", [edit(20, 21, "ab"), edit(30, 32, "c")]),
    ];
    expect(titles(fixes)).toEqual(["small", "multi", "big"]);
  });

  it("breaks an applicability+magnitude tie by earliest edit start", () => {
    // Both replace one UTF-16 code unit with one (magnitude 2). The earlier offset wins.
    const fixes = [sug("later", [edit(30, 31, "b")]), sug("earlier", [edit(5, 6, "a")])];
    expect(titles(fixes)).toEqual(["earlier", "later"]);
  });

  it("uses the earliest edit within a suggestion for the offset term", () => {
    // Equal magnitude (both total 4) so the offset term decides; `starts-early`'s
    // earliest edit is at offset 3, beating `starts-late`'s edit at 40.
    const fixes = [
      sug("starts-late", [edit(40, 42, "bb")]),
      sug("starts-early", [edit(3, 4, "a"), edit(100, 101, "z")]),
    ];
    expect(titles(fixes)).toEqual(["starts-early", "starts-late"]);
  });

  it("falls back to original array index for a full tie (stable)", () => {
    const a = sug("first", [edit(10, 11, "x")]);
    const b = sug("second", [edit(10, 11, "y")]);
    const c = sug("third", [edit(10, 11, "z")]);
    expect(titles([a, b, c])).toEqual(["first", "second", "third"]);
  });

  it("is pure — it does not mutate its input array or reorder it in place", () => {
    const input = [sug("big", [edit(10, 14, "hello")]), sug("small", [edit(0, 1, "x")])];
    const before = [...input];
    const out = rankFixes(input);
    expect(input).toEqual(before); // input untouched
    expect(input[0]!.title).toBe("big"); // order preserved
    expect(out).not.toBe(input); // new array
    expect(out.map((f) => f.title)).toEqual(["small", "big"]);
  });

  it("is deterministic across repeated calls", () => {
    const fixes = [sug("m", [edit(5, 6, "aa")]), sug("n", [edit(5, 6, "a")]), sug("o", [edit(2, 3, "a")])];
    expect(titles(fixes)).toEqual(titles(fixes));
  });
});

describe("rankFixes on the moves of one opening (RM9.1095)", () => {
  const move = (title: string, newText: string): FixSuggestion => ({
    ...sug(title, [edit(10, 14, newText)], "maybe-incorrect"),
    fixId: "opening-move",
  });
  const moves = [move("near", "at 2050"), move("far", "at 950")];

  it("keeps the order the report lists them in, nearer first, also in a JSON copy", () => {
    expect(titles(moves)).toEqual(["near", "far"]);
    expect(titles(JSON.parse(JSON.stringify(moves)) as FixSuggestion[])).toEqual(["near", "far"]);
  });

  it("still puts the safer one first", () => {
    expect(titles([moves[0]!, { ...moves[1]!, applicability: "machine-applicable" }])).toEqual(["far", "near"]);
  });

  it("leaves any other set by the size of the edit: a word, or a move beside another remedy", () => {
    const word = (title: string, newText: string) => ({ ...move(title, newText), fixId: "opening-datum" });
    expect(titles([word("long", "from start"), word("short", "from end")])).toEqual(["short", "long"]);
    expect(titles([moves[0]!, word("short", "x")])).toEqual(["short", "near"]);
  });

  it("the producer lists by distance, then by the shorter edit", () => {
    const at = (text: string, by?: number) => ({ span: { start: 0, end: 4 }, text, title: text, by });
    const listed = openingMoveFix([at("10450", 850), at("1000", 850), at("4", 5150), at("10440", 840)])!;
    expect(listed.map((f) => f.title)).toEqual(["10440", "1000", "10450", "4"]);
    expect(titles(listed)).toEqual(["10440", "1000", "10450", "4"]);
  });
});

describe("cmdFix pick-one reduction (rankFixes + applyFixes)", () => {
  // `cmdFix` now collects, per diagnostic, only `rankFixes(d.fixes)[0]` — the single
  // top-ranked alternative — before handing the batch to applyFixes. This is the
  // exact composition, exercised on a synthetic diagnostic carrying two
  // mutually-exclusive, OVERLAPPING alternatives (no producer emits two today, so a
  // synthetic is required; we do not add a producer).
  const source = "door at (2500,9000)";
  //              0123456789...
  const collect = (diags: Diagnostic[]): FixSuggestion[] =>
    diags.flatMap((d) => {
      const [chosen] = rankFixes(d.fixes ?? []);
      return chosen ? [chosen] : [];
    });

  it("takes only the top-ranked (smallest-change) alternative per diagnostic", () => {
    const small = sug("zero the y", [edit(14, 18, "0")]); // replace "9000" → "0" (magnitude 5)
    const big = sug("re-attach", [edit(8, 19, "on w1 at 50%")]); // replace "(2500,9000)" (magnitude 23)
    // Give the bigger-change alternative first, to prove ordering (not array position) picks it.
    const collected = collect([{ severity: "warning", message: "off wall", fixes: [big, small] }]);
    expect(collected).toHaveLength(1);
    expect(collected[0]!.title).toBe("zero the y");

    const report = applyFixes(source, collected);
    expect(report.output).toBe("door at (2500,0)");
    expect(report.applied).toHaveLength(1);
    expect(report.skipped).toHaveLength(0); // the losing alternative is never handed to the applier
  });

  it("is byte-identical to the flat pass on a singleton diagnostic", () => {
    const only = sug("zero the y", [edit(14, 18, "0")]);
    const diag: Diagnostic = { severity: "warning", message: "off wall", fixes: [only] };
    // Flat (old) collection vs. the new pick-one collection coincide on a singleton.
    const flat = (diag.fixes ?? []).slice();
    expect(applyFixes(source, collect([diag])).output).toBe(applyFixes(source, flat).output);
  });
});

describe("L1's pick (l1Fixes): the fix cmdFix takes, never every alternative (SR.17)", () => {
  // L1 (`eval/l1.ts`) mirrors cmdFix. It used to hand `applyFixes` every alternative of a
  // diagnostic in array order; `applyFixes` then applied the earliest-starting one and skipped the
  // rest, whatever `rankFixes` said. A pure unit test of the choice: `--l1` itself needs `--live`.
  const source = "door at (2500,9000)";
  const small = sug("zero the y", [edit(14, 18, "0")]);
  const big = sug("re-attach", [edit(8, 19, "on w1 at 50%")]);
  const cmdFixPick = (diags: Diagnostic[]): FixSuggestion[] =>
    diags.flatMap((d) => rankFixes(d.fixes ?? []).slice(0, 1));

  it("takes the top of rankFixes per diagnostic, not the first in array order", () => {
    const diags: Diagnostic[] = [{ severity: "warning", message: "off wall", fixes: [big, small] }];
    expect(l1Fixes(diags)).toEqual([small]);
    const report = applyFixes(source, l1Fixes(diags));
    expect(report.output).toBe("door at (2500,0)");
    expect(report.skipped).toEqual([]);
    // What the flat pass did: the earlier-starting `big` wins and `small` is skipped.
    const flat = applyFixes(source, [big, small]);
    expect(flat.output).toBe("door at on w1 at 50%");
    expect(flat.skipped.map((s) => s.suggestion.title)).toEqual(["zero the y"]);
  });

  it("puts a machine-applicable alternative above a smaller maybe-incorrect one", () => {
    const maybe = sug("maybe", [edit(14, 18, "0")], "maybe-incorrect");
    expect(l1Fixes([{ severity: "warning", message: "m", fixes: [maybe, big] }])).toEqual([big]);
  });

  it("equals cmdFix's pick, keeps diagnostic order, and passes over a diagnostic with no fix", () => {
    const diags: Diagnostic[] = [
      { severity: "warning", message: "none" },
      { severity: "warning", message: "empty", fixes: [] },
      { severity: "warning", message: "two", fixes: [big, small] },
      { severity: "error", message: "one", fixes: [big] },
    ];
    expect(l1Fixes(diags)).toEqual(cmdFixPick(diags));
    expect(l1Fixes(diags)).toEqual([small, big]);
    expect(l1Fixes([])).toEqual([]);
  });

  it("on AF9's two moves (E_OPENING_NIB), picks the one arch fix ranks first, and applies neither", () => {
    // A door 25 mm past a meeting wall: two moves, and the nearer one is the longer edit (`packages/mcp/test/tools.test.ts` drives the same plan through MCP).
    const plan = [
      'plan "nib-two-ways" {',
      "  units mm",
      "  room id=a at (0,0) size 4000x3000",
      "  room id=b at (4000,0) size 3000x3000",
      "  walls from rooms exterior 200 partition 100",
      "  wall id=t partition thickness 100 { (4000,1500) (7000,1500) }",
      "  door between a and b at 1525 from start width 800",
      "}",
      "",
    ].join("\n");
    const nib = compile(plan, { noCache: true }).diagnostics.filter((d) => d.code === "E_OPENING_NIB");
    expect(nib.map((d) => (d.fixes ?? []).map((f) => f.edits[0]!.newText))).toEqual([
      ["at 2050 from start", "at 950 from start"],
    ]);
    const picked = l1Fixes(nib);
    expect(picked.map((f) => f.edits[0]!.newText)).toEqual(["at 2050 from start"]);
    expect(picked).toEqual(cmdFixPick(nib));
    // AF9's moves are maybe-incorrect and L1 applies machine-applicable fixes only (RM-D70 Q2).
    expect(l1Pipeline(plan).fixesApplied).toBe(0);
  });
});
