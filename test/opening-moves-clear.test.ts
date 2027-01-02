/**
 * The positions a refused opening is offered keep off what `lint` would report there and the refusal does not
 * read (RM9.951): a wall that reaches the run by its square end only, a curve that passes it part-way along, and
 * a column, one a placed component draws included. The refusal itself reads what it did: a plan that compiled
 * still compiles, and a position the author wrote is still reported by `lint`.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, type Diagnostic, lint } from "../src/index.js";

const WATCHED = ["W_OPENING_AT_JUNCTION", "W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED"];
const POST = "component post() { column at (0,0) size 300x300 }";
const FRAMES = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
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
    for (const what of Object.keys(IN_THE_WAY)) expect(errors(src(IN_THE_WAY[what]!(900)))[0]!.hints, what).toEqual([]);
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
      expect(errors(strip(4000, body))[0]!.hints![0], body).toContain("at 2500 from start");
    const level = (body: string) => `{\n${PAIR}${body}\n}`;
    const door = "opening between a and b at 100 from start width 800";
    const src = `plan "P" {\nlevel 1 ${level("")}\nlevel 2 ${level(`column at (4100,500) size 300x300\n${door}`)}\n}`;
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
