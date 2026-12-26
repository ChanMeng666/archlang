/** U.9. Use known wall thicknesses and read the actual typeset lines. */
import { expect, it } from "vitest";
import { room } from "../src/elements/room.js";
import { format } from "../src/format.js";
import { compile, describe, planFromJson, planToJson } from "../src/index.js";
import { completion } from "../src/lsp.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { Scene } from "../src/scene.js";

const bedroom = `plan "Bay" {
  dims auto rooms clear
  wall id=w exterior thickness 200 { (0,0) (3650,0) (3650,3550) (0,3550) close }
  room id=r at (0,0) size 3650x3550 label "Bedroom 1"
}`;
const pair = `room id=a at (0,0) size 3650x3550 label "卧室"
room id=b at (3650,0) size 4000x3550 label "卧室"
walls from rooms exterior 200 partition 100`;
const plan = (body: string) => `plan "Home" {
  dims auto rooms clear
  ${body}
}`;
const axis = (src: string) => src.replace("rooms clear", "rooms");
function draw(src: string) {
  const result = compile(src);
  expect(result.errors).toEqual([]);
  return result;
}
function sizes(scene: Scene) {
  return scene.nodes.flatMap(({ layer, prim }) =>
    layer === "labels" && prim.t === "text" && prim.block ? prim.block.lines.filter(s=>s.endsWith(" mm")) : [],
  );
}

it("keeps the two axes, the area and the report, and draws the size below the area", () => {
  const c = draw(bedroom);
  expect(c.diagnostics).toEqual([]);
  expect(c.scene!.nodes.flatMap(({ layer, prim }) => layer === "dims" && prim.t === "text" ? [prim.value] : [])).toEqual(["3650","3550"]);
  const lines = Array.from(c.svg!.matchAll(/<tspan [^>]*y="([\d.]+)"[^>]*>([^<]*)<\/tspan>/g));
  expect(lines.map(m=>m[2])).toEqual(["11.6 m²","3450 × 3350 mm"]);
  expect(Number(lines[1]![1])).toBeGreaterThan(Number(lines[0]![1]));
  expect(describe(bedroom)).toEqual(describe(axis(bedroom)));
  for (const mode of ["rooms","overall","walls","all",""]) {
    const off = draw(bedroom.replace("rooms clear",mode));
    expect(off.svg).not.toContain("3450 × 3350");
    expect(off.warnings).toEqual([]);
  }
  expect(sizes(draw(bedroom.replace("200","300")).scene!)).toEqual(["3350 × 3250 mm"]);
});

it("charges one extra unit and covers the off-centre stamp in bounds and margin ink", () => {
  const pinned = bedroom.replace('"Bedroom 1"', '"Bedroom 1" at (5100,1800)');
  const getRoom = (s:string) => resolvePlan(s).ir!.elements.find(e=>e.kind==="room")!;
  const r = getRoom(pinned);
  expect(room.drawCost!(r)).toBe(room.drawCost!(getRoom(axis(pinned))) + 1);
  expect(room.bounds(r)).toContainEqual({ x: 5100, y:1800 });
  const {scene} = draw(pinned);
  const stamp = scene!.nodes.find(n=>n.prim.t==="text" && n.prim.block);
  expect(stamp).toMatchObject({marginInk:true,prim:{at:{x:5100},block:{lines:["11.6 m²","3450 × 3350 mm"]}}});
});

it("formats small fractions on the sheet and keeps sizes on unnamed and empty labels", () => {
  const src = bedroom.replace("dims auto",'sheet text { decimal "," } grid 0 dims auto').replace("200","199.001");
  for(const label of ["", 'label ""']) {
    const c = draw(src.replace('label "Bedroom 1"', label));
    expect(sizes(c.scene!)).toEqual(["3450,999 × 3350,999 mm"]);
  }
});

