/**
 * `open between` boundaries at one crossing (issue #368): the block left where they meet is
 * removed from the drawing, whole where every run is open, all but the wall left where one stands,
 * and nothing else moves.
 *
 * Why it is removed rather than reported: no statement asks for it, `describe()` names no such
 * thing, `column` is how a plan asks for one, and a warning would name a defect the author has no
 * way to fix. It is the bands' overlap, 120 x 120 mm in the filed plan.
 *
 * Every digest here was **measured against `src/` at `2649b9dd`** (`main` before the four-way
 * fix), with that tree extracted by `git archive` and its own digest body run against it, unless
 * its table says otherwise. A moved row is a finding to explain (`docs/testing.md` section 3),
 * never a re-pin.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 25 digests, of the
 * 25 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { sha256 } from "./helpers/digest.js";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, joinWallSet, lint, resolvePlan, toScene } from "../src/index.js";
import { loopWinding } from "../src/geometry/band.js";
import { classifyWallSet } from "../src/wall-classify.js";
import {
  type CompilerApi,
  allStoreysDigestWithDiagnostics,
  semanticDigestWith,
} from "./helpers/byte-identity-digest.js";
import { FLUSH, FOUR_OPEN, FOUR_OPEN_PLACED, THREE_OPEN_PLACED, UNMOVED } from "./tables/open-crossing-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

const wallsOf = (src: string) => {
  const ir = resolvePlan(src).ir;
  if (!ir) throw new Error("the plan must resolve");
  return ir.walls;
};

type Walls = ReturnType<typeof wallsOf>;
type At = { x: number; y: number };

/** Is there wall at `p` in what the joinery makes of these walls? */
const solidAt = (walls: Walls, p: At): boolean =>
  (joinWallSet(walls, [])?.result.outline ?? []).reduce((n, l) => n + loopWinding(l, p), 0) !== 0;

const stripped = (walls: Walls): Walls => walls.map((w) => ({ ...w, openings: [] }));

/** The points where `arms` `open between` runs end. */
const crossings = (walls: Walls, arms = 4): At[] => {
  const ends = walls.filter((w) => w._derived?.open).flatMap((w) => w.points);
  const same =
    (p: At) =>
    (q: At): boolean =>
      q.x === p.x && q.y === p.y;
  return ends.filter((p, i) => ends.findIndex(same(p)) === i && ends.filter(same(p)).length === arms);
};

/** The direction the one derived run left closed leaves `p` in. */
const standsAt = (walls: Walls, p: At): At => {
  const left = walls.filter(
    (w) => w._derived && !w._derived.open && w.points.length === 2 && w.points.some((q) => q.x === p.x && q.y === p.y),
  );
  expect(left).toHaveLength(1);
  const far = left[0]!.points.find((q) => q.x !== p.x || q.y !== p.y)!;
  return { x: Math.sign(far.x - p.x), y: Math.sign(far.y - p.y) };
};

const DIRECTIONS = {
  n: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  e: { x: 1, y: 0 },
  w: { x: -1, y: 0 },
};

