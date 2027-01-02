/**
 * RM9.915: `fix` carried an interior door that had lost its wall onto an exterior wall metres away, because that
 * wall was the nearest. An opening off every wall is attached unasked only where the source shows which wall was
 * meant. The sides it ought to join are written by hand here, or worked out from the rooms' own numbers, never
 * read back from the edit.
 */
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyFixes,
  codeActions,
  compile,
  type Diagnostic,
  describe as describePlan,
  lint,
  repair,
} from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { named } from "./helpers/off-wall.js";
import { withTmpDir } from "./helpers/tmp.js";

const KINDS = ["door", "window", "opening"] as const;
type Kind = (typeof KINDS)[number];
/** The plan's own frame, and the same statements placed by a component turned and mirrored. */
const FRAMES = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
const plan = (lines: string[], frame = ""): string =>
  frame
    ? `plan "P" {\ncomponent c() {\n${lines.join("\n")}\n}\nplace c() as s at (0,0) ${frame}\n}`
    : `plan "P" {\n${lines.join("\n")}\n}`;

const offWall = (src: string): Diagnostic => {
  const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code?.endsWith("_OFF_WALL"));
  expect(ds, src).toHaveLength(1);
  return ds[0]!;
};
const fixed = (src: string, review = false): string =>
  applyFixes(src, offWall(src).fixes ?? [], review ? { maxApplicability: "maybe-incorrect" } : {}).output;
/** What opening `d` joins, without the instance a frame adds. */
const between = (src: string, kind: Kind): string[] => {
  const facts = describePlan(src);
  const list = kind === "door" ? facts.doors : facts.openings;
  return list!.find((x) => /(^|\.)d$/.test(x.id))!.between!.map((id) => id.replace(/^s\./, ""));
};
const walls = (rev: boolean, points: string[], close = ""): string =>
  `{ ${(rev ? [...points].reverse() : points).join(" ")}${close} }`;

/** The report's first plan: the partition was moved from x = 3000 to `mid`, and `d` was left at `(x,y)`. */
const f1 = (kind: Kind, o: { mid?: number; x?: number; y?: number; rev?: boolean; ref?: string } = {}): string[] => {
  const { mid = 3800, x = 3000, y = 700, rev = false, ref = "" } = o;
  return [
    `wall id=shell exterior thickness 200 ${walls(rev, ["(0,0)", "(8000,0)", "(8000,4000)", "(0,4000)"], " close")}`,
    `wall id=mid partition thickness 100 ${walls(rev, [`(${mid},0)`, `(${mid},4000)`])}`,
    `room id=a at (0,0) size ${mid}x4000`,
    `room id=b at (${mid},0) size ${8000 - mid}x4000`,
    "door id=front on shell at 50% width 900",
    `${kind} id=d at (${x},${y}) width 900${ref}`,
  ];
};
/** The report's second plan: the partition between the rooms was deleted. */
const f2 = (kind: Kind, rev = false): string[] => [
  `wall id=shell exterior thickness 200 ${walls(rev, ["(0,0)", "(18000,0)", "(18000,5000)", "(0,5000)"], " close")}`,
  "room id=a at (0,0) size 9000x5000",
  "room id=b at (9000,0) size 9000x5000",
  `${kind} id=d at (9000,2400) width 900`,
];

describe.each(KINDS)("a %s that lost its wall", (kind) => {
  it("is not carried to the nearest one unasked, whichever way the plan is turned or its walls are written", () => {
    for (const frame of FRAMES)
      for (const rev of [false, true]) {
        const src = plan(f1(kind, { rev }), frame);
        const fix = offWall(src).fixes![0]!;
        expect(fix.applicability).toBe("maybe-incorrect");
        expect(fix.title).toMatch(/^attach the \w+ to wall "shell" at [\d.]+%, if that is the wall you meant$/);
        expect(fixed(src)).toBe(src);
        // What the edit offers is still a sound plan, for an author who did mean that wall.
        const out = fixed(src, true);
        expect(compile(out, { noCache: true }).diagnostics).toEqual([]);
        if (kind !== "window") expect(between(out, kind)).toEqual(["exterior", "a"]);
        // A room corner falls between the jambs there, or the edit would have joined a room to the outside.
        const lost = plan(f2(kind, rev), frame);
        expect(fixed(lost)).toBe(lost);
      }
  });

  it("goes back to the wall its statement names", () => {
    for (const frame of FRAMES)
      for (const rev of [false, true])
        for (const ref of ["mid", "partition"]) {
          const src = plan(f1(kind, { x: 3350, y: 2000, rev, ref: ` wall ${ref}` }), frame);
          const out = fixed(src);
          expect(out).toContain(`${kind} id=d on mid at 50% width 900\n`);
          expect(compile(out, { noCache: true }).diagnostics).toEqual([]);
          if (kind !== "window") expect(between(out, kind)).toEqual(["a", "b"]);
        }
  });
});

