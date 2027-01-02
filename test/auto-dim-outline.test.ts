/** Read automatic spans back from the sheet, independently of the facade and wall-band code. */
import { expect, it } from "vitest";
import { compile, makeVirtualWorld } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { drawnAutoDims } from "../src/scene-drawn.js";

function drawing(body: string, mode = "overall") {
  const out = compile(`plan "Outline" {\n dims auto ${mode}\n${body}\n}`);
  expect(out.errors).toEqual([]);
  return out.scene!;
}

const figures = (scene: Scene) =>
  scene.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : []));

// Keep the expected figures independent of the geometry and the layout.
function overall(scene: Scene, width: string, height: string) {
  expect(figures(scene).filter((value) => /^\d/.test(value))).toEqual([width, height]);
}

const spur = `wall exterior thickness 800 { (0,100) (6000,100) }
  wall exterior thickness 200 { (5000,100) (5000,-650) }
  wall exterior thickness 300 { (6000,100) (6000,4000) (0,4000) (0,100) }`;

it("includes the end of a shallow projection without rooms (RM9.910)", () => {
  const scene = drawing(spur);
  overall(scene, "6300", "4800");
  const flush = drawing(spur.replace("-650", "-300"));
  overall(flush, "6300", "4550");
});

const slant = `wall exterior thickness 600 { (0,0) (4000,0) (6000,-250) }
  wall exterior thickness 500 { (6000,-250) (6000,4000) }
  wall exterior thickness 300 { (6000,4000) (0,4000) }
  wall exterior thickness 350 { (0,4000) (0,0) }`;
const onSlant = 'room polygon (0,0) (4000,0) (6000,-250) (6000,4000) (0,4000) label ""';

it("reaches the sloped mitre past the long parallel wall with and without rooms", () => {
  for (const room of [onSlant, ""]) {
    const scene = drawing(`${slant}\n${room}`);
    // North mitre at -583.58466556, opposite face at 4150.
    overall(scene, "6425", "4733.58");
  }
});

it("keeps a snapped inner face at a fractional half-grid boundary", () => {
  const scene = drawing(`grid 25.4
  wall exterior thickness 304.8 { (0,1270) (5080,1270) }
  wall exterior thickness 203.2 { (5080,1270) (5080,990.6) }
  wall exterior thickness 177.8 { (5080,990.6) (7620,990.6) }
  wall exterior thickness 203.2 { (7620,990.6) (7620,5080) (0,5080) (0,1270) }
  room polygon (0,1422.4) (5181.6,1422.4) (5181.6,1092.2) (7518.4,1092.2) (7518.4,4978.4) (101.6,4978.4)`);
  overall(scene, "7823.2", "4279.9");
});

it("leaves a separate wall across a 75 mm gap off the building on a 250 mm grid", () => {
  const scene = drawing(`grid 250
  wall exterior thickness 100 { (0,250) (6000,250) (6000,4250) (0,4250) close }
  room at (0,250) size 6000x4000
  wall exterior thickness 250 { (4000,0) (6000,0) }`);
  overall(scene, "6100", "4100");
});

it("measures each storey's imported projection in its own frame", () => {
  const world = makeVirtualWorld({ "wing.arch": `plan "Library" { component wing() { ${spur} } }` });
  const out = compile(
    `plan "Pair" {
    import "wing.arch": wing
    dims auto overall
    level 1 { place wing() as a at (0,0) }
    level 2 { place wing() as b at (10500.25,300.5) rotate 90 mirror x }
  }`,
    { world },
  );
  expect(out.errors).toEqual([]);
  expect(out.pages).toHaveLength(2);
  overall(out.pages![0]!.scene, "6300", "4800");
  overall(out.pages![1]!.scene, "4800", "6300");
});

it("leaves a detached slope off a shell with a window", () => {
  const room = `room at (0,0) size 6000x4000 label "厅"
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    window on s at 2300 width 1200`;
  overall(drawing(room), "6200", "4200");
  for (const slope of ["(3400,-2000) (5900,-1900)", "(3400,-2000) (3401,-1900)"]) {
    expect(
      figures(
        drawing(`${room}
      wall exterior thickness 200 { ${slope} }`),
      ),
    ).toEqual(["6200", "4200"]);
  }
});

it("keeps a sloped corner through all frames, an extra vertex and a cut", () => {
  for (const angle of [0, 90, 180, 270]) {
    for (const mirror of ["", "mirror x"]) {
      const body = slant.replace("wall exterior", "wall id=n exterior").replace("(4000,0)", "(2000,0) (4000,0)");
      overall(
        drawing(`component wing() {
        ${body}
        ${onSlant}
        window on n at 3000 width 900
      }
      place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`),
        angle % 180 ? "4733.58" : "6425",
        angle % 180 ? "6425" : "4733.58",
      );
    }
  }
});

