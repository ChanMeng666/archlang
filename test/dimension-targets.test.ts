/** Hand and automatic dimensions on short, open and curved walls. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { compile, makeVirtualWorld } from "../src/index.js";
import { SHEET_INLINE_ROWS } from "./tables/sheet-text-plans.js";

function drawing(body: string, layer = "dims") {
  const out = compile(`plan "Targets" {\n${body}\n}`);
  expect(out.errors).toEqual([]);
  const figures = out.scene!.nodes.flatMap((n) => (n.layer === layer && n.prim.t === "text" ? [n.prim.value] : []));
  return { figures, warnings: out.diagnostics.map((d) => d.code) };
}

it("projects to a crossing wall before a nearer end beyond the line in either direction", () => {
  for (const mode of ["faces", "clear"]) {
    const x = mode === "faces" ? -200 : 200;
    const end = mode === "faces" ? 5100 : 4900;
    const expected = { figures: [String(end - x)], warnings: [] };
    for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
      // Also start off the face. Preserving just an already projected endpoint would miss this case.
      for (const start of [x, x + 10]) {
        const a = `(${start},960)`;
        const b = `(${end},960)`;
        const walls = `wall exterior thickness 400 { (0,0) (0,1000) }
          wall partition thickness 100 { (${x},1100) (${x},2000) }
          wall exterior thickness 200 { (5000,0) (5000,1000) }`;
        for (const span of [`${a}->${b}`, `${b}->${a}`]) {
          expect(
            drawing(`component bay() { ${walls} dim ${mode} ${span} }
            place bay() as u at (0,0) ${frame}`),
          ).toEqual(expected);
        }
      }
    }
  }
});

it("includes exactly half a thickness at either end and keeps the proximity fallback", () => {
  for (const ends of ["(150,1000) (150,2000)", "(150,2000) (150,1000)"]) {
    const span = (y: number, cross: boolean) =>
      drawing(`wall partition thickness 100 { ${ends} }
        ${cross ? "wall exterior thickness 360 { (0,0) (0,3000) }" : ""}
        wall exterior thickness 200 { (5000,0) (5000,3000) }
        dim clear (150,${y})->(5000,${y})`);
    // At the cap use the nearer partition (x=200). One mm beyond it use the crossing wall.
    for (const y of [950, 2050]) expect(span(y, true)).toEqual({ figures: ["4700"], warnings: [] });
    for (const y of [949, 2051]) expect(span(y, true)).toEqual({ figures: ["4720"], warnings: [] });
    for (const y of [949, 2051]) expect(span(y, false)).toEqual({ figures: ["4700"], warnings: [] });
  }
});

it("leaves a point on the requested face even when a second crossing centreline is closer", () => {
  // The narrow wall ends 60 mm short of the thick wall's outer face. Its centreline is within reach.
  expect(
    drawing(`wall partition thickness 60 { (-290,0) (-290,1000) }
    wall exterior thickness 400 { (0,0) (0,1000) }
    wall exterior thickness 200 { (5000,0) (5000,1000) }
    dim faces (-200,960)->(5100,960)`),
  ).toEqual({ figures: ["5300"], warnings: [] });
});

const pair = (opening: string) => `room id=a at (0,0) size 3000x3000
  room id=b right-of a size 3000x3000
  walls from rooms exterior 200 partition 120 ${opening}`;

it("keeps a whole open boundary at the written point and warns only for the missing face", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const dims = (opening: string, clear = "clear", faces = "faces") =>
      drawing(`component flat() {
        ${pair(opening)}
        dim ${clear} (0,1500)->(3000,1500)
        dim ${faces} (3000,1500)->(0,1500)
      }
      place flat() as u at (200,300) ${frame}`);
    for (const width of ["", " width 2800"]) {
      const open = `{ open between a and b${width} }`;
      expect(dims(open)).toEqual({ figures: ["2900", "3100"], warnings: ["W_DIM_NO_WALL", "W_DIM_NO_WALL"] });
      // Follow the warning's advice by dropping the projection keywords.
      expect(dims(open, "", "")).toEqual({ figures: ["3000", "3000"], warnings: [] });
    }
    for (const standing of ["", "{ open between a and b width 1200 }"]) {
      expect(dims(standing)).toEqual({ figures: ["2840", "3160"], warnings: [] });
    }
  }
});

it("explains why a fully open boundary has no face and gives a usable alternative", () => {
  for (const mode of ["clear", "faces"]) {
    const source = (ref: string) => `plan "Open" {
      ${pair("{ open between a and b }")}
      dim ${ref} (0,1500)->(3000,1500)
    }`;
    const out = compile(source(mode));
    expect(out.errors).toEqual([]);
    const warning = out.diagnostics.find((d) => d.code === "W_DIM_NO_WALL");
    expect(warning?.hints?.[0]).toContain("open between");
    expect(warning?.hints?.[0]).toContain("Drop `" + mode + "`");
    expect(compile(source("")).diagnostics).toEqual([]);
  }
});

it("takes partition ticks from authored corners only, retaining circle diameters and declared axes", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const round = `component drum() { room circle at (0,0) radius 3000 }
      place drum() as u at (0,0) ${frame}`;
    expect(drawing(`dims auto rooms\n${round}`)).toEqual({ figures: ["φ6000"], warnings: [] });
    expect(drawing(`dims auto rooms\naxes { x at -1500, 1500 }\n${round}`).figures).toEqual(["3000", "φ6000"]);
    expect(drawing(`dims auto rooms\n${round}\nroom at (4000,0) size 2100x1200`).figures).toEqual([
      "2100",
      "1200",
      "φ6000",
    ]);
  }
});

const arc = (tail: string) => `wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 ${tail} }`;

it("omits overall spans on arc-only walls and preserves radius and diameter call-outs", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const plan = (mode: string, tail: string, room = "") =>
      drawing(`dims auto ${mode}
        component drum() { ${arc(tail)} ${room} }
        place drum() as u at (0,0) ${frame}`);
    const back = "arc (0,0) radius 2500";
    expect(plan("overall", back)).toEqual({ figures: ["R2500"], warnings: [] });
    expect(plan("overall", "").figures).toEqual(["R2500"]);
    expect(plan("all", back, "room circle at (2500,0) radius 2500").figures.sort()).toEqual(["R2500", "φ5000"]);
    // A single straight return, visible in only one of the two facade profiles, still counts.
    expect(plan("overall", "(0,0)").figures.sort()).toEqual(["2700", "5200", "R2500"]);
  }
  expect(drawing("dims auto overall\nroom at (0,0) size 4000x3000").figures).toEqual(["4000", "3000"]);
});

it("omits overall spans at the inner face of a round wall through the tick tolerance", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const figures = (radius: number) =>
      drawing(`dims auto overall
        component drum() {
          wall exterior thickness 200 { (6100,3000) arc (-100,3000) radius 3100 arc (6100,3000) radius 3100 }
          room circle at (3000,3000) radius ${radius}
        }
        place drum() as d at (0,0) ${frame}`).figures;
    expect(figures(3000)).toEqual(["R3100", "φ6000"]);
    expect(figures(2999.5)).toEqual(["R3100", "φ5999"]);
    expect(figures(2999.49)).toEqual(["5998.98", "5998.98", "R3100", "φ5998.98"]);
  }
});

it("keeps both room spans with a curved partition inside or a detached arc outside", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    for (const x of [3000, 13000]) {
      const plan = drawing(`dims auto overall
        component bay() {
          room id=a at (0,0) size 8000x5000
          wall id=bow partition thickness 100 { (${x},0) arc (${x},5000) radius 3000 cw }
        }
        place bay() as u at (0,0) ${frame}`);
      expect(plan.figures.sort()).toEqual(["5000", "8000", "R3000"]);
    }
  }
});

it("keeps the straight chord of an arc room after a fractional translation", () => {
  for (const chord of ["(0,5000) arc (10000.2,5000)", "(-4999.9,5000) arc (5000.3,5000)"]) {
    const edge = `${chord} radius 5100 cw`;
    const plan = drawing(`dims auto overall
      wall exterior thickness 200 { ${edge} }
      room polygon ${edge}`);
    expect(plan.figures).toEqual(["10000.2", "R5100"]);
  }
});

it("checks each overall span separately where a half-annulus meets a round wall", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const figures = (rooms: string) =>
      drawing(`dims auto overall
        component drum() {
          wall exterior thickness 200 { (2000,5000) arc (8000,5000) radius 3000 cw arc (2000,5000) radius 3000 cw }
          ${rooms}
        }
        place drum() as d at (300,400) ${frame}`).figures.sort();
    const hall = "room circle at (5000,5000) radius 3000";
    const amb = "room polygon (0,5000) arc (10000,5000) radius 5000 cw (8000,5000) arc (2000,5000) radius 3000 ccw";
    expect(figures(`${hall} ${amb}`)).toEqual(["10000", "R3000", "R5000", "φ6000"]);
    const outer = "wall exterior thickness 200 { (0,5000) arc (10000,5000) radius 5000 cw }";
    expect(figures(`${hall} ${amb} ${outer}`)).toEqual(["10000", "R3000", "R5000", "φ6000"]);
    // Only one end of the other span lands on the drum. A single such end rules out that span.
    expect(figures(`${hall} room at (0,9000) size 10000x1000`)).toEqual(["10000", "R3000", "φ6000"]);
    // A distant wall cannot turn the extent of a separate room into a wall measurement.
    expect(figures("room circle at (5000,15000) radius 3000")).toEqual(["6000", "6000", "R3000", "φ6000"]);
  }
});

it("draws the reference's outside axes without a span, schedules only doors and windows and omits radii in walls mode", () => {
  const reference = readFileSync("docs/language-reference.md", "utf8");
  const outside = /`(axes \{ x at -\d+, \d+ \})`/.exec(reference)?.[1];
  expect(outside).toBeDefined();
  const room = `dims auto rooms\n${outside}\nroom at (0,0) size 4000x3000`;
  expect(drawing(room, "axes").figures).toEqual(["1", "2"]);
  expect(drawing(room).figures).toEqual(["3000"]);
  const near = (start: number) =>
    drawing(`dims auto rooms
    axes { x at ${start}, 4000 }
    room at (0,0) size 4000x3000`).figures;
  expect(near(-0.5)).toEqual(["4000.5", "3000"]);
  expect(near(-0.51)).toEqual(["3000"]);
  expect(drawing(`schedule openings\n${pair("{ open between a and b }")}`, "annotations").figures).toEqual([
    "DOOR & WINDOW SCHEDULE",
    "TAG",
    "ROOM(S)",
    "WIDTH",
    "TYPE",
    "HAND",
  ]);
  expect(drawing(`dims auto walls\n${arc("")}`)).toEqual({ figures: [], warnings: [] });
  expect(drawing("dims auto walls\nroom circle at (0,0) radius 3000").figures).toEqual([]);
});

const drumWall = "wall exterior thickness 200 { (0,3000) arc (6000,3000) radius 3000 cw arc (0,3000) radius 3000 cw }";
const divider = "wall partition thickness 100 { (3000,0) (3000,6000) }";

it("measures both outer diameters when a straight partition enables overall chains", () => {
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const dims = (body: string) =>
      drawing(`dims auto overall
      component rotunda() { ${body} }
      place rotunda() as r at (8000.25,9000.5) ${frame}`).figures.sort();
    expect(dims(drumWall)).toEqual(["R3000"]);
    for (const wall of [drumWall, drumWall.replaceAll(" cw", " ccw")]) {
      expect(dims(`${wall} ${divider}`)).toEqual(["6200", "6200", "R3000"]);
      expect(dims(`${divider} ${wall.replace("200", "151.5")} room circle at (3000,3000) radius 3000`)).toEqual([
        "6151.5",
        "6151.5",
        "R3000",
        "φ6000",
      ]);
    }
  }
});

it("takes a round room's surrounding facade to the arc face across the full chord", () => {
  const row = SHEET_INLINE_ROWS.find((r) => r.name === "inline:curve-call-outs")!;
  const out = compile(row.src);
  expect(out.diagnostics).toEqual([]);
  // The centre is left of the chord by the leg of a right triangle with hypotenuse 1500.5.
  const width = 6000 - Math.sqrt(1500.5 ** 2 - 1500 ** 2) + 1600.5 + 100;
  expect(width.toFixed(2)).toBe("7661.77");
  const right = out.scene!.nodes.find(({ layer, prim }) => layer === "dims" && prim.t === "line" && prim.a.x > 7500);
  expect(right?.prim).toMatchObject({ t: "line", a: { x: width - 100, y: 1500 } });
  expect(
    out.scene!.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : [])),
  ).toEqual(["7661.77", "3200", "R1500.5", "φ1501", "200"]);
  for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
    for (const run of [
      "(0,0) (6000,0) arc (6000,3000) radius 1500 cw (0,3000)",
      "(0,0) (0,3000) (6000,3000) arc (6000,0) radius 1500 ccw",
    ]) {
      const body = `wall exterior thickness 200 { ${run} close } room circle at (2500,1300) radius 800 label "厅"`;
      expect(
        drawing(`dims auto overall
        component bay() { ${body} }
        place bay() as b at (0,0) ${frame}`).figures.sort(),
      ).toEqual(["3200", "7700", "R1500", "φ1600"]);
    }
  }
});

const openRooms = `room id=a at (0,0) size 3000x3000
    room id=b right-of a size 3000x3000
    room id=c at (0,3000) size 3000x3000
    room id=d right-of c size 3000x3000
    walls from rooms exterior 200 partition 120 { open between a and b }`;

it("does not borrow a neighbour's cap or nearby end on a wholly open run", () => {
  for (const [frame, y] of [
    ["", 2820],
    ["rotate 90", 2940],
    ["mirror x", 2999.75],
    ["rotate 270 mirror y", 3000],
  ] as const) {
    const left = `(0,${y})`;
    const right = `(3000,${y})`;
    for (const span of [`${left}->${right}`, `${right}->${left}`]) {
      const source = (mode: string) => `component flat() { ${openRooms} dim ${mode} ${span} }
          place flat() as u at (0,0) ${frame}`;
      expect(drawing(source("clear"))).toEqual(
        y < 3000 ? { figures: ["2900"], warnings: ["W_DIM_NO_WALL"] } : { figures: ["2840"], warnings: [] },
      );
      expect(drawing(source(""))).toEqual({ figures: ["3000"], warnings: [] });
    }
  }
});

it("keeps real crossings and partial partitions and follows both projection hints", () => {
  const span = "(0,2950)->(3000,2950)";
  for (const mode of ["clear", "faces"]) {
    const clear = mode === "clear";
    const missing = drawing(`${openRooms} dim ${mode} ${span}`);
    expect(drawing(`${openRooms} dim ${span}`)).toEqual({ figures: ["3000"], warnings: [] });
    expect(missing).toEqual({ figures: [clear ? "2900" : "3100"], warnings: ["W_DIM_NO_WALL"] });
    for (const y of [3100, 3200.25]) {
      expect(drawing(`${openRooms} dim ${mode} ${span.replaceAll("2950", String(y))}`)).toEqual({
        figures: [clear ? "2840" : "3160"],
        warnings: [],
      });
    }
    const partial = openRooms.replace("a and b", "a and b width 1500");
    expect(drawing(`${partial} dim ${mode} ${span}`)).toEqual({ figures: [clear ? "2840" : "3160"], warnings: [] });
    // A different, standing wall really crosses this line. Its centre is at x=2850.
    expect(
      drawing(`${openRooms} wall partition thickness 100 { (2850,2000) (2850,4000) } dim ${mode} ${span}`),
    ).toEqual({ figures: [clear ? "2700" : "3000"], warnings: [] });
  }
});

it("puts the two diameter witnesses on the arc and leaves an open run and a remote room alone", () => {
  const out = compile(`plan "Drum" { dims auto overall ${drumWall} ${divider} }`);
  expect(out.diagnostics).toEqual([]);
  const starts = out.scene!.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "line" ? [prim.a] : []));
  for (const [x, y] of [
    [-100, 3000],
    [6100, 3000],
    [3000, -100],
    [3000, 6100],
  ])
    expect(starts).toContainEqual({ x, y });
  expect(
    drawing(`dims auto overall ${drumWall} ${divider} room at (10000,10000) size 2000x1000`).figures.sort(),
  ).toEqual(["1000", "2000", "R3000"]);
  expect(drawing(`dims auto overall ${arc("")}`).figures).toEqual(["R2500"]);
});

it("keeps imported openings local to each placed storey and rechecks the direct coordinates", () => {
  const src = `plan "Units" {
    import "units.arch": flat
    level 1 { place flat() as a at (0,0) rotate 90 }
    level 2 { place flat() as b at (7000,0) mirror x }
  }`;
  const run = (mode: string, y: number) => {
    const world = makeVirtualWorld({
      "units.arch": `plan "Flat" { component flat() { ${openRooms} dim ${mode} (3000,${y})->(0,${y}) } }`,
    });
    const out = compile(src, { world });
    expect(out.errors).toEqual([]);
    return {
      warnings: out.diagnostics.map((d) => d.code),
      figures: out.pages!.map((p) =>
        p.scene.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : [])),
      ),
    };
  };
  for (const y of [2900, 2950]) {
    expect(run("clear", y)).toEqual({ warnings: ["W_DIM_NO_WALL", "W_DIM_NO_WALL"], figures: [["2900"], ["2900"]] });
    expect(run("", y)).toEqual({ warnings: [], figures: [["3000"], ["3000"]] });
  }
});

it("keeps the written point and warning at a neighbouring face inside a loop", () => {
  const source = (mode: string) => `${openRooms} for i in 0..2 { dim ${mode} (0,2950+i)->(2940,2950+i) }`;
  expect(drawing(source("clear"))).toEqual({
    figures: ["2840", "2840"],
    warnings: ["W_DIM_NO_WALL", "W_DIM_NO_WALL"],
  });
  expect(drawing(source(""))).toEqual({ figures: ["2940", "2940"], warnings: [] });
});

const frames = ["", "rotate 90", "mirror x"];
const placed = (body: string, frame: string) =>
  drawing(`dims auto overall
    component unit() { ${body} }
    place unit() as u at (8000.25,9000.5) ${frame}`);

it("extends a missed end of the inline drawing even with a second, rectangular room", () => {
  const src = SHEET_INLINE_ROWS.find((r) => r.name === "inline:curve-call-outs")!.src;
  const room = "room at (200,200) size 1500x2600";
  const mixed = compile(src.slice(0, src.lastIndexOf("}")) + room + "}");
  expect(mixed.diagnostics).toEqual([]);
  expect(
    mixed.scene!.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : [])),
  ).toEqual(["1500", "7661.77", "2600", "3200", "R1500.5", "φ1501", "200"]);
  const body = src.slice(src.indexOf("wall id="), src.lastIndexOf("}")) + room;
  for (const frame of frames) {
    const { figures, warnings } = placed(body, frame);
    expect(warnings).toEqual([]);
    expect(figures.sort()).toEqual(["3200", "7661.77", "R1500.5", "φ1501"]);
  }
});

const court =
  "wall exterior thickness 200 { (2000,3000) arc (4000,3000) radius 1000 cw arc (2000,3000) radius 1000 cw }";
const spoke = "wall partition thickness 100 { (4000,3000) (6000,3000) }";
const north = "wall exterior thickness 200 { (0,3000) arc (6000,3000) radius 3000 cw }";
const south = "wall exterior thickness 200 { (6000,3000) arc (0,3000) radius 3000 cw }";

it("measures the outside of the drum with a courtyard in either order", () => {
  for (const frame of frames) {
    for (const walls of [`${court} ${drumWall}`, `${drumWall} ${court}`]) {
      expect(placed(`${walls} ${spoke}`, frame).figures.sort()).toEqual(["6200", "6200", "R1000", "R3000"]);
    }
  }
});

it("finds the same exterior across separate semicircles, including a reversed run", () => {
  const reversed = "wall exterior thickness 200 { (0,3000) arc (6000,3000) radius 3000 ccw }";
  for (const frame of frames) {
    expect(placed(`${north} ${south} ${divider}`, frame).figures.sort()).toEqual(["6200", "6200", "R3000"]);
    expect(placed(`${reversed} ${court} ${north} ${spoke}`, frame).figures.sort()).toEqual([
      "6200",
      "6200",
      "R1000",
      "R3000",
    ]);
  }
});

it("omits the overall spans when the two exterior arcs leave a gap", () => {
  for (const frame of frames) {
    const gap = south.replace("arc (0,3000)", "arc (1,3000)");
    expect(placed(`${north} ${gap} ${divider}`, frame).figures).toEqual(["R3000", "R3000"]);
  }
});

it("keeps room spans beside two separate open arcs", () => {
  const body = `room at (0,0) size 4000x3000
    wall partition thickness 100 { (2000,0) (2000,3000) }
    wall exterior thickness 200 { (7000,3000) arc (8000,3000) radius 500 cw }
    wall exterior thickness 200 { (9000,3000) arc (10000,3000) radius 500 cw }`;
  for (const frame of frames) {
    expect(placed(body, frame).figures.sort()).toEqual(["3000", "4000", "R500", "R500"]);
  }
});

it("keeps round-off at the shared end but warns just inside the open run", () => {
  for (const frame of frames) {
    const at = (y: number, x = 3000) =>
      drawing(`component unit() { ${openRooms} dim clear (${x},${y})->(0,${y}) }
      place unit() as u at (0,0) ${frame}`);
    expect(at(3000 - 5e-10)).toEqual({ figures: ["2840"], warnings: [] });
    expect(at(3000 - 5e-9)).toEqual({ figures: ["2900"], warnings: ["W_DIM_NO_WALL"] });
    expect(at(2950, 2940)).toEqual({ figures: ["2840"], warnings: ["W_DIM_NO_WALL"] });
  }
});

it("checks all rooms at each drum end, including their edge midpoints", () => {
  const a = "room at (0,0) size 3000x6000";
  const b = "room at (3000,0) size 3000x6000";
  for (const frame of frames) {
    const drum = (rooms: string) => placed(`${drumWall} ${divider} ${rooms}`, frame).figures.sort();
    const square = "room at (0,0) size 6000x6000";
    // The square's four corners are all outside the drum.
    for (const rooms of [`${a} ${b}`, `${b} ${a}`, square]) {
      expect(drum(rooms)).toEqual(["6200", "6200", "R3000"]);
    }
    // Both rooms supply the same horizontal ends. Only the second meets the ring.
    expect(drum(`room at (0,8000) size 6000x1000 ${square}`)).toEqual(["6200", "9100", "R3000"]);
  }
});

it("keeps a polygon's straight extent when its bulge misses a distant drum", () => {
  const body = `room polygon (0,0) (4000,0) (4000,1000) arc (4000,2000) radius 500 cw (4000,3000) (0,3000)
    wall partition thickness 100 { (2000,0) (2000,3000) }
    wall exterior thickness 200 { (9000,1500) arc (11000,1500) radius 1000 cw arc (9000,1500) radius 1000 cw }`;
  for (const frame of frames) {
    expect(placed(body, frame).figures.sort()).toEqual(["3000", "4000", "R1000", "R500"]);
  }
});

it("distinguishes a distant open seam from one enclosing room samples", () => {
  const body = `room at (0,0) size 4000x3000
    wall partition thickness 100 { (2000,0) (2000,3000) }
    wall exterior thickness 200 { (7000,3000) arc (8000,3000) radius 500 cw }
    wall exterior thickness 200 { (8000,3000) arc (9000,3000) radius 500 cw }`;
  for (const frame of frames) {
    expect(placed(body, frame).figures.sort()).toEqual(["3000", "4000", "R500", "R500"]);
    const gap = south.replace("arc (0,3000)", "arc (1,3000)");
    expect(placed(`room at (1200,1200) size 3600x3600 ${north} ${gap} ${divider}`, frame).figures).toEqual([
      "R3000",
      "R3000",
    ]);
  }
});
