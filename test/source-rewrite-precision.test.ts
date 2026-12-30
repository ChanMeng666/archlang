/** RM9.770 — source edits keep unrelated number tokens and the facts they determine. */
import { expect, it } from "vitest";
import { relativeRoom } from "../src/cli/refactor-room.js";
import { scaleSource } from "../src/cli/transform.js";
import { lex } from "../src/lexer.js";
import {
  applyFixes,
  compile,
  describe,
  edit,
  finish,
  lint,
  planFromJson,
  planToJson,
  proveWhileFixes,
  refactor,
  repair,
  reroll,
  suggestTopology,
} from "../src/index.js";

const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
const room = "room id=a at (0,0) size 3000x3000";
const shell = "walls from rooms exterior 200 partition 100";
const table = 'furniture id=f table at (0,0) size 450.005000x500 label ""';
const plan = (...body: string[]) => ['plan "P" {', "units mm", ...body, "}", ""].join("\n");

function tokens(source: string) {
  const { tokens, errors } = lex(source);
  expect(errors).toEqual([]);
  return tokens.map((t) => source.slice(t.start, t.end));
}

// Compare with a hand edit, including every spelling inside the statement a fix
// replaces. Positions of following tokens can move. Their text cannot.
function check(before: string, after: string, expected: string, id = "q") {
  expect(after).not.toBe(before);
  expect(tokens(after)).toEqual(tokens(expected));
  expect(compile(after).errors).toEqual([]);
  const fact = (s: string) => {
    const d = describe(s);
    const found = [...d.rooms, ...d.furniture].find((e) => e.id === id);
    expect(found).toBeDefined();
    return JSON.stringify(found);
  };
  expect(fact(after)).toBe(fact(before));
}

let seed = 0x770;
const samples = Array.from({ length: 3 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const tiny = `0.0000000${seed}00`;
  const fraction = `0.00125${seed}0`;
  const binding = `let Q = 1/${fraction} + ${tiny}`;
  const witness = `room id=q at (15000.${seed}0,20000) size (Q + 1200) x 2000 label "书房"`;
  return { binding, witness, fraction, tiny };
});

it.each(samples)(
  "keeps decimal operands through repair and machine fixes ($tiny)",
  ({ binding, witness, fraction }) => {
    const source = (...body: string[]) => plan(binding, witness, ...body);
    const bed = source(wall, "furniture bed at (500,0)");
    check(bed, repair(bed).source, bed.replace("(500,0)", "(500,100)"));

    const door = source(wall, `door at (1500,500) width 1/${fraction}`);
    const off = compile(door).diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL")!;
    check(door, applyFixes(door, off.fixes!).output, door.replace("at (1500,500)", "on w at 37.5%"));

    const dim = source(room, `dim (0,0)->(3000,0) offset 0.5/${fraction}`);
    const inside = lint(dim).find((d) => d.code === "W_DIM_INSIDE")!;
    const swapped = applyFixes(dim, inside.fixes!).output;
    check(dim, swapped, dim.replace("(0,0)->(3000,0)", "(3000,0)->(0,0)"));
    expect(lint(swapped).map((d) => d.code)).not.toContain("W_DIM_INSIDE");
  },
);

it("splices a new placement and its derived rotation without normalizing the other numbers", () => {
  const src = plan(
    "grid 50",
    "wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }",
    'room id=r at (0,0) size 5000x5000 label "WC" uses wc',
    "door id=entry at (1000,0) width 1/0.0011111111111111111 wall exterior hinge left swing in",
    "furniture chest at (2500,4200) size 1000x700",
    "furniture wc in r # master\n anchor bottom # middle\n flush size 400.0000x700.000",
  );
  const result = repair(src);
  const expected = src
    .replace("in r # master\n anchor bottom # middle\n flush", "at (2100, 4200) in r # master\n  # middle\n ")
    .replace("x700.000", "x700.000 rotate 180");
  expect(result.unresolved).toEqual([]);
  expect(result.source).toBe(expected);
  expect(compile(result.source).errors).toEqual([]);
  expect(repair(result.source).changed).toBe(false);
});

