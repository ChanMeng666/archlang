/**
 * Overlapping site surfaces in the viewer's depth buffer (card RM9.419, #2064). The upper surface
 * stands 0.5 mm above the lower one, so what decides whether it covers it is the near plane. This is
 * worked out from the camera at sample points, for an ideal 24-bit depth buffer: a software renderer
 * can draw a clean picture where a graphics card does not. It covers two sites up to 60 m across and
 * leaves out the polygon offset and the rasteriser's own rounding, so it says nothing of a larger site.
 * That the viewer draws from these near planes is `viewer-camera.test.ts`'s.
 */
import { compile } from "@chanmeng666/archlang";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  boxOfNodes,
  buildMesh,
  cameraStops,
  distanceLimits,
  END_AZIMUTH,
  END_FOV,
  type Vec3,
  viewMesh,
  walkBuilding,
} from "../src/index.js";
import { replayPayload } from "../src/node.js";
import { cameraPosition } from "../src/replay/camera.js";
import { nearPlane, WALK_NEAR } from "../src/replay/mount.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";

const ASPECT = 16 / 9;
/** Two depths this many steps apart keep their order: each is rounded once and interpolated once. */
const STEPS = 2;
/** The formula before the card. */
const nearBefore = (dist: number, r: number): number => Math.max(10, dist - r);

/** The plan of #2064. */
const ROAD = `plan "Road across a plot" {
  units mm
  level 1 "Ground floor" height 2600 {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=r at (0,0) size 10000x8000 label "House" uses living
    door id=front on shell at 1500 width 1000
    outdoor soil id=parcel polygon (-15000,18000) (45000,8000) (45000,14000) (-15000,24000) label "Road parcel"
    outdoor driveway id=road polygon (-15000,14000) (45000,9000) (45000,13000) (-15000,19000) label "Asphalt"
  }
}`;

function sceneOf(source: string, upperId: string) {
  const plan = adaptPlan(source, { world: WORLD });
  if (!plan.ok) throw new Error(plan.refusal.message);
  const mesh = buildMesh(plan.scene);
  const p = replayPayload(viewMesh(mesh, "all"), { title: "t", svg: compile(source, { world: WORLD }).svg });
  const lift = mesh.assumptions.find((r) => r.rule === "outdoor-overlap-lift" && r.id === upperId)?.value as number;
  const fits = cameraStops(p.nodes, p.events, {
    elevation: p.elevation,
    azimuth: END_AZIMUTH,
    fov: END_FOV,
    aspect: ASPECT,
  });
  const box = boxOfNodes(p.nodes, { ghosts: true });
  const lo = new Vector3(...box.lo);
  const hi = new Vector3(...box.hi);
  const mid = lo.clone().add(hi).multiplyScalar(0.5);
  const span = hi.distanceTo(lo);
  // The clip radius as the viewer works it out (`endRadius` and `reachFrom` in `mount.ts`).
  const [vx, vy, vw, vh] = p.viewBox;
  const endRadius =
    span * 0.75 +
    Math.max(...fits.map((f) => mid.distanceTo(new Vector3(...f.target)))) +
    Math.hypot(mid.x - (vx + vw / 2), mid.z - (vy + vh / 2));
  const reach = (target: Vec3) => Math.max(endRadius, mid.distanceTo(new Vector3(...target)) + span / 2);
  return { plan: plan.scene, p, lift, reach, limits: distanceLimits(fits, END_FOV) };
}

/** How many 24-bit depth steps part the upper surface at `point` from the lower one behind it. */
function stepsApart(cam: PerspectiveCamera, point: Vector3, lift: number): number {
  const eye = cam.position;
  const height = eye.y - point.y;
  const behind = point
    .clone()
    .sub(eye)
    .multiplyScalar((height + lift) / height)
    .add(eye);
  return ((behind.project(cam).z - point.clone().project(cam).z) / 2) * 2 ** 24;
}

