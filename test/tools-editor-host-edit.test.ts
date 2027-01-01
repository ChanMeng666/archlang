/**
 * The editor-host example's one-number edit (`tools/editor-host/edit.mjs`, card AF48; design
 * `agent-design.md#editor-host`): preview, view, cancel, confirm and revert a door's width through
 * the public `applyLetOverride()` and `impact()`. Held here: of two named 900 mm doors with their
 * own parameters, only the first becomes 1000 mm, read back as 1000 and 900, with a Chinese comment
 * and the same number in other text ahead of it, in LF and in CRLF; the source changes only in the
 * target number and a revert gives the original byte for byte; preview, a view switch and cancel
 * are each shown to write nothing, and a confirm writes once; a shared parameter names the second
 * door and writes nothing, as do a name no one number stands for, a comment or an expression in
 * the old or the new value, the same value again, a candidate that does not draw, a keep it breaks
 * (hard, soft or advisory) or that names the door, an element that holds still, an unread
 * parameter, a target that is not a door's width, a door that moves as it widens, a keep the edit
 * adds or removes, a malformed request, a broken original and a two-storey plan (view-only); a document replaced after the preview (same widths) or after the
 * confirm keeps the later text, a forged, malformed or missing preview confirms nothing, and a
 * revert reads its own copy of what was written, not the object it handed out; and the program imports only
 * the package root, and runs as a process against the source (`src/index.ts`, read from the process), with no build.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { entriesRun } from "./helpers/entry-loaded.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import {
  REASONS,
  confirmEdit,
  main,
  openEditor,
  presentPreview,
  previewEdit,
  readsOf,
  revertEdit,
  viewPreview,
  // @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
} from "../tools/editor-host/edit.mjs";

type Blocked = { reason: string; ids?: string[]; diagnostics?: { code?: string }[] };
type Preview = {
  request: { name: string; value: string; target: string; protect: string[] };
  original: string;
  candidate: string | null;
  change: { name: string; before: string; after: string; span: { start: number; end: number } | null } | null;
  impact: {
    ok: boolean;
    changed: { id?: string; name: string; change: string; root: string; why: { via: string; name: string }[] }[];
    held: unknown[];
    lock: { ok: boolean; checked: boolean; locked: string[]; violations: { id: string }[]; refused: { id: string }[] };
    keeps?: unknown;
  } | null;
  blocked: Blocked[];
  confirmable: boolean;
};
type Done = { ok: boolean; written: boolean; reason?: string; original?: string | null; candidate?: string };

const dir = new URL("../tools/editor-host/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const doors = (f: string): string => read(`example/doors/${f}`);
const independent = doors("independent.arch");
const crlf = (s: string): string => s.replace(/\n/g, "\r\n");
const ASK = { name: "front_w", value: "1000", target: "d_front", protect: ["d_inner"] };
const SESSION = [
  "independent.arch",
  "shared.arch",
  "comment-in-value.arch",
  "reassigned.arch",
  "two-storey.arch",
  "kept-equal.arch",
];
/** `independent.arch` with `extra` added as the plan's last lines. */
const withLines = (extra: string): string => independent.replace(/\n\}\n$/, `\n${extra}\n}\n`);

/** A document store that counts its writes, and that someone else can replace. */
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

/** Each door's width, read back from the plan by `describe()`, independently of the host. */
const widths = (src: string): Record<string, number> =>
  Object.fromEntries(describe(src).doors.map((d) => [d.id, d.width as number]));
const reasons = (p: Preview): string[] => p.blocked.map((b) => b.reason);

