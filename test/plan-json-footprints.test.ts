/**
 * RM9.12: Plan JSON lists each storey's stairs, lift shafts, escalators (`verticals`) and floor
 * voids (`voids`), each with the floor it takes as rings of plan coordinates.
 *
 * What is held here:
 *  - the rows are the facts `describe()` already states (ids, kinds, `dir`, the pieces of a turning
 *    stair, a `polygon` void's ring), over every example and on purpose-built plans;
 *  - a footprint is the shape, never its bounding box (a turning stair, an L-shaped void);
 *  - a `place` frame carries it: under all eight frames a footprint equals the floor ring of a room
 *    written on the same rectangle or ring in the same component, which the frame carries by the
 *    room's own path;
 *  - every storey of a shaft lists it under one id;
 *  - the keys are output-only and absent where there is nothing to list, and nothing else in any
 *    example's document moves ({@link STRIPPED}, one row per example, taken on `main` with this
 *    file's digest).
 *
 * The examples are read through a world that holds `examples/` (`EXAMPLES_WORLD`), as the CLI reads
 * them from disk: without one `imports.arch` and `museum-wings.arch` do not resolve and would be
 * compared as nothing at all.
 */
import { describe as suite, expect, it } from "vitest";
import { describe, makeVirtualWorld, type SceneSummary } from "../src/index.js";
import type { World } from "../src/world.js";
import { PLAN_JSON_SCHEMA, planJsonToArch, planToJson, type PlanJson, type PointJson } from "../src/plan-json.js";
import { VERTICAL_KINDS } from "../src/vertical.js";
import { droppedNotes } from "../src/cli/serialize.js";
import { exampleNames } from "./helpers/corpus.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";
import { sha256 } from "./helpers/digest.js";
import { flattened } from "./helpers/plan-json-flat.js";

type Box = { x: number; y: number; w: number; h: number };
type Ring = PointJson[];

/** A ring's bounding box. */
const boxOf = (r: Ring): Box => {
  const xs = r.map((p) => p.x);
  const ys = r.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
/** Shoelace area, unsigned. */
const areaOf = (r: Ring): number =>
  Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0)) / 2;
