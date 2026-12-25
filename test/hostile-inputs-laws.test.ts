/** hostile-input laws can fail — each defect a review found by reading is planted in a reader and the law that should see it goes red. */

import { describe, expect, it } from "vitest";
import { compile, DESCRIBE_FACTS, describe as describePlan, resolvePlan, type SceneSummary } from "../src/index.js";
import {
  argumentEcho,
  echoViolation,
  findingKey,
  fruitful,
  growthViolation,
  moveViolations,
  movedBy,
  observe,
  planIds,
  planWords,
  type Reader,
  reorderViolations,
  runLaws,
  substantial,
  uncatalogued,
  unknownIds,
} from "./helpers/hostile-laws.js";
import { cliFruitful, cliReaders } from "./tables/hostile-cli.js";
import { ID_MAPS, ID_RULES } from "./tables/hostile-id-rules.js";
import { ACROSS, at, BAD, HOSTILE, MOVE, ORIGIN } from "./tables/hostile-inputs.js";
import { KNOWN, KNOWN_CLAIMS, knownKeys, reorders, staleKnown } from "./tables/hostile-known.js";
import { RELATIVE_FIELDS } from "./tables/hostile-move-rules.js";
import { factReaders, READERS } from "./tables/hostile-subjects.js";

/**
 * A law that has never failed proves nothing. Each test here takes a sound reader, breaks it the
 * way a real defect did, and expects the finding. The planted defects stand in for ones that are
 * on unmerged branches or already fixed, so each says which.
 */

