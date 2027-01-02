/** furnish — the corpus is not empty; placement is relative; fill only (a room that holds furniture, a partly furnished room). Split from the former single file (FT3c). */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { CATALOG_CATEGORIES, fixtureSpec } from "../src/fixtures-catalog.js";
import { finish } from "../src/index.js";
import { canonicalFixture } from "../src/elements/fixture-families.js";
import { finishDigest, partlyLacks } from "./helpers/finish-digest.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import {
  world,
  NAMES,
  srcOf,
  codes,
  gainedBy,
  errorsOf,
  furnitureLines,
  refused,
  FLAT,
} from "./helpers/finish-furnish-shared.js";

/**
 * `finish()` — the furnish stage (`docs/adr/0025-furnish-as-explicit-transform.md`).
 *
 * Each law is named in a suite title. The laws that hold for the whole of `finish` — the
 * fixpoint, never-worse, `fmt` then `finish`, and the SHA-256 sweep over the examples — are
 * pinned in `test/finish*.test.ts`, which run both stages; this file adds what is the
 * furnish stage's own. The corpus is every shipped example, read from the directory, and a
 * generated row of rooms.
 */

// Share the first pass on a shipped example only, a copy to each reader. The second run of a law, the
// digest and the independent corpus count below always call afresh.
const firstPasses = new Map<string, ReturnType<typeof finish>>();
function firstPass(name: string) {
  const held = firstPasses.get(name) ?? finish(srcOf(name), { world, only: "furnish" });
  firstPasses.set(name, held);
  return structuredClone(held);
}

suite("furnish law — placement is relative: `against wall`, `against <room>.<edge>` or `in <room> anchor`, never `at (x,y)`", () => {
  const FORM =
    /^furniture \w+ (against wall \w+( segment \d+)? offset \d+ side (left|right) in \w+|against (\w+)\.(top|bottom|left|right) offset \d+( size 400x600)? in \4|in \w+ anchor [a-z-]+( flush)?( inset \d+)? size \d+x\d+ rotate (0|90|180|270))$/;
  for (const name of NAMES)
    it(`${name}: every statement written is one of the three relative forms`, () => {
      for (const c of firstPass(name).changes) {
        expect(c.text).toMatch(FORM);
        expect(c).toMatchObject({ stage: "furnish", kind: "added", statement: "furniture" });
      }
    }, 120000);

  it("a services fixture is written `against wall`, a free-standing piece anchored with size and rotate", () => {
    const texts = finish(FLAT, { only: "furnish" }).changes.map((c) => c.text);
    expect(texts.find((t) => t.startsWith("furniture wc "))).toMatch(
      /against wall w_\w+ .*offset \d+ side \w+ in r_bath$/,
    );
    expect(texts.find((t) => t.startsWith("furniture bed "))).toMatch(
      /in r_bed anchor [a-z-]+ flush size \d+x\d+ rotate \d+$/,
    );
    for (const t of texts) expect(t).toMatch(FORM);
  });
});

suite("furnish law — fill only: a room that holds furniture is not touched", () => {
  const HALF = FLAT.replace(
    "  door id=d_bed",
    "  furniture armchair at (300,300) size 800x800 in r_bed   # the only piece\n  door id=d_bed",
  );

  it("only the empty room gains pieces, and the authored piece keeps its bytes", () => {
    const r = finish(HALF, { only: "furnish" });
    expect(r.changed).toBe(true);
    expect([...new Set(r.changes.map((c) => c.room))]).toEqual(["r_bath"]);
    expect(r.source).toContain("  furniture armchair at (300,300) size 800x800 in r_bed   # the only piece\n");
    expect(furnitureLines(r.source).filter((l) => l.includes("r_bed")).length).toBe(1);
  });

  it("a piece with no `in` counts for the room it stands in", () => {
    const r = finish(HALF.replace(" in r_bed   #", "   #"), { only: "furnish" });
    expect([...new Set(r.changes.map((c) => c.room))]).toEqual(["r_bath"]);
  });

  it("a plan whose rooms are all furnished is a byte no-op", () => {
    const first = finish(FLAT, { only: "furnish" });
    const r = finish(first.source, { only: "furnish" });
    // The hall's note is the first run's, word for word: finishing again asks nothing new.
    expect(r.source).toBe(first.source);
    expect(r.changes).toEqual([]);
    expect(r.changed).toBe(false);
    expect(r.unresolved.map((u) => [u.room, u.reason])).toEqual(first.unresolved.map((u) => [u.room, u.reason]));
  });

  for (const name of NAMES)
    it(`${name}: authored furniture survives byte for byte, and a second run adds nothing`, () => {
      const src = srcOf(name);
      const r = firstPass(name);
      const kept = furnitureLines(r.source).filter((l) => !r.changes.some((c) => l.trim() === c.text));
      expect(kept).toEqual(furnitureLines(src));
      const again = finish(r.source, { world, only: "furnish" });
      expect(again.source).toBe(r.source);
      expect(again.changed).toBe(false);
    }, 120000);
});

