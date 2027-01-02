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

import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expectByteRows } from "./helpers/byte-rows.js";
import { compile, describe as describePlan, lint, renderAscii, resolvePlan, toDxf as writeDxf } from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { AREA_BASIS_NOTE, type Scene } from "../src/scene.js";
import { renderSvg } from "../src/backends/svg.js";
import { roundArea } from "../src/num-format.js";
import { roomAreaMm2 } from "../src/analyze/rooms.js";
import { storeyStampAreas } from "../src/analyze/stamp-areas.js";
import { withNetAreaBudget } from "../src/analyze/net-area-memo.js";
import { measureRoomAreas } from "../src/sheet-tables.js";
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

// Historical DXF stamps rounded the nonnegative schedule figure a second time.
const historicalStamp = (area: number): string => (Math.round(area * 10) / 10).toFixed(1);

/** RM9.667. Project only changed deducted figures back through hundredths.
 * Match the stamp by storey, room id and current text, even for repeated labels.
 * The export law separately pins the unmodified DXF and PDF. */
const beforeDeductedRounding: typeof compile = (src, opts) => {
  const out = compile(src, { ...opts, annotate: true, noCache: true });
  if (!out.scene) return out;
  const resolved = resolvePlan(src, opts);
  const scenes = out.pages?.map((p) => p.scene) ?? [out.scene];
  for (const [i, scene] of scenes.entries()) {
    const ir = out.pages ? resolved.levels[i]!.ir : resolved.ir!;
    const rooms = ir.elements.filter((e) => e.kind === "room");
    const scheduled = ir.schedule ? withNetAreaBudget(() => measureRoomAreas(rooms, ir.walls)) : undefined;
    const stamps = scheduled ? undefined : storeyStampAreas(ir)();
    const changes = new Map<string, { now: string; was: string }>();
    for (const room of rooms) {
      const net = scheduled ? scheduled.get(room) : stamps?.get(room.id);
      if (net === undefined || net === roomAreaMm2(room)) continue;
      const now = roundArea(net, 10).toFixed(1);
      const was = historicalStamp(roundArea(net));
      if (now !== was) changes.set(room.id, { now, was });
    }
    if (!changes.size) continue;
    for (const [j, node] of scene.nodes.entries()) {
      if (node.elementKind !== "room" || !node.elementId || node.prim.t !== "text" || node.prim.weight) continue;
      const change = changes.get(node.elementId);
      if (!change) continue;
      expect(node.prim.value).toBe(`${change.now} m²`);
      scene.nodes[j] = { ...node, prim: { ...node.prim, value: `${change.was} m²` } };
      changes.delete(node.elementId);
    }
    expect(changes.size).toBe(0);
  }
  return out;
};

/**
 * RM9.651. Undo only the changed text on these single-page fixtures before
 * applying the earlier DXF projections. Keep today's text pinned separately
 * in woflv-table-byte-identity. Repeated values in the piles are intentional:
 * their stamps are the third node of each room, in source order.
 */
