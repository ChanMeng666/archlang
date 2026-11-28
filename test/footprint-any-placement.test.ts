/**
 * A catalogued footprint under every placement (card CO-2): `furniture wc in bath anchor right`
 * and `furniture wc at (x,y)` may leave `size` out, as `against` always could, and a kind with no
 * footprint is `E_FURN_SIZE` with a message that says so.
 *
 * ## The orientation rule
 *
 * The footprint is catalogued wall-relative, `along` × `depth`. `against` reads it as it reads a
 * written size (along × depth) and derives the turn, unchanged. `at` and `in` take a plan W×H, so
 * the default is the footprint at the piece's quarter-turn: back north at rotate 0 (`along`
 * across, `depth` down), its two sides swapped under a written `rotate 90|270`. Under
 * `in … anchor <a>`, for a kind whose facing means something and that is not turned by hand
 * (`rotate`/`facing` absent), when exactly one edge the anchor names has a wall behind it, the
 * back goes on that edge: the footprint is laid along it, and the derived turn follows from the
 * existing rule. Otherwise the rotate-0 footprint stands, and the existing derivation reads its
 * shape as it reads a written size (a corner walled on both edges backs onto the edge that
 * shape fits). `facing` settles after the position, so it reads the rotate-0 footprint, and a
 * turn onto the footprint's short side is the existing `E_FACING_TRANSPOSED`.
 *
 * Under a `grid` the footprint snaps as a written size does, and every placement reports it as one
 * is reported (`W_GRID_SNAPPED`, naming the "catalogued size"; `against` since CO.1). Under
 * `at`/`in` a side that snaps to 0 is `E_FURN_SIZE`. Under `against` it is not: it stays one
 * `W_GRID_SNAPPED` that names the side, because `against` snapped its footprint silently before
 * CO.1 and a plan that compiled then still compiles (RM-D56). A written `against` size that
 * snaps to 0 is `E_FURN_SIZE`, as it always was.
 *
 * ## The twin law
 *
 * Every default is one an author could have written. For every family and alias with a
 * footprint, under every form in {@link FORMS} (with and without a `grid`), the statement without
 * `size` compiles to the same SVG, `describe()` and `lint()` as its twin, the same statement with
 * the footprint the rule names written out as `size`. Two differences are allowed, and nothing
 * else: (1) byte spans, since the twin is longer by its `size` clause; (2) under a grid, the
 * default's `W_GRID_SNAPPED` says `catalogued size` where the twin's says `size`. The diagnostics
 * come in the same order, the snap note included. A footprint with a side that the grid takes to
 * 0 has no error-free twin, so it is checked on its own: under `at`/`in` the default is exactly
 * one `E_FURN_SIZE` that names the catalogued and the snapped size; under `against`, the one
 * exception, it is no error and exactly one `W_GRID_SNAPPED` that names the zeroed side.
 *
 * ## The law
 *
 * A plan that compiled before compiles identically: only a `size`-less `at`/`in` statement read
 * differently, and each of those was an error. Each row is `surfaceDigest`
 * (`test/helpers/clause-order-law.ts`): every storey's SVG + `describe()` + `lint()` +
 * `compile().diagnostics`. The rows were **measured on `main` at `60e2436c`, before the first
 * `src/` edit of this change**, by that helper body (a scratch script imported it, as this test
 * does). A deliberate plant (`against` taking the footprint transposed) moved rows here, so the
 * law can fail. A moved row is a finding to explain, never a re-pin.
 *
 * CO.1 made `against` report its snapped footprint, which seven examples relied on silently
 * (`courtyard-family`, `garden-house`, `hillside-villa`, `museum`, `remodel`, `two-bed`,
 * `showcase/garden-courtyard`). They now write the snapped size out, so they stay warning-free and
 * these rows reproduce unchanged: no row was re-pinned.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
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

import { readFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { resolve } from "../src/ir.js";
import type { RFurniture } from "../src/ir.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { defaultFootprint, orientationMatters } from "../src/fixtures-catalog.js";
import { archFilesUnder, type ClauseLawApi, surfaceDigest } from "./helpers/clause-order-law.js";

const ROOT = resolvePath(".");
const API: ClauseLawApi = {
  compile,
  describe,
  lint,
  parse: (src) => parse(src),
  worldAt: (dir) => makeNodeWorld(dir),
};

/** `[surface digest, file]`, measured on `main` at `60e2436c` (see the header). */
const BASELINE: [string, string][] = [
  ["5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c", "examples/accessible.arch"],
  ["0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2", "examples/aquarium.arch"],
  ["07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc", "examples/attached.arch"],
  ["38feafb20aa27f81287fe78894b9b75275d905f6c8330b697cf7d02f02d76cd5", "examples/bungalow.arch"], // CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["4d558795c0b345b3a9a1e5454bc476125983a63dee7d3227c0d3afe09b7ed3bd", "examples/classroom-block.arch"],
  ["6a8b78ce84d10bea939f48f431d16e127cb95b982f473d33072889e110ff4788", "examples/clinic.arch"],
  ["21e81f0b90b8285b7df189caad7a20d0f63413275a7673252681954d352d4434", "examples/corner-cafe.arch"], // CV11-examples (was d669e11a): example source edited (hob landings added)
  ["ecdde2728d1fc85cd963ce651de606d0c19ccdf0066f62135afe65fd0015e8d5", "examples/courtyard-family.arch"], // CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["87c6418e8dab8bb1171156cd731600256b9dba197f1702a448036e1fff096f64", "examples/courtyard-house.arch"], // CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added)
  ["b5cba498f6b0bb0bf349929d2ea18b5354dd27c28f599e79bae0b20f85c5b5a9", "examples/furnished-flat.arch"], // CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e", "examples/gallery-l.arch"],
  ["b7c8ce117c2759562430fe9b42e1c3501e2ddd6c2d1d0f8da76f1d9332a08a8c", "examples/garden-house.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added)
  ["8af3d3941d9bb530bdf62e212f0d00e961b30fd4362f310a38118f2b23308075", "examples/garden-loft.arch"], // CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["752b391b72fa247a99b979b8e1f4fc6f7a6783316cd29ad0bea4447245b0e311", "examples/hexagon-pavilion.arch"], // CV13 (was 3078765c): example source edited (chairs added)
  ["06b1da1571e8f7ea3032deda48d56b71e003179d8b89bf453b72233eec50a7df", "examples/hillside-villa.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["c6d20a240cb743fce6469aa6f2ac474345aaa8d07ab64b5e07b65e7f528eb838", "examples/imports.arch"], // CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["acde10d2abc691a45d1520baad6605c682e293bcf71f000aa85d5b3d143a3e76", "examples/knob-flat.arch"], // CV11-examples (was 578ec755): example source edited (hob landings added)
  ["72918224314000b5dcf20014819d3e273433d2b6eda7a26484683b00cb48b0f1", "examples/laneway-house.arch"], // CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804", "examples/lib/doors.arch"],
  ["57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310", "examples/lib/fixtures.arch"],
  ["adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b", "examples/lib/furniture.arch"],
  ["e85129bec28c74e4da03ad046758693ac6768e5ecbec7be4f92e5edfa432ddc4", "examples/library.arch"], // CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["b3d629675b1a43d4d1113f10b38e732d0b826fdb2b019fcf14ac4b166abd435d", "examples/materials.arch"],
  ["add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7", "examples/museum-wing.arch"],
  ["4acccb8ead0234e18186574c23a4c795d32c6a8f819fc67a983cebea337b8b29", "examples/museum-wings.arch"],
  ["bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713", "examples/museum.arch"],
  ["8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120", "examples/one-room.arch"],
  ["7cceeb1be4622a8b84e1625a124d31f44fdfc15cd5362c4f4f25fa67f5560989", "examples/parametric.arch"],
  ["5834d23aa4598a6efe9d17724ffeadc71e5eb5779c9ace102776429fb77adbb6", "examples/practice-office.arch"], // CV11-examples (was bf127fd8): example source edited (hob landings added)
  ["5961f2f4162b4f5f209f4d4735f6bd4c284a8cea3c87a3b38e38186866b4be29", "examples/relational.arch"], // CV11-examples (was d99a898c): example source edited (hob landings added)
  ["6e70087687220253f4c097453fa4d120164b7cb02a36ed2a8990e3082288ea7e", "examples/remodel.arch"], // SR.15 (was 5fd914bb); CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["708332c1a3f4cf35989718277b996af6f718d2e5fb8bd3d2912d8f87f7d61a2a", "examples/sheet-notes.arch"],
  ["f71aacc239a5bc518ea19e16c2152c3be59239bf96f73ae5248fa80fa23e3c75", "examples/showcase/garden-courtyard.arch"], // CV13 (was 54adc1b8): example source edited (chairs added)
  ["4833f2f138cb682fa15ca06b0cc84171ea4820dacd5ec52b6a2d5da65bca2765", "examples/studio.arch"], // CV11-examples (was b64f7234): example source edited (hob landings added)
  ["fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16", "examples/terrace-row.arch"], // CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["edd65eb6b725687bb30a7c956132e01bc2b9c57d772afaa9c234745af332f8bf", "examples/themed.arch"],
  ["680b175fd29d0f670bc43f7aee92a1532dd0433dc55e07eb82d5ca4f8a30ed4c", "examples/tiny-house.arch"], // CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["c6c253bed9c6f9698666f74dda3c2e878ccb4a6b0d032304411bc18c83892cd7", "examples/townhouse.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be", "examples/transit-hall.arch"],
  ["4278a96ba7b215a43f121d04bd47fd94c94ab0c145cb7f7a2a7aba5201e2c6a2", "examples/turning-stair.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["1785700c07cceb74cf97952a853a2ee27ce08d90874e454358ca338fda14e497", "examples/two-bed.arch"], // CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["cc78135a93142ad300ae732267abf94840bb8d00f967a211e12438b28dbfaa1e", "examples/two-storey.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
];

/** A 10 m square room, walled on its four edges (`walled`) or standing alone, on an optional grid. */
const plan = (statement: string, walled = true, grid?: number): string => `plan "P" {
  units mm
${grid ? `  grid ${grid}\n` : ""}${walled ? "  wall id=w exterior thickness 200 { (0,0) (10000,0) (10000,10000) (0,10000) close }\n" : ""}  room id=r at (0,0) size 10000x10000 label "R"
  ${statement}
}`;

const errors = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);

const pieceOf = (src: string): RFurniture =>
  resolve(parse(src).plan!).ir.elements.find((e): e is RFurniture => e.kind === "furniture")!;

/**
 * The whole surface of one plan: the drawing, `describe()` and `lint()`, without byte spans. The
 * two statements compared differ in length by the `size` clause, so every span after it moves.
 */
const surface = (src: string): string =>
  JSON.stringify([compile(src, { noCache: true }).svg, describe(src), lint(src)], (k, v) =>
    k === "span" ? undefined : v,
  );

/** The one wording the twin law allows to differ: a default's snap note names its source. */
const asTwin = (surfaceText: string): string => surfaceText.replaceAll('\\" catalogued size ', '\\" size ');

/** Every family and every alias with a footprint (an alias has its own catalogue row). */
const SIZED = FIXTURE_CATEGORIES.filter((c) => defaultFootprint(c) !== null);

/** `grid g` snapping, as the resolver does it (`ctx.snap`). */
const snapped = (v: number, g: number | undefined): number => (g ? Math.round(v / g) * g : v);

interface Form {
  /** The placement and any turn, written after the category. */
  placement: string;
  walled: boolean;
  /** A `grid` the plan sets; absent = none. */
  grid?: number;
  /** The plan size (or, for `against`, along × depth) the rule names, from the footprint. */
  size(fp: { along: number; depth: number }, oriented: boolean): [number, number];
  /** The quarter-turn the piece resolves to; `undefined` = none. */
  rotate?(oriented: boolean): number | undefined;
}

const ALONG = (fp: { along: number; depth: number }): [number, number] => [fp.along, fp.depth];
const ACROSS = (fp: { along: number; depth: number }): [number, number] => [fp.depth, fp.along];

/** Every placement form, with the footprint the orientation rule names for it. */
const FORMS: Form[] = [
  { placement: "at (2000,2000)", walled: true, size: ALONG, rotate: () => undefined },
  { placement: "at (2000,2000) rotate 90", walled: true, size: ACROSS, rotate: () => 90 },
  { placement: "at (2000,2000) rotate 180", walled: true, size: ALONG, rotate: () => 180 },
  { placement: "in r centered", walled: true, size: ALONG, rotate: () => undefined },
  { placement: "in r centered rotate 270", walled: true, size: ACROSS, rotate: () => 270 },
  { placement: "in r anchor top", walled: true, size: ALONG, rotate: () => undefined },
  {
    placement: "in r anchor left",
    walled: true,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 270 : undefined),
  },
  {
    placement: "in r anchor right flush",
    walled: true,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 90 : undefined),
  },
  { placement: "in r anchor left", walled: false, size: ALONG, rotate: () => undefined },
  { placement: "in r anchor left rotate 90", walled: false, size: ACROSS, rotate: () => 90 },
  // A corner walled on both edges: the rotate-0 footprint, and the existing derivation reads its shape.
  { placement: "in r anchor bottom-right", walled: true, size: ALONG },
  { placement: "against wall w segment 0 offset 3000 in r", walled: true, size: ALONG },
  { placement: "against r.left offset 3000", walled: true, size: ALONG },
  // Under a grid. 100 moves many footprints and zeroes none; 300 zeroes ten, which have no twin.
  { placement: "at (2000,2000)", walled: true, grid: 100, size: ALONG, rotate: () => undefined },
  { placement: "at (2000,2000) rotate 90", walled: true, grid: 300, size: ACROSS, rotate: () => 90 },
  { placement: "in r centered", walled: true, grid: 300, size: ALONG, rotate: () => undefined },
  {
    placement: "in r anchor right flush",
    walled: true,
    grid: 300,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 90 : undefined),
  },
  { placement: "in r anchor left", walled: false, grid: 100, size: ALONG, rotate: () => undefined },
  // `against` under a grid (CO.1): 200 moves many footprints and zeroes a side of some (a mirror's 50 mm depth).
  { placement: "against wall w segment 0 offset 3000 in r", walled: true, grid: 200, size: ALONG },
  { placement: "against r.left offset 3000", walled: true, grid: 100, size: ALONG },
];

