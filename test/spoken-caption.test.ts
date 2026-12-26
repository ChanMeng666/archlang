/**
 * The accessible drawing's `<desc>` is read aloud, so it names no element by its id (backlog A.3):
 * a way in is "the door to Hall", an unnamed room is "Room 1" as its control's `aria-label` says.
 * `describe().caption`, the agent-facing field, keeps the ids, and every figure is the same in both.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { compileWithoutErrorCard } from "../src/compile-memo.js";
import { captionsIn } from "../src/describe/caption.js";
import { compile, describe as describePlan, resolve, toScene } from "../src/index.js";
import { parse } from "../src/parser.js";
import { toScene as drawnUnspoken } from "../src/scene-plain.js";
import { corpusFiles } from "./helpers/corpus.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { balconyWays, descOf, spokenCaption } from "./helpers/spoken-caption.js";
import { worldFor } from "./helpers/world.js";

const WALLS = `  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }`;
const UNNAMED = `plan "U" {
  units mm
${WALLS}
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000 label "Bed"
  room id=c at (6000,0) size 10x10
  door id=d_front at (1500,4000) width 900 wall s hinge left swing in
  opening id=o_side at (6000,2000) width 900 wall s
  door id=d_in at (3000,2000) width 900 wall p hinge left swing in
}`;

describe("the spoken caption", () => {
  it("names each way in by its kind and the room it leads to, and an unnamed room by its number", () => {
    const { svg } = compile(UNNAMED, { noCache: true, accessible: true, annotate: true });
    expect(descOf(svg)).toBe(
      '"U" — a 3-room floor plan, 24 m² on room outlines total: Room 1 (10.83 m² net), Bed (10.83 m² net), Room 2 (0 m²); 2 doors, entrances via the door to Room 1, the opening to Bed.',
    );
    // The same numbers the rooms' controls carry, so the sentence and the controls agree by ear.
    const labels = [...svg.matchAll(/aria-label="(Room[^"]*)"/g)].map((m) => m[1]);
    expect(labels).toEqual(["Room 1", "Room Bed", "Room 2"]);
  });

  it("leaves describe()'s caption with the ids an agent addresses", () => {
    const caption = describePlan(UNNAMED, { captionAreaBasis: true }).caption;
    expect(caption).toBe(
      '"U" — a 3-room floor plan, 24 m² on room outlines total: a (10.83 m² net), Bed (10.83 m² net), c (0 m²); 2 doors, entrances via d_front, o_side.',
    );
  });

  it("says more than two ways in as the caption does: two, then the count of the rest", () => {
    const src = UNNAMED.replace(
      "  door id=d_in",
      "  door id=d_back at (4500,0) width 900 wall s hinge left swing in\n  door id=d_in",
    );
    expect(describePlan(src).caption).toContain("entrances via d_front, d_back, and 1 more.");
    expect(descOf(compile(src, { noCache: true, accessible: true }).svg)).toContain(
      "entrances via the door to Room 1, the door to Bed, and 1 more.",
    );
  });

  it("an authored accDescr is still the whole description", () => {
    const src = UNNAMED.replace("units mm", 'accDescr "d_front is the way in"');
    expect(descOf(compile(src, { noCache: true, accessible: true }).svg)).toBe("d_front is the way in");
  });

  it("on every storey of a building, each page's own way in", () => {
    const src = `plan "H" {
  level 1 "Ground" {
${WALLS}
    room id=a at (0,0) size 3000x4000 label "Hall"
    room id=b at (3000,0) size 3000x4000
    door id=front at (1500,4000) width 900 wall s hinge left swing in
  }
  level 2 {
${WALLS}
    room id=c at (0,0) size 3000x4000
    room id=d at (3000,0) size 3000x4000 label "Den"
    door id=balcony at (4500,0) width 900 wall s hinge left swing in
  }
}`;
    const pages = compile(src, { noCache: true, accessible: true }).pages!.map((p) => descOf(p.svg));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("entrance via the door to Hall): Hall (");
    expect(pages[0]).toContain("), Room 1 (");
    // The count of unnamed rooms starts again on each storey, as each page's controls do.
    expect(pages[1]).toContain("entrance via the door to Den): Room 1 (");
    const captions = describePlan(src, { captionAreaBasis: true }).levels!.map((l) => l.caption);
    expect(captions[0]).toContain("entrance via front)");
    expect(captions[1]).toContain("entrance via balcony)");
  });

  it("an empty label names nothing: the room is numbered as its control is", () => {
    const src = UNNAMED.replace("size 3000x4000\n", 'size 3000x4000 label ""\n');
    const { svg } = compile(src, { noCache: true, accessible: true, annotate: true });
    expect(descOf(svg)).toBe(
      '"U" — a 3-room floor plan, 24 m² on room outlines total: Room 1 (10.83 m² net), Bed (10.83 m² net), Room 2 (0 m²); 2 doors, entrances via the door to Room 1, the opening to Bed.',
    );
    expect([...svg.matchAll(/aria-label="(Room[^"]*)"/g)].map((m) => m[1])).toEqual(["Room 1", "Room Bed", "Room 2"]);
    expect(descOf(svg)).not.toContain(" to .");
  });

  it("says ways in of one kind into one room once, with their number", () => {
    const src = `plan "U" {
  units mm
${WALLS}
  room id=a at (0,0) size 3000x4000 label "Hall"
  room id=b at (3000,0) size 3000x4000 label "Den"
  door id=d1 at (1500,4000) width 900 wall s hinge left swing in
  door id=d2 at (1500,0) width 900 wall s hinge left swing in
  door id=d3 at (4500,0) width 900 wall s hinge left swing in
  opening id=o1 at (6000,2000) width 900 wall s
  opening id=o2 at (4500,4000) width 900 wall s
}`;
    const said = (s: string): string => descOf(compile(s, { noCache: true, accessible: true }).svg);
    // Five ways in: two doors to Hall, one to Den, then the two openings counted.
    expect(said(src)).toContain("3 doors, entrances via two doors to Hall, the door to Den, and 2 more.");
    expect(describePlan(src).caption).toContain("entrances via d1, d2, and 3 more.");
    // Only the pair: still plural, one group.
    const pair = src.replace(/\n {2}door id=d3[^\n]*/, "").replace(/\n {2}opening[^\n]*/g, "");
    expect(said(pair)).toContain("2 doors, entrances via two doors to Hall.");
    // A door and an opening into one room are different things to walk through.
    const mixed = `${src
      .replace(/\n {2}door id=d[23][^\n]*/g, "")
      .replace(/\n {2}opening id=o[12][^\n]*/g, "")
      .slice(0, -1)}  opening id=o3 at (0,2000) width 900 wall s\n}`;
    expect(said(mixed)).toContain("entrances via the door to Hall, the opening to Hall.");
  });

  it("tells rooms apart by id: two rooms of one name are said to be two rooms", () => {
    const two = (a: string, b: string, more = ""): string => `plan "U" {
  units mm
${WALLS}
  room id=a at (0,0) size 3000x4000${a}
  room id=b at (3000,0) size 3000x4000${b}
  door id=d1 at (1500,4000) width 900 wall s hinge left swing in
  door id=d2 at (4500,0) width 900 wall s hinge left swing in
${more}}`;
    const said = (src: string): string => {
      const c = compile(src, { noCache: true, accessible: true });
      expect(c.errors).toEqual([]);
      return descOf(c.svg);
    };
    // One door each into two rooms both called Studio: never "two doors to Studio".
    const studios = said(two(' label "Studio"', ' label "Studio"'));
    expect(studios).toContain("2 doors, entrances via a door to each of two rooms called Studio.");
    expect(studios).not.toContain("two doors to Studio");
    // One of them has a second door: the doors and the rooms are both counted.
    expect(
      said(
        two(' label "Studio"', ' label "Studio"', "  door id=d3 at (1500,0) width 900 wall s hinge left swing in\n"),
      ),
    ).toContain("3 doors, entrances via three doors to two rooms called Studio.");
    // A label that reads like a number the compiler gives: `Room 1` written by hand, beside a
    // room with no name, which is also `Room 1`. Two rooms, said as two.
    expect(said(two(' label "Room 1"', ""))).toContain("entrances via a door to each of two rooms called Room 1.");
    // Openings take `an`.
    const openings = two(' label "Studio"', ' label "Studio"').replace(
      /door id=(d\d) ([^\n]*) hinge left swing in/g,
      "opening id=$1 $2",
    );
    expect(said(openings)).toContain("entrances via an opening to each of two rooms called Studio.");
    // Different names stay two phrases.
    expect(said(two(' label "Hall"', ' label "Den"'))).toContain("entrances via the door to Hall, the door to Den.");
  });

  it("a door onto a balcony is no way in, by the privacy rules' own test", () => {
    const src = (balcony: string): string => `plan "B" {
  units mm
${WALLS}
  room id=a at (0,0) size 3000x4000 label "Hall"
  room id=b at (3000,0) size 3000x4000 label "Den"
  door id=front at (1500,4000) width 900 wall s hinge left swing in
  door id=out at (4500,0) width 900 wall s hinge left swing in
${balcony}}`;
    const BALCONY = "  outdoor balcony at (3000,-1500) size 3000x1500\n";
    const with_ = compile(src(BALCONY), { noCache: true, accessible: true });
    expect(with_.errors).toEqual([]);
    expect(balconyWays(src(BALCONY))).toEqual([new Set(["out"])]);
    // describe() still lists both doors to the outside; the sentence read aloud names the way in.
    expect(describePlan(src(BALCONY)).caption).toContain("entrances via front, out.");
    expect(descOf(with_.svg)).toContain("2 doors, entrance via the door to Hall.");
    // Without the balcony the same door is a way in.
    expect(descOf(compile(src(""), { noCache: true, accessible: true }).svg)).toContain(
      "entrances via the door to Hall, the door to Den.",
    );
    // A storey whose only door opens onto a balcony has no way in to say.
    const only = src(BALCONY).replace(/\n {2}door id=front[^\n]*/, "");
    expect(describePlan(only).caption).toContain("1 door, entrance via out.");
    const onlyDesc = descOf(compile(only, { noCache: true, accessible: true }).svg);
    expect(onlyDesc.endsWith("; 1 door.")).toBe(true);
    expect(onlyDesc).not.toContain("entrance");
  });

  it("the words are handed in: compile() and the public toScene have them, the compile path does not", () => {
    // `compileWithoutErrorCard` is the playground's compile (`src/compile-path.ts`). It is handed the
    // caption without the words, describe()'s, by the playground's a11y switch, and nothing by the embed page.
    const plain = (opts: { accessible?: boolean } = {}) =>
      compileWithoutErrorCard(UNNAMED, opts, undefined, captionsIn());
    const caption = describePlan(UNNAMED, { captionAreaBasis: true }).caption;
    const spoken = descOf(compile(UNNAMED, { accessible: true }).svg);
    expect(spoken).not.toBe(caption);
    // The two share one memo; an accessible result of one is never served as the other's.
    const bare = () => descOf(compileWithoutErrorCard(UNNAMED, { accessible: true }).svg);
    for (let i = 0; i < 2; i++) {
      expect(descOf(plain({ accessible: true }).svg)).toBe(caption);
      expect(descOf(compile(UNNAMED, { accessible: true }).svg)).toBe(spoken);
      expect(bare()).toBe("");
    }
    // Without either option the two are one result, as before.
    expect(compileWithoutErrorCard(UNNAMED).svg).toBe(compile(UNNAMED).svg);
    // The public toScene is compile()'s Scene; the builder the internals call draws without words.
    const ir = resolve(parse(UNNAMED).plan!).ir;
    expect(toScene(ir, { accessible: true }).caption).toBe(spoken);
    expect(drawnUnspoken(ir, { accessible: true }).caption).toBe(caption);
    const dims = resolve(parse(UNNAMED.replace("units mm", "units mm\n  dims auto")).plan!).ir;
    expect(toScene(dims, { annotate: true }).nodes.some((n) => n.spoken !== undefined)).toBe(true);
    expect(drawnUnspoken(dims, { annotate: true }).nodes.some((n) => n.spoken !== undefined)).toBe(false);
  });

  // The law over the corpus: the <desc> is describe()'s caption with its ids said in words, and
  // nothing else. `spokenCaption` states the rule a second time, from describe()'s public facts.
  it("over the corpus: the <desc> is describe()'s caption, its ids in words", { timeout: 120_000 }, async () => {
    await settleWorkerRpc();
    let moved = 0;
    let same = 0;
    let upper = 0;
    let onBalcony = 0;
    for (const path of corpusFiles()) {
      const src = readFileSync(path, "utf8");
      const world = worldFor(dirname(path));
      const c = compile(src, { world, noCache: true, accessible: true });
      if (c.errors.length) continue;
      const s = describePlan(src, { world, captionAreaBasis: true });
      if (s.accDescr !== undefined) continue;
      const pages = c.pages ?? [c];
      expect(pages.length, path).toBe(s.levels?.length ?? 1);
      const balcony = balconyWays(src, world);
      for (const [i, page] of pages.entries()) {
        const storey = s.levels?.[i] ?? s;
        const desc = descOf(page.svg);
        expect(desc, `${path}, page ${i + 1}`).toBe(spokenCaption(storey, s.plan, balcony[i]));
        if (storey.access.entrances.some((id) => balcony[i]?.has(id))) onBalcony++;
        if (desc === storey.caption) {
          // Nothing to say in words means nothing had an id: no way in, and every listed room named.
          expect(storey.access.entrances, path).toEqual([]);
          same++;
        } else moved++;
        if (i > 0) upper++;
      }
    }
    // Positive control: the sweep read both kinds, and upper storeys.
    expect(moved).toBeGreaterThan(100);
    expect(same).toBeGreaterThan(20);
    expect(upper).toBeGreaterThan(10);
    expect(onBalcony).toBeGreaterThan(3);
  });
});
