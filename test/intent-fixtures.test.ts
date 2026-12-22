/** Intent `roomsInclude[].fixtures` (RM9.90): fixture counts per room concept — two WCs against "one", families, containment, storeys, the JSON contract. */

import { describe, expect, it } from "vitest";
import { compileIntent, type Intent, INTENT_JSON_SCHEMA, intentFromJson, validateIntent } from "../src/index.js";

/** A bedroom and a bathroom; the bathroom's pieces are spliced in per test. */
const plan = (bathPieces: string, extra = ""): string => `plan "Fx" {
  units mm
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall partition thickness 100 { (3000,0) (3000,4000) }
  room id=r_bed at (0,0) size 3000x4000 label "Bedroom" uses bedroom
  room id=r_bath at (3000,0) size 3000x4000 label "Bathroom" uses bath
  door id=d_main at (1500,4000) width 900 wall exterior hinge left swing in
  door id=d_int at (3000,2000) width 800 wall partition hinge left swing in
  window at (0,2000) width 1200 wall exterior
${bathPieces}
${extra}
}`;

const TWO_WCS = plan(
  "  furniture wc at (3400,300) size 400x700 in r_bath\n  furniture wc at (4200,300) size 400x700 in r_bath",
);
const ONE_WC = plan("  furniture wc at (3400,300) size 400x700 in r_bath");

const wants = (min: number | undefined, max: number | undefined, category = "wc"): Intent => ({
  roomsInclude: [
    {
      concept: "bathroom",
      fixtures: [{ category, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }],
    },
  ],
});

describe("intent fixtures: the two-WC bathroom", () => {
  it("a bathroom drawn with two WCs fails a brief that asks for one (gating)", () => {
    const r = validateIntent(TWO_WCS, wants(1, 1));
    expect(r.ok).toBe(false);
    const v = r.violations.find((x) => x.code === "E_INTENT_FIXTURE_COUNT");
    expect(v).toBeDefined();
    expect(v?.gate).toBe(true);
    expect(v?.message).toContain("/roomsInclude/0/fixtures/0");
    expect(v?.message).toContain("2");
  });

  it("the same plan passes a brief that asks for two", () => {
    const r = validateIntent(TWO_WCS, wants(2, 2));
    expect(r.ok).toBe(true);
    expect(r.violations).toEqual([]);
  });

  it("too few fails as well as too many", () => {
    expect(validateIntent(ONE_WC, wants(2, undefined)).violations.map((v) => v.code)).toEqual([
      "E_INTENT_FIXTURE_COUNT",
    ]);
    expect(validateIntent(ONE_WC, wants(1, undefined)).ok).toBe(true);
    expect(validateIntent(plan(""), wants(undefined, 0)).ok).toBe(true);
  });
});

describe("intent fixtures: what counts", () => {
  it("a category's family counts: a `toilet` is a `wc`, and asking for `toilet` counts `wc`", () => {
    const toilet = plan("  furniture toilet at (3400,300) size 400x700 in r_bath");
    expect(validateIntent(toilet, wants(1, 1)).ok).toBe(true);
    expect(validateIntent(ONE_WC, wants(1, 1, "toilet")).ok).toBe(true);
    expect(validateIntent(ONE_WC, wants(1, 1, "basin")).ok).toBe(false);
  });

  it("a piece with no `in` counts in the room its footprint's centre stands in", () => {
    const loose = plan("  furniture wc at (3400,300) size 400x700\n  furniture wc at (400,300) size 400x700");
    // One pan stands in the bathroom, the other in the bedroom.
    expect(validateIntent(loose, wants(1, 1)).ok).toBe(true);
  });

  it("a piece declared `in` a room counts there", () => {
    const declared = plan("  furniture wc at (3400,300) size 400x700 in r_bath");
    expect(validateIntent(declared, wants(1, 1)).ok).toBe(true);
  });

  it("only the rooms credited to the concept count", () => {
    // A WC in the bedroom does not count toward the bathroom.
    const bedWc = plan("", "  furniture wc at (400,300) size 400x700 in r_bed");
    expect(validateIntent(bedWc, wants(1, undefined)).ok).toBe(false);
  });

  it("a plan with `level` blocks counts each storey's pieces in that storey's own rooms", () => {
    // The ids swap roles between storeys and the levels are written top first, so pairing a
    // storey's pieces with another storey's rooms would count 1, not 2.
    const two = `plan "L" {
  units mm
  level 1 {
    room id=x at (0,0) size 3000x4000 label "Bathroom" uses bath
    room id=b at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
    furniture wc at (3400,300) size 400x700
  }
  level 0 {
    room id=b at (0,0) size 3000x4000 label "Bathroom" uses bath
    room id=x at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
    furniture wc at (400,300) size 400x700
    furniture wc at (1400,300) size 400x700
  }
}`;
    const exactly = (n: number): Intent => ({
      roomsInclude: [{ concept: "bathroom", count: { min: 2 }, fixtures: [{ category: "wc", min: n, max: n }] }],
    });
    expect(validateIntent(two, exactly(2)).ok).toBe(true);
    expect(validateIntent(two, exactly(1)).violations.map((v) => v.code)).toEqual(["E_INTENT_FIXTURE_COUNT"]);
  });

  it("a room's floor is its shape: a piece in an arc edge's bulge counts, though the chord would leave it out", () => {
    const arc = `plan "Arc" {
  units mm
  room id=r_bath polygon (0,0) (4000,0) (4000,3000) arc (0,3000) radius 2500 cw label "Bathroom" uses bath
  furniture wc at (1800,3300) size 400x600
}`;
    expect(validateIntent(arc, wants(1, 1)).ok).toBe(true);
  });

  it("a piece straddling a partition counts in the room that holds its centre, once", () => {
    // Centre at (3100, 650): inside the bathroom (x ≥ 3000), its left edge over the bedroom.
    const straddle = plan("", "  furniture wc at (2900,300) size 400x700");
    expect(validateIntent(straddle, wants(1, 1)).ok).toBe(true);
  });
});