suite("one door changes and the other does not", () => {
  for (const [eol, src] of [
    ["LF", independent],
    ["CRLF", crlf(independent)],
  ] as const) {
    it(`${eol}: the first door reads 1000, the second 900, and revert gives the original back`, () => {
      expect(widths(src)).toEqual({ d_front: 900, d_inner: 900 });
      const store = storeOf(src);
      const editor = openEditor(store);
      const p: Preview = editor.preview(ASK);
      expect(p.blocked).toEqual([]);
      expect(p.confirmable).toBe(true);
      expect(store.writes).toBe(0);

      const done: Done = editor.confirm();
      expect(done).toMatchObject({ ok: true, written: true });
      expect(store.writes).toBe(1);
      expect(widths(store.text)).toEqual({ d_front: 1000, d_inner: 900 });
      expect(lint(store.text)).toEqual([]);

      const back: Done = editor.revert();
      expect(back).toEqual({ ok: true, written: true });
      expect(store.writes).toBe(2);
      expect(Buffer.from(store.text).equals(Buffer.from(src))).toBe(true);
      expect(editor.revert()).toMatchObject({ written: false, reason: "nothing-to-revert" });
      expect(store.writes).toBe(2);
    }, 60_000);

    it(`${eol}: the source differs only in the target number, which string search would not find`, () => {
      const p: Preview = previewEdit(src, ASK);
      const { start, end } = p.change!.span!;
      expect(src.slice(start, end)).toBe("900");
      expect(p.candidate).toBe(`${src.slice(0, start)}1000${src.slice(end)}`);
      // The same number stands earlier, in a comment and a label: the first "900" is not the parameter.
      expect(src.indexOf("900")).toBeLessThan(start);
      expect(src.slice(0, start).split("900").length - 1).toBeGreaterThanOrEqual(2);
      expect(src.slice(0, start)).toContain("前门宽度");
      expect(p.candidate!.split("\r\n").length).toBe(src.split("\r\n").length);
    }, 60_000);
  }

  it("a byte order mark and a missing last newline stay as they were", () => {
    for (const src of [`\uFEFF${independent}`, independent.trimEnd(), `\uFEFF${crlf(independent).trimEnd()}`]) {
      const store = storeOf(src);
      const editor = openEditor(store);
      expect(editor.preview(ASK).blocked).toEqual([]);
      expect(editor.confirm()).toMatchObject({ written: true });
      expect(store.text).toBe(src.replace("let front_w = 900", "let front_w = 1000"));
      expect(editor.revert()).toEqual({ ok: true, written: true });
      expect(store.text).toBe(src);
    }
  }, 60_000);

  it("the impact the preview keeps: only the target changed, through this parameter, and the protected door was checked", () => {
    const p: Preview = previewEdit(independent, ASK);
    const r = p.impact!;
    expect(r.ok).toBe(true);
    expect(r.changed.map((c) => [c.id, c.root, c.why.map((w) => `${w.via}:${w.name}`)])).toEqual([
      ["d_front", "let", ["param:front_w"]],
    ]);
    expect(r.held).toEqual([]);
    expect(r.lock).toMatchObject({ ok: true, checked: true, locked: ["d_inner"], violations: [], refused: [] });
  }, 60_000);
});

suite("preview, a view switch and cancel each write nothing", () => {
  it("a preview reads the document and writes nothing", () => {
    const store = storeOf(independent);
    openEditor(store).preview(ASK);
    expect(store.writes).toBe(0);
    expect(store.text).toBe(independent);
  }, 60_000);

  it("switching between the original and the candidate writes nothing", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    const p: Preview = editor.preview(ASK);
    for (let i = 0; i < 3; i++) {
      const o = editor.view("original");
      const c = editor.view("candidate");
      expect(o).toMatchObject({ side: "original", source: independent, state: "clean", written: true });
      expect(c).toMatchObject({ side: "candidate", source: p.candidate, state: "clean", written: false });
      expect(c.svg).not.toBe(o.svg);
      expect(viewPreview(p, "candidate")).toEqual(c);
    }
    expect(store.writes).toBe(0);
    expect(store.text).toBe(independent);
  }, 60_000);

  it("cancel writes nothing and leaves nothing to confirm", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    editor.preview(ASK);
    editor.cancel();
    expect(editor.view("candidate")).toBe(null);
    expect(editor.confirm()).toEqual({ ok: false, written: false, reason: "nothing-to-confirm" });
    expect(store.writes).toBe(0);
    expect(store.text).toBe(independent);
  }, 60_000);
});

/** Preview `src` with `ask`, confirm, and show that nothing was written. */
function refused(src: string, ask: object | null = ASK): Preview {
  const store = storeOf(src);
  const editor = openEditor(store);
  const p: Preview = editor.preview(ask);
  expect(p.confirmable).toBe(false);
  const done: Done = editor.confirm();
  expect(done.written).toBe(false);
  expect(done.reason).toBe(p.blocked[0]!.reason);
  expect(store.writes).toBe(0);
  expect(store.text).toBe(src);
  for (const b of p.blocked) expect(REASONS).toContain(b.reason);
  return p;
}

