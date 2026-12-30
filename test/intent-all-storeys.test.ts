/**
 * Issue #365: on a plan with `level` blocks the intent's `rooms`, `roomsInclude` and
 * `totalAreaM2` read the whole building, as `grossInternalAreaM2` and `roomDimensions` always
 * did. Per-room `reachable` still reads the lowest storey: that needs a new `describe()` fact. The check reads `levels[]`; `describe()` keeps its contract (the
 * top-level facts are the lowest storey), and a single-storey plan is judged exactly as before.
 */

import { sha256 } from "./helpers/digest.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { makeNodeWorld } from "../src/cli/io.js";
import {
  type Intent,
  type Predicate,
  checkPredicates,
  compileIntent,
  describe,
  describeLevel,
  feedbackForResult,
  intentFromJson,
  validateIntent,
} from "../src/index.js";

/** The issue's plan, as filed: 30 m² on each storey, one room below and three above. */
const ISSUE_PLAN = `plan "intent over two storeys" {
  units mm
  level 0 "Ground" {
    room id=liv at (0,0) size 6000x5000 label "Living" uses living
    walls from rooms exterior 200 partition 100
    door on liv.bottom at 4500 from start width 900 swing inward
    window on liv.top width 1500
    stair id=s at (100,1200) size 900x2600 dir up
  }
  level 1 "Upper" {
    room id=land at (0,0) size 2000x5000 label "Landing" uses hall
    room id=bed1 right-of land size 4000x2500 label "Bed 1" uses bedroom
    room id=bed2 below bed1 size 4000x2500 label "Bed 2" uses bedroom
    walls from rooms exterior 200 partition 100
    door between land and bed1 at center width 800 swing into bed1
    door between land and bed2 at center width 800 swing into bed2
    window on bed1.right width 1200
    window on bed2.right width 1200
    stair id=s at (100,1200) size 900x2600 dir down
  }
}`;

/** The same id on two storeys is two rooms (`docs/language-reference.md`, Numbering): here a
 *  windowless bedroom below, and a study with a window above. */
const SAME_ID_PLAN = `plan "same id" {
  units mm
  level 0 "Ground" {
    room id=a at (0,0) size 4000x4000 label "Bedroom" uses bedroom
    walls from rooms exterior 200 partition 100
  }
  level 1 "Upper" {
    room id=a at (0,0) size 4000x4000 label "Study"
    walls from rooms exterior 200 partition 100
    window on a.right width 1200
  }
}`;

// TODO(EH3.4): differs from test/helpers/diag.ts in that it keeps an undefined code as `undefined`.
const codes = (src: string, intent: Intent): string[] => validateIntent(src, intent).violations.map((v) => v.code);