const round = 'room circle at (3000,1500) radius 750.5 label "厅"';
const shell = "wall exterior thickness 200 { (0,0) (6000,0) arc (6000,3000) radius 1500.5 cw (0,3000) close }";
const chamfer = `wall exterior thickness 200 {
  (0,0) (5500,0) (6000,1000) arc (6000,2000) radius 500.5 cw (5500,3000) (0,3000) close }`;

it("runs both walls chains to the outside of the arc past the room at x=3750.5 (RM9.944)", () => {
  const scene = drawing(`${shell}\n${round}`, "walls");
  // Chord at x=6000. The centre is 38.73306 left of it and the face radius is 1600.5.
  expect(figures(scene)).toEqual(["200", "7461.77", "200", "2800", "200", "200", "7461.77"]);
  const starts = scene.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "line" ? [prim.a] : []));
  expect(starts.filter((p) => Math.abs(p.x - 7561.766939) < 1e-6 && p.y === 1500)).toHaveLength(2);
});

const half = "wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 (0,0) }";

const bay = `wall id=s exterior thickness 200 { (0,0) (2000,0) arc (4000,0) radius 1500 cw (6000,0) (6000,4000) (0,4000) close }`;
const cutBay = `${bay}
    room at (0,0) size 6000x4000
    window on s at 3100 width 1000
    window at (6000,900) width 900 wall s`;

it("keeps the straight facade beside a bay, including the pier and the two overall chains (RM-D93)", () => {
  for (const body of [bay, cutBay]) overall(drawing(body), "6200", "4200");
  const starts = drawing(cutBay).nodes.flatMap(({ layer, prim }) =>
    layer === "dims" && prim.t === "line" ? [prim.a] : [],
  );
  expect(starts).toContainEqual({ x: -100, y: -100 });
  const all = figures(drawing(cutBay, "all"));
  expect(all.filter((value) => value === "4200")).toHaveLength(2);
  expect(all).toContain("550");
});

const glazed = (body: string, at: number) =>
  body.replace("wall exterior", "wall id=s exterior") + `\nwindow on s at ${at} width 600`;

// Diameter 5000 plus two 100 faces. Height includes the outer radius and return face.
// Between chamfers the arc centre is at x=5977.63373 and the left face at -100.
it("keeps the uncut face through glazing, quarter turns and a reflection", () => {
  for (const [body, width, height] of [
    [half, "5200", "2700"],
    [glazed(half, 3927), "5200", "2700"],
    [`${chamfer}\n${round}`, "6678.13", "3200"],
    [`${glazed(chamfer, 7380)}\n${round}`, "6678.13", "3200"],
    [cutBay, "6200", "4200"],
  ] as const)
    for (const angle of [0, 90, 180, 270])
      for (const mirror of ["", "mirror x"]) {
        const scene = drawing(`component wing() { ${body} }
          place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`);
        overall(scene, angle % 180 ? height : width, angle % 180 ? width : height);
      }
  expect(figures(drawing(half))).toContain("R2500");
});

it("does not mistake the opposite return for a parallel facade on a shallow arc", () => {
  // Half-chord 2500, centre 49937.46089 from the chord, outer radius 50100.
  overall(drawing(half.replace("2500", "50000")), "5010", "262.54");
});

it("keeps the same semicircle when the return is a separate wall", () => {
  const split = `wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 }
    wall exterior thickness 200 { (5000,0) (0,0) }`;
  overall(drawing(split), "5200", "2700");
  overall(drawing(glazed(split, 3927)), "5200", "2700");
});

it("does not give a door or an unglazed opening a witness in empty space", () => {
  for (const kind of ["door", "opening"]) {
    const scene = drawing(glazed(half, 3927).replace("window", kind));
    expect(figures(scene)).toEqual(["5200", "R2500"]);
    const cut = drawing(glazed(chamfer, 7380).replace("window", kind) + "\n" + round);
    expect(figures(cut).filter((x) => /^\d/.test(x))).toEqual(["3200"]);
  }
});

it("reads the arc across separate runs and declines an unresolved return", () => {
  const split = chamfer
    .replace("(5500,0)", "(5500,0) } wall exterior thickness 200 { (5500,0)")
    .replace("close", "(0,0)");
  overall(drawing(split + "\n" + round), "6678.13", "3200");
  const two = glazed(chamfer, 7380).replace(
    "(0,3000) close",
    "(0,3000) } wall exterior thickness 200 { (0,0) (0,3000)",
  );
  overall(drawing(two + "\n" + round), "6678.13", "3200");
  const partial = chamfer.replace("close", "(0,400)");
  overall(drawing(glazed(partial, 7380) + "\n" + round), "6678.13", "3200");
  const open = drawing(chamfer.replace("close", "") + "\n" + round);
  expect(figures(open).filter((x) => /^\d/.test(x))).toEqual(["3200"]);
});

