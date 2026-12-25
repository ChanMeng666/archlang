/** Editing one room width preserves every other byte and refuses stale or ambiguous inputs. */
import { expect, it } from "vitest";
import { compile } from "../src/compile.js";
import { describeSource } from "../src/describe.js";
import { edit, type EditResult } from "../src/edit.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { impact } from "../src/impact.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import {
  flood,
  invalidBindings,
  parameter,
  readers,
  room,
  sameWords,
  sketch,
  targets,
  viaRefusals,
} from "./tables/edit.js";

const plan = (body: string) => `plan "Edit" { ${body} }`;
const parent = plan(room);
const request = { room: "r", old: "3000", set: "size.w=3200" };

function rejected(result: EditResult, reason: string) {
  expect(result).toMatchObject({ ok: false, written: false, reason });
  for (const key of ["source", "span", "span_unit", "replacement", "patch", "output_hash"]) {
    expect(result).not.toHaveProperty(key);
  }
}

for (const [form, prefix, suffix] of [
  ["compact", 'plan "Edit" { room id=room_3 at (3000,0) size ', 'x4000 label "3000" }'],
  [
    "separate",
    '\uFEFF# 玄关 🏠 3000\r\nplan "中文" {\r\n  let h=4000\r\n' +
      '  room id=room_3 at (3000,0) label "3000" size # 3000\r\n  ',
    " # 3000 x 3000\r\n  x # 3000\r\n  h\r\n}\r\n",
  ],
  ["height reference", 'plan "Edit" { let h=3000 room id=room_3 at (0,0) size ', " x h }"],
  ["half joined", 'plan "Edit" { room id=room_3 at (0,0) size ', "x 4000 }"],
  ["second room", 'plan "Edit" { room id=Room_3 at (0,0) size 3000x4000 room id=room_3 at (0,4000) size ', "x4m }"],
] as const) {
  it(`edits the ${form} width and reverses it in parent UTF-8 bytes`, () => {
    const source = prefix + "3000" + suffix;
    const result = edit(source, source, { ...request, room: "room_3", set: "size.w=12500" });
    expect(result).toEqual({
      ok: true,
      written: false,
      target: { room: "room_3", field: "size.w" },
      span: { start: Buffer.byteLength(prefix), end: Buffer.byteLength(prefix + "3000") },
      span_unit: "utf8-byte",
      old: "3000",
      replacement: "12500",
      source: prefix + "12500" + suffix,
      before_mm: 3000,
      after_mm: 12500,
      impact: impact(source, prefix + "12500" + suffix),
      locks: { requested: false },
    });
    if (!result.ok) return;
    const { start, end } = result.span;
    const bytes = Buffer.from(source);
    const old = bytes.subarray(start, end);
    expect(old.toString()).toBe("3000");
    const edited = Buffer.from(result.source);
    const tail = edited.subarray(start + Buffer.byteLength(result.replacement));
    expect(Buffer.concat([edited.subarray(0, start), old, tail])).toEqual(bytes);
    const inverse = edit(result.source, result.source, { room: "room_3", old: "12500", set: "size.w=3000" });
    expect(inverse).toMatchObject({ ok: true, source });
  });
}

it("checks the entire draft first, then the exact old spelling at the target", () => {
  const changed = `# 3000 🏠\r\n${parent}`;
  rejected(edit(changed, parent, request), "changed-draft");
  rejected(edit(changed, parent, { ...request, old: "4000" }), "changed-draft");
  rejected(edit(parent, parent, { ...request, old: "4000" }), "changed-number");
  const padded = parent.replace("3000", "03000");
  rejected(edit(padded, padded, request), "changed-number");
  expect(edit(padded, padded, { ...request, old: "03000" })).toMatchObject({ ok: true, old: "03000" });
});

