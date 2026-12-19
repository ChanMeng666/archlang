/**
 * The editor-host example's list of what an edit does to the diagnostics (`tools/editor-host/changes.mjs`,
 * card RM9.215; design `agent-design.md#editor-host`), shown before a confirm: new, fixed, how many
 * unchanged, and what each draft's check left unchecked, from `impact()`'s own `diagnostics` and
 * each draft's `lintWithCoverage()`. Held here: a warning that leaves Bedroom B and reaches
 * Bedroom A lists one new and one fixed, each with its draft and room, though both drafts hold the
 * same codes the same number of times; a comment-only edit and a kept warning list only a count;
 * a check that was skipped or cut short, rules that differ and a draft that does not resolve each
 * get their own note, keep both raw results and list nothing as new or fixed, and the edit is not
 * confirmed on an empty list; a warning on one of two copies drawn by one statement, or filed
 * twice at one span on the upper storey of a stair shaft, cannot be paired and is not netted out;
 * a plan-level diagnostic is listed with no object; the document changed after the preview is not
 * written; and a revert lists the reverse.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, impact, lint, lintWithCoverage } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { NOTES, UNPAIRABLE_CAUSES, diagnosticList, presentDiagnostics } from "../tools/editor-host/changes.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { REASONS, main, openEditor, previewEdit } from "../tools/editor-host/edit.mjs";

type Item = { draft: string; object: string | null; code: string; severity: string; level: number | null };
type Note = { kind: string; cause?: string; draft?: string | null; code?: string; ids?: string[] };
type Raw = { compile: { code?: string }[]; check: { ran: boolean; diagnostics: { code?: string }[] | null } };
type List = {
  compared: boolean;
  new: Item[] | null;
  fixed: Item[] | null;
  unchanged: { count: number } | null;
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
    expect(Object.keys(NOTES).sort()).toEqual(
      ["check-skipped", "check-truncated", "coverage-changed", "not-resolved", "rules-differ", "unpairable"].sort(),
    );
    expect(Object.keys(UNPAIRABLE_CAUSES).sort()).toEqual(["no-element", "same-span", "shared-statement"]);
  });
});

suite("a diagnostic that cannot be tied to one object", () => {
  it("two copies from one statement: impact() calls the move unchanged; the list will not", () => {
    const after = set(row, "win_x", "6500");
    // The warning moves from one copy to the other, and impact() keys both by the statement.
    const r = impact(row, after);
    expect(r.diagnostics.broke).toEqual([]);
    expect(r.diagnostics.healed).toEqual([]);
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

  it("a plan-level diagnostic is listed with no object, and said so", () => {
    const noDoor = independent.replace(/ {2}door id=d_front[^\n]*\n/, "");
    expect(lint(noDoor).map((d) => [d.code, d.span ?? null])).toEqual([["W_NO_ENTRANCE", null]]);
    const l: List = diagnosticList(independent, noDoor);
    expect(l.compared).toBe(true);
    expect(l.new).toContainEqual(expect.objectContaining({ code: "W_NO_ENTRANCE", object: null }));
    expect(l.notes).toContainEqual({
      kind: "unpairable",
      cause: "no-element",
      draft: "candidate",
      code: "W_NO_ENTRANCE",
      level: null,
    });
  }, 60_000);
});

suite("the program", () => {
  it("changes.mjs imports compile, impact and lintWithCoverage from the package root, and nothing else", () => {
    const text = read("changes.mjs");
    const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
    expect(specifiers).toEqual(["@chanmeng666/archlang"]);
    expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
    const root = text.match(/^import \{([^}]*)\} from "@chanmeng666\/archlang"/m)?.[1];
    expect(root?.split(",").map((s) => s.trim())).toEqual(["compile", "impact", "lintWithCoverage"]);
  });
});
