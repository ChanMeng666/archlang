/**
 * `clear <W>x<D>` (RM9.87, ADR 0039): the byte-identity law.
 *
 * A plan that writes no `clear <W>x<D>` and no `faces <edge> …` room clause parses, resolves,
 * draws, describes and lints exactly as before the form existed, and spends the same steps. The
 * form forks from a rectangle room's size (the absolute and the relational path now share one
 * helper), from the room's clause reader (two new clause words), from the group resolver (a
 * hook only a `clear` room calls) and from `walls from rooms` (a check that runs only where a
 * room of the group was sized from `clear`). The rows are every top-level example and
 * `test/tables/room-clear-plans.ts`: card RM9.65's two rooms on the centrelines, a pair thickness
 * with a `keep`, a placed component (plain, `rotate 90`, `mirror x`) on one of two storeys, and
 * the two words as what they have always been (`clear` on a piece of furniture and a `dim`,
 * `faces` on a `dim`, each as a binding, `clear` as a component called on the line after a room).
 *
 * Each digest is {@link lawDigest} (every storey's SVG, `describe()`, `lint()`,
 * `compile().diagnostics`, every page's Scene and the evaluation steps), **measured against `src/`
 * at `192bbca6c`** (the tree this form was written on), that tree's compiler handed this suite's
 * own digest body and these very rows (`test/helpers/room-clear-law.ts`). Measured again at
 * `4494bda9a`, where the row `inline:the-words-on-a-room-line` was added: every digest the same.
 *
 * Proved able to fail: with the `clear` clause read wherever the word stands (the same-line
 * condition removed), `inline:the-words-as-they-were` went red and the other rows stayed green.
 * And again: with `clear` read after a `size` whenever no `=` follows, and the two words taken as
 * the room's clauses after `floor boards` whatever follows them, `inline:the-words-on-a-room-line`
 * is `E_PARSE` (a call and two board widths on a room's own line).
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { resolveAll } from "../src/resolve-full.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type LawApi, lawDigest } from "./helpers/law-digest.js";
import { roomClearLawRows } from "./helpers/room-clear-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: LawApi = { compile, describe: describePlan, lint, stepsOf };

/** Measured at `192bbca6c` and again at `4494bda9a` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["c24b576ba79121aacd7f701e0e8de0ab6b040de19771f4347a0802ae3d4ad022", "examples/accessible.arch"],
  ["c0bdfd44f38d7d7f4ddc73217c274baf9add50d709163d007293a0c8d1c450ef", "examples/aquarium.arch"],
  ["61453cfb22c926e96be4b7810757fc84c87906c5e27f31d3384bfac9d065d738", "examples/attached.arch"],
  ["a48ad8ecf5e345a35e613c2d8797be75e41b6394082798971e430c652a340d55", "examples/bungalow.arch"],
  ["252cea3ce7e00c9462bafd2bda90cd20e2a4c49c67f96645cbb9d8d7a35686bf", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 54be1951)
  ["3db2dea65bda86bc6ad51751fa9ad1fc5b0f973e9e4dc1587b546521daa12a25", "examples/clinic.arch"],
  ["69a30ac40c9fc39216e08dca272ef8cc7397fb23511d42f2ed44608ff929cb29", "examples/corner-cafe.arch"],
  ["4491d9019a06e9ffcf42022543a7edfaf44350da122c4661932a0bd42ec151a7", "examples/courtyard-family.arch"],
  ["85c585578a1f755ec82cd1fe72974731db580e649f67bd23ae94c52de855bc3f", "examples/courtyard-house.arch"],
  ["0d05e6c26d6db767ee13644b6ba405f248534efef4d949c340b4ba042a1b2061", "examples/furnished-flat.arch"],
  ["8007135ce66ef6a74ec34a2481f3c7c36f90a3c9bc4715b2aa468babfd1f990f", "examples/gallery-l.arch"],
  ["46784456d4d4e3a769fbba7c3a4d7376c28fe8ac1676a6d7109301f8380a43ac", "examples/garden-house.arch"],
  ["3357d9101f989a1c0b7fb1a4c1cf3662d8ed0fe5fdbfc9942111a59b6f0ec7e4", "examples/garden-loft.arch"],
  ["c2b47af3afd6ec5b7bd63b797d1267341ff6a5a6835e36590b2420589d37775f", "examples/hexagon-pavilion.arch"],
  ["76523b52067042da5ac9820781ee2491076a41168333b22e023d24a9a8191d83", "examples/hillside-villa.arch"],
  ["ed45afe8bd1db7f96b216b3cb7fd17808b5b8b6b9d8b10ba4f09c7a813a67eb0", "examples/imports.arch"],
  ["798087cc23747a969fc35588153ade38256c1ada74559ba7ccc88bc0f35ec4c6", "examples/knob-flat.arch"],
  ["d9082ced00f23fd2484d245ab1c5b40f147287bc05aee1064f3295e2293b669e", "examples/laneway-house.arch"], // RM1.5b: a printed negative half rounds away from zero (was b42af5ea)
  ["0dbd56121fadc215f59babb8e127b49239872c25a0743dffcc4cd970f81121ad", "examples/library.arch"],
  ["4df31cf2e128795fb51c1450afe0b6dffdc5001a85d633d0923353dc3179a656", "examples/materials.arch"],
  ["7566d97ebd9e0b39891d88041443c8286b593eeee6ceb53bf678fb26f2a66ea1", "examples/museum-wing.arch"],
  ["0e4549d16c7b8290fe254ac29fdfe951e2ea8dbbaa1d804e3be1f7a4d7615bcc", "examples/museum-wings.arch"],
  ["65bb8baafda287e27b84971db308d3c8ebf74522bdc4e3881fc270a05c3bc3ec", "examples/museum.arch"],
  ["a9f11702da5dfc12838a7028f21c9913eb691915cc7e12e4a93155f68fc43246", "examples/one-room.arch"],
  ["3d44b91a1566f29b54a76cea3e2661add995236ca1f9258b46ee641e2de5ef4a", "examples/parametric.arch"],
  ["1da934fb8a7d1ac7a28732ce99131be6344f84f9661822d622320d55d324d538", "examples/practice-office.arch"],
  ["396ec7f7f10ba901d0067f7f384c4c0fd2bc24d2fdf64a16540efe6f4d3d2a56", "examples/relational.arch"],
  ["1fc2287ec1bfb1d1e14c0bba5dce7eb1d5ed5f03c190b55c29faf2779a9567f4", "examples/remodel.arch"],
  ["8af64c4400fc586513cb8babde8b91c16685a86fa770f533c80f35d818427081", "examples/sheet-notes.arch"],
  ["75fcfa2d40aa4d0bd71cb0f3c26c82dbbae243e00a8b35d406251cddbf45a96d", "examples/studio.arch"],
  ["2106ca3260ee44d9060e32f43aa05d45b48b732c0506183309aa743667008e53", "examples/terrace-row.arch"], // RM1.5b: a printed negative half rounds away from zero (was d884d4d1)
  ["5651f2b243154dbfba5803e5de7c1f5f43f3dd80dd7c41f792365ac12f69b239", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was f0d7fef0)
  ["c6e1f41164eb6e4a90a7acf9da61bd8498ec79ac7cea736e87e6719bc445a992", "examples/tiny-house.arch"],
  ["2716331f2294593c2ce846611e7485b92056cc0c8556e2d62af98a01ef393f49", "examples/townhouse.arch"],
  ["0a527272b4bd5629e58a0e182189410c696514593b06b2b9bf45da25251b6344", "examples/transit-hall.arch"],
  ["fde437a08f4710fb8e04f3979040aabb2de818923cb79b2bf5b889dfcfe79dbb", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 19abef79)
  ["d93d1f616d10bc59c54f1c77f93021f971d43405afb88fd628bf0ef5c0632998", "examples/two-bed.arch"],
  ["677320a59e0b0a37bd865ca7248ab676686cbdebfc421b349333a058dbf33ae4", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was 12ac29ad)
  ["7240cab839b2d2c8a7e6fff0207a351437a4df74047ee57da76d65129854ea76", "inline:two-rooms-by-size"],
  ["40d23d5a34ae96cd262897c5465bdff4e6ac4b80d8268706ff2c9abdb58cf289", "inline:pair-thickness-and-keep"], // RM1.5b: a printed negative half rounds away from zero (was d970a356)
  ["02acbfc87c25e1bac3d3a9ac6bbd2365b01457e8ee0e70a5d67ca7c1e795d933", "inline:the-words-as-they-were"], // RM1.5b: a printed negative half rounds away from zero (was 6e0bab74)
  ["4aa3564cce6d5ced1e1b1e1d9832f464257f4a9abb0cc22dcdfab73af4414562", "inline:the-words-on-a-room-line"],
  ["fcd55f03540507a62798aa4e4fe41926bbcf9a9d9e289afbe094bd0458a95d84", "inline:component-and-storeys"], // RM1.5b: a printed negative half rounds away from zero (was fc46b95c)
];

/** Does any room of the plan, at any depth, write `clear <W>x<D>` or a `faces` clause? */
function writesClear(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "room" && (o.clear !== undefined || o.faces !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(roomClearLawRows(ROOT).map((r) => [r.name, r]));

suite("`clear <W>x<D>` — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesClear(row.src)).toBe(false);
      expect(lawDigest(API, row.src, row.dir ? makeNodeWorld(row.dir) : undefined)).toBe(digest);
    },
    30_000,
  );
});