it("keeps the other axis and radii when bounded work leaves one span unresolved", () => {
  const levels = Array.from({ length: 15 }, (_, i) => `level ${i + 2} { room at (0,0) size 4000x3000 label "" }`).join(
    "\n",
  );
  const shells = (extra: string) =>
    drawing(`level 1 {
    for i in 0..45 {
      let X = i*9000
      wall exterior thickness 200 { (X,0) arc (X+6000,0) radius 3000 cw (X+6000,3000) arc (X,3000) radius 3000 cw close }
      room at (X,0) size 6000x3000 label ""
    }
    ${extra}
  }
  ${levels}`);
  // Only the added rooms reach the north and south limits in the control.
  overall(
    shells('room at (800,-1500) size 2000x1000 label "" room at (800,3500) size 2000x1000 label ""'),
    "402200",
    "9200",
  );
  expect(figures(shells(""))).toEqual(["402200", ...Array(90).fill("R3000")]);
});

// The chamfered shell above with a 400 mm gap at its west end, cut at the ends of its arc.
const west = ["(0,0) (5500,0) (6000,1000)", "(6000,1000) (5500,0) (0,0)"];
const east = ["(6000,1000) arc (6000,2000) radius 500.5 cw", "(6000,2000) arc (6000,1000) radius 500.5 ccw"];
const back = ["(6000,2000) (5500,3000) (0,3000) (0,400)", "(0,400) (0,3000) (5500,3000) (6000,2000)"];

it("reads an open shell written as three walls like the same shell written as one (RM9.1008)", () => {
  const wall = (points: string) => `wall exterior thickness 200 { ${points} }`;
  const bodies = [wall(`${west[0]} arc (6000,2000) radius 500.5 cw (5500,3000) (0,3000) (0,400)`)];
  for (const a of west) for (const b of east) for (const c of back) bodies.push([a, b, c].map(wall).join("\n"));
  for (const order of [
    [1, 0, 2],
    [2, 1, 0],
  ])
    bodies.push(order.map((i) => wall([west, east, back][i]![0]!)).join("\n"));
  for (const room of [round, ""]) {
    for (const body of bodies) {
      overall(drawing(`${body}\n${room}`), "6678.13", "3200");
      // The arc's apex closes the walls chain too: 6678.13 less the 200 of the west wall.
      expect(figures(drawing(`${body}\n${room}`, "walls"))).toContain("6478.13");
    }
    const split = bodies[1]!;
    for (const angle of [0, 90, 180, 270])
      for (const mirror of ["", "mirror x"]) {
        const scene = drawing(`component wing() { ${split} ${room} }
          place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`);
        overall(scene, angle % 180 ? "3200" : "6678.13", angle % 180 ? "6678.13" : "3200");
      }
  }
  // Legs that stop 112 mm short of the arc leave its apex unresolved.
  const short = [
    west[0]!.replace("(6000,1000)", "(5950,900)"),
    east[0]!,
    back[0]!.replace("(6000,2000)", "(5950,2100)"),
  ];
  expect(figures(drawing(short.map(wall).join("\n"))).filter((x) => /^\d/.test(x))).toEqual(["3200"]);
});

it("keeps the straight facade beside a bay whose legs are statements of their own, marked or not", () => {
  const legs = [
    "(0,4000) (0,0) (2000,0)",
    "(2000,0) arc (4000,0) radius 1500 cw",
    "(4000,0) (6000,0) (6000,4000) (0,4000)",
  ];
  for (const category of ["exterior", "partition"])
    for (const room of ["", "room at (0,0) size 6000x4000"]) {
      const body = legs.map((points) => `wall ${category} thickness 200 { ${points} }`).join("\n");
      overall(drawing(`${body}\n${room}`), "6200", "4200");
    }
});

it("measures to an arc past the wall on its chord, however the two are written", () => {
  // Half-chord 2000, radius 2500: the arc stands 1000 past x=6000. Plus the two 100 faces.
  const arc = "(6000,0) arc (6000,4000) radius 2500 cw";
  for (const category of ["exterior", "partition"]) {
    const wall = (points: string) => `wall ${category} thickness 200 { ${points} }`;
    const house = wall("(5900,0) (0,0) (0,4000) (5900,4000)");
    for (const end of [
      `${wall("(6000,0) (6000,4000)")} ${wall(arc)}`,
      `${wall("(6000,4000) (6000,1000) (6000,0)")} ${wall(arc)}`,
      wall(`${arc} (6000,0)`),
    ])
      for (const room of ["", "room at (0,0) size 6000x4000"]) {
        // Without a straight exterior facade beside a room, the sharp joints of the one statement count: the
        // 2600 face meets the chord's at x=5900, sqrt(2600^2 - 1400^2) either side of the centre.
        const sharp = end.includes(`${arc} (6000,0)`) && !(category === "exterior" && room);
        const height = sharp ? "4381.78" : "4200";
        overall(drawing(`${house} ${end}\n${room}`), "7200", height);
        for (const turn of ["rotate 90", "rotate 180 mirror x"]) {
          const scene = drawing(`component wing() { ${house} ${end} ${room} }
            place wing() as w at (15000.25,8000.5) ${turn}`);
          overall(scene, turn === "rotate 90" ? height : "7200", turn === "rotate 90" ? "7200" : height);
        }
      }
  }
  // Legs on either side of the arc's feet are a facade with a bay (RM-D93).
  const leg =
    "wall exterior thickness 200 { (0,0) (6000,0) (6000,1000) arc (6000,3000) radius 1250 cw (6000,4000) (0,4000) close }";
  overall(drawing(leg), "6200", "4200");
  // An arc written beside a house that is whole without it is a bay on that house.
  const apart = `wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    wall exterior thickness 200 { ${arc} }`;
  overall(drawing(apart), "6200", "4200");
});

