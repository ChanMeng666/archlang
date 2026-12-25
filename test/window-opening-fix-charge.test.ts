// RR.10: a window's or opening's fix re-prints the whole statement, so it is memoised per parse node
// and charged to the step meter after a node's first build, as RR.1 (#855) did for doors
// (`src/elements/reprint.ts`; the door's own tests are in test/doors.test.ts).
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";

const plan = (...body: string[]): string =>
  [
    'plan "P" {',
    "  units mm",
    "  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
    ...body,
    "}",
  ].join("\n");

describe.each(["window", "opening"] as const)("%s fixes (RR.10)", (kind) => {
  // A statement past the free allowance is charged its length for the fix each storey prints, so a
  // component's long statement on many storeys runs out of steps. (A loop of off-wall statements was
  // the trigger here until RM9.524: a statement that draws several gets no off-wall fix.)
  it("charges each re-printed fix to the step meter", () => {
    const dead = `max(${Array(12000).fill("1").join(",")})`;
    const codes = (width: number): (string | undefined)[] => {
      const src = [
        'plan "P" {',
        "  units mm",
        "  component c() {",
        "    wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
        `    ${kind} on w at (if 1 < 0 { ${dead} } else { 3000 }) width ${width}`,
        "  }",
        ...Array.from({ length: 240 }, (_, k) => `  level ${k} { c() }`),
        "}",
      ].join("\n");
      return compile(src, { noCache: true }).diagnostics.map((d) => d.code);
    };
    expect(codes(0)).toContain("E_STEP_LIMIT");
    // The control prints no fix, so nothing is charged.
    expect(codes(900)).not.toContain("E_STEP_LIMIT");
  }, 30_000);

  // A looped off-wall statement gets no fix (RM9.524), so nothing is printed or charged, however long
  // it is: charged for its length on each turn, this one would run out of steps.
  it("a long looped off-wall statement is charged nothing for the fix it does not get", () => {
    const dead = `max(${Array(12000).fill("1").join(",")})`;
    const src = plan(`  for i in 0..300 { ${kind} at (if i < 0 { ${dead} } else { 3000 + i }, 3000) width 900 }`);
    const codes = compile(src, { noCache: true }).diagnostics.map((d) => d.code);
    expect(codes).not.toContain("E_STEP_LIMIT");
    expect(codes).toContain(kind === "window" ? "W_WINDOW_OFF_WALL" : "W_OPENING_OFF_WALL");
  }, 60_000);

  // A looped width fix is the same text every iteration, so it is built once for the shared node.
  it("a looped statement shares one width fix across its iterations", () => {
    const code = kind === "window" ? "E_WINDOW_WIDTH" : "E_OPENING_WIDTH";
    const src = plan(`  for i in 0..3 { ${kind} at (3000 + i * 1000, 0) width 0 }`);
    const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === code);
    expect(ds).toHaveLength(3);
    expect(ds[0]!.fixes).toBeDefined();
    expect(ds[1]!.fixes).toBe(ds[0]!.fixes);
    expect(ds[2]!.fixes).toBe(ds[0]!.fixes);
  });
});

// A component body's node is shared by every place, and the off-wall fix reads that place's walls.
// Until RM9.524 each place offered its own fix; applying either moved the other place's opening too,
// so a statement that draws several now offers none, and says so (the door's twin is in
// test/doors.test.ts).
describe.each(["window", "opening"] as const)("%s off-wall fix in a component placed twice (RR.10)", (kind) => {
  const code = kind === "window" ? "W_WINDOW_OFF_WALL" : "W_OPENING_OFF_WALL";
  const mk = (body: string, places: string): string =>
    `plan "t" {\n  units mm\n  component c(w) {\n${body}\n  }\n${places}\n}`;
  const fixes = (src: string): [unknown, unknown][] =>
    compile(src, { noCache: true })
      .diagnostics.filter((d) => d.code === code)
      .map((d) => [d.fixes, d.hints?.[0]?.includes(`can draw more than one ${kind}`)]);

  it("neither place gets a fix", () => {
    const one = `    wall id=a partition thickness 100 { (0,0) (w,0) }\n    ${kind} id=d at (500,400) width 900`;
    expect(fixes(mk(one, "  place c(1000) as p at (0,0)\n  place c(4000) as q at (0,5000)"))).toEqual([
      [undefined, true],
      [undefined, true],
    ]);
  });

  it("nor with a tie in the second place", () => {
    const tie = [
      "    wall id=a partition thickness 100 { (0,0) (w,0) }",
      "    wall id=b partition thickness 100 { (w,0) (w,800) }",
      `    ${kind} id=d at (600,400) width 900`,
    ].join("\n");
    expect(fixes(mk(tie, "  place c(4000) as p at (0,0)\n  place c(1000) as q at (0,5000)"))).toEqual([
      [undefined, true],
      [undefined, true],
    ]);
  });
});

// A looped window's kind-clause fix is the same text every iteration, so it is built once.
it("a looped window shares one kind-clause fix across its iterations", () => {
  const src = [
    'plan "P" {',
    "  units mm",
    "  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
    "  for i in 0..3 { window fixed on shell at (20 + i * 10)% width 900 hinge left }",
    "}",
  ].join("\n");
  const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_WINDOW_KIND_CLAUSE");
  expect(ds).toHaveLength(3);
  expect(ds[0]!.fixes).toBeDefined();
  expect(ds[1]!.fixes).toBe(ds[0]!.fixes);
  expect(ds[2]!.fixes).toBe(ds[0]!.fixes);
});
