/**
 * RM9.564: three placement errors say the real cause, and what they tell the author to write works.
 *
 * Each case follows the message: it applies the fix or pastes the quoted clause back, then asks that
 * nothing is raised but {@link PLAN}'s codes. The search does not judge where a leaf swings,
 * nor what stands before the opening (furniture, a column): the case where a leaf meets another says so by
 * name (`W_SWING_OBSTRUCTED` below).
 */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, type Diagnostic, lint, registerElement } from "../src/index.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const raised = (src: string, code: string): Diagnostic[] =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.code === code);
/** What these bare plans raise whatever the opening or the piece does: no entrance, no window. */
const PLAN = new Set(["W_NO_ENTRANCE", "W_HABITABLE_NO_WINDOW"]);
/** Everything else, errors and warnings, compile and lint. */
const codes = (src: string): string[] =>
  [...compile(src, { noCache: true }).diagnostics, ...lint(src)].map((d) => d.code ?? "").filter((c) => !PLAN.has(c));

describe("E_ATTACH_POS_RANGE: the fix moves the opening to where it fits", () => {
  const plan = (...body: string[]): string => `plan "P" {\n  ${body.join("\n  ")}\n}\n`;
  const BOX = "wall id=s exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }";
  const P = "wall id=p partition thickness 100 { (4000,0) (4000,3000) }";
  const fixed = (src: string): string[] =>
    raised(src, "E_ATTACH_POS_RANGE").flatMap((d) => (d.fixes ?? []).map((f) => f.edits[0]!.newText));

  it.each([
    // The jamb keeps the 100 mm nib to the face at y 2900: it ends at y 2800.
    ["past the end", [BOX, P, "door on p at 3400 width 800"], ["on p at 2400"]],
    ["before the start", [BOX, P, "door on p at -50 width 800"], ["on p at 600"]],
    ["a percentage", [BOX, P, "door on p at 150% width 900"], ["on p at 78.333%"]],
    [
      "on the grid",
      ["grid 200", BOX, P.replace("thickness 100", "thickness 200"), "door on p at 3400 width 800"],
      ["on p at 2400"],
    ],
    [
      "a wall drawn the other way",
      [BOX, "wall id=p partition thickness 100 { (4000,3000) (4000,0) }", "door on p at 9000 width 800"],
      ["on p at 2400"],
    ],
    [
      "a slanted wall",
      [BOX, "wall id=p partition thickness 100 { (1000,0) (4000,3000) }", "opening on p at 9000 width 800"],
      ["on p at 3551"],
    ],
    [
      "a free end",
      ["wall id=p partition thickness 100 { (0,0) (3000,0) }", "door on p at 3400 width 800"],
      ["on p at 2600"],
    ],
    ["the last segment only", [BOX, "door on s at 99999 width 800"], ["on s at 19400"]],
    [
      "a wall meeting near the end",
      [BOX, P, "wall partition thickness 100 { (4000,2000) (7000,2000) }", "door on p at 3400 width 800"],
      ["on p at 1450"],
    ],
    [
      // The meeting wall ends at 2940 and its nib at 3040, on the segment before: the vertex ends no run (RM9.704).
      "a wall meeting the run just before an in-line vertex",
      [
        "wall id=p partition thickness 100 { (0,0) (3000,0) (4000,0) }",
        "wall partition thickness 100 { (2890,0) (2890,3000) }",
        "opening on p at 4400 width 980",
      ],
      ["on p at 2250"],
    ],
    [
      "an opening written later",
      [BOX, P, "door on p at 3400 width 800", "opening on p at 2300 width 700"],
      ["on p at 1450"],
    ],
    [
      "two that run off one end",
      [
        "wall id=p partition thickness 100 { (0,0) (3000,0) }",
        "door on p at 3400 width 800",
        "door on p at 3500 width 800",
      ],
      ["on p at 2600", "on p at 1700"],
    ],
    [
      "a pocket door, its panel towards the end",
      ["wall id=p partition thickness 100 { (0,0) (5000,0) }", "door pocket on p at 5400 width 800 slide right"],
      // The panel needs 800 + 50 past the jamb: 5000 - 850 - 400.
      ["on p at 3750"],
    ],
    [
      "two pocket doors that run off one end, each clear of the other's panel",
      [
        "wall id=p partition thickness 100 { (0,0) (5000,0) }",
        "door pocket on p at 5400 width 800 slide right",
        "door pocket on p at 5500 width 800 slide right",
      ],
      ["on p at 3750", "on p at 2100"],
    ],
    [
      "a component's own opening in a wall on the same line",
      [
        "component u() { wall id=w partition thickness 100 { (0,0) (3000,0) }  opening on w at 2500 width 800 }",
        "place u() as a at (0,0)",
        "wall id=p partition thickness 100 { (0,0) (3000,0) }",
        "opening on p at 3400 width 800",
      ],
      ["on p at 1600"],
    ],
  ])("%s", (_, body, want) => {
    const src = plan(...body);
    const out = applyFixes(
      src,
      raised(src, "E_ATTACH_POS_RANGE").flatMap((d) => d.fixes ?? []),
      // Where another wall meets the host between its ends, the fix needs review (RM9.704).
      { maxApplicability: "maybe-incorrect" },
    ).output;
    expect(fixed(src)).toEqual(want);
    expect(codes(out)).toEqual([]);
  });

  it("follows an arc by its run length", () => {
    const src = plan(
      "wall id=p partition thickness 100 { (0,0) arc (4000,0) radius 2500 }",
      "door on p at 9000 width 800",
    );
    const [text] = fixed(src);
    expect(text).toMatch(/^on p at \d+$/);
    expect(codes(src.replace("on p at 9000", text!))).toEqual([]);
  });

  it.each([
    [
      "wider than the clear wall",
      [BOX, "wall id=p partition thickness 100 { (4000,0) (4000,3000) }", "opening on p at 3400 width 2700"],
    ],
    [
      "a wall that comes down",
      [BOX, P.replace("thickness 100", "thickness 100 status demolish"), "door on p at 3400 width 800"],
    ],
    [
      "a placed component's wall",
      [
        "component u() { wall id=w partition thickness 100 { (0,0) (3000,0) } }",
        "place u() as a at (0,0)",
        "door on a.w at 3400 width 800",
      ],
    ],
    ["a loop, its position literal", [BOX, "for i in 0..2 { window on s at 150% width 800 }"]],
    [
      "a wall an `open between` leaves partly open",
      [
        "room id=a at (0,0) size 4000x3000",
        "room id=b at (4000,0) size 3000x3000",
        "walls from rooms exterior 200 partition 100 { open between a and b width 1600 }",
        "door on partition at 150% width 800",
      ],
    ],
    [
      "an opening written in a placed component",
      [
        "wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
        "component u() { wall id=p partition thickness 100 { (0,0) (0,4000) }  door on p at 4500 width 800 }",
        "place u() as a at (3000,0)",
      ],
    ],
    [
      // 960 are left past the last wall's nib at 3040, and less than 980 between every two walls.
      "a wall meeting the run just before an in-line vertex",
      [
        "wall id=p partition thickness 100 { (0,0) (3000,0) (4000,0) }",
        "wall partition thickness 100 { (2890,0) (2890,3000) }",
        "wall partition thickness 100 { (1900,0) (1900,3000) }",
        "wall partition thickness 100 { (950,0) (950,3000) }",
        "opening on p at 4400 width 980",
      ],
    ],
    [
      "a pocket door on a curve",
      ["wall id=p partition thickness 100 { (0,0) arc (4000,0) radius 2500 }", "door pocket on p at 9000 width 800"],
    ],
    [
      // The door ends at 1900 and its panel at 2750: 2250 are left.
      "an opening that only fits over another door's panel",
      [
        "wall id=p partition thickness 100 { (0,0) (5000,0) }",
        "door pocket on p at 1500 width 800 slide right",
        "opening on p at 5400 width 2400",
      ],
    ],
    ["a pocket door with no wall to slide into", [BOX, P, "door pocket on p at 3400 width 1400"]],
  ])("offers none for %s", (_, body) => {
    expect(raised(plan(...body), "E_ATTACH_POS_RANGE").length).toBeGreaterThan(0);
    expect(fixed(plan(...body))).toEqual([]);
  });
});