describe("intent fixtures: an intent without them is unchanged", () => {
  it("no `fixtures`, no fixture predicate", () => {
    const kinds = compileIntent({ roomsInclude: [{ concept: "bathroom" }] }).map((p) => p.kind);
    expect(kinds).toEqual(["room-exists"]);
  });

  it("the result of an intent without `fixtures` is the result it always was", () => {
    const without: Intent = { roomsInclude: [{ concept: "bathroom", windows: { min: 0 } }] };
    const r = validateIntent(TWO_WCS, without);
    expect(r.ok).toBe(true);
    expect(r.assertions.map((a) => a.predicate.kind)).toEqual(["room-exists", "room-windows"]);
    expect(r.total).toBe(2);
  });

  it("each fixture entry is one gating assertion, counted in `total` and the `labels` subscore", () => {
    const r = validateIntent(TWO_WCS, wants(1, 1));
    expect(r.total).toBe(2);
    expect(r.satisfied).toBe(1);
    expect(r.subscores.labels).toBe(0.5);
  });
});

describe("intent fixtures: the JSON contract", () => {
  it("accepts a fixture count", () => {
    const { intent, errors } = intentFromJson({
      roomsInclude: [{ concept: "bathroom", fixtures: [{ category: "wc", min: 1, max: 1 }] }],
    });
    expect(errors).toEqual([]);
    expect(intent).not.toBeNull();
  });

  it("refuses an empty category, a missing bound, a reversed band and unknown keys", () => {
    const err = (fixtures: unknown): string[] =>
      intentFromJson({ roomsInclude: [{ concept: "bathroom", fixtures }] }).errors;
    expect(err([{ category: "", max: 1 }])).toEqual([
      '/roomsInclude/0/fixtures/0/category: expected a furniture category (e.g. "wc", "basin", "shower")',
    ]);
    // Any word the language accepts as a furniture category, catalogued or not.
    expect(err([{ category: "sauna_heater", max: 1 }])).toEqual([]);
    expect(err([{ category: "wc" }]).join("\n")).toContain("/roomsInclude/0/fixtures/0");
    expect(err([{ category: "wc", min: 2, max: 1 }]).join("\n")).toContain("/roomsInclude/0/fixtures/0");
    expect(err([{ category: "wc", max: 1, colour: "white" }])).toContain(
      "/roomsInclude/0/fixtures/0/colour: unknown key",
    );
    expect(err({ wc: 1 })).toEqual(["/roomsInclude/0/fixtures: expected an array"]);
  });

  it("the schema describes `fixtures`, additive and closed", () => {
    const item = (
      INTENT_JSON_SCHEMA as { properties: { roomsInclude: { items: { properties: Record<string, unknown> } } } }
    ).properties.roomsInclude.items.properties.fixtures as {
      type: string;
      items: { additionalProperties: boolean; required: string[] };
    };
    expect(item.type).toBe("array");
    expect(item.items.additionalProperties).toBe(false);
    expect(item.items.required).toEqual(["category"]);
  });
});