it("reads a derived clear room, a split straight run and both sides of a partial opening", () => {
  expect(sizes(draw(plan("room at (0,0) clear 3450x3350 walls from rooms exterior 200 partition 100")).scene!)).toEqual(["3450 × 3350 mm"]);
  expect(sizes(draw(bedroom.replace("(3650,0)","(2000,0) (3650,0)")).scene!)).toEqual(["3450 × 3350 mm"]);
  const c = draw(plan(pair+" { open between a and b width 1200 }"));
  expect(c.diagnostics).toEqual([]);
  expect(sizes(c.scene!)).toEqual(["3500 × 3350 mm","3850 × 3350 mm"]);
  const row = draw(plan("for i in 0..3 { room at (i*3000,0) size 3000x3000 } walls from rooms exterior 200 partition 100"));
  expect(sizes(row.scene!)).toEqual(["2850 × 2800 mm","2900 × 2800 mm","2850 × 2800 mm"]);
});

it("measures each placement on its own storey and in page axes, independently of names", () => {
  const c = draw(plan(`component wing() { ${pair} }
level 1 {
  place wing() as e at (0,0) rotate 90
  place wing() as w at (13000,0) mirror x
}
level 2 { ${pair} }`));
  expect(c.diagnostics).toEqual([]);
  expect(c.pages!.map(p=>sizes(p.scene))).toEqual([
    ["3350 × 3500 mm","3350 × 3850 mm","3500 × 3350 mm","3850 × 3350 mm"],
    ["3500 × 3350 mm","3850 × 3350 mm"],
  ]);
});

it("never substitutes a bounding box for missing, divided or nonrectangular floor", () => {
  for (const src of [
    bedroom.replace("close",""),
    bedroom.replace("room id=r","wall partition thickness 90 { (900,0) (900,3550) } room id=r"),
    bedroom.replace("at (0,0) size 3650x3550","polygon (0,0) (100,0) (3650,0) (3650,3550) (0,3550)"),
    plan(pair+" { open between a and b }"),
    plan("room at (0,0) size 3650x3550"),
  ]) {
    const c = draw(src);
    expect(sizes(c.scene!)).toEqual([]);
    expect(c.diagnostics.map(w=>w.code)).toEqual(["W_DIM_ROOM_CLEAR"]);
    expect(c.warnings[0]!.message).toContain("dims auto rooms");
    if(src.includes("between")) expect(c.warnings[0]!.message).toContain("2 rectangular rooms");
    expect(draw(axis(src)).warnings).toEqual([]);
  }
});

it("round-trips both settings in fmt and Plan JSON and rejects orphan arguments", () => {
  for(const src of [bedroom,axis(bedroom)]) {
    const mode=src===bedroom?"rooms clear":"rooms";
    expect(format(src)).toContain("dims auto "+mode+"\n");
    const {json} = planToJson(src);
    expect(json?.dims_auto).toBe(mode);
    const back = planFromJson(json);
    expect(back.diagnostics).toEqual([]);
    expect(draw(back.source!).ast!.autoDims).toBe(mode);
    expect(sizes(draw(back.source!).scene!)).toEqual(src===bedroom?["3450 × 3350 mm"]:[]);
  }
  const bad = planFromJson({...planToJson(bedroom).json,dims_auto:"all clear"});
  expect(bad.diagnostics[0]!.code).toBe("E_JSON_SCHEMA");
  for(const m of ["all clear","walls clear","rooms\nclear","rooms clear clear"]) {
    expect(compile(bedroom.replace("rooms clear",m)).diagnostics[0]!.code).toBe("E_PARSE");
  }
  const repeated = draw(bedroom.replace("rooms clear","rooms clear\n  dims auto rooms"));
  expect(repeated.diagnostics[0]!.code).toBe("W_SETTING_REPEATED");
  expect(sizes(repeated.scene!)).toEqual([]);
});

it("does not take a call or assignment named clear and only completes the suffix on rooms", () => {
  for(const src of [
    'plan "P" { component clear() { room at (0,0) size 3000x2500 } dims auto rooms clear() }',
    'plan "P" { let clear = 3000 dims auto rooms clear = 5000 room at (0,0) size clear x 2000 }',
  ]) expect(draw(src).ast!.autoDims).toBe("rooms");
  const labels = (s:string) => completion(s,s.length).map(i=>i.label);
  expect(labels("dims auto ")).toContain("rooms clear");
  expect(labels("dims auto rooms cl")[0]).toBe("clear");
  for (const s of ["dims auto rooms\ncl","room id=rooms cl","dims auto walls cl"]) expect(labels(s)).not.toContain("clear");
});
