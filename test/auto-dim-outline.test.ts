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