it("reads the same walls chains whichever way a wall on decimal coordinates is written", () => {
  // -2600.5 + (657.1 + 2600.5) is just short of 657.1, so the curved east end hid the corner.
  const rest = `wall exterior thickness 304.8 { (0,-3000.5) (5000.5,-3000.5) }
    wall exterior thickness 304.8 { (5000.5,-3000.5) arc (5000.5,657.1) radius 2560.82 cw (0,657.1) }`;
  for (const side of ["(0,-2600.5) (0,657.1)", "(0,657.1) (0,-2600.5)"]) {
    const scene = drawing(`${rest}\nwall exterior thickness 304.8 { ${side} }`, "walls");
    // East face: 5000.5 + 2560.82 - sqrt(2560.82^2 - 1828.8^2) + 152.4, less the west wall's 152.4.
    // West: 3657.6 from the north face to the inner face of the south wall.
    expect(figures(scene)).toEqual(["304.8", "5768.75", "3657.6", "304.8"]);
  }
});

/** The slanted shell with a step of `d`, `h` thick on the north. Its inner corners and its outer
 *  top come from the two offset lines, not from the compiler. */
function step(d: number, h = 600, unit = 1) {
  const m = d / 2000;
  const off = (h / 2) * Math.hypot(1, m);
  const n = (v: number) => +(v * unit).toFixed(6);
  const pt = (x: number, y: number) => `(${n(x)},${n(y)})`;
  const walls = `wall exterior thickness ${n(h)} { ${pt(0, 0)} ${pt(4000, 0)} ${pt(6000, -d)} }
    wall exterior thickness ${n(500)} { ${pt(6000, -d)} ${pt(6000, 4000)} }
    wall exterior thickness ${n(300)} { ${pt(6000, 4000)} ${pt(0, 4000)} }
    wall exterior thickness ${n(350)} { ${pt(0, 4000)} ${pt(0, 0)} }`;
  const corners = [
    pt(175, h / 2),
    pt(4000 + (off - h / 2) / m, h / 2),
    pt(5750, off - 1750 * m),
    pt(5750, 3850),
    pt(175, 3850),
  ];
  const height = String(+((4150 + 2250 * m + off) * unit).toFixed(2));
  return { walls, corners, height, width: String(+(6425 * unit).toFixed(2)) };
}
const inner = (corners: string[]) => `room polygon ${corners.join(" ")} label ""`;

it("reaches the sloped mitre from a room drawn to the inner faces (RM9.1008)", () => {
  const { walls, corners, height } = step(250);
  expect(height).toBe("4733.58");
  for (let i = 0; i < corners.length; i++) {
    const turned = [...corners.slice(i), ...corners.slice(0, i)];
    for (const ring of [turned, [...turned].reverse()]) overall(drawing(`${walls}\n${inner(ring)}`), "6425", "4733.58");
  }
  for (const angle of [0, 90, 180, 270])
    for (const mirror of ["", "mirror x"]) {
      const scene = drawing(`component wing() { ${walls} ${inner(corners)} }
        place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`);
      overall(scene, angle % 180 ? "4733.58" : "6425", angle % 180 ? "6425" : "4733.58");
    }
  // The rectangle inside the straight part of the wall reads the same.
  overall(drawing(`${walls}\nroom at (175,300) size 5575x3550`), "6425", "4733.58");
  // The east wall can run on past the corner. The slope then ends at its own square cap.
  const on = walls.replace("(6000,-250) (6000,4000)", "(6000,-2000) (6000,4000)");
  expect(on).not.toBe(walls);
  const capped = (body: string) => figures(drawing(`${on}\n${body}`))[1];
  expect(capped(inner(corners))).toBe(capped(onSlant));
  expect(capped(onSlant)).toBe("4734.89");
});

