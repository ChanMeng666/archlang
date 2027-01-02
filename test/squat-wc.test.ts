/**
 * `squat_wc` (card RM9.1031): a WC for the checks that ask whether a room has one, and not a seated WC
 * for the checks whose figures were read for a seat.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, finish, lint, lintWithCoverage, resolvePlan, validateIntent } from "../src/index.js";
import type { RFurniture } from "../src/ir.js";

const room = (pieces: string, label = "WC"): string => `plan "WC" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2500) (0,2500) close }
  room id=r at (0,0) size 3000x2500 label "${label}" uses wc
  door at (2200,2500) width 1000 wall w swing into r
  ${pieces}
}`;
const BASIN = "furniture basin in r anchor right flush";
const codes = (src: string, opts: Parameters<typeof lint>[1] = {}) => lint(src, opts).map((d) => d.code);
const pan = (src: string) => {
  const f = resolvePlan(src).ir!.elements.find((e): e is RFurniture => e.kind === "furniture")!;
  return { ...f.at, ...f.size, rotate: f.rotate ?? 0 };
};

suite("squat_wc · placement", () => {
  it("takes its catalogued footprint, and turns its back to each wall", () => {
    for (const [anchor, x, y, w, h, rotate] of [
      ["top", 1275, 100, 450, 600, 0],
      ["right", 2300, 1025, 600, 450, 90],
      ["bottom", 1275, 1800, 450, 600, 180],
      ["left", 100, 1025, 600, 450, 270],
    ] as const) {
      for (const word of ["squat_wc", "squat_toilet"]) {
        const src = room(`furniture ${word} in r anchor ${anchor} flush`);
        expect(compile(src).errors, anchor).toEqual([]);
        expect(pan(src), anchor).toEqual({ x, y, w, h, rotate });
        expect(codes(src), anchor).not.toContain("W_FIXTURE_BACK_TO_ROOM");
      }
    }
  });

  it("keeps its back at the wall under a mirrored instance", () => {
    const src = `plan "P" {
  units mm
  component cell() {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2500) (0,2500) close }
    room id=r at (0,0) size 3000x2500 label "WC" uses wc
    furniture squat_wc in r anchor left flush
  }
  place cell() as a at (3000,0) mirror x
}`;
    expect(compile(src).errors).toEqual([]);
    expect(pan(src)).toEqual({ x: 2300, y: 1025, w: 600, h: 450, rotate: 90 });
    expect(codes(src)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("is flagged when it floats, or turns its back to the room", () => {
    expect(codes(room("furniture squat_wc at (1200,1000)"))).toContain("W_FIXTURE_FLOATING");
    expect(codes(room("furniture squat_wc at (1200,100) rotate 180"))).toContain("W_FIXTURE_BACK_TO_ROOM");
  });
});

suite("squat_wc · the checks that ask whether the room has a WC", () => {
  it("counts as the WC of a wc and of a bath", () => {
    const src = room(`furniture squat_wc in r anchor top flush\n  ${BASIN}`);
    expect(codes(src)).not.toContain("W_ROOM_MISSING_DEFINING");
    expect(codes(src)).not.toContain("W_ROOM_NO_FIXTURE");
    expect(codes(room(BASIN))).toContain("W_ROOM_MISSING_DEFINING");
    // A bath that holds one still wants the basin that goes with a WC.
    const bath = room("furniture squat_wc in r anchor top flush\n  furniture shower in r anchor top-left flush");
    const message = lint(bath.replace("uses wc", "uses bath")).find((d) => d.code === "W_ROOM_MISSING_DEFINING");
    expect(message?.message).toContain("basin");
  });

  it("`finish` adds no second pan to a room that has one, and still writes `wc` in an empty one", () => {
    const held = finish(room(`furniture squat_wc in r anchor top flush\n  ${BASIN}`), { only: "furnish" });
    expect(held.changes).toEqual([]);
    expect(held.unresolved).toEqual([]);
    const empty = finish(room(""), { only: "furnish" }).source;
    expect(empty).toMatch(/furniture (id=\S+ )?wc /);
    expect(empty).not.toContain("squat");
  });

  it("an intent counts it under its own name, not as a `wc`", () => {
    const src = room("furniture squat_toilet in r anchor top flush");
    const wants = (category: string) =>
      validateIntent(src, { roomsInclude: [{ concept: "bathroom", fixtures: [{ category, min: 1 }] }] }).ok;
    expect(wants("squat_wc")).toBe(true);
    expect(wants("wc")).toBe(false);
  });

  it("`describe` lists it by the word written", () => {
    const d = describe(room("furniture squat_toilet in r anchor top flush")) as { furniture?: { category: string }[] };
    expect(d.furniture?.map((f) => f.category)).toEqual(["squat_toilet"]);
  });
});

suite("squat_wc · in a room's label", () => {
  it("names a piece the room should hold, which an earlier plan can gain", () => {
    const at = "in r anchor top flush";
    const src = (word: string) => room(`furniture ${word} ${at}`, "WC (squat toilet)");
    expect(codes(src("wc"))).toContain("W_LABEL_PIECE_MISSING");
    expect(codes(src("squat_wc"))).not.toContain("W_LABEL_PIECE_MISSING");
    expect(codes(room(`furniture wc ${at}`, "WC (squat)"))).not.toContain("W_LABEL_PIECE_MISSING");
  });
});

suite("squat_wc · its front", () => {
  /** The pan against the north wall, its front at y 700, and a bookshelf `gap` mm ahead. */
  const ahead = (gap: number, piece = "bookshelf") =>
    room(`furniture squat_wc at (1000,100)\n  furniture ${piece} at (900,${700 + gap}) size 700x300 label ""`);

  it("is kept clear to the catalogue's depth", () => {
    expect(codes(ahead(100))).toContain("W_FURN_CLEARANCE");
    expect(codes(ahead(400))).toContain("W_FURN_CLEARANCE");
    expect(codes(ahead(450))).not.toContain("W_FURN_CLEARANCE");
  });

  it("reads an appliance as it does in front of a WC, and not a basin one can step past", () => {
    const facing = (piece: string) =>
      lint(
        `plan "F" {\n  units mm\n  room id=r at (0,0) size 4000x3000 label "WC"\n  furniture squat_wc at (1000,100)\n  furniture ${piece} at (1000,1050) size 600x600 rotate 180\n}`,
      ).filter((d) => d.code === "W_FURN_CLEARANCE");
    expect(facing("washer")).toHaveLength(1);
    expect(facing("basin")).toEqual([]);
  });

  it("counts a piece that ends on the pan's centreline, as a `wc` does and a basin does not", () => {
    for (const [word, n] of [
      ["squat_wc", 1],
      ["wc", 1],
      ["basin", 0],
    ] as const) {
      const src = room(
        `furniture ${word} at (1000,100) size 450x600\n  furniture counter at (1225,900) size 600x600 rotate 180`,
      );
      expect(
        codes(src).filter((c) => c === "W_FURN_CLEARANCE"),
        word,
      ).toHaveLength(n);
    }
  });

  it("follows its own entry in the ruleset, never the one for `wc`", () => {
    const own = (c: Record<string, number>) => ({ ruleset: { frontClearanceByCategoryMm: c } });
    expect(codes(ahead(500), own({ squat_wc: 600 }))).toContain("W_FURN_CLEARANCE");
    expect(codes(ahead(500), own({ wc: 600 }))).not.toContain("W_FURN_CLEARANCE");
  });
});

suite("squat_wc · the seated-WC checks", () => {
  const SEATED = ["W_WC_SIDE_CLEARANCE", "W_ACCESSIBLE_WC_SIDE_WALL"];

  it("gives no seated-WC figure, and the coverage report says its sides were not measured", () => {
    for (const label of ["WC", "Accessible WC"]) {
      const src = room("furniture squat_wc at (110,100)", label);
      const { diagnostics, coverage } = lintWithCoverage(src);
      for (const c of SEATED) expect(diagnostics.map((d) => d.code)).not.toContain(c);
      expect(JSON.stringify(coverage)).toContain('"reason":"squat-pan"');
    }
    // The control: a seated WC there is short of its side, and files no such skip.
    const seated = lintWithCoverage(room("furniture wc at (110,100)"));
    expect(seated.diagnostics.map((d) => d.code)).toContain("W_WC_SIDE_CLEARANCE");
    expect(JSON.stringify(seated.coverage)).not.toContain("squat-pan");
  });
});