it("retains the divisor while clamping a sliding door's open fraction", () => {
  const src = plan(wall, "door sliding on w at 1500 width 1/0.001250 open 2");
  const d = compile(src).diagnostics.find((d) => d.code === "E_DOOR_OPEN_RANGE")!;
  const { output } = applyFixes(src, d.fixes!);
  expect(tokens(output)).toEqual(tokens(src.replace("open 2", "open 1")));
  expect(compile(output).diagnostics).toEqual([]);
  expect(describe(output).doors[0]!.width).toBe(800);
});

it.each(samples)(
  "keeps loop bounds and constant operands in a rerolled body ($tiny)",
  ({ binding, witness, fraction }) => {
    const source = (...body: string[]) => plan(binding, witness, ...body);
    const cols = "column at (i*1000,0) size 300x300";
    const loop = source("let i = 0", "while i < 1/0.001250 / 400 {", cols, "i = i + 1", "}");
    const fixes = proveWhileFixes(loop);
    expect(fixes).toHaveLength(1);
    check(loop, applyFixes(loop, [fixes[0]!.fix]).output, source("for i in 0..1/0.001250 / 400 {", cols, "}"));

    const row = (x: number) => `room at (${x},0) size (1/${fraction}) x 3000`;
    const rows = source(row(0), row(4000), row(8000));
    const proposals = reroll(rows);
    expect(proposals).toHaveLength(1);
    const { span, replacement } = proposals[0]!;
    const out = rows.slice(0, span.start) + replacement + rows.slice(span.end);
    check(rows, out, source(`for i in 0..3 { room at (i*4000,0) size 1/${fraction} x 3000 }`));
    expect(compile(out).svg).toBe(compile(rows).svg);
  },
);

it.each(samples)(
  "changes only the requested fields in edit, transform and refactors ($tiny)",
  ({ binding, witness }) => {
    const src = plan(binding, witness, room);
    const edited = edit(src, src, { room: "a", set: "size.w=3500", old: "3000" });
    if (!edited.ok) throw new Error(edited.reason);
    check(src, edited.source, src.replace("3000x3000", "3500x3000"));
    const scale = plan(binding, table, room.replace("(0,0)", "(3000,0)"));
    const doubled = scaleSource(scale, "2");
    if (!doubled.ok) throw new Error(doubled.reason);
    check(scale, doubled.source, scale.replace("(3000,0) size 3000x3000", "(6000,0) size 6000x6000"), "f");
    const plain = plan(binding, witness, wall);
    const named = plan(binding, witness, "let T = 200", wall.replace("200", "T"));
    const extracted = refactor(plain, { kind: "extract-let", name: "T", literal: "200", at: "all" });
    const inlined = refactor(named, { kind: "inline-let", name: "T" });
    if (!extracted.ok) throw new Error(extracted.reason);
    if (!inlined.ok) throw new Error(inlined.reason);
    check(plain, extracted.source, named);
    check(named, inlined.source, plain);
    const pair = plan(
      binding,
      room,
      "room id=b at (3000,0) size 2200x3000",
      shell,
      "door on a.left at center width 900",
      "door between a and b at center width 900",
    );
    const relative = relativeRoom(pair, "b");
    if (!relative.ok) throw new Error(relative.reason);
    check(pair, relative.source, pair.replace("at (3000,0)", "right-of a align top"), "a");
  },
);

it.each(samples)("checks inserted sheet, furniture and suggestion text ($tiny)", ({ binding, witness }) => {
  const src = plan(binding, witness, room);
  const sheet = finish(src, { only: "sheet" });
  check(
    src,
    sheet.source,
    plan(
      "paper A2 portrait",
      "scale 1:50",
      "dims auto all",
      "schedule rooms",
      binding,
      witness,
      room,
      'title { project "P" }',
    ),
  );
  const remote = table.replace("(0,0)", "(6000,6000)");
  const bedroom = room + " uses bedroom";
  const bare = plan(binding, remote, bedroom, shell);
  const furnished = finish(bare, { only: "furnish" });
  check(
    bare,
    furnished.source,
    plan(
      binding,
      remote,
      "furniture bed in a anchor top-left flush size 1500x2000 rotate 0",
      "furniture wardrobe in a anchor top-right flush size 600x1800 rotate 90",
      bedroom,
      shell,
    ),
    "f",
  );
  const closed = plan(binding, table, room, shell);
  const offer = suggestTopology(closed).find((s) => s.code === "W_NO_ENTRANCE")!;
  expect(lint(closed).map((d) => d.code)).toContain(offer.code);
  const pasted = closed.replace("}", offer.candidates[0]!.insertText + "\n}");
  check(closed, pasted, plan(binding, table, room, shell, "door on exterior at 37.5% width 900"), "f");
  expect(lint(pasted).map((d) => d.code)).not.toContain(offer.code);
});