it("never changes what an opening joins, wherever the partition went", () => {
  // `d` stood between a and b. Every attachment made unasked has to leave it there.
  let asked = 0;
  for (const mid of [1000, 1900, 2600, 3400, 4100, 6900])
    for (const y of [600, 1400, 2000, 2700, 3400])
      for (const kind of ["door", "opening"] as const) {
        const src = plan(f1(kind, { mid, y }));
        const fix = offWall(src).fixes?.[0];
        if (!fix) continue;
        asked++;
        expect(fixed(src), src).toBe(src);
      }
  expect(asked).toBeGreaterThan(40);
});

it("does not take the next partition for the one that was moved", () => {
  // b lies between x = 3000 and 4000, and its wall to a was deleted: the nearest is its wall to c.
  for (const ref of ["", " wall partition", " wall next"]) {
    const src = plan([
      "wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }",
      "wall id=next partition thickness 100 { (4000,0) (4000,4000) }",
      "room id=a at (0,0) size 3000x4000",
      "room id=b at (3000,0) size 1000x4000",
      "room id=c at (4000,0) size 5000x4000",
      `door id=d at (3000,2000) width 900${ref}`,
    ]);
    expect(offWall(src).fixes![0]!.applicability, ref).toBe("maybe-incorrect");
    expect(between(fixed(src, true), "door")).toEqual(["b", "c"]);
    expect(fixed(src)).toBe(src);
  }
});

it("attaches unasked between the same two rooms, when the wall is drawn just past its reach of their edge", () => {
  // A 50 mm wall reaches 75 mm. At 76 to 200 mm it still divides a from b.
  for (const kind of ["door", "opening"] as const)
    for (const [offset, ok] of [
      [76, true],
      [150, true],
      [200, true],
      [201, false],
    ] as const) {
      const src = plan([
        "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
        `wall id=mid partition thickness 50 { (${3000 + offset},0) (${3000 + offset},4000) }`,
        "room id=a at (0,0) size 3000x4000",
        "room id=b at (3000,0) size 5000x4000",
        `${kind} id=d at (3000,2000) width 900`,
      ]);
      expect(offWall(src).fixes![0]!.applicability, String(offset)).toBe(ok ? "machine-applicable" : "maybe-incorrect");
      if (ok) expect(between(fixed(src), kind)).toEqual(["a", "b"]);
    }
});

it("asks when a named wall would take the opening out of its room, or matches two walls", () => {
  const body = (ref: string, extra = "") =>
    plan([
      "wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      extra,
      "room id=b at (0,0) size 6000x500",
      "room id=a at (0,500) size 6000x3500",
      `door id=d at (3000,900) width 900 wall ${ref}`,
    ]);
  // The nearest stretch of the shell is b's, not a's.
  const src = body("shell");
  expect(offWall(src).fixes![0]!.applicability).toBe("maybe-incorrect");
  expect(between(fixed(src, true), "door")).toEqual(["exterior", "b"]);

  const one = f1("window", { x: 2000, y: 400, ref: " wall exterior" });
  expect(offWall(plan(one)).fixes![0]!.applicability).toBe("machine-applicable");
  const shed = "wall id=shed exterior thickness 200 { (20000,0) (24000,0) }";
  expect(offWall(plan([...one, shed])).fixes![0]!.applicability).toBe("maybe-incorrect");
  // A wall that comes down hosts nothing, so it is not a second answer.
  const down = shed.replace("200 {", "200 status demolish {");
  expect(offWall(plan([...one, down])).fixes![0]!.applicability).toBe("machine-applicable");
});

