/** AF30: an unmet `adjacency` edge's prompt reads the rooms' real geometry: a door statement only on a shared wall, replayable; rooms apart are told so, with the way between them. */

import { describe, expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { compile, feedbackForResult, type Intent, validateIntent } from "../src/index.js";

const BRIEF: Intent = {
  adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "living next to bedroom" },
};

const plan = (...lines: string[]): string => `plan "P" {\n  units mm\n  grid 100\n  ${lines.join("\n  ")}\n}\n`;

/** living → hall → bedroom in a row: living and bedroom share no wall and do not touch. */
const THROUGH_HALL = plan(
  "room id=living at (0,0) size 4000x4000 uses living",
  "room id=hall right-of living size 1500x4000 uses hall",
  "room id=bedroom right-of hall size 3000x4000 uses bedroom",
  "walls from rooms exterior 200 partition 100",
  "door on hall.bottom at center width 900 swing into hall",
  "door between living and hall at center width 800",
  "door between hall and bedroom at center width 800",
  "window on living.left width 1500",
  "window on bedroom.right width 1200",
);

/** Living and bedroom on a diagonal of a 2 × 2 grid: they meet only at the centre point. */
const CORNER = plan(
  "room id=living at (0,0) size 4000x4000 uses living",
  "room id=hall at (4000,0) size 3000x4000 uses hall",
  "room id=store at (0,4000) size 4000x3000 uses storage",
  "room id=bedroom at (4000,4000) size 3000x3000 uses bedroom",
  "walls from rooms exterior 200 partition 100",
  "door on hall.top at center width 900 swing into hall",
  "door between living and hall at center width 800",
  "door between hall and bedroom at center width 800",
  "door between living and store at center width 800",
  "window on living.left width 1500",
  "window on bedroom.right width 1200",
);

/** Living and bedroom side by side over a hall: a 4000 mm shared wall with no door in it. */
const SHARED_LINES = [
  "room id=living at (0,0) size 4000x4000 uses living",
  "room id=bedroom right-of living size 3000x4000 uses bedroom",
  "room id=hall at (0,4000) size 7000x1500 uses hall",
  "walls from rooms exterior 200 partition 100",
  "door on hall.bottom at center width 900 swing into hall",
  "door between living and hall at center width 800",
  "door between hall and bedroom at center width 800",
  "window on living.left width 1500",
  "window on bedroom.right width 1200",
];
const SHARED = plan(...SHARED_LINES);
/** The same, already joined by a door. */
const JOINED = plan(...SHARED_LINES, "door between living and bedroom at center width 800");

const check = (src: string) => {
  const r = validateIntent(src, BRIEF);
  const i = r.violations.findIndex((v) => v.code === "E_INTENT_NOT_ADJACENT");
  const a = r.assertions.find((x) => x.predicate.kind === "adjacent")!;
  return { r, a, prompt: i >= 0 ? feedbackForResult(r)[i]! : undefined };
};
/** Every `door between … at …` statement a prompt hands over as paste-ready. */
const doorStatements = (prompt: string): string[] =>
  [...prompt.matchAll(/`(door between [^`]+ at [^`]+)`/g)].map((m) => m[1]!);

const fillExample = (example: string, values: Record<string, string>): string =>
  example
    .split(" ")
    .map((word) => values[word] ?? word)
    .join(" ");

