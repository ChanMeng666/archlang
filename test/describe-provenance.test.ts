/**
 * `describe --facts provenance` (card AF17, ruling RM-D62): how each element's position was written.
 *
 * Three laws beside the cases:
 *
 *  - **Byte identity.** The default `describe()` never learns the fact: the whole surface (every
 *    page's SVG, `describe()`, `lint()`, `compile().diagnostics`) of the plans below is pinned by
 *    SHA-256, taken on the tree before the fact existed. `test/describe-facts.test.ts` holds the
 *    same over every example without a pin (asking only adds the key).
 *  - **A hint is exact.** Over every example and the plans below: each hint applied alone, and all
 *    of a plan's applied together, leaves every page's SVG and `compile().diagnostics` as they
 *    were, and the hint is gone afterwards (the room then reads `relative`).
 *  - **No near miss.** One millimetre off, on either axis, and there is no hint.
 */

import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  lint,
  type ProvenanceEntry,
  type ProvenanceFacts,
  type ProvenanceHint,
} from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { runArch } from "./helpers/cli.js";
import { makeVirtualWorld } from "../src/world.js";
import { allStoreysDiagnosticsPayload } from "./helpers/byte-identity-payload.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";
import { sha256 } from "./helpers/digest.js";
import type { World } from "../src/world.js";

const API = { compile, describe, lint };

const provenance = (src: string, world?: World): ProvenanceFacts => {
  const s = describe(src, { facts: ["provenance"], ...(world ? { world } : {}) });
  expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
  return s.provenance!;
};
const row = (p: ProvenanceFacts, id: string): ProvenanceEntry => {
  const r = p.elements.find((e) => e.id === id);
  expect(r, `a row for ${id}`).toBeDefined();
  return r!;
};

/** Every form at once: numbers, names, relations, a loop, a macro call, a placed instance, a strip. */
const FORMS = `plan "Forms" {
  units mm
  let w = 4000
  let g = 100
  component cell(x) {
    room at (x, 5000) size 2000x2000 label "C"
  }
  component pod() {
    room id=a at (0,0) size 3000x3000 label "A"
    room id=b right-of a gap 0 size 2000x3000 label "B"
    walls from rooms exterior 200 partition 100 {
      open between a and b width 900
    }
  }
  room id=living at (0,0) size 5000x4000 label "Living"
  room id=kitchen at (5000,0) size 3000x4000 label "Kitchen"
  room id=hall below living align left gap g size 8000x1200 label "Hall"
  room id=bed at (w, 9000) size 3000x3000 label "Bed"
  for i in 0..3 {
    room at (10000 + i * 2500, 0) size 2000x2000 label "R{i}"
  }
  cell(12000)
  place pod() as west at (20000, w)
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  door on shell at 30% width 900
  window on living.left at 1000 from start width 1200
  door at (2500, 4000) width 900
  furniture sofa in living anchor bottom-left inset g size 1800x800
  furniture bed at (w + 200, 9200) size 1500x2000
  furniture counter against wall shell segment 0 offset 6000 side right size 600x600
  dim (0,0)->(8000,0) offset 600
  column at (living.right, 2000) size 300x300
  strip right at (0, 20000) gap g height 3000 {
    room id=s1 size 2000 label "S1"
    room id=s2 size 2500 label "S2"
  }
}
`;

const STOREYS = `plan "Storeys" {
  units mm
  component pod() {
    room id=a at (0,0) size 3000x3000 label "A"
  }
  level 0 "Ground" {
    room id=hall at (0,0) size 4000x3000 label "Hall"
    room id=snug at (4000,0) size 2000x3000 label "Snug"
    place pod() as wing at (10000, 0)
  }
  level 1 "First" {
    let off = 500
    room id=hall at (0,0) size 4000x3000 label "Landing"
    room id=bed at (0,3000) size 4000x3000 label "Bed"
    place pod() as wing at (10000 + off, 0) rotate 90
  }
}
`;