for (const [body, id, reason, code] of targets) {
  it(`refuses ${id} in ${body} as ${reason}`, () => {
    const source = plan(body);
    const result = edit(source, source, { ...request, room: id });
    rejected(result, reason);
    // The one bare reason a caller could not act on says what can be edited (RM9.548); the rest are as they were.
    expect("error" in result && result.error).toBe(
      reason === "unsupported-shape" && "only a rectangle with its own `at` and `size` can be edited",
    );
    if (code) {
      expect(result).toMatchObject({ side: "parent" });
      if (!result.ok) expect(result.diagnostics).toContainEqual(expect.objectContaining({ code }));
    }
    if (reason === "parameter") {
      expect(result).toMatchObject({ parameter: "p" });
      const start = source.indexOf("p x");
      const number = source.indexOf("3000");
      expect(edit(source, source, { ...request, via: "p" })).toEqual({
        ok: true,
        written: false,
        target: { room: "r", field: "size.w", via: "p" },
        reads: [{ kind: "room", reported: true, line: 2, span: { start, end: start + 1 } }],
        span: { start: number, end: number + 4 },
        span_unit: "utf8-byte",
        old: "3000",
        replacement: "3200",
        source: source.replace("let p=3000", "let p=3200"),
        before_mm: 3000,
        after_mm: 3200,
        impact: impact(source, source.replace("let p=3000", "let p=3200")),
        locks: { requested: false },
      });
    }
  });
}

it("refuses via on a literal, other paths, unchanged widths and out-of-range widths", () => {
  rejected(edit(parent, parent, { ...request, via: "p" }), "unexpected-via");
  // Both the width and the right height as the old number: neither may read as a changed one.
  for (const old of ["3000", "4000"]) {
    rejected(edit(parent, parent, { ...request, old, set: "size.h=3200" }), "unsupported-field");
  }
  // Like every later refusal it names the side and hands on what the compiler said, even of a broken draft.
  for (const [body, codes] of [
    [room, []],
    [`${room} accTitle "a" accTitle "b"`, ["W_DUP_ACC_METADATA"]],
    ["room id=r at (0,0) size 3000", ["E_PARSE", "W_EMPTY_PLAN"]],
  ] as const) {
    const source = plan(body);
    const result = edit(source, source, { ...request, set: "size.h=3200" });
    rejected(result, "unsupported-field");
    expect(result).toMatchObject({ side: "parent" });
    expect(!result.ok && result.diagnostics?.map((d) => d.code)).toEqual(codes);
  }
  rejected(edit(parent, parent, { ...request, set: "size.w=3000" }), "unchanged");
  rejected(edit(parent, parent, { ...request, set: "size.w=03000" }), "unchanged");
  rejected(edit(parent, parent, { ...request, set: `size.w=${MODEL_RANGE_MM + 1}` }), "out-of-range");
});

it("requires both spellings to be plain positive integers in mm", () => {
  for (const value of ["", "0", "-1", "+1", "1.0", "3m", "3200mm", "3e3", " 1", "1\n", "1+1", "3200 # comment"]) {
    rejected(edit(parent, parent, { ...request, set: `size.w=${value}` }), "invalid-literal");
  }
  for (const old of ["3m", "3000.0", "3000mm", "10ft", "118in"]) {
    const source = parent.replace("3000", old);
    rejected(edit(source, source, { ...request, old }), "invalid-literal");
  }
});

it("rejects lone surrogates even in trivia", () => {
  for (const half of ["\uD800", "\uDFFF"]) {
    const source = `${parent} # ${half}`;
    rejected(edit(source, source, request), "invalid-text");
  }
});

it("checks achieved width on both sides of a snapped edit", () => {
  const source = plan(`grid 100 ${room}`);
  const snapped = source.replace("3000", "3001");
  const before = edit(snapped, snapped, { ...request, old: "3001" });
  const after = edit(source, source, { ...request, set: "size.w=3201" });
  rejected(before, "grid-snapped");
  expect(before).toMatchObject({ side: "parent" });
  rejected(after, "grid-snapped");
  expect(after).toMatchObject({ side: "candidate" });
});

it("accepts the maximum width only where the resulting geometry still compiles", () => {
  const limit = { ...request, set: `size.w=${MODEL_RANGE_MM}` };
  expect(edit(parent, parent, limit)).toMatchObject({ ok: true, after_mm: MODEL_RANGE_MM });
  const offset = parent.replace("(0,0)", "(100,0)");
  const result = edit(offset, offset, limit);
  rejected(result, "compile-error");
  expect(result).toMatchObject({ side: "candidate", diagnostics: [{ code: "E_OUT_OF_RANGE" }] });
});

