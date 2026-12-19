/** AF30: an unmet `adjacency` edge's prompt reads the rooms' real geometry: a door statement only on a shared wall, replayable; rooms apart are told so, with the way between them. */

import { describe, expect, it } from "vitest";
import { compile, feedbackForResult, type Intent, validateIntent } from "../src/index.js";
import { ADJACENCY_DOOR_MIN_RUN_MM } from "../src/intent.js";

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

describe("an unmet adjacency names who, what holds and the next step", () => {
  it("living → hall → bedroom: no shared wall, the way through the hall, no door to paste", () => {
    const { a, prompt } = check(THROUGH_HALL);
    expect(a.contact).toEqual({ kind: "no-shared-wall", a: "living", b: "bedroom", corner: false, via: ["hall"] });
    expect(prompt).toContain('"living-room" (living) and "bedroom" (bedroom) share no wall');
    expect(prompt).toContain("through hall");
    expect(prompt).not.toContain("on their shared wall");
    expect(doorStatements(prompt!)).toEqual([]);
  });

  it("a corner alone is not a shared wall", () => {
    const { a, prompt } = check(CORNER);
    expect(a.contact).toEqual({ kind: "no-shared-wall", a: "living", b: "bedroom", corner: true, via: ["hall"] });
    expect(prompt).toContain("meet only at a corner");
    expect(doorStatements(prompt!)).toEqual([]);
  });

  it("a shared wall with no door: one statement that replays clean and meets the edge", () => {
    const { a, prompt } = check(SHARED);
    expect(a.contact).toEqual({ kind: "shared-wall", a: "living", b: "bedroom", length_mm: 4000 });
    const [stmt, ...more] = doorStatements(prompt!);
    expect([stmt, more]).toEqual(["door between living and bedroom at center width 800", []]);
    const replayed = plan(...SHARED_LINES, stmt!);
    expect(compile(replayed, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain(
      "E_WALL_BETWEEN_NOT_ADJACENT",
    );
    expect(compile(replayed, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(check(replayed).r.violations).toEqual([]);
  });

  it("already joined: no violation and no prompt, so no second door", () => {
    const { r, a, prompt } = check(JOINED);
    expect([r.violations, a.pass, a.contact, prompt]).toEqual([[], true, undefined, undefined]);
  });

  it("a shared wall too short for the door gets no statement, and says how long it must be", () => {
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
    expect(a.contact).toEqual({ kind: "shared-wall", a: "living", b: "bedroom", length_mm: 1000 });
    expect(prompt).toContain(`lengthen that shared wall to ${ADJACENCY_DOOR_MIN_RUN_MM} mm`);
    expect(doorStatements(prompt!)).toEqual([]);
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
    expect(a.contact).toEqual({ kind: "shared-wall", a: "living", b: "bedroom", level: 1, length_mm: 4000 });
    expect(prompt).toContain("wall on level 1 with no door");
  });
});
