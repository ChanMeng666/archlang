/**
 * A plugin that wraps a built-in element may hand it a resolve context of its own, built from the members
 * `ResolveCtx` declares (card RM9.822). The edit that moves a door back onto its wall is then `compile()`'s, and is
 * withheld where `compile()` withholds it.
 */
import { describe, expect, it } from "vitest";
import { door } from "../src/elements/door.js";
import { opening } from "../src/elements/opening.js";
import { windowEl } from "../src/elements/window.js";
import {
  applyFixes,
  type AstElement,
  compile,
  type Diagnostic,
  type ElementDef,
  parse,
  type ResolveCtx,
} from "../src/index.js";
import { evaluationSteps } from "../src/ir/evaluation-steps.js";
import { resolveAllWith } from "../src/ir.js";
import { WALL_ADVICE } from "../src/wall-advice.js";
import { KEEP_MEASURES } from "../src/keep-measures-path.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";

/** Every member of `ResolveCtx` that a door reads. `attachPosFix`, which the compiler's own context adds, is not one. */
const DECLARED = [
  "grid",
  "snap",
  "snapPt",
  "evaluate",
  "evalStr",
  "evalPt",
  "id",
  "storeyHeight",
  "walls",
  "rooms",
  "hostSegment",
  "isOnWall",
  "sameFile",
  "sharedStatement",
  "diag",
  "rootDiag",
  "diagWithOpenings",
  "diagAfterHosting",
  "refusedDerivation",
  "group",
  "datums",
  "unplacedWall",
  "north",
] as const satisfies readonly (keyof ResolveCtx)[];

const wrapping = (members: readonly (keyof ResolveCtx)[], seen: string[], def: ElementDef): ElementDef => ({
  ...def,
  resolve(node: AstElement, ctx: ResolveCtx) {
    seen.push(ctx.id);
    const own = Object.fromEntries(members.filter((k) => ctx[k] !== undefined).map((k) => [k, ctx[k]]));
    return def.resolve(node, own as unknown as ResolveCtx);
  },
});
/** `sharedStatement` is optional, and "absent: one element" is what its type says of a context without it. */
const CONTEXTS = {
  "all it declares": DECLARED,
  "all but the optional sharedStatement": DECLARED.filter((k) => k !== "sharedStatement"),
};

const WALL = "wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
const plan = (...lines: string[]) => `plan "P" {\n  ${lines.join("\n  ")}\n}\n`;
const past = (d: readonly Diagnostic[]) => d.filter((x) => x.code === "E_ATTACH_POS_RANGE");
const DOOR = "door on w at 99999 width 800";

