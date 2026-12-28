/** A legal room id is never the access graph's outside (RM9.673). */
import { describe, expect, it } from "vitest";
import { countAnalysisSteps, countAnalysisWithin } from "../src/analysis-steps.js";
import { buildReviewSheet } from "../src/cli/review.js";
import {
  compile,
  describe as facts,
  describeRooms,
  diffPlans,
  impact,
  lint,
  planToJson,
  taste,
  validateIntent,
} from "../src/index.js";

const pair = (id: string, extra = "") => `plan "P" {
  room id=${id} at (0,0) size 3000x4000 label "甲"
  room id=b right-of ${id} size 3000x4000 label "乙"
  walls from rooms exterior 200 partition 100
  door between ${id} and b at center width 800
  ${extra}
}`;

function graph(source: string) {
  const sheet = buildReviewSheet(source);
  if ("kind" in sheet) throw new Error(sheet.kind);
  const start = sheet.svg.indexOf('<g id="rv-access-graph">');
  expect(start).toBeGreaterThan(0);
  return sheet.svg.slice(start, sheet.svg.indexOf('<g id="rv-tags">', start));
}

describe("a room and the outside", () => {
  it.each(["exterior", "a", "outside", "level", "L0_exterior", "exterior_1"])(
    "a single partition door joins %s to b and gives neither room a way in",
    (id) => {
      const source = pair(id);
      const s = facts(source, { facts: ["syntax", "egress"] });
      expect(s.ok).toBe(true);
      expect(s.access.entrances).toEqual([]);
      expect(s.access.hasEntrance).toBe(false);
      expect(s.access.edges).toMatchObject([{ between: [id, "b"], exterior: false }]);
      expect(s.access.rooms).toEqual(
        [id, "b"].map((id) => ({ id, reachable: false, depthFromEntrance: null, bottleneckClearWidth: null })),
      );
      expect(s.input_graph).toEqual({ [id]: ["b"], b: [id] });
      expect(s.syntax).toMatchObject({ k: 1, cycleRank: 0, rooms: [{ depth: null }, { depth: null }] });
      expect(s.egress?.exits).toEqual([]);
      expect(planToJson(source).json?.edges).toEqual([{ from: id, to: "b", via: "door", type: "interior" }]);
      expect(validateIntent(source, { reachable: true }).satisfied).toBe(0);
      expect(validateIntent(source, { adjacency: { requiredEdges: { 甲: ["乙"] }, source: "brief" } }).satisfied).toBe(
        1,
      );
      expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
      const svg = graph(source);
      expect(svg).not.toContain("ENTRANCE");
      expect(svg.match(/<line /g)).toHaveLength(2);
    },
  );

  it.each(["exterior", "b"])("a real front door into %s starts depth at one", (room) => {
    const source = pair("exterior", `door id=front on ${room}.top at center width 980`);
    const s = facts(source, { facts: ["syntax", "egress"] });
    expect(s.ok).toBe(true);
    expect(s.access.entrances).toEqual(["front"]);
    expect(s.access.edges).toMatchObject([
      { between: ["exterior", "b"], exterior: false },
      { between: ["exterior", room], exterior: true },
    ]);
    expect(s.doors[1]?.between).toEqual(["exterior", room]);
    expect(s.input_graph).toEqual({ exterior: ["b"], b: ["exterior"] });
    const depths = room === "b" ? [2, 1] : [1, 2];
    expect(s.access.rooms.map((r) => r.depthFromEntrance)).toEqual(depths);
    expect(s.access.rooms.map((r) => r.bottleneckClearWidth)).toEqual(depths.map((d) => (d === 1 ? 920 : 740)));
    expect(s.syntax?.rooms.map((r) => r.depth)).toEqual(depths);
    expect(s.egress?.exits).toMatchObject([{ door: "front", room }]);
    expect(planToJson(source).json?.edges?.[1]).toEqual({ from: "exterior", to: room, type: "front", via: "door" });
    expect(validateIntent(source, { reachable: true }).satisfied).toBe(1);
    expect(lint(source).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");
    const svg = graph(source);
    expect(svg.match(/>ENTRANCE</g)).toHaveLength(1);
    expect(svg.match(/<line /g)).toHaveLength(3);
    const picked = describeRooms(s, ["exterior"]);
    const ids = room === "b" ? ["door_1"] : ["door_1", "front"];
    expect(picked.doors.map((d) => d.id)).toEqual(ids);
    expect(picked.access.edges.map((e) => e.doorId)).toEqual(ids);
    expect(compile(source, { accessible: true }).svg).toContain(
      `entrance via the door to ${room === "b" ? "乙" : "甲"}`,
    );
  });

  it("keeps both leaves of b's front door out of a filter on the other room", () => {
    const s = facts(
      pair(
        "exterior",
        `door id=first on b.top at 1000 from start width 1000 hinge left
      door id=second on b.top at 2000 from start width 1000 hinge right`,
      ),
    );
    expect(s.ok).toBe(true);
    expect(s.access.entrances).toEqual(["first"]);
    expect(s.access.edges[1]?.leaves).toEqual(["first", "second"]);
    expect(describeRooms(s, ["exterior"]).doors.map((d) => d.id)).toEqual(["door_1"]);
  });

  it("a yard wall shuts off the only way in until there is a gap", () => {
    const yard = (end: number) =>
      pair(
        "exterior",
        `door id=back on b.bottom at center width 900
      wall id=yard exterior thickness 200 { (0,4000) (0,8000) (6000,8000) (6000,${end}) }`,
      );
    const s = facts(yard(4000), { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.access.entrances).toEqual([]);
    expect(s.access.edges[1]).toMatchObject({ between: ["", "b"], closedGround: "@back" });
    expect(s.egress?.exits).toEqual([]);
    expect(describeRooms(s, ["exterior"]).doors.map((d) => d.id)).toEqual(["door_1"]);
    expect(facts(yard(6000)).access.entrances).toEqual(["back"]);
  });

  it("scores a small room's internal door even when the hall is named exterior", () => {
    const source = pair("exterior", "door id=front on b.top at center width 900")
      .replace('label "甲"', 'label "甲" uses hall')
      .replace('label "乙"', 'label "乙" uses bedroom');
    expect(taste(source).criteria.find((c) => c.id === "R16")?.measured).toEqual({ num: 0, den: 1 });
  });

  it("keeps a cased opening onto water separate from the room with the same printed endpoint", () => {
    const src = pair(
      "exterior",
      `opening id=pond on b.top at center width 900
      outdoor id=w water at (3000,-3000) size 3000x3000`,
    );
    const s = facts(src);
    expect(s.ok).toBe(true);
    expect(s.openings[0]?.between).toEqual(["exterior", "b"]);
    expect(s.access.edges[1]).toMatchObject({ exterior: false, between: ["", "b"], onto: "water" });
    expect(s.access.hasEntrance).toBe(false);
    expect(describeRooms(s, ["exterior"]).openings).toEqual([]);
  });
});

describe("diff and impact keep the outside out of room pairing", () => {
  const front = "door id=front at (4500,0) width 900 wall w";
  const inner = "door id=front at (3000,2000) width 900 wall p";
  const body = (id: string | null, door = front, bed = "b") => `
    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    wall id=p partition thickness 100 { (3000,0) (3000,4000) }
    ${id ? `room id=${id} at (0,0) size 3000x4000 label "Hall"` : ""}
    room id=${bed} at (3000,0) size 3000x4000 label "Bed"
    ${door}
  `;
  const plan = (text: string) => `plan "P" { ${text} }`;
  const compare = (a: string, b: string) => {
    const diff = diffPlans(a, b);
    const report = impact(a, b);
    expect(diff.ok).toBe(true);
    expect(report.ok).toBe(true);
    return { diff, report };
  };

  it.each(["hall", null])("an unrelated front door stays put when the hall becomes %s", (id) => {
    const { diff, report } = compare(plan(body("exterior")), plan(body(id)));
    expect(diff.openings).toEqual([]);
    expect(diff.summary.some((s) => s.includes("front"))).toBe(false);
    expect(report.changed.some((c) => c.id === "front")).toBe(false);
  });

  it.each(["door", "opening"])("records a %s changing from a room to the outside with identical wire ids", (kind) => {
    const inside = plan(body("exterior", inner.replace("door", kind)));
    const outside = plan(body("exterior", front.replace("door", kind)));
    const { diff, report } = compare(inside, outside);
    const joins = 'joins room "exterior" and b → exterior and b';
    expect(diff.openings).toMatchObject([
      { id: "front", change: "rehosted", betweenBefore: ["exterior", "b"], between: ["exterior", "b"] },
    ]);
    expect(diff.summary).toContain(`${kind} front ${joins}`);
    expect(report.changed.find((c) => c.id === "front")?.detail).toContain(joins);
    const back = compare(outside, inside.replace("900", "1100"));
    expect(back.diff.openings[0]?.change).toBe("resized");
    expect(back.diff.summary).toContain(`${kind} front joins exterior and b → room "exterior" and b`);
    expect(back.report.changed.find((c) => c.id === "front")?.detail).toContain('→ room "exterior" and b');
  });

  it("traces the changed bedroom alone even when the removed hall sorts first", () => {
    const { report } = compare(
      plan(body("exterior", front, "y")),
      plan(body(null, front, "z").replace("Bed", "Other")),
    );
    const row = report.changed.find((c) => c.id === "front");
    expect(row?.why).toEqual([{ via: "joins", name: "y", change: "removed" }]);
  });

  it("pairs an interior room rename and keeps a window's room distinct from the outside", () => {
    expect(compare(plan(body("exterior", inner)), plan(body("hall", inner))).diff.openings).toEqual([]);
    const win = front.replace("door", "window");
    const { diff, report } = compare(plan(body("exterior", win.replace("4500", "1500"))), plan(body("exterior", win)));
    expect(diff.summary).toContain('window front joins room "exterior" → b');
    expect(report.changed.find((c) => c.id === "front")?.detail).toContain('joins room "exterior" → b');
  });

  it("recognizes both leaves, water and closed ground when the unrelated hall is removed", () => {
    const leaves = `door id=first at (4000,0) width 1000 wall w hinge left
      door id=second at (5000,0) width 1000 wall w hinge right`;
    const pond = `${front} outdoor id=lake water at (3000,-3000) size 3000x3000`;
    const court = `${front} wall id=yard exterior thickness 200 { (0,0) (0,-4000) (6000,-4000) (6000,0) }`;
    for (const [text, edge] of [
      [leaves, { leaves: ["first", "second"] }],
      [pond, { onto: "water" }],
      [court, { closedGround: "@front" }],
    ] as const) {
      const a = plan(body("exterior", text));
      expect(facts(a).access.edges[0]).toMatchObject(edge);
      const { diff, report } = compare(a, plan(body(null, text)));
      expect(diff.openings).toEqual([]);
      expect(report.changed.filter((c) => c.kind === "door")).toEqual([]);
    }
  });

  it("charges one step per projected edge, including the separate lowest-level copy", () => {
    const levels = (door: string) => plan(`level 0 { ${body("a", door)} } level 1 { ${body("a", "")} }`);
    const bare = countAnalysisSteps(() => facts(levels("")));
    const source = levels(front);
    const withDoor = countAnalysisSteps(() => facts(source));
    expect(bare.value.ok && withDoor.value.ok).toBe(true);
    expect(withDoor.value.levels?.map((l) => l.access.edges.length)).toEqual([1, 0]);
    expect(withDoor.steps - bare.steps).toBe(2);
    expect(countAnalysisWithin(bare.steps + 1, () => facts(source)).stopped).toBe(true);
    expect(countAnalysisWithin(bare.steps + 2, () => facts(source)).stopped).toBe(false);
  });

  it("reads the upper storey's edge even when the lower one has the same door id", () => {
    const levels = (door: string) => plan(`level 0 { ${body("exterior")} } level 1 { ${body("exterior", door)} }`);
    const { diff, report } = compare(levels(inner), levels(front));
    expect(diff.openings).toEqual([]);
    expect(report.changed).toEqual([]);
    expect(report.other_storeys?.find((s) => s.level === 1)?.changed.find((c) => c.id === "front")?.detail).toContain(
      'joins room "exterior" and b → exterior and b',
    );
  });

  it("keeps each qualified id in its own instance and preserves ordinary exterior wording", () => {
    const placed = (door: string) =>
      plan(`component wing() { ${body("exterior", door)} }
      place wing() as left at (0,0)
      place wing() as right at (8000,0)`);
    const { diff, report } = compare(placed(inner), placed(front));
    for (const id of ["left", "right"]) {
      const joins = `joins ${id}.exterior and ${id}.b → exterior and ${id}.b`;
      expect(diff.summary).toContain(`door ${id}.front ${joins}`);
      expect(report.changed.find((c) => c.id === `${id}.front`)?.detail).toContain(joins);
    }
    const normal = compare(plan(body("a", inner)), plan(body("a")));
    expect(normal.diff.summary).toContain("door front joins a and b → exterior and b");
    expect(normal.report.changed[0]?.detail).toBe('re-hosted: wall "p" → wall "w"; joins a and b → exterior and b');
  });
});
