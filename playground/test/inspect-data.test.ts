import { describe as summary, describeLevel, parse } from "archlang";
import { adaptPlan, buildMesh } from "@chanmeng666/archlang-3d";
import { describe, expect, it } from "vitest";
import gable from "../../packages/archlang-3d/test/fixtures/roofs/gable-cottage.arch?raw";
import lights from "../../packages/archlang-3d/test/fixtures/roofs/window-gable.arch?raw";
import rotated from "../../packages/archlang-3d/test/fixtures/roofs/window-rotated.arch?raw";
import slabs from "../../test/fixtures/slab-clear/levels.arch?raw";
import riverside from "../../examples/showcase/riverside-house.arch?raw";
import { openingRows } from "../../src/sheet-table-nodes.js";
import { findings } from "../src/inspect-checks.js";
import { atSource, catalogue, distance } from "../src/inspect-data.js";

function inspect(source: string, result = adaptPlan(source)) {
  if (!result.ok) throw new Error(result.refusal.message);
  const summaryOfPlan = summary(source);
  return catalogue(buildMesh(result.scene), result.scene, result.storeys, parse(source).plan!, (n) =>
    describeLevel(summaryOfPlan, n),
  );
}

it("measures a two-point wall once and a closed triangle on all three sides", () => {
  const centreline = (path: string) => {
    const { elements } = inspect(`plan "P" {wall id=w exterior thickness 100 {${path}}}`);
    return elements.find((e) => e.kind === "wall")?.rows.find((r) => r.name === "Centreline")?.value;
  };
  for (const end of ["", " close"]) {
    expect(centreline("(0,0) (3000,0)" + end)).toBe("3000 mm");
    expect(centreline("(0,0) arc (3000,0) radius 1500 cw" + end)).toBe("4712.39 mm");
  }
  expect(centreline("(0,0) (3000,0) (3000,4000) close")).toBe("12000 mm");
});

it("prints door and window widths like the schedule on either side of a half hundredth", () => {
  for (const [width, expected] of [
    [900.004, "900"],
    [900.0049, "900"],
    [900.005, "900.01"],
    [900.006, "900.01"],
  ] as const) {
    const source = `plan "P" {
      grid 0
      wall id=w exterior thickness 100 {(0,0) (6000,0)}
      door on w at 1500 width ${width}
      window on w at 4500 width ${width}
      schedule openings
    }`;
    const result = adaptPlan(source);
    if (!result.ok) throw new Error(result.refusal.message);
    const rows = openingRows(result.storeys[0].ir.elements);
    expect(rows.map((r) => r.width)).toEqual([expected, expected]);
    const { elements } = inspect(source, result);
    for (const { kind, id, width } of rows) {
      const item = elements.find((e) => e.kind === kind && e.id === id);
      expect(item?.rows).toContainEqual({ name: "Width", value: width + " mm", origin: "Plan" });
    }
  }
});

it("rounds resolved dimensions once, before the preview snaps them to micrometres", () => {
  const { elements } = inspect(`plan "P" {
    grid 0
    wall id=w exterior thickness 100.0049 height 3000.0049 {(0,0) (6000,0)}
    opening id=o on w at 1500 width 900.0049 head 2100.0049
    window id=g on w at 4500 width 1000 sill 900.0049 head 2200.0049
    column id=c at (200,1000) size 300.0049x400
    furniture id=f counter at (600,1000) size 500.0049x600
    stair id=s at (2000,1000) size 1000x3000 dir up width 800.0049
  }`);
  const value = (id: string, name: string) =>
    elements.find((e) => e.id === id)?.rows.find((r) => r.name === name)?.value;
  expect(value("o", "Width")).toBe("900 mm");
  expect(value("o", "Height")).toBe("2100 mm");
  expect(value("g", "Sill")).toBe("900 mm");
  expect(value("g", "Head")).toBe("2200 mm");
  expect(value("w", "Thickness")).toBe("100 mm");
  expect(value("w", "Design height")).toBe("3000 mm");
  expect(value("c", "Section")).toBe("300 mm × 400 mm");
  expect(value("f", "Footprint")).toBe("500 mm × 600 mm");
  expect(value("s", "Width")).toBe("800 mm");
});