it("stops an oversized text pass without returning a patch", () => {
  const source = `${parent} #${"x".repeat(MAX_EVAL_STEPS)}`;
  rejected(edit(source, source, request), "step-limit");
}, 10_000);

const named = { ...request, via: "p" };
const direct = plan(parameter);

it("names the actual binding when via differs, even if the other number matches", () => {
  const source = plan(`let P=3000\n${parameter}`);
  for (const via of ["P", "", "p ", "p\n", "p # comment"]) {
    const result = edit(source, source, { ...named, via });
    rejected(result, "via-mismatch");
    expect(result).toMatchObject({ parameter: "p", side: "parent" });
  }
});

for (const [body, reason] of viaRefusals) {
  it(`refuses via p as ${reason} in ${body}`, () => {
    const source = plan(body);
    rejected(edit(source, source, named), reason);
  });
}

for (const value of invalidBindings) {
  it(`rejects the binding let p=${value} even if old matches its spelling`, () => {
    const source = direct.replace("3000", value);
    rejected(edit(source, source, { ...named, old: value }), "expression");
  });
}

it("checks injected trivia and the achieved parameter width in both drafts", () => {
  for (const value of ["3200 # comment", "3200\n", "32\n00", "3200mm"]) {
    rejected(edit(direct, direct, { ...named, set: `size.w=${value}` }), "invalid-literal");
  }
  const source = plan(`grid 100\n${parameter}`);
  const snapped = source.replace("3000", "3001");
  const before = edit(snapped, snapped, { ...named, old: "3001" });
  const after = edit(source, source, { ...named, set: "size.w=10301" });
  rejected(before, "grid-snapped");
  rejected(after, "grid-snapped");
  expect(before).toMatchObject({ side: "parent" });
  expect(after).toMatchObject({ side: "candidate", reads: [{ span: { start: source.indexOf("p x") } }] });
});

/** The kind of row that answers for a read. A strip has none of its own: its rooms have. */
const rowKind = (kind: string): string => (kind === "strip" ? "room" : kind);

for (const [kind, body, changed, held] of readers) {
  it(`measures the ${kind} reader in ${body}`, () => {
    const source = plan(`${parameter}\n${body}\n`);
    const copy = source.replace("let p=3000", "let p=3200");
    const report = impact(source, copy);
    expect(report.ok).toBe(true);
    expect(report.changed).toContainEqual(expect.objectContaining({ id: "r", change: "resized" }));
    expect(report.changed.filter((e) => e.id !== "r").map((e) => e.kind)).toEqual(changed ? [changed] : []);
    expect(report.held).toEqual(
      held ? [{ name: held, id: held, kind, because: [{ via: "param", name: "p", change: "3000 → 3200" }] }] : [],
    );
    const result = edit(source, source, named);
    const reported = changed === rowKind(kind) || held !== undefined;
    const start = source.indexOf(body) + body.search(/\bp\b/);
    expect(result.reads).toEqual([
      { kind: "room", reported: true, line: 2, span: { start: source.indexOf("p x"), end: source.indexOf("p x") + 1 } },
      { kind, reported, line: 3, span: { start, end: start + 1 } },
    ]);
    if (reported) expect(result).toMatchObject({ ok: true, written: false, source: copy });
    else {
      rejected(result, kind === "unknown" ? "unread-word" : "unreported-read");
      expect(result).toMatchObject({ parameter: "p", line: 3, side: "parent" });
    }
  }, 10_000);
}

it("never calls a read reported when impact has no row for what it moved a little", () => {
  let accepted = 0;
  let wallsRefused = 0;
  for (const [, body] of readers) {
    const source = plan(`${parameter}\n${body}\n`);
    for (const width of [2990, 2995, 3005, 3010]) {
      const result = edit(source, source, { ...named, set: `size.w=${width}` });
      if (!result.impact) continue;
      if (result.ok) accepted++;
      else {
        rejected(result, "unreported-wall");
        wallsRefused++;
      }
      // The room itself is on line 2. Everything else answers with a row of its own.
      const rows = [...result.impact.changed, ...result.impact.held].filter((row) => row.id !== "r");
      for (const read of result.reads!) {
        if (read.line === 2) continue;
        expect([body, width, read.reported]).toEqual([
          body,
          width,
          rows.some((row) => row.kind === rowKind(read.kind)),
        ]);
      }
    }
  }
  expect(accepted).toBeGreaterThan(80);
  expect(wallsRefused).toBeGreaterThan(0);
}, 30_000);

