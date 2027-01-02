/**
 * `window … reveal outside|inside|<room> <mm> frame <mm>` (card RM9.1112, design
 * `docs/plans/product-roadmap/design/opening-depth.md`): what is read, what is refused, where the glass, the jambs and
 * the kind's mark are drawn, and the depths `describe()` reports. Every expected number is worked out by hand from the
 * plan beside it, never read back from the compiler. A plan that writes neither clause:
 * `test/opening-reveal-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { diffPlans } from "../src/diff.js";
import { compile, describe as describePlan, format, planFromJson, planToJson } from "../src/index.js";
import { impact } from "../src/impact.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { evaluationSteps } from "../src/ir/evaluation-steps.js";
import { scaleSource } from "../src/cli/transform.js";
import { sceneOf } from "./helpers/d4-oracle.js";

const plan = (body: string): string => `plan "T" {\n  units mm\n${body}\n}\n`;
/** A 5000 x 4000 room in 720 mm walls centred on its edges: the top wall's faces are at y -360 and 360. */
const ROOM = `  room id=a at (0,0) size 5000x4000 uses living
  walls from rooms exterior 720 partition 100`;
const top = (clauses: string, kind = ""): string =>
  plan(`${ROOM}\n  window id=w ${kind} on a.top at center width 1200 ${clauses}`);

const GLASS = "#3a6ea5";
const nodesOf = (src: string, id = "w") =>
  sceneOf(src).nodes.filter((n) => n.elementId === id && n.layer === "windows");
const round = (v: number): number => Math.round(v * 100) / 100 + 0;
/** The glass lines of a straight window, each as its two ends. */
const glass = (src: string, id = "w"): [Point, Point][] =>
  nodesOf(src, id).flatMap((n) =>
    n.prim.t === "line" && n.paint.stroke === GLASS && n.lineWeight === undefined
      ? [[n.prim.a, n.prim.b] as [Point, Point]]
      : [],
  );
/** The one coordinate across the wall each glass line stands at, smallest first. */
const across = (src: string, axis: "x" | "y" = "y", id = "w"): number[] =>
  glass(src, id)
    .map(([a, b]) => {
      expect(round(a[axis])).toBe(round(b[axis]));
      return round(a[axis]);
    })
    .sort((p, q) => p - q);
/** The jamb blocks: four corners each, closed by the wall's own fill. */
const jambs = (src: string, id = "w"): Point[][] =>
  nodesOf(src, id)
    .slice(1)
    .flatMap((n) => (n.prim.t === "polygon" && n.paint.fill !== "none" && n.paint.fill !== GLASS ? [n.prim.pts] : []));
