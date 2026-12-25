/**
 * The DXF pins that moved with card RM4.3f moved by its one byte-level change and nothing else: the
 * reserved blocks' BLOCK and ENDBLK went from layer `A-WALL-EXTR` to the format's own layer `0`.
 * With that undone (`test/helpers/dxf-projection.ts`) today's files hash to the digests pinned before
 * it. The undo itself is held: with no edit it gives the file back byte for byte, it touches exactly
 * the four reserved records, and a file with any further change does not reproduce the old digest.
 *
 * Card RM9.536 (no line across a doorway, the extents and the opening view) moved the same pins again;
 * {@link beforeCoversAndExtents} undoes it first. Card RM9.526 moved the names in the text plan, which the
 * arc-openings law hashes too; there the recorded text of before it stands in. So every digest below still
 * stands, and those two changes alone moved the pins in `test/arc-openings.test.ts`.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, renderAscii, toDxf as writeDxf } from "../src/index.js";
import { clearResolveCache, evaluationSteps, resolveAll } from "../src/ir.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { AREA_BASIS_NOTE, type Scene } from "../src/scene.js";
import { renderSvg } from "../src/backends/svg.js";
import { fmtTenthsOf2dp } from "../src/num-format.js";
import { SHEET_WORDS } from "../src/sheet-text.js";
import { type ArcOpeningsLawApi, arcOpeningsLawDigest } from "./helpers/arc-openings-law.js";
import { sha256 } from "./helpers/digest.js";
import { type DxfRecord, dxfPairs, dxfRecords } from "./helpers/dxf.js";
import {
  beforeCoversAndExtents,
  withoutOpeningBlocks,
  UNDO_RESERVED_BLOCKS_ON_LAYER_0,
  undoDxf,
  withoutAreaBasis,
} from "./helpers/dxf-projection.js";
import { dxfDigest } from "./helpers/woflv-table-law.js";
import { woflvLawRows } from "./helpers/woflv-law.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { STRAIGHT_ROWS } from "./tables/arc-openings-plans.js";
import { ASCII_BEFORE_RM9_526 } from "./tables/ascii-before-names.js";
import { DXF_BEFORE_RM9_536 } from "./tables/dxf-before-extents.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Every pin here is older than card RM9.536, whose change is undone first. */
const toDxf = (scene: Scene): string => beforeCoversAndExtents(scene, writeDxf);
const OLD_NOTE = "Unmarked room areas follow room outlines";

/** Which arc-openings row a Scene was compiled from. */
const rowOfScene = new WeakMap<Scene, string>();

/** Undo just the default net stamps and the sheet note on these single-storey English fixtures.
 * Annotated room ids identify stamps independently of room names and of coincident numbers.
 * Serialize the restored scene so the hatch knock-outs and CAD text placement are checked too. */
const beforeNetLabels: typeof compile = (src, opts) => {
  const out = compile(src, opts);
  const scene = out.scene!;
  const annotated = compile(src, { ...opts, annotate: true }).scene!;
  const rooms = new Map(describePlan(src).rooms.map((r) => [r.id, r]));
  expect(scene[AREA_BASIS_NOTE]).toBe(SHEET_WORDS.area_basis);
  const nodes = scene.nodes.map((n, i) => {
    const owner = annotated.nodes[i]!;
    const room = owner.elementKind === "room" && owner.elementId ? rooms.get(owner.elementId) : undefined;
    if (!room || n.prim.t !== "text" || !/^\d+\.\d m²$/.test(n.prim.value)) return n;
    expect(n.prim.value).toBe(`${fmtTenthsOf2dp(room.net_area_m2!)} m²`);
    return { ...n, prim: { ...n.prim, value: `${room.area_m2.toFixed(1)} m²` } };
  });
  const prior: Scene = Object.create(Object.getPrototypeOf(scene), Object.getOwnPropertyDescriptors(scene));
  prior.nodes = nodes;
  delete prior[AREA_BASIS_NOTE];
  const svg = renderSvg(prior, opts);
  prior[AREA_BASIS_NOTE] = OLD_NOTE;
  const row = STRAIGHT_ROWS.find((r) => r.src === src);
  if (row) rowOfScene.set(prior, row.name);
  return { ...out, svg, scene: prior };
};