it("asks where the wall runs across the end of a missing partition, whatever the wall's category", () => {
  // With a category other than `exterior`, the rooms' edges alone say that the wall joins a and b (review of RM9.915).
  const rooms = ["room id=a at (0,0) size 9000x5000", "room id=b at (9000,0) size 9000x5000"];
  const ring = ["(0,0)", "(18000,0)", "(18000,5000)", "(0,5000)"];
  // The second has the outline outside and a corridor with no room between it and the wall named `line`.
  const shapes = (rev: boolean) => [
    [`wall id=shell brick thickness 200 ${walls(rev, ring, " close")}`, ...rooms],
    [
      "wall id=shell exterior thickness 200 { (0,-1500) (18000,-1500) (18000,5000) (0,5000) close }",
      `wall id=line partition thickness 100 ${walls(rev, ring.slice(0, 2))}`,
      ...rooms,
    ],
  ];
  // The opening 300 wide stands clear of the rooms' corner, and both rooms' edges are still within reach of it.
  let asked = 0;
  for (const frame of FRAMES)
    for (const rev of [false, true])
      for (const [i, lines] of shapes(rev).entries())
        for (const ref of ["", i ? " wall line" : " wall shell"])
          for (const [x, width] of [
            [9000, 900],
            [8820, 300],
          ])
            for (const kind of KINDS) {
              const src = plan([...lines, `${kind} id=d at (${x},2400) width ${width}${ref}`], frame);
              if (offWall(src).fixes) asked++;
              expect(fixed(src), src).toBe(src);
            }
  expect(asked).toBeGreaterThan(200);
});

it("sees the rooms of a placed component", () => {
  // As above: the nearest stretch of the named wall is b's, and the door stands in a.
  for (const [strip, y] of [
    [500, 900],
    [0, 900],
  ] as const) {
    const src = [
      'plan "P" {',
      "component c() {",
      "wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      ...(strip ? [`room id=b at (0,0) size 6000x${strip}`] : []),
      `room id=a at (0,${strip}) size 6000x${4000 - strip}`,
      "}",
      "place c() as s at (1000,1000)",
      `door id=d at (4000,${1000 + y}) width 900 wall s.shell`,
      "}",
    ].join("\n");
    expect(offWall(src).fixes![0]!.applicability).toBe(strip ? "maybe-incorrect" : "machine-applicable");
    expect(between(fixed(src, true), "door")).toEqual(["exterior", strip ? "b" : "a"]);
  }
});

it("asks in a placed component that holds no room, which cannot see the rooms around it", () => {
  const src = (inside: string[], outside: string[], kind: Kind, ref: string) =>
    [
      'plan "P" {',
      "component c() {",
      "wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      `${kind} id=d at (3000,900) width 900${ref}`,
      ...inside,
      "}",
      "place c() as s at (0,0)",
      ...outside,
      "}",
    ].join("\n");
  const rooms = ["room id=b at (0,0) size 6000x500", "room id=a at (0,500) size 6000x3500"];
  const whole = ["room id=a at (0,0) size 6000x4000"];
  for (const kind of KINDS)
    for (const ref of [" wall shell", " wall exterior"]) {
      // The door stands in a, and the nearest stretch of the wall is b's.
      const out = src([], rooms, kind, ref);
      expect(offWall(out).fixes![0]!.title).toMatch(/, if that is the wall you meant$/);
      expect(fixed(out)).toBe(out);
      if (kind !== "window") expect(between(fixed(out, true), kind)).toEqual(["exterior", "b"]);
      // Rooms of its own are seen, and so is the plan that places nothing.
      expect(fixed(src(whole, [], kind, ref))).toContain(`${kind} id=d on shell at 15% width 900`);
      const bare = plan(src([], [], kind, ref).split("\n").slice(2, 4));
      expect(fixed(bare)).toContain(`${kind} id=d on shell at 15% width 900`);
    }
});

it("says both that a column stands in front and that the wall is a guess", () => {
  const column = "column at (700,200) size 300x300";
  const title = (ref: string) => offWall(plan([...f1("door", { x: 1000, y: 900, ref }), column])).fixes![0]!.title;
  expect(title("")).toMatch(/%, where a column stands in front of it, if that is the wall you meant$/);
  expect(title(" wall shell")).toMatch(/%, where a column stands in front of it$/);
});

it("reads rooms under Chinese names, and a polygon with one vertex too many", () => {
  for (const ref of ["", " wall shell"]) {
    const src = plan([
      "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      'room id=a polygon (0,0) (4000,0) (8000,0) (8000,4000) (0,4000) label "客厅"',
      `window id=d at (2000,-700) width 900${ref}`,
    ]);
    if (ref) expect(fixed(src)).toContain("window id=d on shell at 8.333% width 900\n");
    else expect(fixed(named(src, offWall(src)))).toContain("window id=d on shell at 8.333% width 900\n");
  }
});