it("keeps that mitre as the step, the thickness, the grid and the unit change", () => {
  for (const [d, h] of [
    [1, 600],
    [0.5, 600],
    [299, 600],
    [300, 600],
    [301, 600],
    [100, 100],
    [300, 100],
    [600, 200],
    [1000, 300],
  ] as const)
    for (const unit of [1, 1.016]) {
      const { walls, corners, height, width } = step(d, h, unit);
      overall(drawing(`${walls}\n${inner(corners)}`), width, height);
    }
  // The vertices round by up to 5 mm. The walls stand on the grid.
  const { walls, corners } = step(200, 600);
  overall(drawing(`grid 10\n${walls}\n${inner(corners)}`), "6425", step(200).height);
});

it("leaves a garden wall off the building of a room drawn to the centrelines", () => {
  const shell = (h: number) => `wall exterior thickness ${h} { (0,0) (6000,0) (6000,4000) (0,4000) close }`;
  const room = "room at (0,0) size 6000x4000";
  for (const grid of ["", "grid 1"])
    for (const points of ["(3000,-100) (5000,-190)", "(3000,0) (5000,-250)", "(3000,-90) (5000,-195)"])
      overall(drawing(`${grid}\n${shell(200)}\n${room}\nwall exterior thickness 200 { ${points} }`), "6200", "4200");
  // A thick wall laid across a thin one: 143 past the line is more than half its own 200.
  const across = "wall exterior thickness 200 { (1000,-46) (6000,-143) }";
  for (const r of [room, "room at (50,50) size 5900x3900"])
    overall(drawing(`${shell(100)}\n${r}\n${across}`), "6100", "4100");
  // At half its thickness it counts, for both rooms: its square cap adds 100 along the slope and 100 across it.
  const near = "wall exterior thickness 200 { (1000,0) (5000,-80) }";
  for (const r of [room, "room at (100,100) size 5800x3800"]) {
    const height = 4100 + 80 + (0.02 * 100 + 100) / Math.hypot(1, 0.02);
    expect(figures(drawing(`${shell(200)}\n${r}\n${near}`))).toEqual(["6200", String(+height.toFixed(2))]);
  }
});

it("leaves a slope that no room face meets off the building", () => {
  const shell = "wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
  const inside = "room at (100,100) size 5800x3800";
  for (const slope of [
    "(6000,0) (9000,-1500)", // a garden wall off the corner
    "(3000,0) (5000,-2000)", // a wall running away from the facade
    "(1000,-1500) (3000,-1700)", // one standing clear of it
  ])
    overall(drawing(`${shell}\n${inside}\nwall exterior thickness 200 { ${slope} }`), "6200", "4200");
  const gap = `grid 250
    wall exterior thickness 100 { (0,250) (6000,250) (6000,4250) (0,4250) close }
    room at (0,250) size 6000x4000
    wall exterior thickness 250 { (1000,0) (3000,-20) }`;
  overall(drawing(gap), "6100", "4100");
});

const frames = [0, 90, 180, 270].flatMap((angle) => ["", "mirror x"].map((mirror) => [angle, mirror] as const));
const placed = (body: string, angle: number, mirror: string) =>
  drawing(`component wing() { ${body} } place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`);

it("measures to the straight facade when the one room behind a bay is no wider than it (RM9.1028)", () => {
  // The apex stands 381.97 mm outside the facade, so its tip would give 4581.97.
  const curve = "(2000,0) arc (4000,0) radius 1500 cw";
  const split = `wall exterior thickness 200 { (0,4000) (0,0) (2000,0) }
    wall exterior thickness 200 { ${curve} }
    wall exterior thickness 200 { (4000,0) (6000,0) (6000,4000) (0,4000) }`;
  const gap = bay.replace("(0,0) (2000,0)", "(0,400) (0,0) (2000,0)").replace("(0,4000) close", "(0,4000) (0,1000)");
  expect(gap).not.toBe(bay);
  const rooms = [
    'room at (2200,1000) size 1600x1500 label ""', // it touches no wall
    'room at (2000,0) size 2000x4000 label ""',
    `room polygon ${curve} (4000,4000) (2000,4000) label ""`, // the bay is part of its floor
    `room polygon ${curve} (4000,4000) (2000,4000) label ""
     room at (0,0) size 2000x4000 label "" room at (4000,0) size 2000x4000 label ""`,
  ];
  // With no wall marked exterior, only what the arc joins says which walls are the facade.
  for (const walls of [bay, split, gap, split.replaceAll("exterior", "partition")])
    for (const room of rooms)
      for (const [angle, mirror] of frames)
        overall(
          placed(`${walls}\n${room}`, angle, mirror),
          angle % 180 ? "4200" : "6200",
          angle % 180 ? "6200" : "4200",
        );
  // One straight leg is enough. Thicker legs give their own face.
  const corner =
    "wall exterior thickness 200 { (0,0) arc (4000,0) radius 2500 cw (6000,0) (6000,4000) (0,4000) close }";
  overall(drawing(`${corner}\nroom at (1000,1000) size 1500x1500 label ""`), "6200", "4200");
  const thick = split.replaceAll("200 { (0,4000)", "400 { (0,4000)").replaceAll("200 { (4000,0)", "400 { (4000,0)");
  expect(thick.match(/thickness 400/g)).toHaveLength(2);
  overall(drawing(`${thick}\n${rooms[0]}`), "6400", "4400");
  // Without a straight leg beside it the curve is the end of the building.
  const apseEnd = "wall exterior thickness 200 { (0,4000) (0,0) arc (4000,0) radius 2500 cw (4000,4000) close }";
  overall(drawing(`${apseEnd}\nroom at (1000,1000) size 1500x1500 label ""`), "4200", "5200");
});