const formName = (f: Form): string =>
  `${f.placement}${f.walled ? "" : " (no walls)"}${f.grid ? ` on grid ${f.grid}` : ""}`;

/** Does the grid take a side of this footprint (as the form lays it) to 0? */
const zeroed = (c: string, f: Form): boolean =>
  f.size(defaultFootprint(c)!, orientationMatters(c)).some((v) => snapped(v, f.grid) <= 0);

/** `furniture <c> <placement>` with the size the rule names written out, before any turn clause. */
const written = (c: string, f: Form, oriented: boolean): string => {
  const [w, h] = f.size(defaultFootprint(c)!, oriented);
  const turn = /\s(rotate \d+)$/.exec(f.placement);
  const place = turn ? f.placement.slice(0, turn.index) : f.placement;
  return `furniture ${c} ${place} size ${w}x${h}${turn ? ` ${turn[1]}` : ""}`;
};

suite("the law: every example compiles as it did", () => {
  it("the table covers every example", () => {
    expect(BASELINE.map((r) => r[1])).toEqual(archFilesUnder(ROOT, "examples"));
  });
  for (const [digest, file] of BASELINE) {
    it(file, () => {
      const src = readFileSync(join(ROOT, file), "utf8");
      expect(surfaceDigest(API, src, join(ROOT, file))).toBe(digest);
    });
  }
});