it.each(samples)("prints resolved Plan JSON numbers without exponents or rounding ($tiny)", ({ tiny, fraction }) => {
  const src = plan(`room id=q at (${tiny},0) size (1/${fraction}) x 3000`);
  const json = planToJson(src).json!;
  const back = planFromJson(JSON.parse(JSON.stringify(json)));
  expect(back.diagnostics).toEqual([]);
  const out = back.source!;
  expect(out).not.toMatch(/\d[eE][+-]?\d/);
  expect(describe(out).rooms[0]!.bbox).toEqual({ x: Number(tiny), y: 0, w: 1 / Number(fraction), h: 3000 });
  expect(JSON.stringify(describe(out).rooms)).toBe(JSON.stringify(describe(src).rooms));
});

it.each(["4000x4000", "4m x 4m"])("preserves placement comments and indentation with size %s", (size) => {
  const source = (piece: string) =>
    plan(
      " wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }",
      `   room id=r at (0,0) size ${size}`,
      " \tfurniture " + piece,
    );
  for (const [piece, from, to] of [
    ["bed in r # master\n anchor top size 1500x2000", "anchor top", "anchor top inset 100"],
    ["counter at (100,3250) size 600x600 rotate # turn\n 0", "\n 0", "\n 270"],
    ["wc in r # master\n anchor top inset # old\n 900 size 400x700", "900 size", "100 size"],
    ["bed at (500, # here\n 0) size 1500x2000", " 0)", " 100)"],
  ] as const) {
    const src = source(piece);
    const fixed = repair(src);
    expect(fixed.source).toBe(src.replace(from, to));
    expect(compile(fixed.source).errors).toEqual([]);
    expect(repair(fixed.source).changed).toBe(false);
  }
});

it.each([
  [0, 500.123456],
  [100, 500],
] as const)("keeps the unmoved axis and signed comments on grid %i", (grid, x) => {
  const src = plan(`grid ${grid}`, wall, "furniture bed at (+500.1234560,- # above\n 10) size 1500x2000");
  const out = repair(src);
  expect(out.source).toBe(src.replace("- # above\n 10)", " # above\n 100)"));
  expect(out.changes[0]!.to).toEqual({ x, y: 100 });
  expect(compile(out.source).errors).toEqual([]);
  expect(repair(out.source).changed).toBe(false);
});

it("rounds only the computed reroll step and proves the rewritten columns", () => {
  const row = (x: string) => `column at (${x},0) size 300x300`;
  const src = plan(...["1100.100", "1300.3", "1500.5"].map(row));
  const proposals = reroll(src);
  expect(proposals).toHaveLength(1);
  const { span, replacement } = proposals[0]!;
  const out = src.slice(0, span.start) + replacement + src.slice(span.end);
  expect(tokens(out)).toEqual(tokens(plan("for i in 0..3 {", row("1100.100 + i * 200.2"), "}")));
  expect(compile(out).errors).toEqual([]);
  expect(compile(out).svg).toBe(compile(src).svg);
  const fine = plan(...["1000", "1000.015625", "1000.03125"].map(row));
  expect(compile(fine).errors).toEqual([]);
  expect(compile(plan("for i in 0..3 {", row("1000 + i * 0.016"), "}")).svg).not.toBe(compile(fine).svg);
  expect(reroll(fine)).toEqual([]);
});

it("quotes a precise keep operand in describe without changing residual rounding", () => {
  const src = plan(room, "keep fixed a.left at 1000.0005");
  expect(compile(src).errors).toEqual([]);
  expect(describe(src).keeps).toMatchObject([{ keep: "fixed a.left at 1000.0005", residual_mm: -1000.001 }]);
});