it("reads a bay of several arcs, and one with a partition on its chord, as one plain bay (RM9.1028)", () => {
  const shell = (curve: string) => `wall exterior thickness 200 { (0,0) ${curve} (6000,0) (6000,4000) (0,4000) close }`;
  const each = (points: string[]) =>
    points.slice(1).map((p, i) => `wall exterior thickness 200 { ${points[i]!.replace(/arc | radius.*/g, "")} ${p} }`);
  const legs = `wall exterior thickness 200 { (0,4000) (0,0) (2000,0) }
    wall exterior thickness 200 { (4000,0) (6000,0) (6000,4000) (0,4000) }`;
  const halves = ["(2000,0)", "arc (3000,-381.966) radius 1500 cw", "arc (4000,0) radius 1500 cw"];
  const hollow = [
    "(2000,0)", // its two ends curve the other way
    "arc (2300,-260) radius 400 ccw",
    "arc (3700,-260) radius 1500 cw",
    "arc (4000,0) radius 400 ccw",
  ];
  const plain = shell("(2000,0) arc (4000,0) radius 1500 cw");
  const rooms = ['room at (2000,0) size 2000x4000 label ""', 'room at (2200,1000) size 1600x1500 label ""'];
  const walls = [halves, hollow].flatMap((c) => [shell(c.join(" ")), [legs, ...each(c)].join("\n")]);
  walls.push(
    ...[50, 100, 200, 300].map((t) => `${plain} wall partition thickness ${t} { (2000,0) (4000,0) }`),
    `${shell(halves.join(" "))} wall partition thickness 100 { (4000,0) (2000,0) }`,
  );
  for (const wall of walls)
    for (const room of rooms)
      for (const [angle, mirror] of frames)
        overall(
          placed(`${wall}\n${room}`, angle, mirror),
          angle % 180 ? "4200" : "6200",
          angle % 180 ? "6200" : "4200",
        );
  // Three bays in a row: the one in the middle has no straight wall of its own.
  const row = shell("(1000,0) arc (2300,0) radius 1000 cw arc (3600,0) radius 1000 cw arc (4900,0) radius 1000 cw");
  overall(drawing(`${row}\nroom at (2400,1000) size 1000x1000 label ""`), "6200", "4200");
  // No straight wall runs on beside this one: the two arcs are the end of the building, 900 and a half wall out.
  const end = `wall exterior thickness 200 { (0,0) arc (2000,-900) radius 2400 cw arc (4000,0) radius 2400 cw (4000,4000) (0,4000) close }
    wall partition thickness 100 { (0,0) (4000,0) } room at (0,0) size 4000x4000 label ""`;
  const scene = drawing(end);
  const { lo, hi } = { lo: paintedBounds(scene).y[0], hi: paintedBounds(scene).y[1] };
  expect(+figures(scene)[1]!).toBeCloseTo(hi - lo, 1);
});

it("keeps an extension of partitions in the outline beside a bay on the same side (RM9.1028)", () => {
  const shell =
    "wall exterior thickness 200 { (0,0) (400,0) arc (2000,0) radius 1000 cw (6000,0) (6000,4000) (0,4000) close }";
  // Under the middle of the facade, and off it: 100 and 50 mm past the two centrelines, 6000 apart.
  for (const [a, b] of [
    [2500, 5500],
    [4500, 5900],
  ] as const) {
    const wing = `wall partition thickness 100 { (${a},0) (${a},-2000) (${b},-2000) (${b},0) }
      room at (0,0) size 6000x4000 label "" room at (${a},-2000) size ${b - a}x2000 label ""`;
    for (const chord of ["", "wall partition thickness 300 { (400,0) (2000,0) }"])
      for (const [angle, mirror] of frames) {
        const scene = placed(`${shell} ${wing} ${chord}`, angle, mirror);
        overall(scene, angle % 180 ? "6150" : "6200", angle % 180 ? "6200" : "6150");
        const [lo, hi] = paintedBounds(scene)[angle % 180 ? "x" : "y"];
        expect(hi - lo).toBeCloseTo(6150, 6);
      }
  }
});

