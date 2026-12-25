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
 *    example's document moves ({@link STRIPPED_DIGEST}, taken on `main` with this file's digest).
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, type SceneSummary } from "../src/index.js";
import { PLAN_JSON_SCHEMA, planJsonToArch, planToJson, type PlanJson, type PointJson } from "../src/plan-json.js";
import { VERTICAL_KINDS } from "../src/vertical.js";
import { droppedNotes } from "../src/cli/serialize.js";
import { exampleNames } from "./helpers/corpus.js";
import { sha256 } from "./helpers/digest.js";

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

const json = (src: string): PlanJson => {
  const r = planToJson(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.json!;
};

/** One storey's document beside the summary of the same storey. */
function storeys(src: string): { doc: PlanJson; facts: Pick<SceneSummary, "verticals" | "voids"> }[] {
  const r = planToJson(src);
  const s = describe(src);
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

const EXAMPLES = exampleNames().map((n) => ({ name: n, src: readFileSync(`examples/${n}`, "utf8") }));

/**
 * SHA-256 over every example's documents (`json`, then each of `pages`) with `verticals` and `voids`
 * taken out: what the card must not move. Taken on `main` (99c63f0a, and the same on 8fc0d42c), where no document has either
 * key, with {@link strippedDigest} itself.
 */
const STRIPPED_DIGEST = "c7268b2097c452fcddad135d66392643fb3c9fa57c38a809f9705a516741500e";

function strippedDigest(): string {
  const strip = (d: PlanJson): PlanJson => {
    const { verticals: _v, voids: _o, ...rest } = d;
    return rest as PlanJson;
  };
  return sha256(
    EXAMPLES.map(({ name, src }) => {
      const r = planToJson(src);
      const docs = r.json ? [r.json, ...(r.pages ?? []).map((p) => p.json)] : [];
      return `${name}\n${JSON.stringify(docs.map(strip))}`;
    }).join("\n"),
  );
}

suite("Plan JSON footprints (RM9.12): the examples", () => {
  it("nothing but the two new keys moves in any example's document", () => {
    expect(strippedDigest()).toBe(STRIPPED_DIGEST);
  });

  it("every storey's rows are the runs and voids describe() lists, piece for piece", () => {
    let rows = 0;
    let storeysWithRows = 0;
    for (const { src } of EXAMPLES)
      for (const { doc, facts } of storeys(src)) {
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
  });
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
      for (const { doc } of storeys(example)) {
        for (const v of doc.verticals ?? [])
          for (const k of Object.keys(v)) expect(Object.keys(props.verticals.items.properties)).toContain(k);
        for (const v of doc.voids ?? [])
          for (const k of Object.keys(v)) expect(Object.keys(props.voids.items.properties)).toContain(k);
      }
    expect(PLAN_JSON_SCHEMA.required).not.toContain("verticals");
    expect(PLAN_JSON_SCHEMA.required).not.toContain("voids");
  });
});