suite("furnish law — fill only: a partly furnished room is reported, never topped up", () => {
  /** What only `lint` still warns of in a bath with neither. */
  const TUB = "lint: bath: `bathtub` or `shower`";
  /** The partly-furnished notes of a result, as `[room, what it lacks]`. */
  const partly = (r: { unresolved: readonly { room?: string; reason: string }[] }): Array<[string, string]> =>
    r.unresolved.flatMap((u) => {
      const lacks = partlyLacks(u.reason);
      return lacks === null ? [] : [[u.room!, lacks] as [string, string]];
    });

  for (const mode of ["furnish", "full"] as const)
    it(`the agent-UX audit plan reports the missing worktop and sofa and furnishes the bedrooms (${mode})`, () => {
      const src = readFileSync("test/finish-fixtures/agent-ux-prefinish.arch", "utf8");
      expect(errorsOf(src)).toEqual([]);
      const r = mode === "furnish" ? finish(src, { only: "furnish" }) : finish(src);
      expect([...new Set(r.changes.filter((c) => c.stage === "furnish").map((c) => c.room))]).toEqual([
        "r_bed1",
        "r_bed2",
      ]);
      expect(refused(r).filter((u) => u.stage === "furnish")).toEqual([
        {
          stage: "furnish",
          room: "r_live",
          reason:
            '"r_live" holds furniture but not every piece its use requires — kitchen: `counter`; living: `sofa` missing; finish fills only empty rooms',
          span: { start: src.indexOf("room id=r_live"), end: src.indexOf("\n\n  outdoor") },
        },
      ]);
      // Nothing is written into the partly furnished room, and the full bathroom has no note.
      expect(furnitureLines(r.source).filter((l) => l.includes("in r_live"))).toEqual(
        furnitureLines(src).filter((l) => l.includes("in r_live")),
      );
      expect(r.unresolved.some((u) => u.room === "r_bath")).toBe(false);
    });

  it("a living room with only a lamp is named; a bedroom with its bed is not; an empty kitchen is furnished", () => {
    const src = `plan "Lamp" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=p1 partition thickness 100 { (4000,0) (4000,4000) }
  wall id=p2 partition thickness 100 { (6500,0) (6500,4000) }
  room id=r_live at (0,0) size 4000x4000 label "Living" uses living
  room id=r_bed at (4000,0) size 2500x4000 label "Bedroom" uses bedroom
  room id=r_kit at (6500,0) size 2500x4000 label "Kitchen" uses kitchen
  door id=d on w at 2000 width 900 swing in
  opening id=o1 on p1 at 3000 width 900
  opening id=o2 on p2 at 3000 width 900
  furniture lamp at (300,300) size 400x400 in r_live
  furniture bed in r_bed anchor top flush size 1500x2000
}
`;
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect([...new Set(r.changes.map((c) => c.room))]).toEqual(["r_kit"]);
    expect(partly(r)).toEqual([["r_live", "living: `sofa`"]]);
    expect(r.unresolved.map((u) => u.room)).toEqual(["r_live"]);
  });

  it("every required piece of every use is named, use by use", () => {
    const src = FLAT.replace(`label "Bedroom" uses bedroom`, `label "Studio" uses bedroom living kitchen`).replace(
      "  door id=d_bed",
      "  furniture fridge against wall w_bb offset 2000 in r_bed\n  door id=d_bed",
    );
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(partly(r)).toEqual([
      ["r_bed", "kitchen: `kitchen_sink`, `stove`, `counter`; bedroom: `bed`; living: `sofa`"],
    ]);
    expect(r.changes.some((c) => c.room === "r_bed")).toBe(false);
  });

  /** FLAT with r_bed given `use` and holding `pieces` (each `furniture …` without the keyword). */
  const holding = (use: string, pieces: readonly string[]): string =>
    FLAT.replace(`uses bedroom`, `uses ${use}`).replace(
      "  door id=d_bed",
      `${pieces.map((p) => `  furniture ${p}\n`).join("")}  door id=d_bed`,
    );

  for (const [use, pieces, lacks] of [
    ["living", ["couch in r_bed anchor center size 2000x900"]], // the `sofa` family
    ["living", ["loveseat in r_bed anchor center size 1500x850"]], // serves `sofa`
    ["bedroom", ["double_bed in r_bed anchor center size 1600x2000"]], // serves `bed`
    ["bedroom", ["bunk_bed in r_bed anchor center size 1000x2000"]],
    ["dining", ["table in r_bed anchor center size 1400x900"]], // serves `dining_table`
    ["office", ["reception_desk in r_bed anchor center size 2400x900"]], // serves `desk`
    ["bath", ["wc against wall w_bb offset 600 in r_bed", "sink against wall w_bb offset 1600 in r_bed"], TUB],
    ["wc", ["urinal against wall w_bb offset 600 in r_bed", "basin against wall w_bb offset 1600 in r_bed"]],
  ] as const)
    it(`${use} accepts ${pieces.join(" + ")} from the same family or serving the same purpose`, () => {
      const src = holding(use, pieces);
      expect(errorsOf(src), pieces.join(" + ")).toEqual([]);
      // Every piece `finish` requires is held. A bath with no tub is still one `lint` warns of.
      expect(partly(finish(src, { only: "furnish" })), pieces.join(" + ")).toEqual(lacks ? [["r_bed", lacks]] : []);
    });

  it("a `kitchen_sink` is not a basin: the catalogue zones it for the kitchen only", () => {
    const src = holding("bath", [
      "wc against wall w_bb offset 600 in r_bed",
      "kitchen_sink against wall w_bb offset 1600 in r_bed",
    ]);
    expect(errorsOf(src)).toEqual([]);
    expect(partly(finish(src, { only: "furnish" }))).toEqual([["r_bed", `bath: \`basin\` + ${TUB}`]]);
  });

  it("the catalogue's `serves`: a canonical word, the same across a family's words of one zone set, and zoned like what it serves", () => {
    const zones = (w: string): string => [...(fixtureSpec(w)?.zones ?? [])].sort().join(",");
    const serving = CATALOG_CATEGORIES.filter((w) => fixtureSpec(w)?.serves !== undefined);
    expect(serving.length).toBeGreaterThan(0);
    for (const w of serving) {
      const target = fixtureSpec(w)!.serves!;
      expect(canonicalFixture(target), `${w} serves ${target}`).toBe(target);
      expect(canonicalFixture(w), `${w} serves its own family`).not.toBe(target);
      for (const z of fixtureSpec(target)?.zones ?? [])
        expect(fixtureSpec(w)!.zones, `${w} serves ${target}`).toContain(z);
    }
    for (const a of CATALOG_CATEGORIES)
      for (const b of CATALOG_CATEGORIES)
        if (canonicalFixture(a) === canonicalFixture(b) && zones(a) === zones(b))
          expect(fixtureSpec(a)?.serves, `${a} / ${b}`).toBe(fixtureSpec(b)?.serves);
    expect(fixtureSpec("kitchen_sink")?.serves).toBeUndefined();
  });

  it("a piece declared `in` one room that overhangs the next by less than the wall band counts for its own room only", () => {
    // The bed is declared in r_bed and reaches 50 mm (one step of the plan's `grid 50`) past
    // the partition's centreline into r_bath.
    const src = FLAT.replace(
      "  door id=d_bed",
      "  furniture bed at (2700,300) size 1550x2000 in r_bed\n  door id=d_bed",
    );
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(partly(r)).toEqual([]);
    // r_bath is an empty room again: furnished, or reported as one the stage could not fill.
    expect(r.changes.some((c) => c.room === "r_bath") || r.unresolved.some((u) => u.room === "r_bath")).toBe(true);
    // The same piece with no `in` stands on both floors, so it counts for both.
    const loose = finish(src.replace(" size 1550x2000 in r_bed", " size 1550x2000"), { only: "furnish" });
    expect(partly(loose)).toEqual([["r_bath", "bath: `wc`, `basin`"]]);
  });

  it("a piece declared `in` one room but standing wholly in another counts for the room it stands in", () => {
    // A copy-paste slip: the wc says `in r_bed` but stands in the bathroom.
    const src = FLAT.replace("  door id=d_bed", "  furniture wc at (5000,200) size 400x700 in r_bed\n  door id=d_bed");
    expect(errorsOf(src)).toEqual([]);
    expect(codes(src, undefined).has("W_FIXTURE_WRONG_ROOM")).toBe(true);
    const r = finish(src, { only: "furnish" });
    // Nothing is written: not a second wc into r_bath, not a bed into r_bed.
    expect(r.changes).toEqual([]);
    expect(r.source).toBe(src);
    expect(codes(r.source, undefined)).toEqual(codes(src, undefined));
    // r_bath holds the wc and lacks its basin; r_bed holds nothing on its floor, and says why.
    expect(partly(r)).toEqual([["r_bath", `bath: \`basin\` + ${TUB}`]]);
    expect(r.unresolved.map((u) => u.room)).toEqual(["r_bed", "r_bath", "r_hall"]);
    expect(r.unresolved[0]!.reason).toBe(
      '"r_bed" holds no piece on its floor — `wc` is declared `in r_bed` but stands outside it (`W_FIXTURE_WRONG_ROOM`); finish fills only empty rooms',
    );
  });

  it("the band's edge: a declared piece reaching 100 mm onto the next floor stays its own room's; 101 mm counts for both", () => {
    // No `grid`, so the overhang is the one written. r_bath's floor starts at x = 4200.
    const at = (w: number): string =>
      FLAT.replace("  grid 50\n", "").replace(
        "  door id=d_bed",
        `  furniture bed at (2700,300) size ${w}x2000 in r_bed\n  door id=d_bed`,
      );
    for (const w of [1600, 1601]) expect(errorsOf(at(w)), `${w}`).toEqual([]);
    // The edge is lint's: `W_FIXTURE_WRONG_ROOM` fires at 101 mm and not at 100.
    expect(codes(at(1600), undefined).has("W_FIXTURE_WRONG_ROOM")).toBe(false);
    expect(codes(at(1601), undefined).has("W_FIXTURE_WRONG_ROOM")).toBe(true);
    const edge = finish(at(1600), { only: "furnish" }); // 100 mm over
    expect(partly(edge)).toEqual([]);
    expect(edge.changes.some((c) => c.room === "r_bath") || edge.unresolved.some((u) => u.room === "r_bath")).toBe(
      true,
    );
    const past = finish(at(1601), { only: "furnish" }); // 101 mm over
    expect(partly(past)).toEqual([["r_bath", "bath: `wc`, `basin`"]]);
    expect(past.changes).toEqual([]);
  });

  it("a `urinal` serves the `wc` of a dwelling bathroom too: a judgement, pinned", () => {
    const src = holding("bath", [
      "urinal against wall w_bb offset 600 in r_bed",
      "basin against wall w_bb offset 1600 in r_bed",
    ]);
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(partly(r)).toEqual([["r_bed", TUB]]);
    expect(r.changes.some((c) => c.room === "r_bed")).toBe(false);
  });

  it("a room of a placed component is told to furnish the component, even when it is larger than 100 m²", () => {
    const src = `plan "Big unit" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,10000) (0,10000) close }
    room id=r at (0,0) size 12000x10000 label "Loft" uses living
    furniture lamp at (300,300) size 400x400 in r
  }
  place unit() as u1 at (0,0)
}
`;
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(r.source).toBe(src);
    expect(partly(r)).toEqual([["u1.r", "living: `sofa`"]]);
    expect(r.unresolved.map((u) => u.reason)).toEqual([
      '"u1.r" holds furniture but not every piece its use requires — living: `sofa` missing; it belongs to a placed component instance, which finish leaves to you: furnish the component, or write `furniture … in u1.r` in the plan body',
    ]);
  });

  it("a partly furnished room larger than 100 m² is reported too, with the dwelling-room reason", () => {
    const src = `plan "Loft" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,10000) (0,10000) close }
  room id=r at (0,0) size 12000x10000 label "Loft" uses living kitchen
  door id=d on w at 5% width 900 swing in
  furniture fridge       against wall w segment 0 offset 3000 in r
  furniture stove        against wall w segment 0 offset 3600 in r
  furniture kitchen_sink against wall w segment 0 offset 4300 in r
}
`;
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(r.source).toBe(src);
    expect(r.unresolved).toEqual([expect.objectContaining({ stage: "furnish", room: "r" })]);
    expect(r.unresolved[0]!.reason).toBe(
      '"r" holds furniture but not every piece its use requires — kitchen: `counter`; living: `sofa` missing; it is larger than 100 m², which the furnish table does not cover; finish fills only empty dwelling rooms',
    );
  });

  it("a room of a placed component is told to furnish the component", () => {
    // terrace-row's front room no longer says `dining` (PS2.9), so it is complete; tagged
    // dining again it lacks a dining table in every one of its four placed units.
    const src = srcOf("terrace-row").replace("uses living kitchen", "uses living dining kitchen");
    expect(src).not.toBe(srcOf("terrace-row"));
    const r = finish(src, { world, only: "furnish" });
    const notes = r.unresolved.filter((u) => partlyLacks(u.reason) !== null);
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      expect(n.reason).toContain("it belongs to a placed component instance, which finish leaves to you");
      expect(n.reason).toContain(`or write \`furniture … in ${n.room}\` in the plan body`);
      expect(n.reason).not.toContain("finish fills only empty rooms");
    }
  }, 120000);

  it("the partly furnished notes follow every other note of the run", () => {
    // r_a (partly furnished) comes first in the source; r_b (empty, no wall to stand on) second.
    const src = `plan "Order" {
  units mm
  room id=r_a at (0,0) size 4000x4000 label "Living" uses living
  room id=r_b at (5000,0) size 4000x4000 label "Bedroom" uses bedroom
  furniture lamp at (300,300) size 400x400 in r_a
}
`;
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(r.unresolved.map((u) => u.room)).toEqual(["r_b", "r_a"]);
    expect(partly(r)).toEqual([["r_a", "living: `sofa`"]]);
  });

  it("a piece counts for a room by its footprint on the room's shape, never the room's bounding box", () => {
    // The bed stands in the square room that fills the notch of the L, without `in`. The L's
    // bounding box covers it; the L's floor does not. So the L holds nothing (and is furnished,
    // on its own sides), and the square room holds its bed (no note).
    const src = `plan "Notch" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (6000,3000) (3000,3000) (3000,6000) }
  room id=l polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) label "Bedroom" uses bedroom
  room id=sq at (3000,3000) size 3000x3000 label "Bedroom" uses bedroom
  door id=d on w at 10% width 900 swing in
  opening id=o on p at 1500 width 900
  furniture bed at (3500,3800) size 1500x2000
}
`;
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src, { only: "furnish" });
    expect(new Set(r.changes.map((c) => c.room))).toEqual(new Set(["l"]));
    expect(r.unresolved).toEqual([]);
    expect(partly(r)).toEqual([]);
  });

  // The examples whose `finish` output gained a partly-furnished note, each named with what it
  // lacks. Every other example has none. A move in this table is an output change: explain it.
  const CORPUS_PARTLY: Readonly<Record<string, Array<[string, string]>>> = {
    clinic: [
      ["r_recept", "office: `desk`"],
      ["r_treat", "office: `desk`"],
      ["r_staff", "office: `desk`"],
    ],
    // RM8.5, added with the example: its games room says `uses living` and holds a pool table, not
    // the sofa that use defines. (Its gym names no use, so nothing defines what it should hold.)
    "courtyard-family": [["games", "living: `sofa`"]],
    // 2026-10-18 (PS2.9): corner-cafe's servery no longer says `uses kitchen` (it has no sink
    // or hob; no use describes a bar servery), terrace-row's front room no longer says `dining`
    // (its header calls it living + kitchen), and practice-office's break room and
    // two-storey's kitchen gained the stove W_ROOM_MISSING_DEFINING asked for: none is named.
    "hexagon-pavilion": [
      ["g_ne", "living: `sofa`"],
      ["g_n", "office: `desk`"],
      ["g_se", "living: `sofa`"],
    ],
    "practice-office": [
      ["r_meet1", "office: `desk`"],
      ["r_meet2", "office: `desk`"],
    ],
    // 2026-10-18 (PS0.7): "Living" with no `uses` now classifies as living, so its missing sofa is named.
    themed: [["a", "living: `sofa`"]],
    "tiny-house": [["r_main", "living: `sofa`"]],
    "transit-hall": [
      ["r_shop1", "office: `desk`"],
      ["r_shop2", "office: `desk`"],
      ["r_shop3", "office: `desk`"],
      ["r_shop4", "office: `desk`"],
    ],
  };

  /**
   * {@link finishDigest} of every example — `source`, `changes[]` and every note except the
   * partly-furnished ones and the ones on a room outside the furnish table (issue #370: no row
   * moved when those notes joined, because the digest reads neither), for a `--only furnish` run
   * and a full run — measured on the stage
   * BEFORE the partly-furnished note and the shape test existed (base a18dcca) and unchanged
   * since: neither may move what `finish` writes or how it reports an empty room. Re-measure
   * only for a change you can explain row by row (`test/helpers/finish-digest.ts`).
   *
   * Six rows re-measured 2026-10-18 (plan-soundness PS2.1–PS2.3): courtyard-house,
   * furnished-flat, hillside-villa, library, terrace-row and two-storey had openings at wall
   * junctions fixed in their SOURCE (`./byte-identity-baseline.ts`, "Six examples fixed for the
   * opening rules"). `finish` writes nothing different: the previous runs with the same edits
   * applied to their `source` equal the new runs exactly, `changes[]` and notes included.
   * `terrace-row` again in the review round (`win_bath` at w − 700, was w − 500): the `bc5c55f`
   * runs with that edit applied to `source` equal the new runs exactly.
   *
   * 2026-10-18 (PS2.8, PS2.9): seven rows re-measured for SOURCE edits to their examples, not a
   * compiler change. With this function, each example's PREVIOUS source under the new compiler
   * (W_HABITABLE_NO_WINDOW, W_ROOM_MISSING_DEFINING) reproduces its previous row exactly, so
   * the rule moved none of them; `finish` echoes the edited source: `accessible` and
   * `relational` gain a living-room window, `hillside-villa` a window on the living room's bay
   * and one `dim`, `practice-office` a stove in the break room, `two-storey` a stove and a
   * shower, `corner-cafe`'s servery drops `uses kitchen`, `terrace-row`'s front room drops
   * `dining`. Measured again on the tree merged with the opening rules: `hillside-villa`,
   * `terrace-row` and `two-storey` carry both branches' edits, and each one's source as `main`
   * has it (cefe7e9) still reproduces `main`'s row under this compiler.
   *
   * 2026-10-19 (PS2.4): three rows re-measured for SOURCE edits, not a compiler change. Each
   * example's previous source (cc165f4) under the new compiler (the three space-enclosure rules)
   * reproduces its previous row exactly; `finish` echoes the edited source: `aquarium`'s
   * galleries reach the north wall and its concourse takes the floor round the drum,
   * `courtyard-house` gains an `outdoor patio` over its courtyard, and `relational`'s header
   * counts its seven deliberate warnings (`./byte-identity-baseline.ts`, "the space-enclosure
   * rules").
   *
   * 2026-10-20 (PS2.17): eleven rows re-measured for SOURCE edits, not a compiler change. The
   * kitchen row now requires a worktop (`counter`), so every example kitchen gained one
   * (`./byte-identity-baseline.ts`, "a worktop in every example kitchen"). Each example's
   * previous source (ef7dc46) under the new compiler reproduces its previous row exactly
   * (its kitchen already holds furniture, so `finish` writes nothing into it either way, and
   * the partly-furnished note naming the worktop is outside this digest); `finish` echoes the
   * edited source: bungalow, corner-cafe, garden-house, garden-loft, laneway-house,
   * relational, terrace-row, tiny-house, townhouse, two-bed, two-storey.
   */
  // Digest first: a name-keyed row reads to a secret scanner as `<key-ish word>: <opaque value>`.
  // Re-measured 2026-10-23 (PS3.7): aquarium, corner-cafe, furnished-flat, gallery-l, hillside-villa, materials, museum, themed: chairs turned to the table they sit at, a real
  // defect `W_SEAT_FACING_AWAY` found (ADR 0029 §6); the cause and the proof that nothing else
  // moved are in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-24 (PS2.12): aquarium, hillside-villa, library, museum-wings, tiny-house,
  // transit-hall and two-bed were fixed for annotation collisions; why, and the swap-back proof, in
  // `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-25 (PS2.11a/b): the twelve examples fixed for WC side clearance and tall
  // units over windows; why, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-25 (PS2.11c, PS2.11d): hillside-villa, relational and tiny-house fixed for a
  // transposed footprint or a parked leaf; why, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (PS2.50): tiny-house's bed comment rewritten, comment only. `finish`
  // echoes the source, so the row moves; its `changes` and `unresolved` are unchanged, and its
  // `source` is the old one with that comment swapped, in both runs.
  // Re-measured 2026-10-26 (PS2.11e, PS2.46, PS2.54): the twenty examples fixed for a hob under a
  // window, a hob beside a fridge, a hinged leaf over 1219 mm and a doorway approach read from the
  // wall's face; why, in `test/byte-identity-baseline.ts`'s header. `finish` echoes the source, so
  // each row moves with its edit; the partly furnished rooms each names are unchanged (asserted above).
  // Re-measured 2026-10-26 (PR #283 red-team round 1): the eight examples its rulings edited (relational is `main`'s again); `finish` echoes the source; why, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (merging main@e432c24a): garden-house, hillside-villa and library carry both PRs' edits; two-storey is `main`'s row; why, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (PR #283 red-team round 2): museum-wings, a comment edit only; `finish` echoes the source.
  // Re-measured 2026-10-26 (PS2.11e): garden-house, hillside-villa, library and two-storey fixed for
  // stair defects; why, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-27 (PS2.74): museum and practice-office, each accessible-WC pan moved by one
  // line; `finish` echoes the source; swapped back, the previous rows reproduce. Why, in
  // `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-27 (PS2.69): one-room. Main's `finish` wrote the sofa and a coffee table;
  // the table stands 1400 mm inside the pull side of the exterior door, which raises
  // `W_EXIT_APPROACH_BLOCKED` under `accessibility-advisory` (1525 mm), so the never-worse gate
  // now writes the sofa alone. Nothing else in the two runs moved.
  // Re-measured 2026-11-02 (issue #364 part 2, on 18127701): two rows, each read field by field. The
  // multi-storey examples other than turning-stair have no room the stage can fill, so they did not move.
  // museum-wings: the note on a room of a placed component no longer says a plan body cannot name it;
  // `source` and `changes[]` of both runs are unchanged, and the old sentence put back in the new runs
  // reproduces the previous row. turning-stair: a plan with `level` blocks is furnished now: 4 pieces
  // (`living` on level 1, `bed` on level 2), each change with its `level`. Less those statements, the
  // `--only furnish` source is the example's and the full run's is the previous full run's, with the
  // same sheet statements; the four notes that said the stage handles one storey are two scope notes now.
  const FINISH_DIGESTS: ReadonlyMap<string, string> = new Map(
    (
      [
        ["9067f127843cb282fbaa55da31fd92cf2b57e3a67ab962f46922a308a82ce690", "accessible"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 50bfe2d1); PS2.9 source edit, see above
        ["5328a4390edee2a0e3df95b312d371354d37246ee8b55730c1bc2fb5a7791b12", "aquarium"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was a27edda3); PS2.4 source edit, see above; PS2.10 source edit (byte-identity-baseline.ts); PS2.11e source edit, see above; RM1.4 source edit (snapped values written as drawn), `finish` echoes the source: the old source still gives the old digest (was b03a75dc)
        ["17db5b02420d0a03595a8042655365b6bf4ad9b1a66f78d8ebc29066c95a420a", "attached"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 8894023b)
        ["a717f380e9450e90264b09e21fce7c4170e13fba74dd22425127593bbdacfb8f", "bungalow"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 27098e5f); PS2.17 source edit (a worktop), see above; PS2.11e source edit, see above; CV13 (was 30ec95a6): example source edited (chairs added); CV11-examples (was 6a6bd42f): example source edited (hob landings added)
        ["e5add2a334bb908fbde76d13e9b325c572b4c47397fe83bc5fd4001cd0afd79f", "classroom-block"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 4e2bdfeb). SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was f12245a9); first measurement, added with the example; PS2.11e source edit, see above
        ["3d6d1acd882dd614a1dc894e5825fc942f82878c172d4202974c5ba3eb9b2bbc", "clinic"], // RM9.949 (was 2c5940b8)
        ["dee56189f9c75fbdbfa75ed1e1ccc4fe65f8b667900d6d58ece6d3979f8400c4", "corner-cafe"], // SR7.34 review m1 + M2: the example's stale legend comment reworded at the same length (only rows hashing its source move), and the finish legend reason (was d1f918fd); first measurement with the example; PS2.9 source edit; PS2.17 source edit (a worktop), see above; CV11-examples (was 35c8741f): example source edited (hob landings added)
        // RM9.347: courtyard-family bedroom window moved along the wall (was b6678f76).
        ["1534730fa45f8d7870b5f3d9a48309273687f560ccd43a45d60a4b03aeb6cf10", "courtyard-family"], // RM9.949 (was 72aa5810); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 0907cb32); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 752582fb); first measurement, added with the example (RM8.5); re-measured after its review's source edit (a deeper garage, a gym with no `uses`); CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was e252c466); CV11-examples (was 6ede0a00): example source edited (hob landings added)
        // RM9.658: finish returns the revised courtyard-house zone comment (was 854cde2f).
        ["f33c4848b27b7c699c19181e854fad8abd7e2384967f9017832d3f6817e3bcd5", "courtyard-house"], // PS2.4 source edit, see above; PS2.11e source edit, see above; CV13 (was 18fff217): example source edited (chairs added); CV11-examples (was f165a51a): example source edited (hob landings added)
        ["e0c840f0d1138471af7958ad89b7698f8044281bf17160800661e4281ff73b07", "furnished-flat"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 0927147d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ce10c9c2); PS2.11e source edit, see above; CV11-examples (was 45ee887c): example source edited (hob landings added)
        ["ed7e730617e5a3270bcbe0cb4e9efd717bdd2dfda610ec22938703e93b77ad0f", "gallery-l"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was f66376fd); PS2.10, PS2.11e source edits; the fit-out comment corrected, same length: the old comment gives 4fbdbd13, the row before it; RM1.4 source edit (snapped values written as drawn), `finish` echoes the source: the old source still gives the old digest (was 62ef4254)
        // Re-measured 2026-10-18 (plan-soundness PS2.6): the example's SOURCE changed, one door
        // re-hosted (`d_gar` onto the kitchen, +3 bytes), and `source` is part of this digest. The
        // pre-edit source still gives the previous row; see ./byte-identity-baseline.ts.
        ["93a7263536aa6a09c98177a713978a1cba98438c1d1090697d9870cfdfd7bc9d", "garden-house"], // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 7acf8af1). RM9.133: balcony rail written out on its three free sides, none along the door (was 7268fb5c); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 48eadde3); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was d74ab932); SR7.73: lounger drawn along its length (was 3eb02e64); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 561b570a); PS2.17 source edit (a worktop), see above; RM1.4 source edit (snapped values written as drawn), `finish` echoes the source: the old source still gives the old digest (was d0e7d726); CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was 732aae32); CV14: example source edited (stairwell void added) (was 1b827208); CV11-examples (was 8d59f420): example source edited (hob landings added)
        // RM9.880: the comment that opens examples/garden-loft.arch corrected at the same length, and this digest reads the source text; its SVG, describe() and lint() are byte-identical (was 4a7dc5a6).
        ["a3bed6e94989b28120ec48d7398e52d0fc7b3f9c72138d635d932aabd267d492", "garden-loft"], // RM9.438: example source edited (was 77fc21b0). SR7.1e (was e0affb09): the full run writes `paper A4 landscape` where it wrote `paper A3 landscape`: the sheet fit no longer reserves the sheet margin under the title block and margin tables, so the smaller sheet holds the drawing at 1:50; the furnish run and every other field unchanged; SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was d255f483); PS2.17 source edit (a worktop), see above; PS2.11e source edit, see above; CV13 (was 2e7ccbfc): example source edited (chairs added); CV11-examples (was fa355038): example source edited (hob landings added)
        // RM9.949 (was 1b701366): a sliding door is read by its one moving panel, or the example door changed.
        // RM9.1103: this example's sliding door writes `slide right` (was 2059afb3).
        ["c94d7993b5074131e81f0ad8d9ac2d486724868fcfe4c3161e1d496195139278", "hexagon-pavilion"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 59407a08). SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 7e6e8a09); CV13 (was 57d42378): example source edited (chairs added)
        // RM9.936 (RM-D487, was f043ee45): hillside-villa's garage is 200 mm short of two bays and says `expect`.
        ["fa9308fd6af51fc73e3b07da2f0ac6a58493f32266287f7fa4f4c4a71eeb4976", "hillside-villa"], // RM1.5b: hillside-villa writes its garage door `at 2800`, was 2750: the same place (was b2501530). SR7.73: lounger drawn along its length (was f57ce094); PS2.1–PS2.3 and PS2.9 source edits, see above; PS2.11e source edit, see above; RM1.4 source edit (snapped values written as drawn), `finish` echoes the source: the old source still gives the old digest (was 79df29d0); CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was 50626c34); CV14: example source edited (stairwell void added) (was 323a92b2); CV11-examples (was 64b4b9a2): example source edited (hob landings added)
        ["4bf69ff2a9d83d82857bd52603650dfab9f20b9bd5df43620c86163dd5c3abe1", "imports"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was f5db8324); CV11-examples (was b43cd18d): example source edited (hob landings added)
        // RM9.347: knob-flat bedroom window moved to the right wall (was d3ad6333).
        ["2f1fb6bcab358f30c08af689a3244db7b38fa94c11848f651359d798e725e711", "knob-flat"], // SR7.1e (was 64e7a1de): the full run writes `paper A4 portrait` where it wrote `paper A3 landscape`: the sheet fit no longer reserves the sheet margin under the title block and margin tables, so the smaller sheet holds the drawing at 1:50; the furnish run and every other field unchanged; SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was a658d12b); first measurement, added with the example (P4); CV11-examples (was 86801700): example source edited (hob landings added)
        ["38fd2c30df0c0f9109d04b2a170f2b12e3064c24a8dbf5c28d44fc1f15b0709d", "laneway-house"], // SR7.1e (was 9bea5cc6): the full run writes `paper A4 portrait` where it wrote `paper A3 landscape`: the sheet fit no longer reserves the sheet margin under the title block and margin tables, so the smaller sheet holds the drawing at 1:50; the furnish run and every other field unchanged; SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 428ba5b4); PS2.17 source edit (a worktop), see above; PS2.11e source edit, see above; CV13 (was 878f41b1): example source edited (chairs added); CV11-examples (was 784e6b57): example source edited (hob landings added)
        // RM9.658: finish returns the revised library zone comment (was b33677a0).
        ["064c1f08b6d5298ad5530e1ed682a8ac1d87209a9b74eb75b1c506f19c420488", "library"], // SR7.34 review m1 + M2: the example's stale legend comment reworded at the same length (only rows hashing its source move), and the finish legend reason (was f77f0fed); PS2.11e source edit, see above; CV11-examples (was d30296c2): example source edited (hob landings added)
        ["0d4b125210afc56c2be489a1610d6eb00f0f79c8e8ed8dcfed9775b4c90139aa", "materials"], // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 40b99442). SR7.34 review m1 + M2: the example's stale legend comment reworded at the same length (only rows hashing its source move), and the finish legend reason (was 0a8902f6)
        ["cea63120e2455c30660d6259d1d4a46f2cb29a186180b4793c5b78172ecb9291", "museum"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 618d9567); PS2.11e source edit, see above; PS2.74 source edit, see above; CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was 536031a0)
        ["12cbdc8adf82e2942d2e014b8b3191698f6fe86bbb39c3d965700db4a93d0ee6", "museum-wing"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was e56adeb8)
        ["296b5fe700402b54824f9c0fb05008257af6513b7355d1c3892a0142bc01c80a", "museum-wings"], // RM9.964 F5 (was 92b3e1bb): the six notes on imported rooms no longer carry a span of another file; SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 6b667b58); PS2.11e source edit, see above; a note's wording (#364), see above
        ["b6c4cfb4f09fc8e17e81f877dc8038dcc5f2fe55c7caba0002f5ea39a6638820", "one-room"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 323b8b2e); PS2.69, see above
        ["c814e027b6b15db073b891e691db42e3b6a994e21e236408751d41f85abd7f55", "parametric"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 06e0d70a); RM-D228, RM9.124 (4) B (was f431a20a): the example declares `paper A4 landscape` (was fdd30779): the example's comment lines cut
        ["c472ddb2ab5e6762d503922baeb0488c63ad106e301bf50038f5a943e4a32206", "relational"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 63798ac3); PS2.9 and PS2.4 source edits; PS2.17 source edit (a worktop), see above; PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e source edit, see above; CV11-examples (was a6f645e7): example source edited (hob landings added)
        ["5187bba4e88f8d66013ace0988361ec3bb729de2839d9d6dfe69616093696baf", "remodel"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9c93cc72); SR7.32 (was 03ff7d0a): example header comment reworded, `finish` echoes the source; first measurement, added with the example (B3b); CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was 07f7be65); CV13 (was f9e4fb3c): example source edited (chairs added); CV11-examples (was 6d1cafa9): example source edited (hob landings added)
        ["0e8081f443eeedc24f4a19c5b2ad550ba72b8c0b6617d1c80d44e6629a3084b3", "sheet-notes"], // RM9.949 (was c23c87d9); finish echoes the revised window note (was b3287373); SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was d58bfbf0); first measurement, added with the example
        ["94528882b61100c40776806122e1f2df86c9465af6b331675e17f9792f384b7e", "practice-office"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 1041c242); first measurement with the example; PS2.9 source edit, see above; PS2.11e source edit, see above; PS2.74 source edit, see above; CV11-examples (was 07fdbb00): example source edited (hob landings added)
        ["613bd36d6512226cbe0a22d232013ff5d006b2de164edb0de0d2d86284e075ea", "studio"], // RM9.211 (was cac85b59): header comment corrected, `finish` echoes the source (comment only; owner approved the re-pin, 2026-12-18); SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was c689e7f0); PS2.11e source edit, see above; RM0.2b header comment corrected, `finish` echoes the source: the old comment gives f6a934fc, the row before it; CV11-examples (was cb0407f5): example source edited (hob landings added)
        ["02be5cefd4334518f0923b8f6b471cb7357275406da5dd633273b5f9284b75bf", "terrace-row"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 0f49c788); PS2.1–PS2.3 and PS2.9 source edits; PS2.17 source edit (a worktop), see above; CV08 (was 472248c0): example source edited (sofa turned to face the room); CV11-examples (was 5958437c): example source edited (hob landings added)
        ["c9317e81a42018c307a582733acfc45c818bcf65a65f941c9c33b2bec527820d", "themed"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was ed1c51d6); PS2.11e source edit, see above
        ["fdc1ad14b20905b8b7e8ae9592d07db1a5e79f9eb27ffb7a0a44be22f0538eb0", "tiny-house"], // RM9.438: example source edited (was 00d98be5). SR7.1e (was afd2c25f): the full run's sheet reason quotes the drawn extent at the scale it picks, its three hand dims' line, ticks and number included (8325×4012.5 mm at 1:50, was 8000×3800 mm); the statements written and every other field unchanged; SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was ac035808); PS2.17 source edit (a worktop); PS2.50 comment edit, see above; PS2.11e source edit, see above; CV11-examples (was d9d4e882): example source edited (hob landings added)
        ["07d62c1d363a76c79a17dde35ff0fba950b3236b04729ff9300a675b89e398b9", "townhouse"], // RM9.949 (was fba610c5); SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was e5f4625c); PS2.17 source edit (a worktop), see above; PS2.11e source edit, see above; CV13 (was f65d780b): example source edited (chairs added); CV08 (was a262b76d): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 7fed6a05); CV11-examples (was 87cc1f81): example source edited (hob landings added)
        ["ff3b6e6914a76b3c433670d4dd2d9b1d7de1cce713a0ad515d47c70edea9d271", "transit-hall"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was d444146f); PS2.11e source edit, see above
        ["4af4993b613e369ed7a6296baeb535444d54bbe4f6a9c26a7d5b9f65c526046e", "turning-stair"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 4035f303); first measurement, added with the example (S2); furnished storey by storey (#364), see above; RM1.2a, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 25ad7208)
        ["4bedceb783c8f0af2c97c6e5dd0d7ddf04a35a251553ebe248946e3578cef153", "two-bed"], // SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 6e2c5155); PS2.17 source edit (a worktop), see above; PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e source edit, see above; RM1.4 source edit (snapped values written as drawn), `finish` echoes the source: the old source still gives the old digest (was 16b598f4); CO.1 source edit (the snapped `against` sizes written out), `finish` echoes the source: main's source still gives the old digest under this compiler, and main's compiler gives this one on the new source (was 707f5a25); CV13 (was c7fdec4b): example source edited (chairs added); CV11-examples (was 0ad1dd52): example source edited (hob landings added)
        ["f952221aa68a23ad154cf9b6c89c0b7b7d3c808a745d25af55cf5284234cd76b", "two-storey"], // RM9.438: example source edited (was 7b65448b). SR7.34 review M2: finish words the reason for the `legend` it adds by what a plain legend lists (was 83b621cd); PS2.1–PS2.3 and PS2.9 source edits; PS2.17 source edit (a worktop), see above; RM1.2a, see ./byte-identity-baseline.ts; CV11-examples (was e7fd3c28): example source edited (hob landings added)
      ] as const
    ).map(([digest, example]) => [example, digest]),
  );

  it("the pinned tables name only shipped examples, and the digest table names every one", () => {
    for (const name of Object.keys(CORPUS_PARTLY)) expect(NAMES).toContain(name);
    expect([...FINISH_DIGESTS.keys()].sort()).toEqual(NAMES);
  });

  for (const name of NAMES)
    it(`${name}: the partly furnished rooms are named, nothing is written into them, and nothing else moved`, () => {
      const src = srcOf(name);
      const r = firstPass(name);
      const named = partly(r);
      expect(named).toEqual(CORPUS_PARTLY[name] ?? []);
      for (const [room] of named) expect(r.changes.some((c) => c.room === room)).toBe(false);
      expect(finishDigest(src, world)).toBe(FINISH_DIGESTS.get(name));
    }, 120000);
});