describe.each(Object.entries(CONTEXTS))("a door resolved in a plugin's own context with %s", (_, members) => {
  const both = (source: string, def: ElementDef = door) => {
    const seen: string[] = [];
    const wrapped = compile(source, { plugins: [wrapping(members, seen, def)], noCache: true }).diagnostics;
    expect(seen, "the plugin resolved it").not.toEqual([]);
    return { wrapped, plain: compile(source, { noCache: true }).diagnostics };
  };

  it.each([
    ["at the start", [WALL, DOOR], ["on w at 13400"]],
    ["of another number", [WALL.replaceAll("4000", "5000"), "door on w at 88888 width 900"], ["on w at 15350"]],
    ["on a wall written after it", [DOOR, WALL], ["on w at 13400"]],
    ["beside another", [WALL, DOOR, "door on w at 99999 width 700"], ["on w at 13400", "on w at 12550"]],
    [
      "on two storeys",
      [`level 1 { ${WALL}\n${DOOR} }`, `level 2 { ${WALL}\n${DOOR} }`],
      Array(2).fill("on w at 13400"),
    ],
  ] as [string, string[], string[]][])("past the wall's end %s: the edit is offered, and works", (_, lines, edits) => {
    const source = plan(...lines);
    const { wrapped, plain } = both(source);
    expect(past(wrapped)).toEqual(past(plain));
    const fixes = past(wrapped).flatMap((d) => d.fixes ?? []);
    expect(fixes.map((f) => [f.applicability, f.edits[0]!.newText])).toEqual(
      edits.map((text) => ["machine-applicable", text]),
    );
    const { output } = applyFixes(source, fixes);
    expect(compile(output, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it.each([
    ["window", windowEl],
    ["opening", opening],
  ] as [string, ElementDef][])("a %s is moved back the same way", (word, def) => {
    const { wrapped, plain } = both(plan(WALL, `${word} on w at 99999 width 800`), def);
    expect(past(wrapped)).toEqual(past(plain));
    expect(past(wrapped).flatMap((d) => d.fixes!.map((f) => f.applicability))).toEqual(["machine-applicable"]);
  });

  it("with a column in front of the place, a person decides", () => {
    const { wrapped, plain } = both(plan(WALL, "column id=c at (600,400) size 300x300", DOOR));
    expect(past(wrapped)).toEqual(past(plain));
    expect(past(wrapped)[0]!.fixes!.map((f) => f.applicability)).toEqual(["maybe-incorrect"]);
  });

  it("with a column a placed component draws in front of the place, a person decides", () => {
    const post = "component post() { column id=c at (0,0) size 300x300 }";
    const { wrapped, plain } = both(plan(post, WALL, "place post() as p at (600,400)", DOOR));
    expect(past(wrapped)).toEqual(past(plain));
    expect(past(wrapped)[0]!.fixes!.map((f) => f.applicability)).toEqual(["maybe-incorrect"]);
    // Away from the place, it stands in no one's way.
    const away = both(plan(post, WALL, "place post() as p at (2000,1500)", DOOR));
    expect(past(away.wrapped)[0]!.fixes!.map((f) => f.applicability)).toEqual(["machine-applicable"]);
  });

  // As `ResolveCtx.diagWithOpenings` says: what only `lint` reads is not looked for there.
  it("a refused opening between two rooms: its places are not checked for a column, and wait for a person", () => {
    const { wrapped, plain } = both(
      plan(
        "room id=a at (0,0) size 4000x3000",
        "room id=b at (4000,0) size 3000x3000",
        "walls from rooms exterior 300 partition 100",
        "column at (4100,300) size 300x300",
        "door between a and b at 100 from start width 800",
      ),
    );
    const nib = (ds: readonly Diagnostic[]) => ds.find((d) => d.code === "E_OPENING_NIB")!;
    expect(nib(plain).hints![0]).toContain("at 1000 from start");
    expect(nib(wrapped).hints![0]).toContain("at 650 from start");
    for (const ds of [wrapped, plain]) for (const f of nib(ds).fixes!) expect(f.applicability).toBe("maybe-incorrect");
  });

  it.each([
    ["a loop that draws several", [WALL, `for i in 0..3 { ${DOOR} }`], 3],
    ["a placed component", [`component c() { ${WALL}\n${DOOR} }`, "place c() as c1 at (0,0) rotate 90 mirror x"], 1],
  ] as [string, string[], number][])("%s gets no edit: one place would not do for all", (_, lines, count) => {
    const { wrapped, plain } = both(plan(...lines));
    expect(past(wrapped)).toEqual(past(plain));
    expect(past(wrapped).map((d) => d.fixes)).toEqual(Array(count).fill(undefined));
  });
});

// The type declares two arguments for the answer, so a wrapper may hand on those two alone.
it("a context that spreads the compiler's and hands the answer its two declared arguments keeps the edit", () => {
  let wraps = 0;
  const two: ElementDef = {
    ...door,
    resolve: (node, ctx) =>
      door.resolve(node, {
        ...ctx,
        diagWithOpenings(d, answer) {
          wraps++;
          ctx.diagWithOpenings!(d, (openings, inInstance) => answer(openings, inInstance));
        },
      }),
  };
  const read = (source: string) => {
    const wrapped = past(compile(source, { plugins: [two], noCache: true }).diagnostics);
    expect(wrapped).toEqual(past(compile(source, { noCache: true }).diagnostics));
    return wrapped.map((d) => d.fixes?.map((f) => f.applicability));
  };
  expect(read(plan(WALL, DOOR))).toEqual([["machine-applicable"]]);
  // The column is read from the group's statements, the other thing the two arguments leave out.
  expect(read(plan(WALL, "column id=c at (600,400) size 300x300", DOOR))).toEqual([["maybe-incorrect"]]);
  expect(wraps).toBe(2);
  expect(read(plan(WALL, `for i in 0..3 { ${DOOR} }`))).toEqual([undefined, undefined, undefined]);
});

// What src/compile-drawing.ts says of the embed page, which asks for no edits.
it("looking for an edit is charged to the step budget, within its share, and no edit sought counts nothing", () => {
  const steps = (source: string, advice?: typeof WALL_ADVICE) =>
    evaluationSteps(
      resolveAllWith(undefined, parse(source).plan!, undefined, undefined, advice?.attachPosFix, KEEP_MEASURES),
    );
  const sound = plan(WALL, "door on w at 1000 width 800");
  expect(steps(sound, WALL_ADVICE)).toBe(steps(sound));
  const moved = plan(WALL, DOOR);
  const more = steps(moved, WALL_ADVICE) - steps(moved);
  expect(more).toBeGreaterThan(0);
  expect(more).toBeLessThanOrEqual(MAX_EVAL_STEPS / 20);
});