/** Measured at `2649b9dd` (see the header). */
const FOUR_OPEN_SVG = "bea741f02facc55c5a946faa9727c6d4faae2d10c94ed4cd17989f04c653cc5e"; // RM1.5b: a printed negative half rounds away from zero (was b0e7b5ff). net room stamps and basis note (was 194956c0)
// RM9.718 (was 43f40eee). W_HABITABLE_NO_WINDOW hint only.
// RM9.905 (was fb06a338). W_HABITABLE_NO_WINDOW hint only.
// RM-D488: `detourRatio` counts from the door's inner wall face (was fb06a338).
const FOUR_OPEN_SEMANTIC = "a92ecca67e6d67de606393fcf3f8f08c22dd7010ec2ec623c5407748a0835af4"; // CV-F1 (was 49c3ae1b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
// was 6680e7767ccf03d14e31beeafec0c9eb502f2234f71ca9b524acfbbfb6d109fa. RM1.4: snapping is now reported: the plan writes
// `partition 120` under `grid 50` (drawn 100), so describe() carries two W_GRID_SNAPPED; with them removed the old digest returns.
// Then bb3dce0d; RM1.4: the W_GRID_SNAPPED span points at the written value (`120`, not the whole statement).
// RM9.718 (was 2e20a67c). W_HABITABLE_NO_WINDOW hint only.
// RM9.905 (was 8ce3b9a6). W_HABITABLE_NO_WINDOW hint only.
const PLACED_SEMANTIC = "bf06c29e5f42e54b0b68d82d1dc74818d4f19a53c5051ea3e368e26238fa128b"; // CV-F1 (was 90a48e9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header), the first three at `dff02717`. */
const UNMOVED_DIGESTS: [string, string][] = WHOLE.rows([
  ["two-open-corner", WHOLE.of("table:open-crossing-plans#UNMOVED[0][1]")],
  ["two-open-across", WHOLE.of("table:open-crossing-plans#UNMOVED[1][1]")],
  ["authored-fourth", WHOLE.of("table:open-crossing-plans#UNMOVED[2][1]")],
  ["wall-through", WHOLE.of("table:open-crossing-plans#UNMOVED[3][1]")],
  ["wall-over", WHOLE.of("table:open-crossing-plans#UNMOVED[4][1]")],
  ["wall-beside", WHOLE.of("table:open-crossing-plans#UNMOVED[5][1]")],
  ["authored-flush", WHOLE.of("table:open-crossing-plans#UNMOVED[6][1]")],
]);

/**
 * The plans whose crossing this fix draws differently: `[name, semantic, drawn]`.
 *
 * `semantic` (`describe()` + `lint()`) was **measured at `dff02717`**, `main` before this fix, by
 * the same `git archive` route, and has not moved, but for the wording `door-on-narrowed` says
 * beside its value. `drawn` (every page, `describe()`, `lint()`, diagnostics) is **re-pinned
 * deliberately at this fix**, and only the drawing moved in it: the reason stands beside each
 * value, and each `was` is the digest it held until now.
 */
