/**
 * RM9.551: the advice of `W_BOUNDARY_NO_WALL` and the fix of `E_SILL_ABOVE_HEAD`, followed and checked again. The
 * finding must be gone and nothing new raised.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, diagnosticToJson, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";

const all = (src: string): Diagnostic[] => {
  const c = compile(src, { noCache: true });
  return c.diagnostics.some((d) => d.severity === "error") ? c.diagnostics : [...c.diagnostics, ...lint(src)];
};
const codes = (src: string): string[] => all(src).map((d) => d.code!);
const only = (src: string, code: string): Diagnostic => {
  const hits = all(src).filter((d) => d.code === code);
  expect(hits).toHaveLength(1);
  return hits[0]!;
};
/** `src` after the advice: `code` is gone, and every code left was there before. */
const settles = (src: string, pasted: string, code: string): void => {
  const before = codes(src);
  const after = codes(pasted);
  expect(after).not.toContain(code);
  expect(after.filter((c) => !before.includes(c))).toEqual([]);
};

describe("W_BOUNDARY_NO_WALL extends the wall that ends at the gap", () => {
  const G = "W_BOUNDARY_NO_WALL";
  /** Two rooms side by side, a stub on the line between them, a door placed `between` them. */
  const plan = (stub: string, door = "door between a and b at 1000 from start width 800"): string => `plan "P" {
  units mm
  wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  room id=a at (0,0) size 4000x4000 label "Living" uses living
  room id=b at (4000,0) size 4000x4000 label "Bedroom" uses bedroom
  ${stub}
  ${door}
  door id=f on ext at 1500 width 900 swing in
  window on b.right at center width 1500
}
`;
  const paste = (src: string): string => {
    const m = /`(\(-?[\d.]+,-?[\d.]+\))` to `(\(-?[\d.]+,-?[\d.]+\))`/.exec(only(src, G).hints![0]!)!;
    const at = src.indexOf(m[1]!, src.indexOf("wall id=p"));
    return src.slice(0, at) + m[2]! + src.slice(at + m[1]!.length);
  };

  it.each([
    [
      "its last point",
      "wall id=p partition thickness 100 { (4000,0) (4000,2000) }",
      "last point from `(4000,2000)` to `(4000,4000)`",
    ],
    [
      "the last point of a two-point wall with close",
      "wall id=p partition thickness 100 { (4000,0) (4000,2000) close }",
      "last point from `(4000,2000)` to `(4000,4000)`",
    ],
    [
      "its first point",
      "wall id=p partition thickness 100 { (4000,2000) (4000,0) }",
      "first point from `(4000,2000)` to `(4000,4000)`",
    ],
    [
      "the far end's wall",
      "wall id=p partition thickness 100 { (4000,4000) (4000,2000) }",
      "last point from `(4000,2000)` to `(4000,0)`",
    ],
    ["a stub 50 mm longer than half", "wall id=p partition thickness 100 { (4000,0) (4000,2050) }", "to `(4000,4000)`"],
  ])("moves %s", (_what, stub, text) => {
    const door = text.endsWith("(4000,0)`") ? "door between a and b at 3000 from start width 800" : undefined;
    const src = plan(stub, door);
    expect(only(src, G).hints![0]).toContain("Extend wall `p` to close the gap");
    expect(only(src, G).hints![0]).toContain(text);
    settles(src, paste(src), G);
  });

  it("the new statement it quoted before leaves the door with two walls", () => {
    const src = plan("wall id=p partition thickness 100 { (4000,0) (4000,2000) }");
    const old = src.replace("  door id=f", "  wall partition thickness 100 { (4000,2000) (4000,4000) }\n  door id=f");
    expect(codes(old)).toContain("E_OPENING_HOST_AMBIGUOUS");
  });

  it("still quotes a new statement where no wall stands on the line", () => {
    const src = plan("", "").replace(/\n {2}\n/g, "\n");
    const hint = only(src, G).hints![0]!;
    const stmt = /`(wall partition [^`]*)`/.exec(hint)![1]!;
    expect(hint).not.toContain("two walls");
    settles(src, src.replace("  door id=f", `  ${stmt}\n  door id=f`), G);
  });

  it("says a door that hangs on the moved wall by its end moves too", () => {
    const stub = "wall id=p partition thickness 100 { (4000,0) (4000,2000) }";
    expect(only(plan(stub), G).hints![0]).toContain("moves with it");
    expect(only(plan(stub, "door id=e on ext at 9000 width 800"), G).hints![0]).not.toContain("moves with it");
  });

  it("gives a wall in a placed component a length, not the page's coordinates", () => {
    const body = plan("wall id=p partition thickness 100 { (4000,0) (4000,2000) }").split("\n").slice(2, -2).join("\n");
    for (const turn of ["", " rotate 90", " mirror x"]) {
      const src = `plan "P" {\n  units mm\n  component U() {\n${body}\n  }\n  place U() as u at (20000,20000)${turn}\n}\n`;
      const hint = only(src, G).hints![0]!;
      expect(hint).toContain("move its last point by 2000 mm, in the component placed as `u`");
      settles(src, src.replace("(4000,0) (4000,2000)", "(4000,0) (4000,4000)"), G);
    }
  });
});

describe("E_OPENING_ABOVE_WALL respects the sill before lowering a window head", () => {
  const high = "E_OPENING_ABOVE_WALL";
  const plan = (wall: number, heights: string) => `plan "P" {
  wall id=w exterior thickness 200 height ${wall} { (0,0) (5000,0) }
  window on w at 50% width 800 ${heights}
}`;

  it("checks a valid head against the wall without telling the author to lower a rejected sill", () => {
    const src = plan(800, "sill -5 head 2100");
    const ds = all(src);
    expect(ds.map((d) => d.code)).toEqual(["E_HEIGHT_RANGE", high]);
    expect(ds.flatMap((d) => d.fixes ?? [])).toEqual([]);
    expect(ds[1]!.hints?.[0]).toContain("Raise the host wall");
    expect(ds[1]!.hints?.[0]).not.toMatch(/lower the `sill`/i);
    settles(src, plan(800, "sill 0 head 800"), high);
  });

  it.each(["sill -5", "head 0"])("drops %s alone only when the defaults fit", (clause) => {
    const src = plan(2100, clause);
    const fixed = applyFixes(src, only(src, "E_HEIGHT_RANGE").fixes!).output;
    expect(fixed).toBe(plan(2100, ""));
    settles(src, fixed, "E_HEIGHT_RANGE");
    expect(only(plan(2099, clause), "E_HEIGHT_RANGE").fixes).toBeUndefined();
  });

  it.each([
    [3000, "sill 2999 head 3100"],
    [901, "head 2100"],
  ] as const)("leaves 1 mm of glass in a %i mm wall", (wall, heights) => {
    const src = plan(wall, heights);
    const fix = only(src, high).fixes![0]!;
    expect(fix.applicability).toBe("machine-applicable");
    expect(fix.edits).toHaveLength(1);
    const { span, newText } = fix.edits[0]!;
    expect(newText).toBe(`head ${wall}`);
    const fixed = src.slice(0, span.start) + newText + src.slice(span.end);
    expect(fixed).not.toBe(src);
    settles(src, fixed, high);
  });

  it.each([
    [3000, "sill 3000 head 3100", 3100],
    [3000, "sill 3001 head 3100", 3100],
    [900, "head 2100", 2100],
    [899, "head 2100", 2100],
  ] as const)("withholds the edit at or above %i mm (%s) and both manual options work", (wall, heights, head) => {
    const src = plan(wall, heights);
    const d = only(src, high);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.[0]).toContain(`Lower the \`sill\` below ${wall} mm`);
    expect(d.hints?.[0]).toContain("raise the wall");
    expect(diagnosticToJson(src, d).fix).toContain("a valid sill below that height");
    settles(src, plan(wall, `sill ${wall - 1} head ${wall}`), high);
    settles(src, plan(head, heights), high);
  });
});

