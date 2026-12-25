/**
 * RM9.538: a `lint()` fix never changes an element that did not ask for it.
 *
 * A fix edits a statement, and a loop, a component called twice or one two storeys use draws several
 * elements from it. `arch fix` wrote one element's answer over them all: two water closets on facing
 * walls turned between 180 and 0 until the passes ran out. Every fix-bearing code is held here, in a
 * loop and in a component: either no fix is offered, or the plan it leaves raises the code nowhere.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, type Diagnostic, lint } from "../src/index.js";
import { GABLE_ATTIC } from "./tables/roof-storeys-plans.js";

const plan = (...body: string[]): string => `plan "P" {\n  units mm\n  north up\n  ${body.join("\n  ")}\n}\n`;
const hall = (w: number, h = 3000): string[] => [
  `wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`,
  `room id=r at (0,0) size ${w}x${h} label "Hall"`,
];
const cabinet = (x: number, y = 700, size = "200x300"): string => `furniture cabinet at (${x},${y}) size ${size}`;
const loop = (statement: string, n = 2): string => `for i in 0..${n} { ${statement} }`;
/** A component of one statement, and one bare call per argument list. */
const called = (params: string, statement: string, ...args: string[]): string[] => [
  `component C(${params}) { ${statement} }`,
  ...args.map((a) => `C(${a})`),
];