/** Restore the DXF from before RM9.45 and RM4.3f to check the older pins. */
function undone(dxf: string): string {
  // The rebuild from records gives this very file back, so the hash below compares only the undo.
  expect(undoDxf(dxf, []).text).toBe(dxf);
  return undoDxf(withoutAreaBasis(dxf, OLD_NOTE), UNDO_RESERVED_BLOCKS_ON_LAYER_0).text;
}

/** The digests pinned before RM4.3f, in `test/wall-status-drawing.test.ts`, `test/room-arc-edges.test.ts`
 *  and `test/arc-openings.test.ts`. */
const BEFORE = {
  // RM9.299: fridge redrawn (was 6270602d)
  remodelDxf: "82e6456e7f7a1288292a9f3e6ba8b29cc736df7aeff6befbbc698e99b2700e00", // RM9.510: a free wall end stops on its last point (was 54b2ca5e).
  // RM9.299: fridge redrawn (was 4cc31ae7)
  remodelDxfFlat: "bc307897d1e1c32e6eb17851a1f98436f023c048999264219f731b63f9e37e56", // RM9.510: a free wall end stops on its last point (was 2782a3f3).
  // RM9.299: fridge redrawn (was 90e952c9)
  bayDxf: "7ddf9fd0cce8674230a17b67333374e28fee6c840e5260156edc4de3646e1e9c", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 4038ac3c)
  arc: [
    "416e2ecf921e1416b024260882b9160fffa2bc0a058e563de65d153b0db3f2b9",
    // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 464d18af; with the cut back at the opening's own point it returns).
    "01bbd7d292bc395597a3a7ccf75317911a6c68395a9f0006650d5f4d554dcdcd", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was b80888ef)
    "d28a2228527b3de71a4e444f6ed1284a8ad7b7f1520caa86aca550f3056764a4",
    "bf0c0532b3ca6519cadb74ca3451f40853d13c894a0adde99d52ca491097f569",
  ],
};

