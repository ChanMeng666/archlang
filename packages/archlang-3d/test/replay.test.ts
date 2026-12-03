/**
 * The replay (card A3), light half: the event table follows the authoring order (D3), the state is
 * a pure function of time, and the single-file HTML is offline and labelled. The heavy half (a
 * browser, key-frame pixels, the MP4) is `e2e/replay.e2e.ts` under `npm run check:3d`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import {
  adaptPlan,
  boxOfNodes,
  cameraStops,
  drawingFrame,
  frameCamera,
  buildMesh,
  corners,
  coverage,
  END_AZIMUTH,
  END_FOV,
  explodeLifts,
  fitEndCamera,
  settledLift,
  keyFrames,
  type Mesh3D,
  PHASE,
  projectBox,
  stateAt,
  storeysOf,
  timeline,
  viewMesh,
} from "../src/index.js";
import { cameraPosition } from "../src/replay/camera.js";
import { PREVIEW_LABEL, PREVIEW_LEAD, PREVIEW_LIMITS, replayHtml, replayPayload } from "../src/node.js";
import { EXAMPLE_FILES, EXAMPLES_LIST, WORLD } from "./corpus.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const meshOf = (name: string) => {
  const src = EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return { src, mesh: buildMesh(r.scene) };
};

const STAGES = ["brief", "rooms", "walls", "openings", "fixtures", "drafting"];

describe("replay timeline (D3)", () => {
  const all = EXAMPLES_LIST.map(([n]) => ({ n, ...meshOf(n) }));

  it("orders every corpus plan by stage, then D3's sub-order, then source order", () => {
    for (const { n, mesh } of all) {
      const ev = timeline(mesh);
      expect(ev.length, n).toBe(mesh.nodes.length);
      const nodeOf = new Map(mesh.nodes.map((x) => [x.key, x] as const));
      const stages = ev.map((e) => STAGES.indexOf(e.stage));
      expect(stages, `${n}: stages never go back`).toEqual([...stages].sort((a, b) => a - b));
      const kinds = ev.map((e) => nodeOf.get(e.key));
      const first = (p: (k: (typeof kinds)[number]) => boolean) => kinds.findIndex(p);
      const last = (p: (k: (typeof kinds)[number]) => boolean) => kinds.length - 1 - [...kinds].reverse().findIndex(p);
      const ext = (k: (typeof kinds)[number]) => k?.kind === "wall" && k.extras.category === "exterior";
      const inner = (k: (typeof kinds)[number]) => k?.kind === "wall" && k.extras.category !== "exterior";
      if (kinds.some(ext) && kinds.some(inner))
        expect(last(ext) < first(inner), `${n}: exterior walls first`).toBe(true);
      if (kinds.some((k) => k?.kind === "door") && kinds.some((k) => k?.kind === "window"))
        expect(last((k) => k?.kind === "door") < first((k) => k?.kind === "window"), `${n}: doors before windows`).toBe(
          true,
        );
    }
  });

  it("draws the lowest storey in phase 1, raises walls with their openings, then fixtures and furniture", () => {
    let upper = 0;
    for (const { n, mesh } of all) {
      const ev = timeline(mesh);
      const byKey = new Map(ev.map((e) => [e.key, e] as const));
      const lowest = Math.min(...mesh.nodes.map((x) => x.level));
      for (const nd of mesh.nodes) {
        const e = byKey.get(nd.key);
        if (!e || e.hidden) continue;
        // The core's drawing (page 1) is the lowest storey: only it is drawn top-down; an upper
        // storey appears no earlier than the rise (PR #330 review round 1).
        if (nd.level === lowest) expect(e.appear, `${n} ${nd.key}`).toBeLessThan(PHASE.drawn);
        else {
          upper++;
          expect(e.appear, `${n} ${nd.key}`).toBeGreaterThanOrEqual(PHASE.rise);
        }
        const within = (a: number, b: number) => e.riseFrom >= a - 1e-9 && e.riseTo <= b + 1e-9;
        // Flat from the start, laid out in phase 1: the slab, the floors and (card RM8.3) the site's
        // outdoor surfaces.
        if (nd.kind !== "slab" && nd.kind !== "floor" && nd.kind !== "outdoor")
          expect(within(PHASE.rise, PHASE.done), `${n} ${nd.key}`).toBe(true);
        if (storeysOf(mesh).length === 1) {
          if (nd.kind === "wall") expect(within(PHASE.rise, PHASE.wallsUp), `${n} ${nd.key}`).toBe(true);
          if (nd.kind === "furniture") expect(within(PHASE.wallsUp, PHASE.done), `${n} ${nd.key}`).toBe(true);
        }
        // Inside a storey, furniture rises after its storey's walls.
        if (nd.kind === "furniture")
          for (const w of mesh.nodes)
            if (w.kind === "wall" && w.level === nd.level)
              expect(e.riseFrom, `${n} ${nd.key} after ${w.key}`).toBeGreaterThanOrEqual(
                (byKey.get(w.key)?.riseTo ?? 0) - 1e-9,
              );
        if (nd.kind === "door" || nd.kind === "window") {
          const host = byKey.get(`L${nd.level}/wall:${String(nd.extras.host)}`);
          expect(host, `${n} ${nd.key} finds its host wall`).toBeDefined();
          expect([e.riseFrom, e.riseTo], `${n} ${nd.key} rises with its wall`).toEqual([host?.riseFrom, host?.riseTo]);
        }
      }
      // Storey by storey: every wall of a storey starts no earlier than every wall below it.
      const wallStarts = mesh.nodes
        .filter((x) => x.kind === "wall")
        .map((x) => [x.level, byKey.get(x.key)?.riseFrom ?? 0] as const);
      for (const [l, t] of wallStarts) {
        for (const [l2, t2] of wallStarts) if (l2 < l) expect(t, n).toBeGreaterThanOrEqual(t2);
      }
      expect(
        ev.filter((e) => mesh.nodes.find((x) => x.key === e.key)?.kind === "roof").every((e) => e.hidden),
        n,
      ).toBe(true);
    }
    expect(upper, "the multi-storey plans have upper-storey nodes").toBeGreaterThan(50);
  });

  it("is a pure function of t: the same t gives the same state, and t is clamped", () => {
    const ev = timeline(meshOf("laneway-house.arch").mesh);
    const snap = (t: number) => JSON.stringify({ ...stateAt(ev, t), nodes: [...stateAt(ev, t).nodes] });
    expect(snap(0.37)).toBe(snap(0.37));
    expect(snap(-1)).toBe(snap(0));
    expect(snap(2)).toBe(snap(1));
    expect(stateAt(ev, 0).svg).toBe(0);
    expect(stateAt(ev, PHASE.svgIn).svg).toBe(1);
    expect(stateAt(ev, PHASE.svgOut).svg).toBe(0);
    expect(stateAt(ev, 0.3).tilt).toBe(0);
    expect(stateAt(ev, 1).tilt).toBe(1);
    expect([...stateAt(ev, 1).nodes.values()].filter((s) => s.visible).every((s) => s.rise === 1)).toBe(true);
    // One storey: one camera stop, the dolly runs to the end, and nothing settles (card X2).
    for (const t of [0.5, 0.7, 0.9, 1]) expect(stateAt(ev, t).stop).toBe(0);
    for (const t of [0, 0.5, 0.97, 1]) expect(stateAt(ev, t).settle).toBe(0);
    expect(stateAt(ev, 0.96).dolly).toBeLessThan(1);
    expect(stateAt(ev, 1).dolly).toBe(1);
  });

  it("pins laneway-house's event table (a replay order change is a decision, not drift)", () => {
    const ev = timeline(meshOf("laneway-house.arch").mesh);
    const digest = createHash("sha256").update(JSON.stringify(ev)).digest("hex");
    expect(digest).toBe(LANEWAY_EVENTS_SHA256);
    expect(keyFrames(ev).map((k) => k.label)).toEqual([
      "stage:brief",
      "stage:rooms",
      "stage:walls",
      "stage:openings",
      "stage:fixtures",
      "drawing",
      "tilted",
      "end",
    ]);
  });
});

describe("a demolished wall's ghost is not construction (red-team round 1 of card A2b)", () => {
  const { src, mesh } = meshOf("remodel.arch");
  const r = adaptPlan(
    src
      .split("\n")
      .filter((l) => !l.includes("status demolish"))
      .join("\n"),
    { world: WORLD },
  );
  if (!r.ok) throw new Error(r.refusal.code);
  const without = buildMesh(r.scene);
  const ev = timeline(mesh);
  const ghosts = mesh.nodes.filter((n) => n.part === "demolish").map((n) => n.key);

  it("leaves every standing node's event as in the plan with the demolish lines deleted", () => {
    expect(ghosts.length).toBe(2);
    const standing = ev.filter((e) => !ghosts.includes(e.key));
    expect(standing).toEqual(timeline(without));
  });

  it("draws a ghost in phase 1 and raises it across the whole wall slot, unstaggered", () => {
    for (const e of ev.filter((x) => ghosts.includes(x.key))) {
      expect(e.appear).toBeLessThan(PHASE.drawn);
      expect([e.riseFrom, e.riseTo]).toEqual([PHASE.rise, PHASE.wallsUp]);
      expect(e.rank).toBeGreaterThanOrEqual(ev.length - ghosts.length);
    }
  });

  it("leaves the ghosts out of the end camera's fit", () => {
    // A demolished garden wall running 6 m past the house: the fit is the house's alone.
    const house = (extra: string) => `plan "g" { units mm grid 50
      wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=r at (0,0) size 8000x6000 label "R" ${extra} }`;
    const payload = (s: string) => {
      const a = adaptPlan(s, { world: WORLD });
      if (!a.ok) throw new Error(a.refusal.code);
      return replayPayload(buildMesh(a.scene), { svg: compile(s, { world: WORLD }).svg, title: "g" });
    };
    const a = payload(house("wall id=x partition thickness 100 status demolish { (8000,3000) (14000,3000) }"));
    const b = payload(house(""));
    expect(a.nodes.some((n) => n.part === "demolish")).toBe(true);
    const orbit = { elevation: 30, azimuth: END_AZIMUTH, fov: END_FOV, aspect: 16 / 9 };
    expect(cameraStops(a.nodes, a.events, orbit)).toEqual(cameraStops(b.nodes, b.events, orbit));
    // The viewer's clip box still holds the ghost.
    expect(boxOfNodes(a.nodes, { ghosts: true }).hi[0]).toBeGreaterThan(boxOfNodes(a.nodes).hi[0] + 5000);
  });
});

const MULTI = ["two-storey.arch", "townhouse.arch", "hillside-villa.arch", "garden-house.arch"];

describe("multi-storey views (D14: each storey on its own, and the storeys combined)", () => {
  for (const name of MULTI) {
    const { src, mesh } = meshOf(name);
    const levels = storeysOf(mesh);
    const isFlat = (k: string) => /\/(slab|floor):/.test(k);

    it(`${name}: the core's pages are the mesh's storeys, in the same order`, () => {
      expect(levels.length, name).toBeGreaterThan(1);
      expect(compile(src, { world: WORLD }).pages?.map((p) => p.level)).toEqual(levels);
    });

    it(`${name}: a storey view's event table holds that storey's nodes, all of them`, () => {
      levels.forEach((level, i) => {
        const ev = timeline(viewMesh(mesh, i + 1));
        expect(ev.map((e) => e.key).sort(), `${name} storey ${i + 1}`).toEqual(
          mesh.nodes
            .filter((x) => x.level === level)
            .map((x) => x.key)
            .sort(),
        );
        // Its footprints are what phase 1 draws, under its own page of the drawing.
        for (const e of ev) if (!e.hidden) expect(e.appear, e.key).toBeLessThan(PHASE.drawn);
        expect(ev.every((e) => e.storey === undefined)).toBe(true);
      });
      expect(() => viewMesh(mesh, levels.length + 1)).toThrow(RangeError);
    });

    it(`${name}: combined, storey k+1 starts only after every node of storey k is fully up`, () => {
      const ev = timeline(viewMesh(mesh, "all"));
      const levelOf = new Map(mesh.nodes.map((x) => [x.key, x.level] as const));
      for (let k = 0; k + 1 < levels.length; k++) {
        const below = ev.filter((e) => !e.hidden && levelOf.get(e.key) === levels[k]);
        const above = ev.filter((e) => !e.hidden && levelOf.get(e.key) === levels[k + 1]);
        const up = Math.max(...below.map((e) => e.riseTo));
        const start = Math.min(...above.map((e) => Math.min(e.appear, e.riseFrom)));
        expect(start, `${name}: storey ${k + 2} after storey ${k + 1}`).toBeGreaterThanOrEqual(up);
        // A lead-in separates them, in which the camera pulls back to frame storeys 1…k+2.
        expect(start - up, name).toBeGreaterThan(0.02);
        expect(stateAt(ev, up).stop).toBe(k);
        expect(stateAt(ev, start).stop).toBe(k + 1);
        // An upper storey's flat footprint is not visible before its storey starts.
        for (const t of [0.2, PHASE.svgIn, start - 1e-6]) {
          const st = stateAt(ev, t);
          for (const e of above) expect(st.nodes.get(e.key)?.visible, `${name} ${e.key} at ${t}`).toBe(false);
        }
        const flats = above.filter((e) => isFlat(e.key));
        expect(flats.length).toBeGreaterThan(0);
        expect(flats.every((e) => stateAt(ev, start).nodes.get(e.key)?.visible)).toBe(true);
      }
      // The camera stops: storey 1 is framed when it is fully up; the last stop is the whole building.
      const end0 = Math.max(...ev.filter((e) => !e.hidden && e.storey === 0).map((e) => e.riseTo));
      expect(stateAt(ev, end0).stop).toBe(0);
      expect(stateAt(ev, end0).dolly).toBe(1);
      // The last stop is the exploded building, once everything is up; then the settle (card X2)
      // runs the camera on to the assembled building's framing, `cameraStops`'s last fit.
      const up = Math.max(...ev.filter((e) => !e.hidden).map((e) => e.riseTo));
      expect(up).toBeLessThanOrEqual(PHASE.done);
      expect(stateAt(ev, up).stop).toBe(levels.length - 1);
      expect(stateAt(ev, PHASE.done).stop).toBe(levels.length - 1);
      expect(stateAt(ev, 1).stop).toBe(levels.length);
    });

    it(`${name}: combined, the storeys settle to their real heights by the end (card X2)`, () => {
      const ev = timeline(mesh);
      // The whole rise, every key frame but the end included, is exploded: the settle is 0.
      for (const k of keyFrames(ev))
        if (k.label !== "end") expect(stateAt(ev, k.t).settle, `${name} ${k.label}`).toBe(0);
      expect(stateAt(ev, PHASE.done).settle).toBe(0);
      const mid = stateAt(ev, (PHASE.done + 1) / 2).settle;
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(1);
      expect(stateAt(ev, 1).settle).toBe(1);
      // At the end every node stands where the mesh puts it: the assembled building, not exploded.
      const svg = compile(src, { world: WORLD }).svg;
      const p = replayPayload(mesh, { title: name, svg });
      expect(
        p.nodes.some((n) => (n.lift ?? 0) > 0),
        name,
      ).toBe(true);
      for (const n of p.nodes) expect(settledLift(n.lift, stateAt(ev, 1).settle), n.key).toBe(0);
      const assembled = boxOfNodes(p.nodes.map(({ lift: _lift, ...n }) => n));
      expect(boxOfNodes(p.nodes, { settle: 1 })).toEqual(assembled);
      expect(boxOfNodes(p.nodes, { settle: 0 })).toEqual(boxOfNodes(p.nodes));
      // The upper storeys stand on the ones below: the exploded box is taller by the top lift.
      const top = (levels.length - 1) * 3000;
      expect(boxOfNodes(p.nodes).hi[1] - assembled.hi[1]).toBeCloseTo(top, 6);
      // And the camera the end frame is drawn from is the assembled building's fit.
      const orbit = { elevation: p.elevation, azimuth: END_AZIMUTH, fov: END_FOV, aspect: 16 / 9 };
      const fits = cameraStops(p.nodes, p.events, orbit);
      expect(fits.length).toBe(levels.length + 1);
      expect(fits[levels.length]).toEqual(fitEndCamera(assembled, orbit));
    });

    it(`${name}: combined key frames sample each upper storey's start and each camera stop`, () => {
      const ev = timeline(mesh);
      const labels = keyFrames(ev).map((k) => k.label);
      for (let n = 1; n <= levels.length; n++) {
        expect(labels, name).toContain(`stop:${n}`);
        if (n >= 2) expect(labels, name).toContain(`storey:${n}`);
      }
      expect(labels).not.toContain("storey:1");
      const ts = keyFrames(ev).map((k) => k.t);
      expect(ts).toEqual([...ts].sort((a, b) => a - b));
      // A storey view keeps the one-storey list.
      expect(keyFrames(timeline(viewMesh(mesh, 1))).some((k) => /^(stop|storey):/.test(k.label))).toBe(false);
    });

    it(`${name}: combined, the storeys are exploded by a gap; a storey view is not`, () => {
      const svg = compile(src, { world: WORLD }).svg;
      const lifts = explodeLifts(mesh);
      expect(levels.map((l) => lifts.get(l))).toEqual(levels.map((_, i) => i * 3000));
      const one = replayPayload(viewMesh(mesh, 2), { title: name, svg });
      expect(one.nodes.every((x) => x.lift === undefined)).toBe(true);
      expect(one.elevation).toBe(45);
      expect(replayPayload(mesh, { title: name, svg }).elevation).toBe(45);
    });
  }

  it("a one-storey plan's combined replay is byte for byte its storey-1 replay", async () => {
    let count = 0;
    for (const [name, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const mesh = buildMesh(r.scene);
      if (storeysOf(mesh).length !== 1) continue;
      const svg = compile(src, { world: WORLD }).svg;
      expect(JSON.stringify(replayPayload(viewMesh(mesh, 1), { title: name, svg })), name).toBe(
        JSON.stringify(replayPayload(viewMesh(mesh, "all"), { title: name, svg })),
      );
      count++;
    }
    expect(count).toBeGreaterThan(20);
    const { src, mesh } = meshOf("laneway-house.arch");
    const svg = compile(src, { world: WORLD }).svg;
    expect(await replayHtml(viewMesh(mesh, 1), { title: "L", svg })).toBe(
      await replayHtml(viewMesh(mesh, "all"), { title: "L", svg }),
    );
  }, 60_000);
});

describe("the end frame fills the canvas (look notes round 1)", () => {
  const ASPECT = 16 / 9;
  const viewsOf = (mesh: Mesh3D) => ["all" as const, ...storeysOf(mesh).map((_, i) => i + 1)];

  it("the projection is three.js's own (the camera conventions match the viewer's)", () => {
    const { src, mesh } = meshOf("townhouse.arch");
    const p = replayPayload(mesh, { title: "t", svg: compile(src, { world: WORLD }).svg });
    const box = boxOfNodes(p.nodes);
    const orbit = { elevation: p.elevation, azimuth: END_AZIMUTH, fov: END_FOV, aspect: ASPECT };
    const end = fitEndCamera(box, orbit);
    const cam = new PerspectiveCamera(END_FOV, ASPECT, 10, 1e9);
    cam.up.set(0, 1, 0);
    cam.position.set(...cameraPosition(end.target, end.dist, orbit));
    cam.lookAt(new Vector3(...end.target));
    cam.updateMatrixWorld();
    const xs: number[] = [];
    const ys: number[] = [];
    for (const c of corners(box)) {
      const v = new Vector3(...c).project(cam);
      xs.push(v.x);
      ys.push(v.y);
    }
    const ours = projectBox(box, end, orbit);
    expect(Math.min(...xs)).toBeCloseTo(ours.x[0], 6);
    expect(Math.max(...xs)).toBeCloseTo(ours.x[1], 6);
    expect(Math.min(...ys)).toBeCloseTo(ours.y[0], 6);
    expect(Math.max(...ys)).toBeCloseTo(ours.y[1], 6);
  });

  it("combined: at every camera stop and at the end, what shows is unclipped and fills >= 80 % (red-team round 1)", () => {
    // The viewer's own per-frame camera (`frameCamera`), applied at the stop times.
    for (const name of MULTI) {
      const { src, mesh } = meshOf(name);
      const p = replayPayload(mesh, { title: name, svg: compile(src, { world: WORLD }).svg });
      const orbit = { elevation: p.elevation, azimuth: END_AZIMUTH, fov: END_FOV, aspect: ASPECT };
      const fits = cameraStops(p.nodes, p.events, orbit);
      const frame = { ...drawingFrame(p.viewBox, ASPECT), elevation: p.elevation };
      const stops = keyFrames(p.events).filter((k) => k.label.startsWith("stop:") || k.label === "end");
      expect(stops.length, name).toBe(storeysOf(mesh).length + 1);
      for (const { label, t } of stops) {
        const s = stateAt(p.events, t);
        expect(s.tilt, `${name} ${label}: the end orbit is reached`).toBe(1);
        const cam = frameCamera(s, fits, frame);
        const o = { elevation: cam.elevation, azimuth: cam.azimuth, fov: cam.fov, aspect: ASPECT };
        // Where the nodes stand at t: exploded at every stop, settled at the end (card X2).
        const box = boxOfNodes(
          p.nodes.filter((n) => s.nodes.get(n.key)?.visible),
          { settle: s.settle },
        );
        const pr = projectBox(box, cam, o);
        for (const x of [...pr.x, ...pr.y]) expect(Math.abs(x), `${name} ${label}`).toBeLessThanOrEqual(0.95);
        expect(coverage(box, cam, o), `${name} ${label}`).toBeGreaterThanOrEqual(0.8);
      }
    }
  });

  it("fills >= 80 % of the binding dimension, unclipped, for every corpus plan and every view", () => {
    let views = 0;
    for (const [name, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const mesh = buildMesh(r.scene);
      const svg = compile(src, { world: WORLD }).svg;
      for (const v of viewsOf(mesh)) {
        const p = replayPayload(viewMesh(mesh, v), { title: name, svg });
        // The end frame's building: the storeys settled (card X2; one storey has no lifts).
        const box = boxOfNodes(p.nodes, { settle: 1 });
        const orbit = { elevation: p.elevation, azimuth: END_AZIMUTH, fov: END_FOV, aspect: ASPECT };
        const end = fitEndCamera(box, orbit);
        const pr = projectBox(box, end, orbit);
        expect(coverage(box, end, orbit), `${name} ${v}`).toBeGreaterThanOrEqual(0.8);
        for (const x of [...pr.x, ...pr.y]) expect(Math.abs(x), `${name} ${v}`).toBeLessThanOrEqual(0.95);
        views++;
      }
    }
    expect(views).toBeGreaterThan(34);
  });
});

describe("replay HTML", () => {
  it("is one offline file: inline script and payload, three.js's MIT notice, the preview label, no network", async () => {
    const { src, mesh } = meshOf("laneway-house.arch");
    const html = await replayHtml(mesh, { title: "Laneway House", svg: compile(src, { world: WORLD }).svg });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    // The notice names the three.js the manifest pins (`html.ts` reads the installed one's version).
    const pinned = (
      JSON.parse(readFileSync(join(HERE, "../package.json"), "utf8")) as { dependencies: { three: string } }
    ).dependencies.three;
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    expect(html).toContain(`three.js ${pinned}\n`);
    expect(html).toMatch(/MIT License/);
    expect(html).toContain(PREVIEW_LABEL);
    expect(html).toContain(PREVIEW_LIMITS);
    expect(PREVIEW_LABEL.startsWith(PREVIEW_LEAD)).toBe(true);
    expect(html).toContain('id="archlang-replay-payload"');
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    // Nothing is LOADED from a network (namespaces and references in strings are not loads).
    expect(html).not.toMatch(
      /(src|href)=["']https?:|url\(\s*["']?https?:|fetch\(\s*["']https?:|import\(\s*["']https?:/i,
    );
    expect(html.length).toBeLessThan(3_000_000);
  }, 60_000);

  // Card RM8.10: the package's own warning, written in the file under the replay (RM-D32 a: shown,
  // never patched). "a T of two heights" is the fixture of test/wall-lines.test.ts.
  const T_OF_TWO_HEIGHTS = `plan "TH" {\n  units mm\n  height 3000\n  wall id=s partition thickness 150 height 2000 { (3000,0) (3000,3000) }\n  wall id=t partition thickness 150 { (0,3000) (6000,3000) }\n}\n`;
  const payloadOf = (html: string): string => {
    const open = '<script type="application/json" id="archlang-replay-payload">';
    const start = html.indexOf(open) + open.length;
    return html.slice(start, html.indexOf("</script>", start));
  };

  it("a mixed-height joint's warning is in the file, with the warning's own words and code; the payload is untouched", async () => {
    const r = adaptPlan(T_OF_TWO_HEIGHTS);
    if (!r.ok) throw new Error(r.refusal.code);
    const joint = r.warnings.filter((w) => w.code === "W3D_MIXED_HEIGHT_JOINT");
    expect(joint).toHaveLength(1);
    const mesh = buildMesh(r.scene);
    const svg = compile(T_OF_TWO_HEIGHTS).svg;
    const bare = await replayHtml(mesh, { title: "TH", svg });
    const html = await replayHtml(mesh, {
      title: "TH",
      svg,
      notices: joint.map((w) => ({ code: w.code, message: w.message })),
    });
    const message = (joint[0] as { message: string }).message;
    expect(message).toContain("Wall s (2000 mm high)");
    // The message is the warning's, HTML-escaped only; none of the markup around it is the payload's.
    expect(html).toContain(`<p><code>W3D_MIXED_HEIGHT_JOINT</code> ${message.replace(/&/g, "&amp;")}</p>`);
    expect(bare).not.toContain("W3D_MIXED_HEIGHT_JOINT");
    expect(payloadOf(html)).not.toBe("");
    expect(payloadOf(html), "frames, events and nodes are the same with or without the notice").toBe(payloadOf(bare));
  }, 60_000);

  it("no published example raises any W3D_* warning, and a replay with no notices is byte for byte the bare one", async () => {
    // Every examples/**/*.arch, subfolders too. A component library under lib/ may not stand alone
    // (refused); a top-level example never is, and the count of plans checked has a floor, so a run
    // where every plan is refused fails instead of passing on nothing.
    let checked = 0;
    const refused: string[] = [];
    // A known defect, each with its card, closed both ways (it must still warn): the showcase set's
    // library pavilion (card SR2), whose round reading room and the arc-edged rooms against it
    // overlap in 3D, card SR8.1 (finding SR7.27). The set publishes it in 2D only until then.
    // Each entry is the exact list of codes the plan raises today (card SR2b: four floor overlaps of
    // 4250 mm², the round reading room r_read against r_carrels and r_hall below, the round gallery
    // r_gallery against r_quiet and r_upper above), so
    // a new W3D code, a lost one or a plan the adapter now refuses fails here, and `seen` keeps every
    // entry a plan that was checked.
    const KNOWN: Record<string, { codes: string[]; card: string }> = {
      "showcase/library-pavilion.arch": {
        codes: ["W3D_FLOOR_OVERLAP", "W3D_FLOOR_OVERLAP", "W3D_FLOOR_OVERLAP", "W3D_FLOOR_OVERLAP"],
        card: "SR8.1",
      },
    };
    const seen = new Set<string>();
    for (const [name, src] of Object.entries(EXAMPLE_FILES)) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) {
        refused.push(name);
        continue;
      }
      checked++;
      const known = KNOWN[name];
      if (known) {
        seen.add(name);
        expect(
          r.warnings.map((w) => w.code),
          `${name}: changed? fixed by ${known.card}: remove it from KNOWN; otherwise explain the new list`,
        ).toEqual(known.codes);
        continue;
      }
      expect(
        r.warnings.map((w) => w.code),
        name,
      ).toEqual([]);
    }
    // Closed the other way: every KNOWN plan was adapted and checked (none refused, none gone).
    expect([...seen].sort(), "KNOWN plans that were not checked (refused or gone)").toEqual(Object.keys(KNOWN).sort());
    expect(
      refused.filter((n) => !n.includes("/")),
      "top-level examples refused",
    ).toEqual([]);
    expect(checked).toBeGreaterThanOrEqual(38);
    const { src, mesh } = meshOf("laneway-house.arch");
    const svg = compile(src, { world: WORLD }).svg;
    expect(await replayHtml(mesh, { title: "L", svg, notices: [] })).toBe(await replayHtml(mesh, { title: "L", svg }));
  }, 60_000);

  it("the viewer's own code reads no clock and no random source (three.js's object UUIDs never reach a frame)", () => {
    const viewer = readFileSync(join(HERE, "../src/replay/viewer.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(viewer).not.toMatch(/Date\.now|new Date|Math\.random|performance\.now/);
    const timelineSrc = readFileSync(join(HERE, "../src/replay/timeline.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(timelineSrc).not.toMatch(/Date\.now|new Date|Math\.random|performance\.now|requestAnimationFrame/);
  });
});

/**
 * laneway-house's event table, SHA-256 of its JSON.
 *
 * Moved by product-roadmap card RM8.6 (was 38384e98…): its doors and windows gain their trim, 20
 * nodes (each door's `lining` and `casing`, each window's `reveal`, `sill` and `board`), each with an
 * event that rises with its host wall, as the opening does; the ranks after them shift. With those
 * 20 nodes taken out of the Mesh3D, the table hashes to 38384e98… exactly: no other event moved.
 *
 * Moved by RM9.6 CV13 split (PR #996, ruling RM-D73): the example source was edited, laneway-house gains
 * two chairs at its table (`chair_13`, `chair_14`) (was d3e3b2ac…): the two chairs' nodes rise with the fixtures, and the
 * ranks after them shift; the dining table is named `t_dining` (was `table_6`). With the two nodes
 * (and the chair's two ledger rows) taken out of the Mesh3D and the table's id put back, the event
 * table hashes to d3e3b2ac… exactly.
 *
 * Moved by RM9.6 CV11-examples (was d8ebcd57…): the example source was edited so the stove has a
 * worktop abutting each side; the new counter's node (`counter_15`) rises with the fixtures and the
 * ranks after it shift. The base source reproduces d8ebcd57… exactly on this tree.
 */
const LANEWAY_EVENTS_SHA256 = "8ecf8641b02951f049d3452afd5201fc6e7196d98b4e6d085a0a0308c5a72e55";