it.each([
  ["stair id=st at (500,2000) size 900x2600 dir down", "", "1000 mm", "Default"],
  ["", " width 800.0049", "800 mm", "Plan"],
])("reads the down stair from its upper storey with lower declaration '%s'", (lower, width, expected, origin) => {
  const upper = `stair id=st at (500,2000) size 1000x2600 dir down${width}`;
  const floor = "wall exterior thickness 200 { (0,0) (5000,0) (5000,6000) (0,6000) close }";
  const source = `plan "Stairs" {
    grid 0
    level 1 { ${floor} }
    level 2 { ${floor} ${lower} }
    level 3 { ${floor} ${upper} }
  }`;
  const { byKey } = inspect(source);
  const stair = byKey.get("L2/stair:st")!;
  expect(stair.rows).toContainEqual({ name: "Width", value: expected, origin });
  expect(source.slice(...stair.span!)).toBe(upper);
  if (lower)
    expect(byKey.get("L1/stair:st")!.rows).toContainEqual({ name: "Width", value: "900 mm", origin: "Default" });
});

it("keeps an expected warning labelled in 3D Checks without control characters", async () => {
  const source =
    'plan "P" { expect W_ROOM_TOO_SMALL reason "A\u202eB\u001b" room id=a at (0,0) size 1500x2000 walls from rooms exterior 100 partition 100 door on a.bottom at center width 800 }';
  const { elements } = inspect(source);
  const rows = await findings(source, elements, false, [], () => true);
  expect(rows).toMatchObject([
    { code: "W_ROOM_TOO_SMALL", message: "Expected (AB) — The room is only 3 m² (under 4 m²)." },
  ]);
});

it("names the outside and the room named exterior separately in door properties", () => {
  const { elements } = inspect(`plan "P" {
    room id=exterior at (0,0) size 3000x4000 label "甲"
    room id=b right-of exterior size 3000x4000 label "乙"
    walls from rooms exterior 200 partition 100
    door id=inner between exterior and b at center width 800
    door id=front on b.top at center width 900
  }`);
  const ends = (id: string) =>
    elements.find((e) => e.kind === "door" && e.id === id)?.rows.find((r) => r.name === "Connects")?.value;
  expect(ends("inner")).toBe("甲 ↔ 乙");
  expect(ends("front")).toBe("exterior ↔ 乙");
});