function raised(src: string, code: string): Diagnostic[] {
  expect(
    compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return lint(src).filter((d) => d.code === code);
}
const texts = (ds: Diagnostic[]): string[][] =>
  ds.map((d) => (d.fixes ?? []).flatMap((f) => f.edits.map((e) => e.newText)));
/** `src` after one pass of each diagnostic's first fix, `--unsafe` ones too. */
const fixed = (src: string, ds: Diagnostic[]): string =>
  applyFixes(
    src,
    ds.flatMap((d) => (d.fixes ?? []).slice(0, 1)),
    { maxApplicability: "maybe-incorrect" },
  ).output;

const WC = "size 400x700 rotate 90";
const POCKET = "width 900 wall w slide left";
const HINGED = "width 900 wall w hinge left swing in";
const TOP = "dim (0,3000)->(9000,3000) offset 400";
const TABLE = [...hall(9000, 6000), "furniture dining_table at (1000,1000) size 1600x1600"];
const CHAIR = "size 450x450";

/** The elements need different edits, or only some of them need one. */
const WITHHELD: [string, string, string][] = [
  ["W_FIXTURE_BACK_TO_ROOM", "loop", plan(...hall(6000), loop(`furniture wc at (1000+i*2000,100+i*2100) ${WC}`))],
  [
    "W_FIXTURE_BACK_TO_ROOM",
    "component",
    plan(...hall(6000), ...called("x,y", `furniture wc at (x,y) ${WC}`, "1000,100", "3000,2200")),
  ],
  ["W_POCKET_RUN", "loop", plan(...hall(6000), loop(`door pocket at (800+i*4400,0) ${POCKET}`))],
  ["W_POCKET_RUN", "component", plan(...hall(6000), ...called("x", `door pocket at (x,0) ${POCKET}`, "800", "5200"))],
  ["W_DIM_INSIDE", "loop", plan(...hall(6000), loop("dim (0,i*3000)->(6000,i*3000) offset -500"))],
  ["W_DIM_INSIDE", "component", plan(...hall(6000), ...called("y", "dim (0,y)->(6000,y) offset -500", "0", "3000"))],
  ["W_DIM_OVERLAP", "loop", plan(...hall(9000), TOP, loop("dim (0,3000)->(9000,3000) offset 450+i*1500"))],
  [
    "W_DIM_OVERLAP",
    "component",
    plan(...hall(9000), TOP, ...called("o", "dim (0,3000)->(9000,3000) offset o", "450", "2000")),
  ],
  ["W_SWING_OBSTRUCTED", "loop", plan(...hall(9000), cabinet(1050), loop(`door at (1500+i*5000,0) ${HINGED}`))],
  [
    "W_SWING_OBSTRUCTED",
    "component",
    plan(...hall(9000), cabinet(1050), ...called("x", `door at (x,0) ${HINGED}`, "1500", "6500")),
  ],
  ["W_DIM_TEXT_MISMATCH", "loop", plan(loop('dim (0,0)->(3000+i*3000,0) offset 500+i*900 text "3000"'))],
  ["W_DIM_TEXT_MISMATCH", "component", plan(...called("x", 'dim (0,0)->(x,0) offset 500 text "3000"', "3000", "6000"))],
  [
    "W_ALIAS_MATCH",
    "loop",
    plan('let n = ["Powder","Kitchen"]', loop('room at (i*4000,0) size 3000x3000 label "{n[i]}"')),
  ],
  [
    "W_ALIAS_MATCH",
    "component",
    plan(...called("x,n", 'room at (x,0) size 3000x3000 label "{n}"', '0,"Powder"', '4000,"Kitchen"')),
  ],
  [
    "W_FOOTPRINT_TRANSPOSED",
    "loop",
    plan(...hall(9000, 6000), loop("furniture bed at (1000+i*3000,1000) size 2000x1500 rotate i*90")),
  ],
  ["W_SEAT_DRAWN_TWICE", "loop", plan(...TABLE, loop(`furniture chair at (1600+i*4000,1000) ${CHAIR}`))],
  [
    "W_SEAT_DRAWN_TWICE",
    "component",
    plan(...TABLE, ...called("x", `furniture chair at (x,1000) ${CHAIR}`, "1600", "5600")),
  ],
];

/**
 * Every element needs the same edit. No row has its statement beside the `level` blocks: a statement a
 * lint fix edits is refused there (`E_LEVEL_MIX`), so what two storeys share is a component.
 */
const KEPT: [string, string, string, string][] = [
  ["W_FIXTURE_BACK_TO_ROOM", "loop", "rotate 0", plan(...hall(6000), loop(`furniture wc at (1000+i*2000,100) ${WC}`))],
  [
    "W_FIXTURE_BACK_TO_ROOM",
    "component",
    "rotate 0",
    plan(...hall(6000), ...called("x", `furniture wc at (x,100) ${WC}`, "1000", "3000")),
  ],
  [
    "W_DIM_INSIDE",
    "loop",
    "dim (i * 4000 + 3000, 3000)->(i * 4000, 3000) offset -500",
    plan(...hall(9000), loop("dim (i*4000,3000)->(i*4000+3000,3000) offset -500")),
  ],
  [
    "W_DIM_OVERLAP",
    "loop",
    "offset 846",
    plan(...hall(9000), TOP, loop("dim (i*4000,3000)->(i*4000+3000,3000) offset 450")),
  ],
  [
    "W_SWING_OBSTRUCTED",
    "loop",
    "door at (1500 + i * 5000, 0) width 900 wall w hinge right swing in",
    plan(...hall(9000), cabinet(1050), cabinet(6050), loop(`door at (1500+i*5000,0) ${HINGED}`)),
  ],
  // Insertions: a second copy would write the clause twice (`E_DUP_CLAUSE`), so one is kept.
  [
    "W_FIXTURE_BACK_TO_ROOM",
    "loop, no `rotate` written",
    " rotate 180",
    plan(...hall(6000), loop("furniture wc at (1000+i*2000,2200) size 400x700")),
  ],
  [
    "W_ALIAS_MATCH",
    "loop, no `uses` written",
    " uses wc",
    plan(loop('room at (i*4000,0) size 3000x3000 label "Powder"')),
  ],
  [
    "W_POCKET_RUN",
    "loop, no `slide` written",
    " slide right",
    plan(...hall(9000), "window at (4800,0) width 900 wall w", loop("door pocket at (800+i*5000,0) width 900 wall w")),
  ],
  [
    "W_DIM_OVERLAP",
    "one component on two storeys, no `offset` written",
    " offset 696",
    plan(
      ...[0, 1].map(
        (n) => `level ${n} { ${[...hall(9000), "dim (0,3000)->(9000,3000) offset 400", "D()"].join("\n")} }`,
      ),
      "component D() { dim (0,3000)->(9000,3000) }",
    ),
  ],
  [
    "W_FOOTPRINT_TRANSPOSED",
    "loop",
    "2600x1600",
    plan(...hall(9000, 4000), loop("furniture sofa_l at (1000+i*3000,1000) size 1600x2600")),
  ],
  [
    "W_FOOTPRINT_TRANSPOSED",
    "component",
    "2600x1600",
    plan(...called("x", "furniture sofa_l at (x,1000) size 1600x2600", "0", "4000")),
  ],
];

describe("a lint fix on a statement that draws several elements", () => {
  it.each(WITHHELD)("%s, %s: no fix where one edit does not suit them all", (code, _form, src) => {
    const ds = raised(src, code);
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) expect("fixes" in d).toBe(false);
  });

  it.each(KEPT)("%s, %s: the edit they all need is kept, and clears every one", (code, _form, text, src) => {
    const ds = raised(src, code);
    expect(texts(ds).flat()).toEqual([text]);
    expect(texts(ds)[0]).toEqual([text]);
    expect(raised(fixed(src, ds), code)).toEqual([]);
  });

  it("says how many elements the statement draws and why, naming only the first few", () => {
    const hint = (src: string, code: string): string => raised(src, code)[0]!.hints!.at(-1)!;
    expect(hint(WITHHELD[0]![2], "W_FIXTURE_BACK_TO_ROOM")).toContain(
      "draws 2 elements (wc_1, wc_2), and they are not offered the same fix, so no fix is offered",
    );
    const doors = plan(...hall(60_000), loop(`door pocket at (800+i*4400,0) ${POCKET}`, 12));
    expect(hint(doors, "W_POCKET_RUN")).toContain(
      "draws 12 elements (door_1, door_2, door_3, door_4 and 8 more), and only 1 of the 12 elements it draws raises W_POCKET_RUN",
    );
    expect(hint(WITHHELD[4]![2], "W_DIM_INSIDE")).toContain(
      "draws 2 elements (dim_1, dim_2), and they do not all need the same edit",
    );
  });

  it("reads the other doors of the statement as flipped too: each flip is clear alone, both are not", () => {
    const pair = (x: number): string =>
      plan(
        ...hall(9000, 1500),
        cabinet(3080, 700, "40x40"),
        cabinet(x + 380, 760, "40x40"),
        ...called("x,y", `door at (x,y) ${HINGED}`, "3500,0", `${x},1500`),
      );
    const ds = raised(pair(4300), "W_SWING_OBSTRUCTED");
    expect(ds).toHaveLength(2);
    expect(texts(ds)).toEqual([[], []]);
    // Only a change that leaves both clean is named (RM9.552): not the other jamb, but the other side.
    expect(raised(pair(4300).replace("hinge left", "hinge right"), "W_SWING_OBSTRUCTED")).toHaveLength(1);
    for (const d of ds) {
      expect(d.hints!.join("\n")).not.toContain("other jamb");
      expect(d.hints![0]).toBe("Open it to the other side of the wall — `swing out`.");
    }
    expect(raised(pair(4300).replace("swing in", "swing out"), "W_SWING_OBSTRUCTED")).toEqual([]);
    // Far enough apart, the same two doors flip together.
    const apart = raised(pair(6500), "W_SWING_OBSTRUCTED");
    expect(apart.map((d) => d.fixes?.length)).toEqual([1, undefined]);
    expect(raised(fixed(pair(6500), apart), "W_SWING_OBSTRUCTED")).toEqual([]);
  });

  it("keeps no offset that would stand one of the dimensions on another statement's", () => {
    const src = (...more: string[]): string =>
      plan(...hall(9000), TOP, ...more, loop("dim (i*4000,3000)->(i*4000+3000,3000) offset 450"));
    expect(texts(raised(src(), "W_DIM_OVERLAP"))).toEqual([["offset 846"]]);
    expect(texts(raised(src("dim (4000,3000)->(7000,3000) offset 860"), "W_DIM_OVERLAP"))).toEqual([[]]);
  });

  it("names no flip that clears the cabinet and leaves the statement's two doors to meet", () => {
    const src = plan(
      ...hall(9000, 1600),
      cabinet(3080, 700, "40x40"),
      ...called("x,y", `door at (x,y) ${HINGED}`, "3500,0", "3500,1600"),
    );
    const [d, ...rest] = raised(src, "W_SWING_OBSTRUCTED");
    expect(rest).toEqual([]);
    expect("fixes" in d!).toBe(false);
    expect(raised(src.replace("hinge left", "hinge right"), "W_SWING_OBSTRUCTED")).toHaveLength(1);
    expect(d!.hints!.join("\n")).not.toContain("other jamb");
    expect(d!.hints![0]).toBe("Open it to the other side of the wall — `swing out`.");
    expect(raised(src.replace("swing in", "swing out"), "W_SWING_OBSTRUCTED")).toEqual([]);
  });

  it("keeps no offset that would stand two of its own dimensions on one line", () => {
    // 450 and 846 each meet the 700 and each ask for 1242: apart before, one over the other after.
    const src = plan(
      ...hall(9000),
      "dim (0,3000)->(9000,3000) offset 700",
      loop("dim (0,3000)->(9000,3000) offset 450+i*396"),
    );
    const [d, ...rest] = raised(src, "W_DIM_OVERLAP");
    expect(rest).toEqual([]);
    expect("fixes" in d!).toBe(false);
    expect(d!.hints!.at(-1)).toContain("and that edit would draw one of them over another dimension, so no fix");
  });
});