suite("every family with a footprint, under every placement, without a size", () => {
  it("the families are real (so a green run cannot be vacuous)", () => {
    expect(SIZED.length).toBeGreaterThan(70);
    expect(SIZED.some((c) => orientationMatters(c))).toBe(true);
    expect(SIZED.some((c) => !orientationMatters(c))).toBe(true);
    // Aliases are in, and a grid row reaches a zeroed footprint (each grid row checks a moved one).
    expect(SIZED).toContain("toilet");
    const grid = FORMS.filter((f) => f.grid);
    expect(grid.some((f) => SIZED.some((c) => zeroed(c, f)))).toBe(true);
    const againstGrid = grid.filter((f) => f.placement.startsWith("against"));
    expect(againstGrid.some((f) => SIZED.some((c) => zeroed(c, f)))).toBe(true);
  });

  for (const f of FORMS) {
    it(`${formName(f)}: no error, and the footprint the rule names`, () => {
      for (const c of SIZED) {
        if (zeroed(c, f)) continue; // the zero rows below
        const src = plan(`furniture ${c} ${f.placement}`, f.walled, f.grid);
        expect(errors(src), c).toEqual([]);
        if (f.placement.startsWith("against")) continue; // its own resolved frame, pinned elsewhere
        const o = orientationMatters(c);
        const p = pieceOf(src);
        const [w, h] = f.size(defaultFootprint(c)!, o);
        expect([p.size.w, p.size.h], c).toEqual([snapped(w, f.grid), snapped(h, f.grid)]);
        if (f.rotate) expect(p.rotate, c).toBe(f.rotate(o));
      }
    });

    it(`${formName(f)}: the same surface as the size written out`, () => {
      let moved = 0;
      for (const c of SIZED) {
        if (zeroed(c, f)) continue;
        const o = orientationMatters(c);
        const bare = plan(`furniture ${c} ${f.placement}`, f.walled, f.grid);
        const full = plan(written(c, f, o), f.walled, f.grid);
        expect(errors(full), c).toEqual([]);
        const b = surface(bare);
        if (b.includes('\\" catalogued size ')) moved++;
        expect(asTwin(b), c).toBe(surface(full));
      }
      // On a grid the note really is reached (so the allowed wording is not vacuous); off one, never.
      if (f.grid) expect(moved).toBeGreaterThan(0);
      else expect(moved).toBe(0);
    });

    if (f.grid && !f.placement.startsWith("against"))
      it(`${formName(f)}: a footprint the grid takes to 0 is one E_FURN_SIZE`, () => {
        const hit = SIZED.filter((c) => zeroed(c, f));
        for (const c of hit) {
          const [w, h] = f.size(defaultFootprint(c)!, orientationMatters(c));
          const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled, f.grid), {
            noCache: true,
          }).diagnostics.filter((d) => d.severity === "error");
          expect(
            ds.map((d) => `${d.code}: ${d.message}`),
            c,
          ).toEqual([
            `E_FURN_SIZE: Furniture "${c}_1" has no positive size: its catalogued ${w}x${h} snaps to ` +
              `${snapped(w, f.grid)}x${snapped(h, f.grid)} on \`grid ${f.grid}\``,
          ]);
        }
      });

    if (f.grid && f.placement.startsWith("against"))
      it(`${formName(f)}: a footprint the grid takes to 0 is no error, one W_GRID_SNAPPED naming the side`, () => {
        const hit = SIZED.filter((c) => zeroed(c, f));
        if (f.grid === 200) expect(hit).toContain("mirror"); // the row's reason to exist
        for (const c of hit) {
          const [w, h] = f.size(defaultFootprint(c)!, orientationMatters(c));
          const [sw, sh] = [snapped(w, f.grid), snapped(h, f.grid)];
          const side = sh <= 0 ? "depth" : "along";
          const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled, f.grid), { noCache: true }).diagnostics;
          expect(
            ds.filter((d) => d.severity === "error"),
            c,
          ).toEqual([]);
          expect(
            ds.filter((d) => d.code === "W_GRID_SNAPPED").map((d) => d.message),
            c,
          ).toEqual([
            `Furniture "${c}_1" catalogued size ${w} x ${h} was snapped to ${sw} x ${sh} by \`grid ${f.grid}\`: ` +
              `its ${side} ${side === "depth" ? h : w} snaps to 0`,
          ]);
          // A written size that snaps to 0 under `against` is still the error it always was.
          const twin = compile(plan(written(c, f, orientationMatters(c)), f.walled, f.grid), { noCache: true });
          expect(
            twin.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
            c,
          ).toEqual(["E_FURN_SIZE"]);
        }
      });
  }
});