suite("the intent reads every storey (#365)", () => {
  it("passes the issue's plan and intent", () => {
    const { intent, errors } = intentFromJson({
      rooms: 4,
      roomsInclude: [{ concept: "bedroom", count: { min: 2, max: 2 }, windows: { min: 1 } }],
    });
    expect(errors).toEqual([]);
    const r = validateIntent(ISSUE_PLAN, intent!);
    expect(r.violations).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.assertions.map((a) => a.detail)).toEqual([
      "rooms: expected 4, got 4",
      'label: concept "bedroom" ok (found 2)',
      'windows: concept "bedroom" ok (found 2)',
    ]);
  });

  it("sums the total floor area over the storeys, and a miss prints the building's figure", () => {
    expect(codes(ISSUE_PLAN, { totalAreaM2: { min: 55, source: "brief" } })).toEqual([]);
    expect(validateIntent(ISSUE_PLAN, { totalAreaM2: { max: 40, source: "brief" } }).violations[0]?.message).toBe(
      "intent /totalAreaM2: total 60 m² outside [0, 40] (brief)",
    );
  });

  it("rounds the sum as describe() rounds a total", () => {
    const src = `plan "areas" {
      units mm
      level 0 { room id=a at (0,0) size 1100x1000 label "A" }
      level 1 { room id=b at (0,0) size 2200x1000 label "B" }
    }`;
    expect(validateIntent(src, { totalAreaM2: { max: 1, source: "brief" } }).assertions[0]?.detail).toBe(
      "area: total 3.3 m² outside [0, 1] (brief)",
    );
  });

  it("passes a one-storey figure through unrounded, whatever a caller put there", () => {
    const s = describe(`plan "p" {
 units mm
 room id=a at (0,0) size 1000x1000 label "A"
}`);
    const patched = { ...s, totals: { ...s.totals, floor_area_m2: 76.6123 } };
    expect(checkPredicates(compileIntent({ totalAreaM2: { max: 1, source: "brief" } }), patched)[0]?.detail).toBe(
      "area: total 76.6123 m² outside [0, 1] (brief)",
    );
  });

  it("holds a count, area or window band above the ground floor both ways", () => {
    const tooMany = { roomsInclude: [{ concept: "bedroom", count: { max: 1 } }] };
    expect(codes(ISSUE_PLAN, tooMany)).toEqual(["E_INTENT_ROOM_MISSING"]);
    const area = { min: 9, max: 11, source: "about 10 m²" };
    expect(codes(ISSUE_PLAN, { roomsInclude: [{ concept: "bedroom", count: { min: 2 }, areaM2: area }] })).toEqual([]);
    const tiny = { max: 5, source: "about 5 m²" };
    expect(codes(ISSUE_PLAN, { roomsInclude: [{ concept: "bedroom", areaM2: tiny }] })).toEqual(["E_INTENT_ROOM_AREA"]);
    expect(codes(ISSUE_PLAN, { roomsInclude: [{ concept: "bedroom", windows: { max: 1 } }] })).toEqual([
      "E_INTENT_NO_WINDOW",
    ]);
  });

  it("reads a window's facing on its own storey", () => {
    const facing = (f: "E" | "W"): string[] =>
      codes(ISSUE_PLAN, { roomsInclude: [{ concept: "bedroom", count: { min: 2 }, windows: { min: 2, facing: f } }] });
    expect(facing("E")).toEqual([]);
    expect(facing("W")).toEqual(["E_INTENT_NO_WINDOW"]);
  });

  it("applies policy B to a hall on any storey", () => {
    expect(validateIntent(ISSUE_PLAN, { rooms: 3 }).assertions[0]?.detail).toBe(
      "rooms: expected 3, got 4 (surplus is a circulation room — policy B)",
    );
    expect(codes(ISSUE_PLAN, { rooms: 3, roomsInclude: [{ concept: "hall" }] })).toEqual(["E_INTENT_ROOM_COUNT"]);
  });

  it("never credits one storey's window to the room with that id on another", () => {
    const windows = (concept: string, min: number): Intent => ({ roomsInclude: [{ concept, windows: { min } }] });
    expect(codes(SAME_ID_PLAN, windows("bedroom", 1))).toEqual(["E_INTENT_NO_WINDOW"]);
    expect(codes(SAME_ID_PLAN, windows("Study", 1))).toEqual([]);
    expect(codes(SAME_ID_PLAN, { rooms: 2 })).toEqual([]);
  });

  it("allows one surplus circulation room per storey (policy B), and no surplus that is not one", () => {
    const house = (upper: string) => `plan "house" {
  units mm
  level 0 "G" {
    room id=hall at (0,0) size 2000x4000 label "Hall" uses hall
    room id=liv right-of hall size 4000x4000 label "Living" uses living
    room id=kit right-of liv size 4000x4000 label "Kitchen" uses kitchen
    walls from rooms exterior 200 partition 100
  }
  level 1 "U" {
    ${upper}
    walls from rooms exterior 200 partition 100
  }
}`;
    const landing = 'room id=land at (0,0) size 2000x4000 label "Landing" uses hall';
    const bed = (id: string, where: string) => `room id=${id} ${where} size 4000x4000 label "Bed" uses bedroom`;
    const two = house(`${landing}
${bed("b1", "right-of land")}
${bed("b2", "right-of b1")}`);
    const brief = { roomsInclude: [{ concept: "bedroom", count: { min: 2, max: 2 } }] };
    const r = validateIntent(two, { ...brief, rooms: 4 });
    expect(r.violations).toEqual([]);
    expect(r.assertions[0]?.detail).toBe("rooms: expected 4, got 6 (surplus is 2 circulation rooms — policy B)");
    expect(r.assertions[0]?.score).toBe(0.5);
    // A surplus of three on two storeys is too many, and a surplus bedroom is not circulation.
    expect(codes(two, { ...brief, rooms: 3 })).toContain("E_INTENT_ROOM_COUNT");
    const extraBed = house(`${bed("b1", "at (0,0)")}
${bed("b2", "right-of b1")}
${bed("b3", "right-of b2")}`);
    expect(codes(extraBed, { rooms: 4 })).toEqual(["E_INTENT_ROOM_COUNT"]);
  });

  it("keeps a repeated id's doors on their own storey", () => {
    // `a` is the kitchen below and a store above, `b` the store below and a bedroom above, and the
    // only door between `a` and `b` is upstairs: no door joins the kitchen to a store or a bedroom.
    const plan = `plan "ids" {
  units mm
  level 0 "G" {
    room id=a at (0,0) size 4000x4000 label "Kitchen" uses kitchen
    room id=b at (4000,0) size 4000x4000 label "Store" uses storage
    walls from rooms exterior 200 partition 100
  }
  level 1 "U" {
    room id=a at (0,0) size 4000x4000 label "Store" uses storage
    room id=b at (4000,0) size 4000x4000 label "Bed" uses bedroom
    walls from rooms exterior 200 partition 100
    door between a and b at center width 800 swing into b
  }
}`;
    const result = validateIntent(plan, { adjacency: { requiredEdges: { kitchen: ["bedroom"] }, source: "brief" } });
    expect(result.violations.map((v) => v.code)).toContain("E_INTENT_NOT_ADJACENT");
  });

  it("finds an adjacency on any storey, and a stair is not one", () => {
    const edge = (a: string, b: string): Intent => ({
      adjacency: { requiredEdges: { [a]: [b] }, source: "brief" },
    });
    expect(codes(ISSUE_PLAN, edge("hall", "bedroom"))).toEqual([]);
    expect(validateIntent(ISSUE_PLAN, edge("living-room", "bedroom"))).toMatchObject({
      ok: true,
      violations: [{ code: "E_INTENT_NOT_ADJACENT", gate: false }],
    });
  });

  it("reads the building through checkPredicates, the eval's route, with or without a room-exists", () => {
    const intent: Intent = { rooms: 4, totalAreaM2: { min: 55, source: "brief" } };
    const s = describe(ISSUE_PLAN);
    expect(checkPredicates(compileIntent(intent), s).every((a) => a.pass)).toBe(true);
    const bare: Predicate[] = [
      { kind: "room-windows", concept: "bedroom", min: 2, gate: true },
      { kind: "room-area", concept: "bedroom", min: 2, minM2: 9, source: "brief", gate: true },
    ];
    expect(checkPredicates(bare, s).map((a) => a.pass)).toEqual([true, true]);
  });

  it("reads one storey when the summary is narrowed to it", () => {
    const narrowed = describeLevel(describe(ISSUE_PLAN), 1);
    expect(checkPredicates(compileIntent({ rooms: 3 }), narrowed)[0]?.detail).toBe("rooms: expected 3, got 3");
  });

  it("names the measured fact in the feedback", () => {
    expect(feedbackForResult(validateIntent(ISSUE_PLAN, { rooms: 7 }))[0]).toContain("expected 7, got 4");
  });

  it("leaves describe() alone: the top-level facts are still the lowest storey", () => {
    const s = describe(ISSUE_PLAN);
    expect(s.rooms.map((r) => r.id)).toEqual(["liv"]);
    expect(s.windows.map((w) => w.room)).toEqual(["liv"]);
    expect(s.totals).toMatchObject({ rooms: 1, windows: 1, floor_area_m2: 30 });
    expect(s.levels?.map((l) => l.rooms.length)).toEqual([1, 3]);
  });

  it("judges a single `level` block exactly as the same plan without one", () => {
    const body = `room id=bed at (0,0) size 4000x3000 label "Bedroom" uses bedroom
      walls from rooms exterior 200 partition 100
      window on bed.right width 1200`;
    const intent: Intent = {
      rooms: 2,
      roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }],
      totalAreaM2: { max: 5, source: "brief" },
    };
    const flat = validateIntent(`plan "p" {\n units mm\n ${body}\n}`, intent);
    const levelled = validateIntent(`plan "p" {\n units mm\n level 0 {\n ${body}\n }\n}`, intent);
    expect(levelled.assertions).toEqual(flat.assertions);
    expect(levelled.violations).toEqual(flat.violations);
  });
});