suite("what the host will not write", () => {
  it("a shared parameter: the second door is named, and nothing is written", () => {
    const p = refused(doors("shared.arch"));
    expect(p.blocked).toEqual([
      { reason: "also-changes", ids: ["d_inner"] },
      { reason: "protected-changed", ids: ["d_inner"] },
    ]);
    // Unprotected, the second door is still named.
    expect(refused(doors("shared.arch"), { ...ASK, protect: [] }).blocked).toEqual([
      { reason: "also-changes", ids: ["d_inner"] },
    ]);
  }, 60_000);

  it("a name no one number stands for, or a value that is not a number", () => {
    const re = refused(doors("reassigned.arch"));
    expect(reasons(re)).toEqual(["not-a-parameter"]);
    expect(re.blocked[0]!.diagnostics!.map((d) => d.code)).toEqual(["E_SET_OVERRIDE"]);
    expect(reasons(refused(independent, { ...ASK, name: "door_w" }))).toEqual(["not-a-parameter"]);
    expect(reasons(refused(independent, { ...ASK, value: "front_w + 100" }))).toEqual(["not-a-parameter"]);
  }, 60_000);

  it("a value that is more than a number: a comment inside it, or an expression", () => {
    const src = doors("comment-in-value.arch");
    const p = refused(src);
    expect(reasons(p)).toEqual(["not-only-the-number"]);
    // The override replaces the comment with the number: the source would lose it.
    expect(p.change!.before).toBe("# 前门宽度\n    900");
    expect(src).toContain("前门宽度");
    expect(p.candidate).not.toContain("前门宽度");
    const expr = independent.replace("let front_w = 900", "let front_w = 2 * 450");
    expect(widths(expr)).toEqual({ d_front: 900, d_inner: 900 });
    expect(reasons(refused(expr))).toEqual(["not-only-the-number"]);
    // No blank and no comment in it: only the override's refusal to take `2*450` back as a number
    // tells this expression from a number.
    const tight = independent.replace("let front_w = 900", "let front_w = 2*450");
    const pt = refused(tight);
    expect(pt.change!.before).toBe("2*450");
    expect(reasons(pt)).toEqual(["not-only-the-number"]);
  }, 60_000);

  it("a new value with a comment in it: the override lets it through, the host does not", () => {
    for (const value of ["1000 # x", "# note\n1000"]) {
      const p = refused(independent, { ...ASK, value });
      expect(p.change!.after).toBe(value);
      expect(p.candidate).toContain("#");
      expect(reasons(p)).toEqual(["not-only-the-number"]);
    }
  }, 60_000);

  it("the same value again: nothing to write", () => {
    const p = refused(independent, { ...ASK, value: "900" });
    expect(p.blocked).toEqual([{ reason: "no-change" }]);
    expect(p.candidate).toBe(null);
  }, 60_000);

  it("a keep the edit breaks, whatever its grade, and one that names the door", () => {
    const kept = doors("kept-equal.arch");
    expect(widths(kept)).toEqual({ d_front: 900, d_inner: 900 });
    const hard = refused(kept);
    expect(hard.blocked).toEqual([
      { reason: "new-findings", codes: ["W_KEEP_VIOLATED"] },
      {
        reason: "keep-broken",
        keeps: [expect.objectContaining({ keep: "equal width d_front d_inner", grade: "hard" })],
      },
    ]);
    // impact() reports a broken keep under keeps, never under diagnostics, when both sides resolve.
    expect(hard.impact!.ok).toBe(true);
    for (const grade of ["soft", "advisory"]) {
      const src = kept.replace("keep equal width d_front d_inner", `keep equal width d_front d_inner ${grade}`);
      expect(refused(src).blocked).toEqual([
        { reason: "keep-broken", keeps: [expect.objectContaining({ keep: "equal width d_front d_inner", grade })] },
      ]);
    }
    // Still held after the edit, but it names the door: the host does not judge it.
    const offset = refused(withLines("  keep offset d_front from hall.left 1500"));
    expect(offset.blocked).toEqual([
      {
        reason: "keep-touched",
        keeps: [expect.objectContaining({ keep: "offset d_front from hall.left 1500", changed: ["d_front"] })],
      },
    ]);
  }, 60_000);

  it("a keep broken before and after, which one more door misses after (RM9.283)", () => {
    const back = "  door id=d_back on main.right at center width 1400 swing into main";
    const residuals = [
      { target: "d_front", residual_mm: 0 },
      { target: "d_back", residual_mm: 500 },
    ];
    for (const grade of ["soft", "advisory", "hard"]) {
      const src = withLines(`${back}\n  keep equal width d_inner d_front d_back ${grade}`);
      const p = refused(src);
      // impact() keys a broken keep by its largest residual, 500 mm at d_back in both drafts, so it
      // counts the keep unchanged though d_front now misses it by 100 mm too.
      expect(p.impact!.keeps).toMatchObject({ broke: [], held: [], healed: [], unchanged_count: 1 });
      // The one reason against it: before this card the preview could be confirmed.
      expect(p.blocked).toEqual([
        {
          reason: "keep-still-broken",
          keeps: [
            {
              keep: "equal width d_inner d_front d_back",
              grade,
              level: null,
              occurrence: 1,
              before: residuals,
              after: [{ target: "d_front", residual_mm: 100 }, residuals[1]],
            },
          ],
        },
      ]);
    }
    // A keep of three doors broken in both drafts that the edit does not move is no reason to
    // refuse: its residuals are listed, and the same in both.
    const side = "  door id=d_side on main.top at center width 1200 swing into main";
    const still = withLines(`${back}\n${side}\n  keep equal width d_inner d_back d_side soft`);
    const rows = (src: string) => describe(src).keeps?.map((k) => [k.holds, k.residuals]);
    expect(rows(still)).toEqual([
      [
        false,
        [
          { target: "d_back", residual_mm: 500 },
          { target: "d_side", residual_mm: 300 },
        ],
      ],
    ]);
    const p: Preview = openEditor(storeOf(still)).preview(ASK);
    expect(p.blocked).toEqual([]);
    expect(p.confirmable).toBe(true);
  }, 60_000);

  it("an element that reads the parameter but holds still", () => {
    const src = withLines("  window id=w1 on main.top at center width max(front_w, 1200)");
    const p = refused(src);
    expect(p.blocked).toEqual([{ reason: "scope-unproven", ids: ["w1"] }]);
  }, 60_000);

  it("a second reader that impact() has no row for, or that it folds into the door's resize", () => {
    const head = independent.replace("width front_w swing", "width front_w head front_w + 1200 swing");
    const moves = independent.replace("at center width front_w", "at front_w from start width front_w");
    const demolished = "  wall id=w_old partition thickness 100 status demolish { (front_w, 1000) (front_w, 2000) }";
    for (const [name, src] of Object.entries({
      axis: withLines("  axes { x at 0, front_w }"),
      site: withLines("  site { boundary (-1000,-1000) (9000,-1000) (9000,front_w + 5000) (-1000,5000) }"),
      "conditional keep": withLines("  if front_w < 950 { keep equal width d_front d_inner }"),
      "through another let": withLines("  let twice = front_w * 2\n  axes { x at 0, twice }"),
      "demolished wall": withLines(demolished),
      "demolished wall in a component": withLines(`  component old_wall() {\n${demolished}\n  }\n  old_wall()`),
      head,
      moves,
    })) {
      expect(src, name).not.toBe(independent);
      const store = storeOf(src);
      const editor = openEditor(store);
      const p: Preview = editor.preview(ASK);
      // RM9.215: three are refused first by another check, and the read count runs only when nothing
      // else refused, so each of those is held below on its own; the rest only the read count refuses.
      const first: Record<string, string> = {
        "conditional keep": "keep-added-or-removed",
        head: "not-a-door-width",
        moves: "door-moved",
      };
      if (name in first) {
        expect(reasons(p), name).toEqual([first[name]]);
        const reads = readsOf(compile(src).ast, ASK.name, ASK.target);
        expect(reads.all !== 1 || reads.width !== 1, name).toBe(true);
      } else {
        // Nothing else refuses it, so a plan that does not resolve cannot pass for one.
        // An axis has a row since RM9.917, so the move is named; the others have none.
        const axis = src.includes("axes {");
        if (axis) expect(p.blocked, name).toEqual([{ reason: "also-changes", ids: ["2"] }]);
        else expect(reasons(p), name).toEqual(["scope-unproven"]);
      }
      expect(editor.confirm().written, name).toBe(false);
      expect(store.writes, name).toBe(0);
    }
  }, 60_000);

  it("a target that is not a door's width", () => {
    const src = withLines("  let win_w = 1200\n  window id=w1 on main.top at center width win_w");
    const p = refused(src, { ...ASK, name: "win_w", value: "1400", target: "w1" });
    expect(p.impact!.changed.map((c) => c.id)).toEqual(["w1"]);
    expect(p.blocked).toEqual([{ reason: "not-a-door-width", kind: "window", change: "resized" }]);
  }, 60_000);

  it("a candidate that does not draw", () => {
    const p = refused(independent, { ...ASK, value: "4000" });
    expect(p.blocked).toEqual([
      { reason: "candidate-cannot-draw", diagnostics: [expect.objectContaining({ code: "E_OPENING_NIB" })] },
      { reason: "new-diagnostics", diagnostics: [expect.objectContaining({ code: "E_OPENING_NIB" })] },
      // RM9.215: the candidate does not resolve, so the list of what changed cannot be made.
      { reason: "diagnostics-not-compared", notes: ["not-resolved"] },
    ]);
  }, 60_000);

  it("a parameter the target does not read", () => {
    const spare = independent.replace("  let inner_w = 900\n", "  let inner_w = 900\n  let spare_w = 900\n");
    expect(reasons(refused(spare, { ...ASK, name: "spare_w" }))).toEqual(["target-unchanged"]);
    expect(reasons(refused(independent, { ...ASK, name: "inner_w", protect: [] }))).toEqual([
      "target-unchanged",
      "also-changes",
    ]);
  }, 60_000);

  it("a malformed request is refused, never thrown", () => {
    expect(refused(independent, { ...ASK, protect: ["d_front"] }).blocked[0]).toEqual({
      reason: "request",
      field: "target",
    });
    for (const protect of ["d_inner", [1], null, { 0: "d_inner" }])
      expect(refused(independent, { ...ASK, protect }).blocked[0]).toEqual({ reason: "request", field: "protect" });
    expect(refused(independent, null).blocked[0]).toEqual({ reason: "request", field: "target" });
  }, 60_000);

  it("an original that does not draw", () => {
    const broken = independent.slice(0, independent.lastIndexOf("}"));
    expect(reasons(refused(broken))).toEqual(["original-cannot-draw", "not-a-parameter"]);
  }, 60_000);

  it("a door that moves as it widens: its position reads the width", () => {
    const moving = independent.replace(
      "door id=d_front on hall.bottom at center width front_w",
      "door id=d_front on hall.bottom at (600 + front_w / 2) from start width front_w",
    );
    // impact() calls it a resize all the same; the drawn opening shows both jambs did not move alike.
    const p = refused(moving);
    expect(p.impact!.changed.map((c) => [c.id, c.change])).toEqual([["d_front", "resized"]]);
    expect(p.blocked).toEqual([{ reason: "door-moved", ids: ["d_front"] }]);
    // The control: a door that stands at a fixed point widens about it, and is written.
    const fixed = independent.replace(
      "door id=d_front on hall.bottom at center width front_w",
      "door id=d_front on hall.bottom at 1000 from start width front_w",
    );
    expect(previewEdit(fixed, ASK).blocked).toEqual([]);
    // So is the other door, placed between two rooms.
    expect(
      previewEdit(independent, { ...ASK, name: "inner_w", target: "d_inner", protect: ["d_front"] }).blocked,
    ).toEqual([]);
  }, 60_000);

  it("a door between two rooms that moves as it widens: its describe() row says so too", () => {
    const moving = independent.replace(
      "door id=d_inner between hall and main at center width inner_w",
      "door id=d_inner between hall and main at (500 + inner_w / 2) from start width inner_w",
    );
    const p = refused(moving, { ...ASK, name: "inner_w", target: "d_inner", protect: ["d_front"] });
    expect(p.blocked).toEqual([
      { reason: "not-a-door-width", kind: "door", change: "resized", fields: ["centreline_at"] },
      { reason: "door-moved", ids: ["d_inner"] },
    ]);
  }, 60_000);

  it("a door that moves across its wall, or whose wall turns round, as it widens", () => {
    // The wall the door stands in reads the width: it moves 100 mm across, the door with it.
    const across = `plan "Across" {
  units mm
  let front_w = 900
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=w partition thickness 100 { (0, 2000 + front_w) (6000, 2000 + front_w) }
  room id=a at (0,0) size 6000x2900 label "Hall" uses hall
  room id=b at (0,2900) size 6000x3100 label "Living" uses living
  door id=d_in at (3000,0) width 900 wall shell
  door id=d_x at (3000, 2000 + front_w) width front_w wall w
}
`;
    const ask = { name: "front_w", value: "1000", target: "d_x" };
    const pa = refused(across, ask);
    expect(pa.impact!.changed.map((c) => [c.id, c.change])).toEqual([
      ["d_x", "resized"],
      ["w", "moved"],
    ]);
    expect(reasons(pa)).toEqual(["new-findings", "new-diagnostics", "not-a-door-width", "door-moved", "also-changes"]);
    // The wall is written the other way round after the edit: the jambs swap ends, and measured
    // along each draft's own direction they would match.
    const flip = `plan "Flip" {
  units mm
  let front_w = 900
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=w partition thickness 100 { (3000 + (950 - front_w) * 60, 3000) (3000 - (950 - front_w) * 60, 3000) }
  room id=a at (0,0) size 6000x3000 label "Hall" uses hall
  room id=b at (0,3000) size 6000x3000 label "Living" uses living
  door id=d_in at (3000,0) width 900 wall shell
  door id=d_x at (3000, 3000) width front_w wall w
}
`;
    expect(refused(flip, ask).blocked).toEqual([
      { reason: "door-moved", ids: ["d_x"] },
      { reason: "also-changes", ids: ["w"] },
    ]);
  }, 60_000);

  it("a door on a curved wall: its opening has no straight jambs to measure, so it is not written", () => {
    const round = `plan "Round" {
  units mm
  let door_w = 900
  wall id=ring exterior thickness 200 {
    (8000,4000)
    arc (0,4000) radius 4000
    arc (8000,4000) radius 4000
  }
  room id=r circle at (4000,4000) radius 4000 label "Hall" uses hall
  door id=d_round on ring at 25% width door_w
}
`;
    const p = refused(round, { name: "door_w", value: "1000", target: "d_round" });
    // impact() calls it a resize, and its describe() row keeps every other field.
    expect(p.impact!.changed.map((c) => [c.id, c.change])).toEqual([["d_round", "resized"]]);
    expect(p.blocked).toEqual([{ reason: "door-shape-unread", ids: ["d_round"] }]);
  }, 60_000);

  it("a keep the edit adds or removes", () => {
    for (const test of ["front_w > 950", "front_w < 950"]) {
      const src = withLines(`  if ${test} {\n    keep equal width d_front d_inner soft\n  }`);
      expect(refused(src).blocked).toEqual([
        { reason: "keep-added-or-removed", keeps: [expect.objectContaining({ keep: "equal width d_front d_inner" })] },
      ]);
    }
  }, 60_000);

  it("a two-storey plan is view-only, even with nothing protected", () => {
    const src = doors("two-storey.arch");
    const p = refused(src, { ...ASK, protect: [] });
    expect(p.blocked).toEqual([{ reason: "multi-storey", levels: 2 }]);
    // impact() compares the lowest storey, so it sees one door change; the upper one reads front_w too.
    expect(p.impact!.changed.map((c) => c.id)).toEqual(["d_front"]);
    expect(describe(p.candidate!).levels?.map((l) => l.doors.map((d) => d.width))).toEqual([[1000], [1000]]);
    expect(reasons(refused(src))).toEqual(["multi-storey", "protected-unchecked"]);
  }, 60_000);

  it("a plan with one `level` block is not view-only: impact() compares the only storey there is", () => {
    const two = doors("two-storey.arch");
    const one = `${two.slice(0, two.indexOf("  level 2"))}}\n`;
    const p: Preview = previewEdit(one, { ...ASK, protect: [] });
    expect(p.blocked).toEqual([]);
    expect(p.confirmable).toBe(true);
    expect(presentPreview(p)).toMatch(/ · can confirm$/);
  }, 60_000);

  it("a door in a component, or with no id, is written only when its own width reads the parameter", () => {
    const line = independent.match(/^ {2}door id=d_front.*$/m)![0];
    const inside = (params: string, width: string, args: string) =>
      independent.replace(
        line,
        `  component front(${params}) {\n  ${line.replace("width front_w", `width ${width}`)}\n  }\n  front(${args})`,
      );
    // Handed in as an argument, the parameter is read at the call, not in the door's width.
    expect(refused(inside("w", "w", "front_w")).blocked).toEqual([{ reason: "scope-unproven", reads: 1 }]);
    // Read by name inside the component, it is the door's own width.
    expect(previewEdit(inside("", "front_w", ""), ASK).blocked).toEqual([]);
    const unnamed = independent.replace("door id=d_front on", "door on");
    expect(describe(unnamed).doors.map((d) => d.id)).toEqual(["door_1", "d_inner"]);
    expect(refused(unnamed, { ...ASK, target: "door_1" }).blocked).toEqual([{ reason: "scope-unproven", reads: 1 }]);
  }, 60_000);
});

