/**
 * The replay's metrics strip (card G4), light half: the facts are the core's own `describe()` and
 * `lint()` numbers, each shows when its stage is reached, the wording stays plain, and the replay
 * HTML carries the strip as a DOM layer (never drawn into the canvas, so the key-frame pixel
 * hashes cannot move; `e2e/replay.e2e.ts` proves that in a browser).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, describe as describePlan, lint } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, PHASE, replayFacts, storeysOf, stripAt, timeline, viewMesh } from "../src/index.js";
import type { ReplayFacts } from "../src/index.js";
import { replayHtml, replayPayload } from "../src/node.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const srcOf = (name: string) => EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
const meshOf = (name: string) => {
  const r = adaptPlan(srcOf(name), { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return buildMesh(r.scene);
};
const texts = (f: ReplayFacts, name: string, t: number) => stripAt(f, timeline(meshOf(name)), t).map((i) => i.text);

describe("replayFacts", () => {
  it("reads laneway-house's numbers from describe() and lint(), nothing of its own", () => {
    const src = srcOf("laneway-house.arch");
    const d = describePlan(src, { world: WORLD });
    const f = replayFacts(src, { world: WORLD, storeys: storeysOf(meshOf("laneway-house.arch")) }) as ReplayFacts;
    expect(f).toEqual({
      rooms: d.totals.rooms,
      doors: d.totals.doors,
      windows: d.totals.windows,
      areaCentre: d.totals.floor_area_m2,
      areaNet: d.totals.net_floor_area_m2,
      warnings: lint(src, { world: WORLD }).filter((x) => x.severity === "warning").length,
    });
    expect(f.storeys).toBeUndefined();
  });

  it("two-storey: the combined view sums the storeys, a storey view reads its own", () => {
    const src = srcOf("two-storey.arch");
    const d = describePlan(src, { world: WORLD });
    const levels = d.levels ?? [];
    expect(levels.length).toBe(2);
    const all = replayFacts(src, { world: WORLD, storeys: storeysOf(meshOf("two-storey.arch")) }) as ReplayFacts;
    expect(all.storeys).toBe(2);
    expect(all.rooms).toBe(levels.reduce((a, l) => a + l.totals.rooms, 0));
    expect(all.doors).toBe(levels.reduce((a, l) => a + l.totals.doors, 0));
    expect(all.areaCentre).toBeCloseTo(
      levels.reduce((a, l) => a + l.totals.floor_area_m2, 0),
      2,
    );
    const two = replayFacts(src, {
      world: WORLD,
      storeys: storeysOf(meshOf("two-storey.arch")),
      view: 2,
    }) as ReplayFacts;
    expect(two.storeys).toBeUndefined();
    expect(two.rooms).toBe(levels[1]?.totals.rooms);
    expect(two.areaNet).toBe(levels[1]?.totals.net_floor_area_m2);
  });

  // Red-team round 1: a level with nothing to raise (a `dim` only) is absent from the replay's
  // storeys, so storey 2 of the replay is LEVEL 3 and must say level 3's numbers.
  const EMPTY_LEVEL = `plan "Empty level" {
  units mm
  grid 50
  height 2700
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=a at (0,0) size 6000x4000 label "Living" uses living
    door id=d on shell at 1000 width 900
  }
  level 2 "Roof deck" {
    dim (0,0)->(6000,0) offset 500
  }
  level 3 "Top" {
    wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    wall id=p partition thickness 100 { (2000,0) (2000,3000) }
    room id=b at (0,0) size 2000x3000 label "Bed" uses bedroom
    room id=c at (2000,0) size 2000x3000 label "Bath" uses bath
    door id=d2 on p at 1500 width 800
    window id=w on shell at 1000 width 900
  }
}
`;
  it("a storey view matches on the level number, not the index into the core's levels", () => {
    const r = adaptPlan(EMPTY_LEVEL);
    if (!r.ok) throw new Error(r.refusal.code);
    const storeys = storeysOf(buildMesh(r.scene));
    expect(storeys).toEqual([1, 3]);
    const levels = describePlan(EMPTY_LEVEL).levels ?? [];
    const top = levels.find((l) => l.level === 3)?.totals;
    const view2 = replayFacts(EMPTY_LEVEL, { storeys, view: 2 }) as ReplayFacts;
    expect(view2.rooms).toBe(2);
    expect(view2.rooms).toBe(top?.rooms);
    expect(view2.windows).toBe(1);
    expect(view2.areaCentre).toBe(top?.floor_area_m2);
    expect(replayFacts(EMPTY_LEVEL, { storeys, view: 1 })?.rooms).toBe(1);
    // The combined view counts the storeys the replay shows (2), not the core's levels (3).
    const all = replayFacts(EMPTY_LEVEL, { storeys }) as ReplayFacts;
    expect(all.storeys).toBe(2);
    expect(all.rooms).toBe(3);
    // A view with no storey behind it has no facts: never another storey's.
    expect(replayFacts(EMPTY_LEVEL, { storeys, view: 3 })).toBeUndefined();
  });

  it("warnings follow the shown level, not the whole plan", () => {
    const src = srcOf("two-storey.arch");
    const storeys = storeysOf(meshOf("two-storey.arch"));
    const w = lint(src, { world: WORLD }).filter((x) => x.severity === "warning");
    const total = replayFacts(src, { world: WORLD, storeys }) as ReplayFacts;
    const parts = [1, 2].map((v) => (replayFacts(src, { world: WORLD, storeys, view: v }) as ReplayFacts).warnings);
    expect(total.warnings).toBe(w.length);
    expect(parts[0]! + parts[1]!).toBe(w.length);
  });

  it("a warning on one storey counts in that storey's view only (the combined view has it too)", () => {
    const level = (n: number, window: string) => `level ${n} {
    wall id=s${n} exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
    room id=r${n} at (0,0) size 5000x4000 label "Bed ${n}" uses bedroom
    door id=d${n} on r${n}.bottom at center width 900 swing into r${n}
    ${window}
  }`;
    const src = `plan "w" {
  units mm
  ${level(1, "")}
  ${level(2, "window on r2.top width 1500")}
}`;
    const storeys = [1, 2];
    const at = (view?: 1 | 2) => (replayFacts(src, { world: WORLD, storeys, view }) as ReplayFacts).warnings;
    expect(at(1)).toBeGreaterThan(at(2));
    expect(at()).toBe(at(1) + at(2));
  });

  it("is undefined for a plan the core does not resolve", () => {
    expect(replayFacts("room a at (0,0) size", { world: WORLD, storeys: [1] })).toBeUndefined();
  });
});

describe("stripAt", () => {
  const facts: ReplayFacts = { rooms: 3, doors: 1, windows: 4, areaCentre: 48.75, areaNet: 45.05, warnings: 0 };

  it("shows each number when its stage is reached, and never takes one back", () => {
    const events = timeline(meshOf("laneway-house.arch"));
    const first = (stage: string) =>
      Math.min(...events.filter((e) => e.stage === stage && !e.hidden).map((e) => e.appear));
    const at = (t: number) => stripAt(facts, events, t).map((i) => i.id);
    expect(at(0)).toEqual([]);
    expect(at(first("rooms"))).toEqual(["rooms", "area-net", "area-centre"]);
    expect(at(first("openings") - 1e-6)).not.toContain("doors");
    expect(at(first("openings"))).toEqual(["rooms", "area-net", "area-centre", "doors", "windows"]);
    expect(at(PHASE.svgIn - 1e-6)).not.toContain("warnings");
    expect(at(PHASE.svgIn)).toEqual(["rooms", "area-net", "area-centre", "doors", "windows", "warnings"]);
    let seen = 0;
    for (let i = 0; i <= 200; i++) {
      const n = at(i / 200).length;
      expect(n).toBeGreaterThanOrEqual(seen);
      seen = n;
    }
  });

  it("labels each area with its convention and uses plain words", () => {
    expect(texts(facts, "laneway-house.arch", 1)).toEqual([
      "3 rooms",
      "floor area 45.05 m² (net)",
      "floor area 48.75 m² (to wall centre lines)",
      "1 door",
      "4 windows",
      "no warnings",
    ]);
    expect(texts({ ...facts, areaNet: undefined, warnings: 2, storeys: 1 }, "laneway-house.arch", 1)).toEqual([
      "1 storey",
      "3 rooms",
      "floor area 48.75 m² (to wall centre lines)",
      "1 door",
      "4 windows",
      "2 warnings",
    ]);
    // The growth bans: no score, no pass counts, no percentages, no verdict words.
    const all = texts({ ...facts, storeys: 2, warnings: 3 }, "laneway-house.arch", 1).join(" ");
    expect(all).not.toMatch(/score|pass|%|clash|verified|compliant|checks?\b/i);
  });

  it("is a pure function of the facts, the events and t", () => {
    const events = timeline(meshOf("two-storey.arch"));
    expect(stripAt(facts, events, 0.7)).toEqual(stripAt(facts, events, 0.7));
    const src = readFileSync(join(HERE, "../src/replay/strip.ts"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toMatch(/Date\.now|new Date|Math\.random|performance\.now|requestAnimationFrame/);
  });
});

describe("the replay HTML carries the strip as a DOM layer", () => {
  it("has a strip element and its facts only when given facts; the canvas is the same either way", async () => {
    const src = srcOf("laneway-house.arch");
    const mesh = meshOf("laneway-house.arch");
    const svg = compile(src, { world: WORLD }).svg;
    const facts = replayFacts(src, { world: WORLD, storeys: storeysOf(mesh) }) as ReplayFacts;
    const bare = await replayHtml(mesh, { title: "L", svg });
    const withFacts = await replayHtml(mesh, { title: "L", svg, facts });
    expect(bare).not.toContain('id="archlang-replay-strip"');
    expect(withFacts).toContain('id="archlang-replay-strip"');
    expect(withFacts).toContain('id="archlang-replay-stage"');
    // The payload gains only `facts`: the geometry and the event table are untouched.
    const a = replayPayload(mesh, { title: "L", svg });
    const b = replayPayload(mesh, { title: "L", svg, facts });
    expect({ ...b, facts: undefined }).toEqual({ ...a, facts: undefined });
    expect(b.facts).toEqual(facts);
    expect(replayPayload(viewMesh(mesh, 1), { title: "L", svg }).events).toEqual(a.events);
  }, 60_000);
});

describe("rooms and other spaces (#2458)", () => {
  /** One storey of 3 x 3 m cells in a row, each `label "X" uses …` as given. */
  const storey = (n: number, cells: readonly string[]) => `level ${n} {
    wall id=s${n} exterior thickness 200 { (0,0) (${cells.length * 3000},0) (${cells.length * 3000},3000) (0,3000) close }
    ${cells.map((c, i) => `room id=r${n}_${i} at (${i * 3000},0) size 3000x3000 ${c}`).join("\n    ")}
  }`;
  const plan = (...levels: (readonly string[])[]) => `plan "spaces" {
  units mm
  ${levels.map((c, i) => storey(i + 1, c)).join("\n  ")}
}`;
  const line = (src: string, view?: number) => {
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const mesh = buildMesh(r.scene);
    const facts = replayFacts(src, {
      world: WORLD,
      storeys: storeysOf(mesh),
      ...(view ? { view } : {}),
    }) as ReplayFacts;
    return { facts, texts: stripAt(facts, timeline(mesh), 1).map((i) => i.text) };
  };
  const about = (texts: readonly string[]) => texts.filter((t) => /room|space/.test(t));
  const uses = (u: string, n: number) => Array.from({ length: n }, () => `label "${u}" uses ${u}`);

  it("splits the house of the issue: 25 room elements are 10 rooms and 15 other spaces", () => {
    const src = plan(
      [...uses("circulation", 1), ...uses("storage", 2), ...uses("utility", 2)],
      [
        ...uses("bedroom", 1),
        ...uses("circulation", 1),
        ...uses("bath", 2),
        ...uses("kitchen", 1),
        ...uses("storage", 3),
      ],
      [...uses("bedroom", 3), ...uses("circulation", 2), ...uses("kitchen", 1), ...uses("storage", 3)],
      [...uses("bedroom", 2), ...uses("circulation", 1)],
    );
    const { facts, texts } = line(src);
    expect(facts.rooms).toBe(25);
    expect(facts.otherSpaces).toEqual({ count: 15, kinds: { hall: 5, storage: 8, utility: 2 } });
    expect(texts.slice(0, 5)).toEqual([
      "4 storeys",
      "10 rooms",
      "15 other spaces (halls, storage, utility)",
      expect.stringMatching(/^floor area [\d.]+ m² \(net, all spaces\)$/),
      "floor area 225 m² (to wall centre lines, all spaces)",
    ]);
  });

  it("a storey view counts that storey's spaces only", () => {
    const src = plan(
      [...uses("living", 2), ...uses("garage", 1)],
      [...uses("bedroom", 2), ...uses("hall", 1)],
      uses("bedroom", 1),
    );
    expect(about(line(src).texts).slice(0, 2)).toEqual(["5 rooms", "2 other spaces (hall, garage)"]);
    expect(about(line(src, 1).texts).slice(0, 2)).toEqual(["2 rooms", "1 other space (garage)"]);
    expect(about(line(src, 2).texts).slice(0, 2)).toEqual(["2 rooms", "1 other space (hall)"]);
    expect(about(line(src, 3).texts)).toEqual(["1 room"]);
  });

  it("a plan without `level` blocks is split too, and the brackets keep one order", () => {
    const src = `plan "flat" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (18000,0) (18000,3000) (0,3000) close }
  ${["garage", "utility", "storage", "entry", "hall", "living"].map((u, i) => `room id=r${i} at (${i * 3000},0) size 3000x3000 label "R${i}" uses ${u}`).join("\n  ")}
}`;
    expect(about(line(src).texts).slice(0, 2)).toEqual([
      "1 room",
      "5 other spaces (hall, entry, storage, utility, garage)",
    ]);
  });

  it("a room with several uses is an other space only when all of them are", () => {
    const src = plan([
      'label "A" uses kitchen storage',
      'label "B" uses storage utility',
      'label "C" uses hall circulation',
    ]);
    const { facts, texts } = line(src);
    expect(facts.otherSpaces).toEqual({ count: 2, kinds: { hall: 1, storage: 1, utility: 1 } });
    expect(about(texts).slice(0, 2)).toEqual(["1 room", "2 other spaces (hall, storage, utility)"]);
  });

  it("reads the use off the label where none is written, and a room with no use at all stays a room", () => {
    const src = plan(['label "Hall"', 'label "Entry"', 'label "Xyzzy"']);
    expect(describePlan(src).levels?.[0]?.rooms.map((r) => r.uses)).toEqual([["hall"], ["entry"], []]);
    expect(about(line(src).texts).slice(0, 2)).toEqual(["1 room", "2 other spaces (hall, entry)"]);
  });

  it("a plan of other spaces only never says 0 rooms", () => {
    expect(about(line(plan(uses("garage", 1))).texts).slice(0, 1)).toEqual(["1 space (garage)"]);
    const two = line(plan([...uses("garage", 2), ...uses("storage", 1)])).texts;
    expect(about(two)[0]).toBe("3 spaces (storage, garages)");
    expect(two.join(" ")).not.toMatch(/\brooms?\b/);
    expect(two.join(" ")).toMatch(/\(net, all spaces\).*\(to wall centre lines, all spaces\)/);
  });

  it("a plan with no other space keeps its facts and its line", () => {
    const { facts, texts } = line(plan([...uses("living", 1), ...uses("bath", 1)]));
    expect(facts).not.toHaveProperty("otherSpaces");
    expect(texts).toEqual([
      "2 rooms",
      "floor area 16.24 m² (net)",
      "floor area 18 m² (to wall centre lines)",
      "0 doors",
      "0 windows",
      `${facts.warnings} warnings`, // the lint rules' count, which a new rule may change
    ]);
  });

  it("other spaces show with the rooms, not before", () => {
    const src = plan([...uses("living", 1), ...uses("hall", 1)]);
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const events = timeline(buildMesh(r.scene));
    const { facts } = line(src);
    const shown = Math.min(...events.filter((e) => e.stage === "rooms" && !e.hidden).map((e) => e.appear));
    expect(stripAt(facts, events, shown - 1e-6).map((i) => i.id)).toEqual([]);
    expect(stripAt(facts, events, shown).map((i) => i.id)).toEqual([
      "rooms",
      "other-spaces",
      "area-net",
      "area-centre",
    ]);
  });
});