/**
 * The byte law for a plan with no `level` blocks. No example carries an intent, so each is held
 * to intents written to reach every read this change touches, in both verdicts. Each digest is
 * SHA-256 of the whole `validateIntent` result, diagnostics included. RM9.766 re-took the 30
 * digests with this test's body on main (7ffb40abf9f1c4e2e857113fe065d91d1c29b5d3).
 * The bathroom probe spells out both zero bounds because that version reads a lone window
 * maximum of zero as the impossible range 1–0. This keeps the single-storey check independent
 * of the corrected default. `accessible` has no row only because a digest
 * keyed by that word trips gitleaks (`docs/agents/gotchas.md`). A new example needs no row. An
 * edit to a listed example can move its row, as it moves every corpus digest: explain the move,
 * then re-take it.
 */
suite("a single-storey plan is judged byte for byte as before (#365)", () => {
  const PROBES: Intent[] = [
    {
      rooms: 4,
      roomsInclude: [
        { concept: "bedroom", count: { min: 1, max: 2 }, windows: { min: 1, facing: "S" } },
        { concept: "bathroom", areaM2: { min: 3, max: 9, source: "brief" }, windows: { min: 0, max: 0 } },
        { concept: "hall" },
        { concept: "r1" },
      ],
      totalAreaM2: { min: 30, max: 80, source: "brief" },
      adjacency: { requiredEdges: { kitchen: ["living-room"], bedroom: ["hall"] }, source: "brief" },
      reachable: true,
    },
    {
      rooms: 1,
      roomsInclude: [{ concept: "living-room", windows: { min: 1, facing: "street" } }],
      totalAreaM2: { min: 1000, source: "brief" },
    },
    { totalAreaM2: { max: 1000, source: "brief" }, roomsInclude: [{ concept: "kitchen", count: { min: 0 } }] },
  ];

  const digest = (source: string): string => {
    const world = makeNodeWorld("examples");
    const results = PROBES.map((p) => validateIntent(source, p, { world }));
    return sha256(JSON.stringify(results));
  };

  const BASELINE: Record<string, string> = {
    aquarium: "5c8123a40c1ddc65a56f0900b34a31c420c7bfd1fc28f2166584156375f619a2",
    attached: "76aaf7a15fb8b11e90182493b5f5143393c23d8bbe37fbf7a9a987816e3d965d",
    bungalow: "e1e230b3c573ad7601d1aafef1a6c4228fa328f44e86d0152a52af848db647ca",
    "classroom-block": "c4026f20f08bce07415e1764b8941ce1814e91ec9434e7a3cbadfe52fc220bbd",
    clinic: "42efccbd31177c7242442c84ef24118c2696ae2b0ae0f9fc6ab77eb481644d2f",
    "corner-cafe": "b0d7f9710e42fb8ab173c036ccb7f1ebbeb0904ddc7c6837dfe730aae9da1a5f",
    // RM9.763 reports how many matching rooms exceed the maximum.
    "courtyard-house": "7409548aeb59a4d4b6f9a3da2d0b67010af522dc8613ac7c9971cb40dd1db84f",
    "furnished-flat": "e93d1282bf7f7ec5f67d6e2769b21e4b00008d84fcd0640d4712bb1cf88d6cdd",
    "gallery-l": "600e55220e8f85a3b00339e12a80a827346ce634996d44dbf130beb3e6d3ac4b",
    "garden-loft": "827a39fd5bd48bcaada216c1201ed1575fe7c6bbd481ff8acf9c4b1b42c1ad54",
    "hexagon-pavilion": "50edf40bc8cf07eabee102b2abbfd412937b6d03b8368e65bf4f43ee285d9bf8",
    imports: "1d80812388a7584f10d2ee0d201de63ce895cb98233c038a15af63c3ae68a209",
    "laneway-house": "88029261aff3d0f4feedc2071137f091e257e920ea44649f5ec2ed0623482459",
    library: "a12583aa9ec5cd67cf8e1fe94cc3438d642a8fe5bf6b804fb8d24de263595071",
    materials: "e73b02000c9cf13c9531afb7d4dcb11310f0d52f62f9bdb603e455f00a41a1f9",
    "museum-wing": "acd87aa3e5c8fcde95dbd973e27a47194284c4c332c0999f93f769baff3b1103",
    "museum-wings": "d0bd0f79ab9cf5572002fd1209c67d296f757c8e167f94f1a0a5d1e2d4d77bf5",
    museum: "6cec0e543ef39b05f20b5d74183e30cd1fa457b8248707f4032059a0f1ae0b0a",
    "one-room": "3e2e167c2973bb7a2e298514f6ca0631e472e069365ab83af8215a99077429f8",
    parametric: "b525f34d9c3133cf838756f5bc00d4302592f51fccff6c35e9c2b47fcc75affb",
    "practice-office": "4712ea193af6046d1e3a6b6425636f960af7a591c5bc96210f6c3306f9aeee31",
    relational: "2707e9c1edd4c04409bbc1d1be7f90e16619c0e130da034ffcbb320ac5eee94e",
    remodel: "36d87593d324027e7fc21026488b919a3dd3660dbb9905291edcf60bb749c0bd",
    "sheet-notes": "3369f8d53226273e4d8ce314b9649220a6c2a2f3f118f7ae290fd9b67e86d9bf",
    studio: "fb76123fdeb2fafce21acbad4a74bc1c3c75f2578c8f5ce2666c94800873a728",
    // RM9.763 reports how many matching rooms exceed the maximum.
    "terrace-row": "1656045dc7f28b4b3c7361550395fc6243b09825d184adb612f9d2fb19c22279",
    themed: "3b9b75a70d816185ff1a7a339baca6058adeab2fb1542c710e850f3e717d5f3b",
    "tiny-house": "b782d47dcbb35828df9d22301ce013e6983c65cf3743d617720f8bf11f23180b",
    "transit-hall": "06c0aff66b7d5df56d055e2fd49ef54a59694088ee336b2ce2d1dcd2d536a14a",
    "two-bed": "04fe668bf46d8f5cd0f7e5b4d93c36232ea3a8ff5a8eb4a8eaa65fe19cacbbc4",
  };

  it("holds over the examples with no `level` blocks", () => {
    const rows: ByteRow[] = [];
    for (const [file, sha] of Object.entries(BASELINE)) {
      const source = readFileSync(`examples/${file}.arch`, "utf8");
      expect(describe(source, { world: makeNodeWorld("examples") }).levels, file).toBeUndefined();
      rows.push([file, sha, digest(source)]);
    }
    expectByteRows(rows);
  }, 60_000);
});
