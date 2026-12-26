/** names (RM9.590) — `label ""` is no name wherever a name is read, and a diagnostic quotes a long name cut. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  diffPlans,
  lint,
  lintCoverage,
  LINT_PROFILE_NAMES,
  renameOutcome,
  suggestTopology,
  utf8ByteLength,
} from "../src/index.js";
import { ECHO_NAME_MAX, echoName, nameOrId, pieceName, writtenLabel } from "../src/element-name.js";

const LONG = 60_000;

describe("the one reading of a name", () => {
  it('reads `label ""` as no label', () => {
    expect([writtenLabel({ label: "" }), writtenLabel({}), writtenLabel({ label: "A" })]).toEqual([
      undefined,
      undefined,
      "A",
    ]);
    expect([nameOrId({ id: "a", label: "" }), nameOrId({ id: "a" }), nameOrId({ id: "a", label: "客厅" })]).toEqual([
      "a",
      "a",
      "客厅",
    ]);
    expect([pieceName({ category: "bed", label: "" }), pieceName({ category: "bed", label: "Cot" })]).toEqual([
      "bed",
      "Cot",
    ]);
  });

  it("cuts a name only past the limit, and never inside a surrogate pair", () => {
    const at = "x".repeat(ECHO_NAME_MAX);
    expect(echoName(at)).toBe(at);
    expect(echoName(`${at}y`)).toBe(`${at}…`);
    const pair = `${"x".repeat(ECHO_NAME_MAX - 1)}😀${"y".repeat(9)}`;
    expect(echoName(pair)).toBe(`${"x".repeat(ECHO_NAME_MAX - 1)}…`);
  });
});

const DERIVED = "walls from rooms exterior 200 partition 100";
/** The same walls written out, for a plan whose rooms overlap (which `walls from rooms` refuses). */
const WRITTEN = `wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
  wall id=q partition thickness 100 { (3000,0) (3000,3000) }`;

/** Two rooms, one narrow and with no window, `clause` the text after the first room's id and size. */
const flat = (id: string, clause: string, extra = ""): string => `plan "P" {
  room id=${id} at (0,0) size 3000x3000 ${clause}
  room id=b at (3000,0) size 3000x3000 label "B" uses hall
  ${DERIVED}
  door between ${id} and b at 1500 from start width 800 swing into ${id}
  door on b.right at center width 900
  ${extra}
}
`;