suite("the document is checked again when it is written", () => {
  it("replaced after the preview, with the same widths: the later text stays", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    editor.preview(ASK);
    const later = independent.replace('label "Room"', 'label "Studio"');
    expect(widths(later)).toEqual(widths(independent));
    store.text = later;
    expect(editor.confirm()).toEqual({ ok: false, written: false, reason: "stale" });
    expect(store.writes).toBe(0);
    expect(store.text).toBe(later);
    // The same plan with other line endings is another original too.
    store.text = independent;
    editor.preview(ASK);
    store.text = crlf(independent);
    expect(editor.confirm()).toMatchObject({ written: false, reason: "stale" });
    expect(store.writes).toBe(0);
  }, 60_000);

  it("replaced after the confirm: revert keeps the later text and hands the original back", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    editor.preview(ASK);
    expect(editor.confirm()).toMatchObject({ written: true });
    const later = `${store.text}# edited elsewhere\n`;
    store.text = later;
    expect(editor.revert()).toEqual({ ok: false, written: false, reason: "stale", original: independent });
    expect(store.writes).toBe(1);
    expect(store.text).toBe(later);
  }, 60_000);

  it("a preview changed after the fact confirms nothing", () => {
    const good: Preview = previewEdit(independent, ASK);
    const store = storeOf(independent);
    const forged = { ...good, candidate: independent.replace("let inner_w = 900", "let inner_w = 1000") };
    expect(confirmEdit(store, forged)).toEqual({ ok: false, written: false, reason: "stale" });
    const shared = doors("shared.arch");
    const claimed = { ...previewEdit(shared, ASK), blocked: [], confirmable: true };
    const s2 = storeOf(shared);
    expect(confirmEdit(s2, claimed)).toMatchObject({ written: false, reason: "also-changes" });
    expect(store.writes + s2.writes).toBe(0);
  }, 60_000);

  it("a missing or malformed preview or commit is refused, never thrown", () => {
    const store = storeOf(independent);
    const good: Preview = previewEdit(independent, ASK);
    const nothing = { ok: false, written: false, reason: "nothing-to-confirm" };
    for (const bad of [
      null,
      undefined,
      "x",
      {},
      { original: independent },
      { ...good, request: null },
      { ...good, blocked: null },
    ])
      expect(confirmEdit(store, bad)).toEqual(nothing);
    for (const bad of [null, {}, { original: independent }, { candidate: 1, original: independent }])
      expect(revertEdit(store, bad)).toEqual({ ok: false, written: false, reason: "nothing-to-revert" });
    expect(store.writes).toBe(0);
  }, 60_000);

  it("revert reads its own copy of what was written, not the object the host was handed", () => {
    const store = storeOf(independent);
    const editor = openEditor(store);
    editor.preview(ASK);
    const done = editor.confirm();
    done.original = "tampered";
    done.candidate = store.text.replace("1000", "1100");
    expect(editor.revert()).toEqual({ ok: true, written: true });
    expect(store.text).toBe(independent);
    expect(store.writes).toBe(2);
  }, 60_000);
});