describe("an unmet adjacency names who, what holds and the next step", () => {
  it("living → hall → bedroom: no shared wall, the way through the hall, no door to paste", () => {
    const { a, prompt } = check(THROUGH_HALL);
    expect(a.contact).toEqual({ kind: "no-shared-wall", a: "living", b: "bedroom", touch: "none", via: ["hall"] });
    expect(prompt).toContain('"living-room" (living) and "bedroom" (bedroom) share no wall (they do not touch');
    expect(prompt).toContain("through hall");
    expect(doorStatements(prompt!)).toEqual([]);
  });

  it("a corner alone is not a shared wall", () => {
    const { a, prompt } = check(CORNER);
    expect(a.contact).toEqual({ kind: "no-shared-wall", a: "living", b: "bedroom", touch: "corner", via: ["hall"] });
    expect(prompt).toContain("meet only at a corner");
    expect(doorStatements(prompt!)).toEqual([]);
  });

  it("replays the window prompt and the door and opening examples on real walls", () => {
    const bare = plan(
      "room id=a at (0,0) size 3000x4000",
      "room id=b at (3000,0) size 3000x4000",
      "walls from rooms exterior 200 partition 100",
    );
    const light = { roomsInclude: [{ concept: "a", windows: { min: 1 } }] };
    const join = { adjacency: { requiredEdges: { a: ["b"] }, source: "join" } };
    const window = feedbackForResult(validateIntent(bare, light))[0]!.split("`")[1]!;
    const door = feedbackForResult(validateIntent(bare, join))[0]!.split("`")[1]!;
    const fix = ERROR_CATALOG.E_INTENT_NOT_ADJACENT!.fix;
    expect(fix).toContain("Replace `a` and `b` with your two room ids");
    const examples = fix.split("`");
    expect([window, door, examples[1], examples[3]]).toEqual([
      "window on <wall> at <pos> width 900",
      "door between a and b at center width 800",
      "door between a and b at center width 800",
      "opening between a and b at center width 800",
    ]);
    const close = bare.lastIndexOf("}");
    for (const sample of [window, door, examples[1]!, examples[3]!]) {
      const line = fillExample(sample, { "<wall>": "a.top", "<pos>": "center", "<a>": "a", "<b>": "b" });
      const wider = `${line.slice(0, line.lastIndexOf("width "))}width 1000`;
      for (const stmt of [line, wider]) {
        const edited = `${bare.slice(0, close)}${stmt}\n${bare.slice(close)}`;
        expect(compile(edited).errors, stmt).toEqual([]);
        expect(validateIntent(edited, sample === window ? light : join).violations, stmt).toEqual([]);
      }
    }
  });

  it("a shared wall with no door: one statement that replays clean and meets the edge", () => {
    const { a, prompt } = check(SHARED);
    expect(a.contact).toEqual({
      kind: "shared-wall",
      a: "living",
      b: "bedroom",
      door: "door between living and bedroom at center width 800",
    });
    const [stmt, ...more] = doorStatements(prompt!);
    expect([stmt, more]).toEqual(["door between living and bedroom at center width 800", []]);
    const replayed = plan(...SHARED_LINES, stmt!);
    expect(compile(replayed, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain(
      "E_WALL_BETWEEN_NOT_ADJACENT",
    );
    expect(compile(replayed, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(check(replayed).r.violations).toEqual([]);
  });

  it("keeps the walls after a CR-only comment when trying the suggested door", () => {
    const src = plan("# shared wall", ...SHARED_LINES).replaceAll("\n", "\r");
    const { a, prompt } = check(src);
    const door = "door between living and bedroom at center width 800";
    expect(a.contact).toEqual({ kind: "shared-wall", a: "living", b: "bedroom", door });
    const suggested = doorStatements(prompt!);
    expect(suggested).toEqual([door]);
    const replayed = src.replaceAll("}", "  " + suggested[0] + "\r}");
    expect(compile(replayed, { noCache: true }).errors).toEqual([]);
    expect(check(replayed).r.violations).toEqual([]);
  });

  it("a brace in a comment after the plan is not the plan's close: the door is still offered", () => {
    const { a } = check(`${SHARED}# rev {B}\n`);
    expect(a.contact).toEqual({
      kind: "shared-wall",
      a: "living",
      b: "bedroom",
      door: "door between living and bedroom at center width 800",
    });
  });

  it("already joined: no violation and no prompt, so no second door", () => {
    const { r, a, prompt } = check(JOINED);
    expect([r.violations, a.pass, a.contact, prompt]).toEqual([[], true, undefined, undefined]);
  });

  it("a shared wall too short for the door: the trial refuses it, so no statement", () => {
    // The bedroom slides down so it shares 1000 mm of the living room's right side.
    const src = plan(
      "room id=living at (0,0) size 4000x4000 uses living",
      "room id=bedroom at (4000,3000) size 3000x4000 uses bedroom",
      "room id=hall at (4000,0) size 3000x3000 uses hall",
      "room id=store at (0,4000) size 4000x3000 uses storage",
      "walls from rooms exterior 200 partition 100",
      "door on hall.top at center width 900 swing into hall",
      "door between living and hall at center width 800",
      "door between hall and bedroom at center width 800",
      "door between living and store at center width 800",
    );
    const { a, prompt } = check(src);
    expect(a.contact).toEqual({ kind: "shared-wall", a: "living", b: "bedroom", refused: "E_OPENING_NIB" });
    expect(prompt).toContain("is refused there");
    expect(doorStatements(prompt!)).toEqual([]);
  });

  it("rooms a wall's thickness apart read as adjacent, but `door between` needs a shared edge: no statement", () => {
    // 100 mm between the rooms, one hand-drawn wall in the gap: describe() calls them adjacent,
    // the resolver's `door between` (exact edges) would be E_WALL_BETWEEN_NOT_ADJACENT.
    const src = plan(
      "room id=living at (0,0) size 4000x4000 uses living",
      "room id=bedroom at (4100,0) size 3000x4000 uses bedroom",
      "wall id=w exterior thickness 200 { (-100,-100) (7200,-100) (7200,4100) (-100,4100) close }",
      "wall id=p partition thickness 100 { (4050,-100) (4050,4100) }",
      "door at (2000,4100) width 900",
    );
    const { a, prompt } = check(src);
    expect(a.contact).toEqual({
      kind: "shared-wall",
      a: "living",
      b: "bedroom",
      refused: "E_WALL_BETWEEN_NOT_ADJACENT",
    });
    expect(doorStatements(prompt!)).toEqual([]);
    const alternatives = prompt!.split("`");
    expect([alternatives[3], alternatives[5]]).toEqual([
      "door on <wall> at <pos> width <mm>",
      "door at (x,y) width <mm>",
    ]);
    for (const example of [alternatives[3]!, alternatives[5]!]) {
      for (const width of ["900", "1000"]) {
        const line = fillExample(example, { "<wall>": "p", "<pos>": "center", "(x,y)": "(4050,2000)", "<mm>": width });
        const edited = `${src.slice(0, src.lastIndexOf("}"))}${line}\n}`;
        expect(compile(edited).errors).toEqual([]);
        expect(validateIntent(edited, BRIEF).violations).toEqual([]);
      }
    }
  });

  it("a round room is never told it meets at a corner or not", () => {
    const src = plan(
      "room id=living at (0,0) size 4000x4000 uses living",
      "room id=bedroom circle at (9000,2000) radius 1500 uses bedroom",
    );
    const { a } = check(src);
    expect(a.contact).toEqual({ kind: "no-shared-wall", a: "living", b: "bedroom", touch: "unmeasured", via: [] });
  });

  it("the reading is not serialized: a result's JSON is what it was", () => {
    const { r, a } = check(THROUGH_HALL);
    expect(a.contact).toBeDefined();
    expect(JSON.stringify(r)).not.toContain("contact");
    expect(Object.keys(a)).not.toContain("contact");
  });

  it("stays advisory: the edge never gates", () => {
    for (const src of [THROUGH_HALL, CORNER, SHARED]) {
      const { r } = check(src);
      expect([r.ok, r.violations.map((v) => [v.code, v.gate])]).toEqual([true, [["E_INTENT_NOT_ADJACENT", false]]]);
    }
  });

  it("names the storey on a multi-storey plan", () => {
    const src = [
      'plan "P" {',
      "  units mm",
      "  level 0 { room id=lobby at (0,0) size 4000x4000 uses hall",
      "    walls from rooms exterior 200 partition 100",
      "    door on lobby.bottom at center width 900 }",
      "  level 1 { room id=living at (0,0) size 4000x4000 uses living",
      "    room id=bedroom right-of living size 3000x4000 uses bedroom",
      "    walls from rooms exterior 200 partition 100 }",
      "}",
    ].join("\n");
    const { a, prompt } = check(src);
    expect(a.contact).toEqual({
      kind: "shared-wall",
      a: "living",
      b: "bedroom",
      level: 1,
      door: "door between living and bedroom at center width 800",
    });
    expect(prompt).toContain("wall on level 1 with no door");
    // Replayed inside level 1, the offered door meets the edge.
    const door = (a.contact as { door: string }).door;
    const replayed = src.replace("partition 100 }\n}", `partition 100\n    ${door} }\n}`);
    expect(replayed).not.toBe(src);
    expect(check(replayed).r.violations).toEqual([]);
  });
});