for (const [what, body, word, line] of sameWords) {
  it(`names the word when the parameter's name is also ${what}`, () => {
    const source = plan(body);
    const old = { ...request, via: word };
    const result = edit(source, source, old);
    rejected(result, "unread-word");
    expect(result).toMatchObject({ word, parameter: word, line, side: "parent" });
    const read = result.reads?.find((r) => r.kind === "unknown");
    expect(read).toMatchObject({ reported: false, line });
    expect(source.slice(read!.span.start, read!.span.end)).toBe(word);
    // With a name of its own the parameter can be edited.
    const own = source.replace(`let ${word}`, "let q").replace(`size ${word} x`, "size q x");
    expect(edit(own, own, { ...old, via: "q" })).toMatchObject({ ok: true });
  });
}

it("says that warnings went unlisted, not that the parameter is ambiguous", () => {
  const flooded = plan(parameter + flood);
  const result = edit(flooded, flooded, named);
  rejected(result, "diagnostic-limit");
  expect(result).toMatchObject({ side: "parent" });
  expect(!result.ok && result.diagnostics?.at(-1)?.code).toBe("W_DIAGNOSTIC_LIMIT");
  // Up to the limit nothing is hidden, and a literal width needs no parameter to be safe.
  const listed = plan(parameter + "\n" + 'accTitle "a"\n'.repeat(501));
  expect(edit(listed, listed, named)).toMatchObject({ ok: true });
  const literal = plan(room + flood);
  expect(edit(literal, literal, request)).toMatchObject({ ok: true });
  // What is known to be ambiguous still says so.
  for (const body of ["height p height 4000", "p=3000", "component c(p) {}"]) {
    const source = plan(`${parameter}\n${body}${flood}`);
    rejected(edit(source, source, named), "ambiguous-parameter");
  }
});

it("distinguishes an embedded condition from the room that holds its result", () => {
  const source = plan(parameter + '\nroom id=b at (0,5000) size 4000x4000 label "{if p > 0 { 1 } else { 2 }}"');
  const report = impact(source, source.replace("3000", "3200"));
  expect(report.ok).toBe(true);
  expect(report.changed.map((e) => e.id)).toEqual(["r"]);
  expect(report.held.map((e) => e.id)).toEqual(["b"]);
  const result = edit(source, source, named);
  rejected(result, "unreported-read");
  expect(result).toMatchObject({
    line: 3,
    reads: [
      { kind: "room", reported: true },
      { kind: "room", reported: false },
    ],
  });
});

it("lists all reads in parent order and identifies the first uncovered line", () => {
  const source =
    '\uFEFF# 玄关 🏠\r\nplan "X" {\r\nlet p=3000\r\naxes { x at 0,\r\n p }\r\n' +
    'room id=r at (0,0) label "p {p}" size p x p\r\nif p > 0 { } }';
  const result = edit(source, source, named);
  rejected(result, "unreported-read");
  expect(result).toMatchObject({ line: 5, parameter: "p" });
  expect(result.reads?.map(({ kind, line, reported }) => [kind, line, reported])).toEqual([
    ["axes", 5, false],
    ["room", 6, true],
    ["room", 6, true],
    ["room", 6, true],
    ["if", 7, false],
  ]);
  const bytes = Buffer.from(source);
  for (const { span } of result.reads ?? []) expect(bytes.subarray(span.start, span.end).toString()).toBe("p");
});