describe("a component two storeys call", () => {
  const storeys = (unit: string, lower: string, upper: string): string =>
    plan(unit, `level 0 { ${lower} }`, `level 1 { ${upper} }`);
  const shell = hall(6000).join("\n");

  it("W_FIXTURE_BACK_TO_ROOM: each storey needs its own turn, so there is no fix", () => {
    const c = `component C(x,y) { furniture wc at (x,y) ${WC} }`;
    const ds = raised(storeys(c, `${shell}\nC(1000,100)`, `${shell}\nC(1000,2200)`), "W_FIXTURE_BACK_TO_ROOM");
    expect(ds.map((d) => [d.level, "fixes" in d])).toEqual([
      [0, false],
      [1, false],
    ]);
  });

  it("W_DIM_OVERLAP: an offset clear on one storey and not on the other is not offered", () => {
    const over = (...offsets: number[]): string =>
      [...hall(9000), ...offsets.map((o) => `dim (0,3000)->(9000,3000) offset ${o}`)].join("\n");
    // The component is written last: of two dimensions, the later one is told to move.
    const src = (upper: string): string =>
      plan(
        `level 0 { ${over(400)}\nD() }`,
        `level 1 { ${upper}\nD() }`,
        "component D() { dim (0,3000)->(9000,3000) offset 450 }",
      );
    expect(texts(raised(src(over(400)), "W_DIM_OVERLAP"))).toEqual([["offset 846"], []]);
    const ds = raised(src(over(400, 860)), "W_DIM_OVERLAP").filter((d) => d.message.includes("offset 450"));
    expect(ds.map((d) => [d.level, "fixes" in d])).toEqual([
      [0, false],
      [1, false],
    ]);
    expect(ds[0]!.hints!.at(-1)).toContain(
      "draws 2 elements (dim_2 on level 0, dim_3 on level 1), and that edit would draw one of them over another dimension",
    );
    // The same component placed twice on one storey is held to it too.
    const twice = (extra: string): string =>
      plan(
        ...hall(9000),
        extra,
        "component D() { dim (0,0)->(3000,0) offset 400\ndim (0,0)->(3000,0) offset 450 }",
        "place D() as a at (0,3000)",
        "place D() as b at (5000,3000)",
      );
    expect(texts(raised(twice(""), "W_DIM_OVERLAP"))).toEqual([["offset 846"], []]);
    const held = raised(twice("dim (5000,3000)->(8000,3000) offset 860"), "W_DIM_OVERLAP");
    expect(held.length).toBeGreaterThan(0);
    for (const d of held) expect("fixes" in d).toBe(false);
  });

  it("W_DOORWAY_BLOCKED: a door blocked on one storey stays where it is on the other", () => {
    const c = `component U() { ${shell}\ndoor on w at 3000 width 900 swing out }`;
    const blocked = `U()\n${cabinet(2600, 300, "800x500")}`;
    const one = plan(c, blocked);
    const [d] = raised(one, "W_DOORWAY_BLOCKED");
    expect(texts([d!])).toEqual([["at 2150", "at 3850"]]);
    expect(raised(fixed(one, [d!]), "W_DOORWAY_BLOCKED")).toEqual([]);
    const ds = raised(storeys(c, blocked, "U()"), "W_DOORWAY_BLOCKED");
    expect(ds).toHaveLength(1);
    expect("fixes" in ds[0]!).toBe(false);
  });
});

describe("W_ROOM_PAST_ROOF", () => {
  const room = 'room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage';
  const past = 'at (0,0) size 9000x7000 label "Attic" uses storage';
  const attic = (statement: string, component = ""): string =>
    GABLE_ATTIC.replace(room, statement).replace("  level 2", `  ${component}\n  level 2`);

  it.each([
    ["loop", attic(`for i in 0..1 { room id=attic ${past} }`)],
    ["component", attic("C()", `component C() { room id=attic ${past} }`)],
  ])("%s: no fix, as before", (_form, src) => {
    const ds = raised(src, "W_ROOM_PAST_ROOF");
    expect(ds).toHaveLength(1);
    expect("fixes" in ds[0]!).toBe(false);
  });
});