const NESTED = `plan "Nested" {
  units mm
  component inner(d) {
    room id=r at (d, 0) size 2000x2000 label "R"
  }
  component outer() {
    let step = 2500
    for k in 0..1 {
      place inner(0) as core at (step, 1000)
    }
    room id=o at (0,0) size 2000x2000 label "O"
  }
  place outer() as big at (1000, 1000) mirror x
}
`;

suite("describe --facts provenance: how a position was written", () => {
  const p = provenance(FORMS);

  it("a room at two written numbers is literal, and says nothing else", () => {
    expect(row(p, "living")).toEqual({ id: "living", kind: "room", how: "literal" });
  });

  it("a coordinate that reads a name is computed, and lists the names of its position only", () => {
    // `size` and `label` are not a position: `bed` reads `w` in its `at`, nothing else is listed.
    expect(row(p, "bed")).toEqual({ id: "bed", kind: "room", how: "computed", params: ["w"] });
    const piece = p.elements.find((e) => e.kind === "furniture" && e.how === "computed");
    expect(piece).toMatchObject({ how: "computed", params: ["w"] });
  });

  it("a coordinate that reads a room's edge names the room", () => {
    const col = p.elements.find((e) => e.kind === "column")!;
    expect(col).toMatchObject({ how: "computed", on: ["living"] });
    expect(col.params).toBeUndefined();
  });

  it("a relational room names its reference, its align, and what its gap reads", () => {
    expect(row(p, "hall")).toEqual({
      id: "hall",
      kind: "room",
      how: "relative",
      relation: "below",
      to: ["living"],
      align: "left",
      params: ["g"],
    });
  });

  it("a loop's rooms say the loop variable around them and read it", () => {
    const looped = p.elements.filter((e) => e.loops);
    expect(looped).toHaveLength(3);
    for (const r of looped) expect(r).toMatchObject({ how: "computed", params: ["i"], loops: ["i"] });
  });

  it("a macro call's room is in the caller's frame and reads the component's parameter", () => {
    const r = p.elements.find((e) => e.component === "cell")!;
    expect(r).toMatchObject({ kind: "room", how: "computed", params: ["x"], component: "cell" });
    expect(r.instance).toBeUndefined();
  });

  it("a placed instance's rooms are in its own frame, and the instance says how its origin was written", () => {
    expect(row(p, "west.a")).toEqual({
      id: "west.a",
      kind: "room",
      how: "literal",
      component: "pod",
      instance: "west",
    });
    expect(row(p, "west.b")).toMatchObject({ how: "relative", relation: "right-of", to: ["west.a"] });
    expect(p.instances).toEqual([{ name: "west", component: "pod", how: "computed", params: ["w"], rotate: 0 }]);
  });

  it("walls from rooms: each derived wall is derived, a partition between its two rooms", () => {
    expect(p.derived_walls).toEqual([
      { name: "west.a|b", how: "derived", relation: "walls-from-rooms", to: ["west.a", "west.b"], instance: "west" },
      { name: "west.exterior", how: "derived", relation: "walls-from-rooms", ring: "outer", instance: "west" },
    ]);
    const open = p.elements.find((e) => e.kind === "opening")!;
    expect(open).toMatchObject({ how: "derived", relation: "open-between", to: ["west.a", "west.b"] });
  });

  it("an opening on a wall, on a room edge and at numbers", () => {
    const doors = p.elements.filter((e) => e.kind === "door");
    expect(doors.find((d) => d.how === "relative")).toMatchObject({
      relation: "on",
      to: ["shell"],
      along: "percent",
      hostWallId: "shell",
    });
    // Written at numbers: literal, and the wall it was found on is still named.
    expect(doors.find((d) => d.how === "literal")).toMatchObject({ how: "literal", hostWallId: "shell" });
    expect(p.elements.find((e) => e.kind === "window")).toMatchObject({
      how: "relative",
      relation: "on",
      to: ["living"],
      along: "from",
      hostWallId: "shell",
    });
  });

  it("a piece in a room and against a wall", () => {
    const pieces = p.elements.filter((e) => e.kind === "furniture");
    expect(pieces.find((f) => f.relation === "in")).toMatchObject({
      how: "relative",
      to: ["living"],
      along: "bottom-left",
      params: ["g"],
    });
    expect(pieces.find((f) => f.relation === "against")).toMatchObject({
      how: "relative",
      to: ["shell"],
      hostWallId: "shell",
    });
  });

  it("a strip: the first room is at the strip's origin, each later one after the room before it", () => {
    expect(row(p, "s1")).toEqual({ id: "s1", kind: "room", how: "literal" });
    expect(row(p, "s2")).toEqual({
      id: "s2",
      kind: "room",
      how: "relative",
      relation: "strip",
      to: ["s1"],
      params: ["g"],
    });
  });

  it("every element of the storey has exactly one row, sorted by id", () => {
    const s = describe(FORMS, { facts: ["provenance", "depends"] });
    expect(p.elements.map((e) => `${e.id} ${e.kind}`)).toEqual(s.depends!.elements.map((e) => `${e.id} ${e.kind}`));
    expect(p.derived_walls.map((w) => w.name)).toEqual(s.depends!.derived_walls.map((w) => w.name));
  });

  it("each storey reads its own `place`: the same instance name, written two ways", () => {
    const s = describe(STOREYS, { facts: ["provenance"] });
    expect(s.ok).toBe(true);
    const [ground, first] = s.levels!;
    expect(ground!.provenance!.instances).toEqual([{ name: "wing", component: "pod", how: "literal", rotate: 0 }]);
    expect(first!.provenance!.instances).toEqual([
      { name: "wing", component: "pod", how: "computed", params: ["off"], rotate: 90 },
    ]);
    // The top level repeats the lowest storey, as every fact does.
    expect(s.provenance).toEqual(ground!.provenance);
    expect(ground!.provenance!.hints?.map((h) => h.id)).toEqual(["snug"]);
    expect(first!.provenance!.hints?.map((h) => h.id)).toEqual(["bed"]);
  });

  it("a nested instance: its origin is written in the outer component, under that loop", () => {
    const n = provenance(NESTED);
    // In the order and with the frame `describe().instances` gives: the inner one first, and its
    // frame is the composed one (the outer `mirror x` carries it).
    expect(n.instances).toEqual([
      {
        name: "big.core",
        component: "inner",
        how: "computed",
        params: ["step"],
        rotate: 0,
        mirror: "x",
        loops: ["k"],
      },
      { name: "big", component: "outer", how: "literal", rotate: 0, mirror: "x" },
    ]);
    expect(row(n, "big.core.r")).toEqual({
      id: "big.core.r",
      kind: "room",
      how: "computed",
      params: ["d"],
      component: "inner",
      instance: "big.core",
    });
  });

  it("an imported file's rooms say the file, and its whole-file instance is found", () => {
    const m = provenance(EXAMPLE_FILES["museum-wings.arch"]!, EXAMPLES_WORLD);
    const inWing = m.elements.filter((e) => e.instance === "west");
    expect(inWing.length).toBeGreaterThan(0);
    for (const e of inWing) expect(e.file).toBe("museum-wing.arch");
    expect(m.instances!.map((i) => [i.name, i.how, i.mirror])).toEqual([
      ["west", "literal", undefined],
      ["east", "literal", "x"],
    ]);
  });

  it("a plan that does not resolve has no fact, and the default summary never has the key", () => {
    expect("provenance" in describe("plan", { facts: ["provenance"] })).toBe(false);
    expect(JSON.stringify(describe(FORMS))).not.toContain('"provenance"');
  });
});

