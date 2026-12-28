/** A legal room id is never the access graph's outside (RM9.673). */
import { describe, expect, it } from "vitest";
import { buildReviewSheet } from "../src/cli/review.js";
import { compile, describe as facts, describeRooms, lint, planToJson, taste, validateIntent } from "../src/index.js";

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
