/** hostile-input laws can fail — each defect a review found by reading is planted in a reader and the law that should see it goes red. */

import { describe, expect, it } from "vitest";
import { DESCRIBE_FACTS, describe as describePlan, type SceneSummary } from "../src/index.js";
import {
  argumentEcho,
  echoViolation,
  findingKey,
  growthViolation,
  moveViolations,
  movedBy,
  planIds,
  type Reader,
  runLaws,
  unknownIds,
} from "./helpers/hostile-laws.js";
import { ID_MAPS, ID_RULES } from "./tables/hostile-id-rules.js";
import { at, HOSTILE, MOVE, ORIGIN } from "./tables/hostile-inputs.js";
import { KNOWN, KNOWN_CLAIMS, knownKeys } from "./tables/hostile-known.js";

/**
 * A law that has never failed proves nothing. Each test here takes a sound reader, breaks it the
 * way a real defect did, and expects the finding. The planted defects stand in for ones that are
 * on unmerged branches or already fixed, so each says which.
 */

const row = (name: string) => HOSTILE.find((r) => r.name === name)!;
const sourceOf = (name: string): string => row(name).source(at(ORIGIN));
const all = (source: string): SceneSummary => describePlan(source, { facts: [...DESCRIBE_FACTS] });
const laws = async (reader: Reader): Promise<string[]> =>
  (await runLaws({ planted: reader })).findings.map((f) => findingKey(f).replace("planted | ", ""));

describe("planted defects are found", () => {
  it("a fact that prints the route between every pair of rooms grows faster than the plan (the exit fact, about 370 MB)", {
    timeout: 120_000,
  }, async () => {
    // Stands in for the exit fact of an unmerged branch: one line per pair of rooms, each
    // listing the rooms walked through. A sound adjacency list is the control.
    const routes: Reader = (s) => {
      const graph = describePlan(s).input_graph ?? {};
      const out: string[] = [];
      for (const from of Object.keys(graph)) {
        const prev = new Map<string, string | null>([[from, null]]);
        const queue = [from];
        for (const here of queue)
          for (const next of graph[here] ?? [])
            if (!prev.has(next)) {
              prev.set(next, here);
              queue.push(next);
            }
        for (const to of prev.keys()) {
          const path: string[] = [];
          for (let p: string | null | undefined = to; p; p = prev.get(p)) path.push(p);
          out.push(path.join(" > "));
        }
      }
      return out;
    };
    const found = await laws(routes);
    expect(found).toContain("long-chain | grows");
    expect(found).toContain("ring | grows");
    expect(await laws((s) => describePlan(s).input_graph)).toEqual([]);
  });

  it("an argument copied onto every element is over the echo bound (`acc_id_prefix`, about 520 MB)", {
    timeout: 60_000,
  }, async () => {
    // Stands in for the id prefix of an unmerged branch: the argument in front of every id.
    const prefixed = (s: string, text: string) => [...planIds(s)].map((id) => `${text}${id}`);
    expect((await argumentEcho("planted", prefixed))?.law).toBe("echoes");
    // Written once (a title, an error that quotes it), the same argument is within the bound.
    expect(await argumentEcho("planted", (s, text) => ({ title: text, ids: [...planIds(s)] }))).toBeUndefined();
  });

  it('`label ""` read as a name leaves a room with no name in the caption (fixed in this change: `src/describe/caption.ts`)', () => {
    const claim = row("empty-label").claims!.find((c) => c.name.startsWith("the caption names every room"))!;
    const source = sourceOf("empty-label");
    const d = all(source);
    expect(claim.broken(d, source)).toBeUndefined();
    // The caption as `label ?? id` wrote it.
    const before = { ...d, caption: d.caption.replace(": a (", ":  (") };
    expect(before.caption).not.toBe(d.caption);
    expect(claim.broken(before, source)).toContain(":  (");
  });

  it("a component's wall `id=north` reported as a room's edge is not an edge and not an id", () => {
    // Stands in for the review finding: the wall's id where an edge word belongs.
    const source = sourceOf("component-twice-mirrored");
    const ids = planIds(source);
    const d = all(source);
    const sound = unknownIds([{ from: "sound", value: d, ids }], ID_RULES, ID_MAPS);
    expect(sound.violations).toEqual([]);
    expect(sound.idFields).toContain("contacts.room");
    const planted = JSON.parse(JSON.stringify(d).replace('"edge":"top"', '"edge":"north"')) as unknown;
    // `contacts.edge` holds edge words only: it is checked once an id is seen there, as on the row whose rooms are named like edges.
    const edges = all(sourceOf("ids-named-like-edges"));
    const { violations } = unknownIds(
      [
        { from: "planted", value: planted, ids },
        { from: "edge-named ids", value: edges, ids: planIds(sourceOf("ids-named-like-edges")) },
      ],
      ID_RULES,
      ID_MAPS,
    );
    expect(violations).toEqual(['planted: contacts.edge = "north"']);
    const claim = row("component-twice-mirrored").claims![0]!;
    expect(claim.broken(planted as SceneSummary, source)).toContain("north");
  });

  it("the walled yard read as outdoors is the known claim, and a summary that reads it right passes", () => {
    const source = sourceOf("enclosed-courtyard");
    const claim = row("enclosed-courtyard").claims![0]!;
    expect(KNOWN_CLAIMS.map((k) => k.claim)).toContain(claim.name);
    const d = all(source);
    expect(claim.broken({ ...d, access: { ...d.access, entrances: ["front"] } }, source)).toBeUndefined();
    expect(claim.broken({ ...d, access: { ...d.access, entrances: ["yard", "front"] } }, source)).toContain("yard");
  });

  it("an id no plan has is reported, in a field the table says nothing about", () => {
    const source = sourceOf("same-label");
    const d = all(source);
    const planted = {
      ...d,
      rooms: d.rooms.map((r, i) => (i === 0 ? { ...r, adjacent: [...r.adjacent, "ghost"] } : r)),
    };
    expect(
      unknownIds([{ from: "planted", value: planted, ids: planIds(source) }], ID_RULES, ID_MAPS).violations,
    ).toEqual(['planted: rooms.adjacent = "ghost"']);
    // A field never seen with an id is not an id field: free text is not held to the law.
    expect(
      unknownIds([{ from: "text", value: { note: "ghost" }, ids: planIds(source) }], ID_RULES, ID_MAPS).violations,
    ).toEqual([]);
  });

  it("a reader that throws on one row, and one that answers differently the second time, are both reported", {
    timeout: 60_000,
  }, async () => {
    const found = await laws((s) => {
      if (s.includes('label ""')) throw new Error("empty label");
      return describePlan(s).rooms.length;
    });
    expect(found).toEqual(["empty-label | throws"]);
    let calls = 0;
    expect(await laws(() => calls++)).toContain("cjk-names | unstable");
  });

  it("a coordinate that does not move with the plan, and positions ordered as text, are both reported", {
    timeout: 60_000,
  }, async () => {
    const doubled = await laws((s) => describePlan(s).rooms.map((r) => r.bbox.x * 2));
    expect(doubled).toContain("empty-label | moved");
    // The joinery's defect in small: positions sorted as text change order when one gains a digit.
    const asText = await laws((s) =>
      describePlan(s)
        .rooms.map((r) => String(r.bbox.x - 100))
        .sort(),
    );
    expect(asText).toContain("same-label | moved-across");
    expect(asText.filter((k) => k.endsWith("| moved"))).toEqual([]);
    expect(await laws((s) => describePlan(s).rooms.map((r) => r.bbox))).toEqual([]);
  });
});

