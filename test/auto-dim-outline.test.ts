/** Read automatic spans back from the sheet, independently of the facade and wall-band code. */
import { expect, it } from "vitest";
import { compile, makeVirtualWorld } from "../src/index.js";
import type { Point } from "../src/ast.js";
import type { Scene } from "../src/scene.js";

function drawing(body: string, mode = "overall") {
  const out = compile(`plan "Outline" {\n dims auto ${mode}\n${body}\n}`);
  expect(out.errors).toEqual([]);
  return out.scene!;
}

// For these single shells the wallFace region/path is the actual joined outline.
// A detached rail is a separate loop. Its gap must remain outside the building.
function outline(scene: Scene, mainOnly = false) {
  const points: Point[] = [];
  for (const { layer, prim } of scene.nodes) {
    if (layer !== "wallFace") continue;
    if (prim.t === "region") {
      for (const loop of prim.loops) {
        if (!mainOnly || loop.some((p) => p.y > 4000)) points.push(...loop);
      }
    }
    if (prim.t === "path") {
      for (const loop of prim.loops) {
        let from = loop.start;
        for (const e of loop.edges) {
          points.push(e.to);
          if (e.t === "arc") {
            // Scene arcs are minor. A compass point belongs to this piece when its
            // ray is between the start and end rays in the drawn sweep direction.
            const { center: c, r } = e;
            const cross = (a: Point, b: Point) => (a.x - c.x) * (b.y - c.y) - (a.y - c.y) * (b.x - c.x);
            const sign = e.sweep ? 1 : -1;
            for (const p of [
              { x: c.x - r, y: c.y },
              { x: c.x + r, y: c.y },
              { x: c.x, y: c.y - r },
              { x: c.x, y: c.y + r },
            ])
              if (sign * cross(from, p) >= 0 && sign * cross(p, e.to) >= 0) points.push(p);
          }
          from = e.to;
        }
      }
    }
  }
  expect(points.length).toBeGreaterThan(0);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

const mm = (value: number) => String(Number(value.toFixed(2)));
const figures = (scene: Scene) =>
  scene.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : []));

function checkOverall(scene: Scene, mainOnly = false) {
  const measured = outline(scene, mainOnly);
  expect(figures(scene).filter((value) => /^\d/.test(value))).toEqual([mm(measured.width), mm(measured.height)]);
  return measured;
}

const spur = `wall exterior thickness 800 { (0,100) (6000,100) }
  wall exterior thickness 200 { (5000,100) (5000,-650) }
  wall exterior thickness 300 { (6000,100) (6000,4000) (0,4000) (0,100) }`;

it("includes the end of a shallow projection without rooms (RM9.910)", () => {
  const scene = drawing(spur);
  expect(outline(scene).height).toBe(4800);
  checkOverall(scene);
  const flush = drawing(spur.replace("-650", "-300"));
  expect(outline(flush).top).toBe(-400);
  checkOverall(flush);
});

const slant = `wall exterior thickness 600 { (0,0) (4000,0) (6000,-250) }
  wall exterior thickness 500 { (6000,-250) (6000,4000) }
  wall exterior thickness 300 { (6000,4000) (0,4000) }
  wall exterior thickness 350 { (0,4000) (0,0) }`;
const onSlant = 'room polygon (0,0) (4000,0) (6000,-250) (6000,4000) (0,4000) label ""';

it("reaches the sloped mitre past the long parallel wall with and without rooms", () => {
  for (const room of [onSlant, ""]) {
    const scene = drawing(`${slant}\n${room}`);
    expect(outline(scene).top).toBeCloseTo(-583.58466556, 6);
    checkOverall(scene);
  }
});

it("keeps a snapped inner face at a fractional half-grid boundary", () => {
  const scene = drawing(`grid 25.4
  wall exterior thickness 304.8 { (0,1270) (5080,1270) }
  wall exterior thickness 203.2 { (5080,1270) (5080,990.6) }
  wall exterior thickness 177.8 { (5080,990.6) (7620,990.6) }
  wall exterior thickness 203.2 { (7620,990.6) (7620,5080) (0,5080) (0,1270) }
  room polygon (0,1422.4) (5181.6,1422.4) (5181.6,1092.2) (7518.4,1092.2) (7518.4,4978.4) (101.6,4978.4)`);
  expect(outline(scene).height).toBeCloseTo(4279.9);
  checkOverall(scene);
});

it("leaves a separate wall across a 75 mm gap off the building on a 250 mm grid", () => {
  const scene = drawing(`grid 250
  wall exterior thickness 100 { (0,250) (6000,250) (6000,4250) (0,4250) close }
  room at (0,250) size 6000x4000
  wall exterior thickness 250 { (4000,0) (6000,0) }`);
  expect(outline(scene).top).toBe(-125);
  expect(checkOverall(scene, true).height).toBe(4100);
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
  for (const page of out.pages!) checkOverall(page.scene);
});

it("leaves a detached slope off a shell with a window", () => {
  const room = `room at (0,0) size 6000x4000 label "厅"
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    window on s at 2300 width 1200`;
  checkOverall(drawing(room));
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
      checkOverall(
        drawing(`component wing() {
        ${body}
        ${onSlant}
        window on n at 3000 width 900
      }
      place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`),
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
  const { right } = outline(scene);
  expect(right).toBeCloseTo(7561.76694, 5);
  const run = mm(right - 100);
  expect(figures(scene)).toEqual(["200", run, "200", "2800", "200", "200", run]);
  const starts = scene.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "line" ? [prim.a] : []));
  expect(starts.filter((p) => Math.abs(p.x - right) < 1e-6 && p.y === 1500)).toHaveLength(2);
});

const half = "wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 (0,0) }";

it("includes the diameter wall and the outside of the semicircle on both axes", () => {
  const scene = drawing(half);
  expect(outline(scene)).toMatchObject({ width: 5200, height: 2700 });
  checkOverall(scene);
  expect(figures(scene)).toContain("R2500");
});

it("measures past the chamfers to the outside arc around the round room", () => {
  const scene = drawing(`${chamfer}\n${round}`);
  expect(outline(scene).width).toBeCloseTo(6678.13, 2);
  checkOverall(scene);
});

it("reads the same curved shell through rotations, translations and reflections", () => {
  for (const angle of [0, 90, 180, 270]) {
    for (const mirror of ["", "mirror x"]) {
      for (const body of [half, `${chamfer}\n${round}`]) {
        checkOverall(
          drawing(`component wing() { ${body} }
          place wing() as w at (15000.25,8000.5) rotate ${angle} ${mirror}`),
        );
      }
    }
  }
});

it("uses the remaining jambs when a window cuts the apex and preserves the straight pier", () => {
  const body = `wall id=s exterior thickness 200 { (0,0) (2000,0) arc (4000,0) radius 1500 cw (6000,0) (6000,4000) (0,4000) close }
    room at (0,0) size 6000x4000
    window on s at 3100 width 1000
    window at (6000,900) width 900 wall s`;
  const cut = drawing(body);
  const { top, height } = checkOverall(cut);
  expect(top).toBeGreaterThan(-481);
  expect(top).toBeLessThan(-300);
  const all = figures(drawing(body, "all"));
  expect(all.filter((t) => t === mm(height))).toHaveLength(2);
  expect(all).toContain("550");
});

it("measures the same outside diameter with the straight return in a separate wall", () => {
  checkOverall(
    drawing(`wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 }
    wall exterior thickness 200 { (5000,0) (0,0) }`),
  );
});