const FLUSH_DIGESTS: [string, string, string][] = [
  // was 8116502d (at 2649b9dd, when it sat in the unmoved table). c|d ran 60 mm past the crossing, on its square cap and the
  // stubs of the three open runs; it now ends on the point, the issue's expected drawing.
  [
    "three-open",
    // CV-F1 (was c9072388): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was fe1ec48f). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 401e76a7). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 401e76a7).
    "fd1b14bc535634c3c64c71d21e5543d0dd0ec981755ba27c0b1a80a6223ab155",
    WHOLE.of("table:open-crossing-plans#FLUSH[0][1]"),
  ],
  // New rows, the same reading in the other three directions, at dff02717 the same 60 mm past.
  [
    "three-open-north",
    // CV-F1 (was 97b92846): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was fab43a60). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was fd274b03). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was fd274b03).
    "335017701bb2f8e1a4919a62dc369146974dcf224861fd01d766d8ee858c970d",
    WHOLE.of("table:open-crossing-plans#FLUSH[1][1]"),
  ],
  [
    "three-open-west",
    // CV-F1 (was 721bd2e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was a70e4cf0). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 0c3500f8). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0c3500f8).
    "ed8c15f3893f3732cce9cc74007f30311b4a9f746ced34c05858c215a09457ba",
    WHOLE.of("table:open-crossing-plans#FLUSH[2][1]"),
  ],
  [
    "three-open-east",
    // CV-F1 (was 76675bfb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was 3e6a0f3a). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was a6e4240c). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was a6e4240c).
    "ee5121ce286d5dad993701d42935da4486267e39d0ac50921f6b9e28f76a5658",
    WHOLE.of("table:open-crossing-plans#FLUSH[3][1]"),
  ],
  // New row: the wall left is 200 mm, and it ran 100 mm past on its own cap.
  [
    "three-open-thick",
    // CV-F1 (was aa604050): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was 1102dbe0). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was e953065f). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was e953065f).
    "284689a23764ac9cddd98c2d62d6e588ffc75cfae78ac291f72ea72eb044fe23",
    WHOLE.of("table:open-crossing-plans#FLUSH[4][1]"),
  ],
  // New row: the wall left is 60 mm, and the 120 mm block stood wider than it on both sides.
  [
    "three-open-thin",
    // CV-F1 (was 894aeef5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was d4b83b20). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was e5ad5c9c). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was e5ad5c9c).
    "99c9a92758a31f9999890ba7a6ba47eae6cfd471cd24decc53ad73ccb92abff8",
    WHOLE.of("table:open-crossing-plans#FLUSH[5][1]"),
  ],
  // was d3a57ef3 (at 2649b9dd, when it sat in the unmoved table). A `width` that stops short leaves the run standing at the
  // crossing, so this is `three-open` with the wall's far end cut by an opening: the same 60 mm.
  [
    "narrowed",
    // CV-F1 (was efa0f967): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was 3a3350c1). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was c3dfe56d). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was c3dfe56d).
    "d82e22fdf1c4dd409b449ba73f89bb1a39ab4954c5c5335d7519b099de7ee576",
    WHOLE.of("table:open-crossing-plans#FLUSH[6][1]"),
  ],
  // was 63d4b612 (at 2649b9dd, when it sat in the unmoved table). The same 60 mm; the door's jamb at y 3060 keeps the 60 mm
  // of c|d between it and the crossing, which is what stands there of the wall it hangs on.
  // The one row whose `semantic` moved, from 3023c5c4 (and `drawn`, from e83216f4): its one
  // W_OPENING_AT_JUNCTION called the open boundary at c|d's free end a partition wall, and now names
  // it for what is drawn. Three strings, the message and two hints; put them back and both old
  // digests come back, so nothing else in either payload moved.
  [
    "door-on-narrowed",
    // CV-F1 (was 6e080fe8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was efa200d0). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 47455105). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 47455105).
    "516f2da1abc0cf7768cbb22dcc507a907a3e131d370f72c99917343a894af48f",
    WHOLE.of("table:open-crossing-plans#FLUSH[7][1]"),
  ],
  // was a122b452 (at 2649b9dd, when it sat in the unmoved table), pinned then as outside #368's four. Three open runs meet
  // at the T and none stands, so its 120 mm square is the same pier: re-pinned on the issue's
  // "no wall material stays" now every arm at a point is read, whatever their number.
  // net room stamps and basis note (was ebcf80e7)
  [
    "open-tee",
    // RM9.528: what lights a room, stair arrivals and slides that fit (was 931fb92a).
    // RM9.718 (was 11280be2). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was efc5572e). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was efc5572e).
    "f6c768ab7449239784ceba4e874022489da19ed4352832fc2dc07b0a73f12643",
    WHOLE.of("table:open-crossing-plans#FLUSH[8][1]"),
  ],
  // New rows: one run stands at a T, and it ran 60 mm past the point as `three-open` did.
  [
    "tee-stem-stands",
    // CV-F1 (was 5e211ac0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was af5ad0c2). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 6ad6a246). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 6ad6a246).
    "a4237a13d2b6f708b9bc2ebc24886d20b7419ff6a818f84683895d3190922e2e",
    WHOLE.of("table:open-crossing-plans#FLUSH[9][1]"),
  ],
  [
    "tee-line-stands",
    // CV-F1 (was cdc23ca3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    // RM9.718 (was a672a39b). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was fa721c8a). W_HABITABLE_NO_WINDOW hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was fa721c8a).
    "9b4534e3d5559eb211aec4697e01861f17f89abbf9b98af38b41c1e924271e00",
    WHOLE.of("table:open-crossing-plans#FLUSH[10][1]"),
  ],
];

