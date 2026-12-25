/** checkGraph. */

import { describe, expect, it } from "vitest";
import { checkGraph, nextDiagnostic } from "../src/index.js";

/**
 * Intent-graph check (T3b): compare an intended room-adjacency dict against a plan's
 * compiled interior-door connectivity. Names resolve by id, then case-insensitive
 * label, then room_type; comparisons are undirected and outputs are deterministic.
 */

// r_a ── r_b (interior door on the partition); r_a has the exterior entrance.
const PLAN = `plan "P" {
  units mm
  grid 50
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall partition thickness 100 { (3000,0) (3000,4000) }
  room id=r_a at (0,0) size 3000x4000 label "Living" uses living
  room id=r_b at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
  door id=d_main at (1500,4000) width 1000 wall exterior hinge left swing in
  door id=d_ab at (3000,2000) width 900 wall partition hinge left swing in
}`;

describe("checkGraph", () => {
  it("passes when the intent matches the plan exactly (by id)", () => {
    const res = checkGraph(PLAN, { r_a: ["r_b"] });
    expect(res).toEqual({ ok: true, missing_rooms: [], missing_connections: [], extra_connections: [] });
  });

  it("matches room names by label (case-insensitive)", () => {
    const res = checkGraph(PLAN, { Living: ["bedroom"] });
    expect(res.missing_rooms).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("matches room names by room_type", () => {
    const res = checkGraph(PLAN, { LivingRoom: ["MasterRoom"] });
    expect(res.missing_rooms).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("reports a missing connection the plan lacks", () => {
    // Intend r_a ↔ r_b AND a (non-existent) self-standing extra room link.
    const noPartitionDoor = PLAN.replace(/ {2}door id=d_ab .*\n/, "");
    const res = checkGraph(noPartitionDoor, { r_a: ["r_b"] });
    expect(res.ok).toBe(false);
    expect(res.missing_connections).toEqual([["r_a", "r_b"]]);
    expect(res.extra_connections).toEqual([]);
  });

  it("reports an extra connection the plan has but the intent omits", () => {
    const res = checkGraph(PLAN, { r_a: [] });
    expect(res.ok).toBe(false);
    expect(res.extra_connections).toEqual([["r_a", "r_b"]]);
    expect(res.missing_connections).toEqual([]);
  });

  it("reports intended rooms that do not resolve", () => {
    const res = checkGraph(PLAN, { r_a: ["ghost"], nowhere: ["r_b"] });
    expect(res.missing_rooms).toEqual(["ghost", "nowhere"]);
    expect(res.ok).toBe(false);
  });

  it("is deterministic (identical result across runs)", () => {
    expect(checkGraph(PLAN, { r_a: ["r_b"] })).toEqual(checkGraph(PLAN, { r_a: ["r_b"] }));
  });

  it("reports every intended room missing on a fatal compile error", () => {
    const res = checkGraph(`plan "X" { room at (0,0) size 0x0 }`, { a: ["b"] });
    expect(res.ok).toBe(false);
    expect(res.missing_rooms).toEqual(["a"]);
  });
});

/**
 * A room id is unique in its storey only (card RM9.549). `hall` and `bath` stand on both storeys here, a
 * stair joins the halls, and only the ground floor's bath has a door unless `up` gives the upper one its own.
 */
const HALLS = (up: string, level = 1, ids = ["hall", "bath"], stair = true): string => `plan "Two halls" {
  units mm
  level 0 "G" {
    room id=hall at (0,0) size 3000x6000 label "Hall" uses hall
    room id=bath at (3000,0) size 3000x6000 label "Bath" uses bath
    walls from rooms exterior 300 partition 100
    door on hall.bottom at center width 1000 swing into hall
    door between hall and bath at 2000 from start width 800 swing into bath
    ${stair ? "stair id=s at (150,1200) size 1000x3400 dir up" : ""}
  }
  level ${level} "U" {
    room id=${ids[0]} at (0,0) size 3000x6000 label "Landing" uses circulation
    room id=${ids[1]} at (3000,0) size 3000x6000 label "Bath 2" uses bath
    walls from rooms exterior 300 partition 100
${up}
    ${stair ? "stair id=s at (150,1200) size 1000x3400 dir down" : ""}
  }
}`;
const UP_DOOR = "    door between hall and bath at 2000 from start width 800 swing into bath";
const PASS = { ok: true, missing_rooms: [], missing_connections: [], extra_connections: [] };

describe("checkGraph — a room id on two storeys", () => {
  it("a bare id on both is no answer: it is named with the spellings to choose from", () => {
    // `ok: true` before RM9.549, though the upper bath has no door.
    const res = checkGraph(HALLS(""), { hall: ["bath"] });
    expect(res).toEqual({
      ok: false,
      missing_rooms: [],
      ambiguous_rooms: [
        { name: "hall", write: ["L0/hall", "L1/hall"] },
        { name: "bath", write: ["L0/bath", "L1/bath"] },
      ],
      missing_connections: [],
      extra_connections: [
        ["L0/hall", "L0/bath"],
        ["L0/hall", "L1/hall"],
      ],
    });
    expect(nextDiagnostic({ diagnostics: [], lint: [], graph: res })?.message).toBe(
      'graph: room id "hall" is on 2 storeys; write L0/hall or L1/hall',
    );
  });

  it("what it says to write is read back, each storey for itself", () => {
    const full = { "L0/hall": ["L0/bath", "L1/hall"], "L1/hall": ["L1/bath"] };
    expect(checkGraph(HALLS(UP_DOOR), full)).toEqual(PASS);
    expect(checkGraph(HALLS(""), full)).toEqual({
      ...PASS,
      ok: false,
      missing_connections: [["L1/hall", "L1/bath"]],
    });
    expect(checkGraph(HALLS(UP_DOOR), { "L0/hall": ["L0/bath", "L1/hall"] }).extra_connections).toEqual([
      ["L1/hall", "L1/bath"],
    ]);
  });

  it("a label is looked up on every storey, and a stair between them is a connection", () => {
    const labels = { Hall: ["Bath", "Landing"], Landing: ["Bath 2"] };
    expect(checkGraph(HALLS(UP_DOOR), labels)).toEqual(PASS);
    expect(checkGraph(HALLS(""), labels).missing_connections).toEqual([["L1/hall", "L1/bath"]]);
    // Without the shaft nothing joins the halls.
    const apart = checkGraph(HALLS(UP_DOOR, 1, undefined, false), labels);
    expect(apart).toEqual({ ...PASS, ok: false, missing_connections: [["L0/hall", "L1/hall"]] });
  });

  it("a basement, and rooms with no written id, which are numbered from one on each storey", () => {
    expect(checkGraph(HALLS(UP_DOOR, -1), { hall: [] }).ambiguous_rooms).toEqual([
      { name: "hall", write: ["L-1/hall", "L0/hall"] },
    ]);
    const bare = `plan "P" { units mm
  level 0 { room at (0,0) size 3000x3000 label "A" }
  level 1 { room at (0,0) size 3000x3000 label "B" }
}`;
    expect(checkGraph(bare, { A: [], B: [] })).toEqual(PASS);
  });

  it("where no id repeats, the ids stay bare, and the levelled spelling reads too", () => {
    const door = "    door between landing and bath2 at 2000 from start width 800 swing into bath2";
    const src = HALLS(door, 1, ["landing", "bath2"]);
    expect(checkGraph(src, {})).toEqual({
      ...PASS,
      ok: false,
      extra_connections: [
        ["hall", "bath"],
        ["hall", "landing"],
        ["landing", "bath2"],
      ],
    });
    expect(checkGraph(src, { hall: ["bath", "landing"], landing: ["bath2"] })).toEqual(PASS);
    expect(checkGraph(src, { "L0/hall": ["bath", "L1/landing"], landing: ["bath2"] })).toEqual(PASS);
    // A plan without storeys has no levelled spelling.
    expect(checkGraph(PLAN, { "L0/r_a": [] }).missing_rooms).toEqual(["L0/r_a"]);
  });
});
