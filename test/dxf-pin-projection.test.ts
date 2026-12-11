/**
 * The DXF pins that moved with card RM4.3f moved by its one byte-level change and nothing else: the
 * reserved blocks' BLOCK and ENDBLK went from layer `A-WALL-EXTR` to the format's own layer `0`.
 * With that undone (`test/helpers/dxf-projection.ts`) today's files hash to the digests pinned before
 * it. The undo itself is held: with no edit it gives the file back byte for byte, it touches exactly
 * the four reserved records, and a file with any further change does not reproduce the old digest.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, renderAscii, toDxf } from "../src/index.js";
import { clearResolveCache, evaluationSteps, resolveAll } from "../src/ir.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import type { Scene } from "../src/scene.js";
import { type ArcOpeningsLawApi, arcOpeningsLawDigest } from "./helpers/arc-openings-law.js";
import { sha256 } from "./helpers/digest.js";
import { UNDO_RESERVED_BLOCKS_ON_LAYER_0, undoDxf } from "./helpers/dxf-projection.js";
import { STRAIGHT_ROWS } from "./tables/arc-openings-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Remove just RM9.45's ASCII suffix from these fixtures' numeric group-1 area values. */
const withoutAreaBasis = (dxf: string): string => dxf.replace(/(\n1\n[\d.]+ m\\U\+00B2) centreline\n/g, "$1\n");

/** Restore the DXF from before RM9.45 and RM4.3f to check the older pins. */
function undone(dxf: string): string {
  // The rebuild from records gives this very file back, so the hash below compares only the undo.
  expect(undoDxf(dxf, []).text).toBe(dxf);
  return undoDxf(withoutAreaBasis(dxf), UNDO_RESERVED_BLOCKS_ON_LAYER_0).text;
}

/** The digests pinned before RM4.3f, in `test/wall-status-drawing.test.ts`, `test/room-arc-edges.test.ts`
 *  and `test/arc-openings.test.ts`. */
const BEFORE = {
  remodelDxf: "6270602d42cff763c9e7841dda947ef21f280c90540f17a5d14bc3772e851a45",
  remodelDxfFlat: "4cc31ae725963f072824dee93c2bac50ac4256ffceedf3ee068d215cdc52d1f0",
  bayDxf: "90e952c996abe4bb8e735d9be3f4b86023906a2795096492e9aa5325081e151d",
  arc: [
    "416e2ecf921e1416b024260882b9160fffa2bc0a058e563de65d153b0db3f2b9",
    "464d18af59a01dbfce9c4cbce55fb5406d1f2ba3f3e41056664192eacac44ce0",
    "d28a2228527b3de71a4e444f6ed1284a8ad7b7f1520caa86aca550f3056764a4",
    "bf0c0532b3ca6519cadb74ca3451f40853d13c894a0adde99d52ca491097f569",
  ],
};