it("measures an end that curves into the building to the corners drawn there (RM9.1028)", () => {
  // Half-chord 2000, radius 2500: the radius at each end leans 0.6 along x and 0.8 along y. The arc wall's
  // square cap stands 100 * 0.6 + 100 * 0.8 past x=6000, farther than the legs' own 100.
  const arc = ["(6000,0) arc (6000,4000) radius 2500 ccw", "(6000,4000) arc (6000,0) radius 2500 cw"];
  const room = 'room polygon (0,0) (6000,0) arc (6000,4000) radius 2500 ccw (0,4000) label ""';
  const wall = (points: string, t = 200) => `wall exterior thickness ${t} { ${points} }`;
  const legs = "(6000,4000) (0,4000) (0,0) (6000,0)";
  for (const a of arc)
    for (const r of [room, ""])
      for (const body of [`${wall(legs)} ${wall(a)} ${r}`, `${wall(a)} ${wall(legs)} ${r}`])
        for (const [angle, mirror] of frames) {
          const scene = placed(body, angle, mirror);
          overall(scene, angle % 180 ? "4200" : "6240", angle % 180 ? "6240" : "4200");
          const painted = paintedBounds(scene);
          const [along, across] = (angle % 180 ? ["y", "x"] : ["x", "y"]) as ["x" | "y", "x" | "y"];
          expect(painted[along][1] - painted[along][0]).toBeCloseTo(6240, 6);
          // The caps stand 100 * 0.8 + 100 * 0.6 off the corners across too, 40 past each straight facade, and
          // the span across is the facades' own (RM-D93), as it is past an arc that curves outwards.
          expect(painted[across][1] - painted[across][0]).toBeCloseTo(4280, 6);
        }
  // Past thick legs a thin curve adds nothing: 300 of each, for the west wall and the legs' own cap.
  overall(drawing(`${wall(legs, 600)} ${wall(arc[0]!)} ${room}`), "6600", "4600");
  // As one statement the corners are mitred, and the span is unchanged.
  overall(drawing(wall("(0,0) (6000,0) arc (6000,4000) radius 2500 ccw (0,4000) close")), "6438.1", "4200");
});

const apse = "(0,0) (6000,0) arc (6000,4000) radius 2000 cw (0,4000)";
const apseWall = `wall id=shell exterior thickness 200 { ${apse} close }`;
const divider = "wall partition thickness 100 { (6000,0) (6000,4000) }";

it("measures a roomless curved shell past a partition, including an unmarked outer ring", () => {
  overall(drawing(`${half}\nwall partition thickness 100 { (500,1500) (4500,1500) }`), "5200", "2700");
  for (const category of ["exterior", "partition"]) {
    const wall = apseWall.replace("exterior", category);
    overall(drawing(wall), "8200", "4200");
    overall(drawing(`${wall}\n${divider}`), "8200", "4200");
    const inner = "wall partition thickness 100 { (1000,1000) (6000,1000) (6000,3000) (1000,3000) close }";
    overall(drawing(`${wall}\n${inner}`), "8200", "4200");
  }
});

const chains = (scene: Scene) => drawnAutoDims(scene)!.dims.filter((d) => d.witness);

it("includes declared axes out to the arc and offsets their chain from the curved face", () => {
  const east = drawing(
    `axes { x at 0, 6000, 7500 }
    wall exterior thickness 200 { (0,0) (6000,0) arc (6000,3000) radius 1500 cw (0,3000) close }`,
    "rooms",
  );
  expect(figures(east)).toEqual(["6000", "1500", "R1500"]);
  const drum = drawing(
    `axes { y at -2500,0,2500 }
    wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 arc (0,0) radius 2500 }`,
    "rooms",
  );
  expect(figures(drum)).toEqual(["2500", "2500", "R2500"]);
  const south = drawing(
    `axes { x at 0, 4000 }
    wall exterior thickness 200 { (0,0) (0,6000) arc (4000,6000) radius 2000 ccw (4000,0) close }`,
    "rooms",
  );
  expect(chains(south).map(({ from, to }) => [from.y, to.y])).toEqual([[8100, 8100]]);
});

it("an unrelated open arc leaves both extremes of the sloping shell intact", () => {
  const ring = "(0,0) (4800,3600) (2400,6800) (-2400,3200)";
  const body = `wall exterior thickness 200 { ${ring} close }
    room polygon ${ring} label ""
    wall exterior thickness 150 { (3500,6200) arc (4300,6200) radius 400 cw }`;
  overall(drawing(body), "7480", "7080");
  const beyond = body.replaceAll("6200", "6700").replace("400 cw", "400 ccw");
  // Only the southern limit is now uncertain.
  expect(figures(drawing(beyond))).toEqual(["7480", "R400"]);
});