describe('a room written `label ""` reads as the same room with no label', () => {
  // The word in the id is what is read: a bedroom, an indirect word, open air, a use of no home.
  for (const id of ["bedroom_1", "powder", "terrace", "consulting", "living", "x9"])
    it(id, () => {
      const [empty, none] = [flat(id, 'label ""'), flat(id, "")];
      const words = (s: string) => lint(s).map((d) => [d.code, d.message, d.hints, d.fixes?.map((f) => f.title)]);
      expect(words(empty)).toEqual(words(none));
      const [a, b] = [describePlan(empty), describePlan(none)];
      expect(a.rooms[0]!.label).toBe("");
      expect(a.rooms.map((r) => [r.uses, r.room_type])).toEqual(b.rooms.map((r) => [r.uses, r.room_type]));
      expect(a.caption).toBe(b.caption);
      expect(lintCoverage(empty)).toEqual(lintCoverage(none));
      expect(suggestTopology(empty)).toEqual(suggestTopology(none));
    });

  it("reads differently from a labelled one, so the comparison above is of something", () => {
    expect(lint(flat("bedroom_1", "")).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
    expect(lint(flat("bedroom_1", 'label "X"')).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
  });

  it("the room schedule and the opening schedule print its id, never a blank cell", () => {
    const drawn = (clause: string) =>
      compile(flat("nook", clause, "schedule rooms\n  schedule openings"), { noCache: true });
    const [empty, none] = [drawn('label ""'), drawn("")];
    expect(empty.errors).toEqual([]);
    expect(empty.svg).toContain("nook");
    expect(empty.svg).toBe(none.svg);
  });

  it("the outdoor schedule lists a surface whose area figure is drawn, and totals it", () => {
    const yard = (clause: string) => `plan "S" {
  schedule outdoor
  room id=a at (0,0) size 3000x3000 label "A"
  outdoor lawn at (4000,0) size 5000x4000 ${clause}
  outdoor deck id=t at (0,4000) size 3000x2000
}`;
    const texts = (clause: string) =>
      [...compile(yard(clause), { noCache: true }).svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(texts('label ""')).toEqual(expect.arrayContaining(["20.0 m²", "lawn_1", "20.00", "26.00"]));
    // With no label there is no figure on the drawing, and no row.
    expect(texts("")).toContain("6.00");
    for (const t of ["20.0 m²", "lawn_1", "20.00", "26.00"]) expect(texts("")).not.toContain(t);
  });

  it("a diff names it by its id", () => {
    const d = diffPlans(flat("nook", 'label ""'), flat("other", 'label ""'));
    const text = d.summary.join("\n");
    expect(text).toContain("nook");
    expect(text).toContain("other");
    expect(text).not.toMatch(/(Added|Removed) {2}|(Added|Removed) \(/);
  });

  it("a rename that would change what the room is read as is refused, as with no label", () => {
    for (const clause of ['label ""', "", 'label "{NAME}"']) {
      const src = flat("bedroom_1", clause).replace("{\n", '{\n  let NAME = ""\n');
      const r = renameOutcome(src, src.indexOf("bedroom_1") + 2, "kitchen_1");
      expect(JSON.stringify(r), clause).toContain("reads differently");
    }
    const named = flat("bedroom_1", 'label "Den"');
    expect(JSON.stringify(renameOutcome(named, named.indexOf("bedroom_1") + 2, "kitchen_1"))).toContain("kitchen_1");
  });

  it("a rename of a labelled strip room is not refused for an unlabelled one beside it", () => {
    const src = `plan "S" {
  strip right at (0,0) gap 0 height 3000 {
    room id=bedroom_1 size 3000 label "Den"
    room id=x9 size 3000 label ""
  }
}
`;
    expect(compile(src).errors).toEqual([]);
    expect(JSON.stringify(renameOutcome(src, src.indexOf("bedroom_1") + 2, "kitchen_1"))).not.toContain(
      "reads differently",
    );
    expect(JSON.stringify(renameOutcome(src, src.indexOf("x9") + 1, "kitchen_1"))).toContain("reads differently");
  });
});

describe("a lint or compile warning of these plans quotes a name of 60 thousand characters cut", () => {
  // Every way a name gets into a message: a bedroom with no window and a way too narrow, two rooms that
  // overlap, a bed over a table, a ground surface over the building.
  const text = (n: number, c = "x") => c.repeat(n);
  const hostile = (n: number, c?: string): string =>
    flat(
      "a",
      `label "${text(n, c)}" uses bedroom`,
      `room id=c at (5000,2000) size 3000x3000 label "${text(n, c)}" uses bath
  furniture bed at (200,200) size 1900x2000 label "${text(n, c)}"
  furniture table at (600,600) size 1500x1500 label "${text(n, c)}"
  furniture wc at (900,1200) size 400x700 label "${text(n, c)}"
  outdoor lawn at (2000,-1000) size 4000x3000 label "${text(n, c)}"`,
    ).replace(DERIVED, WRITTEN);
  it("cuts it under a call-out's figure and line, and a chain's figure, and offers no cut name to copy", () => {
    const drum = readFileSync("test/defect-corpus/annotation-collisions/radius-over-label.arch", "utf8");
    const long = (c: string) => c.repeat(LONG);
    const chain = `plan "D" {
  dims auto all
  room id=a at (0,0) size 3000x3000 label "${long("A")}" at (3000,200)
  room id=b at (3000,0) size 3000x3000 label "${long("B")}" at (3000,2800)
  outdoor lawn at (-3000,-3000) size 12000x12000 label "${long("G")}"
  walls from rooms exterior 200 partition 100
}`;
    for (const [src, says] of [
      [drum.replace('"Pavilion"', `"${long("P")}"`), ["The radius call-out", "The line of the radius call-out"]],
      [chain, ["The figure", "The name"]],
    ] as const) {
      expect(compile(src, { noCache: true }).errors).toEqual([]);
      const found = lint(src).filter((d) => d.code === "W_ANNOTATION_OVERLAP");
      for (const start of says)
        expect(
          found.some((d) => d.message.startsWith(start)),
          start,
        ).toBe(true);
      const texts = found.flatMap((d) => [d.message, ...(d.hints ?? [])]);
      for (const t of texts) expect(t.length).toBeLessThan(4 * ECHO_NAME_MAX + 1500);
      const clauses = texts.flatMap((t) => t.match(/`label "[^"]*" at \(x,y\)`/g) ?? []);
      expect(clauses.length).toBeGreaterThan(0);
      expect(new Set(clauses)).toEqual(new Set(['`label "…" at (x,y)`']));
    }
  }, 30_000);

  for (const profile of LINT_PROFILE_NAMES)
    for (const [name, c, bytes] of [
      ["ascii", "x", 1],
      ["CJK", "室", 3],
    ] as const)
      it(`${profile}, ${name}`, () => {
        const at = (n: number) => {
          const src = hostile(n, c);
          expect(compile(src, { noCache: true }).errors).toEqual([]);
          const found = [...compile(src, { noCache: true }).diagnostics, ...lint(src, { profile })];
          expect(found.length).toBeGreaterThanOrEqual(13);
          for (const d of found)
            for (const s of [d.message, ...(d.hints ?? []), ...(d.fixes ?? []).map((f) => f.title)])
              expect(s.length, d.code).toBeLessThan(4 * ECHO_NAME_MAX + 1500);
          return utf8ByteLength(JSON.stringify(found)) / bytes;
        };
        // Past the cut, more name is no more text: the numbers in the messages may differ, the names do not.
        const [mid, long] = [at(6000), at(LONG)];
        expect(long).toBeLessThan(mid * 1.5);
        expect(long).toBeLessThan(LONG);
      }, 30_000);
});