it("retains references on both sides of the write and reverses a length change in UTF-8", () => {
  const prefix =
    '\uFEFF# 玄关 🏠 p 03000\r\nplan "p" {\r\ncomponent c() { column id=b at (p,0) size 200x200 }\r\nlet p =\t';
  const suffix = ' # 03000 p\r\nroom id=r at (0,0) size p x 4000 label "中文 p {p}"\r\nc()\r\n}\r\n';
  const source = prefix + "03000" + suffix;
  const result = edit(source, source, { ...named, old: "03000" });
  expect(result).toMatchObject({
    ok: true,
    written: false,
    source: prefix + "3200" + suffix,
    old: "03000",
    replacement: "3200",
    target: { room: "r", field: "size.w", via: "p" },
    span_unit: "utf8-byte",
    span: { start: Buffer.byteLength(prefix), end: Buffer.byteLength(prefix) + 5 },
    before_mm: 3000,
    after_mm: 3200,
  });
  if (!result.ok) return;
  const bytes = Buffer.from(source);
  const offsets = [bytes.indexOf("(p,") + 1, bytes.indexOf("p x"), bytes.indexOf("{p}") + 1];
  expect(result.reads?.map((r) => r.span)).toEqual(offsets.map((start) => ({ start, end: start + 1 })));
  const edited = Buffer.from(result.source);
  const { start, end } = result.span;
  expect(Buffer.concat([edited.subarray(0, start), bytes.subarray(start, end), edited.subarray(start + 4)])).toEqual(
    bytes,
  );
  expect(edit(result.source, result.source, { ...named, old: "3200", set: "size.w=03000" })).toMatchObject({
    ok: true,
    source,
  });
});

it("changes only split in the traced sketch and measures all three rooms", () => {
  const result = edit(sketch, sketch, { ...request, room: "r_hall", via: "split" });
  expect(result).toMatchObject({ ok: true, source: sketch.replace("split = 3000", "split = 3200") });
  if (!result.ok) return;
  const widths = (src: string) => Object.fromEntries(describeSource(src, {}).rooms.map((r) => [r.id, r.bbox.w]));
  expect(widths(sketch)).toEqual({ r_main: 5400, r_hall: 3000, r_bath: 2400 });
  expect(widths(result.source)).toEqual({ r_main: 5400, r_hall: 3200, r_bath: 2200 });
  expect(result.reads?.map((r) => r.span)).toEqual(
    Array.from(sketch.matchAll(/split/g))
      .slice(1)
      .map(({ index }) => ({ start: index, end: index! + 5 })),
  );
}, 10_000);

it("isolates the parameter walk from a caller's meter and bounds a long scan", () => {
  const outer = withStepMeter(MAX_EVAL_STEPS, () => edit(direct, direct, named));
  expect(outer).toMatchObject({ used: MAX_EVAL_STEPS, value: { ok: true } });
  const long = direct + " #" + "x".repeat(Math.floor(MAX_EVAL_STEPS / 10));
  rejected(edit(long, long, named), "step-limit");
}, 10_000);

it("does not take its steps from a caller that has none left, nor spend the caller's", () => {
  for (const [source, asked] of [
    [parent, request],
    [direct, named],
  ] as const) {
    const alone = edit(source, source, asked);
    const outer = withStepMeter(MAX_EVAL_STEPS, () => edit(source, source, asked));
    expect(outer).toEqual({ used: MAX_EVAL_STEPS, value: alone });
    const field = withStepMeter(MAX_EVAL_STEPS, () => edit(source, source, { ...asked, set: "size.h=1" }));
    expect(field).toMatchObject({ used: MAX_EVAL_STEPS, value: { reason: "unsupported-field" } });
  }
});

it("does not pay for the drawing of a plan that compiles", () => {
  // Matching a written diameter with the automatic one reads the room's id: about 2,000 steps each here.
  const round = "c".repeat(1000);
  const source = plan(
    `dims auto ${room} room id=${round} circle at (20000,0) radius 1500 for i in 0..1400 { dim diameter ${round} }`,
  );
  expect(compile(source).errors).toEqual([]);
  const drawn = withStepMeter(0, () => compile(source, { noCache: true }));
  expect(drawn).toHaveProperty("value");
  // One drawing fits a budget. The edit makes two.
  expect(2 * drawn.used).toBeGreaterThan(MAX_EVAL_STEPS);
  expect(edit(source, source, request)).toMatchObject({ ok: true, after_mm: 3200 });
}, 30_000);