it("omits just the last wall and opening span at a missing apex", () => {
  const body = `${apseWall}
    room polygon ${apse} label ""
    wall partition thickness 100 { (3000,0) (3000,4000) }
    door on shell at 9142 width 900`;
  const numbers = (s: Scene) => figures(s).filter((n) => /^\d/.test(n));
  expect(numbers(drawing(body, "walls"))).toEqual(["200", "2850", "100", "200", "3800", "200", "200", "2850", "100"]);
  expect(numbers(drawing(`${body}\nwindow on shell at 3000 width 1200`, "all"))).toEqual([
    "6000",
    "4000",
    "4200",
    "2500",
    "1200",
    "6000",
  ]);
});

// Read the painted wall paths, including compass points swept between arc ends.
// Neither the extent used by the compiler nor its wall model supplies these bounds.
function paintedBounds(scene: Scene) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const { layer, prim } of scene.nodes) {
    if (layer !== "wallFace" || prim.t !== "path") continue;
    for (const loop of prim.loops) {
      let p = loop.start;
      for (const edge of loop.edges) {
        xs.push(p.x, edge.to.x);
        ys.push(p.y, edge.to.y);
        if (edge.t === "arc") {
          const { x, y } = edge.center;
          const start = Math.atan2(p.y - y, p.x - x);
          const turn = 2 * Math.PI;
          const travel = (a: number) => ((a - start) * (edge.sweep ? 1 : -1) + turn) % turn;
          const end = travel(Math.atan2(edge.to.y - y, edge.to.x - x));
          for (const theta of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            if (travel(theta) <= end) {
              xs.push(x + edge.r * Math.cos(theta));
              ys.push(y + edge.r * Math.sin(theta));
            }
          }
        }
        p = edge.to;
      }
    }
  }
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] } as const;
}

it.each(["overall", "rooms", "all", "walls"])(
  "%s retains the known spans on the painted shell in every frame",
  (mode) => {
    const frames = [0, 90, 180, 270].flatMap((r) => ["", "mirror x"].map((m) => `rotate ${r} ${m}`));
    const axes = [-8000, -6000, -4000, 0, 4000, 6000, 8000];
    for (const room of ["", `room polygon ${apse} label ""`])
      for (const interior of ["", divider])
        for (const end of ["close", "(0,400)"]) {
          const out = compile(`plan "Apse" {
          dims auto ${mode}
          axes { x at ${axes} y at ${axes} }
          component wing() {
            ${apseWall.replace("close", end)}
            ${interior}
            ${room}
          }
          ${frames.map((f, i) => `level ${i + 1} { place wing() as w at (0,0) ${f} }`).join("\n")}
        }`);
          expect(out.errors).toEqual([]);
          expect(out.pages).toHaveLength(8);
          for (const [i, { scene }] of out.pages!.entries()) {
            const bounds = paintedBounds(scene);
            const spans = [bounds.x[1] - bounds.x[0], bounds.y[1] - bounds.y[0]];
            expect(spans).toEqual(i % 4 < 2 ? [8200, 4200] : [4200, 8200]);
            const actual = chains(scene).map(({ from, to }) => {
              const axis = from.x === to.x ? "y" : "x";
              const cross = axis === "x" ? "y" : "x";
              expect(to[cross]).toBe(from[cross]);
              return [axis, from[cross], Math.min(from[axis], to[axis]), Math.max(from[axis], to[axis])];
            });
            const expected: (string | number)[][] = [];
            for (const axis of ["x", "y"] as const) {
              const [lo, hi] = bounds[axis];
              const [a, b] = bounds[axis === "x" ? "y" : "x"];
              const side = axis === "x" ? b : a;
              const add = (at: number, ...ticks: number[]) => {
                for (let j = 1; j < ticks.length; j++) expected.push([axis, at, ticks[j - 1]!, ticks[j]!]);
              };
              if (mode === "overall" || mode === "all") add(side, lo, hi);
              if (mode === "rooms" || mode === "all") add(side, ...axes.filter((v) => v > lo && v < hi));
              if (mode !== "walls" || hi - lo !== 8200) continue;
              // The flat end is at the local origin. The open return
              // reaches only the side originally at y=4000.
              const flat = lo === -100 ? lo : hi;
              const inside = flat === lo ? lo + 200 : hi - 200;
              const firstHalfTurn = i < 4;
              const far = (axis === "x") === firstHalfTurn ? b : a;
              if (end === "close") {
                add(a, lo, inside, hi);
                add(b, lo, inside, hi);
              } else add(far, lo, inside, hi);
              const short = axis === "x" ? "y" : "x";
              const ticks = end === "close" ? [a, a + 200, b - 200, b] : [a, far === a ? a + 200 : b - 200, b];
              for (let j = 1; j < ticks.length; j++) expected.push([short, flat, ticks[j - 1]!, ticks[j]!]);
            }
            expect(actual.sort()).toEqual(expected.sort());
          }
        }
  },
);