/** `src` with `hints` applied: each `at (x,y)` replaced by its clause, last span first. */
function applied(src: string, hints: readonly ProvenanceHint[]): string {
  let out = src;
  for (const h of [...hints].sort((a, b) => b.replaces[0] - a.replaces[0])) {
    out = out.slice(0, h.replaces[0]) + h.write + out.slice(h.replaces[1]);
  }
  return out;
}

/** Every page's SVG and the compile's diagnostics, less their source positions (an edit moves spans). */
function drawing(src: string, world: World | undefined): string {
  const out = compile(src, { noCache: true, ...(world ? { world } : {}) });
  const pages = out.pages ? out.pages.map((pg) => pg.svg) : [out.svg];
  return JSON.stringify([pages, out.diagnostics.map((d) => [d.code, d.severity, d.message])]);
}

/** Every storey's hints, lowest first, each once (the top level repeats the lowest storey). */
function hintsOf(src: string, world: World | undefined): ProvenanceHint[] {
  const s = describe(src, { facts: ["provenance"], ...(world ? { world } : {}) });
  if (!s.ok) return [];
  const storeys = s.levels ? s.levels.map((l) => l.provenance) : [s.provenance];
  return storeys.flatMap((f) => f?.hints ?? []);
}

const OWN: Readonly<Record<string, string>> = { FORMS, STOREYS, NESTED };