// Run the whole-corpus count after the per-example laws, with an independent call for every input.
suite("furnish — the corpus is not empty", () => {
  it("some shipped example has an empty room the stage furnishes", async () => {
    await settleWorkerRpc();
    const changed: string[] = [];
    for (const name of NAMES) {
      if (finish(srcOf(name), { world, only: "furnish" }).changed) changed.push(name);
      await yieldToEventLoop();
    }
    expect(changed.length).toBeGreaterThan(0);
  }, 120000);

  it("furnishes the flat's bedroom and bathroom, and names the hall it leaves empty", () => {
    const r = finish(FLAT, { only: "furnish" });
    expect(r.unresolved).toEqual([
      {
        stage: "furnish",
        room: "r_hall",
        scope: "outside-table",
        reason:
          '"r_hall" is outside the furnish table and was left empty — its use `hall` has no row there; add furniture yourself only if it should hold some',
        span: { start: FLAT.indexOf("room id=r_hall"), end: FLAT.indexOf("\n  door id=d_bed") },
      },
    ]);
    expect([...new Set(r.changes.map((c) => c.room))]).toEqual(["r_bed", "r_bath"]);
    const words = r.changes.map((c) => c.text.split(" ")[1]);
    expect(words).toEqual(expect.arrayContaining(["bed", "wc", "basin"]));
    expect(r.source).not.toMatch(/furniture \w+ .*r_hall/);
    expect(gainedBy(FLAT, r.source, undefined, r.unresolved)).toEqual([]);
    expect(codes(FLAT, undefined).has("W_ROOM_NO_FIXTURE")).toBe(true);
    expect(codes(r.source, undefined).has("W_ROOM_NO_FIXTURE")).toBe(false);
  });
});