const row = (name: string) => HOSTILE.find((r) => r.name === name)!;
const sourceOf = (name: string): string => row(name).source(at(ORIGIN));
const all = (source: string): SceneSummary => describePlan(source, { facts: [...DESCRIBE_FACTS] });
const laws = async (reader: Reader): Promise<string[]> =>
  (await runLaws({ planted: reader }, { relative: (field) => field in RELATIVE_FIELDS })).findings.map((f) =>
    findingKey(f).replace("planted | ", ""),
  );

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
    const words = planWords(source);
    const sound = unknownIds([{ from: "sound", value: d, ids, words }], ID_RULES, ID_MAPS);
    expect(sound.violations).toEqual([]);
    expect(sound.idFields).toContain("contacts.room");
    const planted = JSON.parse(JSON.stringify(d).replace('"edge":"top"', '"edge":"north"')) as unknown;
    // `contacts.edge` holds edge words only: it is checked once an id is seen there, as on the row whose rooms are named like edges.
    const edges = all(sourceOf("ids-named-like-edges"));
    const { violations } = unknownIds(
      [
        { from: "planted", value: planted, ids, words },
        {
          from: "edge-named ids",
          value: edges,
          ids: planIds(sourceOf("ids-named-like-edges")),
          words: planWords(sourceOf("ids-named-like-edges")),
        },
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

  it("a reader that answers with the plan's old position is reported: a position that did not move is not a move", {
    timeout: 60_000,
  }, async () => {
    // What a reader does that keeps its first answer: every later plan gets the first plan's rooms.
    const first = describePlan(sourceOf("same-label")).rooms.map((r) => r.bbox);
    const stale = await laws(() => first);
    expect(stale).toContain("same-label | moved");
    expect(stale).toContain("same-label | moved-across");
    expect(moveViolations({ at: { x: 5, y: 7 } }, { at: { x: 5, y: 7 } }, MOVE)).toEqual([
      `$.at.x: 5 became 5, not ${5 + MOVE.x} (the plan moved ${MOVE.x} along x)`,
      `$.at.y: 7 became 7, not ${7 + MOVE.y} (the plan moved ${MOVE.y} along y)`,
    ]);
    // An x that moved along y is a swapped axis, not a move.
    expect(moveViolations({ x: 5 }, { x: 5 + MOVE.y }, MOVE)).toHaveLength(1);
    // A size, or a field the table lists as measured from something that moves, may stay.
    expect(
      moveViolations({ w: 5, step: { x: 5 } }, { w: 5, step: { x: 5 } }, MOVE, { relative: (f) => f === "step.x" }),
    ).toEqual([]);
  });

  it("the second of two calls is not the first one's memo: every cache is cleared between them", async () => {
    const source = sourceOf("same-label");
    // The resolved plan is memoised: two calls in a row hand back the same object.
    expect(resolvePlan(source).ir).toBe(resolvePlan(source).ir);
    const seen: unknown[] = [];
    await observe(() => {
      seen.push(resolvePlan(source).ir);
      return 1;
    });
    expect(seen).toHaveLength(2);
    expect(seen[1]).not.toBe(seen[0]);
  });

  it("a reader known to reorder is still held to the move with every list sorted, and a lost point fails that", () => {
    expect(reorders("compile")).toBe(true);
    expect(reorders("describe")).toBe(false);
    const ring = (o: number) => ({
      d: `M ${o},${o} L ${o + 10},${o} L ${o + 10},${o + 10} Z`,
      pts: [{ x: o }, { x: o + 10 }],
    });
    const there = ACROSS.x;
    // The same loop from another corner, the other way round.
    const turned = {
      d: `M ${10 + there},${10 + there} L ${10 + there},${there} L ${there},${there} Z`,
      pts: [{ x: 10 + there }, { x: there }],
    };
    expect(moveViolations(ring(0), turned, ACROSS).length).toBeGreaterThan(0);
    expect(reorderViolations(ring(0), turned, ACROSS)).toEqual([]);
    // One point short, one coordinate somewhere else, one word different: each fails.
    expect(
      reorderViolations(ring(0), { ...turned, d: `M ${there},${there} L ${10 + there},${there} Z` }, ACROSS),
    ).toHaveLength(1);
    expect(reorderViolations(ring(0), { ...turned, pts: [{ x: 10 + there }, { x: there + 3 }] }, ACROSS)[0]).toContain(
      "neither kept nor moved",
    );
    expect(reorderViolations(ring(0), { ...turned, d: turned.d.replace("Z", "z") }, ACROSS)).toHaveLength(1);
  });

  it("a code the catalogue does not have, in the answer to a source that cannot be drawn, is reported", {
    timeout: 60_000,
  }, async () => {
    const found = await laws((s) =>
      compile(s).errors.length > 0 ? { diagnostics: [{ code: "E_NOT_IN_THE_CATALOGUE" }] } : 1,
    );
    expect(found.filter((k) => k.endsWith("| uncatalogued")).sort()).toEqual(
      BAD.filter((b) => !b.heavy)
        .map((b) => `${b.name} | uncatalogued`)
        .sort(),
    );
    expect([...uncatalogued({ a: [{ code: "E_PARSE" }, { code: "W_NO_SUCH" }], code: "not a code" })]).toEqual([
      "W_NO_SUCH",
    ]);
    // A throw on a source that cannot be drawn is the same finding as a throw on one that can.
    const thrower = await laws((s) => {
      if (compile(s).errors.length > 0) throw new TypeError("no plan to read");
      return 1;
    });
    expect(thrower).toEqual(BAD.filter((b) => !b.heavy).map((b) => `${b.name} | throws`));
  });

  it("a run that is refused every time is seen: it answers no row", { timeout: 60_000 }, async () => {
    const refused = await runLaws({ planted: () => ({ ok: false, error: "no such let" }) });
    expect(refused.answered.get("planted")).toEqual([]);
    const empty = await runLaws({ planted: () => [[], { meetings: [] }] });
    expect(empty.answered.get("planted")).toEqual([]);
    const works = await runLaws({ planted: (s) => describePlan(s).rooms.length });
    expect(works.answered.get("planted")!.length).toBeGreaterThanOrEqual(HOSTILE.length);
    expect(substantial([[], {}, "", null, false])).toBe(false);
    expect(substantial([[], { n: 0 }])).toBe(true);
    expect(fruitful({ ok: false, diagnostics: [{ code: "E_SET_OVERRIDE" }] })).toBe(false);
    // The CLI's reading: a usage error and a refusal are not work done, whatever they print.
    expect(cliFruitful({ status: 3, stdout: "", stderr: "error: `-o -` streams a single drawing", files: {} })).toBe(
      false,
    );
    expect(cliFruitful({ status: 0, stdout: "", stderr: "", files: {} })).toBe(false);
    expect(cliFruitful({ status: 0, stdout: "<svg/>", stderr: "", files: {} })).toBe(true);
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
    // A square under a larger linear part never triples a step; what it adds beyond linear still quadruples.
    const hidden = at4((n) => 3000 * n + 20 * n * n);
    expect(hidden[3] - hidden[2]).toBeLessThan(3 * (hidden[2] - hidden[1]));
    expect(growthViolation(hidden)).toContain("beyond twice the step before");
    // `repair()`'s notes before its fix, and after: the fix is what makes the difference.
    expect(growthViolation([2359, 5590, 15510, 49264])).toBeDefined();
    expect(growthViolation([2359, 4705, 9248, 18394])).toBeUndefined();
    // One jump in the excess (adjacency that begins at 32 rooms), then linear again.
    expect(growthViolation(at4((n) => 300 * n + (n >= 32 ? 40 * n : 0)))).toBeUndefined();
    // Output that shrinks as the plan grows (a fixed-width preview) has no growth to judge.
    expect(growthViolation([3738, 3466, 3020, 2611])).toBeUndefined();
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
    expect(keys.has("compile | ring×8 | moved-across")).toBe(true);
    expect(keys.has("cli lint --profile=accessibility-advisory | long-argument | echoes")).toBe(true);
  });

  it("every known finding names the card that will fix it", () => {
    for (const k of [...KNOWN, ...KNOWN_CLAIMS])
      expect(k.card, k.why.slice(0, 40)).toMatch(/^[A-Z]{2,3}\d+(\.\d+[a-z]?)*$/);
  });

  it("no known finding names a reader that is gone (the MCP readers are checked beside the server)", () => {
    const names = [...Object.keys(READERS), ...Object.keys(factReaders()), ...cliReaders().readers.map((r) => r.name)];
    expect(staleKnown(names, (p) => !p.startsWith("mcp "))).toEqual([]);
    // The check itself: a reader that was renamed leaves its pattern behind.
    expect(
      staleKnown(
        names.filter((n) => n !== "toDxf"),
        () => true,
      ),
    ).toContain("toDxf");
  });
});