describe("E_SILL_ABOVE_HEAD", () => {
  const S = "E_SILL_ABOVE_HEAD";
  const plan = (heights: string, wall = ""): string => `plan "P" {
  units mm
  height 3000
  wall id=w exterior thickness 200${wall} { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=r at (0,0) size 8000x5000 label "Living" uses living
  door on w at 2000 width 900
  window id=q on w at 6000 width 1200 ${heights}
}
`;
  const apply = (src: string): string => {
    const fix = only(src, S).fixes![0]!;
    return [...fix.edits]
      .sort((a, b) => b.span.start - a.span.start)
      .reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
  };

  it.each([
    ["sill 2100 head 900", "head 2100 sill 900"],
    ["head 900 sill 2100", "sill 900 head 2100"],
    ["sill 3000 head 900", "head 3000 sill 900"],
    ["sill 1000 + 1100 head 900", "head 1000 + 1100 sill 900"],
  ])("exchanges two heights written the wrong way round: %s", (from, to) => {
    const src = plan(from);
    expect(only(src, S).fixes![0]!.applicability).toBe("machine-applicable");
    expect(apply(src)).toContain(to);
    settles(src, apply(src), S);
  });

  it("does not exchange them where the new head would be above the wall, or the two are equal", () => {
    for (const [heights, wall] of [
      ["sill 2600 head 1000", " height 2500"],
      ["sill 2100 head 2100", ""],
    ] as const) {
      const src = plan(heights, wall);
      expect(only(src, S).fixes![0]!.applicability).toBe("maybe-incorrect");
      settles(src, apply(src), S);
    }
  });

  it("a high window: dropping its sill is only a maybe, and the hint asks for a head", () => {
    const src = plan("sill 2200");
    const d = only(src, S);
    expect(d.fixes!.map((f) => f.applicability)).toEqual(["maybe-incorrect"]);
    expect(d.hints![0]).toContain(
      "write its `head` too: above the `sill` of 2200 mm and no higher than the 3000 mm wall",
    );
    settles(src, plan("sill 2200 head 2600"), S);
  });

  it("offers nothing where the default sill is no lower than the head", () => {
    expect(only(plan("sill 900 head 900"), S).fixes).toBeUndefined();
    expect(only(plan("head 800"), S).fixes).toBeUndefined();
    expect(only(plan("sill 901 head 901"), S).fixes).toHaveLength(1);
  });
});