suite("the orientation rule, on a WC (400 along x 700 deep)", () => {
  const wc = (statement: string, walled = true) => pieceOf(plan(`furniture wc ${statement}`, walled));
  const turn = (p: RFurniture) => ({ w: p.size.w, h: p.size.h, rotate: p.rotate ?? 0 });

  it("`at` is the footprint back north at rotate 0, turned by a written `rotate`", () => {
    expect(turn(wc("at (1000,1000)"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("at (1000,1000) rotate 90"))).toEqual({ w: 700, h: 400, rotate: 90 });
    expect(turn(wc("at (1000,1000) rotate 270"))).toEqual({ w: 700, h: 400, rotate: 270 });
    expect(turn(wc("at (1000,1000) rotate 180"))).toEqual({ w: 400, h: 700, rotate: 180 });
  });

  it("`in … anchor <edge>` puts the back on the one walled edge the anchor names", () => {
    expect(turn(wc("in r anchor top"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor right"))).toEqual({ w: 700, h: 400, rotate: 90 });
    expect(turn(wc("in r anchor bottom"))).toEqual({ w: 400, h: 700, rotate: 180 });
    expect(turn(wc("in r anchor left"))).toEqual({ w: 700, h: 400, rotate: 270 });
    // The back really is on that wall: no back-to-room warning.
    const src = plan("furniture wc in r anchor right flush");
    expect(lint(src).map((d) => d.code)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("with no walled edge, or a written turn, the rotate-0 footprint stands, turned by that turn", () => {
    expect(turn(wc("in r anchor right", false))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor right rotate 270"))).toEqual({ w: 700, h: 400, rotate: 270 });
    expect(turn(wc("in r centered"))).toEqual({ w: 400, h: 700, rotate: 0 });
  });

  it("a corner walled on both edges keeps the rotate-0 footprint and backs onto the edge it fits", () => {
    expect(turn(wc("in r anchor top-right"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor bottom-left"))).toEqual({ w: 400, h: 700, rotate: 180 });
  });

  it("a rectilinear ring room takes the same rule", () => {
    const src = `plan "P" {
  units mm
  room id=r polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) label "L"
  walls from rooms exterior 200 partition 100
  furniture wc in r anchor left
}`;
    expect(errors(src)).toEqual([]);
    expect(turn(pieceOf(src))).toEqual({ w: 700, h: 400, rotate: 270 });
  });

  it("`facing` reads the rotate-0 footprint; a turn onto its short side is E_FACING_TRANSPOSED", () => {
    const src = (target: string) =>
      plan(`furniture id=t table at (${target}) size 800x800\n  furniture wc at (4800,4650) facing t`, false);
    expect(errors(src("4600,7000"))).toEqual([]); // the front (south) points at it: no turn
    const east = errors(src("8000,4600"));
    expect(east).toHaveLength(1);
    expect(east[0]).toMatch(/^E_FACING_TRANSPOSED: .*write `size 700x400`$/);
  });
});

suite("a kind with no footprint: the message says why", () => {
  const PLACEMENTS = [
    "at (2000,2000)",
    "in r centered",
    "in r anchor top",
    "against wall w segment 0 in r",
    "against r.top",
  ];

  it("a catalogued kind with no footprint names its kind", () => {
    expect(defaultFootprint("sofa")).toBeNull();
    for (const p of PLACEMENTS) {
      const ds = compile(plan(`furniture sofa ${p}`), { noCache: true }).diagnostics.filter(
        (d) => d.code === "E_FURN_SIZE",
      );
      expect(ds, p).toHaveLength(1);
      expect(ds[0]!.message, p).toBe(
        'Furniture "sofa_1" needs a `size WxH`: a sofa has no catalogued footprint to default to',
      );
      expect(ds[0]!.hints?.[0], p).toMatch(/under any placement/);
    }
  });

  it("an uncatalogued word says it is not catalogued", () => {
    const ds = compile(plan("furniture hammock at (2000,2000)"), { noCache: true }).diagnostics.filter(
      (d) => d.code === "E_FURN_SIZE",
    );
    expect(ds.map((d) => d.message)).toEqual([
      'Furniture "hammock_1" needs a `size WxH`: "hammock" is not a catalogued fixture, so it has no footprint to default to',
    ]);
  });

  it("never claims a missing footprint for a kind that has one, under any placement", () => {
    for (const c of SIZED)
      for (const f of FORMS.filter((x) => !x.grid)) {
        const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled), { noCache: true }).diagnostics;
        expect(
          ds.filter((d) => d.code === "E_FURN_SIZE"),
          `${c} ${f.placement}`,
        ).toEqual([]);
      }
  });
});
