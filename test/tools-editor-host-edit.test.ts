/**
 * The editor-host example's one-number edit (`tools/editor-host/edit.mjs`, card AF48; design
 * `agent-design.md#editor-host`): preview, view, cancel, confirm and revert a door's width through
 * the public `applyLetOverride()` and `impact()`. Held here: of two named 900 mm doors with their
 * own parameters, only the first becomes 1000 mm, read back as 1000 and 900, with a Chinese comment
 * and the same number in other text ahead of it, in LF and in CRLF; the source changes only in the
 * target number and a revert gives the original byte for byte; preview, a view switch and cancel
 * are each shown to write nothing, and a confirm writes once; a shared parameter names the second
 * door and writes nothing, as do a name no one number stands for, a comment inside the value, a
 * candidate that does not draw, an unread parameter, a broken original and a two-storey plan
 * (view-only); a document replaced after the preview (same widths) or after the confirm keeps the
 * later text, and a forged preview confirms nothing; and the program imports only the package root.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, lint } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { REASONS, confirmEdit, main, openEditor, previewEdit, viewPreview } from "../tools/editor-host/edit.mjs";

type Blocked = { reason: string; ids?: string[]; diagnostics?: { code?: string }[] };
type Preview = {
  request: { name: string; value: string; target: string; protect: string[] };
  original: string;
  candidate: string | null;
  change: { name: string; before: string; after: string; span: { start: number; end: number } | null } | null;
  impact: {
    ok: boolean;
    changed: { id?: string; name: string; root: string; why: { via: string; name: string }[] }[];
    held: unknown[];
    lock: { ok: boolean; checked: boolean; locked: string[]; violations: { id: string }[]; refused: { id: string }[] };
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
const SESSION = ["independent.arch", "shared.arch", "comment-in-value.arch", "reassigned.arch", "two-storey.arch"];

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
function refused(src: string, ask: object = ASK): Preview {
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
  }, 60_000);

  it("a candidate that does not draw", () => {
    const p = refused(independent, { ...ASK, value: "4000" });
    expect(p.blocked).toEqual([
      { reason: "candidate-cannot-draw", diagnostics: [expect.objectContaining({ code: "E_OPENING_NIB" })] },
      { reason: "new-diagnostics", diagnostics: [expect.objectContaining({ code: "E_OPENING_NIB" })] },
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

  it("a malformed request: the target is also protected", () => {
    expect(reasons(refused(independent, { ...ASK, protect: ["d_front"] }))).toContain("request");
  }, 60_000);

  it("an original that does not draw", () => {
    const broken = independent.slice(0, independent.lastIndexOf("}"));
    expect(reasons(refused(broken))).toEqual(["original-cannot-draw", "not-a-parameter"]);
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

  it("imports applyLetOverride, compile and impact from the package root, this host, and Node's modules", () => {
    const text = read("edit.mjs");
    const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
    expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
    for (const s of specifiers)
      expect(s === "@chanmeng666/archlang" || s === "./host.mjs" || s!.startsWith("node:"), s).toBe(true);
    const root = text.match(/^import \{([^}]*)\} from "@chanmeng666\/archlang"/m)?.[1];
    expect(root?.split(",").map((s) => s.trim())).toEqual(["applyLetOverride", "compile", "impact"]);
  });

  it.skipIf(!existsSync("dist/index.js"))(
    "runs as a process against the built package",
    () => {
      const r = spawnSync(
        process.execPath,
        [
          "edit.mjs",
          "--set",
          "front_w=1000",
          "--target",
          "d_front",
          "--protect",
          "d_inner",
          ...SESSION.map((f) => `example/doors/${f}`),
        ],
        { cwd: "tools/editor-host", encoding: "utf8" },
      );
      expect(r.status).toBe(1);
      expect(r.stdout).toBe(doors("session.txt"));
    },
    60_000,
  );
});