suite("describe --facts provenance: a hint is exact", () => {
  it("names the clause and the span of the `at (x,y)` it replaces", () => {
    const p = provenance(FORMS);
    expect(p.hints).toEqual([
      {
        id: "kitchen",
        relation: "right-of",
        to: "living",
        align: "top",
        write: "right-of living align top",
        replaces: [FORMS.indexOf("at (5000,0)"), FORMS.indexOf("at (5000,0)") + "at (5000,0)".length],
      },
    ]);
  });

  const sources: Array<[string, string, World | undefined]> = [
    ...Object.entries(OWN).map(([n, s]): [string, string, World | undefined] => [n, s, undefined]),
    ...Object.entries(EXAMPLE_FILES)
      .filter(([rel]) => !rel.includes("/"))
      .map(([n, s]): [string, string, World | undefined] => [n, s, EXAMPLES_WORLD]),
  ];
  let seen = 0;

  it.each(sources)(
    "%s: every hint applied alone, and all together, leaves the drawing as it was",
    (_name, src, world) => {
      const hints = hintsOf(src, world);
      seen += hints.length;
      if (hints.length === 0) return;
      const before = drawing(src, world);
      for (const h of hints) {
        const next = applied(src, [h]);
        expect(next, "the clause is written").toContain(h.write);
        expect(drawing(next, world), `${h.id}: ${h.write}`).toBe(before);
        // Done as told, the hint is gone, and the room now reads as the relation.
        const after = hintsOf(next, world);
        expect(after.filter((a) => a.id === h.id && a.to === h.to)).toEqual([]);
      }
      const all = applied(src, hints);
      expect(drawing(all, world), "all together").toBe(before);
      expect(hintsOf(all, world)).toEqual([]);
    },
    60_000,
  );

  it("the sweep saw hints (a positive control)", () => {
    expect(seen).toBeGreaterThan(3);
  });

  const pair = (kitchen: string, extra = ""): string => `plan "P" {
  units mm
  room id=living at (0,0) size 5000x4000 label "Living"
  ${kitchen}
  ${extra}
}
`;
  const hintFor = (src: string): ProvenanceHint[] => provenance(src).hints ?? [];

  it("no near miss: one millimetre off on either axis is no hint", () => {
    expect(hintFor(pair('room id=k at (5000,0) size 3000x4000 label "K"'))).toHaveLength(1);
    expect(hintFor(pair('room id=k at (5001,0) size 3000x4000 label "K"'))).toEqual([]);
    expect(hintFor(pair('room id=k at (4999,0) size 3000x4000 label "K"'))).toEqual([]);
    expect(hintFor(pair('room id=k at (5000,1) size 3000x3000 label "K"'))).toEqual([]);
  });

  it("each direction and each alignment that holds exactly", () => {
    const one = (k: string): string => hintFor(pair(k))[0]?.write ?? "";
    expect(one('room id=k at (5000,0) size 3000x2000 label "K"')).toBe("right-of living align top");
    expect(one('room id=k at (5000,1000) size 3000x2000 label "K"')).toBe("right-of living align middle");
    expect(one('room id=k at (5000,2000) size 3000x2000 label "K"')).toBe("right-of living align bottom");
    expect(one('room id=k at (-3000,0) size 3000x2000 label "K"')).toBe("left-of living align top");
    expect(one('room id=k at (0,4000) size 3000x2000 label "K"')).toBe("below living align left");
    expect(one('room id=k at (1000,4000) size 3000x2000 label "K"')).toBe("below living align center");
    expect(one('room id=k at (2000,-2000) size 3000x2000 label "K"')).toBe("above living align right");
    // Touching, but no edge or centre lines up: no relation says where it stands.
    expect(one('room id=k at (5000,500) size 3000x2000 label "K"')).toBe("");
    // An odd difference: the centre falls on a half millimetre, which is still exact.
    expect(one('room id=k at (5000,500.5) size 3000x2999 label "K"')).toBe("right-of living align middle");
  });

  it("only a room written at two numbers in the plan's own body, and only a reference that can be named", () => {
    // Computed: the author already said where it comes from.
    expect(hintFor(pair('let x = 5000\n  room id=k at (x,0) size 3000x4000 label "K"'))).toEqual([]);
    // In a loop: one statement, many rooms.
    expect(hintFor(pair('for i in 0..1 {\n    room at (5000,0) size 3000x4000 label "K"\n  }'))).toEqual([]);
    // Already a relation.
    expect(hintFor(pair('room id=k right-of living align top size 3000x4000 label "K"'))).toEqual([]);
    // A polygon room has no `at`.
    expect(hintFor(pair('room id=k polygon (5000,0) (8000,0) (8000,4000) (5000,4000) label "K"'))).toEqual([]);
    // The only neighbour has no written id: nothing to name.
    const anon = `plan "P" {\n  units mm\n  room at (0,0) size 5000x4000 label "A"\n  room at (5000,0) size 3000x4000 label "B"\n}\n`;
    expect(hintFor(anon)).toEqual([]);
    // The reference is always resolved earlier: the first of two touching rooms gets no hint.
    const both = pair('room id=k at (5000,0) size 3000x4000 label "K"');
    expect(hintFor(both).map((h) => [h.id, h.to])).toEqual([["k", "living"]]);
  });

  it("never a reference whose own chain comes back: a room the anchor already stands from", () => {
    // `b` stands right of `a`, and `a` is written at numbers that also put it left of `b`.
    const src = `plan "P" {
  units mm
  room id=b right-of a align top size 3000x4000 label "B"
  room id=a at (0,0) size 5000x4000 label "A"
}
`;
    expect(provenance(src).hints).toBeUndefined();
  });

  it("a negative coordinate is two written numbers too, and is replaced whole", () => {
    const src = pair('room id=k at ( -3000 , 0 ) size 3000x4000 label "K"');
    const [h] = hintFor(src);
    expect(src.slice(h!.replaces[0], h!.replaces[1])).toBe("at ( -3000 , 0 )");
    expect(drawing(applied(src, [h!]), undefined)).toBe(drawing(src, undefined));
  });

  it("a multi-byte label before the room does not move the span off the clause", () => {
    const src = `plan "卧室 ✓" {\n  units mm\n  room id=a at (0,0) size 5000x4000 label "起居"\n  room id=k at (5000,0) size 3000x4000 label "厨房"\n}\n`;
    const [h] = hintFor(src);
    // A span is in the units of every diagnostic span: offsets into the source string.
    expect(src.slice(h!.replaces[0], h!.replaces[1])).toBe("at (5000,0)");
    expect(drawing(applied(src, [h!]), undefined)).toBe(drawing(src, undefined));
  });
});