it("the command line, `repair` and the editor all leave it to the author", async () => {
  const src = plan(f1("door"));
  expect(repair(src).source).toBe(src);
  const range = { start: src.indexOf("door id=d "), end: src.length };
  const actions = codeActions(src, range, lint(src));
  expect(actions.map((a) => [a.diagnostic.code, a.isPreferred])).toEqual([["W_DOOR_OFF_WALL", false]]);
  await withTmpDir(async (dir) => {
    const file = join(dir, "f.arch");
    writeFileSync(file, src);
    const safe = JSON.parse((await runArch(["fix", file, "--json"], {})).stdout);
    expect(safe).toMatchObject({ applied: [], wrote: false });
    expect(safe.unfixedWarnings).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        reason: expect.stringMatching(/^needs review \(--unsafe\): .*if that is the wall you meant$/),
      }),
    );
    expect(readFileSync(file, "utf8")).toBe(src);
    await runArch(["fix", file, "--unsafe", "--json"], {});
    expect(readFileSync(file, "utf8")).toContain("door id=d on shell at 12.5% width 900");
  });
});

describe("in a plan that was not read whole (RM9.992)", () => {
  /** The opening was written for `w`, whose statement `first` is; `v` across the room is the only other wall. */
  const room = (kind: Kind, first: string): string =>
    plan([
      `${first} exterior id=w thickness 200 { (0,0) (4000,0) }`,
      "wall exterior id=v thickness 200 { (0,3000) (4000,3000) }",
      "room id=r at (0,0) size 4000x3000",
      `${kind} id=d at (2000,300) width 1000 wall exterior`,
    ]);
  const fixFile = (src: string, ...args: string[]): Promise<string> =>
    withTmpDir(async (dir) => {
      const file = join(dir, "p.arch");
      writeFileSync(file, src);
      await runArch(["fix", file, ...args]);
      return readFileSync(file, "utf8");
    });

  it.each(KINDS)("`fix` leaves a %s off its wall for the author", async (kind) => {
    // `wal` may be corrected in the same run or not; the opening stays where it was written either way.
    for (const first of ["wal", "wall wall"]) {
      const out = await fixFile(room(kind, first));
      expect(out).toContain(`${kind} id=d at (2000,300) width 1000 wall exterior`);
      const fix = offWall(room(kind, first)).fixes![0]!;
      expect(fix.applicability).toBe("maybe-incorrect");
      expect(fix.title).toMatch(/^attach the \w+ to wall "v" at 50%, if that is the wall you meant$/);
    }
  });

  it.each(KINDS)(
    "nor is a %s moved when its wall is refused for another reason, or its import is missing",
    async (kind) => {
      const refused = room(kind, "wall").replace("thickness 200 {", "thickness 200 face side {");
      const missing = plan(['import "gone.arch": shell', "shell()", ...room(kind, "wall").split("\n").slice(2, 5)]);
      for (const [src, code] of [
        [refused, "E_WALL_FACE"],
        [missing, "E_IMPORT_NOT_FOUND"],
      ] as const) {
        expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain(code);
        expect(offWall(src).fixes![0]!.applicability).toBe("maybe-incorrect");
        expect(await fixFile(src)).toBe(src);
      }
    },
  );

  it.each(KINDS)("a plan that parses still gets a %s attached to the one wall it names", async (kind) => {
    const src = plan(room(kind, "wal").split("\n").slice(2, 5));
    expect(await fixFile(src)).toContain(`${kind} id=d on v at 50% width 1000`);
  });

  it("an imported file that does not parse counts too, and says it once", () => {
    const lib = 'plan "L" {\n  component c() { wal partition thickness 100 { (0,0) (1,0) } }\n}';
    const src = plan(['import "lib.arch": c', ...room("window", "wal").split("\n").slice(2, 5)]);
    const at = (text: string) =>
      compile(src, {
        noCache: true,
        world: { read: (p: string) => (p === "lib.arch" ? text : null) },
      }).diagnostics.find((d) => d.code === "W_WINDOW_OFF_WALL")!.fixes![0]!;
    expect(at(lib).applicability).toBe("maybe-incorrect");
    expect(at(lib).title.match(/if that is the wall you meant/g)).toHaveLength(1);
    expect(at(lib.replace("wal ", "wall ")).applicability).toBe("machine-applicable");
  });
});