describe("E_FURN_AGAINST: a piece whose place is not beside its room", () => {
  const plan = (piece: string, frame = ""): string => `plan "S" {
  component u() {
    room id=a at (0,0) size 4000x5000 label "Living" uses living
    room id=b at (4000,1000) size 3000x4000 label "Bedroom" uses bedroom
    room id=c at (0,5000) size 7000x2000 label "Bath" uses bath
    walls from rooms exterior 200 partition 100
    furniture id=f ${piece}
  }
  place u() as x at (0,0) ${frame}
}`;
  const at = "wc against wall exterior segment containing c.right";

  it.each(["", "mirror x", "mirror y", "rotate 90"])("quotes an offset that works: placed %s", (frame) => {
    const [d] = raised(plan(`${at} in c`, frame), "E_FURN_AGAINST");
    expect(d!.message).toContain(
      'the middle of the segment (3000 mm along it), where its centre would lie outside room "c" on either side',
    );
    expect(d!.message).not.toContain("side left");
    const quoted = /`(against wall [^`]+)`/.exec(d!.hints![0]!)![1]!;
    expect(quoted).toBe("against wall exterior segment containing c.right offset 4975");
    const src = plan(`wc ${quoted} in c`, frame);
    expect(raised(src, "E_FURN_AGAINST")).toEqual([]);
    expect(codes(src).filter((c) => !codes(plan("wc against b.right in b", frame)).includes(c))).toEqual([]);
    expect(lint(src).some((x) => x.code === "W_FIXTURE_WRONG_ROOM")).toBe(false);
  });

  it("names the offset the author wrote", () => {
    const [d] = raised(plan(`${at} offset 500 in c`), "E_FURN_AGAINST");
    expect(d!.message).toContain("against `offset 500`");
    expect(d!.message).not.toContain("with no `offset`");
  });

  it("quotes no offset where the room is beside no part of the segment, or the piece is too long", () => {
    for (const piece of [
      "wc against wall exterior segment containing c.right in a",
      "wardrobe against wall exterior segment containing c.right in c size 2000x600",
    ]) {
      const [d] = raised(plan(piece), "E_FURN_AGAINST");
      expect(d!.hints![0]).toMatch(/^No clear stretch of this segment/);
    }
  });

  it("reads a polygon room by its outline", () => {
    const [d] = raised(
      `plan "L" {
  room id=r polygon (0,0) (6000,0) (6000,2000) (3000,2000) (3000,6000) (0,6000)
  wall id=w partition thickness 100 { (6000,0) (6000,6000) }
  furniture wc against wall w in r
}`,
      "E_FURN_AGAINST",
    );
    expect(d!.hints![0]).toContain("offset 1000`");
  });

  it("writes the side too where the only stretch has the room on both sides", () => {
    const src = `plan "B" {
  room id=r at (0,0) size 6000x4000
  wall id=w partition thickness 100 { (3000,3000) (3000,9000) }
  furniture wc against wall w in r
}`;
    const [d] = raised(src, "E_FURN_AGAINST");
    expect(d!.hints![0]).toContain("`against wall w offset 500 side left`");
    const out = src.replace("against wall w", "against wall w offset 500 side left");
    expect(raised(out, "E_FURN_AGAINST")).toEqual([]);
    // Without the side it is the other refusal.
    expect(raised(src.replace("wall w in", "wall w offset 500 in"), "E_FURN_AGAINST")).toHaveLength(1);
  });

  it("leaves out the doors and windows in the segment, wherever they are written", () => {
    const src = (...rest: string[]): string => `plan "D" {
  room id=r at (0,0) size 6000x4000
  wall id=w partition thickness 100 { (6000,0) (6000,12000) }
  furniture wc against wall w in r
  ${rest.join("\n  ")}
}`;
    const hint = (s: string): string => raised(s, "E_FURN_AGAINST")[0]!.hints![0]!;
    expect(hint(src())).toContain("offset 2000`");
    // 1400 to 2400 is the door: the longer rest is 2400 to 4000.
    expect(hint(src("door on w at 1900 width 1000"))).toContain("offset 3200`");
  });

  /** The offset clause the hint quotes, and the codes the piece raises when it is written. */
  const follow = (src: string, wall = "against wall w"): { quoted: string; hint: string; raised: string[] } => {
    const hint = raised(src, "E_FURN_AGAINST")[0]!.hints![0]!;
    const quoted = /`against wall w (offset [^`]+)`/.exec(hint)?.[1] ?? "";
    return { quoted, hint, raised: codes(src.replace(wall, `${wall} ${quoted}`)) };
  };

  it("keeps the whole piece out of a wall that does not meet the segment", () => {
    const src = (x: string): string => `plan "X" {
  room id=r at (0,0) size 6000x4000
  wall id=w partition thickness 100 { (6000,0) (6000,12000) }
  wall id=x partition thickness 100 { ${x} }
  furniture wc against wall w in r size 400x700
}`;
    // The piece reaches x 5250; the wall stands there from y 1000 to 3000: 0 to 1000 and 3000 to 4000 are left.
    expect(follow(src("(5600,1000) (5600,3000)")).quoted).toBe("offset 500");
    // Past the piece's front it takes nothing away.
    expect(follow(src("(5190,1000) (5190,3000)")).quoted).toBe("offset 2000");
    // A curve whose ends lie outside the strip and whose middle does not: its outer edge, 1050 from
    // (5000,2000), enters at y 2000 - sqrt(1050² - 250²) = 980, so 0 to 980 is left.
    const arc = Number(follow(src("(5000,3000) arc (5000,1000) radius 1000")).quoted.slice("offset ".length));
    expect(arc).toBeGreaterThanOrEqual(485);
    expect(arc).toBeLessThanOrEqual(490);
  });

  it("tries the right face too where the room is on both", () => {
    const src = `plan "R" {
  room id=r at (0,0) size 4000x4000
  wall id=w partition thickness 100 { (0,3500) (12000,3500) }
  furniture wc against wall w in r size 400x700
}`;
    const got = follow(src);
    expect(got.quoted).toBe("offset 2000 side right");
    expect(got.raised).toEqual(codes(src.replace(/\n {2}furniture.*/, "")));
  });

  it("does not cut the stretch at a wall behind the other face", () => {
    const src = `plan "O" {
  room id=r at (0,0) size 2000x4000
  wall id=w partition thickness 100 { (0,0) (12000,0) }
  wall id=out partition thickness 100 { (1000,0) (1000,-3000) }
  furniture bed against wall w in r size 1600x2000
}`;
    expect(follow(src).quoted).toBe("offset 1000");
  });

  it("says what it cannot see from inside a placed component, and only there", () => {
    const body = `room id=r at (0,0) size 6000x4000
    wall id=w partition thickness 100 { (6000,0) (6000,12000) }
    furniture wc against wall w in r`;
    const inside = raised(`plan "I" { component u() { ${body} }\n place u() as a at (0,0) }`, "E_FURN_AGAINST")[0]!;
    expect(inside.hints![0]).toContain("The walls outside this component were not checked.");
    expect(raised(`plan "I" { ${body} }`, "E_FURN_AGAINST")[0]!.hints![0]).not.toContain("not checked");
  });

  it("speaks of the piece's centre where the room is too shallow for it", () => {
    const src = `plan "T" {
  room id=r at (0,0) size 6000x200
  wall id=w partition thickness 100 { (0,0) (6000,0) }
  furniture wc against wall w in r
}`;
    const [d] = raised(src, "E_FURN_AGAINST");
    expect(d!.message).toContain('its centre would lie outside room "r"');
    expect(d!.hints![0]).toMatch(/^No clear stretch/);
  });

  it("asks for a side only where both faces are in the room", () => {
    const src = `plan "M" {
  room id=r at (0,0) size 6000x4000
  wall id=w partition thickness 100 { (3000,500) (3000,3500) }
  furniture wc against wall w in r
}`;
    expect(raised(src, "E_FURN_AGAINST")[0]!.message).toContain("both faces of the wall are inside it");
    expect(raised(src.replace("wall w in r", "wall w side left in r"), "E_FURN_AGAINST")).toEqual([]);
  });
});

describe("E_OPENING_HOST_AMBIGUOUS: rooms of two placed components", () => {
  const plan = (door: string, q = "place v() as q at (5000,0)", p = "at (0,0)"): string => `plan "party" {
  component u() {
    room id=l at (0,0) size 5000x4000 label "Unit" uses living
    walls from rooms exterior 200 partition 100
  }
  component v() {
    room id=l at (0,0) size 5000x4000 label "Unit" uses living
    walls from rooms exterior 300 partition 100
  }
  place u() as p ${p}
  ${q}
  ${door}
}`;
  const quotes = (d: Diagnostic): string[] =>
    [...d.hints![0]!.matchAll(/`((?:on \S+ )?at [^`…]+)`/g)].map((m) => m[1]!).filter((t) => !t.includes("from"));

  it.each([
    [
      "a door",
      "door",
      "between p.l and q.l at 1000 from start",
      undefined,
      "at (0,0)",
      ["on p.exterior at 6000", "at (5000,1000)"],
    ],
    [
      "too near the corner",
      "door",
      "between p.l and q.l at 100 from start",
      undefined,
      "at (0,0)",
      ["on p.exterior at 5700", "at (5000,700)"],
    ],
    [
      "a room's edge",
      "door",
      "on p.l.right at 1000 from start",
      undefined,
      "at (0,0)",
      ["on p.exterior at 6000", "at (5000,1000)"],
    ],
    [
      "mirrored",
      "opening",
      "between p.l and q.l at 1000 from start",
      undefined,
      "at (0,4000) mirror y",
      ["on p.exterior at 8000", "at (5000,1000)"],
    ],
    [
      "one stepped back",
      "door",
      "between p.l and q.l at center",
      "place v() as q at (5000,1500)",
      "at (0,0)",
      ["on p.exterior at 7750", "at (5000,2750)"],
    ],
  ])("%s", (_, kind, clause, q, p, want) => {
    const src = plan(`${kind} id=d ${clause} width 800`, q, p);
    const [d] = raised(src, "E_OPENING_HOST_AMBIGUOUS");
    expect(d!.message).toContain('wall "p.exterior", wall "q.exterior"');
    expect(d!.hints!.join(" ")).not.toContain("remove");
    expect(quotes(d!)).toEqual(want);
    for (const t of want) {
      const out = plan(`${kind} id=d ${t} width 800`, q, p);
      expect(codes(out)).toEqual([]);
    }
  });

  it("says what it cannot see where the two components are placed inside another", () => {
    const src = plan("opening between p.l and q.l at 1000 from start width 800");
    const i = src.indexOf("  place u()");
    const nested = `${src.slice(0, i)}  component pair() {\n${src.slice(i, -1)}  }\n  place pair() as z at (0,0)\n}`;
    const [d] = raised(nested, "E_OPENING_HOST_AMBIGUOUS");
    expect(d!.hints![0]).toContain("The walls outside this component were not checked.");
    expect(raised(src, "E_OPENING_HOST_AMBIGUOUS")[0]!.hints![0]).not.toContain("not checked");
  });

  it("keeps clear of an opening already in either wall", () => {
    // A component's own opening, and one the plan writes later.
    const own = plan("opening between p.l and q.l at 1000 from start width 800").replace(
      "partition 100\n  }\n  component v",
      "partition 100\n    opening on exterior at 6000 width 800\n  }\n  component v",
    );
    expect(quotes(raised(own, "E_OPENING_HOST_AMBIGUOUS")[0]!)).toEqual(["on p.exterior at 6900", "at (5000,1900)"]);
    const later = plan(
      "opening between p.l and q.l at 1000 from start width 800\n  opening on p.exterior at 6000 width 800",
    );
    expect(quotes(raised(later, "E_OPENING_HOST_AMBIGUOUS")[0]!)).toEqual(["on p.exterior at 6900", "at (5000,1900)"]);
  });

  it("quotes only the point where the wall's name does not read back", () => {
    // Authored walls above and below leave the ring in two pieces: `exterior` and, at the left, `exterior~2`.
    const src = `plan "N" {
  component u() {
    room id=l at (0,0) size 5000x4000
    wall id=top exterior thickness 200 { (0,0) (5000,0) }
    wall id=low exterior thickness 200 { (0,4000) (5000,4000) }
    walls from rooms exterior 200 partition 100
  }
  place u() as q at (5000,0)
  place u() as p at (0,0)
  opening between p.l and q.l at 1000 from start width 800
}`;
    const [d] = raised(src, "E_OPENING_HOST_AMBIGUOUS");
    expect(d!.message).toContain("exterior~2");
    expect(quotes(d!)).toEqual(["at (5000,1000)"]);
    expect(codes(src.replace("between p.l and q.l at 1000 from start", "at (5000,1000)"))).toEqual([]);
  });

  it("leaves out nothing it knows it did not check: a leaf may still meet another", () => {
    const src = `plan "W" {
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  door on s at 99999 width 900
  door on s at 750 width 900
}`;
    const out = applyFixes(
      src,
      raised(src, "E_ATTACH_POS_RANGE").flatMap((d) => d.fixes ?? []),
    ).output;
    expect(new Set(codes(out))).toEqual(new Set(["W_SWING_OBSTRUCTED"]));
  });

  it("does not say walls that only follow each other are cut together", () => {
    const src = `plan "E" {
  component u() { wall id=w exterior thickness 200 { (0,0) (0,2000) } }
  room id=a at (0,0) size 5000x4000
  room id=b at (5000,0) size 5000x4000
  place u() as p at (5000,0)
  place u() as q at (5000,2000)
  opening between a and b at 2000 from start width 800
}`;
    const [d] = raised(src, "E_OPENING_HOST_AMBIGUOUS");
    expect(d!.hints![0]).toContain('drawn by "p" and "q", so none has to go');
    expect(d!.hints![0]).not.toContain("cut through");
    for (const t of quotes(d!)) expect(codes(src.replace("between a and b at 2000 from start", t))).toEqual([]);
  });

  it("says when nothing fits", () => {
    const [d] = raised(plan("door between p.l and q.l at center width 3800"), "E_OPENING_HOST_AMBIGUOUS");
    expect(d!.hints![0]).toContain("No position on this edge fits a 3800 mm opening");
  });

  it("keeps its advice for two walls of one plan", () => {
    const src = `plan "H" {
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  wall id=half partition thickness 100 { (4000,0) (4000,1500) }
  walls from rooms exterior 200 partition 100
  door between a and b at 600 from end width 800
}`;
    expect(raised(src, "E_OPENING_HOST_AMBIGUOUS")[0]!.hints![0]).toMatch(/^Make it one wall on that line/);
  });
});