/** `describe()` + `lint()` of {@link THREE_OPEN_PLACED}, measured at `dff02717`. */
// was c8fb85b921a2bd06e974356a3e1b065b052d33ca53978a4035b1c4fee609001a. RM1.4: snapping is now reported, as for
// PLACED_SEMANTIC above (two W_GRID_SNAPPED for `partition 120` under `grid 50`); with them removed the old digest returns.
// Then 565dff9d; RM1.4: the W_GRID_SNAPPED span points at the written value.
// RM9.718 (was ab6bdc20). W_HABITABLE_NO_WINDOW hint only.
// RM9.905 (was 1be92bc5). W_HABITABLE_NO_WINDOW hint only.
const THREE_PLACED_SEMANTIC = "d0d2326cf3ba99fbc861620da41d53c6e248f689440e8cefa0b56664e66f39c7"; // CV-F1 (was cf41d127): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header): every plan of `examples/` and `test/fixtures/`. */
const CORPUS: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  ["examples/museum-wings.arch", WHOLE.of("examples/museum-wings.arch (no world)")],
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
]);

suite("four open boundaries at a crossing (#368)", () => {
  it("draws no wall at the crossing, and the drawing lost nothing but the square", () => {
    const svg = compile(FOUR_OPEN, { noCache: true }).svg ?? "";
    const square = " M 3940,2940 L 4060,2940 L 4060,3060 L 3940,3060 Z";
    expect(svg).not.toContain(square);
    // The square put back into both wall paths gives the old drawing to the byte.
    const before = svg.replace(/(<path d="M -150[^"]*)(" fill="(?:url\(#poche\)|none)")/g, `$1${square}$2`);
    expect(sha256(before)).toBe(FOUR_OPEN_SVG);
  });

  it("moves neither describe() nor lint()", () => {
    expect(semanticDigestWith(API, FOUR_OPEN)).toBe(FOUR_OPEN_SEMANTIC);
    expect(semanticDigestWith(API, FOUR_OPEN_PLACED)).toBe(PLACED_SEMANTIC);
  });

  it("keeps the square in the solid the analyses read, and adds no opening to the cuts", () => {
    const walls = wallsOf(FOUR_OPEN);
    const at = { x: 4000, y: 3000 };
    expect(solidAt(walls, at)).toBe(false);
    expect(solidAt(stripped(walls), at)).toBe(true);
    expect(joinWallSet(walls, [])?.cuts).toHaveLength(6); // four open, one door, one window
  });

  it("clears the crossing of a turned, mirrored instance too", () => {
    const walls = wallsOf(FOUR_OPEN_PLACED);
    const points = crossings(walls);
    expect(points).toHaveLength(2);
    for (const p of points) {
      expect(solidAt(walls, p)).toBe(false);
      expect(solidAt(stripped(walls), p)).toBe(true);
    }
  });

  it("files the same outline in the DXF's re-join as the drawing draws", () => {
    const ir = resolvePlan(FOUR_OPEN).ir;
    if (!ir) throw new Error("the plan must resolve");
    const scene = toScene(ir);
    const drawn = scene.nodes.find((n) => n.layer === "wallFace")?.prim;
    const refiled = classifyWallSet(scene.walls ?? [], (w) => w.category, ["exterior", "partition"]);
    expect(refiled?.outline).toEqual(drawn);
  });

  it("pins every unmoved plan", () => {
    expect(UNMOVED_DIGESTS.map(([n]) => n)).toEqual(UNMOVED.map(([n]) => n));
    expect(FLUSH_DIGESTS.map(([n]) => n)).toEqual(FLUSH.map(([n]) => n));
  });

  it.each(UNMOVED_DIGESTS)("%s draws what it drew", (name, digest) => {
    const src = UNMOVED.find(([n]) => n === name)?.[1] ?? "";
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });

  it.each(FLUSH_DIGESTS)("%s moves only as its row says", (name, semantic, drawn) => {
    const src = FLUSH.find(([n]) => n === name)?.[1] ?? "";
    expect(semanticDigestWith(API, src)).toBe(semantic);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(drawn);
  });

  it("covers every plan the corpus holds", () => {
    const files = ["examples", "test/fixtures"].flatMap((d) =>
      readdirSync(join(ROOT, d))
        .filter((f) => f.endsWith(".arch"))
        .map((f) => `${d}/${f}`),
    );
    expect(CORPUS.map(([f]) => f).sort()).toEqual(files.sort());
  });

  it.each(CORPUS)(
    "%s is byte-identical",
    (file, digest) => {
      expect(allStoreysDigestWithDiagnostics(API, readFileSync(join(ROOT, file), "utf8"))).toBe(digest);
    },
    30_000,
  );
});

suite("a crossing with one wall left, or none (#368)", () => {
  const STANDS = FLUSH.flatMap(([name, src, at, stands, half]) =>
    stands === null ? [] : [{ name, src, at, stands: DIRECTIONS[stands], half }],
  );

  it.each(STANDS)("$name: the wall left ends on the crossing, across its own width", ({ src, at, stands, half }) => {
    const walls = wallsOf(src);
    const off = (along: number, across: number): At => ({
      x: at.x + stands.x * along - stands.y * across,
      y: at.y + stands.y * along + stands.x * across,
    });
    // One millimetre into the wall it is wall, up to both its faces.
    for (const across of [0, half - 1, 1 - half]) expect(solidAt(walls, off(1, across))).toBe(true);
    // One millimetre the other way, nothing: no cap and no stub.
    for (const across of [0, half - 1, 1 - half]) expect(solidAt(walls, off(-1, across))).toBe(false);
    // And nothing wider than the wall stands beside it.
    expect(solidAt(walls, off(1, half + 1))).toBe(false);
    expect(solidAt(walls, off(1, -half - 1))).toBe(false);
  });

  it("clears a tee of three open runs", () => {
    const [, src, at] = FLUSH.find(([n]) => n === "open-tee")!;
    const walls = wallsOf(src);
    for (const dx of [-59, 0, 59]) {
      for (const dy of [-59, 0, 59]) {
        expect(solidAt(walls, { x: at.x + dx + 0.5, y: at.y + dy + 0.5 })).toBe(false);
      }
    }
  });

  it("clears it in a turned, mirrored instance too", () => {
    const walls = wallsOf(THREE_OPEN_PLACED);
    const points = crossings(walls, 3);
    expect(points).toHaveLength(2);
    for (const p of points) {
      const d = standsAt(walls, p);
      expect(solidAt(walls, { x: p.x + d.x, y: p.y + d.y })).toBe(true);
      expect(solidAt(walls, { x: p.x - d.x, y: p.y - d.y })).toBe(false);
    }
    expect(semanticDigestWith(API, THREE_OPEN_PLACED)).toBe(THREE_PLACED_SEMANTIC);
  });

  it.each(FLUSH.map(([name, src, at]) => ({ name, src, at })))(
    "$name keeps the block in the solid the analyses read, and adds no opening to the cuts",
    ({ src, at }) => {
      const walls = wallsOf(src);
      expect(solidAt(stripped(walls), { x: at.x + 1, y: at.y + 1 })).toBe(true);
      expect(joinWallSet(walls, [])?.cuts).toHaveLength(walls.reduce((n, w) => n + w.openings.length, 0));
    },
  );

  it.each(FLUSH.map(([name, src]) => ({ name, src })))(
    "$name files the same outline in the DXF's re-join as the drawing draws",
    ({ src }) => {
      const ir = resolvePlan(src).ir;
      if (!ir) throw new Error("the plan must resolve");
      const scene = toScene(ir);
      const drawn = scene.nodes.find((n) => n.layer === "wallFace")?.prim;
      const refiled = classifyWallSet(scene.walls ?? [], (w) => w.category, ["exterior", "partition"]);
      expect(refiled?.outline).toEqual(drawn);
    },
  );
});
