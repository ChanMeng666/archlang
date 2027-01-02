/**
 * The positions a refused opening is offered keep off what `lint` would report there and the refusal does not
 * read (RM9.951): a wall that reaches the run by its square end only, a curve that passes it part-way along, and
 * a column, one a placed component draws included. The refusal itself reads what it did: a plan that compiled
 * still compiles, and a position the author wrote is still reported by `lint`.
 */
import { describe, expect, it } from "vitest";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { applyFixes, compile, type Diagnostic, lint } from "../src/index.js";

const NOTE = " A column stands in front of it there.";
const WATCHED = ["W_OPENING_AT_JUNCTION", "W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED"];
const POST = "component post() { column at (0,0) size 300x300 }";
const FRAMES = [
  "",
  "rotate 90",
  "rotate 180",
  "rotate 270",
  "mirror x",
  "mirror y",
  "rotate 90 mirror x",
  "rotate 270 mirror x",
];
/** `body` as written, or drawn by a placed component. A component is declared by the plan alone. */
const framed = (body: string, how: string) => {
  if (how === "") return `plan "P" {\n${body}\n}`;
  const posts = body.includes(POST) ? `${POST}\n` : "";
  return `plan "P" {\n${posts}component whole() {\n${body.replace(POST, "")}\n}\nplace whole() as w at (0,0) ${how}\n}`;
};
const ds = (src: string) => compile(src, { noCache: true }).diagnostics;
const errors = (src: string) => ds(src).filter((d) => d.severity === "error");
const watched = (src: string) => lint(src).flatMap((d) => (WATCHED.includes(d.code!) ? [d.code] : []));
const paste = (src: string, f: NonNullable<Diagnostic["fixes"]>[number]) =>
  applyFixes(src, [f], { maxApplicability: "maybe-incorrect" }).output;

/** Two rooms 3000 deep on a 100 mm partition at x 4000, whose run is y 0 to 3000. */
const PAIR =
  "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 300 partition 100\n";
/** What stands by the partition at `y`, silent to the refusal. */
const IN_THE_WAY: Record<string, (y: number) => string> = {
  // Its centreline stops 80 mm past the face, and its cap reaches 100 mm.
  "a wall by its square end": (y) => `wall partition thickness 200 { (4130,${y}) (6500,${y}) }`,
  "a curve part-way along": (y) => `wall partition thickness 100 { (3200,${y}) arc (4800,${y + 100}) radius 3000 cw }`,
  "a column": (y) => `column at (4100,${y - 150}) size 300x300`,
  "a component's column": (y) => `${POST}\nplace post() as k at (4100,${y - 150})`,
};
const between = (kind: string, y: number, at: string, what: string, width = 800) =>
  `${PAIR}${IN_THE_WAY[what]!(y)}\n${kind} between a and b at ${at} width ${width}`;