/** Even-odd containment, for a point off every edge. */
const holds = (r: Ring, p: PointJson): boolean => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!;
    const b = r[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
/** A ring as a set of corners: what a frame preserves whichever corner it lists first. */
const corners = (r: Ring): string[] => r.map((p) => `${p.x},${p.y}`).sort();
/** A ring's vertices in order, turned to start at its least corner and to run one way round, so
 *  two listings of one polygon compare equal and two different polygons on the same corners do not. */
const cycle = (r: Ring): string => {
  const keys = r.map((p) => `${p.x},${p.y}`);
  const from = (seq: string[]): string => {
    const i = seq.indexOf([...seq].sort()[0]!);
    return [...seq.slice(i), ...seq.slice(0, i)].join(" ");
  };
  const fwd = from(keys);
  const back = from([...keys].reverse());
  return fwd < back ? fwd : back;
};

const json = (src: string, world?: World): PlanJson => {
  const r = planToJson(src, world ? { world } : {});
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.json!;
};

const read = <T>(of: (src: string) => T): ((src: string) => T) => {
  const seen = new Map<string, T>();
  return (src) => {
    if (!seen.has(src)) seen.set(src, of(src));
    return seen.get(src)!;
  };
};
/** An example's documents and its summary, each read once: three laws below walk every example. Nothing changes them. */
const exampleJson = read((src) => planToJson(src, { world: EXAMPLES_WORLD }));
const exampleFacts = read((src) => describe(src, { world: EXAMPLES_WORLD }));

/** One storey's document beside the summary of the same storey. */
function storeys(src: string, world?: World): { doc: PlanJson; facts: Pick<SceneSummary, "verticals" | "voids"> }[] {
  const opts = world ? { world } : {};
  const example = world === EXAMPLES_WORLD;
  const r = example ? exampleJson(src) : planToJson(src, opts);
  const s = example ? exampleFacts(src) : describe(src, opts);
  // Never an empty comparison: a source that does not project is a failure of the caller's fixture.
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  if (!r.json) return [];
  if (!r.pages) return [{ doc: r.json, facts: s }];
  return r.pages.map((p, i) => ({ doc: p.json, facts: s.levels![i]! }));
}

/** The rows of `doc` against `describe()`'s of the same storey. */
function expectAgrees(doc: PlanJson, facts: Pick<SceneSummary, "verticals" | "voids">): number {
  expect((doc.verticals ?? []).map((v) => [v.kind, v.id, v.dir])).toEqual(
    (facts.verticals ?? []).map((v) => [v.kind, v.id, v.dir]),
  );
  (doc.verticals ?? []).forEach((row, i) => {
    const f = facts.verticals![i]!;
    // A turning stair: flight, landing, flight, … in climbing order. Any other run: its one box.
    const pieces = f.flights
      ? f.flights.flatMap((fl, k) => (f.landings![k] ? [fl.bbox, f.landings![k]!.bbox] : [fl.bbox]))
      : [f.bbox];
    expect(row.footprint.map(boxOf)).toEqual(pieces);
    for (const ring of row.footprint) expect(areaOf(ring)).toBe(boxOf(ring).w * boxOf(ring).h);
  });
  expect((doc.voids ?? []).map((v) => v.id)).toEqual((facts.voids ?? []).map((v) => v.id));
  (doc.voids ?? []).forEach((row, i) => {
    const f = facts.voids![i]!;
    expect(row.footprint).toHaveLength(1);
    if (f.polygon) expect(row.footprint[0]).toEqual(f.polygon);
    else {
      expect(boxOf(row.footprint[0]!)).toEqual({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
      expect(areaOf(row.footprint[0]!)).toBe(f.size.w * f.size.h);
    }
  });
  return (doc.verticals?.length ?? 0) + (doc.voids?.length ?? 0);
}

const EXAMPLES = exampleNames().map((n) => ({ name: n, src: EXAMPLE_FILES[n]! }));

/** One example's documents (`json`, then each of `pages`) with `verticals` and `voids` taken out:
 *  how many there are, and their SHA-256. */
function stripped(src: string): [docs: number, sha: string] {
  // Also less what a `place` adds (RM3.1, coordinator decision B): `components`, `instances` and the
  // `instance` mark on a flattened row. The digests below were taken before those keys.
  const strip = (d: PlanJson): PlanJson => {
    const { verticals: _v, voids: _o, ...rest } = flattened(d);
    return rest as PlanJson;
  };
  const r = exampleJson(src);
  const docs = r.json ? [r.json, ...(r.pages ?? []).map((p) => p.json)] : [];
  return [docs.length, sha256(JSON.stringify(docs.map(strip)))];
}

/**
 * What the card must not move, one row per example so a moved row names its plan: the count of
 * documents and {@link stripped}'s digest. Taken on `main` (8fc0d42c4), where no document has either
 * key, with the same function over the same world.
 */
const STRIPPED: readonly (readonly [name: string, docs: number, sha: string])[] = [
  ["accessible.arch", 1, "2743e6d1cdf329b35448d3220e50181f918b78205b33d56507c60827be61b2f0"],
  ["aquarium.arch", 1, "44221411e6599edfdef21cb3159806ea91b741398ab1fefeb860e8c65a421f91"],
  ["attached.arch", 1, "1553731ca66ab7cc1eee27f61a1e48be408c5edc65d231e89b121c52332dd00b"],
  ["bungalow.arch", 1, "43d6b6cdb5905000eb26029e42ba7ecd911554deecf3c6e847c7d6206cd75fce"],
  ["classroom-block.arch", 1, "eb6fab36dd77abdbe53fe762d2e48b67c483cddf899b2c7760b902055e531f9c"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 3ec412f7)
  ["clinic.arch", 1, "77840d9705a5ba8642fb714e954f8ba8e168dac98bedd4fbcb3fc5821328fbb1"],
  ["corner-cafe.arch", 1, "d7a7ad5f91f47e1a78c1124b220f0af2501b463cdfa01e52b707bccffe44cb9d"],
  // RM9.347: courtyard-family bedroom window moved along the wall (was 8c99b8c7).
  ["courtyard-family.arch", 1, "796c689859977cde4158ade8d1ecda696a17a6eac62480c169e312d19d90bf8e"], // RM9.613: a door onto a walled-in court is no entrance (was 7cac40ba)
  ["courtyard-house.arch", 1, "f51479709205c43ea5f73e568bb986d3e9f40edb3a0a19ba1b34cac91a8d212f"],
  ["furnished-flat.arch", 1, "12a1e2671a2b85c9a79d7341f967f1897037fa2dfbe6c58f6bc0fca98d3717f2"],
  ["gallery-l.arch", 1, "31d1d34a3e177faa0149e523bf224a27623a545dcf599c30bd997c367f11f2fc"],
  ["garden-house.arch", 3, "1fee9ff8133e577f0ebfd6fefb4692e822a7492aa3b81bfc17a9885e11e14d7a"],
  ["garden-loft.arch", 1, "47a051e76824e50db40d002bca7d2a5007f0740a30fa186771b0fc5bc23de8e0"],
  ["hexagon-pavilion.arch", 1, "4921f6a4fd71c65e17ca17933e06661380ea176095766c2829c743a6eff5ba64"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 352b2dab).
  ["hillside-villa.arch", 3, "bc37d12f3ac1744a9e3694f445d98176c6defb24bb9d4e15ec34336e01b256dc"],
  ["imports.arch", 1, "9ffce3ae4d10a5839ecc13772019cce93bebbbe98f2bf32d83302755bc1db380"],
  // RM9.347: knob-flat bedroom window moved to the right wall (was d648e541).
  ["knob-flat.arch", 1, "d307e8eed6015bc5191a6c0d6f17ac33e41368e71c362c5ee0f5f690043031c7"],
  ["laneway-house.arch", 1, "439a23d2ceb2a88b5a676677674f8b23b712a4697b741fd9797658aacc2d557f"],
  ["library.arch", 1, "63f526651637c8a77edcdf536cd959f85be6c9762f3ebb9777288bfa8b572e47"],
  ["materials.arch", 1, "926a56a7cdf6457b6e6a8464526c7f4a0104eceebc74e2bf8a85a0c975ec5e9e"],
  ["museum-wing.arch", 1, "4a8604c68edf29374c8c4c136a68c86bbafabe4e611b08ead43d312945d0d1f3"],
  ["museum-wings.arch", 1, "1d2954383fa4108a5e88c2cd665b8f80de177ebe57f845631b5f5fe92d0d0767"],
  ["museum.arch", 1, "e122b247875f08e68a3af94877f60dc3b2e76aa11ec97f874025fde9aa03977b"],
  ["one-room.arch", 1, "4aaf70c0644fc2e6519746c42ba61759f50af4cacfc034cf1c4e290926fb72bc"],
  ["parametric.arch", 1, "14c3466ef01edfbad37a7b03f07b47b806965b631c30bb0b56e9c7845f9c4038"],
  ["practice-office.arch", 1, "5f57ed77e154c39ee8de73b0b4a2f867b1a4b5d5c4c60d2a523141fad4525544"],
  ["relational.arch", 1, "11fd194bde937207e267764ddfe22a100b58f1498dca0c537fe16ade02c04a33"],
  ["remodel.arch", 1, "48d8a33c2741b423847f09d0c65047843d90c6d63a71ca2d96077b53fbd2436f"],
  ["sheet-notes.arch", 1, "f1808999ce633ff22bff5aa7e89a34eaf0a8041e55a20615f40298f0d8c0186f"],
  ["split-level-house.arch", 1, "cd6c08398a9de5d8fccc4eb4fbca04cb05a194fba4cf71773e2b2852e3d453dd"], // added with the example (#2693)
  ["studio.arch", 1, "7b946a7f59f1188394c3ce595ea97b6923b7cce7fa950ff2f066c9149bfa5b21"],
  ["terrace-row.arch", 1, "89dc9c0be2806a27eb695cdb0ddc8e8ff27e0b54d079aa473588407aa5fdf497"],
  ["themed.arch", 1, "da5b69714a5e7eef70552f66571453e4d13032c4093df0f3b6f655ce75de2ebd"],
  ["tiny-house.arch", 1, "53ce6619abd7b4ede4964c06bca802385059aecb39a78a32b3dc609087bbc668"],
  ["townhouse.arch", 4, "620d818a8a2b713dd39645c04dd94e7c86247b7adf04b837442c1253fc8ced32"],
  ["transit-hall.arch", 1, "bbfde883e2753b8bf9035b86ed010297967c05b265e8939ccce722eb03defefe"],
  ["turning-stair.arch", 3, "dc0fbe30b717c8cba21fe59daffbfaf6e0b35f3e5dcb4b256e1a19196ca6f010"],
  ["two-bed.arch", 1, "f0dce4fb814bc56949152d5c04b6ca2cf31a543461935b003a1c4cf7c8588e26"],
  ["two-storey.arch", 3, "123dfc7620749cee594db75c7c6063829389a8292bb8963f081a164ac2c36949"],
];

suite("Plan JSON footprints (RM9.12): the examples", () => {
  it("the table names every example, and each projects at least one document", () => {
    expect(STRIPPED.map(([name]) => name)).toEqual(exampleNames());
    for (const [name, docs] of STRIPPED) expect(docs, name).toBeGreaterThan(0);
  });

  it.each(STRIPPED)("%s: nothing but the two new keys moves in its %i document(s)", (name, docs, sha) => {
    expect(stripped(EXAMPLE_FILES[name]!)).toEqual([docs, sha]);
  });

  it("every storey's rows are the runs and voids describe() lists, piece for piece", () => {
    let rows = 0;
    let storeysWithRows = 0;
    for (const { src } of EXAMPLES)
      for (const { doc, facts } of storeys(src, EXAMPLES_WORLD)) {
        const n = expectAgrees(doc, facts);
        rows += n;
        if (n > 0) storeysWithRows++;
        // Absent, never empty, where the storey has none.
        expect("verticals" in doc).toBe((facts.verticals?.length ?? 0) > 0);
        expect("voids" in doc).toBe((facts.voids?.length ?? 0) > 0);
      }
    // Not vacuous: the corpus has shafts on several storeys.
    expect(rows).toBeGreaterThan(10);
    expect(storeysWithRows).toBeGreaterThan(5);
  }, 30_000);
});

/** An L-shaped turning stair, a winder end, an L-shaped void, a lift and an escalator, in LOCAL
 *  coordinates, beside rooms written on the very same rectangles and ring. */
const LOCAL = {
  flight1: { x: 3000, y: 1000, w: 1000, h: 2000 },
  landing: { x: 3000, y: 0, w: 1000, h: 1000 },
  flight2: { x: 4000, y: 0, w: 2000, h: 1000 },
  lift: { x: 0, y: 0, w: 1500, h: 1800 },
  esc: { x: 7000, y: 0, w: 1200, h: 5000 },
  hole: [
    { x: 0, y: 4000 },
    { x: 3000, y: 4000 },
    { x: 3000, y: 5000 },
    { x: 1000, y: 5000 },
    { x: 1000, y: 7000 },
    { x: 0, y: 7000 },
  ],
  slot: { x: 4500, y: 4000, w: 700, h: 2500 },
};
const at = (b: Box): string => `at (${b.x},${b.y}) size ${b.w}x${b.h}`;
const pts = (r: Ring): string => r.map((p) => `(${p.x},${p.y})`).join(" ");
const CORE = `  component core() {
    stair id=st dir up width 1000 {
      flight ${at(LOCAL.flight1)}
      landing ${at(LOCAL.landing)}
      flight ${at(LOCAL.flight2)}
    }
    elevator id=lift ${at(LOCAL.lift)}
    escalator id=esc ${at(LOCAL.esc)} dir down
    void id=hole polygon ${pts(LOCAL.hole)}
    void id=slot ${at(LOCAL.slot)}
    room id=f1 ${at(LOCAL.flight1)}
    room id=la ${at(LOCAL.landing)}
    room id=f2 ${at(LOCAL.flight2)}
    room id=rl ${at(LOCAL.lift)}
    room id=re ${at(LOCAL.esc)}
    room id=rh polygon ${pts(LOCAL.hole)}
    room id=rs ${at(LOCAL.slot)}
  }
`;
const placed = (clause: string): string =>
  `plan "p" {\n  units mm\n${CORE}  place core() as c at (20000,20000)${clause}\n}\n`;
const rooted = `plan "p" {\n  units mm\n${CORE.split("\n").slice(1, -2).join("\n")}\n}\n`;

suite("Plan JSON footprints (RM9.12): the shape, not its box", () => {
  const doc = json(rooted);
  const stair = doc.verticals!.find((v) => v.id === "st")!;
  const hole = doc.voids!.find((v) => v.id === "hole")!;

  it("a turning stair is its three pieces, in climbing order", () => {
    expect(stair.footprint.map(boxOf)).toEqual([LOCAL.flight1, LOCAL.landing, LOCAL.flight2]);
    // The box of the whole stair is 3000 x 3000; the stair covers 5 of its 9 square metres.
    const box = boxOf(stair.footprint.flat());
    expect(box).toEqual({ x: 3000, y: 0, w: 3000, h: 3000 });
    expect(stair.footprint.reduce((s, r) => s + areaOf(r), 0)).toBe(5_000_000);
    // Floor inside that box and outside the stair is in no ring.
    const floor = { x: 5000, y: 2000 };
    expect(stair.footprint.some((r) => holds(r, floor))).toBe(false);
    expect(stair.footprint.some((r) => holds(r, { x: 3500, y: 2000 }))).toBe(true);
  });

  it("a polygon void is its ring as written, an L of 5 m² in a 9 m² box", () => {
    expect(hole.footprint).toEqual([LOCAL.hole]);
    expect(areaOf(hole.footprint[0]!)).toBe(5_000_000);
    expect(holds(hole.footprint[0]!, { x: 2000, y: 6000 })).toBe(false);
  });

  it("a rectangle is its four corners, clockwise on the page from the top-left", () => {
    expect(doc.verticals!.find((v) => v.id === "lift")).toEqual({
      kind: "elevator",
      id: "lift",
      footprint: [
        [
          { x: 0, y: 0 },
          { x: 1500, y: 0 },
          { x: 1500, y: 1800 },
          { x: 0, y: 1800 },
        ],
      ],
    });
    expect(doc.verticals!.find((v) => v.id === "esc")!.dir).toBe("down");
    expect(doc.voids!.find((v) => v.id === "slot")!.footprint.map(boxOf)).toEqual([LOCAL.slot]);
  });

  it("a stair that ends on winders ends on its landing (no arc: winders divide a rectangle)", () => {
    const src = `plan "w" {
  units mm
  room id=r at (0,0) size 7000x7000 label "Hall" uses hall
  stair id=s dir up width 1000 {
    flight at (3000,4000) size 1000x2000
    landing at (3000,3000) size 1000x1000 winders 3 turn left
  }
}
`;
    const [{ doc: d, facts }] = storeys(src) as [{ doc: PlanJson; facts: SceneSummary }];
    expect(expectAgrees(d, facts)).toBe(1);
    expect(d.verticals![0]!.footprint.map(boxOf)).toEqual([
      { x: 3000, y: 4000, w: 1000, h: 2000 },
      { x: 3000, y: 3000, w: 1000, h: 1000 },
    ]);
  });
});

suite("Plan JSON footprints (RM9.12): a place frame carries them", () => {
  const FRAMES = [
    "",
    " rotate 90",
    " rotate 180",
    " rotate 270",
    " mirror x",
    " mirror y",
    " rotate 90 mirror x",
    " rotate 90 mirror y",
  ];
  const seen = new Set<string>();

  it.each(FRAMES)("frame `%s`: each footprint is the floor of the room written on the same shape", (clause) => {
    const doc = json(placed(clause));
    const floor = (id: string): Ring => doc.rooms.find((r) => r.id === `c.${id}`)!.floor_polygon!;
    const run = (id: string) => doc.verticals!.find((v) => v.id === `c.${id}`)!;
    const hole = (id: string) => doc.voids!.find((v) => v.id === `c.${id}`)!;

    expect(doc.verticals!.map((v) => v.id)).toEqual(["c.st", "c.lift", "c.esc"]);
    expect(doc.voids!.map((v) => v.id)).toEqual(["c.hole", "c.slot"]);
    // Piece by piece and in climbing order, whichever way the frame turned the page.
    expect(run("st").footprint.map(corners)).toEqual([floor("f1"), floor("la"), floor("f2")].map(corners));
    expect(run("lift").footprint.map(corners)).toEqual([corners(floor("rl"))]);
    expect(run("esc").footprint.map(corners)).toEqual([corners(floor("re"))]);
    expect(hole("slot").footprint.map(corners)).toEqual([corners(floor("rs"))]);
    // The L's vertices in order: the same polygon, not merely the same corners.
    expect(hole("hole").footprint.map(cycle)).toEqual([cycle(floor("rh"))]);
    expect(areaOf(hole("hole").footprint[0]!)).toBe(5_000_000);
    // A rectangle row stays a clockwise ring from its top-left after any frame.
    for (const ring of run("st").footprint) {
      const b = boxOf(ring);
      expect(ring).toEqual([
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ]);
    }
    // As written on the storey: a frame turns no `dir`.
    expect([run("st").dir, run("lift").dir, run("esc").dir]).toEqual(["up", undefined, "down"]);
    expectAgrees(doc, describe(placed(clause)));
    seen.add(JSON.stringify([doc.verticals, doc.voids]));
  });

  it("the eight frames give eight different documents (the fixture has no symmetry to hide one)", () => {
    expect(seen.size).toBe(FRAMES.length);
  });
});

suite("Plan JSON footprints (RM9.12): an imported component, and a carried one", () => {
  it("a component from another file lists its runs and voids, through the world that holds the file", () => {
    const lib = `plan "lib" {\n  units mm\n${CORE}}\n`;
    const host = `plan "h" {\n  units mm\n  import "lib/core.arch": core\n  place core() as c at (20000,20000) rotate 90\n}\n`;
    const world = makeVirtualWorld({ "lib/core.arch": lib });
    const doc = json(host, world);
    // The very rows the same component gives when written in the host file.
    const local = json(placed(" rotate 90"));
    expect(doc.verticals).toEqual(local.verticals);
    expect(doc.voids).toEqual(local.voids);
    expect(doc.verticals!.map((v) => v.id)).toEqual(["c.st", "c.lift", "c.esc"]);
    expect(storeys(host, world).map(({ doc: d, facts }) => expectAgrees(d, facts))).toEqual([5]);
    // Without the world the import does not resolve: there is no document to read.
    expect(planToJson(host).json).toBeUndefined();
  });

  it("in a document that carries components/instances the rows have no `instance` marker", () => {
    const src = `plan "k" {
  units mm
  component unit() {
    room id=liv at (0,0) size 5000x4000 label "Living" uses living
    room id=hall at (5000,0) size 3000x4000 label "Hall" uses hall
    walls from rooms exterior 200 partition 100 { open between liv and hall }
    stair id=st at (6000,500) size 1000x3000 dir up
    void id=well at (1000,1000) size 1500x1500
  }
  place unit() as a at (0,0)
  place unit() as b at (20000,0) mirror x
}
`;
    const r = planToJson(src);
    const doc = r.json!;
    expect(doc.instances!.map((i) => i.name)).toEqual(["a", "b"]);
    // The rooms of the same instances are marked; the new rows are not, and say so by their ids alone.
    expect(doc.rooms.map((room) => room.instance)).toEqual(["a", "a", "b", "b"]);
    expect(doc.verticals!.map((v) => Object.keys(v))).toEqual([
      ["kind", "id", "dir", "footprint"],
      ["kind", "id", "dir", "footprint"],
    ]);
    expect(doc.voids!.map((v) => Object.keys(v))).toEqual([
      ["id", "footprint"],
      ["id", "footprint"],
    ]);
    expect(doc.verticals!.map((v) => v.id)).toEqual(["a.st", "b.st"]);
    expect(doc.voids!.map((v) => v.id)).toEqual(["a.well", "b.well"]);
    expect(doc.verticals![0]!.footprint.map(boxOf)).toEqual([{ x: 6000, y: 500, w: 1000, h: 3000 }]);
    // The mirrored instance's stair is carried with it, not copied from the first.
    expect(doc.verticals![1]!.footprint).not.toEqual(doc.verticals![0]!.footprint);
    expectAgrees(doc, describe(src));
    // A component's body has no member for either: nothing regenerates the rows on the way back.
    for (const c of doc.components!) expect("verticals" in c.body || "voids" in c.body).toBe(false);
    const back = planJsonToArch(doc);
    expect(back.diagnostics).toEqual([]);
    expect(back.source).not.toMatch(/stair|void/);
    expect(r.dropped!.filter((d) => d.clause === "stair" || d.clause === "void")).toEqual([
      { clause: "stair", count: 2, ids: ["a.st", "b.st"] },
      { clause: "void", count: 2, ids: ["a.well", "b.well"] },
    ]);
    const schema = PLAN_JSON_SCHEMA.properties;
    expect("instance" in schema.verticals.items.properties || "instance" in schema.voids.items.properties).toBe(false);
  });

  it("an unnamed void is numbered on each storey, so one id on two storeys joins nothing", () => {
    const r = planToJson(`plan "u" {
  units mm
  level 0 {
    room id=g at (0,0) size 8000x6000 label "Hall" uses hall
    void at (1000,1000) size 1000x1000
  }
  level 1 {
    room id=f at (0,0) size 8000x6000 label "Hall" uses hall
    void at (5000,3000) size 2000x2000
  }
}
`);
    expect(r.pages!.map((p) => p.json.voids!.map((v) => v.id))).toEqual([["void_1"], ["void_1"]]);
    expect(r.pages![0]!.json.voids![0]!.footprint).not.toEqual(r.pages![1]!.json.voids![0]!.footprint);
  });
});

suite("Plan JSON footprints (RM9.12): storeys", () => {
  const SHAFT = `plan "t" {
  units mm
  level 0 "Ground" {
    room id=g at (0,0) size 8000x6000 label "Hall" uses hall
    stair id=st at (1000,1000) size 1000x3000 dir up
    elevator id=lift at (4000,1000) size 1500x1500
  }
  level 1 "First" {
    room id=f at (0,0) size 8000x6000 label "Landing" uses hall
    stair id=st at (1000,1000) size 1000x3000 dir down
    stair id=up2 at (6000,1000) size 1000x3000 dir up
    elevator id=lift at (4000,1000) size 1500x1500
    void id=well at (1000,1000) size 1000x3000
  }
  level 2 "Second" {
    room id=s at (0,0) size 8000x6000 label "Loft" uses hall
    stair id=up2 at (6000,1000) size 1000x3000 dir down
    void id=well2 polygon (6000,1000) (7000,1000) (7000,4000) (6000,4000)
  }
  level 3 "Roof" {
    room id=top at (0,0) size 8000x6000 label "Plant" uses utility
  }
}
`;
  const r = planToJson(SHAFT);
  const page = (n: number): PlanJson => r.pages!.find((p) => p.level === n)!.json;

  it("each storey lists what it draws: a shaft under one id on every storey it passes", () => {
    expect(r.pages!.map((p) => (p.json.verticals ?? []).map((v) => `${v.kind} ${v.id} ${v.dir ?? "-"}`))).toEqual([
      ["stair st up", "elevator lift -"],
      ["stair st down", "stair up2 up", "elevator lift -"],
      ["stair up2 down"],
      [],
    ]);
    expect(r.pages!.map((p) => (p.json.voids ?? []).map((v) => v.id))).toEqual([[], ["well"], ["well2"], []]);
    // One shaft, one footprint, storey after storey; the well above it is cut on the same rectangle.
    expect(page(1).verticals![0]!.footprint).toEqual(page(0).verticals![0]!.footprint);
    expect(page(1).verticals![2]!.footprint).toEqual(page(0).verticals![1]!.footprint);
    expect(page(1).voids![0]!.footprint).toEqual(page(0).verticals![0]!.footprint);
    expect(page(2).voids![0]!.footprint.map(boxOf)).toEqual(page(2).verticals![0]!.footprint.map(boxOf));
  });

  it("a storey with neither has neither key, and `json` is the lowest storey's document", () => {
    expect("verticals" in page(3) || "voids" in page(3)).toBe(false);
    expect("voids" in page(0)).toBe(false);
    expect(r.json).toEqual(page(0));
  });

  it("describe() agrees on every storey", () => {
    for (const { doc, facts } of storeys(SHAFT)) expectAgrees(doc, facts);
  });
});

suite("Plan JSON footprints (RM9.12): output-only", () => {
  const src = `plan "o" {
  units mm
  room id=r at (0,0) size 8000x6000 label "Hall" uses hall
  stair id=st at (1000,1000) size 1000x3000 dir up
  void id=v at (4000,1000) size 1000x1000
}
`;

  it("the way back ignores both keys, whatever they hold, and the statements stay reported", () => {
    const r = planToJson(src);
    const { verticals, voids, ...bare } = r.json!;
    expect(verticals).toHaveLength(1);
    expect(voids).toHaveLength(1);
    const back = planJsonToArch(r.json);
    expect(back.diagnostics).toEqual([]);
    expect(back.source).toBe(planJsonToArch(bare).source);
    expect(planJsonToArch({ ...bare, verticals: "anything", voids: [{ id: 7 }] }).source).toBe(back.source);
    expect(back.source).not.toMatch(/stair|void/);
    expect(r.dropped!.filter((d) => d.clause === "stair" || d.clause === "void")).toEqual([
      { clause: "stair", count: 1, ids: ["st"] },
      { clause: "void", count: 1, ids: ["v"] },
    ]);
  });

  it("the export's notes say listed and not written back, and name the key", () => {
    const notes = droppedNotes(planToJson(src).dropped!);
    expect(notes).toContain(
      "note: Plan JSON lists stairs for reading only (`verticals`); a plan made from this export leaves out 1 stair: st (the .arch source still holds it)",
    );
    expect(notes).toContain(
      "note: Plan JSON lists voids for reading only (`voids`); a plan made from this export leaves out 1 void: v (the .arch source still holds it)",
    );
    expect(notes.join("\n")).not.toMatch(/carries no (stairs|voids|elevators|escalators)/);
  });

  it("a plan with neither has neither key", () => {
    const plain = json(`plan "n" {\n  units mm\n  room id=r at (0,0) size 4000x3000 label "Room"\n}\n`);
    expect("verticals" in plain || "voids" in plain).toBe(false);
  });

  it("the schema names both, closed, with the kinds and words of the source tables", () => {
    const props = PLAN_JSON_SCHEMA.properties;
    expect(props.verticals.items.properties.kind.enum).toEqual([...VERTICAL_KINDS]);
    expect(props.verticals.items.additionalProperties).toBe(false);
    expect(props.voids.items.additionalProperties).toBe(false);
    // Every key a row writes is a key the schema declares.
    for (const { src: example } of EXAMPLES)
      for (const { doc } of storeys(example, EXAMPLES_WORLD)) {
        for (const v of doc.verticals ?? [])
          for (const k of Object.keys(v)) expect(Object.keys(props.verticals.items.properties)).toContain(k);
        for (const v of doc.voids ?? [])
          for (const k of Object.keys(v)) expect(Object.keys(props.voids.items.properties)).toContain(k);
      }
    expect(PLAN_JSON_SCHEMA.required).not.toContain("verticals");
    expect(PLAN_JSON_SCHEMA.required).not.toContain("voids");
  }, 30_000);
});