suite("the program", () => {
  it("example/doors/session.txt is what the command prints, and it exits 1 when one file is refused", () => {
    let out = "";
    const code = main(
      [
        "--set",
        "front_w=1000",
        "--target",
        "d_front",
        "--protect",
        "d_inner",
        ...SESSION.map((f) => `tools/editor-host/example/doors/${f}`),
      ],
      (t: string) => {
        out += t;
      },
      () => {},
    );
    expect(out).toBe(doors("session.txt"));
    expect(code).toBe(1);
  }, 60_000);

  it("exits 0 when every file can be confirmed, and 2 on a malformed command", () => {
    const quiet = () => {};
    expect(
      main(
        ["--set", "front_w=1000", "--target", "d_front", "tools/editor-host/example/doors/independent.arch"],
        quiet,
        quiet,
      ),
    ).toBe(0);
    for (const bad of [[], ["--set", "front_w", "--target", "d_front", "x.arch"], ["--set", "front_w=1", "x.arch"]])
      expect(main(bad, quiet, quiet)).toBe(2);
  }, 60_000);

  it("imports applyLetOverride, compile, describe and impact from the package root, this host, and Node's modules", () => {
    const text = read("edit.mjs");
    const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
    expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
    for (const s of specifiers)
      expect(
        s === "@chanmeng666/archlang" || s === "./host.mjs" || s === "./changes.mjs" || s!.startsWith("node:"),
        s,
      ).toBe(true);
    const root = text.match(/^import \{([^}]*)\} from "@chanmeng666\/archlang"/m)?.[1];
    expect(root?.split(",").map((s) => s.trim())).toEqual(["applyLetOverride", "compile", "describe", "impact"]);
  });

  // A case about the process itself: its command-line entry, output and exit code. The package import
  // is redirected to the source, so it does not show that the package's `exports` map resolves.
  // Give the child Vitest's package-root alias as a file URL. A scratch tsconfig can
  // fall through to the self-export in dist/ on Windows, where CI has no build (#1826).
  it("runs as a process against the source, with no build", async () => {
    // The spawn blocks this worker; settle its messages first, and keep the spawn under 60 s.
    await settleWorkerRpc();
    const { result: r, entries } = entriesRun((env) =>
      spawnSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "--import",
          new URL("./helpers/editor-host-source.mjs", import.meta.url).href,
          "edit.mjs",
          "--set",
          "front_w=1000",
          "--target",
          "d_front",
          "--protect",
          "d_inner",
          ...SESSION.map((f) => `example/doors/${f}`),
        ],
        {
          cwd: fileURLToPath(dir),
          encoding: "utf8",
          timeout: 50_000,
          env,
        },
      ),
    );
    expect(r.error).toBeUndefined();
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe(doors("session.txt"));
    expect(r.status).toBe(1);
    // A built dist/ prints the same session: only what the process ran shows the source did it.
    expect(entries).toEqual(["src/index.ts"]);
  }, 120_000);
});

