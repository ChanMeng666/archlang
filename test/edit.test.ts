/** Editing one room width preserves every other byte and refuses stale or ambiguous inputs. */
import { expect, it } from "vitest";
import { edit, type EditResult } from "../src/edit.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { room, targets } from "./tables/edit.js";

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
    if (code) {
      expect(result).toMatchObject({ side: "parent" });
      if (!result.ok) expect(result.diagnostics).toContainEqual(expect.objectContaining({ code }));
    }
    if (reason === "parameter") {
      expect(result).toMatchObject({ parameter: "p" });
      rejected(edit(source, source, { ...request, via: "p" }), "parameter");
    }
  });
}

it("refuses via on a literal, other paths, unchanged widths and out-of-range widths", () => {
  rejected(edit(parent, parent, { ...request, via: "p" }), "unexpected-via");
  // Both the width and the right height as the old number: neither may read as a changed one.
  for (const old of ["3000", "4000"]) {
    rejected(edit(parent, parent, { ...request, old, set: "size.h=3200" }), "unsupported-field");
  }
  rejected(edit(parent, parent, { ...request, set: "size.w=3000" }), "unchanged");
  rejected(edit(parent, parent, { ...request, set: "size.w=03000" }), "unchanged");
  rejected(edit(parent, parent, { ...request, set: `size.w=${MODEL_RANGE_MM + 1}` }), "out-of-range");
});

it("requires both spellings to be plain positive integers in mm", () => {
  for (const value of ["", "0", "-1", "+1", "1.0", "3m", "3200mm", "3e3", " 1", "1\n", "1+1", "3200 # comment"]) {
    rejected(edit(parent, parent, { ...request, set: `size.w=${value}` }), "invalid-literal");
  }
  for (const old of ["3m", "3000.0", "3000mm"]) {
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