/** `depth` components, each placing the one below it twice; the lowest `place` carries an
 *  expression of `items` nodes in a branch that is never evaluated. */
function nestedPlaces(items: number, depth: number): string {
  const list = Array.from({ length: items }, () => "0").join(",");
  let src = `plan "N" {\n  units mm\n  component c0() {\n    room at (0,0) size 1000x1000\n  }\n  component c1() {\n    place c0() as a at (if 0 > 1 { [${list}][0] } else { 0 }, 0)\n    place c0() as b at (2000, 0)\n  }\n`;
  for (let k = 2; k <= depth; k++)
    src += `  component c${k}() {\n    place c${k - 1}() as a at (0, 0)\n    place c${k - 1}() as b at (0, ${3000 * 2 ** (k - 1)})\n  }\n`;
  return `${src}  place c${depth}() as top at (0,0)\n}\n`;
}

suite("describe --facts provenance: review round 1 (778db8c3)", () => {
  it("1. a `place` is read once however many instances it makes, and every node is paid for", () => {
    const ITEMS = 20_000;
    const steps = (depth: number): { steps: number; instances: number } => {
      const run = countAnalysisSteps(() => describe(nestedPlaces(ITEMS, depth), { facts: ["provenance"] }));
      expect(run.value.ok).toBe(true);
      return { steps: run.steps, instances: run.value.provenance!.instances!.length };
    };
    const few = steps(2);
    const many = steps(8);
    expect(few.instances).toBe(4);
    expect(many.instances).toBe(256);
    // Paid for: the expression's nodes are in the count at all.
    expect(few.steps).toBeGreaterThanOrEqual(ITEMS);
    // Once: 128 instances come from the statement that carries it, and the count grows by what
    // their rows cost, never by the expression again.
    expect(many.steps).toBeLessThan(2 * ITEMS);
  }, 30_000);

  it("1. once the budget is spent a `place` is not read at all: its instance says so", () => {
    // 1,200 rows whose loop variable costs 5,000 steps each spend the budget before the instances:
    // under 5,000 steps are left, and the `place` has 3,000 nodes to pay for before it is read.
    const long = `i_${"x".repeat(5000)}`;
    const src = `plan "S" {\n  units mm\n  let w = 4000\n  component pod() {\n    column at (0,0) size 300x300\n  }\n  for ${long} in 0..1200 {\n    column at (w, 0) size 300x300\n  }\n  place pod() as late at (if 0 > 1 { [${Array.from({ length: 3000 }, () => "w").join(",")}][0] } else { w }, 0)\n}\n`;
    const run = countAnalysisSteps(() => describe(src, { facts: ["provenance"] }));
    expect(run.value.ok, JSON.stringify(run.value.diagnostics)).toBe(true);
    const p = run.value.provenance!;
    expect(p.omitted).toBe("budget");
    expect(p.instances).toEqual([{ name: "late", component: "pod", how: "unknown", rotate: 0, omitted: "budget" }]);
    // 7. A row that could not pay for what stands beside it lists nothing at all, though its own
    // list (`params: ["w"]`, four steps) would still have fitted.
    const cut = p.elements.filter((e) => e.omitted === "budget");
    expect(cut.length).toBeGreaterThan(100);
    for (const e of cut) {
      const { id: _id, kind: _kind, how: _how, omitted: _o, ...rest } = e;
      expect(rest, e.id).toEqual({});
    }
    // The fact never spends more than its budget.
    expect(run.steps).toBeLessThanOrEqual(MAX_EVAL_STEPS + 1_000_000);
  }, 30_000);

  it("2. a wall named by its category is `to` by the id it resolved to, in an instance too", () => {
    const gallery = provenance(EXAMPLE_FILES["gallery-l.arch"]!, EXAMPLES_WORLD);
    expect(row(gallery, "entry")).toMatchObject({ relation: "on", to: ["exterior_1"], hostWallId: "exterior_1" });
    const src = `plan "C" {
  units mm
  component pod() {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    door on exterior at 50% width 900
    furniture counter against wall exterior segment 0 offset 2000 side right size 600x600
    wall id=arcw partition thickness 100 { (500,2000) arc (1500,2000) radius 600 }
    dim radius arcw offset 300
  }
  place pod() as west at (0,0)
}
`;
    const p = provenance(src);
    const ids = new Set(describe(src, { facts: ["depends"] }).depends!.elements.map((e) => e.id));
    for (const e of p.elements) for (const id of e.to ?? []) expect(ids.has(id), `${e.id} → ${id}`).toBe(true);
    expect(p.elements.find((e) => e.kind === "door")).toMatchObject({ to: ["west.exterior_1"] });
    expect(p.elements.find((e) => e.kind === "furniture")).toMatchObject({ to: ["west.exterior_1"] });
    expect(p.elements.find((e) => e.kind === "dim")).toMatchObject({ relation: "radius", to: ["west.arcw"] });
  });

  it("2. over every example, `to` names only ids the storey has", () => {
    for (const [rel, src] of Object.entries(EXAMPLE_FILES)) {
      const s = describe(src, { facts: ["provenance", "depends"], world: EXAMPLES_WORLD });
      if (!s.ok) continue;
      for (const storey of s.levels ?? [s]) {
        const ids = new Set(storey.depends!.elements.map((e) => e.id));
        for (const e of storey.provenance!.elements)
          for (const id of e.to ?? []) expect(ids.has(id), `${rel}: ${e.id} → ${id}`).toBe(true);
      }
    }
  }, 60_000);

  it("3. one alias in both branches of an `if`: the `place` that ran is the one read", () => {
    const src = (w: number): string => `plan "I" {
  units mm
  let w = ${w}
  component pod() {
    room at (0,0) size 2000x2000
  }
  if w < 0 {
    place pod() as wing at (0,0)
  } else {
    place pod() as wing at (w,0)
  }
}
`;
    expect(provenance(src(4000)).instances).toEqual([
      { name: "wing", component: "pod", how: "computed", params: ["w"], rotate: 0 },
    ]);
    expect(provenance(src(-1)).instances).toEqual([{ name: "wing", component: "pod", how: "literal", rotate: 0 }]);
  });

  it("4. a file imported under two names: a row names its component as its instance does", () => {
    const world = makeVirtualWorld({
      "wing.arch": `plan "W" {\n  units mm\n  room id=g at (0,0) size 3000x3000\n  component pod() {\n    room id=p at (0,0) size 1000x1000\n  }\n}\n`,
    });
    const two = provenance(
      `plan "T" {\n  units mm\n  import "wing.arch" as north\n  import "wing.arch" as south\n  place north() as n at (0,0)\n  place south() as s at (10000,0)\n}\n`,
      world,
    );
    expect(two.elements.map((e) => [e.id, e.component])).toEqual([
      ["n.g", "north"],
      ["s.g", "south"],
    ]);
    expect(two.instances!.map((i) => [i.name, i.component])).toEqual([
      ["n", "north"],
      ["s", "south"],
    ]);
    const renamed = provenance(
      `plan "T" {\n  units mm\n  import "wing.arch": pod as wing\n  place wing() as q at (0,0)\n}\n`,
      world,
    );
    expect(renamed.elements.map((e) => [e.id, e.component])).toEqual([["q.p", "wing"]]);
    expect(renamed.instances!.map((i) => [i.name, i.component])).toEqual([["q", "wing"]]);
  });

  it("5. the room that picks a piece's side, and a roof's `verge`, are read", () => {
    // `against wall … in <room>` with no `side`: the room says which face.
    const twoBed = provenance(EXAMPLE_FILES["two-bed.arch"]!, EXAMPLES_WORLD);
    // `examples/two-bed.arch:44-47,56-57`: six pieces on the east run, each `in r_living`.
    const backed = twoBed.elements.filter((e) => e.relation === "against" && e.hostWallId === "exterior");
    expect(backed).toHaveLength(6);
    for (const e of backed) expect(e.on, e.id).toEqual(["r_living"]);
    // With a `side` written the room decides nothing.
    const sided = provenance(FORMS).elements.find((e) => e.relation === "against")!;
    expect(sided.on).toBeUndefined();
    const roof = provenance(`plan "R" {
  units mm
  let v = 300
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  roof overhang 500 verge v wall shell ridge x pitch 30 eaves 2400
}
`).elements.find((e) => e.kind === "roof");
    expect(roof).toMatchObject({ how: "relative", relation: "overhang", to: ["shell"], params: ["v"] });
  });

  it("6. a `place` in a component called as a macro is found", () => {
    const p = provenance(`plan "M" {
  units mm
  let dx = 3000
  component pod() {
    room at (0,0) size 2000x2000
  }
  component twin() {
    place pod() as a at (0,0)
    place pod() as b at (dx,0)
  }
  twin()
}
`);
    expect(p.instances).toEqual([
      { name: "a", component: "pod", how: "literal", rotate: 0 },
      { name: "b", component: "pod", how: "computed", params: ["dx"], rotate: 0 },
    ]);
  });

  it("8. the human line counts every storey, as it counts every storey's hints", async () => {
    const run = await runArch(["describe", "-", "--facts", "provenance"], { input: STOREYS });
    expect(run.status).toBe(0);
    const line = run.stdout.split("\n").find((l) => l.startsWith("provenance:"));
    // Two storeys of three rooms each (two written, one in the placed instance), one hint each.
    expect(line).toBe(
      "provenance: 6 element(s) on 2 storeys: 6 at written numbers, 0 computed, 0 relative, 0 derived; 0 derived wall(s); 2 room(s) a relation would place exactly (--json for the rows)",
    );
    const one = await runArch(["describe", "-", "--facts", "provenance", "--level", "1"], { input: STOREYS });
    expect(one.stdout.split("\n").find((l) => l.startsWith("provenance:"))).toBe(
      "provenance: 3 element(s): 3 at written numbers, 0 computed, 0 relative, 0 derived; 0 derived wall(s); 1 room(s) a relation would place exactly (--json for the rows)",
    );
  });
});