describe.each(Object.keys(IN_THE_WAY))("a move beside %s", (what) => {
  it("is the nearest position that compiles and that lint does not report", () => {
    let moved = 0;
    for (const y of [800, 1210, 2040]) {
      const at = (c: number) => framed(`grid 100\n${between("opening", y, `${c} from start`, what)}`, "");
      // Another way to the answer: compile and lint every position of the run.
      const clean: number[] = [];
      for (let c = 400; c <= 2600; c += 100) if (!errors(at(c)).length && !watched(at(c)).length) clean.push(c);
      for (const c of [100, 2900]) {
        const d = errors(at(c)).find((x) => x.code === "E_OPENING_NIB")!;
        const want = clean.reduce((p, q) => (Math.abs(q - c) < Math.abs(p - c) ? q : p));
        expect(d.hints![0], `${y} ${c}`).toMatch(
          new RegExp(`^The nearest legal positions? (is|are) \`between a and b at ${want} from start`),
        );
        if (want !== (c < 1500 ? 600 : 2400)) moved++;
      }
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("pastes back clean, turned and mirrored", () => {
    let fixes = 0;
    for (const how of FRAMES)
      for (const kind of ["door", "opening"])
        for (const y of [800, 2210]) {
          const src = framed(between(kind, y, y < 1500 ? "100 from start" : "100 from end", what), how);
          const found = errors(src);
          expect(found.map((d) => d.code)).toEqual(["E_OPENING_NIB"]);
          for (const f of found[0]!.fixes ?? []) {
            fixes++;
            const out = paste(src, f);
            expect(errors(out), `${how} ${f.title}`).toEqual([]);
            expect(watched(out), `${how} ${f.title}`).toEqual([]);
          }
        }
    expect(fixes).toBeGreaterThanOrEqual(28);
  });

  it("leaves a position the author wrote to lint", () => {
    const src = framed(between("door", 1500, "1500 from start", what), "");
    expect(errors(src)).toEqual([]);
    expect(watched(src).length).toBeGreaterThan(0);
  });
});

describe("no place is clear", () => {
  it("of the walls: none is offered, and the hint says why", () => {
    const src = framed(
      `${PAIR}wall partition thickness 200 { (4130,1210) (6500,1210) }\nwall partition thickness 100 { (4000,2000) (7000,2000) }\ndoor between a and b at 1600 from start width 900`,
      "",
    );
    const [d] = errors(src);
    expect(d!.hints).toEqual(["No position fits this width clear of the walls that meet it."]);
    expect(d!.fixes).toBeUndefined();
  });

  it("of the columns: the nearest is offered, and its title says so", () => {
    const posts = [300, 1000, 1700, 2400].map((y, i) => `place post() as k${i} at (4100,${y})`).join("\n");
    const src = framed(`${PAIR}${POST}\n${posts}\nopening between a and b at 100 from start width 800`, "");
    const [d] = errors(src);
    expect(d!.hints![0]).toMatch(/at 550 from start.* A column stands in front of it there\.$/);
    expect(d!.fixes!.map((f) => f.title)).toEqual([expect.stringMatching(/, where a column stands in front of it$/)]);
  });

  it("is not the word for a window: no column blocks one", () => {
    const edge = `room id=a at (0,0) size 4000x3000\nwalls from rooms exterior 300 partition 100\ncolumn at (500,150) size 300x300\nwindow on a.top at 100 from start width 800`;
    expect(errors(framed(edge, ""))[0]!.hints![0]).toContain("at 700 from start");
  });
});

describe("the other advice on a refused opening", () => {
  const CAP = "wall partition thickness 200 { (4130,1500) (6500,1500) }";

  it("an end to measure from: none where another wall stands at the offset", () => {
    const src = (at: number) => framed(`${PAIR}${CAP}\ndoor between a and b at ${at} width 800`, "");
    expect(errors(src(1400))[0]!.hints).toEqual(["Another wall stands at this offset, so choose another one."]);
    expect(errors(src(700))[0]!.fixes).toHaveLength(2);
    for (const f of errors(src(700))[0]!.fixes!) expect(watched(paste(src(700), f))).toEqual([]);
  });

  it("the widest window at a corner stops short of it", () => {
    const src = (width: number) =>
      framed(
        `room id=a at (0,0) size 5000x4000\nwalls from rooms exterior 300 partition 100\nwall partition thickness 100 { (700,0) (700,3000) }\nwall partition thickness 200 { (2500,230) (2500,3000) }\nwindow on a.top at corner a.right width ${width}\nwindow on a.right at corner a.top width 1200`,
        "",
      );
    const quoted = /at corner a\.right width (\d+)/.exec(errors(src(4900))[0]!.hints![0]!)!;
    expect(errors(src(Number(quoted[1])))).toEqual([]);
    expect(watched(src(Number(quoted[1])))).toEqual([]);
    expect(Number(quoted[1])).toBeGreaterThan(2000);
  });

  it("each wall of an edge that carries several: clear of a column a component draws", () => {
    const src = framed(
      `room id=a at (0,0) size 6000x4000\nwall exterior thickness 200 { (0,0) (3000,0) }\nwall exterior thickness 200 { (3000,0) (6000,0) }\n${POST}\nplace post() as k at (3600,100)\ndoor on a.top at 3000 from start width 800`,
      "",
    );
    const d = errors(src)[0]!;
    expect(d.code).toBe("E_OPENING_HOST_AMBIGUOUS");
    expect(d.fixes!.map((f) => /at (\d+) from/.exec(f.title)![1])).toEqual(["2600", "4300"]);
    for (const f of d.fixes!) expect(watched(paste(src, f))).toEqual([]);
  });

  it("a gap to a jamb is not tried where a wall or a column is in the way", () => {
    const src = (body: string) =>
      framed(`${PAIR}${body}\ndoor between a and b at 10 from face a.top to jamb width 800`, "");
    expect(errors(src(""))[0]!.hints).toEqual(["Try `at 100 from face a.top to jamb`."]);
    for (const what of Object.keys(IN_THE_WAY)) {
      // Before a column there is no other place from this face, so it is given and says so.
      const want = what.includes("column") ? [`Try \`at 100 from face a.top to jamb\`.${NOTE}`] : [];
      expect(errors(src(IN_THE_WAY[what]!(900)))[0]!.hints, what).toEqual(want);
    }
  });

  it("an opening off its wall, or past the end of it: a component's column makes the edit wait for a person", () => {
    const wall = `wall id=n exterior thickness 200 { (0,0) (6000,0) }\n${POST}`;
    const fixes = (x: number, door: string) =>
      ds(framed(`${wall}\nplace post() as k at (${x},100)\n${door}`, "")).flatMap((d) => d.fixes ?? []);
    for (const door of ["door at (2800,-600) width 800 wall n", "door on n at 7000 width 800"]) {
      const clear = door.includes("7000") ? 1000 : 5000;
      expect(
        fixes(clear, door).map((f) => f.applicability),
        door,
      ).toEqual(["machine-applicable"]);
      const [f] = fixes(door.includes("7000") ? 5400 : 2700, door);
      expect(f!.applicability, door).toBe("maybe-incorrect");
      expect(f!.title, door).toContain("a column stands in front of it");
    }
  });
});

describe("what the review of RM9.951 found", () => {
  const TWO = "wall exterior thickness 200 { (0,0) (3000,0) }\nwall exterior thickness 200 { (3000,0) (6000,0) }";
  const EDGE = `room id=a at (0,0) size 6000x4000\n${TWO}`;
  const hintsOf = (body: string) => errors(framed(body, ""))[0]!.hints!;

  it("a column's near side and a wall's face at one centre: the centre is still tried on the grid", () => {
    const hints = hintsOf(
      `grid 100\n${EDGE}\ncolumn at (3600,100) size 300x300\nopening on a.top at 3000 from start width 900`,
    );
    expect(hints[1]).toContain("`on a.top at 4400 from start`");
    // The same search in a refused nib: 600 + 450 is off the grid of 100.
    const nib = `grid 100\n${PAIR}column at (4100,300) size 300x300\nopening between a and b at 100 from start width 900`;
    expect(hintsOf(nib)[0]).toContain("at 1100 from start");
  });

  it.each([0, 50])("a position whose half width is off the grid of %i", (grid) => {
    const body = `${grid ? `grid ${grid}\n` : ""}${PAIR}column at (4100,300) size 300x300\ndoor between a and b at 100 from start width 875`;
    expect(hintsOf(body)[0]).toContain(`at ${grid ? 1050 : 1037.5} from start`);
  });

  it("walls count once, with a column somewhere on the plan", () => {
    const body = (column: string) =>
      `room id=a at (0,0) size 4000x60000\nroom id=b at (4000,0) size 3000x60000\nwalls from rooms exterior 300 partition 100\nfor i in 0..20 { wall partition thickness 50 { (4070, 700 + 500 * i) (5000, 700 + 500 * i) } }\n${column}\nopening between a and b at 100 from start width 800`;
    const plain = hintsOf(body(""))[0];
    expect(plain).toContain("at 10625 from start");
    expect(hintsOf(body("column at (4100,55000) size 300x300"))[0]).toBe(plain);
  });

  it("a wide opening keeps off a column only where lint reports it: no 1200 mm of it clear", () => {
    const src = (at: string, width: number, post = 300, side = 300) =>
      framed(
        `${PAIR}column at (4100,${post}) size 300x${side}\nopening between a and b at ${at} from start width ${width}`,
        "",
      );
    expect(errors(src("100", 1800))[0]!.hints![0]).toContain("at 1050 from start");
    for (const width of [1201, 1500, 2400])
      for (const post of [200])
        for (const side of [100, 900]) {
          const clean: number[] = [];
          for (let c = 700; c <= 2400; c += 100) {
            const at = src(`${c}`, width, post, side).replace("{\n", "{\ngrid 100\n");
            if (!errors(at).length && !watched(at).length) clean.push(c);
          }
          const d = errors(src("10", width, post, side).replace("{\n", "{\ngrid 100\n"))[0]!;
          if (!clean.length) expect(d.hints![0]).toContain(NOTE.trim());
          else expect(d.hints![0], `${width} ${post} ${side}`).toContain(`at ${clean[0]} from start`);
        }
  });

  it("a statement that draws several doors has the hint, without the edit", () => {
    const src = `plan "P" {\ncomponent part() {\n${EDGE}\ncolumn at (3600,100) size 300x300\ndoor on a.top at 3000 from start width 800\n}\nplace part() as p at (0,0)\nplace part() as q at (0,9000)\n}`;
    const found = errors(src);
    expect(found).toHaveLength(2);
    for (const d of found) {
      expect(d.hints![1]).toContain("`on a.top at 4300 from start`");
      expect(d.fixes).toBeUndefined();
    }
  });

  it("a wall that meets the straight line past a vertex, or past a joint, whichever way it is drawn", () => {
    const tee = "wall partition thickness 100 { (3120,0) (3120,-2000) }";
    const room = "room id=a at (0,0) size 6000x4000";
    for (const walls of [
      "wall exterior thickness 100 { (0,0) (3000,0) (6000,0) }",
      "wall exterior thickness 100 { (6000,0) (3000,0) (0,0) }",
      "wall exterior thickness 100 { (0,0) (3000,0) }\nwall exterior thickness 100 { (6000,0) (3000,0) }",
    ])
      for (const how of FRAMES) {
        const src = framed(`${room}\n${walls}\n${tee}\nwindow on a.top at 3000 from start width 800`, how);
        const d = errors(src)[0]!;
        expect(d.hints![0], walls).toContain("at 2570 from start");
        expect(d.fixes!.length).toBe(2);
        for (const f of d.fixes!) expect(watched(paste(src, f)), `${how} ${f.title}`).toEqual([]);
      }
  });

  it("a plugin's column is seen, and its edit waits for a person", () => {
    const base = BUILTIN_REGISTRY.byKind.get("column")!;
    const round = { ...base, resolve: (n: never, ctx: never) => ({ ...base.resolve(n, ctx)!, mark: "round" }) };
    const fixes = (x: number) =>
      compile(
        `plan "P" {\nwall id=n exterior thickness 200 { (0,0) (6000,0) }\ncolumn at (${x},100) size 300x300\ndoor at (2800,-600) width 800 wall n\n}`,
        { noCache: true, plugins: [round as never] },
      ).diagnostics.flatMap((d) => d.fixes ?? []);
    expect(fixes(5000).map((f) => f.applicability)).toEqual(["machine-applicable"]);
    expect(fixes(2700).map((f) => f.applicability)).toEqual(["maybe-incorrect"]);
  });

  it("the widest fit before a column says so, and keeps off it where a narrower one can", () => {
    const meets =
      "wall partition thickness 100 { (4000,1000) (7000,1000) }\nwall partition thickness 100 { (4000,2200) (7000,2200) }";
    const src = (column: string) =>
      framed(`${PAIR}${meets}\n${column}\ndoor between a and b at 1600 from start width 1500`, "");
    expect(errors(src(""))[0]!.hints![0]).toBe("The widest fit here is `width 900`.");
    const before = errors(src("column at (4100,1450) size 300x300"))[0]!;
    expect(before.hints![0]).toBe(`The widest fit here is \`width 900\`.${NOTE}`);
    expect(before.fixes![0]!.title).toContain(NOTE.trim());
    const beside = src("column at (4100,1950) size 300x50");
    expect(errors(beside)[0]!.hints![0]).toBe("The widest fit here is `width 700`.");
    expect(watched(paste(beside, errors(beside)[0]!.fixes![0]!))).toEqual([]);
    // A wide opening that no doorway's width of is clear: the widest clear one is a doorway or less.
    const wide = framed(
      `${PAIR}wall partition thickness 100 { (4000,300) (7000,300) }\nwall partition thickness 100 { (4000,2000) (7000,2000) }\ncolumn at (4100,1500) size 300x300\nopening between a and b at 1150 from start width 1700`,
      "",
    );
    expect(errors(wide)[0]!.hints![0]).toBe("The widest fit here is `width 700`.");
    expect(watched(paste(wide, errors(wide)[0]!.fixes![0]!))).toEqual([]);
  });

  it("two components that each draw the wall: the nearest place, with the column before it named", () => {
    const party = (columns: string) =>
      `plan "P" {\ncomponent west() {\nroom id=r at (0,0) size 4000x3000\nwall id=p exterior thickness 200 { (4000,0) (4000,3000) }\n}\ncomponent east() {\nroom id=r at (0,0) size 3000x3000\nwall id=p exterior thickness 200 { (0,0) (0,3000) }\n}\nplace west() as w at (0,0)\nplace east() as e at (4000,0)\n${columns}\nopening between w.r and e.r at 1500 from start width 800\n}`;
    const hint = (columns: string) => errors(party(columns))[0]!.hints![0]!;
    expect(hint("")).not.toContain(NOTE.trim());
    expect(hint("column at (4100,1300) size 300x300")).toMatch(/at \(4000,(900|2000)\)`\.$/);
    const all = [0, 700, 1400, 2100, 2700].map((y) => `column at (4100,${y}) size 300x300`).join("\n");
    expect(hint(all)).toContain("at (4000,1500)");
    expect(hint(all)).toContain(NOTE.trim());
  });

  it.each([
    ["the same way", "(0,0) (0,3000)"],
    ["opposite ways", "(0,3000) (0,0)"],
  ])("a wide opening in a wall two components draw %s: past a column that leaves a doorway clear", (_, east) => {
    const party = (at: number, width: number) =>
      errors(
        `plan "P" {\ncomponent west() {\nroom id=r at (0,0) size 4000x3000\nwall id=p exterior thickness 200 { (4000,0) (4000,3000) }\n}\ncomponent east() {\nroom id=r at (0,0) size 3000x3000\nwall id=p exterior thickness 200 { ${east} }\n}\nplace west() as w at (0,0)\nplace east() as e at (4000,0)\ncolumn at (4100,300) size 300x300\nopening between w.r and e.r at ${at} from start width ${width}\n}`,
      )[0]!.hints![0]!;
    for (const width of [1800, 2000]) {
      expect(party(1000, width), `${width}`).toContain("at (4000,1000)");
      expect(party(1000, width), `${width}`).not.toContain(NOTE.trim());
    }
    // A doorway's width or less is blocked by any of it: 600 + 450.
    expect(party(700, 900)).toContain("at (4000,1050)");
  });

  it("a curved wall with a foot on either side of a joint: both feet are read", () => {
    const src = framed(
      "room id=a at (0,0) size 6000x4000\nwall exterior thickness 100 { (0,0) (3000,0) (6000,0) }\nwall partition thickness 100 { (1500,0) arc (3120,0) radius 810 cw }\nwindow on a.top at 3000 from start width 800",
      "",
    );
    const d = errors(src)[0]!;
    // The foot's near edge is 3068 at the wall's face, and the nib is 100.
    expect(d.hints![0]).toContain("at 2568 from start");
    expect(d.fixes).toHaveLength(2);
    for (const f of d.fixes!) expect(watched(paste(src, f)), f.title).toEqual([]);
  });

  it("more walls than half the 32, and a column: the nearest clear place still", () => {
    const body = `room id=a at (0,0) size 4000x60000\nroom id=b at (4000,0) size 3000x60000\nwalls from rooms exterior 300 partition 100\nfor i in 0..20 { wall partition thickness 50 { (4070, 700 + 500 * i) (5000, 700 + 500 * i) } }\ncolumn at (4100,10400) size 300x300\nopening between a and b at 100 from start width 800`;
    const src = framed(body, "");
    const d = errors(src)[0]!;
    expect(d.hints![0]).toContain("at 11100 from start");
    for (const f of d.fixes!) expect(watched(paste(src, f))).toEqual([]);
  });

  it("past the allowance: says that no column was looked for, and never that a wall stands there", () => {
    const many = Array.from(
      { length: 4000 },
      (_, i) => `column at (${10000 + 400 * (i % 90)},${400 * Math.floor(i / 90)}) size 300x300`,
    );
    const doors = Array.from({ length: 250 }, () => "door between a and b at 100 from start width 800");
    const found = errors(framed(`${PAIR}${many.join("\n")}\n${doors.join("\n")}`, "")).filter(
      (d) => d.code === "E_OPENING_NIB",
    );
    expect(found).toHaveLength(250);
    expect(found[0]!.hints![0]).not.toContain("not checked");
    expect(found.at(-1)!.hints![0]).toContain("It was not checked for a column in front of it.");
    for (const f of found.at(-1)!.fixes!) expect(f.title).toContain(", not checked for a column in front of it");
    // Nor is a wall blamed for an end that was not read: both are clear of this one.
    const wall = "wall partition thickness 200 { (4130,1500) (6500,1500) }";
    const far = "for i in 0..1500 { wall partition thickness 50 { (90000, 400 * i) (91000, 400 * i) } }";
    const bare = Array.from({ length: 60 }, () => "door between a and b at 700 width 800").join("\n");
    const hints = errors(framed(`${PAIR}${wall}\n${far}\n${bare}`, "")).flatMap((d) => d.hints ?? []);
    expect(hints).toContain("Neither end is suggested: what stands beside them was not all read.");
    expect(hints.filter((h) => h.includes("Another wall stands"))).toEqual([]);
  });
});

describe("where the plan repeats itself", () => {
  /** A strip of two rooms `deep` long, its partition at x 4000, and a doorway too near its start. */
  const strip = (deep: number, body: string) =>
    framed(
      `room id=a at (0,0) size 4000x${deep} label "客厅"\nroom id=b at (4000,0) size 3000x${deep} label ""\nwalls from rooms exterior 300 partition 100\n${body}\nopening between a and b at 100 from start width 800`,
      "",
    );

  it("reads a component placed twice, a loop and an upper storey", () => {
    const twice = `${POST}\nplace post() as k1 at (4100,500)\nplace post() as k2 at (4100,1700)`;
    const loop = "for i in 0..1 { column at (4100, 500 + 1200 * i) size 300x300 }";
    for (const body of [twice, loop])
      expect(errors(strip(4000, body))[0]!.hints![0], body).toContain("at 1200 from start");
    const level = (body: string) => `{\n${PAIR}${body}\n}`;
    const door = "opening between a and b at 100 from start width 800";
    const src = `plan "P" {\nlevel 1 ${level("")}\nlevel 2 ${level(`column at (4100,600) size 300x300\n${door}`)}\n}`;
    expect(errors(src)[0]!.hints![0]).toContain("at 1300 from start");
  });

  it("says it did not read them all rather than offer a place past the 32 nearest", () => {
    const walls = (n: number, step: number) =>
      strip(
        60000,
        `for i in 0..${n - 1} { wall partition thickness 50 { (4070, 700 + ${step} * i) (5000, 700 + ${step} * i) } }`,
      );
    expect(errors(walls(40, 500))[0]!.hints).toEqual([
      "No other position is suggested: what stands beside them was not all read.",
    ]);
    // Sparse enough, and the place is found among the nearest.
    const open = errors(walls(40, 1400))[0]!.fixes!;
    expect(open.length).toBeGreaterThan(0);
    for (const f of open) expect(watched(paste(walls(40, 1400), f))).toEqual([]);
  });
});