describe("what stands beside the line, and what the fix does", () => {
  it("does not extend a wall that stands beside a slanted line", () => {
    const src = `plan "N" {
  units mm
  wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  wall id=near partition thickness 100 { (400,0) (4200,3800) }
  wall id=on_it partition thickness 100 { (0,0) (4000,4000) }
  room id=a polygon (0,0) (8000,8000) (0,8000) uses bedroom
  room id=b polygon (0,0) (8000,0) (8000,8000) uses living
}`;
    const hint = only(src, "W_BOUNDARY_NO_WALL").hints![0]!;
    expect(hint).toContain("Extend wall `on_it` to close the gap");
    settles(src, src.replace("(0,0) (4000,4000)", "(0,0) (8000,8000)"), "W_BOUNDARY_NO_WALL");
  });

  it("the hint says what the fix does", () => {
    const src = `plan "W" {
  units mm
  room id=r at (0,0) size 4000x4000 uses living
  walls from rooms exterior 200 partition 100
  window on r.top at center width 1200 sill 2200 head 900
}`;
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "E_SILL_ABOVE_HEAD")!;
    expect(d.hints![0]).toContain("if the two are the wrong way round, exchange them, as the fix does");
    expect(d.fixes![0]!.applicability).toBe("machine-applicable");
  });
});
