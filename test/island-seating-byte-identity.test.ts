/**
 * `furniture island … seating …`: the byte-identity law. A plan that writes no `seating` clause renders, describes, lints,
 * diagnoses and exports to Plan JSON exactly as before the clause existed.
 *
 * Measured against the `src/` before the clause (1abfb5e3, by `git archive`) with these two digests and these rows: the
 * plans under `examples/` that hold an island, then programs whose own names are the clause's words. A digest here moving
 * is a finding to explain before it is a diff to re-measure. The two rows of kinds after `allow` are measured so against
 * `main` at 92e5dd90c, which has no clause either.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint, planToJson } from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { sha256 } from "./helpers/digest.js";
import { SEATING_NAMES } from "./tables/island-seating-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/furnished-flat.arch",
  "examples/hillside-villa.arch",
  "examples/showcase/riverside-house.arch",
  ["ids seating, stools, behind and edge", "12666408e18381da470df7c50c02e2a10c3f114d7a1c0f3758dad60b60900a6a"],
  ["component seating called after an island", "d490cde0c3432bda8ec19054550a8a6df24c59773d0662682213f909b8399243"],
  ["binding seating set after an island", "229765f9286745e7e5c0d82db9d3d8079d03db44f65da7e7f6492872f730ac7b"],
  [
    "bindings stools and behind in an island's clauses",
    "307ab691890cd79ed804ccbaa32d8a9cdd99d836020c070ec1c5e318f4038131",
  ],
  [
    "two sideboards with no id, a narrow way between them",
    // RM9.905 (was aadd2f8e). W_HABITABLE_NO_WINDOW hint only.
    "014c9e77595ee6bd98f1502847ee103fa6b8e1447c9bd02ad1f893000ddf5292",
  ],
  ["the kind seating after `allow`", "70dfcb8238656c57a22f45ca624385395d501e4fee8adf5b539fb7f21fb8e59e"],
  [
    "the kinds top, bottom, edge, from, to, stools, overhang and behind after `allow`",
    "2f3e73ca88d82b868703f942d8f68235c0818588969c5c8eabd28defdee6a5eb",
  ],
]);
// RM9.995, RM9.989, RM9.1024 (owner-approved re-pin, retaken on the tree joined with main at dc4a7fdfd):
// nine rows moved because the export gained the optional keys `defaults`, `on` and `circle`, and its
// `dropped` report, which this digest covers, no longer lists an unwritten id as `auto id`. Proof, row
// by row against main's own export of the same source: with those keys stripped the documents
// (`json`, every page, `diagnostics`) are byte for byte main's, and `dropped` differs by the `auto id`
// rows alone. On main the nine were d513a50a, fda6d90c, 381b0ad1, acc4c9eb, 9e74b6aa, 46e16964,
// 3a8998f0, 682a9a2d and 756a6dc9; `ids seating, stools, behind and edge` writes every id and did not move.
const PLAN_JSON: [digest: string, row: string][] = [
  ["d8f3713f87264aeffc95deb1e8ee50dee9e9b9cd95c034c2a4cc13699b6415f0", "examples/furnished-flat.arch"],
  // RM9.936 (RM-D487, was ba0b88d4): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  ["eb25b5b5d68d1c73da0162eb945d07f9c31abe0ca80b06db3e7b60172111d2d8", "examples/hillside-villa.arch"],
  // RM9.949 (was 2fcca709): a sliding door is read by its one moving panel, or the example door changed.
  // Was 775629a8…: two cased openings that write no `head` no longer carry the wall's 3000 (RM9.975), nothing else.
  // Then 381b0ad1… on main, before the keys named above.
  ["810c5c112acf0c1cf404763eea1ed0a28188b715e0d337da739de6d777c96041", "examples/showcase/riverside-house.arch"],
  ["bdb55bfaca560fdaa4d8606780dcbb7c8749ca914161da6ba2443c8c2135bb8e", "ids seating, stools, behind and edge"],
  ["6e51d6b40d592937a051b8e3c4aaa1774fff5b7d17b253503db5a6fab5b6fa03", "component seating called after an island"],
  ["d65c4ed146bbf133432ee59de81f33941dfe2bea9b476702547280f163a05af9", "binding seating set after an island"],
  [
    "501789fdf9a660f2092b17f70e98ca2a2f100fea55a940b22a97b9a07cbf05ba",
    "bindings stools and behind in an island's clauses",
  ],
  [
    "b558af3a2892ef421b7faa49da6151042e9c823076cceb17944b65023a1a1b83",
    "two sideboards with no id, a narrow way between them",
  ],
  ["a91e18307523c840a5007e17e5be63c70a0939acb2a34ff7b2ebf94ba6e806b8", "the kind seating after `allow`"],
  [
    "88881c06a23ebd12c469c385dd06197dc52b1d228fb3c95c796f1614732ec640",
    "the kinds top, bottom, edge, from, to, stools, overhang and behind after `allow`",
  ],
];

const read = (row: string) => {
  const inline = SEATING_NAMES[row];
  const file = join(ROOT, row);
  const src = inline ?? readFileSync(file, "utf8");
  expect(src).not.toMatch(/\bseating\s+(top|bottom|left|right|edge)\b/);
  return [src, inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {}] as const;
};

suite("an island with no `seating`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      expect(allStoreysDigestWithDiagnostics({ compile, describe: describePlan, lint }, ...read(row))).toBe(digest);
    },
    30_000,
  );

  it.each(PLAN_JSON)(
    "Plan JSON %s %s",
    (digest, row) => {
      expect(sha256(JSON.stringify(planToJson(...read(row))))).toBe(digest);
    },
    30_000,
  );

  it("pins every program that uses the words, and each compiles", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    for (const [name, src] of Object.entries(SEATING_NAMES)) {
      expect(rows, name).toContain(name);
      expect(compile(src).errors, name).toEqual([]);
    }
  });
});