describe("advice changes nothing else", () => {
  it("never calls a plugin's transform, so it cannot refuse the plugin's opening", () => {
    const opening = BUILTIN_REGISTRY.byKind.get("opening")!;
    let calls = 0;
    // A transform may refuse, report and charge, so advice that called it could drop the opening.
    const plugin = registerElement({
      ...opening,
      transform: (el, t) => {
        calls++;
        return opening.transform!(el, t);
      },
    });
    const src = (refused: string): string => `plan "T" {
  component u() { wall id=w partition thickness 100 { (0,0) (3000,0) }  opening id=o on w at 2500 width 800 }
  component v() {
    place u() as a at (0,0)
    room id=r at (0,0) size 6000x4000
    wall id=k partition thickness 100 { (6000,0) (6000,12000) }
    ${refused}
  }
  place v() as b at (0,0)
}`;
    const count = (s: string): { calls: number; codes: (string | undefined)[] } => {
      calls = 0;
      const ds = compile(s, { noCache: true, plugins: [plugin] }).diagnostics;
      return { calls, codes: ds.map((d) => d.code) };
    };
    const plain = count(src(""));
    const refused = count(src("furniture wc against wall k in r"));
    expect(refused.codes.filter((c) => c === "E_FURN_AGAINST")).toHaveLength(1);
    expect(refused.codes).not.toContain("E_PLUGIN_SHAPE");
    expect(refused.calls).toBe(plain.calls);
  });
});