suite("describe --facts provenance: bounded", () => {
  it("a plan whose rows would print more than the step budget says so, and never prints them", () => {
    // One room per iteration, each naming 400 long names in a branch that is never evaluated
    // (a flat list: an expression may nest 256 deep).
    const names = Array.from({ length: 400 }, (_, i) => `a_long_binding_name_number_${i}`);
    const lets = names.map((n) => `  let ${n} = 1`).join("\n");
    const src = `plan "Big" {\n  units mm\n${lets}\n  for i in 0..2000 {\n    room at (if i < 0 { [${names.join(", ")}][0] } else { i * 3000 }, 0) size 2000x2000\n  }\n}\n`;
    const s = describe(src, { facts: ["provenance"] });
    expect(s.ok).toBe(true);
    const p = s.provenance!;
    expect(p.omitted).toBe("budget");
    expect(p.elements).toHaveLength(2000);
    const cut = p.elements.filter((e) => e.omitted === "budget");
    expect(cut.length).toBeGreaterThan(0);
    for (const e of cut) expect(e.params).toBeUndefined();
    // What was printed is within the budget: one step per character of a list.
    expect(JSON.stringify(p).length).toBeLessThan(2 * MAX_EVAL_STEPS);
  }, 30_000);
});

/**
 * The byte-identity law: the whole surface of these plans, by SHA-256, taken with this digest on
 * the tree before the fact existed (`origin/main` at 99c63f0a, and the same at 8fc0d42c). The fact is opt-in, so nothing
 * here may move because it exists.
 */
const PINS: Readonly<Record<string, string>> = {
  FORMS: "0da74f12e46923fd035aace304e0806655af61bf6a4905dc994f8412f8b35ba5",
  STOREYS: "b975fa949346c0568e12267dc524ef3080a0b0c26bfad12a3c65d62992905ba8",
  NESTED: "e9e46aba6b5a5e5a83f8452563330c56e22363da1b0a54174fd4abc75bad795f",
};

suite("describe --facts provenance: the default surface is byte-identical", () => {
  it.each(Object.keys(OWN))("%s", (name) => {
    expect(sha256(allStoreysDiagnosticsPayload(API, OWN[name]!))).toBe(PINS[name]);
  });

  it("asking for the fact only adds its key, on every storey", () => {
    for (const src of Object.values(OWN)) {
      const plain = describe(src);
      const asked = describe(src, { facts: ["provenance"] });
      // In place, so the keys keep their order.
      const drop = (o: object): object => Object.fromEntries(Object.entries(o).filter(([k]) => k !== "provenance"));
      const bare = { ...drop(asked), ...(asked.levels ? { levels: asked.levels.map(drop) } : {}) };
      expect(JSON.stringify(bare)).toBe(JSON.stringify(plain));
    }
  });
});