const span = (pts: readonly Point[], axis: "x" | "y"): [number, number] => {
  const v = pts.map((p) => round(p[axis]));
  return [Math.min(...v), Math.max(...v)];
};
const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string) => errors(src).map((d) => d.code);
const fact = (src: string, id = "w") => describePlan(src).windows.find((w) => w.id === id)?.reveal;
/** Every whole clause a hint quotes, pasted over what its error covers, compiles. */
function pasted(src: string): string[] {
  const [e, ...rest] = errors(src);
  expect(rest).toEqual([]);
  const hint = e!.hints!.join(" ");
  const quoted = [...hint.matchAll(/`((?:reveal|frame) [^`]*\d)`/g)].map((m) => m[1]!);
  // Where the one remedy is to take the clause out, what stands in its place is nothing.
  if (hint.includes("take the `reveal` clause out")) quoted.push("");
  expect(quoted.length, src).toBeGreaterThan(0);
  for (const clause of quoted) {
    const fixed = `${src.slice(0, e!.span!.start)}${clause}${src.slice(e!.span!.end)}`;
    expect(codes(fixed), `${clause} in ${src}`).toEqual([]);
  }
  return quoted;
}

suite("where the frame is drawn", () => {
  it("the design's house: a distance from the outside, the inside and a room", () => {
    const src = plan(`  room id=stube at (0,0) size 5000x4000 label "Stube" uses living
  room id=kammer at (5000,0) size 4000x4000 label "Kammer" uses bedroom
  wall id=w_n exterior thickness 720 { (-360,-360) (9360,-360) }
  wall id=w_e exterior thickness 660 { (9330,-360) (9330,4360) }
  wall id=w_s exterior thickness 720 { (9360,4360) (-360,4360) }
  wall id=w_w exterior thickness 720 { (-360,4360) (-360,-360) }
  wall id=p partition thickness 400 { (5000,0) (5000,4000) }
  window id=w1 on w_n at 2500 width 1200 reveal outside 100 frame 70
  window id=w2 casement on w_n at 7000 width 1200 hinge left reveal outside 100 frame 70
  window id=w3 on w_e at 2360 width 1000 reveal inside 480 frame 80
  window id=inner on p at 1000 width 800 reveal kammer 150`);
    expect(codes(src)).toEqual([]);
    // The face at -720, 100 of reveal, 70 of frame: -620 to -550, the glass half the frame apart about -585.
    expect(across(src, "y", "w1")).toEqual([-602.5, -567.5]);
    expect(jambs(src, "w1").map((j) => span(j, "y"))).toEqual([
      [-620, -550],
      [-620, -550],
    ]);
    // The inner face at 9000, 480 and 80: 9480 to 9560.
    expect(across(src, "x", "w3")).toEqual([9500, 9540]);
    // The bedroom's face at 5200, 150 back to 5050, then the 60 a frame is taken as: about 5020, and no jambs.
    expect(across(src, "x", "inner")).toEqual([5005, 5035]);
    expect(jambs(src, "inner")).toEqual([]);
    expect(fact(src, "w1")).toEqual({ from: "outside", mm: 100, frame_mm: 70, far_mm: 550 });
    expect(fact(src, "w3")).toEqual({ from: "inside", mm: 480, frame_mm: 80, far_mm: 100 });
    expect(fact(src, "inner")).toEqual({ from: "kammer", mm: 150, frame_mm: 60, far_mm: 190, frame_default: true });
  });

  it("a kind's mark is about the frame, and within the wall", () => {
    const marks = nodesOf(top("hinge left reveal outside 100 frame 70", "casement")).flatMap((n) =>
      n.prim.t === "line" && n.lineWeight === "extraThin" ? [n.prim] : [],
    );
    // 360 - 100 - 35 = 225 off the centreline; a wall of 2 x 135 = 270 there, and 3/8 of it each way: 101.25.
    expect(marks.map((m) => [round(m.a.y), round(m.b.y)])).toEqual([
      [-225, -123.75],
      [-225, -326.25],
    ]);
    for (const kind of ["casement", "tilt", "tilt_turn", "sliding", "fixed"])
      for (const clause of ["reveal outside 0 frame 70", "reveal inside 0 frame 70", "frame 720"])
        for (const n of nodesOf(top(clause, kind))) {
          if (n.paint.stroke !== GLASS) continue;
          const pts = n.prim.t === "line" ? [n.prim.a, n.prim.b] : n.prim.t === "polygon" ? n.prim.pts : [];
          const r = n.prim.t === "circle" ? n.prim : undefined;
          const ys = [...pts.map((p) => p.y), ...(r ? [r.center.y - r.r, r.center.y + r.r] : [])];
          for (const y of ys) expect(Math.abs(y), `${kind} ${clause}`).toBeLessThanOrEqual(360);
        }
  });

  it("a fixed window keeps its one line, and the sill stays at the face", () => {
    expect(across(top("reveal outside 100 frame 70", "fixed"))).toEqual([-225]);
    const sill = (src: string) => nodesOf(src).filter((n) => n.prim.t === "polygon" && n.paint.fill === "none");
    expect(sill(top("reveal inside 0 frame 70")).map((n) => n.prim)).toEqual(sill(top("")).map((n) => n.prim));
  });

  it("`frame` alone stands in the middle, and a thin wall keeps the panes as far apart as they were", () => {
    expect(across(top("frame 90"))).toEqual([-22.5, 22.5]);
    expect(fact(top("frame 90"))).toEqual({ mm: 315, frame_mm: 90, far_mm: 315 });
    const thin = (clauses: string) => top(clauses).replace("exterior 720", "exterior 100");
    expect(across(thin("frame 100"))).toEqual(across(thin("")));
  });

  it("the distance from one face is the rest of the wall from the other", () => {
    expect(nodesOf(top("reveal outside 100 frame 70")).map((n) => n.prim)).toEqual(
      nodesOf(top("reveal inside 550 frame 70")).map((n) => n.prim),
    );
    expect(nodesOf(top("reveal a 550 frame 70")).map((n) => n.prim)).toEqual(
      nodesOf(top("reveal inside 550 frame 70")).map((n) => n.prim),
    );
  });

  it("whichever way its wall is drawn", () => {
    const walled = (pts: string) =>
      plan(`  room id=a at (0,0) size 5000x4000
  wall id=n exterior thickness 720 { ${pts} }
  window id=w at (2500,-360) width 1200 wall n reveal outside 100 frame 70`);
    for (const pts of ["(-360,-360) (5360,-360)", "(5360,-360) (-360,-360)"])
      expect(across(walled(pts)), pts).toEqual([-602.5, -567.5]);
  });

  it("a sloping wall: the same distances along its normal", () => {
    const src = plan(`  room id=a polygon (0,0) (4000,1500) (4000,5000) (0,5000) uses living
  wall id=s exterior thickness 720 { (0,-384) (4360,1251) }
  window id=w on s at 2300 width 1200 reveal outside 100 frame 70`);
    const [dx, dy] = [4360, 1635];
    const off = glass(src).map(([a]) => round(Math.abs((a.x * dy - (a.y + 384) * dx) / Math.hypot(dx, dy))));
    expect(off.sort((p, q) => p - q)).toEqual([207.5, 242.5]);
  });

  it("a curved wall: on the radius", () => {
    const src = plan(`  room id=a circle at (0,0) radius 3000 uses living
  wall id=c exterior thickness 720 { (3360,0) arc (-3360,0) radius 3360 arc (3360,0) radius 3360 }
  window id=w tilt_turn on c at 25% width 1200 reveal outside 100 frame 70
  window id=v on c at 75% width 1200 reveal a 100 frame 70`);
    expect(codes(src)).toEqual([]);
    const radii = (id: string) =>
      nodesOf(src, id).flatMap((n) =>
        n.prim.t === "path" && n.paint.stroke === GLASS
          ? n.prim.loops.flatMap((l) => l.edges.flatMap((e) => (e.t === "arc" ? [round(e.r)] : [])))
          : n.prim.t === "arc" && n.paint.stroke === GLASS
            ? [round(n.prim.r)]
            : [],
      );
    // 3720 - 100 - 35 = 3585, and 3000 + 100 + 35 = 3135; half a pane gap of 17.5 each way.
    expect([...new Set(radii("w"))].sort()).toEqual([3567.5, 3602.5]);
    expect([...new Set(radii("v"))].sort()).toEqual([3117.5, 3152.5]);
    const tilt = nodesOf(src).find((n) => n.prim.t === "circle")!.prim;
    expect(tilt.t === "circle" && round(Math.hypot(tilt.center.x, tilt.center.y))).toBe(3585);
  });
});

suite("two windows at a corner", () => {
  const corner = (n: string, e: string, walls = "walls from rooms exterior 720 partition 100") =>
    plan(`  room id=a at (0,0) size 5000x4000 uses living
  ${walls}
  window id=n on a.top at corner a.right width 2400 ${n}
  window id=e on a.right at corner a.top width 2400 ${e}`);

  it("the glass meets, and no jamb stands there", () => {
    const both = "reveal outside 100 frame 70";
    const src = corner(both, both);
    expect(codes(src)).toEqual([]);
    const ends = (id: string) => glass(src, id).flatMap((l) => l.map((p) => `${round(p.x)},${round(p.y)}`));
    for (const p of ["5242.5,-242.5", "5207.5,-207.5"]) {
      expect(ends("n")).toContain(p);
      expect(ends("e")).toContain(p);
    }
    expect(jambs(src, "n").map((j) => span(j, "x"))).toEqual([[2960, 3000]]);
    expect(jambs(src, "e").map((j) => span(j, "y"))).toEqual([[2000, 2040]]);
  });

  it("is refused where the two say different things, or a distance is measured in two thicknesses", () => {
    expect(codes(corner("reveal outside 100 frame 70", "reveal outside 90 frame 70"))).toContain("E_WINDOW_CORNER");
    expect(codes(corner("frame 70", ""))).toContain("E_WINDOW_CORNER");
    const uneven = `wall id=x exterior thickness 720 { (5000,4000) (0,4000) (0,0) (5000,0) }
  wall id=y exterior thickness 400 { (5000,0) (5000,4000) }`;
    expect(codes(corner("", "", uneven))).toEqual([]);
    // The gap is one share of each wall, so the panes meet on the mitre: half of 720 x 70/1440, and of 400 x 70/1440.
    for (const clause of ["frame 70", "frame 300", "frame 400"]) {
      const src = corner(clause, clause, uneven);
      expect(codes(src), clause).toEqual([]);
      const ends = (id: string) => glass(src, id).flatMap((l) => l.map((p) => `${round(p.x)},${round(p.y)}`));
      expect(
        ends("n").filter((p) => ends("e").includes(p)),
        clause,
      ).toHaveLength(2);
    }
    expect(across(corner("frame 70", "frame 70", uneven), "y", "n")).toEqual([-17.5, 17.5]);
    expect(across(corner("frame 70", "frame 70", uneven), "x", "e")).toEqual([4990.28, 5009.72]);
    const far = "reveal outside 100 frame 70";
    const src = corner(far, far, uneven);
    expect(new Set(codes(src))).toEqual(new Set(["E_WINDOW_CORNER"]));
    expect(errors(src)[0]!.hints!.join()).toContain("`frame 70`");
  });
});

suite("components, loops, units and names", () => {
  const unit = (walls: string) => `  component unit() {
    room id=a at (0,0) size 4000x3000 uses living
    ${walls}
    window id=x casement on w at 1500 width 1200 hinge left reveal a 100 frame 70
    window id=y on w at 3000 width 800 reveal outside 50 frame 70
  }`;
  const WALL = "wall id=w exterior thickness 600 { (-300,-300) (4300,-300) }";

  it("a mirrored and a turned copy keep each frame at its own face", () => {
    const src = plan(`${unit(WALL)}
  place unit() as u1 at (0,0)
  place unit() as u2 at (20000,0) mirror x
  place unit() as u3 at (40000,0) mirror y
  place unit() as u4 at (60000,0) rotate 90
  place unit() as u5 at (80000,0) rotate 180`);
    expect(codes(src)).toEqual([]);
    const ir = resolveAll(parse(src).plan!).ir!;
    for (const u of ["u1", "u2", "u3", "u4", "u5"]) {
      const room = ir.elements.find((e) => e.kind === "room" && e.id === `${u}.a`)!;
      if (room.kind !== "room") throw new Error("no room");
      const box = { x: [room.at.x, room.at.x + room.size.w], y: [room.at.y, room.at.y + room.size.h] };
      /** How far beyond the room's edge, which is the wall's inner face, each glass line stands. */
      const beyond = (id: string) =>
        glass(src, `${u}.${id}`)
          .map(([a]) => round(Math.max(box.x[0]! - a.x, a.x - box.x[1]!, box.y[0]! - a.y, a.y - box.y[1]!)))
          .sort((p, q) => p - q);
      expect(beyond("x"), u).toEqual([117.5, 152.5]);
      expect(beyond("y"), u).toEqual([497.5, 532.5]);
      expect(fact(src, `${u}.x`), u).toEqual({ from: `${u}.a`, mm: 100, frame_mm: 70, far_mm: 430 });
    }
  });

  it("a hint in a component names its rooms as the component does", () => {
    const src = plan(`  component two() {
    room id=a at (0,0) size 3000x3000
    room id=b at (3000,0) size 3000x3000
    wall id=m partition thickness 400 { (3000,0) (3000,3000) }
    window id=x on m at 1500 width 900 reveal outside 50
  }
  place two() as t at (1000,1000)`);
    expect(codes(src)).toEqual(["E_REVEAL_SIDE"]);
    expect(pasted(src)).toEqual(["reveal a 50", "reveal b 50"]);
  });

  it("the plan names a placed instance's wall, and its own room beside it", () => {
    const src = plan(`  component shell() { wall id=w exterior thickness 400 { (0,0) (6000,0) } }
  room id=a at (0,200) size 6000x3000
  place shell() as s at (0,0)
  window id=w on s.w at 3000 width 1000 reveal a 100 frame 60`);
    expect(codes(src)).toEqual([]);
    expect(across(src)).toEqual([55, 85]);
  });

  it("a component's window hosted by a thicker wall of the plan stands as the same window written in the plan (RM9.996)", () => {
    const shell = `  wall id=shell exterior thickness 400 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 uses living`;
    const clauses = "width 1200 head 2200 reveal inside 80 frame 70";
    const placings = [
      ["window at (0,0)", "at (3000,0)", "window id=x at (3000,0)", "y"],
      ["window at (0,0)", "at (3000,4000) rotate 180", "window id=x at (3000,4000)", "y"],
      ["window at (0,0)", "at (6000,2000) rotate 90", "window id=x at (6000,2000)", "x"],
      // Its point lies beside the wall's line, inside the wall: the wall it stands in, and its faces, are still the plan's.
      ["window at (0,50)", "at (2000,0) mirror x", "window id=x at (2000,50)", "y"],
    ] as const;
    // By hand: 80 in from the face 200 inside the line, then half of 70, so 85 from the line; the glass is 17.5 each way.
    const byHand = [
      [67.5, 102.5],
      [3897.5, 3932.5],
      [5897.5, 5932.5],
      [67.5, 102.5],
    ];
    for (const [i, [own, place, direct, axis]] of placings.entries()) {
      const late = plan(`  component kit() { ${own.replace("window", "window id=x")} ${clauses} }
${shell}
  place kit() as e ${place}`);
      const written = plan(`${shell}\n  ${direct} ${clauses}`);
      expect(codes(late)).toEqual([]);
      expect(codes(written)).toEqual([]);
      expect(across(late, axis, "e.x")).toEqual(byHand[i]);
      const svg = compile(late, { noCache: true }).svg!.replaceAll("e.x", "x");
      expect(svg).toBe(compile(written, { noCache: true }).svg);
      const { instance, ...window } = describePlan(late).windows[0]! as unknown as Record<string, unknown>;
      expect(instance).toBe("e");
      expect({ ...window, id: "x" }).toEqual(describePlan(written).windows[0]);
      expect(fact(late, "e.x")).toMatchObject({ mm: 80, frame_mm: 70 });
    }
  });

  it("Plan JSON keeps the clauses beside the heights that are only defaults (RM9.995), in the plan and in a component", () => {
    const shell =
      "  wall id=shell exterior thickness 400 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000";
    const clauses = "width 1200 sill 600 reveal inside 80 frame 70";
    const own = planToJson(plan(`${shell}\n  window id=x at (3000,0) ${clauses}`)).json!;
    expect(own.openings[0]).toMatchObject({ reveal: { from: "inside", mm: 80 }, frame: 70, defaults: ["head"] });
    const back = planFromJson(own).source!;
    expect(back).toContain("reveal inside 80 frame 70");
    expect(back).not.toMatch(/window[^\n]* head /);
    const late = plan(
      `  component kit() { window id=x at (0,0) ${clauses} }\n${shell}\n  place kit() as e at (3000,0)`,
    );
    const again = planFromJson(planToJson(late).json!).source!;
    expect(codes(again)).toEqual([]);
    expect(compile(again, { noCache: true }).svg).toBe(compile(late, { noCache: true }).svg);
  });

  it("a loop and a parameter", () => {
    const src = plan(`  let depth = 50
  room id=a at (0,0) size 9000x4000
  walls from rooms exterior 720 partition 100
  for i in 1..4 { window on a.top at i * 2000 from start width 900 reveal outside depth * i frame 60 + 10 }`);
    expect(codes(src)).toEqual([]);
    expect([1, 2, 3].map((i) => fact(src, `window_${i}`)!.mm)).toEqual([50, 100, 150]);
    expect(across(src, "y", "window_3")).toEqual([-192.5, -157.5]);
  });

  it("feet and inches, each length to the whole millimetre as everywhere", () => {
    expect(fact(top(`reveal outside 4in frame 3in`))).toMatchObject({ mm: 102, frame_mm: 76 });
  });

  it("a room named like a face is named by the word only after another id", () => {
    const src = plan(`  room id=inside at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  wall id=m partition thickness 400 { (3000,0) (3000,3000) }
  window id=w on m at 1500 width 900 reveal inside 50`);
    expect(codes(src)).toEqual(["E_REVEAL_SIDE"]);
    expect(pasted(src)).toEqual(["reveal b 50"]);
  });

  it("the words stay names beside the clauses", () => {
    const src = plan(`  let frame = 70
  let reveal = 100
  component outside(x) { column at (x,1000) size 300x300 }
${ROOM}
  window id=reveal on a.top at center width 1200 reveal outside reveal frame frame
  outside(1000)
  frame = 80`);
    expect(codes(src)).toEqual([]);
    expect(fact(src, "reveal")).toMatchObject({ mm: 100, frame_mm: 70 });
  });
});

suite("what is refused", () => {
  const between = (clauses: string) =>
    plan(`  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000
  wall id=m partition thickness 300 { (4000,0) (4000,4000) }
  wall id=free garden thickness 300 { (12000,0) (12000,4000) }
  ${clauses}`);

  it("a face the plan does not single out", () => {
    for (const face of ["outside", "inside"]) {
      const src = between(`window id=w on m at 2000 width 900 reveal ${face} 50`);
      expect(codes(src)).toEqual(["E_REVEAL_SIDE"]);
      expect(pasted(src)).toEqual(["reveal a 50", "reveal b 50"]);
    }
    const free = between("window id=w on free at 2000 width 900 reveal outside 50 frame 70");
    expect(codes(free)).toEqual(["E_REVEAL_SIDE"]);
    expect(errors(free)[0]!.hints!.join()).toContain("take the `reveal` clause out");
    expect(codes(free.replace("reveal outside 50 ", ""))).toEqual([]);
  });

  it("a room that is not there, and one that is elsewhere", () => {
    expect(codes(between("window id=w on m at 2000 width 900 reveal nope 50"))).toEqual(["E_UNKNOWN_REF"]);
    expect(pasted(between("window id=w on m at 2000 width 900 reveal nope 50"))).toEqual([
      "reveal a 50",
      "reveal b 50",
    ]);
    expect(codes(between("window id=w on free at 2000 width 900 reveal a 50"))).toEqual(["E_REVEAL_SIDE"]);
  });

  it("a room refused for a reason of its own brings no second error", () => {
    const src = plan(`  room id=a at (0,0) size 0x4000
  wall id=m partition thickness 300 { (4000,0) (4000,4000) }
  window id=w on m at 2000 width 900 reveal a 50`);
    expect(codes(src)).not.toContain("E_UNKNOWN_REF");
    expect(codes(src)).not.toContain("E_REVEAL_SIDE");
  });

  it("a value with an error of its own brings no second one", () => {
    for (const bad of ["reveal outside nope frame 70", "frame nope", "reveal outside 1/0 frame 70", "frame 0/0"])
      expect(codes(top(bad)), bad).toHaveLength(1);
  });

  it("whatever is wrong, each text offered clears it: every face, distance and frame, on every wall", () => {
    const faces = ["outside", "inside", "a", "b", "nope"];
    const wall = (host: string, clause: string) => between(`window id=w on ${host} at 2000 width 900 ${clause}`);
    let offered = 0;
    for (const host of ["m", "free"])
      for (const face of faces)
        for (const mm of ["-20", "50", "290", "900"])
          for (const frame of ["", " frame 0", " frame 300", " frame 900"]) {
            const src = wall(host, `reveal ${face} ${mm}${frame}`);
            if (codes(src).length > 0) offered += pasted(src).length;
          }
    expect(offered).toBeGreaterThan(100);
    expect(pasted(top("reveal outside 720 frame 900"))).toEqual(["reveal outside 0 frame 720"]);
    expect(pasted(top("reveal outside -5 frame 900"))).toEqual(["reveal outside 0 frame 720"]);
    expect(pasted(top("frame 900 reveal outside 720"))).toEqual(["reveal outside 0 frame 720"]);
    expect(pasted(top("reveal outside 720   frame 900"))).toEqual(["reveal outside 0 frame 720"]);
    // Another clause between the two: each has its own text, and what stands between them stays.
    const split = top("reveal outside 720 sill 600 frame 900");
    const [one] = errors(split);
    expect(split.slice(one!.span!.start, one!.span!.end)).toBe("reveal outside 720");
    expect(one!.hints!.join()).toContain("`reveal outside 0` here and `frame 720` where");
    expect(codes(split.replace("outside 720", "outside 0").replace("frame 900", "frame 720"))).toEqual([]);
    const thin = plan(`  room id=a at (0,0) size 5000x4000
  walls from rooms exterior 50 partition 50
  window id=w on a.top at center width 1200 reveal outside 10`);
    expect(pasted(thin)).toEqual(["reveal outside 10 frame 40"]);
  });

  it("a distance and a frame deeper than the wall; equal fits", () => {
    for (const ok of ["reveal outside 650 frame 70", "reveal inside 0 frame 720", "frame 720", "reveal outside 660"])
      expect(codes(top(ok)), ok).toEqual([]);
    for (const bad of ["reveal outside 651 frame 70", "reveal outside -1 frame 70", "reveal outside 661"]) {
      expect(codes(top(bad)), bad).toEqual(["E_REVEAL_DEPTH"]);
      pasted(top(bad));
    }
    for (const bad of ["frame 721", "frame 0", "frame -5", "reveal outside 100 frame 900"]) {
      expect(codes(top(bad)), bad).toEqual(["E_REVEAL_DEPTH"]);
      pasted(top(bad));
    }
  });

  it("a refused window is drawn in the middle, and has no depths", () => {
    const src = top("reveal outside 700 frame 70");
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.map((d) => d.code)).toContain("E_REVEAL_DEPTH");
    const ir = resolveAll(parse(src).plan!).ir!;
    const w = ir.elements.find((e) => e.id === "w")!;
    expect(w.kind === "window" && w._reveal).toBeUndefined();
  });

  it("on another statement, or with its value in parentheses, the hint says where it goes", () => {
    for (const word of ["reveal outside 100", "frame 70"])
      for (const other of [
        "opening id=o on a.top at center width 900",
        "roof_window id=r at (2000,2000) width 780 length 1180",
      ]) {
        const [e] = errors(plan(`${ROOM}\n  ${other} ${word}`));
        expect(e!.code).toBe("E_PARSE");
        expect(e!.hints!.join()).toContain("a cased opening and a roof window take none");
      }
    expect(
      errors(top("frame (70)"))
        .flatMap((e) => e.hints ?? [])
        .join(),
    ).toContain("`frame 70`");
  });

  it("the value is on the clause's line, and a face is asked for", () => {
    expect(errors(top("reveal 100"))[0]!.message).toContain("`outside`, `inside` or a room's id");
    expect(codes(top("reveal outside"))).toContain("E_PARSE");
    expect(codes(top("reveal outside 50 reveal inside 50"))).toContain("E_DUP_CLAUSE");
  });
});

suite("what stands beside the wall", () => {
  it("a room on both sides of the wall", () => {
    const src = plan(`  room id=a at (0,0) size 6000x4000
  wall id=m partition thickness 300 { (3000,0) (3000,3000) }
  window id=w on m at 1500 width 900 reveal a 50`);
    expect(codes(src)).toEqual(["E_REVEAL_SIDE"]);
    expect(errors(src)[0]!.message).toContain("stands on both sides of its wall");
    expect(pasted(src)).toEqual(["frame 60"]);
  });

  it("a void is inside, as for the sill", () => {
    const src = plan(`  room id=a at (0,0) size 5000x4000
  void id=well at (5000,0) size 2000x4000
  wall id=m exterior thickness 400 { (7000,0) (7000,4000) }
  window id=w on m at 2000 width 900 reveal inside 100 frame 70`);
    expect(codes(src)).toEqual([]);
    // The void's side is x < 7000: its face at 6800, then 100 and half of 70.
    expect(across(src, "x")).toEqual([6917.5, 6952.5]);
  });

  it("a wing wall running on past the room has no inside there", () => {
    const wing = (at: number) =>
      plan(`  room id=a at (0,0) size 5000x4000
  wall id=m exterior thickness 400 { (0,0) (9000,0) }
  window id=w on m at ${at} width 900 reveal outside 100 frame 70`);
    expect(codes(wing(2500))).toEqual([]);
    expect(codes(wing(7000))).toEqual(["E_REVEAL_SIDE"]);
    expect(errors(wing(7000))[0]!.message).toContain("floor on neither side");
  });

  it("a window placed `to jamb`", () => {
    const src = plan(`${ROOM}
  window id=w on a.top at 800 from start to jamb width 1200 reveal outside 100 frame 70`);
    expect(codes(src)).toEqual([]);
    expect(across(src)).toEqual([-242.5, -207.5]);
    expect(span(jambs(src)[0]!, "x")[0]).toBe(800);
  });

  it("each storey reads its own floors", () => {
    const src = plan(`  level 1 {
    room id=a at (0,0) size 5000x4000
    wall id=m exterior thickness 400 { (0,0) (5000,0) }
    window id=w on m at 2500 width 900 reveal outside 100 frame 70
  }
  level 2 {
    room id=a at (0,-4000) size 5000x4000
    wall id=m exterior thickness 400 { (0,0) (5000,0) }
    window id=w on m at 2500 width 900 reveal outside 100 frame 70
  }`);
    expect(codes(src)).toEqual([]);
    const offs = resolveAll(parse(src).plan!).levels.map((l) => {
      const w = l.ir.elements.find((e) => e.id === "w")!;
      return w.kind === "window" ? w._reveal?.off : undefined;
    });
    expect(offs.map((o) => Math.abs(o!))).toEqual([65, 65]);
    expect(offs[0]).toBe(-offs[1]!);
  });

  it("a casement at the face of a tight curve: its chevron starts on the frame's jambs and narrows with it", () => {
    const src = plan(`  room id=a circle at (0,0) radius 3000 uses living
  wall id=c exterior thickness 720 { (3360,0) arc (-3360,0) radius 3360 arc (3360,0) radius 3360 }
  window id=w casement on c at 25% width 1200 hinge left reveal a 0 frame 70`);
    const marks = nodesOf(src).flatMap((n) => (n.prim.t === "line" && n.lineWeight === "extraThin" ? [n.prim] : []));
    expect(marks).toHaveLength(2);
    // Radius 3035; a mark 2 x 35 = 70 deep reaches 3/4 of it along the frame: 52.5 mm, at that radius.
    for (const { a, b } of marks) {
      expect(round(Math.hypot(a.x, a.y))).toBe(3035);
      const turn = Math.abs(Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
      expect(round(turn * 3035)).toBe(52.5);
    }
  });
});

suite("a wall taken out", () => {
  /** No `wall` is named, so the window falls to the wall that goes, and is drawn in the one that takes it. */
  const fall = (oldT: number, newT: number, clauses: string) => swap(oldT, newT, clauses).replace(" wall new", "");
  it.each([
    // The new wall's outer face, the distance, half the frame; half a gap of 35 each way.
    [400, 200, "reveal outside 50 frame 70", [-32.5, 2.5]],
    [200, 400, "reveal outside 300 frame 70", [117.5, 152.5]],
  ])("old %i, new %i: the glass is in the new wall, where `describe()` says", (oldT, newT, clauses, at) => {
    const src = fall(oldT, newT, clauses);
    expect(codes(src)).toEqual([]);
    expect(across(src)).toEqual(at);
    expect(jambs(src)).toHaveLength(2);
    const r = fact(src)!;
    expect(r.mm + r.frame_mm + r.far_mm).toBe(newT);
  });
  it("a plain window beside it is drawn as it was", () => {
    const two = (clauses: string) =>
      fall(400, 200, clauses).replace("  window id=w at", "  window id=v at (800,0) width 900\n  window id=w at");
    const drawn = (src: string) => nodesOf(src, "v").map(({ prim, paint }) => ({ prim, paint }));
    expect(across(two("frame 70"), "y", "v")).toEqual([-50, 50]);
    expect(drawn(two("frame 70"))).toEqual(drawn(two("")));
  });
  it("one that does not fit the new wall is refused once", () => {
    expect(codes(fall(400, 200, "reveal outside 300 frame 70"))).toEqual(["E_REVEAL_DEPTH"]);
    pasted(fall(400, 200, "reveal outside 300 frame 70"));
  });

  const swap = (oldT: number, newT: number, clauses: string) =>
    plan(`  room id=a at (0,0) size 5000x4000
  wall id=old exterior thickness ${oldT} status demolish { (0,0) (5000,0) }
  wall id=new exterior thickness ${newT} status new { (0,0) (5000,0) }
  window id=w at (2500,0) width 1200 wall new ${clauses}`);
  it("the new wall's thickness is the one a frame must fit", () => {
    expect(codes(swap(200, 400, "reveal outside 300 frame 70"))).toEqual([]);
    expect(codes(swap(400, 200, "reveal outside 300 frame 70"))).toEqual(["E_REVEAL_DEPTH"]);
  });
});

suite("the readers", () => {
  const SRC = top("reveal outside 100 frame 70");

  it("`fmt` prints both, last", () => {
    expect(format(top("frame 70 reveal outside 100 sill 600"))).toContain(
      "width 1200 sill 600 reveal outside 100 frame 70",
    );
  });

  it("Plan JSON carries them both ways, and refuses them on a cased opening", () => {
    const json = planToJson(SRC).json!;
    expect(json.openings[0]).toMatchObject({ reveal: { from: "outside", mm: 100 }, frame: 70 });
    const back = planFromJson(json);
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(back.source).toContain("reveal outside 100 frame 70");
    expect(across(back.source!)).toEqual([-242.5, -207.5]);
    const placed = plan(`  component unit() {
    room id=a at (0,0) size 4000x3000
    walls from rooms exterior 480 partition 100
    window id=x on a.top at center width 1200 reveal a 100 frame 70
  }
  place unit() as u at (1000,1000) mirror y`);
    const again = planFromJson(planToJson(placed).json!);
    expect(codes(again.source!)).toEqual([]);
    expect(fact(again.source!, "u.x")).toEqual(fact(placed, "u.x"));
    const cased = structuredClone(json) as typeof json;
    Object.assign(cased.openings[0]!, { kind: "opening", x: 2500, y: 0 });
    expect(
      planFromJson(cased)
        .diagnostics.map((d) => d.message)
        .join(),
    ).toContain("only a window, or a door other than a barn or a garage one, takes `reveal`");
    const bad = structuredClone(json) as typeof json;
    Object.assign(bad.openings[0]!, { reveal: { from: "outside 1 frame", mm: -4 } });
    expect(planFromJson(bad).diagnostics.filter((d) => d.severity === "error")).toHaveLength(2);
  });

  it("`diff` and `impact` say which clause changed, and nothing moved", () => {
    const other = top("reveal outside 150 frame 70");
    const d = diffPlans(SRC, other);
    expect(d.openings).toEqual([
      expect.objectContaining({
        id: "w",
        change: "changed",
        revealBefore: "reveal outside 100 frame 70",
        revealAfter: "reveal outside 150 frame 70",
      }),
    ]);
    expect(d.summary.join("\n")).toContain("reveal outside 100 frame 70 → reveal outside 150 frame 70");
    const row = impact(SRC, other).changed.find((c) => c.id === "w")!;
    expect(row).toMatchObject({ change: "changed" });
    const change = "frame in the wall: reveal outside 100 frame 70 → reveal outside 150 frame 70";
    expect(row.detail).toBe(change);
    const detail = (src: string) => impact(SRC, src).changed.find((c) => c.id === "w")!.detail;
    expect(detail(other.replace("width 1200", "width 1000"))).toBe(`width 1200 mm → 1000 mm; ${change}`);
    const from = (mm: number, src: string) => src.replace("at center", `at ${mm} from start`);
    const slid = impact(from(1500, SRC), from(1700, other)).changed.find((c) => c.id === "w")!;
    expect(slid.change).toBe("moved");
    expect(slid.detail).toMatch(/200 mm/);
    expect(slid.detail).toContain(change);
    expect(diffPlans(SRC, top("reveal  outside 50 + 50 frame 70")).openings).toEqual([]);
    expect(diffPlans(SRC, top("")).openings[0]).toMatchObject({ revealAfter: "none" });
  });

  it("`transform --scale` keeps them, as it keeps the wall's thickness", () => {
    const r = scaleSource(SRC, "2");
    if (!r.ok) throw new Error(r.error);
    const out = r.source;
    expect(out).toContain("reveal outside 100 frame 70");
    expect(out).toContain("10000x8000");
    const named = (word: string) =>
      plan(`  room id=a at (0,0) size 5000x4000
  wall id=${word} exterior thickness 400 { (0,0) (5000,0) }
  window id=v on ${word} at 2000 width 900 reveal outside 50 frame 70
  window id=w at (4000,0) width 900 wall ${word}`);
    for (const word of ["reveal", "frame"]) {
      const s = scaleSource(named(word), "2");
      if (!s.ok) throw new Error(s.error);
      expect(s.source).toContain(`on ${word} at 4000 width 900 reveal outside 50 frame 70`);
      expect(s.source).toContain(`at (8000,0) width 900 wall ${word}`);
    }
  });
});

suite("the step meter", () => {
  const many = (clauses: string) =>
    plan(
      `  room id=a at (0,0) size 90000x4000\n  walls from rooms exterior 480 partition 100\n${Array.from(
        { length: 40 },
        (_, i) => `  window id=w${i} on a.top at ${1000 + i * 2000} from start width 1000 ${clauses}`,
      ).join("\n")}`,
    );
  it("only a window that writes `reveal` pays for its sides", () => {
    const steps = (src: string) => evaluationSteps(resolveAll(parse(src).plan!));
    const none = steps(many(""));
    // `frame 70` costs the one step its number does, and nothing for a side.
    expect(steps(many("frame 70")) - none).toBeLessThanOrEqual(2 * 40);
    expect(steps(many("reveal outside 50")) - none).toBeGreaterThan(8 * 40);
  });
  it("a refused one pays for every room it looks at", () => {
    const rooms = (n: number) =>
      plan(
        `${Array.from({ length: n }, (_, i) => `  room id=r${i} at (${i * 4000},0) size 4000x4000`).join("\n")}
  walls from rooms exterior 480 partition 100
  window id=w on r0.top at center width 1000 reveal nope 50`,
      );
    const extra = (n: number) => {
      const plain = rooms(n).replace(" reveal nope 50", "");
      return evaluationSteps(resolveAll(parse(rooms(n)).plan!)) - evaluationSteps(resolveAll(parse(plain).plan!));
    };
    // Two lists of the storey's rooms, and four probes of each room: more than the lists alone.
    expect(extra(80) - extra(40)).toBeGreaterThanOrEqual(6 * 40);
  });
});