/** The arc-openings law with the text plan of before card RM9.526, of whichever row is being digested. */
const arcApi = (dxf: (s: Scene) => string): ArcOpeningsLawApi => ({
  compile: beforeNetLabels,
  describe: describePlan,
  lint,
  stepsOf(src) {
    clearResolveCache();
    const { plan: ast } = parse(src, BUILTIN_REGISTRY);
    if (!ast) return 0;
    return evaluationSteps(resolveAll(link(ast, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
  },
  toDxf: dxf,
  renderAscii: (scene) => ASCII_BEFORE_RM9_526[rowOfScene.get(scene)!]!,
});

const remodel = (): Scene =>
  beforeNetLabels(readFileSync(join(ROOT, "examples/remodel.arch"), "utf8"), { noCache: true }).scene!;

describe("RM9.45: one DXF area-basis note per stamped sheet", () => {
  it("restoring outline stamps and the previous sheet note recovers all seven preceding pins", {
    timeout: 60_000,
  }, () => {
    const scene = remodel();
    const bay = beforeNetLabels(readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8"))
      .scene!;
    expect([scene, { ...scene }, bay].map((s) => sha256(toDxf(s)))).toEqual([
      // RM9.299: fridge redrawn (was 9916cc73)
      "25787875055536bee0f62ba4caa4809d2b909ba15db9642169511b929b3e0e06", // RM9.510: a free wall end stops on its last point (was 8fb61ada).
      // RM9.299: fridge redrawn (was 694adcf0)
      "add5b1466fd1b7e2cd15bda05955b3659d9a95b96d74bfc929936ddfd248c94e", // RM9.510: a free wall end stops on its last point (was d1255672).
      // RM9.299: fridge redrawn (was 34709126)
      "6159e0dec8332638f30f7e95bede908f19ae5c03601c1cdc9338d65c94123047", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 9e3a9e84)
    ]);
    expect(STRAIGHT_ROWS.map(({ src }) => arcOpeningsLawDigest(arcApi(toDxf), src))).toEqual([
      "2738c0e8609ef05f3645aa5bbd1cda892b34a683ec9e47a1d1787e088ff15373",
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was a20604d7; with the cut back at the opening's own point it returns).
      "f5dfc27e36e7d509a0303f37a6e25d3419a8d5bf65671135443f7154e3699f58", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was 6beaef2f)
      "6d7adf504129f0475cb76f75159e5ca3f295694614024e1eb4c80ac49031819e",
      "3d5461ede0645e95c96ae23d23e731051cae3b88e0dd6567f479f04d943e7c20",
    ]);
  });

  it("restoring only the English TEXT value recovers all seven round-one pins", () => {
    const original = (scene: Scene) =>
      toDxf(scene).replace(
        "\n1\nUnmarked room areas follow room outlines\n",
        "\n1\nUnmarked room areas use centreline basis\n",
      );
    const scene = remodel();
    const bay = beforeNetLabels(readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8"))
      .scene!;
    // RM9.299: fridge redrawn (was 9080d0f6)
    expect(sha256(original(scene))).toBe("e63d7cee1a82123f881c0fa4b40cd061bad80fe0f5ddb4b8e4e4c4e5d2853136"); // RM9.510: a free wall end stops on its last point (was 5497c894).
    // RM9.299: fridge redrawn (was eef4badc)
    expect(sha256(original({ ...scene }))).toBe("95fa95dbcb34ecb46624ec7b7365ecce9f21ac0add6e68e5357a481e73d2adba"); // RM9.510: a free wall end stops on its last point (was 3c2a8cb2).
    // RM9.299: fridge redrawn (was dc5e751f)
    expect(sha256(original(bay))).toBe("3f88149a8f7740cf839bc0e9b26ec943bb77a7522ccefb016cc32cddefcd1e80"); // RM9.520: the opening on the bay moves 22 mm onto its arc (was 1a6936e0)
    const api = arcApi(original);
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      "ac4dfc7e6ec86f8519b9e28fa04190e950efcf49ab3e89dfa0ead0499030175c",
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was d820448b; with the cut back at the opening's own point it returns).
      "f699b5a8ae4b88b01f99915ad78c3ac786e6de2ef1e1b2d3a1d70a834fc65cd9", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was fd4e7282)
      "68f5872f58fd73ffc305dcdde5c80dd92ee5ef00b0c9c761c584260c0ad7a41b",
      "ed11b716c7f458816d7956e5d8e0c6eeab995eb0967377ced197468cc2c2f276",
    ]);
  });

  it("stripping it recovers the remodel files and Bay Bungalow byte for byte", () => {
    const scene = remodel();
    const bay = beforeNetLabels(readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8"))
      .scene!;
    expect(sha256(withoutAreaBasis(toDxf(scene), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 9f2cbeae)
      "5f1e1a97f76bb4c7be78d5249ba328e775f4190f486e35d1d079c5e55b989e81", // RM9.510: a free wall end stops on its last point (was e2076720).
    );
    expect(sha256(withoutAreaBasis(toDxf({ ...scene }), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 71eb6ba3)
      "debb054350ead69f7c17a4f7f4ee44789a854d0921737a6b7611b69b59cf45db", // RM9.510: a free wall end stops on its last point (was 99f3c587).
    );
    expect(sha256(withoutAreaBasis(toDxf(bay), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 6d9f136e)
      "1146d109a236d9292355aa0cd4f3bca231c83a98fd397bd16855cb795b0bea5a", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 4270cf58)
    );
  });

  it("stripping it recovers every pre-RM9.45 arc-openings law digest", () => {
    const api = arcApi((scene) => withoutAreaBasis(toDxf(scene), OLD_NOTE));
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      "7eea3c863ea8fed3928fd443f3116d3e8ad97627f83c79e0e3704041eed90bb4",
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was dd3c62b2; with the cut back at the opening's own point it returns).
      "6d458ef44e535c454f54f55971ebbe44ad0c3847378e0bb27c802975b65855b8", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was 4f7e2689)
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

  it("RM9.536: with its change undone the remodel and the Bay Bungalow hold the pins it moved", () => {
    const plain = (path: string) => compile(readFileSync(join(ROOT, path), "utf8"), { noCache: true }).scene!;
    const scene = plain("examples/remodel.arch");
    const bay = plain("test/floor-unassigned/bay-bungalow-arc-living.arch");
    expect([scene, { ...scene }, bay].map((s) => sha256(toDxf(s)))).toEqual([
      "b2fe44fdf33976e484bb09f11a7dc0b84a21d27f03ba34cba0b7d0dfa98425f9", // RM9.510: a free wall end stops on its last point (was 9bc9c03d).
      "ac7f18856d8dba4635133d0348e9d6049f4aa3edba848fb465b2dab72bbd7036", // RM9.510: a free wall end stops on its last point (was c7871e4e).
      "b9ec70922a587d0f5af8231987cf035c7033f1da6c2b5405f0bfc74120ac6f23", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 59907e7a)
    ]);
    expect(writeDxf(scene)).not.toBe(toDxf(scene));
  });

  it("RM9.526 and RM9.536: with both undone each arc-openings row holds the digest it had before them", () => {
    const api: ArcOpeningsLawApi = {
      ...arcApi(toDxf),
      compile: (src, opts) => {
        const out = compile(src, opts);
        rowOfScene.set(out.scene!, STRAIGHT_ROWS.find((r) => r.src === src)!.name);
        return out;
      },
    };
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      "fe66f4b2c3991f2704c1959d1bad291d2d5e08237f044d7cb6227464c5a036c4",
      "3bc16922cfce095b6490fbabbb3921a5c9cbfad51c38b2c0fb1fa900d22d5aa4", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was ffc68175)
      "f99c1f2827606d4788dca2c3bda5f721a5e7e483a98537b0251979fb16e315ab",
      "422cb988bd37f0a690d8dd232465611f1235c868acda18bf5689b04219fb414c",
    ]);
  });

  it("RM9.526: with the room names blanked, the recorded text of every row is today's: only names moved", () => {
    for (const { name, src } of STRAIGHT_ROWS) {
      const names = [...src.matchAll(/ room .*label "([^"]+)"/g)].map((m) => m[1]!);
      expect(names.length, name).toBeGreaterThan(0);
      const blanked = (text: string) =>
        names.reduce((t, n) => {
          expect(t.split(n).length, `${name}: ${n}`).toBe(2);
          return t.replace(n, " ".repeat(n.length));
        }, text);
      const lines = (text: string) =>
        blanked(text)
          .split("\n")
          .map((l) => l.trimEnd());
      expect(lines(renderAscii(compile(src).scene!)), name).toEqual(lines(ASCII_BEFORE_RM9_526[name]!));
    }
  });

  it("RM9.536: with its change undone every row of the WoFlV table's DXF law holds the digest it had before", () => {
    const rows = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));
    expect(DXF_BEFORE_RM9_536.map(([name]) => name)).toEqual([...rows.keys()]);
    const moved = DXF_BEFORE_RM9_536.filter(([name, digest]) => {
      const { src, dir } = rows.get(name)!;
      return dxfDigest({ compile, toDxf }, src, dir ? makeNodeWorld(dir) : undefined) !== digest;
    });
    expect(moved).toEqual([]);
  }, 60_000);

  it("RM4.2 (J18): with the opening blocks left in, the rows that miss their digest are the rows that hold a cased opening", () => {
    const rows = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));
    const missed: string[] = [];
    const holding: string[] = [];
    for (const [name, digest] of DXF_BEFORE_RM9_536) {
      const { src, dir } = rows.get(name)!;
      let openings = 0;
      const kept = (scene: Scene): string => {
        openings += withoutOpeningBlocks(scene, { ...scene });
        return beforeCoversAndExtents(scene, writeDxf, { openingBlocks: true });
      };
      if (dxfDigest({ compile, toDxf: kept }, src, dir ? makeNodeWorld(dir) : undefined) !== digest) missed.push(name);
      if (openings > 0) holding.push(name);
    }
    // Without that one step of the undo the law above is red, on these rows and no other.
    expect(missed).toEqual(holding);
    expect(missed).toHaveLength(25);
  }, 60_000);

  it("RM4.2 (J18): today's file is the file without the blocks plus each opening's BLOCK, ENDBLK, BLOCK_RECORD and INSERT", () => {
    // Read from the text, not from the writer: take those records out of today's file and what is
    // left is the undone file record for record, but for the handles (which run on past the
    // records taken out) and the count the BLOCK_RECORD table states.
    const HANDLES = new Set([5, 105, 330, 340, 350, 360]);
    const isOpening = (r: DxfRecord) => (r.pairs.find(([c]) => c === 2)?.[1] ?? "").startsWith("OPENING-");
    const lines = (dxf: string, take: boolean) => {
      const out: string[] = [];
      const taken: string[] = [];
      let inBlock = false;
      for (const r of dxfRecords(dxfPairs(dxf))) {
        const starts = r.type === "BLOCK" && isOpening(r);
        if (take && (starts || inBlock || ((r.type === "INSERT" || r.type === "BLOCK_RECORD") && isOpening(r)))) {
          inBlock = starts || (inBlock && r.type !== "ENDBLK");
          taken.push(r.type);
          continue;
        }
        const isCount = r.type === "TABLE" && r.pairs.some(([c, v]) => c === 2 && v === "BLOCK_RECORD");
        const pairs = r.pairs.filter(([c]) => !HANDLES.has(c) && !(isCount && c === 70));
        out.push(JSON.stringify([r.type, pairs]));
      }
      return { out, taken };
    };
    let files = 0;
    for (const { name, src, dir } of woflvLawRows(ROOT)) {
      const check = (scene: Scene): string => {
        const copy: Scene = Object.create(Object.getPrototypeOf(scene), Object.getOwnPropertyDescriptors(scene));
        const openings = withoutOpeningBlocks(scene, copy);
        if (openings === 0) {
          expect(writeDxf(scene), name).toBe(writeDxf(copy));
          return "";
        }
        files++;
        const today = lines(writeDxf(scene), true);
        expect(today.out, name).toEqual(lines(writeDxf(copy), false).out);
        // Each opening is one INSERT; the openings of one width share a BLOCK, ENDBLK and BLOCK_RECORD,
        // and the block holds nothing.
        const count = (type: string) => today.taken.filter((t) => t === type).length;
        expect(count("INSERT"), name).toBe(openings);
        expect([count("BLOCK"), count("ENDBLK")], name).toEqual([count("BLOCK_RECORD"), count("BLOCK_RECORD")]);
        expect(today.taken.length, name).toBe(openings + 3 * count("BLOCK_RECORD"));
        return "";
      };
      dxfDigest({ compile, toDxf: check }, src, dir ? makeNodeWorld(dir) : undefined);
    }
    expect(files).toBeGreaterThan(0);
  }, 60_000);

  it("examples/remodel.arch: its DXF, with blocks and without, is the pinned file with the layer undone", () => {
    const scene = remodel();
    expect(sha256(undone(toDxf(scene)))).toBe(BEFORE.remodelDxf);
    expect(sha256(undone(toDxf({ ...scene })))).toBe(BEFORE.remodelDxfFlat);
  });

  it("the Bay Bungalow's DXF is the pinned file with the layer undone", () => {
    const fx = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
    expect(sha256(undone(toDxf(beforeNetLabels(fx).scene!)))).toBe(BEFORE.bayDxf);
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
