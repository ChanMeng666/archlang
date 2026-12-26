/** checkGraph. */

import { readFileSync } from "node:fs";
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

describe("checkGraph — shared labels on one storey", () => {
  it("does not pass a real edge by choosing the first room. Either suggested id reads back", () => {
    const src = PLAN.replace('"Bedroom"', '"LIVING"');
    const graph = checkGraph(src, { r_b: ["Living", "living"], Living: ["r_b"] });
    expect(graph).toEqual({
      ...PASS,
      ok: false,
      ambiguous_rooms: [{ name: "Living", write: ["r_a", "r_b"] }],
      extra_connections: [["r_a", "r_b"]],
    });
    expect(nextDiagnostic({ diagnostics: [], lint: [], graph })?.message).toBe(
      'graph: "Living" matches 2 rooms. Write r_a or r_b',
    );
    expect(checkGraph(src, { r_a: ["r_b"] })).toEqual(PASS);
    expect(checkGraph(src.replaceAll("Living", "r_a").replaceAll("LIVING", "r_a"), { r_a: ["r_b"] })).toEqual(PASS);
  });

  it("includes repeated instances and every named copy of a loop body, ignoring empty labels", () => {
    const placed = `plan "P" {
      component unit() { room id=r at (0,0) size 1000x1000 label "书房" }
      place unit() as east at (2000,0)
      place unit() as west at (0,0)
    }`;
    expect(checkGraph(placed, { 书房: [] }).ambiguous_rooms).toEqual([{ name: "书房", write: ["east.r", "west.r"] }]);
    expect(checkGraph(placed, { "east.r": [], "west.r": [] })).toEqual(PASS);
    const loop = 'plan "P" { for i in 0..2 { room at (i*3000,0) size 3000x3000 label "" } }';
    expect(checkGraph(loop, { "": [] })).toEqual({ ...PASS, ok: false, missing_rooms: [""] });
    expect(checkGraph(loop, { room_1: [], room_2: [] })).toEqual(PASS);
    expect(checkGraph(loop.replace('label ""', 'label "Hall"'), { Hall: [] }).ambiguous_rooms).toEqual([
      { name: "Hall", write: ["room_1", "room_2"] },
    ]);
  });

  it("lists every matching room in level and source order, qualifying only repeated ids", () => {
    const src = `plan "P" {
      level 2 {
        room id=z at (0,0) size 3000x3000 label "Den"
        room id=a at (3000,0) size 3000x3000 label "den"
      }
      level -1 { room id=a at (0,0) size 3000x3000 label "DEN" }
    }`;
    expect(checkGraph(src, { Den: [] }).ambiguous_rooms).toEqual([{ name: "Den", write: ["L-1/a", "z", "L2/a"] }]);
    expect(checkGraph(src, { "L-1/a": [], z: [], "L2/a": [] })).toEqual(PASS);
  });
});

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
      'graph: "hall" matches 2 rooms. Write L0/hall or L1/hall',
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

  it("a label that fits both storeys, where their ids repeat, is no answer either", () => {
    // `ok: true` for the labels, while the ids were refused: the upper bath has no door.
    const src = HALLS("").replace('"Landing"', '"Hall"').replace('"Bath 2"', '"Bath"');
    const both = [
      { name: "Hall", write: ["L0/hall", "L1/hall"] },
      { name: "Bath", write: ["L0/bath", "L1/bath"] },
    ];
    expect(checkGraph(src, { Hall: ["Bath"] })).toMatchObject({ ok: false, ambiguous_rooms: both });
    // It joins nothing, and passed.
    const self = checkGraph(src, { Hall: ["Hall"] });
    expect(self).toMatchObject({ ok: false, ambiguous_rooms: both.slice(0, 1) });
    expect(nextDiagnostic({ diagnostics: [], lint: [], graph: self })?.message).toBe(
      'graph: "Hall" matches 2 rooms. Write L0/hall or L1/hall',
    );
    // A type likewise.
    expect(checkGraph(HALLS(UP_DOOR), { bathroom: [] }).ambiguous_rooms).toEqual([
      { name: "bathroom", write: both[1]!.write },
    ]);
  });

  it("townhouse: the two landings are named, and what to write is read back", () => {
    const src = readFileSync("examples/townhouse.arch", "utf8");
    const ground = ["Living", "Cloakroom", "Kitchen/Dining"];
    const labels = {
      Hall: [...ground, "Landing"],
      Landing: ["Bedroom 1", "Bathroom", "Bedroom 2", "Study", "Main bedroom"],
    };
    const res = checkGraph(src, labels);
    expect(res.ambiguous_rooms).toEqual([{ name: "Landing", write: ["L2/r_landing", "L3/r_landing"] }]);
    expect(res.missing_connections).toEqual([]);
    const followed = {
      Hall: [...ground, "L2/r_landing"],
      "L2/r_landing": ["Bedroom 1", "Bathroom", "Bedroom 2", "L3/r_landing"],
      "L3/r_landing": ["Study", "Main bedroom", "L3/r_bath"],
    };
    expect(checkGraph(src, followed)).toEqual(PASS);
  });

  it("a label on two storeys is no answer where their ids do not repeat either (RM9.585)", () => {
    const door = "    door between landing and bath2 at 2000 from start width 800 swing into bath2";
    const shared = (up: string): string =>
      HALLS(up, 1, ["landing", "bath2"]).replace('"Landing"', '"HALL"').replace('"Bath 2"', '"Bath"');
    const both = [
      { name: "Hall", write: ["hall", "landing"] },
      { name: "Bath", write: ["bath", "bath2"] },
    ];
    // The lowest storey's was taken: without the upper door the labels passed.
    const res = checkGraph(shared(""), { Hall: ["Bath"], hall: ["landing"] });
    expect(res).toEqual({
      ...PASS,
      ok: false,
      ambiguous_rooms: both,
      extra_connections: [["hall", "bath"]],
    });
    expect(nextDiagnostic({ diagnostics: [], lint: [], graph: res })?.message).toBe(
      'graph: "Hall" matches 2 rooms. Write hall or landing',
    );
    // What it says to write is read back.
    const written = { hall: ["bath", "landing"], landing: ["bath2"] };
    expect(checkGraph(shared(door), written)).toEqual(PASS);
    expect(checkGraph(shared(""), written).missing_connections).toEqual([["landing", "bath2"]]);
    // Even where another room is labelled with the levelled spelling, which is why the bare id is given.
    const taken = shared(door).replace('label "Bath" uses bath', 'label "L1/landing" uses bath');
    expect(checkGraph(taken, { Hall: [] }).ambiguous_rooms).toEqual(both.slice(0, 1));
    expect(checkGraph(taken, written)).toEqual(PASS);
  });

  it("one id of two that repeats is levelled, the other stays bare; a type still means the lowest storey's", () => {
    const three = (label: string): string => `plan "P" { units mm
  level 0 { room id=a at (0,0) size 3000x3000 label "Store" uses storage }
  level 1 { room id=a at (0,0) size 3000x3000 label "${label}" uses office }
  level 2 { room id=b at (0,0) size 3000x3000 label "Store" uses storage }
}`;
    expect(checkGraph(three("Den"), { store: [] }).ambiguous_rooms).toEqual([{ name: "store", write: ["L0/a", "b"] }]);
    // Explicit ids still check the connection. A shared label cannot substitute for either id.
    const same = `plan "P" { units mm
  level 0 { room id=a at (0,0) size 3000x3000 label "Den" room id=b at (3000,0) size 3000x3000 label "Den" }
  level 1 { room id=c at (0,0) size 3000x3000 label "Loft" }
}`;
    expect(checkGraph(same, { a: ["Loft"] }).missing_connections).toEqual([["a", "c"]]);
    expect(checkGraph(same, { Den: ["Loft"] })).toEqual({
      ...PASS,
      ok: false,
      ambiguous_rooms: [{ name: "Den", write: ["a", "b"] }],
    });
    const types = `plan "P" { units mm
  level 0 { room id=a at (0,0) size 3000x3000 uses bedroom }
  level 1 { room id=b at (0,0) size 3000x3000 uses bedroom }
}`;
    expect(checkGraph(types, { MasterRoom: [] })).toEqual(PASS);
  });

  it("the levelled spelling: before a label where the id repeats, after one where not, case-sensitive, ids only", () => {
    const door = "    door between landing and bath2 at 2000 from start width 800 swing into bath2";
    // "Bath" on the ground floor is labelled with the other storey's spelling in both plans.
    const repeated = HALLS(UP_DOOR).replace('"Bath"', '"L1/hall"');
    expect(checkGraph(repeated, { "L1/hall": ["L1/bath"], "L0/hall": ["L0/bath", "L1/hall"] })).toEqual(PASS);
    const single = HALLS(door, 1, ["landing", "bath2"]).replace('"Bath"', '"L1/landing"');
    expect(checkGraph(single, { hall: ["L1/landing", "landing"], landing: ["bath2"] })).toEqual(PASS);
    expect(checkGraph(HALLS(UP_DOOR), { "l1/hall": [], "L1/Landing": [] }).missing_rooms).toEqual([
      "l1/hall",
      "L1/Landing",
    ]);
  });

  it("a shaft joins the storeys it serves, each to the next", () => {
    const storey = (n: number, shaft: string): string =>
      `level ${n} { room id=h${n} at (0,0) size 4000x6000 ${shaft} }`;
    const lift = "elevator id=e at (1000,1000) size 1500x1500";
    const skips = `plan "P" { ${storey(1, lift)} ${storey(2, "")} ${storey(3, lift)} }`;
    expect(checkGraph(skips, { h1: ["h3"], h2: [] })).toEqual(PASS);
    const flight = "stair id=s at (1000,1000) size 1000x3400 dir";
    const three = `plan "P" { ${storey(1, `${flight} up`)} ${storey(2, `${flight} up`)} ${storey(3, `${flight} down`)} }`;
    expect(checkGraph(three, { h1: ["h2"], h2: ["h3"] })).toEqual(PASS);
    expect(checkGraph(three, { h1: ["h2", "h3"], h2: ["h3"] }).missing_connections).toEqual([["h1", "h3"]]);
  });
});