function beforeAreaRounding(name: string): typeof compile {
  const hall = name === "examples/transit-hall.arch";
  const larger = name === "inline:woflv-pile-720";
  if (!hall && !larger && name !== "inline:woflv-pile-400") return beforeDeductedRounding;
  return (src, opts) => {
    const result = beforeDeductedRounding(src, opts);
    const nodes = result.scene!.nodes;
    const restore = (index: number, now: string, was: string) => {
      const node = nodes[index]!;
      expect(node.prim).toMatchObject({ t: "text", value: now });
      if (node.prim.t !== "text") throw new Error("expected an area label");
      nodes[index] = { ...node, prim: { ...node.prim, value: was } };
    };
    if (hall) {
      // 65.475 m² in the unpaid zone, its subtotal and the grand total.
      restore(1115, "65.48", "65.47");
      restore(1132, "1902.24", "1902.23");
      restore(1182, "3491.12", "3491.11");
    } else {
      const stamp = (i: number, now: string) => {
        const was = (((3000 + i) / 1000) * 3).toFixed(1);
        restore(3 * i + 2, `${now} m²`, `${was} m²`);
      };
      stamp(50, "9.2");
      stamp(150, "9.5");
      if (larger) {
        stamp(550, "10.7");
        stamp(650, "11.0");
      }
    }
    return result;
  };
}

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
    expect(n.prim.value).toBe(`${historicalStamp(room.net_area_m2!)} m²`);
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
  remodelDxf: "54b2ca5ec82077cc61bda97beffbf49f1be3d7a95cd249977b46f9e28da7ab1f",
  // RM9.299: fridge redrawn (was 4cc31ae7)
  remodelDxfFlat: "2782a3f3f4c7e102b219d4533af99c1c64249ce06d881eb278c223ef81f9dede",
  // RM9.299: fridge redrawn (was 90e952c9)
  bayDxf: "7ddf9fd0cce8674230a17b67333374e28fee6c840e5260156edc4de3646e1e9c", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 4038ac3c)
  arc: [
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e0c7cbb6).
    "97be80735f139307cdee1425a9bf96ad4dc13b283267fdee1feaee5a748b4fc8", // RM1.5b: a printed negative half rounds away from zero (was 416e2ecf)
    // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 464d18af; with the cut back at the opening's own point it returns).
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 01bbd7d2).
    "49178e9319d56c16a0c9aecb44c86d03db3858ef4e751dbb12e9f8146cdd7997", // RM9.820: overall size rounded to 0.01 mm (was 01bbd7d2). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was b80888ef)
    "d28a2228527b3de71a4e444f6ed1284a8ad7b7f1520caa86aca550f3056764a4",
    // RM9.923 F2, the walk's cells stand in the middle of the plan (was bf0c0532).
    "875befc1fad33c9555b0d77be5bc1401e54bb87740f7ae6a151d07850a9c08e2", // RM9.820: overall size rounded to 0.01 mm (was bf0c0532).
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
      "8fb61ada6a26067e0b267492393075840294700008ed1a4b6c1d3f1367d85350",
      // RM9.299: fridge redrawn (was 694adcf0)
      "d1255672b912a3ec40d5386dc4a1cc11093c7e706e2b17beafad80b62d0b8242",
      // RM9.299: fridge redrawn (was 34709126)
      "6159e0dec8332638f30f7e95bede908f19ae5c03601c1cdc9338d65c94123047", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 9e3a9e84)
    ]);
    expect(STRAIGHT_ROWS.map(({ src }) => arcOpeningsLawDigest(arcApi(toDxf), src))).toEqual([
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5e3b2be1).
      "f5767b520d31b5c38c44ac2ee6ff4d926326af3fc6dfcf6522095b69b322f6ae", // RM1.5b: a printed negative half rounds away from zero (was 2738c0e8)
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was a20604d7; with the cut back at the opening's own point it returns).
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f5dfc27e).
      "505d57ca59f6d3eccd4149522b8392bbeac5a85cb963d66fd7aa9301928c59ed", // RM9.820: overall size rounded to 0.01 mm (was f5dfc27e). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was 6beaef2f)
      "6d7adf504129f0475cb76f75159e5ca3f295694614024e1eb4c80ac49031819e",
      // RM9.923 F2, the walk's cells stand in the middle of the plan (was 3d5461ed).
      "5b0371c1cff8853beafb6380f8d0aad451aba04921af808e132d90528a4753af", // RM9.820: overall size rounded to 0.01 mm (was 3d5461ed).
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
    expect(sha256(original(scene))).toBe("5497c8949ddc946f501c2dc8ac96aadee90f26a14c8139e1d953dee40d097851");
    // RM9.299: fridge redrawn (was eef4badc)
    expect(sha256(original({ ...scene }))).toBe("3c2a8cb2c0d5224b15bf3ff7aac23c5149a0db32139c2c96235be34d354453c5");
    // RM9.299: fridge redrawn (was dc5e751f)
    expect(sha256(original(bay))).toBe("3f88149a8f7740cf839bc0e9b26ec943bb77a7522ccefb016cc32cddefcd1e80"); // RM9.520: the opening on the bay moves 22 mm onto its arc (was 1a6936e0)
    const api = arcApi(original);
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2e4e9afa).
      "c4df2b0a00c642514f0a512d0f39e3fa8c3174dbb31aa54fc2ecd1bd1143644c", // RM1.5b: a printed negative half rounds away from zero (was ac4dfc7e)
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was d820448b; with the cut back at the opening's own point it returns).
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f699b5a8).
      "a85fd5229252b9dccae0adac0d9693b9ba2cd8ab53fad50ac17de22bb47b2622", // RM9.820: overall size rounded to 0.01 mm (was f699b5a8). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was fd4e7282)
      "68f5872f58fd73ffc305dcdde5c80dd92ee5ef00b0c9c761c584260c0ad7a41b",
      // RM9.923 F2, the walk's cells stand in the middle of the plan (was ed11b716).
      "ad88cdebb707ec8fb97abe702c8d9095707a600dba10027f4e8e3f2c918e5c04", // RM9.820: overall size rounded to 0.01 mm (was ed11b716).
    ]);
  });

  it("stripping it recovers the remodel files and Bay Bungalow byte for byte", () => {
    const scene = remodel();
    const bay = beforeNetLabels(readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8"))
      .scene!;
    expect(sha256(withoutAreaBasis(toDxf(scene), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 9f2cbeae)
      "e2076720181c32cfef774e266419a4a10ad0052a9e008e3133482b487bdbd8d6",
    );
    expect(sha256(withoutAreaBasis(toDxf({ ...scene }), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 71eb6ba3)
      "99f3c58791b82bb24d199e3d73cfe101cff202fd56b94ef165c383d8608d687e",
    );
    expect(sha256(withoutAreaBasis(toDxf(bay), OLD_NOTE))).toBe(
      // RM9.299: fridge redrawn (was 6d9f136e)
      "1146d109a236d9292355aa0cd4f3bca231c83a98fd397bd16855cb795b0bea5a", // RM9.520: the opening on the bay moves 22 mm onto its arc (was 4270cf58)
    );
  });

  it("stripping it recovers every pre-RM9.45 arc-openings law digest", () => {
    const api = arcApi((scene) => withoutAreaBasis(toDxf(scene), OLD_NOTE));
    expect(STRAIGHT_ROWS.map((row) => arcOpeningsLawDigest(api, row.src))).toEqual([
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 033d7a94).
      "3ae3c3c5d25e49bcf5a966a5514504faaf22399ff36a9205527ef0382e8c6024", // RM1.5b: a printed negative half rounds away from zero (was 7eea3c86)
      // RM8.8d: three openings off their slanted walls' lines now cut them right through (was dd3c62b2; with the cut back at the opening's own point it returns).
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6d458ef4).
      "f274fab2f2bf89bfb4e381e8e74d8038d7beaabf23b69e0a1f6b97d4ffabe5aa", // RM9.820: overall size rounded to 0.01 mm (was 6d458ef4). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was 4f7e2689)
      "d5065369fbd25a54806aec9be6a370d8a37649fbc9bf70ab8938521383e1edbc",
      // RM9.923 F2, the walk's cells stand in the middle of the plan (was 3ed1c9ef).
      "7a869202b5d79a51fbad50370e4ed3fe4ec9c879711ec51080c5a3a770a2f0f5", // RM9.820: overall size rounded to 0.01 mm (was 3ed1c9ef).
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
      "9bc9c03d142820cb74d51aab7df91333005facfe3520b3277acc535f8a8704a5",
      "c7871e4eb0c89fe87d554d5caa48f72be0ca129bf128101a5c66e53add821525",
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
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5e5eb2c4).
      "18407b05458047d36c49c22bb663e826e331d438d4a2ebf5cad916163d8b48ec", // RM1.5b: a printed negative half rounds away from zero (was fe66f4b2)
      // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 3bc16922).
      "7622d26b6465829575c3473a8a894394ef9afeeac9c1fd37cabf8b1e26ddda31", // RM9.820: overall size rounded to 0.01 mm (was 3bc16922). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was ffc68175)
      "f99c1f2827606d4788dca2c3bda5f721a5e7e483a98537b0251979fb16e315ab",
      // RM9.923 F2, the walk's cells stand in the middle of the plan (was 422cb988).
      "9cfcea76b98c5f30ad332e4fdd2521377afdbb3cf6b6ae5f39db427510a6cee5", // RM9.820: overall size rounded to 0.01 mm (was 422cb988).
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
    expectByteRows(
      DXF_BEFORE_RM9_536.map(([name, digest]) => {
        const { src, dir } = rows.get(name)!;
        const api = { compile: beforeAreaRounding(name), toDxf };
        return [name, digest, dxfDigest(api, src, dir ? makeNodeWorld(dir) : undefined)];
      }),
    );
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
      const api = { compile: beforeAreaRounding(name), toDxf: kept };
      if (dxfDigest(api, src, dir ? makeNodeWorld(dir) : undefined) !== digest) missed.push(name);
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
    expectByteRows(
      STRAIGHT_ROWS.map((row, i) => [
        row.name,
        BEFORE.arc[i],
        arcOpeningsLawDigest(
          arcApi((s) => undone(toDxf(s))),
          row.src,
        ),
      ]),
    );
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