describe("inspection of the assembled building", () => {
  const src = riverside.replace("Riverside House", "河畔 · House");
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  const facts = summary(src);
  const { elements, byKey } = catalogue(buildMesh(r.scene), r.scene, r.storeys, parse(src).plan!, (n) =>
    describeLevel(facts, n),
  );
  it("names both parts of a roof window on the roof layer and links its own statement", () => {
    const { byKey, elements } = inspect(lights);
    const north = byKey.get("L1/roof:northLight:glass")!;
    expect(north).toMatchObject({ kind: "roof", title: "Roof window", kindLabel: "Roof window" });
    expect(byKey.get("L1/roof:northLight:frame")).toBe(north);
    expect(atSource(elements, lights, lights.indexOf("northLight"))).toEqual([north]);
    expect(north.rows).toContainEqual({ name: "Host roof", value: "roof_1", origin: "Resolved" });
    expect(north.rows.some((r) => r.name === "Vertical build-up")).toBe(false);
    expect(byKey.get("L1/roof:southLight:glass")?.title).toBe("Roof window");
    expect(byKey.get("L1/roof:roof_1:plane-0")).toMatchObject({ title: "Roof", kindLabel: "Roof" });
    expect(inspect(rotated).byKey.get("L1/roof:light:frame")?.title).toBe("Roof window");
  });
  it("links each strip floor to its own room and preserves authored fields", () => {
    const source = `plan "K" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  strip right at (0,0) gap 0 height 2000 {
    room id=a size 3000
    room id=b size 2500 label "西" uses bedroom floor timber
  }
}`;
    const { elements } = inspect(source);
    const a = elements.find((e) => e.kind === "floor" && e.id === "a")!;
    const b = elements.find((e) => e.kind === "floor" && e.id === "b")!;
    expect(a.span).toEqual([107, 126]);
    expect(source.slice(...b.span!)).toBe('room id=b size 2500 label "西" uses bedroom floor timber');
    expect(atSource(elements, source, 107)).toEqual([a]);
    expect(atSource(elements, source, source.indexOf("西"))).toEqual([b]);
    expect(atSource(elements, source, source.indexOf("strip"))).toEqual([]);
    expect(b.rows).toContainEqual({ name: "Use", value: "bedroom", origin: "Plan" });
  });

  it("indexes rooms in zones, branches, loops, storeys and repeated components by declaration", () => {
    const source = `plan "Nested" {
  component unit() { room id=a at (0,0) size 3000x2000 label "同名" }
  level 1 {
    wall exterior thickness 150 { (0,0) (6000,0) }
    zone west {
      if 1 == 1 {
        room id=a at (0,0) size 3000x2000 label ""
      }
    }
  }
  level 2 {
    wall exterior thickness 150 { (0,0) (6000,0) }
    for i in 0..2 {
      room at (3000*i,0) size 3000x2000
    }
    place unit() as left at (0,3000)
    place unit() as right at (6000,3000) mirror x
  }
}`;
    const { elements } = inspect(source);
    const check = (statement: string, level: number, ids: string[]) => {
      const start = source.indexOf(statement);
      expect(start).toBeGreaterThanOrEqual(0);
      const hits = atSource(elements, source, start + 2);
      expect(hits.map((e) => e.id).sort()).toEqual(ids);
      for (const hit of hits)
        expect(hit).toMatchObject({ kind: "floor", level, span: [start, start + statement.length] });
    };
    check('room id=a at (0,0) size 3000x2000 label ""', 1, ["a"]);
    check("room at (3000*i,0) size 3000x2000", 2, ["room_1", "room_2"]);
    check('room id=a at (0,0) size 3000x2000 label "同名"', 2, ["left.a", "right.a"]);
  });

  it("links only the executed statements inside nested then and else blocks", () => {
    const source = lights
      .replace(
        /roof_window id=northLight.*/,
        (w) => `if 1 == 1 {\n    if 1 == 0 {\n      ${w}\n    } else {\n      ${w}\n    }\n  }`,
      )
      .replace(/roof_window id=southLight.*/, (w) => `if 1 == 1 {\n    ${w}\n  }`);
    const { byKey, elements } = inspect(source);
    const north = byKey.get("L1/roof:northLight:glass")!;
    const south = byKey.get("L1/roof:southLight:frame")!;
    expect(atSource(elements, source, source.indexOf("northLight"))).toEqual([]);
    expect(atSource(elements, source, source.lastIndexOf("northLight"))).toEqual([north]);
    expect(atSource(elements, source, source.indexOf("southLight"))).toEqual([south]);
    expect(source.slice(...north.span!)).toMatch(/^roof_window id=northLight/);
    expect(source.slice(...south.span!)).toMatch(/^roof_window id=southLight/);
  });
  it("reports authored slab depths and distinguishes roof build-up from overall height", () => {
    const roof = inspect(gable).elements.find((e) => e.kind === "roof")!;
    expect(roof.rows).toContainEqual({ name: "Form", value: "gable", origin: "Plan" });
    expect(roof.rows).toContainEqual({ name: "Vertical build-up", value: "150 mm", origin: "Default" });
    expect(roof.rows.some((r) => r.name === "Thickness")).toBe(false);
    const fractional = inspect(slabs.replace("height 2750 slab 320", "height 2750.0049 slab 320.0049"));
    expect(fractional.byKey.get("L1/slab:slab")?.rows).toContainEqual({
      name: "Thickness",
      value: "320 mm",
      origin: "Plan",
    });
    expect(fractional.byKey.get("L1/floor:living")?.rows).toContainEqual({
      name: "Floor to floor",
      value: "2750 mm",
      origin: "Plan",
    });
    expect(inspect(slabs).byKey.get("L1/slab:slab")!.rows).toContainEqual({
      name: "Thickness",
      value: "320 mm",
      origin: "Plan",
    });
  });
  it("sizes the tools by the building and its surfaces, not by the hill", () => {
    const source = (r: number) => `plan "Hill" { units mm
      wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=r at (0,0) size 6000x6000
      site { terrain { tri (-${r},-${r},-300) (${r},-${r},-300) (0,${r},-300) } } }`;
    const of = (text: string) => {
      const result = adaptPlan(text);
      if (!result.ok) throw new Error(result.refusal.message);
      const facts = summary(text);
      return catalogue(buildMesh(result.scene), result.scene, result.storeys, parse(text).plan!, (n) =>
        describeLevel(facts, n),
      );
    };
    const [near, far] = [of(source(20000)), of(source(400000))];
    expect(far.byKey.get("L1/outdoor:terrain:ground")).toBeDefined();
    expect(far.box).toEqual(near.box);
    // A surface the plan calls so is no terrain.
    const lawn = of(source(20000).replace(/site \{.*\}(?= \}$)/s, "outdoor lawn id=ground at (9000,0) size 9000x2000"));
    expect(lawn.byKey.get("L1/outdoor:ground")).toBeDefined();
    expect(lawn.box.hi[0]).toBeGreaterThanOrEqual(18);
  });
  it("links all door parts to one local statement and separates authored, resolved and default facts", () => {
    const d = byKey.get("L1/door:d_study")!;
    expect(byKey.get("L1/door:d_study:casing")).toBe(d);
    expect(src.slice(...d.span!)).toMatch(/^door id=d_study/);
    expect(atSource(elements, src, src.indexOf("swing into r_study"))).toEqual([d]);
    expect(d.rows).toEqual(
      expect.arrayContaining([
        { name: "Width", value: "800 mm", origin: "Plan" },
        { name: "Height", value: "2100 mm", origin: "Default" },
        { name: "Swing", value: "Into Study", origin: "Plan" },
        { name: "Connects", value: "Study ↔ Living", origin: "Derived" },
      ]),
    );
  });
  it("keeps repeated ids distinct across storeys and locates all walls from one generator", () => {
    const walls = atSource(elements, src, src.indexOf("walls from rooms"));
    expect(walls.length).toBeGreaterThan(1);
    expect(walls.every((e) => e.level === 1)).toBe(true);
    expect(byKey.get("L1/wall:exterior")).not.toBe(byKey.get("L2/wall:exterior"));
    expect(byKey.get("L1/slab:slab")?.span).toBeUndefined();
    expect(byKey.get("L1/wall:exterior")!.rows).toContainEqual({
      name: "Centreline",
      value: "44800 mm",
      origin: "Derived",
    });
  });
  it("measures an actual cross-level 3D vector and derives treads from resolved geometry", () => {
    expect(distance([40, -55, 10], [340, 1145, 410])).toEqual({ horizontal: 500, vertical: 1200, total: 1300 });
    expect(byKey.get("L1/stair:st")!.rows).toContainEqual({
      name: "Riser height",
      value: "187.5 mm",
      origin: "Derived",
    });
    expect(byKey.get("L1/stair:st")!.rows).toContainEqual({
      name: "Flight 1",
      value: "6 × 283.33 mm",
      origin: "Derived",
    });
  });
});