/** The fewest steps over sampled orbits round each point, 10 % apart from the nearest distance to the furthest. */
function fewest(s: ReturnType<typeof sceneOf>, points: Vec3[], near: typeof nearPlane): number {
  let least = Infinity;
  for (const target of points)
    for (let dist = s.limits.min; dist <= s.limits.max; dist *= 1.1)
      for (const elevation of [5, 20, 45, 89])
        for (let azimuth = 0; azimuth < 360; azimuth += 45) {
          const r = s.reach(target);
          const cam = new PerspectiveCamera(END_FOV, ASPECT, near(dist, r), dist + r);
          cam.position.set(...cameraPosition(target, dist, { elevation, azimuth }));
          cam.lookAt(new Vector3(...target));
          cam.updateMatrixWorld();
          for (const q of points) {
            const at = new Vector3(...q).project(cam);
            if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1 || Math.abs(at.z) > 1) continue;
            least = Math.min(least, stepsApart(cam, new Vector3(...q), s.lift));
          }
        }
  return least;
}

const RIVERSIDE = sceneOf(EXAMPLE_FILES["showcase/riverside-house.arch"] as string, "g_jetty");
const on = (lift: number, points: [x: number, z: number][]): Vec3[] => points.map(([x, z]) => [x, lift, z]);
/** Where the jetty lies over the river. */
const JETTY = on(RIVERSIDE.lift, [
  [0, 15750],
  [2400, 15750],
  [1200, 16850],
  [0, 17950],
  [2400, 17950],
]);
const PLOT = sceneOf(ROAD, "road");
/** Along the road, over its parcel. */
const ASPHALT = on(PLOT.lift, [
  [-14000, 18600],
  [0, 16000],
  [15000, 14000],
  [30000, 12000],
  [44000, 10000],
]);

describe("overlapping outdoor surfaces keep their order in depth", () => {
  it.each([
    ["the jetty over the river", RIVERSIDE, JETTY],
    ["the road over its parcel", PLOT, ASPHALT],
  ] as const)("%s, at every distance of the free camera", (_, scene, points) => {
    expect(scene.lift).toBe(0.5);
    expect(fewest(scene, [...points], nearPlane)).toBeGreaterThan(STEPS);
    // The check sees the defect: before, the two surfaces fell within one step.
    expect(fewest(scene, [...points], nearBefore)).toBeLessThan(1);
  });

  it("the jetty over the river, from every place the walk stops at", () => {
    const stops = walkBuilding(RIVERSIDE.plan.levels).flatMap((f) => f.stops);
    expect(stops.length).toBeGreaterThan(10);
    for (const { pose } of stops)
      for (const q of JETTY) {
        const cam = new PerspectiveCamera(65, ASPECT, WALK_NEAR, 1e6);
        cam.position.set(...pose.position);
        cam.lookAt(new Vector3(...q));
        cam.updateMatrixWorld();
        expect(stepsApart(cam, new Vector3(...q), RIVERSIDE.lift)).toBeGreaterThan(STEPS);
      }
  });

  it("leaves out only a wall that stands within a narrow band before the eye", () => {
    // A wall is drawn from its front faces alone, so one whose near face the plane clips is not drawn
    // at all. The band where that happens is the near plane's own depth: widest just inside the
    // scene's edge, narrowest at the closest zoom.
    for (const [{ plan, reach, limits }, closest, widest] of [
      [RIVERSIDE, 140, 650],
      [PLOT, 210, 1100],
    ] as const) {
      const corners = plan.levels.flatMap((l) => l.footprint.flat());
      expect(corners.length).toBeGreaterThan(3);
      for (const [x, y] of corners) {
        const target: Vec3 = [x / 1000, 1500, y / 1000];
        const r = reach(target);
        expect(nearPlane(limits.min, r)).toBeLessThan(closest);
        expect(nearPlane(r, r)).toBeLessThan(widest);
      }
    }
  });

  it("leaves a camera outside the scene as it was", () => {
    for (const [dist, r] of [
      [54000, 31587],
      [2000, 1000],
      [1e6, 5e4],
    ] as const)
      expect(nearPlane(dist, r)).toBe(nearBefore(dist, r));
  });
});