describe("the laws as arithmetic", () => {
  it("growth: linear passes, one threshold jump passes, quadratic and exponential fail", () => {
    const sizes = [8, 16, 32, 64];
    const at4 = (f: (n: number) => number) => sizes.map(f) as [number, number, number, number];
    expect(growthViolation(at4((n) => 500 + 300 * n))).toBeUndefined();
    expect(growthViolation(at4((n) => 300 * n * Math.log2(n)))).toBeUndefined();
    // Clean until 32 rooms, then a warning per room.
    expect(growthViolation(at4((n) => (n >= 32 ? 500 * n : 2)))).toBeUndefined();
    expect(growthViolation(at4((n) => 20 * n * n))).toContain("each over 3 ×");
    expect(growthViolation(at4((n) => 100 * 2 ** (n / 8)))).toContain("each over 3 ×");
    // Too small to matter: a counter gaining digits.
    expect(growthViolation([10, 11, 13, 40])).toBeUndefined();
  });

  it("echo: eight copies pass, nine fail", () => {
    const src = [8_000, 15_000, 30_000, 60_000] as const;
    const copies = (k: number) => src.map((n) => 1000 + k * n) as [number, number, number, number];
    expect(echoViolation(copies(1), src)).toBeUndefined();
    expect(echoViolation(copies(8), src)).toBeUndefined();
    expect(echoViolation(copies(9), src)).toContain("over 8 copies");
  });

  it("move: a number may stay or shift by the move along one axis, and nothing else", () => {
    expect(movedBy(0, MOVE)).toBe(true);
    expect(movedBy(MOVE.x, MOVE)).toBe(true);
    expect(movedBy(-MOVE.y, MOVE)).toBe(true);
    expect(movedBy(MOVE.x + MOVE.y, MOVE)).toBe(false);
    expect(movedBy(1, MOVE)).toBe(false);
    const a = { at: { x: 1000, y: 2000 }, text: "door at x 1000, 2 m wide", fill: "#1e2127", source_hash: "aa" };
    const b = {
      at: { x: 1000 + MOVE.x, y: 2000 + MOVE.y },
      text: `door at x ${1000 + MOVE.x}, 2 m wide`,
      fill: "#1e2127",
      source_hash: "bb",
    };
    expect(moveViolations(a, b, MOVE)).toEqual([]);
    expect(moveViolations(a, { ...b, text: "door at x 1000, 3 m wide" }, MOVE)).toEqual([
      "$.text: number 2 in the text, 2, became 3",
    ]);
    expect(moveViolations(a, { ...b, text: "window" }, MOVE)[0]).toContain("the text changed");
    expect(moveViolations({ rooms: [1, 2] }, { rooms: [1] }, MOVE)).toEqual(["$.rooms: 2 entries became 1"]);
    expect(moveViolations({ a: 1 }, { b: 1 }, MOVE)).toEqual(["$: keys a became b"]);
  });

  it("the known list names readers by exact name or prefix, and every row has its cause", () => {
    for (const k of KNOWN) expect(k.why.length).toBeGreaterThan(80);
    for (const k of KNOWN_CLAIMS) expect(k.why.length).toBeGreaterThan(80);
    const keys = knownKeys(["compile", "cli lint --profile=accessibility-advisory", "describe"]);
    expect([...keys.keys()].filter((k) => k.startsWith("describe"))).toEqual([]);
    expect(keys.has("compile | empty-label | moved-across")).toBe(true);
    expect(keys.has("compile | ring×16 | moved-across")).toBe(true);
    expect(keys.has("cli lint --profile=accessibility-advisory | long-argument | echoes")).toBe(true);
  });
});