it("names the rooms that lose net area to a wall the same number thickens", () => {
  const source = `plan "Two" {
  let w = 900
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 4000x3000
  walls from rooms exterior 200 partition (w / 9)
  door id=d between a and b at center width w
  door id=e on a.bottom at center width 900
}`;
  const p: Preview = previewEdit(source, { name: "w", value: "990", target: "d", protect: ["e"] });
  expect(p.blocked).toEqual([{ reason: "also-changes", ids: ['the partition between "a" and "b"', "a", "b"] }]);
  expect(presentPreview(p)).toContain("net area of a (10.78 → 10.77 m²), b (10.78 → 10.77 m²)");
});

it("names a room above the lowest storey with its storey", () => {
  const storey = (n: number, partition: string, width: string) => `  level ${n} {
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 4000x3000
  walls from rooms exterior 200 partition ${partition}
  door id=d${n} between a and b at center width ${width}
  }
`;
  const source = `plan "Two" {\n  let w = 900\n${storey(1, "100", "w")}${storey(2, "(w / 9)", "900")}}`;
  const p: Preview = previewEdit(source, { name: "w", value: "990", target: "d1", protect: [] });
  expect(p.blocked.find((b) => b.reason === "also-changes")?.ids).toEqual(["a on storey 2", "b on storey 2"]);
  expect(reasons(p)).toContain("multi-storey");
});