describe("the work is bounded", () => {
  // Hundreds of refusals beside a thousand walls: the hints stop at their allowance, and every
  // refusal is still reported, as it was before there were hints (never E_STEP_LIMIT).
  const walls = "for i in 0..1500 { wall partition thickness 100 { (i*500,50000) (i*500,58000) } }";
  const P = "wall id=p partition thickness 100 { (9000,0) (9000,9000) }";
  it.each([
    ["E_ATTACH_POS_RANGE", `${P}\n  ${walls}`, "door on p at 9400 width 800"],
    ["E_FURN_AGAINST", `room id=r at (0,0) size 9000x3000\n  ${P}\n  ${walls}`, "furniture wc against wall p in r"],
  ])("%s", { timeout: 30_000 }, (code, head, stmt) => {
    const src = `plan "N" {\n  ${head}\n  ${`${stmt}\n  `.repeat(450)}}`;
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.filter((d) => d.code !== code)).toEqual([]);
    expect(ds).toHaveLength(450);
    if (code === "E_FURN_AGAINST") {
      expect(ds[0]!.hints![0]).toContain("offset 1500`");
      expect(ds[449]!.hints![0]).toContain("Write an `offset` beside");
    }
  });

  const clash = (n: number): string =>
    "component c() {\n  room id=l at (0,0) size 5000x4000\n  walls from rooms exterior 200 partition 100\n}\n" +
    `place c() as p at (0,0)\nplace c() as q at (5000,0)\n${walls}\n${"opening between p.l and q.l at 1000 from start width 800\n".repeat(n)}` +
    `room id=a at (20000,0) size 4000x3000\nroom id=b at (24000,0) size 3000x3000\nwall id=h1 partition thickness 100 { (24000,0) (24000,1500) }\nwall id=h2 partition thickness 100 { (24000,1500) (24000,3000) }\nopening between a and b at 1500 from start width 800\n`;

  it("keeps the advice for one plan's walls when the allowance is gone", { timeout: 30_000 }, () => {
    const ds = compile(`plan "A" {\n${clash(60)}}`, { noCache: true }).diagnostics.filter(
      (d) => d.code === "E_OPENING_HOST_AMBIGUOUS",
    );
    expect(ds[0]!.hints![0]).toContain("write `on p.exterior");
    expect(ds[59]!.hints![0]).toContain("Place the opening `on <wall> at …`");
    expect(ds[59]!.hints![0]).toContain('drawn by "p" and "q"');
    expect(ds[60]!.hints![0]).toMatch(/^Make it one wall on that line/);
  });

  it("gives a building's storeys one allowance", { timeout: 30_000 }, () => {
    const floor = (n: number): string =>
      `level ${n} {\n  ${P}\n  ${walls}\n  ${"door on p at 9400 width 800\n  ".repeat(20)}}\n`;
    const fixes = (k: number): number =>
      raised(`plan "S" {\n${Array.from({ length: k }, (_, i) => floor(i + 1)).join("")}}`, "E_ATTACH_POS_RANGE").filter(
        (d) => d.fixes,
      ).length;
    // One storey has none left for the next.
    expect(fixes(1)).toBeGreaterThan(0);
    expect(fixes(3)).toBe(fixes(1));
  });

  it("still says no wall has to go where the step budget stops the plan", { timeout: 30_000 }, () => {
    const src = `plan "L" {
  component c() {
    room id=l at (0,0) size 5000x4000
    walls from rooms exterior 200 partition 100
  }
  place c() as p at (0,0)
  place c() as q at (5000,0)
  ${walls}
  ${"door between p.l and q.l at 1000 from start width 800\n  ".repeat(1500)}}`;
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.some((d) => d.code === "E_STEP_LIMIT")).toBe(true);
    const party = ds.filter((d) => d.code === "E_OPENING_HOST_AMBIGUOUS");
    expect(party.length).toBeGreaterThan(300);
    expect(party.filter((d) => !d.hints?.[0]?.includes("so none has to go"))).toEqual([]);
  });
});