const arcApi = (dxf: (s: Scene) => string): ArcOpeningsLawApi => ({
  compile,
  describe: describePlan,
  lint,
  stepsOf(src) {
    clearResolveCache();
    const { plan: ast } = parse(src, BUILTIN_REGISTRY);
    if (!ast) return 0;
    return evaluationSteps(resolveAll(link(ast, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
  },
  toDxf: dxf,
  renderAscii,
});

const remodel = (): Scene =>
  compile(readFileSync(join(ROOT, "examples/remodel.arch"), "utf8"), { noCache: true }).scene!;

describe("RM9.45: only the DXF room-area suffix moved", () => {
  it("stripping it recovers the remodel files and Bay Bungalow byte for byte", () => {
    const scene = remodel();
    const bay = compile(readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8")).scene!;
    expect(sha256(withoutAreaBasis(toDxf(scene)))).toBe(
      "9f2cbeae73c2d1661911a76451af2e5b3dc54a76dcb66d9ac8781ef5e718f241",
    );
    expect(sha256(withoutAreaBasis(toDxf({ ...scene })))).toBe(
      "71eb6ba3ddfb7ac646304dc6cb95740d8d5bb7ccfc7ec36e35d568fa6f4946c5",
    );
    expect(sha256(withoutAreaBasis(toDxf(bay)))).toBe(
      "6d9f136e9c8a51f8a55919edb411e332a2ad1746b716b1282bc704c9374857dc",
    );
  });

  it("stripping it recovers every pre-RM9.45 arc-openings law digest", () => {
    const api = arcApi((scene) => withoutAreaBasis(toDxf(scene)));
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      "7eea3c863ea8fed3928fd443f3116d3e8ad97627f83c79e0e3704041eed90bb4",
      "dd3c62b22b358cf79b4cacd9d6eee00832a811df5727cc41be1ce18ef9b6643d",
      "d5065369fbd25a54806aec9be6a370d8a37649fbc9bf70ab8938521383e1edbc",
      "3ed1c9ef525162741f7615044430bb47aa544c25398f956692afb1b0304121e5",
    ]);
  });
});

describe("RM4.3f: the moved DXF pins moved by the reserved blocks' layer alone", () => {
  it("the undo gives a file back byte for byte when there is nothing to undo, and touches the four reserved records", () => {
    const dxf = toDxf(remodel());
    expect(undoDxf(dxf, []).text).toBe(dxf);
    const result = undoDxf(dxf, UNDO_RESERVED_BLOCKS_ON_LAYER_0);
    expect(result.touched).toBe(4);
    expect(result.text).not.toBe(dxf);
  });

  it("examples/remodel.arch: its DXF, with blocks and without, is the pinned file with the layer undone", () => {
    const scene = remodel();
    expect(sha256(undone(toDxf(scene)))).toBe(BEFORE.remodelDxf);
    expect(sha256(undone(toDxf({ ...scene })))).toBe(BEFORE.remodelDxfFlat);
  });

  it("the Bay Bungalow's DXF is the pinned file with the layer undone", () => {
    const fx = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
    expect(sha256(undone(toDxf(compile(fx).scene!)))).toBe(BEFORE.bayDxf);
  });

  it("the arc-openings straight-host law: every row's digest is the pinned one with the layer undone", () => {
    expect(STRAIGHT_ROWS).toHaveLength(BEFORE.arc.length);
    STRAIGHT_ROWS.forEach((row, i) => {
      expect(
        arcOpeningsLawDigest(
          arcApi((s) => undone(toDxf(s))),
          row.src,
        ),
        row.name,
      ).toBe(BEFORE.arc[i]);
    });
  });

  it("a file with one more change does not reproduce the old digest: the undo is not a licence", () => {
    const dxf = toDxf(remodel());
    // A planted second change: the first reserved BLOCK's name read as another block's flag (70).
    const at = dxf.indexOf("\n2\n*Model_Space\n70\n0\n");
    expect(at).toBeGreaterThan(0);
    const planted = `${dxf.slice(0, at)}\n2\n*Model_Space\n70\n1\n${dxf.slice(at + "\n2\n*Model_Space\n70\n0\n".length)}`;
    expect(sha256(undone(planted))).not.toBe(BEFORE.remodelDxf);
    // And undoing the wrong layer does not reproduce it either.
    const wrong = undoDxf(dxf, [{ ...UNDO_RESERVED_BLOCKS_ON_LAYER_0[0]!, set: [[8, "A-WALL-INTR", "0"]] }]).text;
    expect(sha256(wrong)).not.toBe(BEFORE.remodelDxf);
    // And an undo of a change the file does not hold throws rather than writing over it.
    expect(() =>
      undoDxf(dxf, [{ ...UNDO_RESERVED_BLOCKS_ON_LAYER_0[0]!, set: [[8, "A-WALL-EXTR", "A-DOOR"]] }]),
    ).toThrow();
  });
});
